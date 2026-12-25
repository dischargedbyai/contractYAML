import { useDeferredValue, useMemo, useState } from 'react';
import { CheckCircle2, AlertCircle, RotateCcw, Sparkles, Braces } from 'lucide-react';
import type { ParsedContract } from '../lib/yamlEngine';
import { validateWirePayload } from '../lib/driftValidator';
import { generatePayloads } from '../lib/payloadGenerator';
import { SAMPLE_WIRE_PAYLOAD } from '../data/samples';
import { CustomSelect, type CustomSelectOption } from './CustomSelect';

interface ValidateCanvasProps {
  contract: ParsedContract;
  preferredSchemaName?: string;
}

export function ValidateCanvas({ contract, preferredSchemaName }: ValidateCanvasProps) {
  const defaultSchema =
    contract.schemas.find((s) => s.name === preferredSchemaName)?.name ??
    contract.schemas.find((s) => s.name === 'PaymentIntent')?.name ??
    contract.schemas[0]?.name ??
    '';

  const [manualSchemaName, setManualSchemaName] = useState<string | null>(null);
  const [rawJson, setRawJson] = useState<string>(SAMPLE_WIRE_PAYLOAD);
  const deferredJson = useDeferredValue(rawJson);

  const selectedSchemaName =
    manualSchemaName && contract.schemas.some((s) => s.name === manualSchemaName)
      ? manualSchemaName
      : defaultSchema;

  const activeSchema = useMemo(
    () => contract.schemas.find((s) => s.name === selectedSchemaName) ?? contract.schemas[0] ?? null,
    [contract.schemas, selectedSchemaName],
  );

  const schemaOptions = useMemo<CustomSelectOption<string>[]>(
    () =>
      contract.schemas.map((s) => ({
        value: s.name,
        label: s.name,
        description: `${s.propertyCount} properties · ${s.requiredCount} required`,
        icon: <Braces size={13} strokeWidth={1.6} />,
      })),
    [contract.schemas],
  );

  const report = useMemo(() => {
    if (!activeSchema) return null;
    return validateWirePayload(deferredJson, activeSchema.resolvedSchema);
  }, [deferredJson, activeSchema]);

  const loadValidSample = () => {
    if (!activeSchema) return;
    const generated = generatePayloads(activeSchema.resolvedSchema, activeSchema.name);
    setRawJson(JSON.stringify(generated.valid, null, 2));
  };

  return (
    <section
      aria-label="Schema to wire drift validator"
      className="flex-1 min-w-0 flex flex-col bg-canvas overflow-hidden"
    >
      <div className="min-h-10 py-1.5 px-3 sm:px-3.5 bg-surface border-b-hairline flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[12px] text-ink-muted">Target schema</span>
          {schemaOptions.length > 0 && (
            <CustomSelect
              value={activeSchema?.name ?? ''}
              options={schemaOptions}
              onChange={(val) => setManualSchemaName(val)}
              ariaLabel="Target schema for validation"
              minWidthClass="min-w-55"
              maxWidthClass="max-w-55"
            />
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadValidSample}
            className="h-7 px-2 rounded-md border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-hover text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Sparkles size={13} strokeWidth={1.6} />
            <span>Insert valid JSON</span>
          </button>
          <button
            type="button"
            onClick={() => setRawJson(SAMPLE_WIRE_PAYLOAD)}
            className="h-7 px-2 rounded-md border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-hover text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RotateCcw size={13} strokeWidth={1.6} />
            <span>Load drift sample</span>
          </button>
        </div>
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 min-h-0 overflow-hidden">
        {/* Left: Raw JSON response input */}
        <div className="flex flex-col min-h-0 overflow-hidden">
          <div className="h-9 min-h-9 px-3 bg-surface border-b-hairline flex items-center justify-between text-[12px] font-medium text-ink">
            <span>Wire JSON payload</span>
            <span className="text-[11px] font-normal text-ink-muted">Paste response body</span>
          </div>
          <textarea
            value={rawJson}
            onChange={(e) => setRawJson(e.target.value)}
            spellCheck={false}
            placeholder='{"id": "pi_123", ...}'
            aria-label="Raw JSON payload"
            className="flex-1 w-full border-none outline-none resize-none px-4 py-3.5 bg-canvas text-ink placeholder:text-ink-faint font-mono text-[12px] leading-[1.65]"
          />
        </div>

        {/* Right: Drift mismatch report */}
        <div className="flex flex-col min-h-0 overflow-hidden border-t-hairline lg:border-t-0 lg:border-l-hairline">
          <div className="h-9 min-h-9 px-3 bg-surface border-b-hairline flex items-center justify-between text-[12px] font-medium text-ink">
            <span>Drift validation report</span>
            {report && !report.jsonError && (
              <span
                className={`tabular-nums text-[11.5px] font-semibold ${
                  report.valid ? 'text-additive' : 'text-breaking'
                }`}
              >
                {report.valid ? 'Compliant' : `${report.findings.length} drift issues`}
              </span>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 flex flex-col gap-3">
            {!activeSchema ? (
              <div className="py-6 px-3.5 text-center text-[12px] text-ink-muted">
                No schemas found under components.schemas in the active contract.
              </div>
            ) : report?.jsonError ? (
              <div className="bg-surface border-hairline rounded-lg overflow-hidden">
                <div className="px-2.5 py-2 border-b-hairline text-[11px] font-semibold text-breaking">
                  JSON parse error
                </div>
                <div className="px-2.5 py-2 text-[12px] text-ink">{report.jsonError}</div>
              </div>
            ) : report ? (
              <>
                <div className="bg-surface border-hairline rounded-lg overflow-hidden">
                  <div className="px-2.5 py-2 border-b-hairline flex items-center gap-2 font-medium text-[12px] text-ink">
                    {report.valid ? (
                      <CheckCircle2 size={15} strokeWidth={1.6} className="text-additive shrink-0" />
                    ) : (
                      <AlertCircle size={15} strokeWidth={1.6} className="text-breaking shrink-0" />
                    )}
                    <span>
                      {report.valid
                        ? `Payload matches ${activeSchema.name} contract.`
                        : `Detected wire drift against ${activeSchema.name}.`}
                    </span>
                  </div>
                  <div className="px-2.5 py-2 flex items-center justify-between gap-2 text-[11.5px] text-ink-muted tabular-nums flex-wrap">
                    <span>Missing required: {report.stats.missingRequired}</span>
                    <span>Type mismatch: {report.stats.typeMismatch}</span>
                    <span>Undocumented: {report.stats.undocumented}</span>
                  </div>
                </div>

                {report.findings.length > 0 && (
                  <div className="bg-surface border-hairline rounded-lg overflow-hidden">
                    <div className="px-2.5 py-2 border-b-hairline flex items-center justify-between text-[11px] font-semibold text-ink-muted">
                      <span>Findings</span>
                      <span className="tabular-nums text-[11px] font-medium px-1.5 rounded-full leading-4.5 text-breaking bg-breaking-subtle">
                        {report.findings.length}
                      </span>
                    </div>
                    {report.findings.map((finding, idx) => (
                      <div
                        key={finding.id}
                        className={`px-3 py-2.5 grid grid-cols-[1fr_auto] gap-2.5 items-start ${
                          idx < report.findings.length - 1 ? 'border-b-hairline' : ''
                        }`}
                      >
                        <div>
                          <div className="font-medium text-[12px] text-ink">{finding.message}</div>
                          <div className="flex items-center gap-1.5 mt-1.5 font-mono text-[11px] flex-wrap">
                            {finding.expected && (
                              <span className="px-1.5 py-px rounded-sm bg-additive-subtle text-additive">
                                expected: {finding.expected}
                              </span>
                            )}
                            {finding.actual && (
                              <span className="px-1.5 py-px rounded-sm bg-breaking-subtle text-breaking">
                                actual: {finding.actual}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-mono text-[11px] text-ink-muted">
                            {finding.path}
                          </span>
                          <div className="text-[10px] text-breaking mt-0.5">{finding.kind}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
