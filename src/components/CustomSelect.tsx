import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface CustomSelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  icon?: ReactNode;
}

interface CustomSelectProps<T extends string = string> {
  value: T;
  options: CustomSelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  align?: 'left' | 'right';
  minWidthClass?: string;
  maxWidthClass?: string;
  leadingIcon?: ReactNode;
}

export function CustomSelect<T extends string = string>({
  value,
  options,
  onChange,
  ariaLabel,
  align = 'left',
  minWidthClass = 'min-w-40',
  maxWidthClass = 'max-w-55',
  leadingIcon,
}: CustomSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState<number>(() =>
    Math.max(0, options.findIndex((o) => o.value === value)),
  );
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value) ?? options[0];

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
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusedIndex((prev) => (prev + 1) % options.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusedIndex((prev) => (prev - 1 + options.length) % options.length);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const picked = options[focusedIndex];
        if (picked) {
          onChange(picked.value);
          setOpen(false);
        }
      }
    };

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, focusedIndex, options, onChange]);

  const toggleOpen = () => {
    if (!open) {
      setFocusedIndex(Math.max(0, options.findIndex((o) => o.value === value)));
    }
    setOpen((prev) => !prev);
  };

  return (
    <div ref={rootRef} className="relative inline-flex">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={toggleOpen}
        className={`h-7 px-2.5 rounded-md border-hairline bg-canvas text-ink text-[12px] font-medium inline-flex items-center justify-between gap-2 cursor-pointer transition-colors hover:bg-hover ${maxWidthClass}`}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          {selected?.icon ?? leadingIcon}
          <span className="truncate">{selected?.label ?? ''}</span>
        </span>
        <ChevronDown
          size={13}
          strokeWidth={1.6}
          className={`text-ink-muted shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className={`absolute top-[calc(100%+4px)] z-50 ${
            align === 'right' ? 'right-0' : 'left-0'
          } ${minWidthClass} max-h-64 overflow-y-auto rounded-lg bg-surface border-hairline-strong py-1`}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isFocused = idx === focusedIndex;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setFocusedIndex(idx)}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full px-2.5 py-1.5 text-left flex items-center justify-between gap-3 text-[12px] cursor-pointer transition-colors ${
                  isFocused ? 'bg-hover' : ''
                } ${isSelected ? 'text-ink font-medium' : 'text-ink-muted hover:text-ink'}`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  {opt.icon && <span className="shrink-0 text-ink-muted">{opt.icon}</span>}
                  <span className="min-w-0">
                    <span className="block truncate text-ink">{opt.label}</span>
                    {opt.description && (
                      <span className="block truncate text-[11px] text-ink-muted font-normal">
                        {opt.description}
                      </span>
                    )}
                  </span>
                </span>
                {isSelected && (
                  <Check size={13} strokeWidth={1.8} className="text-ink shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
