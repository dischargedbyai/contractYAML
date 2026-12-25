import {
  lazy,
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from 'react';
import {
  INITIAL_DOCUMENTS,
  suggestNextVersionLabel,
  type ContractDocument,
  type ContractVersion,
} from './data/samples';
import { formatEffectiveYaml, parseContract } from './lib/yamlEngine';
import {
  loadActiveSelection,
  loadDocumentsAsync,
  loadInspectorWidth,
  loadLegacyDocumentsSync,
  loadMode,
  loadTheme,
  saveActiveSelection,
  saveDocumentsAsync,
  saveInspectorWidth,
  saveMode,
  saveTheme,
  type AppMode,
  type ThemePreference,
} from './lib/storage';
import { TopBar } from './components/TopBar';
import { OutlineRail, type SelectedNode } from './components/OutlineRail';
import { InspectCanvas, type InspectViewMode } from './components/InspectCanvas';
import { InspectorPanel } from './components/InspectorPanel';
import type { ExportAction } from './components/ExportMenu';
import {
  exportAuthoredYaml,
  exportEffectiveYaml,
  exportResolvedJson,
  exportVersionBundle,
} from './lib/exportFile';

const DiffCanvas = lazy(() =>
  import('./components/DiffCanvas').then((m) => ({ default: m.DiffCanvas })),
);
const ValidateCanvas = lazy(() =>
  import('./components/ValidateCanvas').then((m) => ({ default: m.ValidateCanvas })),
);
const CommandPalette = lazy(() =>
  import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette })),
);
const VersionModal = lazy(() =>
  import('./components/VersionModal').then((m) => ({ default: m.VersionModal })),
);
const NewFileModal = lazy(() =>
  import('./components/NewFileModal').then((m) => ({ default: m.NewFileModal })),
);

const LazyFallback = (
  <div className="flex-1 flex items-center justify-center bg-canvas text-[12px] text-ink-muted">
    Loading view...
  </div>
);

export function App() {
  const [theme, setTheme] = useState<ThemePreference>(() => loadTheme());
  const [mode, setMode] = useState<AppMode>(() => loadMode());
  const [inspectView, setInspectView] = useState<InspectViewMode>('preview');
  const [inspectEditing, setInspectEditing] = useState(false);
  const [railCollapsed, setRailCollapsed] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 1024,
  );
  const [inspectorWidth, setInspectorWidth] = useState<number>(() => loadInspectorWidth());
  const [commandOpen, setCommandOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [newFileOpen, setNewFileOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [documents, setDocuments] = useState<ContractDocument[]>(
    () => loadLegacyDocumentsSync() ?? INITIAL_DOCUMENTS,
  );
  const hydratedRef = useRef(false);

  const [activeDocId, setActiveDocId] = useState<string>(() => {
    const saved = loadActiveSelection();
    const docs = loadLegacyDocumentsSync() ?? INITIAL_DOCUMENTS;
    if (saved.docId && docs.some((d) => d.id === saved.docId)) {
      return saved.docId;
    }
    return docs[0].id;
  });

  const [activeVersionId, setActiveVersionId] = useState<string>(() => {
    const saved = loadActiveSelection();
    const docs = loadLegacyDocumentsSync() ?? INITIAL_DOCUMENTS;
    const doc = docs.find((d) => d.id === saved.docId) ?? docs[0];
    if (saved.versionId && doc.versions.some((v) => v.id === saved.versionId)) {
      return saved.versionId;
    }
    return doc.versions[0].id;
  });

  // Hydrate persisted version histories asynchronously from IndexedDB
  useEffect(() => {
    let active = true;
    loadDocumentsAsync().then((loaded) => {
      if (!active) return;
      hydratedRef.current = true;
      if (loaded && loaded.length > 0) {
        setDocuments(loaded);
        const saved = loadActiveSelection();
        const targetDoc = loaded.find((d) => d.id === saved.docId) ?? loaded[0];
        setActiveDocId(targetDoc.id);
        const targetVer =
          targetDoc.versions.find((v) => v.id === saved.versionId) ?? targetDoc.versions[0];
        setActiveVersionId(targetVer.id);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const [draftContent, setDraftContent] = useState<string | null>(null);
  const [diffPair, setDiffPair] = useState<{ baseId: string; targetId: string } | null>(null);

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === activeDocId) ?? documents[0],
    [documents, activeDocId],
  );

  const activeVersion = useMemo(
    () => activeDoc.versions.find((v) => v.id === activeVersionId) ?? activeDoc.versions[0],
    [activeDoc, activeVersionId],
  );

  const effectiveSource = draftContent ?? activeVersion.content;
  const deferredSource = useDeferredValue(effectiveSource);
  const hasUnsavedDraft = draftContent !== null && draftContent !== activeVersion.content;

  const parsed = useMemo(() => parseContract(deferredSource), [deferredSource]);

  const [selectedNode, setSelectedNode] = useState<SelectedNode | null>(() => {
    const initial = parseContract(INITIAL_DOCUMENTS[0].versions[0].content);
    const paymentIntent = initial.schemas.find((s) => s.name === 'PaymentIntent');
    return paymentIntent ? { kind: 'schema', item: paymentIntent } : null;
  });

  const [highlightedLine, setHighlightedLine] = useState<number | null>(null);

  // Resolve and apply theme preference via single CSS variable set on :root / [data-theme="dark"]
  useEffect(() => {
    saveTheme(theme);
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const apply = () => {
      const resolved = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
      document.documentElement.setAttribute('data-theme', resolved);
    };

    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);

  useEffect(() => {
    saveMode(mode);
  }, [mode]);

  useEffect(() => {
    saveInspectorWidth(inspectorWidth);
  }, [inspectorWidth]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    void saveDocumentsAsync(documents);
  }, [documents]);

  useEffect(() => {
    saveActiveSelection(activeDoc.id, activeVersion.id);
  }, [activeDoc.id, activeVersion.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setVersionsOpen(false);
        setNewFileOpen(false);
        setCommandOpen((open) => !open);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setMode('inspect');
        setInspectEditing(false);
        setInspectView((v) =>
          v === 'preview' ? 'authored' : v === 'authored' ? 'effective' : 'preview',
        );
        return;
      }
      if (e.key === 'Escape') {
        if (commandOpen) {
          setCommandOpen(false);
        } else if (versionsOpen) {
          setVersionsOpen(false);
        } else if (newFileOpen) {
          setNewFileOpen(false);
        } else if (selectedNode) {
          setSelectedNode(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandOpen, versionsOpen, newFileOpen, selectedNode]);

  const handleCreateNewFile = useCallback(
    (name: string, versionLabel: string, content: string) => {
      const docId = `local-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}`;
      const verId = `${docId}@${versionLabel}`;
      const newDoc: ContractDocument = {
        id: docId,
        name,
        description: 'Custom YAML contract',
        versions: [
          {
            id: verId,
            label: versionLabel,
            note: 'Initial version',
            createdAt: new Date().toISOString(),
            content,
          },
        ],
      };
      hydratedRef.current = true;
      setDocuments((prev) => [...prev, newDoc]);
      setActiveDocId(docId);
      setActiveVersionId(verId);
      setDraftContent(null);
      setMode('inspect');
      setInspectView('authored');
      setInspectEditing(true);
      setHighlightedLine(1);
      setSelectedNode(null);
    },
    [],
  );

  const handleExport = useCallback(
    (action: ExportAction) => {
      if (action === 'authored') {
        exportAuthoredYaml(activeDoc.name, activeVersion.label, effectiveSource);
      } else if (action === 'effective') {
        exportEffectiveYaml(
          activeDoc.name,
          activeVersion.label,
          formatEffectiveYaml(parsed.resolvedData, effectiveSource),
        );
      } else if (action === 'json') {
        exportResolvedJson(activeDoc.name, activeVersion.label, parsed.resolvedData);
      } else if (action === 'bundle') {
        exportVersionBundle(activeDoc);
      }
    },
    [activeDoc, activeVersion.label, effectiveSource, parsed.resolvedData],
  );

  const handleSelectDoc = useCallback(
    (docId: string) => {
      const targetDoc = documents.find((d) => d.id === docId);
      if (!targetDoc) return;
      setActiveDocId(targetDoc.id);
      setActiveVersionId(targetDoc.versions[targetDoc.versions.length - 1].id);
      setDraftContent(null);
      setInspectEditing(false);
      setHighlightedLine(null);
      setSelectedNode(null);
    },
    [documents],
  );

  const handleSelectVersion = useCallback((versionId: string) => {
    setActiveVersionId(versionId);
    setDraftContent(null);
    setInspectEditing(false);
    setHighlightedLine(null);
    setSelectedNode(null);
  }, []);

  const handleCreateVersion = useCallback(
    (label: string, note: string) => {
      const newVersion: ContractVersion = {
        id: `${activeDoc.id}@${label}-${Date.now()}`,
        label,
        note,
        createdAt: new Date().toISOString(),
        content: effectiveSource,
      };
      hydratedRef.current = true;
      setDocuments((prev) =>
        prev.map((d) =>
          d.id === activeDoc.id ? { ...d, versions: [...d.versions, newVersion] } : d,
        ),
      );
      setActiveVersionId(newVersion.id);
      setDraftContent(null);
    },
    [activeDoc.id, effectiveSource],
  );

  const handleDeleteVersion = useCallback(
    (versionId: string) => {
      hydratedRef.current = true;
      setDocuments((prev) =>
        prev.map((d) => {
          if (d.id !== activeDoc.id || d.versions.length <= 1) return d;
          const remaining = d.versions.filter((v) => v.id !== versionId);
          if (activeVersionId === versionId && remaining.length > 0) {
            setActiveVersionId(remaining[remaining.length - 1].id);
            setDraftContent(null);
          }
          return { ...d, versions: remaining };
        }),
      );
    },
    [activeDoc.id, activeVersionId],
  );

  const handleLoadLocalYaml = useCallback(
    (name: string, content: string) => {
      hydratedRef.current = true;
      const existing = documents.find((d) => d.name.toLowerCase() === name.toLowerCase());

      if (existing) {
        const nextLabel = suggestNextVersionLabel(existing.versions.map((v) => v.label));
        const newVersion: ContractVersion = {
          id: `${existing.id}@${nextLabel}-${Date.now()}`,
          label: nextLabel,
          note: `Imported ${name}`,
          createdAt: new Date().toISOString(),
          content,
        };
        setDocuments((prev) =>
          prev.map((d) =>
            d.id === existing.id ? { ...d, versions: [...d.versions, newVersion] } : d,
          ),
        );
        setActiveDocId(existing.id);
        setActiveVersionId(newVersion.id);
      } else {
        const docId = `local-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}`;
        const verId = `${docId}@v1.0.0`;
        const newDoc: ContractDocument = {
          id: docId,
          name,
          description: 'Local YAML contract',
          versions: [
            {
              id: verId,
              label: 'v1.0.0',
              note: 'Initial local import',
              createdAt: new Date().toISOString(),
              content,
            },
          ],
        };
        setDocuments((prev) => [...prev, newDoc]);
        setActiveDocId(docId);
        setActiveVersionId(verId);
      }

      setDraftContent(null);
      setMode('inspect');
      setInspectView('authored');
      setInspectEditing(false);
      setHighlightedLine(1);
      setSelectedNode(null);
    },
    [documents],
  );

  const handleSelectNode = useCallback((node: SelectedNode, jumpLine?: number) => {
    setSelectedNode(node);
    if (jumpLine) {
      setHighlightedLine(jumpLine);
      if (node.kind === 'issue' || node.kind === 'anchor') {
        setInspectView('authored');
      }
    }
  }, []);

  const handleSelectSchemaByPointer = useCallback(
    (pointer: string) => {
      const schema = parsed.schemas.find((s) => s.pointer === pointer);
      if (schema) {
        setSelectedNode({ kind: 'schema', item: schema });
        setHighlightedLine(schema.line);
      }
    },
    [parsed.schemas],
  );

  const handleSelectEndpointId = useCallback(
    (endpointId: string) => {
      const ep = parsed.endpoints.find((e) => e.id === endpointId);
      if (ep) {
        setSelectedNode({ kind: 'endpoint', item: ep });
      }
    },
    [parsed.endpoints],
  );

  const handleSelectAnchor = useCallback(
    (name: string) => {
      const anchor = parsed.anchors.get(name);
      if (anchor) {
        setSelectedNode({ kind: 'anchor', name });
        setHighlightedLine(anchor.line);
      }
    },
    [parsed.anchors],
  );

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (e.currentTarget === e.target) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (!/\.(ya?ml)$/i.test(file.name)) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        handleLoadLocalYaml(file.name, reader.result);
      }
    };
    reader.readAsText(file);
  };

  const preferredSchemaName =
    selectedNode?.kind === 'schema' ? selectedNode.item.name : undefined;

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex flex-col h-screen overflow-hidden bg-canvas text-ink"
    >
      {isDragging && (
        <div className="fixed inset-3 z-100 pointer-events-none flex items-center justify-center rounded-lg bg-surface border border-dashed border-divider-strong text-[14px] font-medium text-ink">
          Drop a .yaml or .yml contract file to inspect or add a new version
        </div>
      )}

      <TopBar
        documents={documents}
        activeDoc={activeDoc}
        activeVersionId={activeVersion.id}
        activeVersionLabel={activeVersion.label}
        hasUnsavedDraft={hasUnsavedDraft}
        onSelectDoc={handleSelectDoc}
        onSelectVersion={handleSelectVersion}
        onOpenVersions={() => setVersionsOpen(true)}
        onOpenNewFile={() => setNewFileOpen(true)}
        onExport={handleExport}
        mode={mode}
        onChangeMode={setMode}
        theme={theme}
        onChangeTheme={setTheme}
        railCollapsed={railCollapsed}
        onToggleRail={() => setRailCollapsed((c) => !c)}
        onUploadFile={handleLoadLocalYaml}
        onOpenCommandPalette={() => setCommandOpen(true)}
      />

      <main className="flex-1 flex min-h-0 overflow-hidden">
        <OutlineRail
          contract={parsed}
          collapsed={railCollapsed}
          onCloseMobile={() => setRailCollapsed(true)}
          selectedNode={selectedNode}
          onSelectNode={(node, line) => {
            handleSelectNode(node, line);
            if (mode === 'diff') setMode('inspect');
            if (window.innerWidth < 1024) setRailCollapsed(true);
          }}
        />

        {mode === 'inspect' && (
          <InspectCanvas
            contract={parsed}
            viewMode={inspectView}
            editing={inspectEditing}
            onChangeEditing={setInspectEditing}
            hasUnsavedDraft={hasUnsavedDraft}
            onChangeViewMode={setInspectView}
            highlightedLine={highlightedLine}
            onJumpToLine={(line) => {
              setInspectView('authored');
              setInspectEditing(false);
              setHighlightedLine(line);
            }}
            onSelectRefTarget={handleSelectSchemaByPointer}
            onSelectAnchor={handleSelectAnchor}
            onSelectEndpointId={handleSelectEndpointId}
            onEditSource={(next) => setDraftContent(next)}
            onSaveAsVersion={() => setVersionsOpen(true)}
            onDiscardDraft={() => setDraftContent(null)}
          />
        )}

        {mode === 'diff' && (
          <Suspense fallback={LazyFallback}>
            <DiffCanvas
              key={diffPair ? `${diffPair.baseId}:${diffPair.targetId}` : activeDoc.id}
              documents={documents}
              activeDocId={activeDoc.id}
              initialBaseVersionId={diffPair?.baseId}
              initialTargetVersionId={diffPair?.targetId}
            />
          </Suspense>
        )}

        {mode === 'validate' && (
          <Suspense fallback={LazyFallback}>
            <ValidateCanvas
              contract={parsed}
              preferredSchemaName={preferredSchemaName}
            />
          </Suspense>
        )}

        {selectedNode && mode === 'inspect' && (
          <InspectorPanel
            contract={parsed}
            selectedNode={selectedNode}
            width={inspectorWidth}
            onChangeWidth={setInspectorWidth}
            onClose={() => setSelectedNode(null)}
            onJumpToLine={(line) => {
              setInspectView('authored');
              setInspectEditing(false);
              setHighlightedLine(line);
            }}
            onSelectSchemaByPointer={handleSelectSchemaByPointer}
          />
        )}
      </main>

      {commandOpen && (
        <Suspense fallback={null}>
          <CommandPalette
            open={commandOpen}
            contract={parsed}
            onClose={() => setCommandOpen(false)}
            onSelect={(node, line) => {
              setMode('inspect');
              handleSelectNode(node, line);
            }}
          />
        </Suspense>
      )}

      {versionsOpen && (
        <Suspense fallback={null}>
          <VersionModal
            document={activeDoc}
            activeVersionId={activeVersion.id}
            hasUnsavedDraft={hasUnsavedDraft}
            onClose={() => setVersionsOpen(false)}
            onSelectVersion={handleSelectVersion}
            onCreateVersion={handleCreateVersion}
            onDeleteVersion={handleDeleteVersion}
            onDiffVersions={(baseId, targetId) => {
              setDiffPair({ baseId, targetId });
              setMode('diff');
            }}
          />
        </Suspense>
      )}

      {newFileOpen && (
        <Suspense fallback={null}>
          <NewFileModal
            existingNames={documents.map((d) => d.name)}
            onClose={() => setNewFileOpen(false)}
            onCreateFile={handleCreateNewFile}
          />
        </Suspense>
      )}
    </div>
  );
}

export default App;
