import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, EyeOff, Eye, Code2, ArrowLeftRight, Tag } from 'lucide-react';
import type { ContractDocument } from '../data/samples';
import {
  computeSemanticDiff,
  type MutationCategory,
  type SemanticDiffResult,
} from '../lib/semanticDiff';
import type { DiffWorkerRequest, DiffWorkerResponse } from '../lib/diffWorker';
import { CustomSelect, type CustomSelectOption } from './CustomSelect';

interface DiffCanvasProps {
  documents: ContractDocument[];
  activeDocId: string;
  initialBaseVersionId?: string | null;
  initialTargetVersionId?: string | null;
}

interface FlatVersionEntry {
  id: string;
  docName: string;
  label: string;
  note: string;
  content: string;
}

export function DiffCanvas({
  documents,
  activeDocId,
  initialBaseVersionId,
  initialTargetVersionId,
}: DiffCanvasProps) {
  const flatVersions = useMemo<FlatVersionEntry[]>(() => {
    const out: FlatVersionEntry[] = [];
    // Put active document versions first
    const orderedDocs = [
      ...documents.filter((d) => d.id === activeDocId),
      ...documents.filter((d) => d.id !== activeDocId),
    ];
    for (const doc of orderedDocs) {
      for (const ver of doc.versions) {
        out.push({
          id: ver.id,
          docName: doc.name,
          label: ver.label,
          note: ver.note,
          content: ver.content,
        });
      }
    }
    return out;
  }, [documents, activeDocId]);

  const activeDoc = documents.find((d) => d.id === activeDocId) ?? documents[0];
  const defaultTargetId =
    initialTargetVersionId && flatVersions.some((v) => v.id === initialTargetVersionId)
      ? initialTargetVersionId
      : activeDoc.versions[activeDoc.versions.length - 1]?.id ?? flatVersions[0]?.id ?? '';
  const defaultBaseId =
    initialBaseVersionId && flatVersions.some((v) => v.id === initialBaseVersionId)
      ? initialBaseVersionId
      : activeDoc.versions.length >= 2
        ? activeDoc.versions[activeDoc.versions.length - 2].id
        : flatVersions[0]?.id ?? '';

  const [manualBaseId, setManualBaseId] = useState<string | null>(null);
  const [manualTargetId, setManualTargetId] = useState<string | null>(null);
  const [customBase, setCustomBase] = useState<string | null>(null);
  const [customTarget, setCustomTarget] = useState<string | null>(null);
  const [hideCosmetic, setHideCosmetic] = useState(false);
  const [showSources, setShowSources] = useState(false);

  const baseId =
    manualBaseId && flatVersions.some((v) => v.id === manualBaseId)
      ? manualBaseId
      : defaultBaseId;
  const targetId =
    manualTargetId && flatVersions.some((v) => v.id === manualTargetId)
      ? manualTargetId
      : defaultTargetId;

  const versionOptions = useMemo<CustomSelectOption<string>[]>(
    () =>
      flatVersions.map((v) => ({
        value: v.id,
        label: `${v.docName} · ${v.label}`,
        description: v.note,
        icon: <Tag size={12} strokeWidth={1.6} />,
      })),
    [flatVersions],
  );

  const baseText = customBase ?? flatVersions.find((v) => v.id === baseId)?.content ?? '';
  const targetText = customTarget ?? flatVersions.find((v) => v.id === targetId)?.content ?? '';

  const [diffResult, setDiffResult] = useState<SemanticDiffResult>(() =>
    computeSemanticDiff(baseText, targetText),
  );
  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    if (typeof Worker === 'undefined') return;
    const worker = new Worker(new URL('../lib/diffWorker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<DiffWorkerResponse>) => {
      if (event.data.id === reqIdRef.current) {
        setDiffResult(event.data.result);
      }
    };
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const worker = workerRef.current;
    if (worker) {
      reqIdRef.current += 1;
      const msg: DiffWorkerRequest = {
        id: reqIdRef.current,
        baseYaml: baseText,
        targetYaml: targetText,
      };
      worker.postMessage(msg);
      return;
    }
    const timer = window.setTimeout(() => {
      setDiffResult(computeSemanticDiff(baseText, targetText));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [baseText, targetText]);

  const visibleGroups: Array<{ category: MutationCategory; label: string }> = hideCosmetic
    ? [
        { category: 'breaking', label: 'Breaking changes' },
        { category: 'additive', label: 'Additive changes' },
      ]
    : [
        { category: 'breaking', label: 'Breaking changes' },
        { category: 'additive', label: 'Additive changes' },
        { category: 'cosmetic', label: 'Cosmetic changes' },
      ];

  const handleSwap = () => {
    setManualBaseId(targetId);
    setManualTargetId(baseId);
    setCustomBase(customTarget);
    setCustomTarget(customBase);
  };

  return (
    <section
      aria-label="Semantic contract diff"
      className="flex-1 min-w-0 flex flex-col bg-canvas overflow-hidden"
    >
      <div className="min-h-10 py-1.5 px-3 sm:px-3.5 bg-surface border-b-hairline flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="text-[12px] text-ink-muted">Base</span>
          <CustomSelect
            value={baseId}
            options={versionOptions}
            onChange={(val) => {
              setManualBaseId(val);
              setCustomBase(null);
            }}
            ariaLabel="Base contract version"
            minWidthClass="min-w-60"
            maxWidthClass="max-w-56"
          />

          <button
            type="button"
            onClick={handleSwap}
            title="Swap base and target"
            aria-label="Swap base and target"
            className="h-7 w-7 rounded-md inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-hover cursor-pointer transition-colors"
          >
            <ArrowLeftRight size={13} strokeWidth={1.6} />
          </button>

          <span className="text-[12px] text-ink-muted">Target</span>
          <CustomSelect
            value={targetId}
            options={versionOptions}
            onChange={(val) => {
              setManualTargetId(val);
              setCustomTarget(null);
            }}
            ariaLabel="Target contract version"
            minWidthClass="min-w-60"
            maxWidthClass="max-w-56"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setHideCosmetic((prev) => !prev)}
            className="h-7 px-2 rounded-md border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-hover text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            {hideCosmetic ? <Eye size={13} strokeWidth={1.6} /> : <EyeOff size={13} strokeWidth={1.6} />}
            <span>{hideCosmetic ? 'Show cosmetic' : 'Hide cosmetic'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSources((prev) => !prev)}
            className="h-7 px-2 rounded-md border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-hover text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Code2 size={13} strokeWidth={1.6} />
            <span>{showSources ? 'Hide sources' : 'Compare YAML'}</span>
          </button>
        </div>
      </div>

      {/* Summary metrics bar */}
      <div className="px-3.5 py-2.5 bg-surface border-b-hairline flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3.5">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-breaking tabular-nums">
            <span className="w-1.5 h-1.5 rounded-full bg-breaking" />
            <span>{diffResult.summary.breaking} breaking</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-additive tabular-nums">
            <span className="w-1.5 h-1.5 rounded-full bg-additive" />
            <span>{diffResult.summary.additive} additive</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-ink-muted tabular-nums">
            <span className="w-1.5 h-1.5 rounded-full bg-cosmetic" />
            <span>{diffResult.summary.cosmetic} cosmetic</span>
          </span>
        </div>

        <span className="text-[11px] text-ink-muted">
          AST semantic comparison: key order and whitespace churn isolated from wire changes.
        </span>
      </div>

      {(diffResult.baseErrors.length > 0 || diffResult.targetErrors.length > 0) && (
        <div
          role="alert"
          className="px-3.5 py-2 bg-breaking-subtle border-b-hairline text-breaking text-[12px]"
        >
          {diffResult.baseErrors.length > 0
            ? `Base YAML error at line ${diffResult.baseErrors[0].line}, column ${diffResult.baseErrors[0].col}: ${diffResult.baseErrors[0].message}`
            : `Target YAML error at line ${diffResult.targetErrors[0].line}, column ${diffResult.targetErrors[0].col}: ${diffResult.targetErrors[0].message}`}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-3.5 flex flex-col gap-3.5">
        {showSources && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="bg-surface border-hairline rounded-lg overflow-hidden">
              <div className="px-2.5 py-2 border-b-hairline flex items-center justify-between text-[11px] font-semibold text-ink-muted">
                <span>Base YAML</span>
                <span className="font-normal">Editable</span>
              </div>
              <textarea
                value={baseText}
                onChange={(e) => setCustomBase(e.target.value)}
                spellCheck={false}
                aria-label="Base YAML source"
                className="w-full h-55 border-none outline-none resize-y px-3 py-2.5 bg-canvas text-ink font-mono text-[11px] leading-[1.55]"
              />
            </div>

            <div className="bg-surface border-hairline rounded-lg overflow-hidden">
              <div className="px-2.5 py-2 border-b-hairline flex items-center justify-between text-[11px] font-semibold text-ink-muted">
                <span>Target YAML</span>
                <span className="font-normal">Editable</span>
              </div>
              <textarea
                value={targetText}
                onChange={(e) => setCustomTarget(e.target.value)}
                spellCheck={false}
                aria-label="Target YAML source"
                className="w-full h-55 border-none outline-none resize-y px-3 py-2.5 bg-canvas text-ink font-mono text-[11px] leading-[1.55]"
              />
            </div>
          </div>
        )}

        {visibleGroups.map(({ category, label }) => {
          const items = diffResult.mutations.filter((m) => m.category === category);
          const dotColor =
            category === 'breaking'
              ? 'bg-breaking'
              : category === 'additive'
                ? 'bg-additive'
                : 'bg-cosmetic';
          const pillClass =
            category === 'breaking'
              ? 'text-breaking bg-breaking-subtle'
              : category === 'additive'
                ? 'text-additive bg-additive-subtle'
                : 'text-ink-muted bg-subtle';

          return (
            <div
              key={category}
              className="bg-surface border-hairline rounded-lg overflow-hidden"
            >
              <div className="px-3 py-2 border-b-hairline flex items-center justify-between text-[12px] font-semibold text-ink">
                <span className="inline-flex items-center gap-2">
                  <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                  <span>{label}</span>
                </span>
                <span
                  className={`tabular-nums text-[11px] font-medium px-1.5 rounded-full leading-4.5 ${pillClass}`}
                >
                  {items.length}
                </span>
              </div>

              {items.length === 0 ? (
                <div className="py-3.5 px-3 text-center text-[12px] text-ink-muted">
                  No {category} mutations detected.
                </div>
              ) : (
                items.map((m, idx) => (
                  <div
                    key={m.id}
                    className={`px-3 py-2.5 grid grid-cols-[1fr_auto] gap-2.5 items-start ${
                      idx < items.length - 1 ? 'border-b-hairline' : ''
                    }`}
                  >
                    <div>
                      <div className="font-medium text-[12.5px] text-ink">{m.title}</div>
                      <div className="text-[11.5px] text-ink-muted mt-0.5">{m.detail}</div>
                      {(m.before !== undefined || m.after !== undefined) && (
                        <div className="flex items-center gap-1.5 mt-1.5 font-mono text-[11px] flex-wrap">
                          {m.before !== undefined && (
                            <span className="px-1.5 py-px rounded-sm bg-breaking-subtle text-breaking">
                              {m.before}
                            </span>
                          )}
                          {m.before !== undefined && m.after !== undefined && (
                            <ArrowRight size={11} strokeWidth={1.6} className="text-ink-faint" />
                          )}
                          {m.after !== undefined && (
                            <span className="px-1.5 py-px rounded-sm bg-additive-subtle text-additive">
                              {m.after}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono text-[11px] text-ink-muted">{m.path}</div>
                      {(m.baseLine || m.targetLine) && (
                        <div className="font-mono tabular-nums text-[10px] text-ink-faint mt-0.5">
                          {m.baseLine ? `Base L${m.baseLine}` : ''}
                          {m.baseLine && m.targetLine ? ' · ' : ''}
                          {m.targetLine ? `Target L${m.targetLine}` : ''}
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
