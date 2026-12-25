import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  Terminal,
  ArrowUpRight,
  Globe,
  Braces,
  Route,
  Layers,
} from 'lucide-react';
import { resolveJsonPointer, type ParsedContract } from '../lib/yamlEngine';
import { generatePayloads, toCurlSnippet } from '../lib/payloadGenerator';

interface ContractPreviewProps {
  contract: ParsedContract;
  onJumpToLine: (line: number) => void;
  onSelectSchemaByPointer: (pointer: string) => void;
  onSelectEndpointId: (endpointId: string) => void;
}

const METHOD_BADGE: Record<string, string> = {
  GET: 'text-additive bg-additive-subtle',
  POST: 'text-syn-ref bg-syn-ref-subtle',
  DELETE: 'text-breaking bg-breaking-subtle',
  PUT: 'text-syn-anchor bg-syn-anchor-subtle',
  PATCH: 'text-syn-anchor bg-syn-anchor-subtle',
};

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

function SchemaPropertyTree({
  schema,
  depth = 0,
}: {
  schema: Record<string, unknown>;
  depth?: number;
}) {
  const type = typeof schema.type === 'string' ? schema.type : schema.properties ? 'object' : 'any';
  const props = asRecord(schema.properties);
  const propEntries = Object.entries(props);
  const required = new Set(Array.isArray(schema.required) ? schema.required.map(String) : []);
  const enumVals = Array.isArray(schema.enum) ? schema.enum.map(String) : null;

  if (propEntries.length === 0) {
    return (
      <div className="px-3 py-2 text-[12px] flex flex-wrap items-center gap-2">
        <span className="font-mono text-syn-ref">{type}</span>
        {typeof schema.format === 'string' && (
          <span className="font-mono text-[11px] text-ink-muted bg-subtle px-1.5 py-px rounded-sm">
            format: {schema.format}
          </span>
        )}
        {typeof schema.minimum === 'number' && (
          <span className="font-mono text-[11px] text-ink-muted tabular-nums">
            min: {schema.minimum}
          </span>
        )}
        {typeof schema.maximum === 'number' && (
          <span className="font-mono text-[11px] text-ink-muted tabular-nums">
            max: {schema.maximum}
          </span>
        )}
        {enumVals && (
          <div className="flex flex-wrap gap-1">
            {enumVals.map((val) => (
              <span
                key={val}
                className="font-mono text-[10.5px] px-1.5 py-px rounded-sm bg-subtle text-ink"
              >
                {val}
              </span>
            ))}
          </div>
        )}
        {typeof schema.description === 'string' && (
          <span className="text-[11.5px] text-ink-muted">{schema.description}</span>
        )}
      </div>
    );
  }

  return (
    <div className={depth > 0 ? 'ml-3 border-l-hairline' : ''}>
      {propEntries.map(([key, propRaw], idx) => {
        const prop = asRecord(propRaw);
        const propType =
          typeof prop.type === 'string' ? prop.type : prop.properties ? 'object' : 'any';
        const isReq = required.has(key);
        const propEnum = Array.isArray(prop.enum) ? prop.enum.map(String) : null;
        const hasNestedProps = Boolean(
          propType === 'object' &&
            prop.properties &&
            typeof prop.properties === 'object' &&
            Object.keys(prop.properties as Record<string, unknown>).length > 0,
        );

        return (
          <div
            key={key}
            className={`${idx < propEntries.length - 1 ? 'border-b-hairline' : ''}`}
          >
            <div className="px-3 py-2 flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span className="font-mono text-[12px] font-medium text-ink">{key}</span>
                {isReq && (
                  <span className="text-[10px] font-medium text-breaking bg-breaking-subtle px-1.5 py-px rounded-sm">
                    required
                  </span>
                )}
                <span className="font-mono text-[11px] text-syn-ref">{propType}</span>
                {typeof prop.format === 'string' && (
                  <span className="font-mono text-[10.5px] text-ink-muted">({prop.format})</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
                {typeof prop.minLength === 'number' && (
                  <span className="font-mono tabular-nums">minLen {prop.minLength}</span>
                )}
                {typeof prop.maxLength === 'number' && (
                  <span className="font-mono tabular-nums">maxLen {prop.maxLength}</span>
                )}
                {typeof prop.minimum === 'number' && (
                  <span className="font-mono tabular-nums">min {prop.minimum}</span>
                )}
                {typeof prop.maximum === 'number' && (
                  <span className="font-mono tabular-nums">max {prop.maximum}</span>
                )}
              </div>
            </div>

            {(typeof prop.description === 'string' || propEnum) && (
              <div className="px-3 pb-2 -mt-0.5 flex flex-col gap-1">
                {typeof prop.description === 'string' && (
                  <span className="text-[11.5px] text-ink-muted">{prop.description}</span>
                )}
                {propEnum && (
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[10.5px] text-ink-faint">enum:</span>
                    {propEnum.map((v) => (
                      <span
                        key={v}
                        className="font-mono text-[10.5px] px-1.5 py-px rounded-sm bg-subtle text-ink"
                      >
                        {v}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {hasNestedProps && depth < 3 && (
              <div className="pb-1.5">
                <SchemaPropertyTree schema={prop} depth={depth + 1} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function GenericYamlTree({ data, depth = 0 }: { data: unknown; depth?: number }) {
  if (data === null || data === undefined) {
    return <span className="font-mono text-[12px] text-syn-bool">null</span>;
  }
  if (typeof data === 'boolean') {
    return <span className="font-mono text-[12px] text-syn-bool">{String(data)}</span>;
  }
  if (typeof data === 'number') {
    return <span className="font-mono text-[12px] text-syn-number tabular-nums">{data}</span>;
  }
  if (typeof data === 'string') {
    return <span className="font-mono text-[12px] text-syn-string break-all">{data}</span>;
  }
  if (Array.isArray(data)) {
    return (
      <div className="flex flex-col gap-1">
        {data.map((item, idx) => (
          <div
            key={idx}
            className="flex items-start gap-2 px-2.5 py-1.5 rounded-md bg-canvas border-hairline"
          >
            <span className="font-mono tabular-nums text-[10.5px] text-ink-faint pt-0.5 shrink-0">
              [{idx}]
            </span>
            <div className="min-w-0 flex-1">
              <GenericYamlTree data={item} depth={depth + 1} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  const entries = Object.entries(data as Record<string, unknown>);
  return (
    <div
      className={
        depth === 0
          ? 'bg-surface border-hairline rounded-lg overflow-hidden'
          : 'border-l-hairline pl-3 flex flex-col gap-1.5'
      }
    >
      {entries.map(([key, val], idx) => {
        const isComplex = val !== null && typeof val === 'object';
        return (
          <div
            key={key}
            className={
              depth === 0
                ? `px-3 py-2.5 ${idx < entries.length - 1 ? 'border-b-hairline' : ''}`
                : ''
            }
          >
            {isComplex ? (
              <div className="flex flex-col gap-1.5">
                <div className="font-mono text-[12px] font-semibold text-ink">{key}</div>
                <GenericYamlTree data={val} depth={depth + 1} />
              </div>
            ) : (
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-mono text-[12px] font-medium text-ink">{key}</span>
                <GenericYamlTree data={val} depth={depth + 1} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function ContractPreview({
  contract,
  onJumpToLine,
  onSelectSchemaByPointer,
  onSelectEndpointId,
}: ContractPreviewProps) {
  const [openEndpoints, setOpenEndpoints] = useState<Record<string, boolean>>(() => {
    const first = contract.endpoints[0];
    return first ? { [first.id]: true } : {};
  });
  const [openSchemas, setOpenSchemas] = useState<Record<string, boolean>>(() => {
    const first = contract.schemas[0];
    return first ? { [first.name]: true } : {};
  });
  const [endpointTab, setEndpointTab] = useState<Record<string, 'schema' | 'example'>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const root = useMemo(() => asRecord(contract.resolvedData), [contract.resolvedData]);
  const info = asRecord(root.info);
  const servers = Array.isArray(root.servers) ? root.servers.map(asRecord) : [];
  const specVersion =
    typeof root.openapi === 'string'
      ? `OpenAPI ${root.openapi}`
      : typeof root.asyncapi === 'string'
        ? `AsyncAPI ${root.asyncapi}`
        : null;

  const isApiSpec = contract.endpoints.length > 0 || contract.schemas.length > 0;

  const copyText = (id: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((curr) => (curr === id ? null : curr));
    }, 1500);
  };

  if (!contract.resolvedData) {
    return (
      <div className="flex-1 overflow-y-auto p-3.5">
        <div className="w-full bg-surface border-hairline rounded-lg p-6 text-center text-[12px] text-ink-muted">
          Fix YAML syntax errors to render the interactive preview.
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-3.5">
      <div className="w-full flex flex-col gap-3.5">
        {/* Header / Info card */}
        {(typeof info.title === 'string' || specVersion || servers.length > 0) && (
          <div className="bg-surface border-hairline rounded-lg overflow-hidden">
            <div className="p-3.5 sm:p-4 flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="m-0 text-[16px] font-semibold tracking-[-0.01em] text-ink">
                  {typeof info.title === 'string' ? info.title : 'YAML Contract'}
                </h1>
                {typeof info.version === 'string' && (
                  <span className="font-mono tabular-nums text-[11px] font-medium px-1.5 py-px rounded-sm bg-subtle text-ink">
                    v{info.version}
                  </span>
                )}
                {specVersion && (
                  <span className="font-mono text-[11px] font-medium px-1.5 py-px rounded-sm bg-syn-ref-subtle text-syn-ref">
                    {specVersion}
                  </span>
                )}
              </div>

              {typeof info.description === 'string' && (
                <p className="m-0 text-[12.5px] text-ink-muted">{info.description}</p>
              )}
            </div>

            {servers.length > 0 && (
              <div className="border-t-hairline px-3.5 sm:px-4 py-2 bg-canvas flex flex-wrap items-center gap-2">
                <Globe size={13} strokeWidth={1.6} className="text-ink-muted shrink-0" />
                {servers.map((srv, idx) => {
                  const url = String(srv.url ?? '');
                  return (
                    <button
                      key={`${url}-${idx}`}
                      type="button"
                      onClick={() => copyText(`srv-${idx}`, url)}
                      title="Copy server URL"
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm bg-surface border-hairline text-[11.5px] font-mono text-ink hover:bg-hover cursor-pointer transition-colors"
                    >
                      <span className="break-all">{url}</span>
                      {copiedId === `srv-${idx}` ? (
                        <Check size={11} strokeWidth={1.8} className="text-additive shrink-0" />
                      ) : (
                        <Copy size={11} strokeWidth={1.6} className="text-ink-muted shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Swagger-UI-style Endpoints section */}
        {contract.endpoints.length > 0 && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between px-0.5">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-muted">
                <Route size={13} strokeWidth={1.6} />
                <span>Endpoints</span>
              </span>
              <span className="tabular-nums text-[11px] text-ink-faint">
                {contract.endpoints.length} operations
              </span>
            </div>

            {contract.endpoints.map((ep) => {
              const isOpen = !!openEndpoints[ep.id];
              const resolvedOp = asRecord(resolveJsonPointer(root, ep.pointer).value);
              const params = Array.isArray(resolvedOp.parameters)
                ? resolvedOp.parameters.map(asRecord)
                : [];
              const reqSchema = asRecord(
                asRecord(asRecord(asRecord(resolvedOp.requestBody).content)['application/json'])
                  .schema,
              );
              const hasReqSchema = Object.keys(reqSchema).length > 0;
              const activeTab = endpointTab[ep.id] ?? 'schema';
              const reqPayload = hasReqSchema
                ? generatePayloads(reqSchema, ep.operationId).valid
                : undefined;

              return (
                <div
                  key={ep.id}
                  className="bg-surface border-hairline rounded-lg overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setOpenEndpoints((prev) => ({ ...prev, [ep.id]: !prev[ep.id] }));
                      onSelectEndpointId(ep.id);
                    }}
                    className="w-full px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-hover cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {isOpen ? (
                        <ChevronDown size={14} strokeWidth={1.6} className="text-ink-muted shrink-0" />
                      ) : (
                        <ChevronRight size={14} strokeWidth={1.6} className="text-ink-muted shrink-0" />
                      )}
                      <span
                        className={`font-mono text-[10.5px] font-semibold px-1.5 py-0.5 rounded-sm shrink-0 ${
                          METHOD_BADGE[ep.method] ?? 'text-ink-muted bg-subtle'
                        }`}
                      >
                        {ep.method}
                      </span>
                      <span className="font-mono text-[12.5px] font-medium text-ink truncate">
                        {ep.path}
                      </span>
                      {ep.summary && (
                        <span className="hidden sm:inline text-[12px] text-ink-muted truncate">
                          {ep.summary}
                        </span>
                      )}
                    </div>

                    <span className="font-mono text-[11px] text-ink-faint shrink-0">
                      {ep.operationId}
                    </span>
                  </button>

                  {isOpen && (
                    <div className="border-t-hairline bg-canvas p-3 flex flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[12px] text-ink-muted">
                          {typeof resolvedOp.description === 'string'
                            ? resolvedOp.description
                            : ep.summary || 'No description provided.'}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              copyText(
                                `curl-${ep.id}`,
                                toCurlSnippet(ep.method, ep.path, contract.serverUrl, reqPayload),
                              )
                            }
                            className="h-6.5 px-2 rounded-md border-hairline bg-surface text-ink-muted hover:text-ink hover:bg-hover text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            {copiedId === `curl-${ep.id}` ? (
                              <Check size={11} strokeWidth={1.8} />
                            ) : (
                              <Terminal size={11} strokeWidth={1.6} />
                            )}
                            <span>{copiedId === `curl-${ep.id}` ? 'Copied' : 'Copy curl'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onJumpToLine(ep.line)}
                            className="h-6.5 px-2 rounded-md border-hairline bg-surface text-ink-muted hover:text-ink hover:bg-hover text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <span className="tabular-nums">YAML L{ep.line}</span>
                            <ArrowUpRight size={11} strokeWidth={1.6} />
                          </button>
                        </div>
                      </div>

                      {/* Parameters */}
                      {params.length > 0 && (
                        <div className="bg-surface border-hairline rounded-md overflow-hidden">
                          <div className="px-3 py-1.5 border-b-hairline text-[11px] font-semibold text-ink-muted">
                            Parameters
                          </div>
                          {params.map((p, idx) => (
                            <div
                              key={`${String(p.name)}-${idx}`}
                              className={`px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[12px] ${
                                idx < params.length - 1 ? 'border-b-hairline' : ''
                              }`}
                            >
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono font-medium text-ink">
                                  {String(p.name ?? '')}
                                </span>
                                <span className="font-mono text-[10.5px] px-1.5 py-px rounded-sm bg-subtle text-ink-muted">
                                  {String(p.in ?? 'query')}
                                </span>
                                {p.required === true && (
                                  <span className="text-[10px] font-medium text-breaking bg-breaking-subtle px-1.5 py-px rounded-sm">
                                    required
                                  </span>
                                )}
                              </div>
                              <span className="font-mono text-[11px] text-syn-ref">
                                {String(asRecord(p.schema).type ?? 'string')}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Request Body */}
                      {hasReqSchema && (
                        <div className="bg-surface border-hairline rounded-md overflow-hidden">
                          <div className="px-3 py-1.5 border-b-hairline flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-semibold text-ink-muted">
                                Request body
                              </span>
                              <span className="font-mono text-[10.5px] text-ink-faint">
                                application/json
                              </span>
                            </div>

                            <div className="inline-flex items-center p-0.5 gap-0.5 rounded-sm bg-subtle border-hairline">
                              {(['schema', 'example'] as const).map((tab) => (
                                <button
                                  key={tab}
                                  type="button"
                                  onClick={() =>
                                    setEndpointTab((prev) => ({ ...prev, [ep.id]: tab }))
                                  }
                                  className={`h-5 px-2 rounded-sm text-[11px] font-medium cursor-pointer transition-colors ${
                                    activeTab === tab
                                      ? 'bg-surface text-ink border-hairline'
                                      : 'text-ink-muted hover:text-ink border border-transparent'
                                  }`}
                                >
                                  {tab === 'schema' ? 'Schema' : 'Example'}
                                </button>
                              ))}
                            </div>
                          </div>

                          {activeTab === 'schema' ? (
                            <SchemaPropertyTree schema={reqSchema} />
                          ) : (
                            <pre className="m-0 p-3 font-mono text-[11px] leading-normal overflow-x-auto bg-canvas text-ink">
                              {JSON.stringify(reqPayload, null, 2)}
                            </pre>
                          )}
                        </div>
                      )}

                      {/* Responses */}
                      {ep.responseSchemaPointers.length > 0 && (
                        <div className="bg-surface border-hairline rounded-md overflow-hidden">
                          <div className="px-3 py-1.5 border-b-hairline text-[11px] font-semibold text-ink-muted">
                            Responses
                          </div>
                          {ep.responseSchemaPointers.map((resp, idx) => {
                            const statusNum = Number(resp.status);
                            const isSuccess = statusNum >= 200 && statusNum < 300;
                            const respObj = asRecord(asRecord(resolvedOp.responses)[resp.status]);

                            return (
                              <div
                                key={resp.status}
                                className={
                                  idx < ep.responseSchemaPointers.length - 1
                                    ? 'border-b-hairline'
                                    : ''
                                }
                              >
                                <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span
                                      className={`font-mono tabular-nums text-[11px] font-semibold px-1.5 py-px rounded-sm ${
                                        isSuccess
                                          ? 'text-additive bg-additive-subtle'
                                          : 'text-breaking bg-breaking-subtle'
                                      }`}
                                    >
                                      {resp.status}
                                    </span>
                                    <span className="text-[12px] text-ink-muted truncate">
                                      {typeof respObj.description === 'string'
                                        ? respObj.description
                                        : 'Response'}
                                    </span>
                                  </div>
                                  {resp.pointer && (
                                    <button
                                      type="button"
                                      onClick={() => onSelectSchemaByPointer(resp.pointer!)}
                                      className="font-mono text-[11px] text-syn-ref hover:underline cursor-pointer"
                                    >
                                      {resp.pointer.split('/').pop()}
                                    </button>
                                  )}
                                </div>

                                {resp.schema && (
                                  <div className="border-t-hairline bg-canvas/50">
                                    <SchemaPropertyTree schema={resp.schema} />
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Component Schemas Explorer */}
        {contract.schemas.length > 0 && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between px-0.5">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-muted">
                <Braces size={13} strokeWidth={1.6} />
                <span>Schemas</span>
              </span>
              <span className="tabular-nums text-[11px] text-ink-faint">
                {contract.schemas.length} models
              </span>
            </div>

            {contract.schemas.map((schema) => {
              const isOpen = !!openSchemas[schema.name];
              const refCount = contract.referencedBy.get(schema.pointer)?.length ?? 0;

              return (
                <div
                  key={schema.id}
                  className="bg-surface border-hairline rounded-lg overflow-hidden"
                >
                  <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 hover:bg-hover transition-colors">
                    <button
                      type="button"
                      onClick={() => {
                        setOpenSchemas((prev) => ({
                          ...prev,
                          [schema.name]: !prev[schema.name],
                        }));
                        onSelectSchemaByPointer(schema.pointer);
                      }}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      {isOpen ? (
                        <ChevronDown size={14} strokeWidth={1.6} className="text-ink-muted shrink-0" />
                      ) : (
                        <ChevronRight size={14} strokeWidth={1.6} className="text-ink-muted shrink-0" />
                      )}
                      <span className="font-mono text-[12.5px] font-semibold text-ink truncate">
                        {schema.name}
                      </span>
                      <span className="font-mono text-[11px] text-syn-ref">{schema.type}</span>
                      <span className="text-[11px] text-ink-faint tabular-nums">
                        {schema.propertyCount} props · {refCount} refs
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onJumpToLine(schema.line)}
                      className="h-6 px-2 rounded-md border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-hover text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                    >
                      <span className="tabular-nums">L{schema.line}</span>
                      <ArrowUpRight size={11} strokeWidth={1.6} />
                    </button>
                  </div>

                  {isOpen && (
                    <div className="border-t-hairline">
                      <SchemaPropertyTree schema={schema.resolvedSchema} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Generic structured YAML tree fallback for non-OpenAPI specs */}
        {!isApiSpec && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5 px-0.5 text-[12px] font-semibold text-ink-muted">
              <Layers size={13} strokeWidth={1.6} />
              <span>Structured YAML preview</span>
            </div>
            <GenericYamlTree data={contract.resolvedData} />
          </div>
        )}
      </div>
    </div>
  );
}
