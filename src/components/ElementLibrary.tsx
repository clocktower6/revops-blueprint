import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Search, X } from 'lucide-react';
import {
  APPLICATION_PRESETS,
  CATEGORY_META,
  CatalogElement,
  CORE_ELEMENTS,
  getProfileElementLabel,
} from '../catalog/elements';
import { ElementCategory } from '../types/schema';
import { useBlueprintStore } from '../store/useBlueprintStore';
import { IconRenderer } from './IconRenderer';

interface ElementLibraryProps {
  onClickAddElement: (item: CatalogElement) => void;
}

const ORDERED_CATEGORIES: ElementCategory[] = [
  'business_process',
  'crm',
  'automation',
  'systems_data',
  'people',
  'container',
];

export const ElementLibrary: React.FC<ElementLibraryProps> = ({
  onClickAddElement,
}) => {
  const project = useBlueprintStore((s) => s.getActiveProject());
  const addCustomElement = useBlueprintStore((s) => s.addCustomElement);

  const [query, setQuery] = useState('');
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    common: true,
    presets: false,
    business_process: false,
    crm: true,
    automation: false,
    systems_data: false,
    people: false,
    container: true,
    custom: true,
  });

  const [creatingCustom, setCreatingCustom] = useState(false);
  const [customLabel, setCustomLabel] = useState('');
  const [customCategory, setCustomCategory] = useState<ElementCategory>('custom');
  const [customSystem, setCustomSystem] = useState('');

  const customCatalogItems: CatalogElement[] = useMemo(
    () =>
      project.customElements.map((ce) => ({
        key: ce.key,
        label: ce.label,
        category: ce.category,
        iconKey: ce.iconKey,
        defaultSystem: ce.defaultSystem,
        description: ce.description || 'Custom RevOps element',
      })),
    [project.customElements]
  );

  const normalizedQuery = query.trim().toLowerCase();

  const matches = (el: CatalogElement) => {
    if (!normalizedQuery) return true;
    const profLabel = getProfileElementLabel(el, project.profile).toLowerCase();
    return (
      profLabel.includes(normalizedQuery) ||
      el.label.toLowerCase().includes(normalizedQuery) ||
      el.description.toLowerCase().includes(normalizedQuery) ||
      (el.presetApp?.toLowerCase().includes(normalizedQuery) ?? false)
    );
  };

  const commonElements = useMemo(
    () => CORE_ELEMENTS.filter((e) => e.common && matches(e)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [normalizedQuery, project.profile]
  );

  const filteredPresets = useMemo(
    () => APPLICATION_PRESETS.filter(matches),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [normalizedQuery, project.profile]
  );

  const toggleGroup = (key: string) =>
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));

  const handleDragStart = (e: React.DragEvent, item: CatalogElement) => {
    const resolved: CatalogElement = {
      ...item,
      label: getProfileElementLabel(item, project.profile),
    };
    e.dataTransfer.setData('application/revops-element', JSON.stringify(resolved));
    e.dataTransfer.effectAllowed = 'copy';
  };

  const renderElementRow = (el: CatalogElement) => {
    const displayLabel = getProfileElementLabel(el, project.profile);
    const catMeta = CATEGORY_META[el.category] || CATEGORY_META.custom;
    return (
      <button
        key={el.key}
        type="button"
        draggable
        onDragStart={(e) => handleDragStart(e, el)}
        onClick={() => onClickAddElement({ ...el, label: displayLabel })}
        title={`${el.description} — Click to add or drag onto canvas`}
        className="group flex w-full items-center gap-2 rounded-md border border-transparent px-2 py-1.5 text-left text-xs hover:border-slate-200 dark:hover:border-[#2E3440] hover:bg-slate-50 dark:hover:bg-[#1E222B] active:scale-[0.99] transition-all cursor-grab active:cursor-grabbing"
      >
        <div
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded"
          style={{ backgroundColor: `${catMeta.accent}1A`, color: catMeta.accent }}
        >
          <IconRenderer iconKey={el.iconKey} className="w-3.5 h-3.5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium text-slate-800 dark:text-slate-200">
            {displayLabel}
          </div>
        </div>
        <Plus className="w-3 h-3 shrink-0 text-slate-400 opacity-0 group-hover:opacity-100" />
      </button>
    );
  };

  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customLabel.trim()) return;
    addCustomElement({
      label: customLabel.trim(),
      category: customCategory,
      iconKey: 'box',
      defaultSystem: customSystem.trim() || undefined,
    });
    setCustomLabel('');
    setCustomSystem('');
    setCreatingCustom(false);
  };

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-slate-200 dark:border-[#262B35] bg-white dark:bg-[#15181E] select-none">
      {/* Search Header */}
      <div className="p-2.5 border-b border-slate-200 dark:border-[#262B35] space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Element Library
          </span>
          <button
            type="button"
            onClick={() => setCreatingCustom((v) => !v)}
            title="Create custom element type"
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-semibold text-[#F97316] hover:bg-orange-500/10"
          >
            <Plus className="w-3 h-3" /> Custom
          </button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 w-3.5 h-3.5 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search elements & apps..."
            className="w-full rounded-md border border-slate-200 dark:border-[#2B313D] bg-slate-50 dark:bg-[#1B1F27] pl-8 pr-7 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#F97316] outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2 top-2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Inline Custom Element Creator */}
        {creatingCustom && (
          <form
            onSubmit={handleCreateCustom}
            className="rounded-md border border-[#F97316]/40 bg-orange-500/5 p-2 space-y-1.5"
          >
            <div className="text-[10.5px] font-semibold text-[#F97316]">
              New Custom Element
            </div>
            <input
              value={customLabel}
              onChange={(e) => setCustomLabel(e.target.value)}
              placeholder="Element name (e.g. Billing Portal)"
              className="w-full rounded border border-slate-200 dark:border-[#2C323D] bg-white dark:bg-[#111317] px-2 py-1 text-xs outline-none focus:border-[#F97316]"
              autoFocus
            />
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value as ElementCategory)}
                className="rounded border border-slate-200 dark:border-[#2C323D] bg-white dark:bg-[#111317] px-1.5 py-1 text-[11px] outline-none"
              >
                <option value="custom">Custom</option>
                <option value="business_process">Process</option>
                <option value="crm">CRM</option>
                <option value="automation">Automation</option>
                <option value="systems_data">Systems</option>
                <option value="people">People</option>
              </select>
              <input
                value={customSystem}
                onChange={(e) => setCustomSystem(e.target.value)}
                placeholder="System (opt.)"
                className="rounded border border-slate-200 dark:border-[#2C323D] bg-white dark:bg-[#111317] px-2 py-1 text-[11px] outline-none"
              />
            </div>
            <div className="flex justify-end gap-1 pt-0.5">
              <button
                type="button"
                onClick={() => setCreatingCustom(false)}
                className="rounded px-2 py-0.5 text-[11px] text-slate-500 hover:bg-slate-200/50 dark:hover:bg-[#252A34]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded bg-[#F97316] px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-[#EA580C]"
              >
                Save
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Scrollable Sections */}
      <div className="flex-1 overflow-y-auto p-2 space-y-2">
        {/* Prominent Common Elements */}
        {commonElements.length > 0 && !normalizedQuery && (
          <div>
            <button
              type="button"
              onClick={() => toggleGroup('common')}
              className="flex w-full items-center justify-between px-1.5 py-1 text-[10.5px] font-bold uppercase tracking-wider text-[#F97316]"
            >
              <span>Common Elements</span>
              {openGroups.common ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
            {openGroups.common && (
              <div className="mt-0.5 space-y-0.5">
                {commonElements.map(renderElementRow)}
              </div>
            )}
          </div>
        )}

        {/* Application Presets */}
        {filteredPresets.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => toggleGroup('presets')}
              className="flex w-full items-center justify-between px-1.5 py-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              <span>Application Presets ({filteredPresets.length})</span>
              {normalizedQuery || openGroups.presets ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
            {(normalizedQuery || openGroups.presets) && (
              <div className="mt-0.5 space-y-0.5">
                {filteredPresets.map(renderElementRow)}
              </div>
            )}
          </div>
        )}

        {/* Semantic Categories */}
        {ORDERED_CATEGORIES.map((cat) => {
          const items = CORE_ELEMENTS.filter((e) => e.category === cat && matches(e));
          if (items.length === 0) return null;
          const isOpen = Boolean(normalizedQuery) || openGroups[cat];
          return (
            <div key={cat}>
              <button
                type="button"
                onClick={() => toggleGroup(cat)}
                className="flex w-full items-center justify-between px-1.5 py-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
              >
                <span className="flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: CATEGORY_META[cat].accent }}
                  />
                  {CATEGORY_META[cat].label}
                </span>
                {isOpen ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
              {isOpen && (
                <div className="mt-0.5 space-y-0.5">{items.map(renderElementRow)}</div>
              )}
            </div>
          );
        })}

        {/* Custom Elements */}
        {customCatalogItems.filter(matches).length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => toggleGroup('custom')}
              className="flex w-full items-center justify-between px-1.5 py-1 text-[10.5px] font-bold uppercase tracking-wider text-teal-500"
            >
              <span>Custom Elements</span>
              {openGroups.custom ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
            {openGroups.custom && (
              <div className="mt-0.5 space-y-0.5">
                {customCatalogItems.filter(matches).map(renderElementRow)}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="border-t border-slate-200 dark:border-[#262B35] px-3 py-2 text-[10.5px] text-slate-400">
        Click or drag onto canvas. Drag a handle into empty space to quick-add.
      </div>
    </aside>
  );
};
