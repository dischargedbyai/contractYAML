import type { ContractDocument } from '../data/samples';

export type StarterTemplateId = 'openapi' | 'asyncapi' | 'config' | 'blank';

export interface StarterTemplate {
  id: StarterTemplateId;
  label: string;
  description: string;
  build: (fileName: string, versionLabel: string) => string;
}

function titleFromFileName(fileName: string): string {
  const base = fileName.replace(/\.(ya?ml)$/i, '');
  return base
    .split(/[-_.\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    id: 'openapi',
    label: 'OpenAPI 3.1',
    description: 'REST contract with paths, schemas, and anchors',
    build: (fileName, versionLabel) => {
      const title = titleFromFileName(fileName) || 'Service API';
      const semver = versionLabel.replace(/^v/i, '') || '1.0.0';
      return `# ${title} Contract (${versionLabel})
openapi: 3.1.0
info:
  title: ${title}
  version: ${semver}
  description: Contract specification for ${title}.
servers:
  - url: https://api.example.internal/v1
    description: Primary endpoint

x-defaults:
  idField: &resource_id
    type: string
    minLength: 6
    maxLength: 64

paths:
  /v1/items:
    get:
      operationId: listItems
      summary: List items
      responses:
        '200':
          description: Item list returned.
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Item'

components:
  schemas:
    Item:
      type: object
      required:
        - id
        - name
      properties:
        id: *resource_id
        name:
          type: string
        createdAt:
          type: string
          format: date-time
`;
    },
  },
  {
    id: 'asyncapi',
    label: 'AsyncAPI',
    description: 'Event-driven channel and message payload spec',
    build: (fileName, versionLabel) => {
      const title = titleFromFileName(fileName) || 'Event Stream';
      const semver = versionLabel.replace(/^v/i, '') || '1.0.0';
      return `# ${title} Async Contract (${versionLabel})
asyncapi: 3.0.0
info:
  title: ${title}
  version: ${semver}
  description: Event contract for ${title}.

channels:
  events.created:
    address: events.created
    messages:
      createdEvent:
        $ref: '#/components/schemas/EventEnvelope'

components:
  schemas:
    EventEnvelope:
      type: object
      required:
        - eventId
        - occurredAt
      properties:
        eventId:
          type: string
        occurredAt:
          type: string
          format: date-time
        source:
          type: string
`;
    },
  },
  {
    id: 'config',
    label: 'Config spec',
    description: 'Internal service configuration with YAML anchors',
    build: (fileName, versionLabel) => {
      const title = titleFromFileName(fileName) || 'Service Config';
      return `# ${title} (${versionLabel})
service:
  name: ${fileName.replace(/\.(ya?ml)$/i, '')}
  version: ${versionLabel}

defaults: &default_timeouts
  connectMs: 1500
  readMs: 5000
  retries: 2

environments:
  staging:
    timeouts: *default_timeouts
    replicas: 2
  production:
    timeouts: *default_timeouts
    replicas: 6
`;
    },
  },
  {
    id: 'blank',
    label: 'Blank',
    description: 'Empty YAML file ready for paste',
    build: (fileName, versionLabel) => `# ${fileName} (${versionLabel})\n`,
  },
];

function triggerDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function stripYamlExt(name: string): string {
  return name.replace(/\.(ya?ml)$/i, '');
}

export function exportAuthoredYaml(docName: string, versionLabel: string, source: string): void {
  const base = stripYamlExt(docName);
  triggerDownload(`${base}-${versionLabel}.yaml`, source, 'application/yaml;charset=utf-8');
}

export function exportEffectiveYaml(
  docName: string,
  versionLabel: string,
  effectiveYaml: string,
): void {
  const base = stripYamlExt(docName);
  triggerDownload(
    `${base}-${versionLabel}-effective.yaml`,
    effectiveYaml,
    'application/yaml;charset=utf-8',
  );
}

export function exportResolvedJson(
  docName: string,
  versionLabel: string,
  resolvedData: unknown,
): void {
  const base = stripYamlExt(docName);
  const formatted = JSON.stringify(resolvedData ?? {}, null, 2);
  triggerDownload(`${base}-${versionLabel}.json`, formatted, 'application/json;charset=utf-8');
}

export function exportVersionBundle(doc: ContractDocument): void {
  const base = stripYamlExt(doc.name);
  const bundle = {
    schema: 'contractYAML.bundle.v1',
    exportedAt: new Date().toISOString(),
    document: doc,
  };
  triggerDownload(
    `${base}-versions.json`,
    JSON.stringify(bundle, null, 2),
    'application/json;charset=utf-8',
  );
}
