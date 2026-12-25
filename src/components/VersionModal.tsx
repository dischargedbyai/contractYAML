import { useEffect, useRef, useState } from 'react';
import { X, Plus, GitCompareArrows, Trash2, Tag, Check } from 'lucide-react';
import { suggestNextVersionLabel, type ContractDocument } from '../data/samples';

interface VersionModalProps {
  document: ContractDocument;
  activeVersionId: string;
  hasUnsavedDraft: boolean;
  onClose: () => void;
  onSelectVersion: (versionId: string) => void;
  onCreateVersion: (label: string, note: string) => void;
  onDeleteVersion: (versionId: string) => void;
  onDiffVersions: (baseVersionId: string, targetVersionId: string) => void;
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function VersionModal({
  document: doc,
  activeVersionId,
  hasUnsavedDraft,
  onClose,
  onSelectVersion,
  onCreateVersion,
  onDeleteVersion,
  onDiffVersions,
}: VersionModalProps) {
  const [label, setLabel] = useState(() =>
    suggestNextVersionLabel(doc.versions.map((v) => v.label)),
  );
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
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
    const trimmed = label.trim();
    if (!trimmed) {
      setError('Enter a version label such as v1.2.0.');
      return;
    }
    if (doc.versions.some((v) => v.label.toLowerCase() === trimmed.toLowerCase())) {
      setError(`Version "${trimmed}" already exists for ${doc.name}.`);
      return;
    }
    setError(null);
    onCreateVersion(trimmed, note.trim() || 'Manual contract snapshot');
    onClose();
  };

  const orderedVersions = [...doc.versions].reverse();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Versions for ${doc.name}`}
      onClick={onClose}
      className="fixed inset-0 bg-backdrop flex items-start justify-center pt-[12vh] z-80"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-130 max-w-[calc(100vw-24px)] bg-surface border-hairline-strong rounded-[10px] overflow-hidden flex flex-col max-h-[76vh]"
      >
        {/* Header */}
        <div className="px-3.5 py-2.5 border-b-hairline flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-ink truncate">
              Versions for <span className="font-mono">{doc.name}</span>
            </div>
            <div className="text-[11px] text-ink-muted tabular-nums">
              {doc.versions.length} {doc.versions.length === 1 ? 'version' : 'versions'} stored locally
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close versions dialog"
            className="h-7 w-7 rounded-md inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-hover cursor-pointer transition-colors"
          >
            <X size={14} strokeWidth={1.6} />
          </button>
        </div>

        {/* Create new version form */}
        <form onSubmit={handleSubmit} className="p-3.5 border-b-hairline bg-canvas flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-ink-muted">
              Save new version snapshot
            </span>
            {hasUnsavedDraft && (
              <span className="text-[11px] font-medium text-syn-anchor bg-syn-anchor-subtle px-1.5 py-px rounded-sm">
                Includes unsaved edits
              </span>
            )}
          </div>

          <div className="grid grid-cols-[130px_1fr] gap-2">
            <input
              ref={inputRef}
              type="text"
              value={label}
              onChange={(e) => {
                setLabel(e.target.value);
                if (error) setError(null);
              }}
              placeholder="v1.2.0"
              aria-label="Version label"
              className="h-7.5 px-2.5 rounded-md border-hairline bg-surface text-ink placeholder:text-ink-faint font-mono text-[12px] outline-none focus:border-divider-strong transition-colors"
            />
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Short note (optional)"
              aria-label="Version note"
              className="h-7.5 px-2.5 rounded-md border-hairline bg-surface text-ink placeholder:text-ink-faint text-[12px] outline-none focus:border-divider-strong transition-colors"
            />
          </div>

          {error && <div className="text-[11px] text-breaking">{error}</div>}

          <div className="flex justify-end">
            <button
              type="submit"
              className="h-7 px-3 rounded-md border-hairline-strong bg-surface text-ink hover:bg-hover text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Plus size={13} strokeWidth={1.6} />
              <span>Create version</span>
            </button>
          </div>
        </form>

        {/* Version history list */}
        <div className="flex-1 overflow-y-auto">
          {orderedVersions.map((ver, revIdx) => {
            const origIndex = doc.versions.findIndex((v) => v.id === ver.id);
            const prevVersion = origIndex > 0 ? doc.versions[origIndex - 1] : null;
            const isActive = ver.id === activeVersionId;
            const lineCount = ver.content.split('\n').length;

            return (
              <div
                key={ver.id}
                className={`px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                  revIdx < orderedVersions.length - 1 ? 'border-b-hairline' : ''
                } ${isActive ? 'bg-subtle' : 'hover:bg-hover'}`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectVersion(ver.id);
                    onClose();
                  }}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <Tag size={12} strokeWidth={1.6} className="text-ink-muted shrink-0" />
                    <span className="font-mono text-[12px] font-semibold text-ink">
                      {ver.label}
                    </span>
                    {isActive && (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-additive bg-additive-subtle px-1.5 py-px rounded-sm">
                        <Check size={10} strokeWidth={2} />
                        <span>Active</span>
                      </span>
                    )}
                    <span className="text-[10.5px] text-ink-faint tabular-nums">
                      {lineCount} lines · {formatDate(ver.createdAt)}
                    </span>
                  </div>
                  <div className="text-[11.5px] text-ink-muted truncate mt-0.5 pl-5">
                    {ver.note}
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  {prevVersion && (
                    <button
                      type="button"
                      onClick={() => {
                        onDiffVersions(prevVersion.id, ver.id);
                        onClose();
                      }}
                      title={`Diff ${prevVersion.label} against ${ver.label}`}
                      className="h-6.5 px-2 rounded-md border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-hover text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <GitCompareArrows size={12} strokeWidth={1.6} />
                      <span>Diff</span>
                    </button>
                  )}

                  {doc.versions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteVersion(ver.id)}
                      title={`Delete ${ver.label}`}
                      aria-label={`Delete version ${ver.label}`}
                      className="h-6.5 w-6.5 rounded-md inline-flex items-center justify-center text-ink-muted hover:text-breaking hover:bg-breaking-subtle cursor-pointer transition-colors"
                    >
                      <Trash2 size={12} strokeWidth={1.6} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
