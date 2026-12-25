import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import type { ParsedContract } from '../lib/yamlEngine';
import type { SelectedNode } from './OutlineRail';

interface CommandPaletteProps {
  open: boolean;
  contract: ParsedContract;
  onClose: () => void;
  onSelect: (node: SelectedNode, line: number) => void;
}

interface PaletteEntry {
  id: string;
  label: string;
  subtitle: string;
  line: number;
  node: SelectedNode;
}

export function CommandPalette({ open, contract, onClose, onSelect }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    }
  }, [open]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const items: PaletteEntry[] = [];
    for (const ep of contract.endpoints) {
      items.push({
        id: `ep-${ep.id}`,
        label: `${ep.method} ${ep.path}`,
        subtitle: ep.operationId,
        line: ep.line,
        node: { kind: 'endpoint', item: ep },
      });
    }
    for (const s of contract.schemas) {
      items.push({
        id: `schema-${s.name}`,
        label: s.name,
        subtitle: `Schema (${s.type})`,
        line: s.line,
        node: { kind: 'schema', item: s },
      });
    }
    for (const a of contract.anchors.values()) {
      items.push({
        id: `anchor-${a.name}`,
        label: `&${a.name}`,
        subtitle: `Anchor (${a.usedCount} references)`,
        line: a.line,
        node: { kind: 'anchor', name: a.name },
      });
    }
    return items;
  }, [contract]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) => e.label.toLowerCase().includes(q) || e.subtitle.toLowerCase().includes(q),
    );
  }, [entries, query]);

  if (!open) return null;

  const safeIndex = Math.min(activeIndex, Math.max(0, filtered.length - 1));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Jump to symbol"
      onClick={onClose}
      className="fixed inset-0 bg-backdrop flex items-start justify-center pt-[14vh] z-80"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-120 max-w-[calc(100vw-24px)] bg-surface border-hairline-strong rounded-[10px] overflow-hidden"
      >
        <div className="px-3 py-2.5 border-b-hairline flex items-center gap-2">
          <Search size={14} strokeWidth={1.6} className="text-ink-muted shrink-0" />
          <input
            ref={inputRef}
            type="text"
            placeholder="Jump to endpoint, schema, or anchor..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => Math.min(i + 1, filtered.length - 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => Math.max(i - 1, 0));
              } else if (e.key === 'Enter' && filtered[safeIndex]) {
                e.preventDefault();
                const picked = filtered[safeIndex];
                onSelect(picked.node, picked.line);
                onClose();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
            className="flex-1 bg-transparent border-none outline-none text-[13px] text-ink placeholder:text-ink-faint"
          />
          <span className="font-mono text-[10px] text-ink-faint px-1 py-px rounded-sm border-hairline bg-canvas">
            Esc
          </span>
        </div>

        <div className="max-h-80 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="py-6 px-3.5 text-center text-[12px] text-ink-muted">
              No matching endpoints, schemas, or anchors.
            </div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  onSelect(item.node, item.line);
                  onClose();
                }}
                className={`w-full px-3 py-2 flex items-center justify-between gap-2.5 text-left text-[12px] cursor-pointer transition-colors ${
                  idx < filtered.length - 1 ? 'border-b-hairline' : ''
                } ${idx === safeIndex ? 'bg-hover' : 'hover:bg-hover'}`}
              >
                <div className="min-w-0">
                  <div className="font-mono text-[12px] font-medium text-ink truncate">
                    {item.label}
                  </div>
                  <div className="text-[11px] text-ink-muted truncate">{item.subtitle}</div>
                </div>
                <span className="font-mono tabular-nums text-[10px] text-ink-faint shrink-0">
                  L{item.line}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
