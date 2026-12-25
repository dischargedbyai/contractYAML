import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Pencil, Eye, X, ArrowUpRight, AlertTriangle, Plus, RotateCcw } from 'lucide-react';
import { formatEffectiveYaml, type ParsedContract } from '../lib/yamlEngine';

const ContractPreview = lazy(() =>
  import('./ContractPreview').then((m) => ({ default: m.ContractPreview })),
);

export type InspectViewMode = 'preview' | 'authored' | 'effective';

interface InspectCanvasProps {
  contract: ParsedContract;
  viewMode: InspectViewMode;
  editing: boolean;
  onChangeEditing: (editing: boolean) => void;
  hasUnsavedDraft: boolean;
  onChangeViewMode: (mode: InspectViewMode) => void;
  highlightedLine: number | null;
  onJumpToLine: (line: number) => void;
  onSelectRefTarget: (pointer: string) => void;
  onSelectAnchor: (name: string) => void;
  onSelectEndpointId: (endpointId: string) => void;
  onEditSource: (newSource: string) => void;
  onSaveAsVersion: () => void;
  onDiscardDraft: () => void;
}

interface PopoverPayload {
  title: string;
  subtitle: string;
  payload: unknown;
  targetLine: number | null;
  targetPointer?: string;
  anchorName?: string;
}

interface PopoverState extends PopoverPayload {
  x: number;
  y: number;
}

const ROW_HEIGHT = 20;
const OVERSCAN = 24;

interface YamlCodeViewportProps {
  lines: string[];
  contract: ParsedContract;
  viewMode: 'authored' | 'effective';
  highlightedLine: number | null;
  issuesByLine: Map<number, string>;
  onOpenPopover: (el: HTMLElement, info: PopoverPayload) => void;
  onDismissPopover: () => void;
  onSelectRefTarget: (pointer: string) => void;
  onSelectAnchor: (name: string) => void;
}

const YamlCodeViewport = memo(function YamlCodeViewport({
  lines,
  contract,
  viewMode,
  highlightedLine,
  issuesByLine,
  onOpenPopover,
  onDismissPopover,
  onSelectRefTarget,
  onSelectAnchor,
}: YamlCodeViewportProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(720);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect.height;
      if (h && h > 0) setViewportHeight(h);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (highlightedLine && viewMode === 'authored' && scrollRef.current) {
      const targetTop = Math.max(
        0,
        (highlightedLine - 1) * ROW_HEIGHT - scrollRef.current.clientHeight / 2,
      );
      scrollRef.current.scrollTo({ top: targetTop, behavior: 'smooth' });
    }
  }, [highlightedLine, viewMode]);

  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const endIndex = Math.min(
    lines.length,
    Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + OVERSCAN,
  );
  const topSpacerHeight = startIndex * ROW_HEIGHT;
  const bottomSpacerHeight = Math.max(0, (lines.length - endIndex) * ROW_HEIGHT);

  const renderValueFragment = (
    raw: string,
    lineNumber: number,
    isRefKey = false,
  ): ReactNode => {
    if (!raw) return null;

    let valuePart = raw;
    let commentPart = '';
    const commentIdx = raw.search(/\s+#/);
    if (commentIdx !== -1 && !isRefKey) {
      valuePart = raw.slice(0, commentIdx);
      commentPart = raw.slice(commentIdx);
    }

    const trimmed = valuePart.trim();
    const leadingSpace = valuePart.slice(0, valuePart.length - valuePart.trimStart().length);

    if (isRefKey && trimmed.length > 0) {
      const refClean = trimmed.replace(/^['"]|['"]$/g, '');
      const refInfo = contract.refsByLine.get(lineNumber);

      const triggerPopover = (el: HTMLElement) => {
        onOpenPopover(el, {
          title: refClean,
          subtitle: refInfo?.isBroken
            ? 'Unresolved pointer'
            : refInfo?.targetLine
              ? `Resolved from line ${refInfo.targetLine}`
              : 'Resolved $ref',
          payload: refInfo?.resolvedValue ?? { error: 'Target not found' },
          targetLine: refInfo?.targetLine ?? null,
          targetPointer: refClean,
        });
      };

      return (
        <>
          <span>{leadingSpace}</span>
          <button
            type="button"
            onClick={(e) => {
              triggerPopover(e.currentTarget);
              if (!refInfo?.isBroken) onSelectRefTarget(refClean);
            }}
            onMouseEnter={(e) => triggerPopover(e.currentTarget)}
            className="text-syn-ref bg-syn-ref-subtle rounded-sm px-1 cursor-pointer border border-transparent hover:border-syn-ref transition-colors"
          >
            {trimmed}
          </button>
          {commentPart && <span className="text-syn-comment">{commentPart}</span>}
        </>
      );
    }

    if (trimmed.startsWith('&')) {
      const anchorName = trimmed.slice(1).split(/\s/)[0];
      const anchorInfo = contract.anchors.get(anchorName);
      const triggerPopover = (el: HTMLElement) => {
        onOpenPopover(el, {
          title: `&${anchorName}`,
          subtitle: anchorInfo
            ? `Anchor definition (${anchorInfo.usedCount} references)`
            : 'Anchor',
          payload: anchorInfo?.value ?? null,
          targetLine: anchorInfo?.line ?? null,
          anchorName,
        });
      };

      return (
        <>
          <span>{leadingSpace}</span>
          <button
            type="button"
            onClick={(e) => {
              triggerPopover(e.currentTarget);
              onSelectAnchor(anchorName);
            }}
            onMouseEnter={(e) => triggerPopover(e.currentTarget)}
            className="text-syn-anchor bg-syn-anchor-subtle rounded-sm px-1 cursor-pointer border border-transparent hover:border-syn-anchor transition-colors"
          >
            {trimmed}
          </button>
          {commentPart && <span className="text-syn-comment">{commentPart}</span>}
        </>
      );
    }

    if (trimmed.startsWith('*')) {
      const aliasName = trimmed.slice(1).split(/\s/)[0];
      const anchorInfo = contract.anchors.get(aliasName);
      const triggerPopover = (el: HTMLElement) => {
        onOpenPopover(el, {
          title: `*${aliasName}`,
          subtitle: anchorInfo
            ? `Alias resolving to &${aliasName} (line ${anchorInfo.line})`
            : 'Unresolved alias',
          payload: anchorInfo?.value ?? { error: 'Anchor not found' },
          targetLine: anchorInfo?.line ?? null,
          anchorName: aliasName,
        });
      };

      return (
        <>
          <span>{leadingSpace}</span>
          <button
            type="button"
            onClick={(e) => {
              triggerPopover(e.currentTarget);
              if (anchorInfo) onSelectAnchor(aliasName);
            }}
            onMouseEnter={(e) => triggerPopover(e.currentTarget)}
            className="text-syn-anchor bg-syn-anchor-subtle rounded-sm px-1 cursor-pointer border border-transparent hover:border-syn-anchor transition-colors"
          >
            {trimmed}
          </button>
          {commentPart && <span className="text-syn-comment">{commentPart}</span>}
        </>
      );
    }

    if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      return (
        <>
          <span>{leadingSpace}</span>
          <span className="text-syn-number">{trimmed}</span>
          {commentPart && <span className="text-syn-comment">{commentPart}</span>}
        </>
      );
    }

    if (trimmed === 'true' || trimmed === 'false' || trimmed === 'null') {
      return (
        <>
          <span>{leadingSpace}</span>
          <span className="text-syn-bool">{trimmed}</span>
          {commentPart && <span className="text-syn-comment">{commentPart}</span>}
        </>
      );
    }

    return (
      <>
        <span>{leadingSpace}</span>
        <span className="text-syn-string">{trimmed}</span>
        {commentPart && <span className="text-syn-comment">{commentPart}</span>}
      </>
    );
  };

  const renderLineTokens = (lineText: string, lineNumber: number): ReactNode => {
    const trimmed = lineText.trim();
    if (trimmed.startsWith('#')) {
      return <span className="text-syn-comment">{lineText}</span>;
    }

    const kvMatch = lineText.match(/^(\s*(?:-\s+)?)([A-Za-z0-9_./${}-]+|['"][^'"]+['"])(:)(.*)$/);
    if (!kvMatch) {
      const seqMatch = lineText.match(/^(\s*-\s+)(.*)$/);
      if (seqMatch) {
        return (
          <>
            <span>{seqMatch[1]}</span>
            {renderValueFragment(seqMatch[2], lineNumber)}
          </>
        );
      }
      return lineText;
    }

    const [, indent, keyPart, colon, rest] = kvMatch;
    const cleanKey = keyPart.replace(/^['"]|['"]$/g, '');

    return (
      <>
        <span>{indent}</span>
        <span className="text-syn-key font-medium">{keyPart}</span>
        <span>{colon}</span>
        {renderValueFragment(rest, lineNumber, cleanKey === '$ref')}
      </>
    );
  };

  const visibleSlice = lines.slice(startIndex, endIndex);

  return (
    <div
      ref={scrollRef}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      onClick={onDismissPopover}
      className="flex-1 overflow-auto relative bg-canvas"
    >
      <table className="w-full border-collapse font-mono text-[12px] leading-5">
        <tbody>
          {topSpacerHeight > 0 && (
            <tr aria-hidden="true">
              <td colSpan={2} style={{ height: `${topSpacerHeight}px`, padding: 0 }} />
            </tr>
          )}
          {visibleSlice.map((lineText, offset) => {
            const lineNum = startIndex + offset + 1;
            const isHighlighted = viewMode === 'authored' && highlightedLine === lineNum;
            const issueMsg = viewMode === 'authored' ? issuesByLine.get(lineNum) : undefined;
            return (
              <tr
                key={lineNum}
                className={`h-5 transition-colors ${
                  issueMsg
                    ? 'bg-breaking-subtle'
                    : isHighlighted
                      ? 'bg-active'
                      : 'hover:bg-subtle'
                }`}
              >
                <td className="w-13 min-w-13 pr-2.5 pl-2 text-right text-ink-faint tabular-nums select-none align-top border-r-hairline bg-surface">
                  {lineNum}
                </td>
                <td className="px-4 whitespace-pre text-ink">
                  {renderLineTokens(lineText, lineNum)}
                  {issueMsg && (
                    <span className="ml-3 font-sans text-[11px] text-breaking bg-breaking-subtle px-1.5 py-px rounded-sm">
                      {issueMsg}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
          {bottomSpacerHeight > 0 && (
            <tr aria-hidden="true">
              <td colSpan={2} style={{ height: `${bottomSpacerHeight}px`, padding: 0 }} />
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
});

export function InspectCanvas({
  contract,
  viewMode,
  editing,
  onChangeEditing,
  hasUnsavedDraft,
  onChangeViewMode,
  highlightedLine,
  onJumpToLine,
  onSelectRefTarget,
  onSelectAnchor,
  onSelectEndpointId,
  onEditSource,
  onSaveAsVersion,
  onDiscardDraft,
}: InspectCanvasProps) {
  const [popover, setPopover] = useState<PopoverState | null>(null);

  useEffect(() => {
    if (!popover) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPopover(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [popover]);

  const issuesByLine = useMemo(() => {
    const map = new Map<number, string>();
    for (const issue of contract.issues) {
      if (!map.has(issue.line)) {
        map.set(issue.line, issue.message);
      }
    }
    return map;
  }, [contract.issues]);

  // Lazy effective YAML generation: only runs stringify() when Effective tab is active
  const effectiveLines = useMemo(() => {
    if (viewMode !== 'effective') return null;
    return formatEffectiveYaml(contract.resolvedData, contract.source).split('\n');
  }, [viewMode, contract.resolvedData, contract.source]);

  const displayedLines = viewMode === 'effective' && effectiveLines ? effectiveLines : contract.lines;

  const handleOpenPopover = useCallback((el: HTMLElement, info: PopoverPayload) => {
    const rect = el.getBoundingClientRect();
    const x = Math.min(rect.left, window.innerWidth - 400);
    const y =
      rect.bottom + 6 + 260 > window.innerHeight
        ? Math.max(56, rect.top - 260)
        : rect.bottom + 6;
    setPopover({ ...info, x: Math.max(12, x), y });
  }, []);

  const handleDismissPopover = useCallback(() => {
    setPopover((curr) => (curr ? null : curr));
  }, []);

  return (
    <section
      aria-label="YAML contract viewer"
      className="flex-1 min-w-0 flex flex-col bg-canvas overflow-hidden"
    >
      <div className="min-h-10 py-1.5 px-3 sm:px-3.5 bg-surface border-b-hairline flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className="inline-flex items-center p-0.5 gap-0.5 rounded-md bg-subtle border-hairline"
            role="tablist"
            aria-label="Document view"
          >
            {(
              [
                ['preview', 'Preview'],
                ['authored', 'Authored'],
                ['effective', 'Effective'],
              ] as const
            ).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                role="tab"
                aria-selected={viewMode === tabId && !editing}
                onClick={() => {
                  onChangeViewMode(tabId);
                  if (tabId !== 'authored') onChangeEditing(false);
                  setPopover(null);
                }}
                className={`h-6 px-2.5 rounded-sm text-[12px] font-medium inline-flex items-center cursor-pointer transition-colors ${
                  viewMode === tabId && !editing
                    ? 'bg-surface text-ink border-hairline'
                    : 'text-ink-muted hover:text-ink border border-transparent'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="hidden sm:inline-block font-mono text-[10px] text-ink-faint px-1 py-px rounded-sm border-hairline bg-surface">
            ⌘D
          </span>
        </div>

        <div className="flex items-center gap-2 min-w-0">
          <span className="hidden md:inline text-[11px] text-ink-muted tabular-nums whitespace-nowrap">
            {displayedLines.length} lines · {contract.anchors.size} anchors · {contract.refs.length}{' '}
            $refs
          </span>
          {hasUnsavedDraft && (
            <>
              <button
                type="button"
                onClick={onDiscardDraft}
                title="Discard unsaved edits"
                className="h-7 px-2 rounded-md border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-hover text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <RotateCcw size={12} strokeWidth={1.6} />
                <span>Discard</span>
              </button>
              <button
                type="button"
                onClick={onSaveAsVersion}
                title="Save draft as a new version"
                className="h-7 px-2 rounded-md border-hairline bg-syn-anchor-subtle text-syn-anchor hover:bg-hover text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Plus size={12} strokeWidth={1.8} />
                <span>Save version</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              if (!editing) onChangeViewMode('authored');
              onChangeEditing(!editing);
              setPopover(null);
            }}
            title={editing ? 'Return to X-Ray viewer' : 'Edit or paste raw YAML'}
            className="h-7 px-2 rounded-md border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-hover text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            {editing ? <Eye size={13} strokeWidth={1.6} /> : <Pencil size={13} strokeWidth={1.6} />}
            <span>{editing ? 'View' : 'Edit / Paste'}</span>
          </button>
        </div>
      </div>

      {/* Inline non-blocking parse error banner */}
      {contract.parseErrors.length > 0 && (
        <div
          role="alert"
          className="px-3.5 py-2 bg-breaking-subtle border-b-hairline text-breaking text-[12px] flex items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle size={14} strokeWidth={1.6} className="shrink-0" />
            <span>
              YAML syntax error at line{' '}
              <strong className="tabular-nums">{contract.parseErrors[0].line}</strong>, column{' '}
              <strong className="tabular-nums">{contract.parseErrors[0].col}</strong>:{' '}
              {contract.parseErrors[0].message}
            </span>
          </div>
          {!editing && (
            <button
              type="button"
              onClick={() => onChangeEditing(true)}
              className="h-7 px-2 rounded-md border-hairline bg-surface text-ink text-[12px] font-medium cursor-pointer hover:bg-hover transition-colors shrink-0"
            >
              Fix source
            </button>
          )}
        </div>
      )}

      {editing ? (
        <textarea
          value={contract.source}
          onChange={(e) => onEditSource(e.target.value)}
          spellCheck={false}
          aria-label="Edit raw YAML contract"
          className="flex-1 w-full border-none outline-none resize-none px-4 py-3.5 bg-canvas text-ink font-mono text-[12px] leading-[1.65]"
        />
      ) : viewMode === 'preview' ? (
        <Suspense
          fallback={
            <div className="flex-1 flex items-center justify-center text-[12px] text-ink-muted">
              Loading preview...
            </div>
          }
        >
          <ContractPreview
            contract={contract}
            onJumpToLine={onJumpToLine}
            onSelectSchemaByPointer={onSelectRefTarget}
            onSelectEndpointId={onSelectEndpointId}
          />
        </Suspense>
      ) : (
        <YamlCodeViewport
          lines={displayedLines}
          contract={contract}
          viewMode={viewMode}
          highlightedLine={highlightedLine}
          issuesByLine={issuesByLine}
          onOpenPopover={handleOpenPopover}
          onDismissPopover={handleDismissPopover}
          onSelectRefTarget={onSelectRefTarget}
          onSelectAnchor={onSelectAnchor}
        />
      )}

      {/* Flat 0px-elevation X-Ray popover */}
      {popover && (
        <div
          style={{ left: `${popover.x}px`, top: `${popover.y}px` }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-60 w-95 max-w-[calc(100vw-24px)] max-h-80 flex flex-col bg-surface border-hairline-strong rounded-lg overflow-hidden"
        >
          <div className="px-2.5 py-2 border-b-hairline flex items-center justify-between gap-2 text-[12px] font-medium">
            <div className="min-w-0">
              <div className="font-mono text-[11.5px] text-ink truncate">{popover.title}</div>
              <div className="text-[11px] text-ink-muted font-normal">{popover.subtitle}</div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {popover.targetLine !== null && (
                <button
                  type="button"
                  onClick={() => {
                    onJumpToLine(popover.targetLine!);
                    if (popover.targetPointer) onSelectRefTarget(popover.targetPointer);
                    if (popover.anchorName) onSelectAnchor(popover.anchorName);
                    setPopover(null);
                  }}
                  className="h-5.5 px-1.5 rounded-[5px] border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-hover text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <span className="tabular-nums">Go to L{popover.targetLine}</span>
                  <ArrowUpRight size={11} strokeWidth={1.6} />
                </button>
              )}
              <button
                type="button"
                onClick={() => setPopover(null)}
                aria-label="Close popover"
                className="h-5.5 w-5.5 rounded-[5px] inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-hover cursor-pointer transition-colors"
              >
                <X size={13} strokeWidth={1.6} />
              </button>
            </div>
          </div>
          <pre className="m-0 p-2.5 overflow-auto font-mono text-[11px] leading-normal bg-canvas text-ink">
            {JSON.stringify(popover.payload, null, 2)}
          </pre>
        </div>
      )}
    </section>
  );
}
