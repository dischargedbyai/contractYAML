import { useMemo, useRef, type ChangeEvent } from 'react';
import {
  PanelLeft,
  Upload,
  Sun,
  Moon,
  Monitor,
  Search,
  FileCode2,
  Tag,
  History,
  FilePlus2,
} from 'lucide-react';
import type { AppMode, ThemePreference } from '../lib/storage';
import type { ContractDocument } from '../data/samples';
import { CustomSelect, type CustomSelectOption } from './CustomSelect';
import { ExportMenu, type ExportAction } from './ExportMenu';

interface TopBarProps {
  documents: ContractDocument[];
  activeDoc: ContractDocument;
  activeVersionId: string;
  activeVersionLabel: string;
  hasUnsavedDraft: boolean;
  onSelectDoc: (docId: string) => void;
  onSelectVersion: (versionId: string) => void;
  onOpenVersions: () => void;
  onOpenNewFile: () => void;
  onExport: (action: ExportAction) => void;
  mode: AppMode;
  onChangeMode: (mode: AppMode) => void;
  theme: ThemePreference;
  onChangeTheme: (theme: ThemePreference) => void;
  railCollapsed: boolean;
  onToggleRail: () => void;
  onUploadFile: (name: string, content: string) => void;
  onOpenCommandPalette: () => void;
}

export function TopBar({
  documents,
  activeDoc,
  activeVersionId,
  activeVersionLabel,
  hasUnsavedDraft,
  onSelectDoc,
  onSelectVersion,
  onOpenVersions,
  onOpenNewFile,
  onExport,
  mode,
  onChangeMode,
  theme,
  onChangeTheme,
  railCollapsed,
  onToggleRail,
  onUploadFile,
  onOpenCommandPalette,
}: TopBarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUploadFile(file.name, reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const docOptions = useMemo<CustomSelectOption<string>[]>(
    () =>
      documents.map((d) => ({
        value: d.id,
        label: d.name,
        description: `${d.versions.length} ${d.versions.length === 1 ? 'version' : 'versions'} · ${d.description}`,
        icon: <FileCode2 size={13} strokeWidth={1.6} />,
      })),
    [documents],
  );

  const versionOptions = useMemo<CustomSelectOption<string>[]>(
    () =>
      [...activeDoc.versions].reverse().map((v) => ({
        value: v.id,
        label: v.label,
        description: v.note,
        icon: <Tag size={12} strokeWidth={1.6} />,
      })),
    [activeDoc.versions],
  );

  const themeOptions = useMemo<CustomSelectOption<ThemePreference>[]>(
    () => [
      { value: 'light', label: 'Light', icon: <Sun size={13} strokeWidth={1.6} /> },
      { value: 'dark', label: 'Dark', icon: <Moon size={13} strokeWidth={1.6} /> },
      { value: 'system', label: 'System', icon: <Monitor size={13} strokeWidth={1.6} /> },
    ],
    [],
  );

  return (
    <header className="min-h-12 py-1.5 px-2.5 sm:px-3 flex flex-wrap lg:grid lg:grid-cols-[1fr_auto_1fr] items-center justify-between gap-2 bg-surface border-b-hairline select-none">
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-wrap">
        <button
          type="button"
          onClick={onToggleRail}
          title={railCollapsed ? 'Show outline rail' : 'Hide outline rail'}
          aria-label={railCollapsed ? 'Show outline rail' : 'Hide outline rail'}
          className="h-7 w-7 rounded-md inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-hover cursor-pointer transition-colors shrink-0"
        >
          <PanelLeft size={15} strokeWidth={1.6} />
        </button>

        <div
          className="inline-flex items-center gap-2 text-[15px] tracking-[-0.02em] text-ink whitespace-nowrap"
          aria-label="contractYAML"
        >
          <svg
            viewBox="0 0 32 32"
            fill="none"
            aria-hidden="true"
            className="w-5 h-5 shrink-0"
          >
            <rect width="32" height="32" rx="7" className="fill-ink" />
            <line
              x1="16"
              y1="7"
              x2="16"
              y2="25"
              strokeWidth="1.4"
              strokeLinecap="round"
              className="stroke-ink-muted"
            />
            <rect x="7" y="10" width="6" height="2.2" rx="1.1" className="fill-canvas" />
            <rect x="7" y="15" width="6" height="2.2" rx="1.1" className="fill-ink-muted" />
            <rect x="7" y="20" width="4.5" height="2.2" rx="1.1" className="fill-canvas" />
            <rect x="19" y="10" width="6" height="2.2" rx="1.1" className="fill-canvas" />
            <rect x="19" y="15" width="6" height="2.2" rx="1.1" className="fill-additive" />
            <circle cx="21" cy="21" r="2" className="fill-breaking" />
          </svg>
          <span className="inline-flex items-baseline">
            <span className="font-normal">contract</span>
            <span className="font-semibold">YAML</span>
          </span>
        </div>

        <span className="hidden sm:inline-block w-[0.5px] h-4.5 bg-divider shrink-0" aria-hidden="true" />

        <CustomSelect
          value={activeDoc.id}
          options={docOptions}
          onChange={onSelectDoc}
          ariaLabel="Select contract file"
          minWidthClass="min-w-52"
          maxWidthClass="max-w-44 sm:max-w-56"
        />

        <CustomSelect
          value={activeVersionId}
          options={versionOptions}
          onChange={onSelectVersion}
          ariaLabel="Select contract version"
          minWidthClass="min-w-52"
          maxWidthClass="max-w-28 sm:max-w-32"
        />

        <button
          type="button"
          onClick={onOpenVersions}
          title="Manage versions or save a new snapshot"
          className="h-7 px-2 rounded-md border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-hover text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
        >
          <History size={13} strokeWidth={1.6} />
          <span className="tabular-nums">{activeDoc.versions.length}</span>
          {hasUnsavedDraft && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-syn-anchor"
              title="Unsaved draft edits"
            />
          )}
        </button>
      </div>

      <nav className="flex items-center justify-center order-3 lg:order-2 w-full lg:w-auto" aria-label="Workspace mode">
        <div
          className="inline-flex items-center p-0.5 gap-0.5 rounded-md bg-subtle border-hairline"
          role="tablist"
        >
          {(['inspect', 'diff', 'validate'] as const).map((tab) => {
            const label =
              tab === 'inspect' ? 'Inspect' : tab === 'diff' ? 'Diff' : 'Validate';
            const isActive = mode === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onChangeMode(tab)}
                className={`h-6 px-2.5 rounded-sm text-[12px] font-medium inline-flex items-center cursor-pointer transition-colors whitespace-nowrap ${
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
      </nav>

      <div className="flex items-center justify-end gap-1.5 order-2 lg:order-3">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          title="Jump to schema or endpoint (Cmd/Ctrl+K)"
          className="h-7 px-2 rounded-md border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-hover text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <Search size={13} strokeWidth={1.6} />
          <span className="hidden sm:inline font-mono text-[10px] text-ink-faint px-1 py-px rounded-sm border-hairline bg-surface">
            ⌘K
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenNewFile}
          title="Create a new YAML contract file"
          className="h-7 px-2 rounded-md border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-hover text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <FilePlus2 size={13} strokeWidth={1.6} />
          <span className="hidden xl:inline">New</span>
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Open local YAML file (adds a new version if filename matches)"
          className="h-7 px-2 rounded-md border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-hover text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <Upload size={13} strokeWidth={1.6} />
          <span className="hidden xl:inline">Open</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".yaml,.yml,text/yaml,application/x-yaml"
          className="hidden"
          onChange={handleFileChange}
        />

        <ExportMenu
          versionLabel={activeVersionLabel}
          versionCount={activeDoc.versions.length}
          onExport={onExport}
        />

        <CustomSelect
          value={theme}
          options={themeOptions}
          onChange={onChangeTheme}
          ariaLabel="Select color theme"
          align="right"
          minWidthClass="min-w-30"
          maxWidthClass="max-w-27.5"
        />
      </div>
    </header>
  );
}
