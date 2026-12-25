type PayloadMode = 'valid' | 'edge' | 'malformed';

function sampleString(schema: Record<string, unknown>, fieldName: string, mode: PayloadMode): string {
  const enumVals = Array.isArray(schema.enum) ? schema.enum : null;
  if (enumVals && enumVals.length > 0) {
    if (mode === 'malformed') return 'INVALID_ENUM_VALUE';
    return String(mode === 'edge' ? enumVals[enumVals.length - 1] : enumVals[0]);
  }

  const format = typeof schema.format === 'string' ? schema.format : '';
  if (mode === 'edge') {
    const minLen = typeof schema.minLength === 'number' ? schema.minLength : 0;
    if (minLen === 0) return '';
    return 'x'.repeat(minLen);
  }

  if (format === 'email' || fieldName.toLowerCase().includes('email')) {
    return 'billing@acme.example';
  }
  if (format === 'date-time' || fieldName.toLowerCase().includes('at')) {
    return '2026-12-25T10:30:00Z';
  }
  if (format === 'uuid') {
    return '550e8400-e29b-41d4-a716-446655440000';
  }
  if (fieldName.toLowerCase().includes('id')) {
    return `${fieldName.slice(0, 3).toLowerCase()}_90812734`;
  }
  if (fieldName.toLowerCase().includes('key')) {
    return 'idem_key_88120491';
  }
  if (fieldName.toLowerCase().includes('code')) {
    return 'ERR_VALIDATION';
  }
  return `sample_${fieldName || 'value'}`;
}

function generateValue(schema: Record<string, unknown>, fieldName: string, mode: PayloadMode, depth = 0): unknown {
  if (depth > 6) return {};

  const type = typeof schema.type === 'string' ? schema.type : schema.properties ? 'object' : 'string';

  if (type === 'object') {
    const props = (schema.properties && typeof schema.properties === 'object'
      ? schema.properties
      : {}) as Record<string, Record<string, unknown>>;
    const required = new Set(Array.isArray(schema.required) ? schema.required.map(String) : []);
    const entries = Object.entries(props);
    const out: Record<string, unknown> = {};

    if (mode === 'malformed') {
      // Deliberately drop the first required property and corrupt the second field type
      const requiredKeys = entries.filter(([k]) => required.has(k)).map(([k]) => k);
      const dropKey = requiredKeys[0] ?? entries[0]?.[0];
      let corrupted = false;

      for (const [key, propSchema] of entries) {
        if (key === dropKey) continue;
        if (!corrupted && (propSchema.type === 'integer' || propSchema.type === 'number')) {
          out[key] = 'not_a_number';
          corrupted = true;
        } else {
          out[key] = generateValue(propSchema, key, 'valid', depth + 1);
        }
      }
      if (!corrupted && entries.length > 0) {
        out._unexpectedWireField = true;
      }
      return out;
    }

    for (const [key, propSchema] of entries) {
      const isReq = required.has(key);
      if (mode === 'edge' && !isReq) {
        out[key] = null;
        continue;
      }
      out[key] = generateValue(propSchema, key, mode, depth + 1);
    }
    return out;
  }

  if (type === 'array') {
    if (mode === 'edge') return [];
    const items = (schema.items && typeof schema.items === 'object' ? schema.items : { type: 'string' }) as Record<
      string,
      unknown
    >;
    return [generateValue(items, `${fieldName}_item`, mode, depth + 1)];
  }

  if (type === 'integer' || type === 'number') {
    const min = typeof schema.minimum === 'number' ? schema.minimum : 0;
    const max = typeof schema.maximum === 'number' ? schema.maximum : 10000;
    if (mode === 'edge') return min;
    if (mode === 'malformed') return '4999';
    return type === 'integer' ? Math.min(Math.max(min, 4999), max) : Math.min(Math.max(min, 49.95), max);
  }

  if (type === 'boolean') {
    return mode === 'edge' ? false : true;
  }

  return sampleString(schema, fieldName, mode);
}

export function generatePayloads(schema: Record<string, unknown>, name: string): {
  valid: unknown;
  edge: unknown;
  malformed: unknown;
} {
  return {
    valid: generateValue(schema, name, 'valid'),
    edge: generateValue(schema, name, 'edge'),
    malformed: generateValue(schema, name, 'malformed'),
  };
}

export function toCurlSnippet(
  method: string,
  path: string,
  serverUrl: string,
  payload?: unknown,
): string {
  const cleanBase = serverUrl.replace(/\/$/, '');
  const resolvedPath = path.replace(/\{([^}]+)\}/g, 'pi_90812734');
  const url = `${cleanBase}${resolvedPath}`;
  const lines = [`curl -X ${method.toUpperCase()} "${url}"`, `  -H "Accept: application/json"`];

  if (payload !== undefined && ['POST', 'PUT', 'PATCH'].includes(method.toUpperCase())) {
    lines.push(`  -H "Content-Type: application/json"`);
    lines.push(`  -d '${JSON.stringify(payload, null, 2)}'`);
  }

  return lines.join(' \\\n');
}

function schemaToTsType(schema: Record<string, unknown>, indent = 0): string {
  const pad = '  '.repeat(indent);
  const nextPad = '  '.repeat(indent + 1);

  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    return schema.enum.map((v) => (typeof v === 'string' ? `'${v}'` : String(v))).join(' | ');
  }

  const type = typeof schema.type === 'string' ? schema.type : schema.properties ? 'object' : 'unknown';

  if (type === 'string') return 'string';
  if (type === 'number' || type === 'integer') return 'number';
  if (type === 'boolean') return 'boolean';

  if (type === 'array') {
    const itemSchema = (schema.items && typeof schema.items === 'object' ? schema.items : {}) as Record<
      string,
      unknown
    >;
    return `Array<${schemaToTsType(itemSchema, indent)}>`;
  }

  if (type === 'object') {
    const props = (schema.properties && typeof schema.properties === 'object'
      ? schema.properties
      : {}) as Record<string, Record<string, unknown>>;
    const required = new Set(Array.isArray(schema.required) ? schema.required.map(String) : []);
    const entries = Object.entries(props);
    if (entries.length === 0) return 'Record<string, unknown>';
    const body = entries
      .map(([key, propSchema]) => {
        const opt = required.has(key) ? '' : '?';
        return `${nextPad}${key}${opt}: ${schemaToTsType(propSchema, indent + 1)};`;
      })
      .join('\n');
    return `{\n${body}\n${pad}}`;
  }

  return 'unknown';
}

export function toTypeScriptInterface(name: string, schema: Record<string, unknown>): string {
  const safeName = name.replace(/[^a-zA-Z0-9_]/g, '') || 'ContractPayload';
  const type = typeof schema.type === 'string' ? schema.type : schema.properties ? 'object' : 'unknown';

  if (type === 'object' && schema.properties && typeof schema.properties === 'object') {
    return `export interface ${safeName} ${schemaToTsType(schema, 0)}`;
  }
  return `export type ${safeName} = ${schemaToTsType(schema, 0)};`;
}
