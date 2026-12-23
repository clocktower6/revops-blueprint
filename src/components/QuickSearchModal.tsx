import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useBlueprintStore } from '../store/useBlueprintStore';
import { CATEGORY_META, getElementTypeDisplayName } from '../catalog/elements';
import { IconRenderer } from './IconRenderer';

export const QuickSearchModal: React.FC = () => {
  const open = useBlueprintStore((s) => s.quickSearchOpen);
  const setOpen = useBlueprintStore((s) => s.setQuickSearchOpen);
  const project = useBlueprintStore((s) => s.getActiveProject());
  const activeDiagram = useBlueprintStore((s) => s.getActiveDiagram());
  const jumpToNode = useBlueprintStore((s) => s.jumpToNode);

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches: Array<{
      diagramId: string;
      diagramName: string;
      isCurrentDiagram: boolean;
      nodeId: string;
      name: string;
      typeLabel: string;
      system: string;
      iconKey: string;
      accent: string;
    }> = [];

    for (const d of Object.values(project.diagrams)) {
      for (const n of d.nodes) {
        const typeLabel = getElementTypeDisplayName(
          n.semantics.elementType,
          project.profile,
          project.customElements
        );
        const hay = [
          n.semantics.name,
          typeLabel,
          n.semantics.associatedSystem,
          n.semantics.owner,
          n.semantics.description,
          n.semantics.notes,
        ]
          .join(' ')
          .toLowerCase();

        if (!q || hay.includes(q)) {
          matches.push({
            diagramId: d.id,
            diagramName: d.name,
            isCurrentDiagram: d.id === activeDiagram.id,
            nodeId: n.id,
            name: n.semantics.name,
            typeLabel,
            system: n.semantics.associatedSystem,
            iconKey: n.semantics.iconKey,
            accent: (CATEGORY_META[n.semantics.category] || CATEGORY_META.custom).accent,
          });
        }
      }
    }

    // Prioritize matches in the currently active diagram
    matches.sort((a, b) => Number(b.isCurrentDiagram) - Number(a.isCurrentDiagram));
    return matches.slice(0, 30);
  }, [query, project.diagrams, project.profile, project.customElements, activeDiagram.id]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 pt-20 px-4 backdrop-blur-[1px]"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-[#2C323D] bg-white dark:bg-[#181B20] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-[#262B35] px-3.5 py-2.5">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIndex((i) => Math.min(results.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && results[selectedIndex]) {
                e.preventDefault();
                const hit = results[selectedIndex];
                jumpToNode(hit.diagramId, hit.nodeId);
              } else if (e.key === 'Escape') {
                setOpen(false);
              }
            }}
            placeholder="Find elements across diagrams by name, system, owner, or type..."
            className="flex-1 bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="text-slate-400 hover:text-slate-600"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-1.5">
          {results.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              No matching elements found in this project.
            </div>
          ) : (
            results.map((r, idx) => (
              <button
                key={`${r.diagramId}_${r.nodeId}`}
                type="button"
                onClick={() => jumpToNode(r.diagramId, r.nodeId)}
                className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-xs ${
                  idx === selectedIndex
                    ? 'bg-[#F97316]/15 text-slate-900 dark:text-white'
                    : 'hover:bg-slate-50 dark:hover:bg-[#22262F] text-slate-700 dark:text-slate-200'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md"
                    style={{ backgroundColor: `${r.accent}1E`, color: r.accent }}
                  >
                    <IconRenderer iconKey={r.iconKey} className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{r.name}</div>
                    <div className="truncate text-[10.5px] text-slate-400">
                      {r.typeLabel}
                      {r.system ? ` • ${r.system}` : ''}
                    </div>
                  </div>
                </div>
                <span className="shrink-0 rounded bg-slate-100 dark:bg-[#252A34] px-2 py-0.5 text-[10px] text-slate-500 dark:text-slate-400 max-w-[140px] truncate">
                  {r.isCurrentDiagram ? 'Active Diagram' : r.diagramName}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
