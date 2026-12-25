import { joinPointer, parseContract, type ParsedContract } from './yamlEngine';

export type MutationCategory = 'breaking' | 'additive' | 'cosmetic';

export interface DiffMutation {
  id: string;
  category: MutationCategory;
  kind: string;
  path: string;
  title: string;
  detail: string;
  before?: string;
  after?: string;
  baseLine?: number;
  targetLine?: number;
}

export interface SemanticDiffResult {
  mutations: DiffMutation[];
  summary: {
    breaking: number;
    additive: number;
    cosmetic: number;
  };
  baseErrors: ParsedContract['parseErrors'];
  targetErrors: ParsedContract['parseErrors'];
}

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' && !Array.isArray(val) ? (val as Record<string, unknown>) : {};
}

function asStringArray(val: unknown): string[] {
  return Array.isArray(val) ? val.map((v) => String(v)) : [];
}

function isTypeNarrowing(beforeType: string, afterType: string): boolean {
  if (beforeType === 'number' && afterType === 'integer') return true;
  if (beforeType === 'any' && afterType !== 'any') return true;
  return beforeType !== afterType && !(beforeType === 'integer' && afterType === 'number');
}

function isTypeWidening(beforeType: string, afterType: string): boolean {
  return beforeType === 'integer' && afterType === 'number';
}

function diffSchemaObject(
  schemaName: string,
  baseSchema: Record<string, unknown>,
  targetSchema: Record<string, unknown>,
  baseContract: ParsedContract,
  targetContract: ParsedContract,
  mutations: DiffMutation[],
  pointerPrefix: string,
) {
  const baseLine = baseContract.pointerLines.get(pointerPrefix);
  const targetLine = targetContract.pointerLines.get(pointerPrefix);

  // Description change -> cosmetic
  if (baseSchema.description !== targetSchema.description) {
    mutations.push({
      id: `desc-${pointerPrefix}`,
      category: 'cosmetic',
      kind: 'description-changed',
      path: schemaName,
      title: `Updated description on ${schemaName}`,
      detail: 'Documentation text changed with no wire format impact.',
      before: String(baseSchema.description ?? '(none)'),
      after: String(targetSchema.description ?? '(none)'),
      baseLine,
      targetLine,
    });
  }

  // Type change
  if (typeof baseSchema.type === 'string' && typeof targetSchema.type === 'string' && baseSchema.type !== targetSchema.type) {
    if (isTypeWidening(baseSchema.type, targetSchema.type)) {
      mutations.push({
        id: `type-widen-${pointerPrefix}`,
        category: 'additive',
        kind: 'type-widened',
        path: schemaName,
        title: `Widened type of ${schemaName}`,
        detail: `Type changed from ${baseSchema.type} to ${targetSchema.type}.`,
        before: baseSchema.type,
        after: targetSchema.type,
        baseLine,
        targetLine,
      });
    } else if (isTypeNarrowing(baseSchema.type, targetSchema.type)) {
      mutations.push({
        id: `type-narrow-${pointerPrefix}`,
        category: 'breaking',
        kind: 'type-narrowed',
        path: schemaName,
        title: `Narrowed type of ${schemaName}`,
        detail: `Type narrowed from ${baseSchema.type} to ${targetSchema.type}. Existing payloads may fail validation.`,
        before: baseSchema.type,
        after: targetSchema.type,
        baseLine,
        targetLine,
      });
    }
  }

  // Enum values
  const baseEnum = asStringArray(baseSchema.enum);
  const targetEnum = asStringArray(targetSchema.enum);
  if (baseEnum.length > 0 || targetEnum.length > 0) {
    for (const val of baseEnum) {
      if (!targetEnum.includes(val)) {
        mutations.push({
          id: `enum-removed-${pointerPrefix}-${val}`,
          category: 'breaking',
          kind: 'enum-removed',
          path: schemaName,
          title: `Removed enum value "${val}" from ${schemaName}`,
          detail: `Clients sending or expecting "${val}" will break.`,
          before: val,
          after: '(removed)',
          baseLine,
          targetLine,
        });
      }
    }
    for (const val of targetEnum) {
      if (!baseEnum.includes(val)) {
        mutations.push({
          id: `enum-added-${pointerPrefix}-${val}`,
          category: 'additive',
          kind: 'enum-added',
          path: schemaName,
          title: `Added enum value "${val}" to ${schemaName}`,
          detail: `New enum member "${val}" is now accepted.`,
          before: '(absent)',
          after: val,
          baseLine,
          targetLine,
        });
      }
    }
  }

  // Required list & properties
  const baseRequired = new Set(asStringArray(baseSchema.required));
  const targetRequired = new Set(asStringArray(targetSchema.required));
  const baseProps = asRecord(baseSchema.properties);
  const targetProps = asRecord(targetSchema.properties);
  const allPropNames = new Set([...Object.keys(baseProps), ...Object.keys(targetProps)]);

  for (const prop of allPropNames) {
    const inBase = prop in baseProps;
    const inTarget = prop in targetProps;
    const propPointer = joinPointer(joinPointer(pointerPrefix, 'properties'), prop);
    const propPath = `${schemaName}.${prop}`;
    const pBaseLine = baseContract.pointerLines.get(propPointer) ?? baseLine;
    const pTargetLine = targetContract.pointerLines.get(propPointer) ?? targetLine;

    if (inBase && !inTarget) {
      const wasRequired = baseRequired.has(prop);
      mutations.push({
        id: `prop-removed-${propPointer}`,
        category: 'breaking',
        kind: wasRequired ? 'required-field-removed' : 'field-removed',
        path: propPath,
        title: wasRequired
          ? `Removed required field "${prop}" from ${schemaName}`
          : `Removed field "${prop}" from ${schemaName}`,
        detail: wasRequired
          ? `Required property "${prop}" was deleted from the contract.`
          : `Property "${prop}" was deleted from ${schemaName}.`,
        before: String(asRecord(baseProps[prop]).type ?? 'defined'),
        after: '(removed)',
        baseLine: pBaseLine,
        targetLine: pTargetLine,
      });
      continue;
    }

    if (!inBase && inTarget) {
      const isNowRequired = targetRequired.has(prop);
      mutations.push({
        id: `prop-added-${propPointer}`,
        category: isNowRequired ? 'breaking' : 'additive',
        kind: isNowRequired ? 'required-field-added' : 'optional-field-added',
        path: propPath,
        title: isNowRequired
          ? `Added required field "${prop}" to ${schemaName}`
          : `Added optional field "${prop}" to ${schemaName}`,
        detail: isNowRequired
          ? `New required property "${prop}" breaks existing producers that omit it.`
          : `New optional property "${prop}" added cleanly.`,
        before: '(absent)',
        after: String(asRecord(targetProps[prop]).type ?? 'defined'),
        baseLine: pBaseLine,
        targetLine: pTargetLine,
      });
      continue;
    }

    // Both exist: check required status flip
    if (!baseRequired.has(prop) && targetRequired.has(prop)) {
      mutations.push({
        id: `prop-now-required-${propPointer}`,
        category: 'breaking',
        kind: 'field-made-required',
        path: propPath,
        title: `Field "${prop}" changed from optional to required`,
        detail: `Callers omitting "${prop}" will now be rejected.`,
        before: 'optional',
        after: 'required',
        baseLine: pBaseLine,
        targetLine: pTargetLine,
      });
    } else if (baseRequired.has(prop) && !targetRequired.has(prop)) {
      mutations.push({
        id: `prop-now-optional-${propPointer}`,
        category: 'additive',
        kind: 'field-made-optional',
        path: propPath,
        title: `Field "${prop}" relaxed from required to optional`,
        detail: `Property "${prop}" is no longer strictly required.`,
        before: 'required',
        after: 'optional',
        baseLine: pBaseLine,
        targetLine: pTargetLine,
      });
    }

    // Recurse on nested property schema
    diffSchemaObject(
      propPath,
      asRecord(baseProps[prop]),
      asRecord(targetProps[prop]),
      baseContract,
      targetContract,
      mutations,
      propPointer,
    );
  }

  // Numeric/string constraints
  const checkBound = (key: 'minimum' | 'maximum' | 'minLength' | 'maxLength', tighterWhenHigher: boolean) => {
    const bVal = baseSchema[key];
    const tVal = targetSchema[key];
    if (typeof bVal === 'number' && typeof tVal === 'number' && bVal !== tVal) {
      const isTighter = tighterWhenHigher ? tVal > bVal : tVal < bVal;
      mutations.push({
        id: `bound-${key}-${pointerPrefix}`,
        category: isTighter ? 'breaking' : 'additive',
        kind: isTighter ? 'constraint-tightened' : 'constraint-relaxed',
        path: `${schemaName}.${key}`,
        title: `${isTighter ? 'Tightened' : 'Relaxed'} ${key} on ${schemaName}`,
        detail: `${key} changed from ${bVal} to ${tVal}.`,
        before: String(bVal),
        after: String(tVal),
        baseLine,
        targetLine,
      });
    }
  };
  checkBound('minimum', true);
  checkBound('minLength', true);
  checkBound('maximum', false);
  checkBound('maxLength', false);
}

export function computeSemanticDiff(baseYaml: string, targetYaml: string): SemanticDiffResult {
  const baseContract = parseContract(baseYaml);
  const targetContract = parseContract(targetYaml);

  const mutations: DiffMutation[] = [];

  if (baseContract.parseErrors.length > 0 || targetContract.parseErrors.length > 0) {
    return {
      mutations,
      summary: { breaking: 0, additive: 0, cosmetic: 0 },
      baseErrors: baseContract.parseErrors,
      targetErrors: targetContract.parseErrors,
    };
  }

  const baseRoot = asRecord(baseContract.resolvedData);
  const targetRoot = asRecord(targetContract.resolvedData);

  // 1. Compare Endpoints (paths & HTTP methods & status codes)
  const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'options', 'head'];
  const basePaths = asRecord(baseRoot.paths);
  const targetPaths = asRecord(targetRoot.paths);
  const allPaths = new Set([...Object.keys(basePaths), ...Object.keys(targetPaths)]);

  for (const pathKey of allPaths) {
    const baseItem = asRecord(basePaths[pathKey]);
    const targetItem = asRecord(targetPaths[pathKey]);

    for (const method of HTTP_METHODS) {
      const hasBase = method in baseItem;
      const hasTarget = method in targetItem;
      const pointer = joinPointer(joinPointer('#/paths', pathKey), method);
      const endpointLabel = `${method.toUpperCase()} ${pathKey}`;
      const baseLine = baseContract.pointerLines.get(pointer);
      const targetLine = targetContract.pointerLines.get(pointer);

      if (hasBase && !hasTarget) {
        mutations.push({
          id: `endpoint-deleted-${endpointLabel}`,
          category: 'breaking',
          kind: 'endpoint-deleted',
          path: endpointLabel,
          title: `Deleted endpoint ${endpointLabel}`,
          detail: 'Endpoint was removed from the contract.',
          before: 'active',
          after: '(deleted)',
          baseLine,
          targetLine,
        });
        continue;
      }

      if (!hasBase && hasTarget) {
        mutations.push({
          id: `endpoint-added-${endpointLabel}`,
          category: 'additive',
          kind: 'endpoint-added',
          path: endpointLabel,
          title: `Added endpoint ${endpointLabel}`,
          detail: String(asRecord(targetItem[method]).summary ?? 'New endpoint available.'),
          before: '(absent)',
          after: 'active',
          baseLine,
          targetLine,
        });
        continue;
      }

      if (hasBase && hasTarget) {
        const baseOp = asRecord(baseItem[method]);
        const targetOp = asRecord(targetItem[method]);

        // Cosmetic summary/description
        if (baseOp.description !== targetOp.description || baseOp.summary !== targetOp.summary) {
          mutations.push({
            id: `endpoint-desc-${endpointLabel}`,
            category: 'cosmetic',
            kind: 'description-changed',
            path: endpointLabel,
            title: `Updated docs for ${endpointLabel}`,
            detail: 'Endpoint summary or description text changed.',
            before: String(baseOp.description ?? baseOp.summary ?? ''),
            after: String(targetOp.description ?? targetOp.summary ?? ''),
            baseLine,
            targetLine,
          });
        }

        // Compare response status codes
        const baseResp = asRecord(baseOp.responses);
        const targetResp = asRecord(targetOp.responses);
        const baseCodes = Object.keys(baseResp);
        const targetCodes = Object.keys(targetResp);

        const removedCodes = baseCodes.filter((c) => !targetCodes.includes(c));
        const addedCodes = targetCodes.filter((c) => !baseCodes.includes(c));

        if (removedCodes.length === 1 && addedCodes.length === 1) {
          mutations.push({
            id: `status-changed-${endpointLabel}-${removedCodes[0]}-${addedCodes[0]}`,
            category: 'breaking',
            kind: 'status-code-changed',
            path: `${endpointLabel} responses`,
            title: `Changed status code on ${endpointLabel} (${removedCodes[0]} to ${addedCodes[0]})`,
            detail: `Expected HTTP status code changed from ${removedCodes[0]} to ${addedCodes[0]}.`,
            before: removedCodes[0],
            after: addedCodes[0],
            baseLine,
            targetLine,
          });
        } else {
          for (const code of removedCodes) {
            mutations.push({
              id: `status-removed-${endpointLabel}-${code}`,
              category: 'breaking',
              kind: 'status-code-removed',
              path: `${endpointLabel} responses.${code}`,
              title: `Removed response status ${code} on ${endpointLabel}`,
              detail: `HTTP status ${code} is no longer documented.`,
              before: code,
              after: '(removed)',
              baseLine,
              targetLine,
            });
          }
          for (const code of addedCodes) {
            mutations.push({
              id: `status-added-${endpointLabel}-${code}`,
              category: 'additive',
              kind: 'status-code-added',
              path: `${endpointLabel} responses.${code}`,
              title: `Added response status ${code} on ${endpointLabel}`,
              detail: `New HTTP status ${code} documented.`,
              before: '(absent)',
              after: code,
              baseLine,
              targetLine,
            });
          }
        }
      }
    }
  }

  // 2. Compare Component Schemas
  const baseSchemas = asRecord(asRecord(baseRoot.components).schemas);
  const targetSchemas = asRecord(asRecord(targetRoot.components).schemas);
  const allSchemaNames = new Set([...Object.keys(baseSchemas), ...Object.keys(targetSchemas)]);

  for (const name of allSchemaNames) {
    const pointer = joinPointer('#/components/schemas', name);
    const inBase = name in baseSchemas;
    const inTarget = name in targetSchemas;
    const baseLine = baseContract.pointerLines.get(pointer);
    const targetLine = targetContract.pointerLines.get(pointer);

    if (inBase && !inTarget) {
      mutations.push({
        id: `schema-removed-${name}`,
        category: 'breaking',
        kind: 'schema-removed',
        path: `components.schemas.${name}`,
        title: `Deleted schema ${name}`,
        detail: `Schema ${name} was removed from components.`,
        before: 'defined',
        after: '(deleted)',
        baseLine,
        targetLine,
      });
      continue;
    }

    if (!inBase && inTarget) {
      mutations.push({
        id: `schema-added-${name}`,
        category: 'additive',
        kind: 'schema-added',
        path: `components.schemas.${name}`,
        title: `Added schema ${name}`,
        detail: `New reusable schema ${name} added to components.`,
        before: '(absent)',
        after: 'defined',
        baseLine,
        targetLine,
      });
      continue;
    }

    diffSchemaObject(
      name,
      asRecord(baseSchemas[name]),
      asRecord(targetSchemas[name]),
      baseContract,
      targetContract,
      mutations,
      pointer,
    );
  }

  // 3. Cosmetic: info description / server description
  const baseInfo = asRecord(baseRoot.info);
  const targetInfo = asRecord(targetRoot.info);
  if (baseInfo.description !== targetInfo.description) {
    mutations.push({
      id: 'info-description',
      category: 'cosmetic',
      kind: 'description-changed',
      path: 'info.description',
      title: 'Updated API contract description',
      detail: 'Top-level info.description changed.',
      before: String(baseInfo.description ?? ''),
      after: String(targetInfo.description ?? ''),
      baseLine: baseContract.pointerLines.get('#/info/description'),
      targetLine: targetContract.pointerLines.get('#/info/description'),
    });
  }

  // 4. Cosmetic: key reordering across shared mappings
  for (const [ptr, baseKeys] of baseContract.keyOrderMap.entries()) {
    const targetKeys = targetContract.keyOrderMap.get(ptr);
    if (!targetKeys) continue;
    const sharedBase = baseKeys.filter((k) => targetKeys.includes(k));
    const sharedTarget = targetKeys.filter((k) => baseKeys.includes(k));
    if (sharedBase.length > 1 && sharedBase.join('|') !== sharedTarget.join('|')) {
      mutations.push({
        id: `key-order-${ptr}`,
        category: 'cosmetic',
        kind: 'key-reordered',
        path: ptr.replace(/^#\//, '') || 'root',
        title: `Reordered keys in ${ptr.replace(/^#\//, '') || 'root'}`,
        detail: 'Key order changed without altering parsed structure.',
        before: sharedBase.join(', '),
        after: sharedTarget.join(', '),
        baseLine: baseContract.pointerLines.get(ptr),
        targetLine: targetContract.pointerLines.get(ptr),
      });
    }
  }

  // 5. Cosmetic: header comments
  const baseComments = baseContract.comments.map((c) => c.text).join('\n');
  const targetComments = targetContract.comments.map((c) => c.text).join('\n');
  if (baseComments !== targetComments) {
    mutations.push({
      id: 'comments-changed',
      category: 'cosmetic',
      kind: 'comments-changed',
      path: 'comments',
      title: 'Updated YAML comments',
      detail: 'Source file comments changed with no semantic effect.',
      baseLine: baseContract.comments[0]?.line ?? 1,
      targetLine: targetContract.comments[0]?.line ?? 1,
    });
  }

  const orderRank: Record<MutationCategory, number> = { breaking: 0, additive: 1, cosmetic: 2 };
  mutations.sort((a, b) => orderRank[a.category] - orderRank[b.category]);

  return {
    mutations,
    summary: {
      breaking: mutations.filter((m) => m.category === 'breaking').length,
      additive: mutations.filter((m) => m.category === 'additive').length,
      cosmetic: mutations.filter((m) => m.category === 'cosmetic').length,
    },
    baseErrors: baseContract.parseErrors,
    targetErrors: targetContract.parseErrors,
  };
}
