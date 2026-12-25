import { useEffect, useMemo, useRef, useState } from 'react';
import { X, Copy, Check, ArrowUpRight, Terminal, FileCode2 } from 'lucide-react';
import type { ParsedContract } from '../lib/yamlEngine';
import type { SelectedNode } from './OutlineRail';
import {
  generatePayloads,
  toCurlSnippet,
  toTypeScriptInterface,
} from '../lib/payloadGenerator';
import {
  DEFAULT_INSPECTOR_WIDTH,
  MAX_INSPECTOR_WIDTH,
  MIN_INSPECTOR_WIDTH,
} from '../lib/storage';

interface InspectorPanelProps {
  contract: ParsedContract;
  selectedNode: SelectedNode;
  width: number;
  onChangeWidth: (width: number) => void;
  onClose: () => void;
  onJumpToLine: (line: number) => void;
  onSelectSchemaByPointer: (pointer: string) => void;
}

type PayloadVariant = 'valid' | 'edge' | 'malformed';

export function InspectorPanel({
  contract,
  selectedNode,
  width,
  onChangeWidth,
  onClose,
  onJumpToLine,
  onSelectSchemaByPointer,
}: InspectorPanelProps) {
  const [payloadVariant, setPayloadVariant] = useState<PayloadVariant>('valid');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isResizing, setIsResizing] = useState(false);
  const dragStartRef = useRef<{ x: number; startWidth: number } | null>(null);

  useEffect(() => {
    if (!isResizing) return;

    const handlePointerMove = (e: PointerEvent) => {
      const start = dragStartRef.current;
      if (!start) return;
      const delta = start.x - e.clientX;
      const maxAllowed = Math.min(
        MAX_INSPECTOR_WIDTH,
        Math.max(MIN_INSPECTOR_WIDTH, window.innerWidth - 320),
      );
      const nextWidth = Math.min(
        maxAllowed,
        Math.max(MIN_INSPECTOR_WIDTH, Math.round(start.startWidth + delta)),
      );
      onChangeWidth(nextWidth);
    };

    const handlePointerUp = () => {
      setIsResizing(false);
      dragStartRef.current = null;
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };

    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [isResizing, onChangeWidth]);

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 1500);
  };

  const activeSchemaContext = useMemo(() => {
    if (selectedNode.kind === 'schema') {
      return {
        name: selectedNode.item.name,
        schema: selectedNode.item.resolvedSchema,
        endpointMethod: 'POST',
        endpointPath: `/v1/${selectedNode.item.name.toLowerCase()}`,
      };
    }
    if (selectedNode.kind === 'endpoint') {
      const ep = selectedNode.item;
      if (ep.requestSchemaPointer) {
        const schemaItem = contract.schemas.find((s) => s.pointer === ep.requestSchemaPointer);
        if (schemaItem) {
          return {
            name: schemaItem.name,
            schema: schemaItem.resolvedSchema,
            endpointMethod: ep.method,
            endpointPath: ep.path,
          };
        }
      }
      const primaryResp = ep.responseSchemaPointers.find((r) => r.schema);
      if (primaryResp?.schema) {
        return {
          name: ep.operationId,
          schema: primaryResp.schema,
          endpointMethod: ep.method,
          endpointPath: ep.path,
        };
      }
    }
    return null;
  }, [selectedNode, contract.schemas]);

  const generatedPayloads = useMemo(() => {
    if (!activeSchemaContext) return null;
    return generatePayloads(activeSchemaContext.schema, activeSchemaContext.name);
  }, [activeSchemaContext]);

  const title =
    selectedNode.kind === 'schema'
      ? selectedNode.item.name
      : selectedNode.kind === 'endpoint'
        ? `${selectedNode.item.method} ${selectedNode.item.path}`
        : selectedNode.kind === 'anchor'
          ? `&${selectedNode.name}`
          : 'Issue details';

  const blastRadiusKey =
    selectedNode.kind === 'schema'
      ? selectedNode.item.pointer
      : selectedNode.kind === 'anchor'
        ? `&${selectedNode.name}`
        : null;

  const usages = blastRadiusKey ? contract.referencedBy.get(blastRadiusKey) ?? [] : [];

  const anchorInfo =
    selectedNode.kind === 'anchor' ? contract.anchors.get(selectedNode.name) ?? null : null;

  const currentPayloadObj = generatedPayloads ? generatedPayloads[payloadVariant] : null;
  const currentPayloadJson =
    currentPayloadObj !== null ? JSON.stringify(currentPayloadObj, null, 2) : '';

  return (
    <>
      <div
        onClick={onClose}
        aria-hidden="true"
        className="fixed inset-0 top-12 z-30 bg-backdrop xl:hidden"
      />
      <aside
        aria-label="Node inspector"
        style={{ width: `${width}px`, minWidth: `${MIN_INSPECTOR_WIDTH}px` }}
        className="fixed top-12 bottom-0 right-0 z-40 xl:relative xl:top-0 xl:z-auto max-w-[90vw] bg-surface border-l-hairline flex flex-col min-h-0 shrink-0"
      >
        {/* Drag-to-resize handle on the left edge */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize inspector sidebar"
          aria-valuenow={width}
          aria-valuemin={MIN_INSPECTOR_WIDTH}
          aria-valuemax={MAX_INSPECTOR_WIDTH}
          tabIndex={0}
          title="Drag to resize inspector (double-click to reset)"
          onPointerDown={(e) => {
            e.preventDefault();
            dragStartRef.current = { x: e.clientX, startWidth: width };
            setIsResizing(true);
          }}
          onDoubleClick={() => onChangeWidth(DEFAULT_INSPECTOR_WIDTH)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              onChangeWidth(Math.min(MAX_INSPECTOR_WIDTH, width + 16));
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              onChangeWidth(Math.max(MIN_INSPECTOR_WIDTH, width - 16));
            } else if (e.key === 'Home') {
              e.preventDefault();
              onChangeWidth(DEFAULT_INSPECTOR_WIDTH);
            }
          }}
          className="group absolute top-0 bottom-0 -left-0.75 w-1.5 z-10 cursor-col-resize flex items-center justify-center outline-none"
        >
          <span
            className={`w-[1.5px] h-full transition-colors ${
              isResizing
                ? 'bg-divider-strong'
                : 'bg-transparent group-hover:bg-divider-strong group-focus-visible:bg-divider-strong'
            }`}
          />
        </div>
      <div className="h-10 min-h-10 px-3 border-b-hairline flex items-center justify-between gap-2">
        <span className="font-mono text-[12px] font-semibold text-ink truncate">{title}</span>
        <button
          type="button"
          onClick={onClose}
          title="Close inspector (Escape)"
          aria-label="Close inspector"
          className="h-7 w-7 rounded-md inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-hover cursor-pointer transition-colors"
        >
          <X size={14} strokeWidth={1.6} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
        {/* Schema summary */}
        {selectedNode.kind === 'schema' && (
          <div className="bg-surface border-hairline rounded-lg overflow-hidden">
            <div className="px-2.5 py-2 border-b-hairline flex items-center justify-between text-[11px] font-semibold text-ink-muted">
              <span>Schema summary</span>
              <button
                type="button"
                onClick={() => onJumpToLine(selectedNode.item.line)}
                className="h-5 px-1.5 rounded-sm inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted hover:text-ink hover:bg-hover cursor-pointer transition-colors"
              >
                <span className="tabular-nums">Line {selectedNode.item.line}</span>
                <ArrowUpRight size={12} strokeWidth={1.6} />
              </button>
            </div>
            <div className="px-2.5 py-1.75 border-b-hairline flex items-center justify-between text-[12px]">
              <span className="text-ink-muted">Type</span>
              <span className="font-mono text-ink">{selectedNode.item.type}</span>
            </div>
            <div className="px-2.5 py-1.75 border-b-hairline flex items-center justify-between text-[12px]">
              <span className="text-ink-muted">Properties</span>
              <span className="tabular-nums text-ink">{selectedNode.item.propertyCount}</span>
            </div>
            <div className="px-2.5 py-1.75 flex items-center justify-between text-[12px]">
              <span className="text-ink-muted">Required</span>
              <span className="tabular-nums text-ink">{selectedNode.item.requiredCount}</span>
            </div>
          </div>
        )}

        {/* Endpoint metadata */}
        {selectedNode.kind === 'endpoint' && (
          <div className="bg-surface border-hairline rounded-lg overflow-hidden">
            <div className="px-2.5 py-2 border-b-hairline flex items-center justify-between text-[11px] font-semibold text-ink-muted">
              <span>Endpoint details</span>
              <button
                type="button"
                onClick={() => onJumpToLine(selectedNode.item.line)}
                className="h-5 px-1.5 rounded-sm inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted hover:text-ink hover:bg-hover cursor-pointer transition-colors"
              >
                <span className="tabular-nums">Line {selectedNode.item.line}</span>
                <ArrowUpRight size={12} strokeWidth={1.6} />
              </button>
            </div>
            <div className="px-2.5 py-1.75 border-b-hairline flex items-center justify-between text-[12px]">
              <span className="text-ink-muted">Operation</span>
              <span className="font-mono text-ink">{selectedNode.item.operationId}</span>
            </div>
            {selectedNode.item.requestSchemaPointer && (
              <button
                type="button"
                onClick={() => onSelectSchemaByPointer(selectedNode.item.requestSchemaPointer!)}
                className="w-full px-2.5 py-1.75 border-b-hairline flex items-center justify-between text-[12px] text-left hover:bg-hover cursor-pointer transition-colors"
              >
                <span className="text-ink-muted">Request</span>
                <span className="font-mono text-[11px] text-syn-ref">
                  {selectedNode.item.requestSchemaPointer.split('/').pop()}
                </span>
              </button>
            )}
            {selectedNode.item.responseSchemaPointers.map((resp, idx, arr) => (
              <button
                key={resp.status}
                type="button"
                disabled={!resp.pointer}
                onClick={() => resp.pointer && onSelectSchemaByPointer(resp.pointer)}
                className={`w-full px-2.5 py-1.75 flex items-center justify-between text-[12px] text-left transition-colors ${
                  idx < arr.length - 1 ? 'border-b-hairline' : ''
                } ${resp.pointer ? 'hover:bg-hover cursor-pointer' : 'cursor-default'}`}
              >
                <span className="font-mono tabular-nums text-ink-muted">HTTP {resp.status}</span>
                <span
                  className={`font-mono text-[11px] ${
                    resp.pointer ? 'text-syn-ref' : 'text-ink-faint'
                  }`}
                >
                  {resp.pointer ? resp.pointer.split('/').pop() : 'No body'}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Anchor resolved payload */}
        {selectedNode.kind === 'anchor' && anchorInfo && (
          <div className="bg-surface border-hairline rounded-lg overflow-hidden">
            <div className="px-2.5 py-2 border-b-hairline flex items-center justify-between text-[11px] font-semibold text-ink-muted">
              <span>Anchor payload</span>
              <span className="tabular-nums">Line {anchorInfo.line}</span>
            </div>
            <pre className="m-0 p-2.5 font-mono text-[11px] leading-normal overflow-x-auto bg-canvas text-ink max-h-60">
              {JSON.stringify(anchorInfo.value, null, 2)}
            </pre>
          </div>
        )}

        {/* Issue diagnostic */}
        {selectedNode.kind === 'issue' && (
          <div className="bg-surface border-hairline rounded-lg overflow-hidden">
            <div className="px-2.5 py-2 border-b-hairline flex items-center justify-between text-[11px] font-semibold text-ink-muted">
              <span>Diagnostic</span>
              <span className="tabular-nums text-breaking">
                L{selectedNode.item.line}:C{selectedNode.item.col}
              </span>
            </div>
            <div className="px-2.5 py-2 border-b-hairline flex flex-col gap-1 text-[12px]">
              <span className="font-medium text-breaking">{selectedNode.item.kind}</span>
              <span className="text-ink">{selectedNode.item.message}</span>
            </div>
            <div className="px-2.5 py-1.75 flex items-center justify-between gap-2 text-[12px]">
              <span className="text-ink-muted">Pointer</span>
              <span className="font-mono text-[11px] text-ink truncate">
                {selectedNode.item.pointer}
              </span>
            </div>
          </div>
        )}

        {/* Blast radius */}
        {blastRadiusKey && (
          <div className="bg-surface border-hairline rounded-lg overflow-hidden">
            <div className="px-2.5 py-2 border-b-hairline flex items-center justify-between text-[11px] font-semibold text-ink-muted">
              <span>Referenced by</span>
              <span className="tabular-nums text-[11px] font-medium px-1.5 rounded-full leading-4.5 text-ink-muted bg-subtle">
                {usages.length}
              </span>
            </div>
            {usages.length === 0 ? (
              <div className="px-2.5 py-2 text-[12px] text-ink-faint">
                No internal references found.
              </div>
            ) : (
              usages.map((u, idx) => (
                <button
                  key={`${u.pointer}-${u.line}`}
                  type="button"
                  onClick={() => onJumpToLine(u.line)}
                  className={`w-full px-2.5 py-1.75 flex items-center justify-between gap-2 text-left text-[12px] hover:bg-hover cursor-pointer transition-colors ${
                    idx < usages.length - 1 ? 'border-b-hairline' : ''
                  }`}
                >
                  <span className="font-mono text-[11px] text-ink truncate">{u.label}</span>
                  <span className="font-mono tabular-nums text-[10px] text-ink-faint shrink-0">
                    L{u.line}
                  </span>
                </button>
              ))
            )}
          </div>
        )}

        {/* Live payload & edge-case generator */}
        {activeSchemaContext && generatedPayloads && (
          <div className="bg-surface border-hairline rounded-lg overflow-hidden">
            <div className="px-2.5 py-2 border-b-hairline text-[11px] font-semibold text-ink-muted">
              Payload generator
            </div>
            <div className="p-2 border-b-hairline">
              <div className="w-full flex items-center p-0.5 gap-0.5 rounded-md bg-subtle border-hairline">
                {(
                  [
                    ['valid', 'Valid'],
                    ['edge', 'Edge case'],
                    ['malformed', 'Malformed'],
                  ] as const
                ).map(([variant, label]) => {
                  const isActive = payloadVariant === variant;
                  return (
                    <button
                      key={variant}
                      type="button"
                      onClick={() => setPayloadVariant(variant)}
                      className={`flex-1 h-6 px-1.5 rounded-sm text-[11.5px] font-medium inline-flex items-center justify-center whitespace-nowrap cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-surface text-ink border-hairline'
                          : 'text-ink-muted hover:text-ink border border-transparent'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <pre className="m-0 p-2.5 font-mono text-[11px] leading-normal overflow-x-auto bg-canvas text-ink max-h-60">
              {currentPayloadJson}
            </pre>

            <div className="grid grid-cols-3 gap-1.5 p-2 border-t-hairline bg-surface">
              <button
                type="button"
                onClick={() => copyText('json', currentPayloadJson)}
                className="h-7 px-1.5 rounded-md border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-hover text-[11.5px] font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition-colors"
              >
                {copiedKey === 'json' ? (
                  <Check size={12} strokeWidth={1.6} className="shrink-0" />
                ) : (
                  <Copy size={12} strokeWidth={1.6} className="shrink-0" />
                )}
                <span>{copiedKey === 'json' ? 'Copied' : 'JSON'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  copyText(
                    'curl',
                    toCurlSnippet(
                      activeSchemaContext.endpointMethod,
                      activeSchemaContext.endpointPath,
                      contract.serverUrl,
                      currentPayloadObj,
                    ),
                  )
                }
                className="h-7 px-1.5 rounded-md border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-hover text-[11.5px] font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition-colors"
              >
                {copiedKey === 'curl' ? (
                  <Check size={12} strokeWidth={1.6} className="shrink-0" />
                ) : (
                  <Terminal size={12} strokeWidth={1.6} className="shrink-0" />
                )}
                <span>{copiedKey === 'curl' ? 'Copied' : 'curl'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  copyText(
                    'ts',
                    toTypeScriptInterface(activeSchemaContext.name, activeSchemaContext.schema),
                  )
                }
                className="h-7 px-1.5 rounded-md border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-hover text-[11.5px] font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition-colors"
              >
                {copiedKey === 'ts' ? (
                  <Check size={12} strokeWidth={1.6} className="shrink-0" />
                ) : (
                  <FileCode2 size={12} strokeWidth={1.6} className="shrink-0" />
                )}
                <span>{copiedKey === 'ts' ? 'Copied' : 'TS type'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
      </aside>
    </>
  );
}
