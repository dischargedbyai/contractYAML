import { useEffect, useRef, useState } from 'react';
import { X, FilePlus2 } from 'lucide-react';
import { STARTER_TEMPLATES, type StarterTemplateId } from '../lib/exportFile';

interface NewFileModalProps {
  existingNames: string[];
  onClose: () => void;
  onCreateFile: (name: string, versionLabel: string, content: string) => void;
}

export function NewFileModal({
  existingNames,
  onClose,
  onCreateFile,
}: NewFileModalProps) {
  const [name, setName] = useState('');
  const [versionLabel, setVersionLabel] = useState('v1.0.0');
  const [templateId, setTemplateId] = useState<StarterTemplateId>('openapi');
  const [error, setError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameInputRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rawName = name.trim();
    if (!rawName) {
      setError('Enter a filename such as orders-api.yaml.');
      return;
    }
    const normalizedName = /\.(ya?ml)$/i.test(rawName) ? rawName : `${rawName}.yaml`;
    if (existingNames.some((n) => n.toLowerCase() === normalizedName.toLowerCase())) {
      setError(`A file named "${normalizedName}" already exists.`);
      return;
    }

    const cleanVersion = versionLabel.trim() || 'v1.0.0';
    const template =
      STARTER_TEMPLATES.find((t) => t.id === templateId) ?? STARTER_TEMPLATES[0];
    const content = template.build(normalizedName, cleanVersion);

    onCreateFile(normalizedName, cleanVersion, content);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create new YAML file"
      onClick={onClose}
      className="fixed inset-0 bg-backdrop flex items-start justify-center pt-[14vh] z-80"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-120 max-w-[calc(100vw-24px)] bg-surface border-hairline-strong rounded-[10px] overflow-hidden"
      >
        <div className="px-3.5 py-2.5 border-b-hairline flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FilePlus2 size={14} strokeWidth={1.6} className="text-ink-muted" />
            <span className="text-[13px] font-semibold text-ink">New YAML contract</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close new file dialog"
            className="h-7 w-7 rounded-md inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-hover cursor-pointer transition-colors"
          >
            <X size={14} strokeWidth={1.6} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-3.5 flex flex-col gap-3">
          <div className="grid grid-cols-[1fr_110px] gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-ink-muted">File name</span>
              <input
                ref={nameInputRef}
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="orders-api.yaml"
                className="h-8 px-2.5 rounded-md border-hairline bg-canvas text-ink placeholder:text-ink-faint font-mono text-[12px] outline-none focus:border-divider-strong transition-colors"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-ink-muted">Initial version</span>
              <input
                type="text"
                value={versionLabel}
                onChange={(e) => setVersionLabel(e.target.value)}
                placeholder="v1.0.0"
                className="h-8 px-2.5 rounded-md border-hairline bg-canvas text-ink placeholder:text-ink-faint font-mono text-[12px] outline-none focus:border-divider-strong transition-colors"
              />
            </label>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-ink-muted">Starter template</span>
            <div className="grid grid-cols-2 gap-1.5">
              {STARTER_TEMPLATES.map((tpl) => {
                const isSelected = tpl.id === templateId;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setTemplateId(tpl.id)}
                    className={`p-2 rounded-md text-left cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-active border-hairline-strong'
                        : 'bg-canvas border-hairline hover:bg-hover'
                    }`}
                  >
                    <div className="text-[12px] font-medium text-ink">{tpl.label}</div>
                    <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                      {tpl.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {error && <div className="text-[11px] text-breaking">{error}</div>}

          <div className="pt-1 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-7.5 px-3 rounded-md border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-hover text-[12px] font-medium cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-7.5 px-3 rounded-md border-hairline-strong bg-surface text-ink hover:bg-hover text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <FilePlus2 size={13} strokeWidth={1.6} />
              <span>Create file</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
