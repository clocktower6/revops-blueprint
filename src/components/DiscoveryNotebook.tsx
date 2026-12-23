import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Circle,
  Compass,
  HelpCircle,
  Lightbulb,
  ListChecks,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useBlueprintStore } from '../store/useBlueprintStore';
import { DiscoveryEntryType } from '../types/schema';

const ENTRY_META: Record<
  DiscoveryEntryType,
  { label: string; badge: string; icon: React.ComponentType<{ className?: string }> }
> = {
  note: {
    label: 'Discovery Note',
    badge: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
    icon: BookOpen,
  },
  requirement: {
    label: 'Requirement',
    badge: 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
    icon: ListChecks,
  },
  question: {
    label: 'Open Question',
    badge: 'bg-red-500/15 text-red-600 dark:text-red-400',
    icon: HelpCircle,
  },
  decision: {
    label: 'Customer Decision',
    badge: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    icon: Lightbulb,
  },
  pain_point: {
    label: 'Pain Point',
    badge: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
    icon: AlertCircle,
  },
};

export const DiscoveryNotebook: React.FC = () => {
  const project = useBlueprintStore((s) => s.getActiveProject());
  const diagram = useBlueprintStore((s) => s.getActiveDiagram());
  const selectedNodeIds = useBlueprintStore((s) => s.selectedNodeIds);
  const notebookScope = useBlueprintStore((s) => s.notebookScope);
  const setNotebookScope = useBlueprintStore((s) => s.setNotebookScope);
  const setNotebookOpen = useBlueprintStore((s) => s.setNotebookOpen);
  const addDiscoveryEntry = useBlueprintStore((s) => s.addDiscoveryEntry);
  const updateDiscoveryEntry = useBlueprintStore((s) => s.updateDiscoveryEntry);
  const deleteDiscoveryEntry = useBlueprintStore((s) => s.deleteDiscoveryEntry);
  const toggleNodeOpenQuestionResolved = useBlueprintStore(
    (s) => s.toggleNodeOpenQuestionResolved
  );
  const jumpToNode = useBlueprintStore((s) => s.jumpToNode);

  const [activeTab, setActiveTab] = useState<'questions' | 'entries'>('questions');
  const [showResolved, setShowResolved] = useState(false);
  const [filterType, setFilterType] = useState<'all' | DiscoveryEntryType>('all');

  const [newType, setNewType] = useState<DiscoveryEntryType>('note');
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [linkToCurrent, setLinkToCurrent] = useState(true);

  const selectedNode =
    selectedNodeIds.length === 1
      ? diagram.nodes.find((n) => n.id === selectedNodeIds[0])
      : undefined;

  // Aggregate open questions across ALL diagrams & nodes + project-level question entries
  const aggregatedQuestions = useMemo(() => {
    const items: Array<{
      id: string;
      source: 'node' | 'notebook';
      question: string;
      resolved: boolean;
      diagramId?: string;
      diagramName?: string;
      nodeId?: string;
      nodeName?: string;
    }> = [];

    for (const d of Object.values(project.diagrams)) {
      for (const n of d.nodes) {
        for (const q of n.semantics.openQuestions) {
          items.push({
            id: q.id,
            source: 'node',
            question: q.question,
            resolved: q.resolved,
            diagramId: d.id,
            diagramName: d.name,
            nodeId: n.id,
            nodeName: n.semantics.name,
          });
        }
      }
    }

    for (const entry of project.discoveryNotebook) {
      if (entry.type === 'question') {
        const linkedDiag = entry.linkedDiagramId
          ? project.diagrams[entry.linkedDiagramId]
          : undefined;
        const linkedNode =
          linkedDiag && entry.linkedNodeId
            ? linkedDiag.nodes.find((n) => n.id === entry.linkedNodeId)
            : undefined;
        items.push({
          id: entry.id,
          source: 'notebook',
          question: entry.content ? `${entry.title}: ${entry.content}` : entry.title,
          resolved: Boolean(entry.resolved),
          diagramId: linkedDiag?.id,
          diagramName: linkedDiag?.name,
          nodeId: linkedNode?.id,
          nodeName: linkedNode?.semantics.name,
        });
      }
    }

    return items;
  }, [project.diagrams, project.discoveryNotebook]);

  const scopedQuestions = useMemo(() => {
    if (notebookScope === 'entire_project') return aggregatedQuestions;
    return aggregatedQuestions.filter((q) => q.diagramId === diagram.id);
  }, [aggregatedQuestions, notebookScope, diagram.id]);

  const visibleQuestions = scopedQuestions.filter((q) =>
    showResolved ? true : !q.resolved
  );
  const unresolvedCount = scopedQuestions.filter((q) => !q.resolved).length;
  const activeDiagramUnresolvedCount = aggregatedQuestions.filter(
    (q) => !q.resolved && q.diagramId === diagram.id
  ).length;
  const projectUnresolvedCount = aggregatedQuestions.filter((q) => !q.resolved).length;

  const scopedEntries = useMemo(() => {
    if (notebookScope === 'entire_project') return project.discoveryNotebook;
    return project.discoveryNotebook.filter((e) => e.linkedDiagramId === diagram.id);
  }, [project.discoveryNotebook, notebookScope, diagram.id]);

  const visibleEntries = scopedEntries.filter((e) =>
    filterType === 'all' ? true : e.type === filterType
  );

  const handleAddEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    addDiscoveryEntry({
      type: newType,
      title: newTitle.trim(),
      content: newContent.trim(),
      linkedDiagramId: linkToCurrent ? diagram.id : undefined,
      linkedNodeId: linkToCurrent && selectedNode ? selectedNode.id : undefined,
    });
    setNewTitle('');
    setNewContent('');
  };

  return (
    <div className="fixed right-0 top-12 bottom-0 z-30 flex w-[420px] max-w-full flex-col border-l border-slate-200 dark:border-[#2C323D] bg-white dark:bg-[#15181E] shadow-2xl">
      {/* Drawer Header */}
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#262B35] px-4 py-3">
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-[#F97316]" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Discovery Notebook
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setNotebookOpen(false)}
          className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-[#22262F] hover:text-slate-700"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scope Toggle: Active Diagram vs Entire Project */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-[#262B35] bg-slate-50/70 dark:bg-[#111317]/60 px-4 py-2">
        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
          Scope
        </span>
        <div
          role="group"
          aria-label="Discovery Notebook Scope"
          className="inline-flex rounded-md border border-slate-200 dark:border-[#2C323D] bg-white dark:bg-[#181B20] p-0.5 text-[11px] font-medium"
        >
          <button
            type="button"
            onClick={() => setNotebookScope('active_diagram')}
            className={`rounded px-2.5 py-1 transition-colors ${
              notebookScope === 'active_diagram'
                ? 'bg-[#F97316] text-white font-semibold'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Active Diagram ({activeDiagramUnresolvedCount})
          </button>
          <button
            type="button"
            onClick={() => setNotebookScope('entire_project')}
            className={`rounded px-2.5 py-1 transition-colors ${
              notebookScope === 'entire_project'
                ? 'bg-[#F97316] text-white font-semibold'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Entire Project ({projectUnresolvedCount})
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 dark:border-[#262B35] px-4 pt-2 gap-4 text-xs font-semibold">
        <button
          type="button"
          onClick={() => setActiveTab('questions')}
          className={`pb-2 border-b-2 transition-colors ${
            activeTab === 'questions'
              ? 'border-[#F97316] text-[#F97316]'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          Open Questions ({unresolvedCount})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('entries')}
          className={`pb-2 border-b-2 transition-colors ${
            activeTab === 'entries'
              ? 'border-[#F97316] text-[#F97316]'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          Notes & Decisions ({scopedEntries.length})
        </button>
      </div>

      {/* Tab 1: Aggregated Open Questions */}
      {activeTab === 'questions' && (
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#232730] px-4 py-2 text-xs">
            <span className="truncate text-slate-500 dark:text-slate-400">
              {notebookScope === 'active_diagram'
                ? `Showing questions for "${diagram.name}"`
                : 'Aggregated across all diagrams & project'}
            </span>
            <label className="ml-2 shrink-0 inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showResolved}
                onChange={(e) => setShowResolved(e.target.checked)}
                className="accent-[#F97316]"
              />
              Show resolved
            </label>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
            {visibleQuestions.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 dark:border-[#2C323D] p-6 text-center text-xs text-slate-400">
                No {showResolved ? '' : 'unresolved '}open questions in{' '}
                {notebookScope === 'active_diagram' ? 'the active diagram' : 'this project'}.
              </div>
            ) : (
              visibleQuestions.map((item) => (
                <div
                  key={`${item.source}_${item.id}`}
                  className="rounded-lg border border-slate-200 dark:border-[#2C323D] bg-slate-50/70 dark:bg-[#1B1F27] p-3 space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (item.source === 'node' && item.diagramId && item.nodeId) {
                          toggleNodeOpenQuestionResolved(
                            item.diagramId,
                            item.nodeId,
                            item.id
                          );
                        } else {
                          updateDiscoveryEntry(item.id, { resolved: !item.resolved });
                        }
                      }}
                      className="mt-0.5 shrink-0 text-slate-400 hover:text-emerald-500"
                    >
                      {item.resolved ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <Circle className="w-4 h-4" />
                      )}
                    </button>
                    <p
                      className={`text-xs leading-relaxed ${
                        item.resolved
                          ? 'line-through text-slate-400'
                          : 'text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {item.question}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pl-6 text-[10.5px]">
                    <span className="text-slate-400">
                      {item.diagramName || 'Project-level'}
                    </span>
                    {item.diagramId && item.nodeId && (
                      <button
                        type="button"
                        onClick={() => jumpToNode(item.diagramId!, item.nodeId!)}
                        className="inline-flex items-center gap-1 rounded bg-[#F97316]/15 px-2 py-0.5 font-semibold text-[#F97316] hover:bg-[#F97316]/25"
                      >
                        <Compass className="w-3 h-3" />
                        {item.nodeName}
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Discovery Entries */}
      {activeTab === 'entries' && (
        <div className="flex flex-1 flex-col overflow-hidden">
          {/* Quick Add Entry Form */}
          <form
            onSubmit={handleAddEntry}
            className="border-b border-slate-200 dark:border-[#262B35] p-3.5 space-y-2 bg-slate-50/60 dark:bg-[#111317]/60"
          >
            <div className="flex items-center gap-2">
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as DiscoveryEntryType)}
                className="rounded-md border border-slate-200 dark:border-[#2C323D] bg-white dark:bg-[#181B20] px-2 py-1 text-xs outline-none"
              >
                {(Object.keys(ENTRY_META) as DiscoveryEntryType[]).map((t) => (
                  <option key={t} value={t}>
                    {ENTRY_META[t].label}
                  </option>
                ))}
              </select>
              <label className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={linkToCurrent}
                  onChange={(e) => setLinkToCurrent(e.target.checked)}
                  className="accent-[#F97316]"
                />
                Link to {selectedNode ? `"${selectedNode.semantics.name.slice(0, 16)}"` : 'diagram'}
              </label>
            </div>

            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Summary title..."
              className="w-full rounded-md border border-slate-200 dark:border-[#2C323D] bg-white dark:bg-[#181B20] px-2.5 py-1.5 text-xs outline-none focus:border-[#F97316]"
            />

            <textarea
              rows={2}
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="Details, context, or customer quote..."
              className="w-full rounded-md border border-slate-200 dark:border-[#2C323D] bg-white dark:bg-[#181B20] px-2.5 py-1.5 text-xs outline-none focus:border-[#F97316]"
            />

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#F97316] py-1.5 text-xs font-semibold text-white hover:bg-[#EA580C]"
            >
              <Plus className="w-3.5 h-3.5" /> Add Entry
            </button>
          </form>

          {/* Filter Pills */}
          <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-100 dark:border-[#232730] px-3 py-2">
            <button
              type="button"
              onClick={() => setFilterType('all')}
              className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold shrink-0 ${
                filterType === 'all'
                  ? 'bg-[#F97316] text-white'
                  : 'bg-slate-100 dark:bg-[#22262F] text-slate-600 dark:text-slate-300'
              }`}
            >
              All
            </button>
            {(Object.keys(ENTRY_META) as DiscoveryEntryType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFilterType(t)}
                className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold shrink-0 ${
                  filterType === t
                    ? 'bg-[#F97316] text-white'
                    : 'bg-slate-100 dark:bg-[#22262F] text-slate-600 dark:text-slate-300'
                }`}
              >
                {ENTRY_META[t].label}
              </button>
            ))}
          </div>

          {/* Entries List */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
            {visibleEntries.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 dark:border-[#2C323D] p-6 text-center text-xs text-slate-400">
                No entries recorded yet. Capture discovery notes, pain points, requirements, and decisions here.
              </div>
            ) : (
              visibleEntries.map((entry) => {
                const meta = ENTRY_META[entry.type];
                const Icon = meta.icon;
                const linkedDiag = entry.linkedDiagramId
                  ? project.diagrams[entry.linkedDiagramId]
                  : undefined;
                const linkedNode =
                  linkedDiag && entry.linkedNodeId
                    ? linkedDiag.nodes.find((n) => n.id === entry.linkedNodeId)
                    : undefined;

                return (
                  <div
                    key={entry.id}
                    className="rounded-lg border border-slate-200 dark:border-[#2C323D] bg-white dark:bg-[#1B1F27] p-3 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${meta.badge}`}
                        >
                          <Icon className="w-3 h-3" />
                          {meta.label}
                        </span>
                        {typeof entry.extensionData?.aiProvenance === 'string' && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9.5px] font-semibold ${
                              entry.extensionData.aiProvenance === 'confirmed'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : entry.extensionData.aiProvenance === 'assumption'
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                  : entry.extensionData.aiProvenance === 'subscription_flag'
                                    ? 'bg-purple-500/15 text-purple-600 dark:text-purple-400'
                                    : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                            }`}
                          >
                            {entry.extensionData.aiProvenance === 'confirmed'
                              ? 'Confirmed'
                              : entry.extensionData.aiProvenance === 'assumption'
                                ? 'AI Assumption'
                                : entry.extensionData.aiProvenance === 'subscription_flag'
                                  ? 'Subscription Check'
                                  : 'Open Question'}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteDiscoveryEntry(entry.id)}
                        className="text-slate-400 hover:text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      {entry.title}
                    </div>
                    {entry.content && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                        {entry.content}
                      </p>
                    )}
                    {linkedDiag && (
                      <div className="pt-1 flex items-center justify-between text-[10.5px] text-slate-400">
                        <span>{linkedDiag.name}</span>
                        {linkedNode && (
                          <button
                            type="button"
                            onClick={() => jumpToNode(linkedDiag.id, linkedNode.id)}
                            className="inline-flex items-center gap-1 font-semibold text-[#F97316] hover:underline"
                          >
                            <Compass className="w-3 h-3" /> {linkedNode.semantics.name}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
