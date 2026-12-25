import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  AlertCircle,
  Anchor,
  Braces,
  Route,
  Search,
} from 'lucide-react';
import type {
  ContractIssue,
  EndpointOutlineItem,
  ParsedContract,
  SchemaOutlineItem,
} from '../lib/yamlEngine';

export type SelectedNode =
  | { kind: 'endpoint'; item: EndpointOutlineItem }
  | { kind: 'schema'; item: SchemaOutlineItem }
  | { kind: 'anchor'; name: string }
  | { kind: 'issue'; item: ContractIssue };

interface OutlineRailProps {
  contract: ParsedContract;
  collapsed: boolean;
  onCloseMobile: () => void;
  selectedNode: SelectedNode | null;
  onSelectNode: (node: SelectedNode, jumpLine?: number) => void;
}

const METHOD_BADGE_CLASS: Record<string, string> = {
  GET: 'text-additive bg-additive-subtle',
  POST: 'text-syn-ref bg-syn-ref-subtle',
  DELETE: 'text-breaking bg-breaking-subtle',
  PUT: 'text-syn-anchor bg-syn-anchor-subtle',
  PATCH: 'text-syn-anchor bg-syn-anchor-subtle',
};

export function OutlineRail({
  contract,
  collapsed,
  onCloseMobile,
  selectedNode,
  onSelectNode,
}: OutlineRailProps) {
  const [filter, setFilter] = useState('');
  const [openSections, setOpenSections] = useState({
    issues: true,
    endpoints: true,
    schemas: true,
    anchors: true,
  });

  const q = filter.trim().toLowerCase();

  const filteredEndpoints = useMemo(
    () =>
      contract.endpoints.filter(
        (ep) =>
          !q ||
          ep.path.toLowerCase().includes(q) ||
          ep.method.toLowerCase().includes(q) ||
          ep.operationId.toLowerCase().includes(q),
      ),
    [contract.endpoints, q],
  );

  const filteredSchemas = useMemo(
    () =>
      contract.schemas.filter(
        (s) => !q || s.name.toLowerCase().includes(q) || s.type.toLowerCase().includes(q),
      ),
    [contract.schemas, q],
  );

  const filteredAnchors = useMemo(
    () =>
      Array.from(contract.anchors.values()).filter(
        (a) => !q || a.name.toLowerCase().includes(q),
      ),
    [contract.anchors, q],
  );

  const filteredIssues = useMemo(
    () =>
      contract.issues.filter(
        (i) => !q || i.message.toLowerCase().includes(q) || i.kind.toLowerCase().includes(q),
      ),
    [contract.issues, q],
  );

  const toggleSection = (key: keyof typeof openSections) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <>
      {!collapsed && (
        <div
          onClick={onCloseMobile}
          aria-hidden="true"
          className="fixed inset-0 top-12 z-30 bg-backdrop lg:hidden"
        />
      )}
      <aside
        aria-label="Contract outline"
        className={`bg-surface flex flex-col min-h-0 transition-[width,min-width] ${
          collapsed
            ? 'w-0 min-w-0 overflow-hidden'
            : 'fixed top-12 bottom-0 left-0 z-40 lg:static lg:z-auto w-65 min-w-65 border-r-hairline'
        }`}
      >
      <div className="px-2.5 py-2 border-b-hairline">
        <div className="relative flex items-center">
          <Search
            size={12}
            strokeWidth={1.6}
            className="absolute left-2.5 text-ink-faint pointer-events-none"
          />
          <input
            type="text"
            placeholder="Filter outline..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            aria-label="Filter outline"
            className="w-full h-6.5 pl-7 pr-2 rounded-md border-hairline bg-canvas text-ink placeholder:text-ink-faint text-[12px] outline-none focus:border-divider-strong transition-colors"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto pt-1.5 pb-4">
        {/* Issues */}
        <div className="border-b-hairline pb-1 mb-1">
          <button
            type="button"
            onClick={() => toggleSection('issues')}
            className="w-full h-7 px-2.5 flex items-center justify-between text-[11px] font-semibold text-ink-muted hover:text-ink cursor-pointer transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              {openSections.issues ? (
                <ChevronDown size={13} strokeWidth={1.6} />
              ) : (
                <ChevronRight size={13} strokeWidth={1.6} />
              )}
              <AlertCircle size={13} strokeWidth={1.6} />
              <span>Issues</span>
            </span>
            <span
              className={`tabular-nums text-[11px] font-medium px-1.5 rounded-full leading-4.5 ${
                contract.issues.length > 0
                  ? 'text-breaking bg-breaking-subtle'
                  : 'text-ink-muted bg-subtle'
              }`}
            >
              {contract.issues.length}
            </span>
          </button>

          {openSections.issues && (
            <div>
              {filteredIssues.length === 0 ? (
                <div className="pl-6 pr-2.5 py-1 text-[11px] text-ink-faint">
                  No structural issues found.
                </div>
              ) : (
                filteredIssues.map((issue) => {
                  const isSelected =
                    selectedNode?.kind === 'issue' && selectedNode.item.id === issue.id;
                  return (
                    <button
                      key={issue.id}
                      type="button"
                      onClick={() => onSelectNode({ kind: 'issue', item: issue }, issue.line)}
                      title={issue.message}
                      className={`w-full pl-5 pr-2.5 py-1.5 flex items-center justify-between gap-1.5 text-left text-[12px] text-ink cursor-pointer transition-colors hover:bg-hover ${
                        isSelected ? 'bg-active font-medium' : ''
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0 overflow-hidden">
                        <span className="w-1.5 h-1.5 rounded-full bg-breaking shrink-0" />
                        <span className="truncate">{issue.message}</span>
                      </span>
                      <span className="font-mono tabular-nums text-[10px] text-ink-faint shrink-0">
                        L{issue.line}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Endpoints */}
        <div className="border-b-hairline pb-1 mb-1">
          <button
            type="button"
            onClick={() => toggleSection('endpoints')}
            className="w-full h-7 px-2.5 flex items-center justify-between text-[11px] font-semibold text-ink-muted hover:text-ink cursor-pointer transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              {openSections.endpoints ? (
                <ChevronDown size={13} strokeWidth={1.6} />
              ) : (
                <ChevronRight size={13} strokeWidth={1.6} />
              )}
              <Route size={13} strokeWidth={1.6} />
              <span>Endpoints</span>
            </span>
            <span className="tabular-nums text-[11px] font-medium px-1.5 rounded-full leading-4.5 text-ink-muted bg-subtle">
              {filteredEndpoints.length}
            </span>
          </button>

          {openSections.endpoints &&
            filteredEndpoints.map((ep) => {
              const isSelected =
                selectedNode?.kind === 'endpoint' && selectedNode.item.id === ep.id;
              return (
                <button
                  key={ep.id}
                  type="button"
                  onClick={() => onSelectNode({ kind: 'endpoint', item: ep }, ep.line)}
                  className={`w-full pl-5 pr-2.5 py-1.5 flex items-center justify-between gap-1.5 text-left text-[12px] text-ink cursor-pointer transition-colors hover:bg-hover ${
                    isSelected ? 'bg-active font-medium' : ''
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0 overflow-hidden">
                    <span
                      className={`font-mono text-[10px] font-semibold px-1 py-px rounded-sm shrink-0 ${
                        METHOD_BADGE_CLASS[ep.method] ?? 'text-ink-muted bg-subtle'
                      }`}
                    >
                      {ep.method}
                    </span>
                    <span className="font-mono text-[11px] truncate">{ep.path}</span>
                  </span>
                  <span className="font-mono tabular-nums text-[10px] text-ink-faint shrink-0">
                    L{ep.line}
                  </span>
                </button>
              );
            })}
        </div>

        {/* Schemas */}
        <div className="border-b-hairline pb-1 mb-1">
          <button
            type="button"
            onClick={() => toggleSection('schemas')}
            className="w-full h-7 px-2.5 flex items-center justify-between text-[11px] font-semibold text-ink-muted hover:text-ink cursor-pointer transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              {openSections.schemas ? (
                <ChevronDown size={13} strokeWidth={1.6} />
              ) : (
                <ChevronRight size={13} strokeWidth={1.6} />
              )}
              <Braces size={13} strokeWidth={1.6} />
              <span>Schemas</span>
            </span>
            <span className="tabular-nums text-[11px] font-medium px-1.5 rounded-full leading-4.5 text-ink-muted bg-subtle">
              {filteredSchemas.length}
            </span>
          </button>

          {openSections.schemas &&
            filteredSchemas.map((schema) => {
              const isSelected =
                selectedNode?.kind === 'schema' && selectedNode.item.name === schema.name;
              return (
                <button
                  key={schema.id}
                  type="button"
                  onClick={() => onSelectNode({ kind: 'schema', item: schema }, schema.line)}
                  className={`w-full pl-5 pr-2.5 py-1.5 flex items-center justify-between gap-1.5 text-left text-[12px] text-ink cursor-pointer transition-colors hover:bg-hover ${
                    isSelected ? 'bg-active font-medium' : ''
                  }`}
                >
                  <span className="font-mono text-[11.5px] truncate">{schema.name}</span>
                  <span className="font-mono tabular-nums text-[10px] text-ink-faint shrink-0">
                    L{schema.line}
                  </span>
                </button>
              );
            })}
        </div>

        {/* Anchors */}
        <div>
          <button
            type="button"
            onClick={() => toggleSection('anchors')}
            className="w-full h-7 px-2.5 flex items-center justify-between text-[11px] font-semibold text-ink-muted hover:text-ink cursor-pointer transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              {openSections.anchors ? (
                <ChevronDown size={13} strokeWidth={1.6} />
              ) : (
                <ChevronRight size={13} strokeWidth={1.6} />
              )}
              <Anchor size={13} strokeWidth={1.6} />
              <span>Anchors</span>
            </span>
            <span className="tabular-nums text-[11px] font-medium px-1.5 rounded-full leading-4.5 text-ink-muted bg-subtle">
              {filteredAnchors.length}
            </span>
          </button>

          {openSections.anchors &&
            filteredAnchors.map((anchor) => {
              const isSelected =
                selectedNode?.kind === 'anchor' && selectedNode.name === anchor.name;
              return (
                <button
                  key={anchor.name}
                  type="button"
                  onClick={() => onSelectNode({ kind: 'anchor', name: anchor.name }, anchor.line)}
                  className={`w-full pl-5 pr-2.5 py-1.5 flex items-center justify-between gap-1.5 text-left text-[12px] cursor-pointer transition-colors hover:bg-hover ${
                    isSelected ? 'bg-active font-medium' : ''
                  }`}
                >
                  <span
                    className={`font-mono text-[11.5px] truncate ${
                      anchor.usedCount === 0 ? 'text-breaking' : 'text-syn-anchor'
                    }`}
                  >
                    &amp;{anchor.name}
                  </span>
                  <span className="font-mono tabular-nums text-[10px] text-ink-faint shrink-0">
                    {anchor.usedCount}x
                  </span>
                </button>
              );
            })}
        </div>
      </div>
      </aside>
    </>
  );
}
