import {
  Document,
  LineCounter,
  YAMLMap,
  YAMLSeq,
  Scalar,
  Alias,
  Pair,
  isMap,
  isSeq,
  isScalar,
  isAlias,
  isPair,
  parseDocument,
  stringify,
} from 'yaml';

export interface ParseErrorInfo {
  message: string;
  line: number;
  col: number;
}

export interface AnchorInfo {
  name: string;
  pointer: string;
  line: number;
  col: number;
  value: unknown;
  usedCount: number;
  usages: Array<{ pointer: string; line: number; col: number }>;
}

export interface AliasInfo {
  name: string;
  pointer: string;
  line: number;
  col: number;
  targetLine: number | null;
  targetPointer: string | null;
  resolvedValue: unknown;
}

export interface RefInfo {
  ref: string;
  pointer: string;
  line: number;
  col: number;
  targetPointer: string;
  targetLine: number | null;
  resolvedValue: unknown;
  isCircular: boolean;
  isBroken: boolean;
}

export type IssueKind = 'unused-anchor' | 'circular-ref' | 'shadowed-key' | 'broken-ref';

export interface ContractIssue {
  id: string;
  kind: IssueKind;
  severity: 'error' | 'warning';
  message: string;
  line: number;
  col: number;
  pointer: string;
}

export interface EndpointOutlineItem {
  id: string;
  method: string;
  path: string;
  operationId: string;
  summary: string;
  line: number;
  pointer: string;
  requestSchemaPointer: string | null;
  responseSchemaPointers: Array<{ status: string; pointer: string | null; schema: Record<string, unknown> | null }>;
}

export interface SchemaOutlineItem {
  id: string;
  name: string;
  line: number;
  pointer: string;
  type: string;
  requiredCount: number;
  propertyCount: number;
  resolvedSchema: Record<string, unknown>;
}

export interface ReferenceUsage {
  label: string;
  pointer: string;
  line: number;
  kind: 'endpoint' | 'schema' | 'alias' | 'ref';
}

export interface ParsedContract {
  source: string;
  lines: string[];
  parseErrors: ParseErrorInfo[];
  rawData: unknown;
  resolvedData: unknown;
  anchors: Map<string, AnchorInfo>;
  aliases: AliasInfo[];
  refs: RefInfo[];
  refsByLine: Map<number, RefInfo>;
  issues: ContractIssue[];
  endpoints: EndpointOutlineItem[];
  schemas: SchemaOutlineItem[];
  pointerLines: Map<string, number>;
  referencedBy: Map<string, ReferenceUsage[]>;
  keyOrderMap: Map<string, string[]>;
  comments: Array<{ line: number; text: string }>;
  serverUrl: string;
}

export function formatEffectiveYaml(resolvedData: unknown, fallbackSource: string): string {
  if (resolvedData === null || resolvedData === undefined) {
    return fallbackSource;
  }
  try {
    return stringify(resolvedData, {
      indent: 2,
      lineWidth: 100,
      aliasDuplicateObjects: false,
    });
  } catch {
    return fallbackSource;
  }
}

function escapePointerSegment(seg: string): string {
  return seg.replace(/~/g, '~0').replace(/\//g, '~1');
}

function unescapePointerSegment(seg: string): string {
  return seg.replace(/~1/g, '/').replace(/~0/g, '~');
}

export function joinPointer(base: string, segment: string): string {
  const escaped = escapePointerSegment(segment);
  return base === '#' ? `#/${escaped}` : `${base}/${escaped}`;
}

export function resolveJsonPointer(root: unknown, pointer: string): { found: boolean; value: unknown } {
  if (!pointer.startsWith('#')) {
    return { found: false, value: undefined };
  }
  if (pointer === '#' || pointer === '#/') {
    return { found: true, value: root };
  }
  const parts = pointer
    .slice(2)
    .split('/')
    .map(unescapePointerSegment);

  let current: unknown = root;
  for (const part of parts) {
    if (current === null || current === undefined) {
      return { found: false, value: undefined };
    }
    if (Array.isArray(current)) {
      const idx = Number(part);
      if (Number.isNaN(idx) || idx < 0 || idx >= current.length) {
        return { found: false, value: undefined };
      }
      current = current[idx];
    } else if (typeof current === 'object') {
      const obj = current as Record<string, unknown>;
      if (!(part in obj)) {
        return { found: false, value: undefined };
      }
      current = obj[part];
    } else {
      return { found: false, value: undefined };
    }
  }
  return { found: true, value: current };
}

function getLineCol(lineCounter: LineCounter, offset?: number): { line: number; col: number } {
  if (offset === undefined || offset < 0) {
    return { line: 1, col: 1 };
  }
  const pos = lineCounter.linePos(offset);
  return { line: pos.line, col: pos.col };
}

function resolveRefsDeep(
  value: unknown,
  root: unknown,
  seenRefs: Set<string>,
  circularDetected: Set<string>,
): unknown {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => resolveRefsDeep(item, root, seenRefs, circularDetected));
  }

  const obj = value as Record<string, unknown>;
  if (typeof obj.$ref === 'string' && obj.$ref.startsWith('#/')) {
    const refTarget = obj.$ref;
    if (seenRefs.has(refTarget)) {
      circularDetected.add(refTarget);
      return { $circularRef: refTarget };
    }
    const lookedUp = resolveJsonPointer(root, refTarget);
    if (!lookedUp.found) {
      return { ...obj };
    }
    const nextSeen = new Set(seenRefs);
    nextSeen.add(refTarget);
    const resolvedTarget = resolveRefsDeep(lookedUp.value, root, nextSeen, circularDetected);
    const siblings = Object.keys(obj).filter((k) => k !== '$ref');
    if (siblings.length > 0 && resolvedTarget && typeof resolvedTarget === 'object' && !Array.isArray(resolvedTarget)) {
      const merged: Record<string, unknown> = { ...(resolvedTarget as Record<string, unknown>) };
      for (const key of siblings) {
        merged[key] = resolveRefsDeep(obj[key], root, nextSeen, circularDetected);
      }
      return merged;
    }
    return resolvedTarget;
  }

  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    result[k] = resolveRefsDeep(v, root, seenRefs, circularDetected);
  }
  return result;
}

function labelForPointer(pointer: string): { label: string; kind: 'endpoint' | 'schema' | 'ref' } {
  const schemaMatch = pointer.match(/^#\/components\/schemas\/([^/]+)/);
  if (schemaMatch) {
    return { label: unescapePointerSegment(schemaMatch[1]), kind: 'schema' };
  }
  const pathMatch = pointer.match(/^#\/paths\/([^/]+)\/(get|post|put|patch|delete|options|head)/i);
  if (pathMatch) {
    return {
      label: `${pathMatch[2].toUpperCase()} ${unescapePointerSegment(pathMatch[1])}`,
      kind: 'endpoint',
    };
  }
  return { label: pointer.replace(/^#\//, ''), kind: 'ref' };
}

export function parseContract(source: string): ParsedContract {
  const lines = source.split('\n');
  const lineCounter = new LineCounter();
  const doc: Document.Parsed = parseDocument(source, {
    lineCounter,
    keepSourceTokens: true,
    uniqueKeys: false,
    strict: false,
  });

  const parseErrors: ParseErrorInfo[] = doc.errors.map((err) => {
    const startOffset = err.pos?.[0];
    const pos = getLineCol(lineCounter, startOffset);
    return {
      message: err.message.split('\n')[0],
      line: pos.line,
      col: pos.col,
    };
  });

  // Extract comments directly from source lines for cosmetic diffing
  const comments: Array<{ line: number; text: string }> = [];
  lines.forEach((lineText, idx) => {
    const trimmed = lineText.trim();
    if (trimmed.startsWith('#')) {
      comments.push({ line: idx + 1, text: trimmed });
    }
  });

  const anchors = new Map<string, AnchorInfo>();
  const aliases: AliasInfo[] = [];
  const refs: RefInfo[] = [];
  const issues: ContractIssue[] = [];
  const pointerLines = new Map<string, number>();
  const keyOrderMap = new Map<string, string[]>();
  const referencedBy = new Map<string, ReferenceUsage[]>();

  let rawData: unknown = null;
  try {
    rawData = doc.toJS({ maxAliasCount: 256 });
  } catch {
    rawData = null;
  }

  const addRefUsage = (targetKey: string, usage: ReferenceUsage) => {
    const existing = referencedBy.get(targetKey) ?? [];
    if (!existing.some((u) => u.pointer === usage.pointer && u.line === usage.line)) {
      existing.push(usage);
      referencedBy.set(targetKey, existing);
    }
  };

  // Walk AST to collect anchors, aliases, $refs, line numbers, shadowed keys, and key orders
  const walkNode = (node: unknown, pointer: string) => {
    if (!node || typeof node !== 'object') return;

    const range = (node as { range?: [number, number, number] }).range;
    const pos = getLineCol(lineCounter, range?.[0]);
    if (!pointerLines.has(pointer)) {
      pointerLines.set(pointer, pos.line);
    }

    // Check anchor on any AST node
    const anchorName = (node as { anchor?: string }).anchor;
    if (typeof anchorName === 'string' && anchorName.length > 0) {
      let anchorVal: unknown = undefined;
      try {
        anchorVal = (node as Scalar | YAMLMap | YAMLSeq).toJSON();
      } catch {
        anchorVal = undefined;
      }
      anchors.set(anchorName, {
        name: anchorName,
        pointer,
        line: pos.line,
        col: pos.col,
        value: anchorVal,
        usedCount: 0,
        usages: [],
      });
    }

    if (isAlias(node)) {
      const aliasNode = node as Alias;
      aliases.push({
        name: aliasNode.source,
        pointer,
        line: pos.line,
        col: pos.col,
        targetLine: null,
        targetPointer: null,
        resolvedValue: undefined,
      });
      return;
    }

    if (isMap(node)) {
      const mapNode = node as YAMLMap;
      const seenKeys = new Map<string, number>();
      const orderedKeys: string[] = [];

      for (const item of mapNode.items) {
        if (!isPair(item)) continue;
        const pair = item as Pair;
        const keyStr = isScalar(pair.key) ? String(pair.key.value ?? '') : String(pair.key ?? '');
        const keyRange = (pair.key as { range?: [number, number, number] } | null)?.range;
        const keyPos = getLineCol(lineCounter, keyRange?.[0]);
        const childPointer = joinPointer(pointer, keyStr);

        pointerLines.set(childPointer, keyPos.line);
        orderedKeys.push(keyStr);

        if (seenKeys.has(keyStr) && keyStr !== '<<') {
          issues.push({
            id: `shadowed-${childPointer}-${keyPos.line}`,
            kind: 'shadowed-key',
            severity: 'warning',
            message: `Shadowed key "${keyStr}" overrides earlier definition at line ${seenKeys.get(keyStr)}`,
            line: keyPos.line,
            col: keyPos.col,
            pointer: childPointer,
          });
        } else {
          seenKeys.set(keyStr, keyPos.line);
        }

        if (keyStr === '$ref' && isScalar(pair.value) && typeof pair.value.value === 'string') {
          const refStr = pair.value.value;
          const valRange = (pair.value as { range?: [number, number, number] }).range;
          const valPos = getLineCol(lineCounter, valRange?.[0]);
          refs.push({
            ref: refStr,
            pointer,
            line: valPos.line,
            col: valPos.col,
            targetPointer: refStr,
            targetLine: null,
            resolvedValue: undefined,
            isCircular: false,
            isBroken: false,
          });
        }

        walkNode(pair.value, childPointer);
      }

      keyOrderMap.set(pointer, orderedKeys);
      return;
    }

    if (isSeq(node)) {
      const seqNode = node as YAMLSeq;
      seqNode.items.forEach((item, index) => {
        walkNode(item, joinPointer(pointer, String(index)));
      });
    }
  };

  if (doc.contents) {
    walkNode(doc.contents, '#');
  }

  // Link aliases to anchors and track blast radius
  for (const alias of aliases) {
    const target = anchors.get(alias.name);
    if (target) {
      target.usedCount += 1;
      target.usages.push({ pointer: alias.pointer, line: alias.line, col: alias.col });
      alias.targetLine = target.line;
      alias.targetPointer = target.pointer;
      alias.resolvedValue = target.value;
      const meta = labelForPointer(alias.pointer);
      addRefUsage(`&${alias.name}`, {
        label: meta.label,
        pointer: alias.pointer,
        line: alias.line,
        kind: 'alias',
      });
    }
  }

  // Detect unused anchors
  for (const anchor of anchors.values()) {
    if (anchor.usedCount === 0) {
      issues.push({
        id: `unused-anchor-${anchor.name}-${anchor.line}`,
        kind: 'unused-anchor',
        severity: 'warning',
        message: `Unused anchor "&${anchor.name}" is never referenced by an alias`,
        line: anchor.line,
        col: anchor.col,
        pointer: anchor.pointer,
      });
    }
  }

  // Resolve $refs deeply and detect circular / broken refs
  const circularTargets = new Set<string>();
  const resolvedData =
    rawData !== null ? resolveRefsDeep(rawData, rawData, new Set<string>(), circularTargets) : null;

  for (const refInfo of refs) {
    if (refInfo.ref.startsWith('#/')) {
      const targetLine = pointerLines.get(refInfo.ref) ?? null;
      refInfo.targetLine = targetLine;
      const lookup = resolveJsonPointer(resolvedData, refInfo.ref);
      const rawLookup = resolveJsonPointer(rawData, refInfo.ref);

      if (!rawLookup.found) {
        refInfo.isBroken = true;
        issues.push({
          id: `broken-ref-${refInfo.line}-${refInfo.ref}`,
          kind: 'broken-ref',
          severity: 'error',
          message: `Unresolved $ref target "${refInfo.ref}"`,
          line: refInfo.line,
          col: refInfo.col,
          pointer: refInfo.pointer,
        });
      } else {
        refInfo.resolvedValue = lookup.found ? lookup.value : rawLookup.value;
        const meta = labelForPointer(refInfo.pointer);
        addRefUsage(refInfo.ref, {
          label: meta.label,
          pointer: refInfo.pointer,
          line: refInfo.line,
          kind: meta.kind,
        });
      }

      if (circularTargets.has(refInfo.ref)) {
        refInfo.isCircular = true;
        issues.push({
          id: `circular-ref-${refInfo.line}-${refInfo.ref}`,
          kind: 'circular-ref',
          severity: 'error',
          message: `Circular $ref chain involving "${refInfo.ref}"`,
          line: refInfo.line,
          col: refInfo.col,
          pointer: refInfo.pointer,
        });
      }
    }
  }

  // Deduplicate issues by id
  const uniqueIssues = Array.from(new Map(issues.map((i) => [i.id, i])).values()).sort(
    (a, b) => a.line - b.line,
  );

  // Build outline: endpoints and schemas
  const endpoints: EndpointOutlineItem[] = [];
  const schemas: SchemaOutlineItem[] = [];
  const rawObj = (rawData && typeof rawData === 'object' ? rawData : {}) as Record<string, unknown>;
  const resolvedObj = (resolvedData && typeof resolvedData === 'object' ? resolvedData : {}) as Record<
    string,
    unknown
  >;

  const HTTP_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'options', 'head']);

  if (rawObj.paths && typeof rawObj.paths === 'object') {
    for (const [pathKey, pathItem] of Object.entries(rawObj.paths as Record<string, unknown>)) {
      if (!pathItem || typeof pathItem !== 'object') continue;
      for (const [method, opRaw] of Object.entries(pathItem as Record<string, unknown>)) {
        if (!HTTP_METHODS.has(method.toLowerCase()) || !opRaw || typeof opRaw !== 'object') continue;
        const op = opRaw as Record<string, unknown>;
        const pointer = joinPointer(joinPointer('#/paths', pathKey), method);
        const line = pointerLines.get(pointer) ?? 1;

        let requestSchemaPointer: string | null = null;
        const reqBody = op.requestBody as Record<string, unknown> | undefined;
        const reqContent = reqBody?.content as Record<string, unknown> | undefined;
        const reqJson = reqContent?.['application/json'] as Record<string, unknown> | undefined;
        const reqSchema = reqJson?.schema as Record<string, unknown> | undefined;
        if (reqSchema && typeof reqSchema.$ref === 'string') {
          requestSchemaPointer = reqSchema.$ref;
        }

        const responseSchemaPointers: EndpointOutlineItem['responseSchemaPointers'] = [];
        const responses = op.responses as Record<string, unknown> | undefined;
        const resolvedOp = resolveJsonPointer(resolvedObj, pointer).value as Record<string, unknown> | undefined;
        const resolvedResponses = resolvedOp?.responses as Record<string, unknown> | undefined;

        if (responses && typeof responses === 'object') {
          for (const [status, respRaw] of Object.entries(responses)) {
            const resp = respRaw as Record<string, unknown> | undefined;
            const respContent = resp?.content as Record<string, unknown> | undefined;
            const respJson = respContent?.['application/json'] as Record<string, unknown> | undefined;
            const respSchema = respJson?.schema as Record<string, unknown> | undefined;
            const refPtr = respSchema && typeof respSchema.$ref === 'string' ? respSchema.$ref : null;

            const resolvedResp = resolvedResponses?.[status] as Record<string, unknown> | undefined;
            const resolvedRespSchema = (
              (resolvedResp?.content as Record<string, unknown> | undefined)?.['application/json'] as
                | Record<string, unknown>
                | undefined
            )?.schema as Record<string, unknown> | undefined;

            responseSchemaPointers.push({
              status,
              pointer: refPtr,
              schema: resolvedRespSchema ?? null,
            });
          }
        }

        endpoints.push({
          id: `${method.toUpperCase()} ${pathKey}`,
          method: method.toUpperCase(),
          path: pathKey,
          operationId: typeof op.operationId === 'string' ? op.operationId : `${method}_${pathKey}`,
          summary: typeof op.summary === 'string' ? op.summary : '',
          line,
          pointer,
          requestSchemaPointer,
          responseSchemaPointers,
        });
      }
    }
  }

  const resolvedComponents = resolvedObj.components as Record<string, unknown> | undefined;
  const resolvedSchemas = resolvedComponents?.schemas as Record<string, unknown> | undefined;
  if (resolvedSchemas && typeof resolvedSchemas === 'object') {
    for (const [schemaName, schemaVal] of Object.entries(resolvedSchemas)) {
      const pointer = joinPointer('#/components/schemas', schemaName);
      const line = pointerLines.get(pointer) ?? 1;
      const schemaObj = (schemaVal && typeof schemaVal === 'object' ? schemaVal : {}) as Record<string, unknown>;
      const props = (schemaObj.properties && typeof schemaObj.properties === 'object'
        ? schemaObj.properties
        : {}) as Record<string, unknown>;
      const reqList = Array.isArray(schemaObj.required) ? schemaObj.required : [];

      schemas.push({
        id: schemaName,
        name: schemaName,
        line,
        pointer,
        type: typeof schemaObj.type === 'string' ? schemaObj.type : 'object',
        requiredCount: reqList.length,
        propertyCount: Object.keys(props).length,
        resolvedSchema: schemaObj,
      });
    }
  }

  const refsByLine = new Map<number, RefInfo>();
  for (const refInfo of refs) {
    if (!refsByLine.has(refInfo.line)) {
      refsByLine.set(refInfo.line, refInfo);
    }
  }

  let serverUrl = 'https://api.example.internal';
  if (Array.isArray(rawObj.servers) && rawObj.servers.length > 0) {
    const first = rawObj.servers[0] as Record<string, unknown>;
    if (typeof first?.url === 'string') {
      serverUrl = first.url;
    }
  }

  return {
    source,
    lines,
    parseErrors,
    rawData,
    resolvedData,
    anchors,
    aliases,
    refs,
    refsByLine,
    issues: uniqueIssues,
    endpoints,
    schemas,
    pointerLines,
    referencedBy,
    keyOrderMap,
    comments,
    serverUrl,
  };
}
