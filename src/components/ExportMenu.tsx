import { useEffect, useRef, useState } from 'react';
import {
  Download,
  ChevronDown,
  FileCode2,
  Layers,
  Braces,
  Archive,
} from 'lucide-react';

export type ExportAction = 'authored' | 'effective' | 'json' | 'bundle';

interface ExportMenuProps {
  versionLabel: string;
  versionCount: number;
  onExport: (action: ExportAction) => void;
}

export function ExportMenu({ versionLabel, versionCount, onExport }: ExportMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const items: Array<{
    id: ExportAction;
    label: string;
    description: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'authored',
      label: `Authored YAML (${versionLabel})`,
      description: 'Raw source with comments, anchors, and $refs',
      icon: <FileCode2 size={13} strokeWidth={1.6} />,
    },
    {
      id: 'effective',
      label: `Effective YAML (${versionLabel})`,
      description: 'Flattened YAML with all aliases and $refs resolved',
      icon: <Layers size={13} strokeWidth={1.6} />,
    },
    {
      id: 'json',
      label: `Resolved JSON (${versionLabel})`,
      description: 'Formatted JSON output of the effective contract',
      icon: <Braces size={13} strokeWidth={1.6} />,
    },
    {
      id: 'bundle',
      label: `All versions bundle (${versionCount})`,
      description: 'JSON archive containing every version of this file',
      icon: <Archive size={13} strokeWidth={1.6} />,
    },
  ];

  return (
    <div ref={rootRef} className="relative inline-flex">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        title="Export YAML, resolved JSON, or version bundle"
        className="h-7 px-2 rounded-md border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-hover text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
      >
        <Download size={13} strokeWidth={1.6} />
        <span>Export</span>
        <ChevronDown
          size={12}
          strokeWidth={1.6}
          className={`transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Export options"
          className="absolute right-0 top-[calc(100%+4px)] z-50 min-w-65 rounded-lg bg-surface border-hairline-strong py-1"
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              onClick={() => {
                onExport(item.id);
                setOpen(false);
              }}
              className="w-full px-2.5 py-1.5 text-left flex items-start gap-2 hover:bg-hover cursor-pointer transition-colors"
            >
              <span className="mt-0.5 text-ink-muted shrink-0">{item.icon}</span>
              <span className="min-w-0">
                <span className="block text-[12px] font-medium text-ink truncate">
                  {item.label}
                </span>
                <span className="block text-[11px] text-ink-muted leading-snug">
                  {item.description}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
