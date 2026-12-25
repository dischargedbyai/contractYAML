export type DriftFindingKind =
  | 'missing-required'
  | 'undocumented-field'
  | 'type-mismatch'
  | 'enum-violation'
  | 'constraint-violation';

export interface DriftFinding {
  id: string;
  kind: DriftFindingKind;
  path: string;
  message: string;
  expected?: string;
  actual?: string;
}

export interface DriftValidationResult {
  valid: boolean;
  jsonError: string | null;
  findings: DriftFinding[];
  stats: {
    missingRequired: number;
    undocumented: number;
    typeMismatch: number;
    constraint: number;
  };
}

function getActualType(val: unknown): string {
  if (val === null) return 'null';
  if (Array.isArray(val)) return 'array';
  if (typeof val === 'number') {
    return Number.isInteger(val) ? 'integer' : 'number';
  }
  return typeof val;
}

function validateNode(
  value: unknown,
  schema: Record<string, unknown>,
  path: string,
  findings: DriftFinding[],
) {
  const expectedType = typeof schema.type === 'string' ? schema.type : schema.properties ? 'object' : undefined;
  const actualType = getActualType(value);

  if (expectedType) {
    const typeMatches =
      expectedType === actualType ||
      (expectedType === 'number' && actualType === 'integer');

    if (!typeMatches) {
      findings.push({
        id: `type-${path}`,
        kind: 'type-mismatch',
        path,
        message: `Expected ${expectedType} at ${path}, received ${actualType}`,
        expected: expectedType,
        actual: actualType,
      });
      return;
    }
  }

  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    if (!schema.enum.includes(value)) {
      findings.push({
        id: `enum-${path}`,
        kind: 'enum-violation',
        path,
        message: `Value "${String(value)}" at ${path} is not in allowed enum`,
        expected: schema.enum.join(' | '),
        actual: String(value),
      });
    }
  }

  if (typeof value === 'number') {
    if (typeof schema.minimum === 'number' && value < schema.minimum) {
      findings.push({
        id: `min-${path}`,
        kind: 'constraint-violation',
        path,
        message: `Value ${value} at ${path} is below minimum ${schema.minimum}`,
        expected: `>= ${schema.minimum}`,
        actual: String(value),
      });
    }
    if (typeof schema.maximum === 'number' && value > schema.maximum) {
      findings.push({
        id: `max-${path}`,
        kind: 'constraint-violation',
        path,
        message: `Value ${value} at ${path} exceeds maximum ${schema.maximum}`,
        expected: `<= ${schema.maximum}`,
        actual: String(value),
      });
    }
  }

  if (typeof value === 'string') {
    if (typeof schema.minLength === 'number' && value.length < schema.minLength) {
      findings.push({
        id: `minlen-${path}`,
        kind: 'constraint-violation',
        path,
        message: `String length ${value.length} at ${path} is shorter than minLength ${schema.minLength}`,
        expected: `length >= ${schema.minLength}`,
        actual: String(value.length),
      });
    }
    if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) {
      findings.push({
        id: `maxlen-${path}`,
        kind: 'constraint-violation',
        path,
        message: `String length ${value.length} at ${path} exceeds maxLength ${schema.maxLength}`,
        expected: `length <= ${schema.maxLength}`,
        actual: String(value.length),
      });
    }
    if (schema.format === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      findings.push({
        id: `email-${path}`,
        kind: 'constraint-violation',
        path,
        message: `Value "${value}" at ${path} does not match email format`,
        expected: 'email',
        actual: value,
      });
    }
  }

  if (expectedType === 'object' && value && typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    const props = (schema.properties && typeof schema.properties === 'object'
      ? schema.properties
      : {}) as Record<string, Record<string, unknown>>;
    const required = Array.isArray(schema.required) ? schema.required.map(String) : [];

    for (const reqKey of required) {
      if (!(reqKey in obj) || obj[reqKey] === undefined) {
        const childPath = path === '$' ? reqKey : `${path}.${reqKey}`;
        findings.push({
          id: `missing-${childPath}`,
          kind: 'missing-required',
          path: childPath,
          message: `Missing required property "${reqKey}"`,
          expected: 'required',
          actual: '(missing)',
        });
      }
    }

    for (const [key, childVal] of Object.entries(obj)) {
      const childPath = path === '$' ? key : `${path}.${key}`;
      if (!(key in props)) {
        findings.push({
          id: `undoc-${childPath}`,
          kind: 'undocumented-field',
          path: childPath,
          message: `Undocumented wire field "${key}" is not declared in schema`,
          expected: 'declared property',
          actual: getActualType(childVal),
        });
      } else {
        validateNode(childVal, props[key], childPath, findings);
      }
    }
  }

  if (expectedType === 'array' && Array.isArray(value)) {
    const itemSchema = (schema.items && typeof schema.items === 'object' ? schema.items : null) as Record<
      string,
      unknown
    > | null;
    if (itemSchema) {
      value.forEach((item, index) => {
        validateNode(item, itemSchema, `${path}[${index}]`, findings);
      });
    }
  }
}

export function validateWirePayload(
  rawJson: string,
  schema: Record<string, unknown>,
): DriftValidationResult {
  const emptyStats = { missingRequired: 0, undocumented: 0, typeMismatch: 0, constraint: 0 };

  if (!rawJson.trim()) {
    return {
      valid: false,
      jsonError: 'Paste a JSON payload to validate against the selected schema.',
      findings: [],
      stats: emptyStats,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    return {
      valid: false,
      jsonError: err instanceof Error ? err.message : 'Invalid JSON syntax.',
      findings: [],
      stats: emptyStats,
    };
  }

  const findings: DriftFinding[] = [];
  validateNode(parsed, schema, '$', findings);

  const stats = {
    missingRequired: findings.filter((f) => f.kind === 'missing-required').length,
    undocumented: findings.filter((f) => f.kind === 'undocumented-field').length,
    typeMismatch: findings.filter((f) => f.kind === 'type-mismatch').length,
    constraint: findings.filter((f) => f.kind === 'enum-violation' || f.kind === 'constraint-violation').length,
  };

  return {
    valid: findings.length === 0,
    jsonError: null,
    findings,
    stats,
  };
}
