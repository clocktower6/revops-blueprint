import React, { useRef, useState } from 'react';
import { Node as RFNode } from '@xyflow/react';
import {
  AlertTriangle,
  ArrowDownUp,
  ArrowLeftRight,
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Grid,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Moon,
  PanelLeft,
  PanelRight,
  Plus,
  Presentation,
  Redo2,
  Search,
  Sun,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { useBlueprintStore } from '../store/useBlueprintStore';
import { PROFILE_META } from '../catalog/elements';
import {
  exportDiagramAsPdf,
  exportDiagramAsPng,
  exportInventoryAsCsv,
  exportInventoryAsMarkdown,
  exportProjectAsJson,
} from '../utils/exports';
import { validateImportedProject } from '../utils/storage';

interface TopToolbarProps {
  onOpenProjectModal: () => void;
  onRequestFitView: () => void;
  getMeasuredNodes: () => RFNode[];
  onConfirmAction: (cfg: {
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  }) => void;
}

export const TopToolbar: React.FC<TopToolbarProps> = ({
  onOpenProjectModal,
  onRequestFitView,
  getMeasuredNodes,
  onConfirmAction,
}) => {
  const projects = useBlueprintStore((s) => s.projects);
  const activeProject = useBlueprintStore((s) => s.getActiveProject());
  const activeDiagram = useBlueprintStore((s) => s.getActiveDiagram());
  const theme = useBlueprintStore((s) => s.theme);
  const toggleTheme = useBlueprintStore((s) => s.toggleTheme);
  const leftPanelOpen = useBlueprintStore((s) => s.leftPanelOpen);
  const toggleLeftPanel = useBlueprintStore((s) => s.toggleLeftPanel);
  const rightPanelOpen = useBlueprintStore((s) => s.rightPanelOpen);
  const toggleRightPanel = useBlueprintStore((s) => s.toggleRightPanel);
  const notebookOpen = useBlueprintStore((s) => s.notebookOpen);
  const notebookScope = useBlueprintStore((s) => s.notebookScope);
  const toggleNotebook = useBlueprintStore((s) => s.toggleNotebook);
  const snapToGrid = useBlueprintStore((s) => s.snapToGrid);
  const toggleSnapToGrid = useBlueprintStore((s) => s.toggleSnapToGrid);
  const togglePresentationMode = useBlueprintStore((s) => s.togglePresentationMode);
  const setQuickSearchOpen = useBlueprintStore((s) => s.setQuickSearchOpen);
  const persistenceStatus = useBlueprintStore((s) => s.persistenceStatus);
  const persistenceError = useBlueprintStore((s) => s.persistenceError);
  const undo = useBlueprintStore((s) => s.undo);
  const redo = useBlueprintStore((s) => s.redo);
  const canUndo = useBlueprintStore((s) => s.canUndo());
  const canRedo = useBlueprintStore((s) => s.canRedo());
  const autoLayout = useBlueprintStore((s) => s.autoLayout);

  const switchProject = useBlueprintStore((s) => s.switchProject);
  const duplicateProject = useBlueprintStore((s) => s.duplicateProject);
  const deleteProject = useBlueprintStore((s) => s.deleteProject);
  const importProjectAction = useBlueprintStore((s) => s.importProjectAction);

  const switchDiagram = useBlueprintStore((s) => s.switchDiagram);
  const createDiagram = useBlueprintStore((s) => s.createDiagram);
  const duplicateDiagram = useBlueprintStore((s) => s.duplicateDiagram);
  const deleteDiagram = useBlueprintStore((s) => s.deleteDiagram);
  const showToast = useBlueprintStore((s) => s.showToast);

  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [diagramMenuOpen, setDiagramMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeDiagramUnresolvedCount =
    activeDiagram.nodes.reduce(
      (ns, n) => ns + n.semantics.openQuestions.filter((q) => !q.resolved).length,
      0
    ) +
    activeProject.discoveryNotebook.filter(
      (e) =>
        e.type === 'question' && !e.resolved && e.linkedDiagramId === activeDiagram.id
    ).length;

  const projectUnresolvedCount =
    Object.values(activeProject.diagrams).reduce(
      (sum, d) =>
        sum +
        d.nodes.reduce(
          (ns, n) => ns + n.semantics.openQuestions.filter((q) => !q.resolved).length,
          0
        ),
      0
    ) +
    activeProject.discoveryNotebook.filter((e) => e.type === 'question' && !e.resolved)
      .length;

  const unresolvedCount =
    notebookScope === 'active_diagram'
      ? activeDiagramUnresolvedCount
      : projectUnresolvedCount;

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const result = validateImportedProject(text);
      if (!result.valid || !result.project) {
        showToast(
          `Import rejected: ${result.errors[0] || 'Invalid project JSON file'}`,
          'error'
        );
        return;
      }
      importProjectAction(result.project);
    } catch {
      showToast('Failed to read selected file', 'error');
    }
  };

  const runExport = async (kind: 'png' | 'pdf' | 'json' | 'md' | 'csv') => {
    setExportMenuOpen(false);
    setExporting(true);
    try {
      const measured = getMeasuredNodes();
      if (kind === 'png') {
        await exportDiagramAsPng(activeProject, activeDiagram, theme, measured);
        showToast('Exported complete diagram PNG', 'success');
      } else if (kind === 'pdf') {
        await exportDiagramAsPdf(activeProject, activeDiagram, measured);
        showToast('Exported print-friendly PDF', 'success');
      } else if (kind === 'json') {
        exportProjectAsJson(activeProject);
        showToast('Exported editable JSON project', 'success');
      } else if (kind === 'md') {
        exportInventoryAsMarkdown(activeProject, activeDiagram);
        showToast('Exported Markdown architecture inventory', 'success');
      } else if (kind === 'csv') {
        exportInventoryAsCsv(activeProject, activeDiagram);
        showToast('Exported CSV architecture inventory', 'success');
      }
    } catch (err) {
      showToast(
        `Export failed: ${err instanceof Error ? err.message : 'unknown error'}`,
        'error'
      );
    } finally {
      setExporting(false);
    }
  };

  const orderedDiagrams = activeProject.diagramOrder
    .map((id) => activeProject.diagrams[id])
    .filter(Boolean);

  return (
    <header className="relative z-30 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-200 dark:border-[#262B35] bg-white dark:bg-[#15181E] px-3 select-none">
      <input
        id="revops-import-json-input"
        data-testid="import-json-input"
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="sr-only"
        onChange={handleImportFile}
      />

      {/* Left: Brand + Project Switcher + Diagram Switcher */}
      <div className="flex items-center gap-1.5 min-w-0 shrink">
        <div
          title="RevOps Blueprint by Clock Tower 6"
          className="flex items-center gap-2 pr-2 shrink-0 border-r border-slate-200 dark:border-[#262B35]"
        >
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#F97316] text-white font-bold text-xs tracking-tight shadow-sm">
            RB
          </div>
          <div className="hidden 2xl:block leading-tight whitespace-nowrap">
            <div className="text-xs font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              RevOps Blueprint
            </div>
            <div className="text-[9.5px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
              by Clock Tower 6
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={toggleLeftPanel}
          title="Toggle Element Library"
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-[#222730] ${
            leftPanelOpen ? 'text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-[#222730]' : ''
          }`}
        >
          <PanelLeft className="w-4 h-4" />
        </button>

        {/* Project Switcher */}
        <div className="relative min-w-0">
          <button
            type="button"
            onClick={() => {
              setProjectMenuOpen((v) => !v);
              setDiagramMenuOpen(false);
              setExportMenuOpen(false);
            }}
            title={`Project: ${activeProject.name}`}
            className="flex h-8 max-w-[155px] xl:max-w-[175px] 2xl:max-w-[205px] items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2B313D] bg-slate-50 dark:bg-[#1C2028] px-2 text-xs font-semibold text-slate-900 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600 whitespace-nowrap"
          >
            <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[#F97316]" />
            <span className="truncate">{activeProject.name}</span>
            <ChevronDown className="w-3.5 h-3.5 shrink-0 text-slate-400" />
          </button>

          {projectMenuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setProjectMenuOpen(false)} />
              <div className="absolute left-0 top-9 z-50 w-72 rounded-lg border border-slate-200 dark:border-[#2C323D] bg-white dark:bg-[#181B20] shadow-xl py-1.5">
                <div className="px-3 py-1.5 border-b border-slate-100 dark:border-[#252A34] flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Local Projects
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                    <HardDrive className="w-3 h-3" /> Not cloud-synced
                  </span>
                </div>

                <div className="max-h-52 overflow-y-auto py-1">
                  {Object.values(projects).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        switchProject(p.id);
                        setProjectMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs hover:bg-slate-50 dark:hover:bg-[#22262F]"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-900 dark:text-slate-100">
                          {p.name}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {PROFILE_META[p.profile].shortLabel} •{' '}
                          {Object.keys(p.diagrams).length} diagram(s)
                        </div>
                      </div>
                      {p.id === activeProject.id && (
                        <Check className="w-3.5 h-3.5 shrink-0 text-[#F97316]" />
                      )}
                    </button>
                  ))}
                </div>

                <div className="border-t border-slate-100 dark:border-[#252A34] pt-1 mt-1 px-1.5 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setProjectMenuOpen(false);
                      onOpenProjectModal();
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium text-[#F97316] hover:bg-orange-500/10"
                  >
                    <Plus className="w-3.5 h-3.5" /> New Project / Templates
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      fileInputRef.current?.click();
                      setProjectMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#22262F]"
                  >
                    <Upload className="w-3.5 h-3.5" /> Import JSON Project
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      duplicateProject(activeProject.id);
                      setProjectMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#22262F]"
                  >
                    <Copy className="w-3.5 h-3.5" /> Duplicate Current Project
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProjectMenuOpen(false);
                      onConfirmAction({
                        title: 'Delete Project',
                        message: `Permanently delete "${activeProject.name}" and all of its diagrams from local browser storage?`,
                        confirmLabel: 'Delete Project',
                        onConfirm: () => deleteProject(activeProject.id),
                      });
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs text-red-600 dark:text-red-400 hover:bg-red-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete Current Project
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Diagram Switcher */}
        <div className="relative min-w-0">
          <button
            type="button"
            onClick={() => {
              setDiagramMenuOpen((v) => !v);
              setProjectMenuOpen(false);
              setExportMenuOpen(false);
            }}
            title={`Diagram: ${activeDiagram.name}`}
            className="flex h-8 max-w-[160px] xl:max-w-[180px] 2xl:max-w-[220px] items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2B313D] bg-white dark:bg-[#181B20] px-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5 shrink-0 text-slate-400" />
            <span className="truncate">{activeDiagram.name}</span>
            <ChevronDown className="w-3.5 h-3.5 shrink-0 text-slate-400" />
          </button>

          {diagramMenuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setDiagramMenuOpen(false)} />
              <div className="absolute left-0 top-9 z-50 w-[304px] rounded-lg border border-slate-200 dark:border-[#2C323D] bg-white dark:bg-[#181B20] shadow-xl py-1.5">
                <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Diagrams in Project
                </div>
                <div className="max-h-56 overflow-y-auto py-1">
                  {orderedDiagrams.map((d) => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between gap-1 px-2 py-1 hover:bg-slate-50 dark:hover:bg-[#22262F]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          switchDiagram(d.id);
                          setDiagramMenuOpen(false);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 px-1 py-0.5 text-left text-xs"
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                            d.id === activeDiagram.id ? 'bg-[#F97316]' : 'bg-slate-400'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="truncate font-medium text-slate-900 dark:text-slate-100">
                            {d.parentDiagramId ? '↳ ' : ''}
                            {d.name}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {d.nodes.length} elements • {d.stateTag.replace('_', ' ')}
                          </div>
                        </div>
                      </button>
                      {orderedDiagrams.length > 1 && (
                        <button
                          type="button"
                          title="Delete diagram"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDiagramMenuOpen(false);
                            onConfirmAction({
                              title: 'Delete Diagram',
                              message: `Delete diagram "${d.name}" (${d.nodes.length} elements) and any nested subprocesses owned by it?`,
                              confirmLabel: 'Delete Diagram',
                              onConfirm: () => deleteDiagram(d.id),
                            });
                          }}
                          className="p-1 text-slate-400 hover:text-red-500 rounded"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="border-t border-slate-100 dark:border-[#252A34] mt-1 pt-1 px-1.5 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      createDiagram(`Diagram ${orderedDiagrams.length + 1}`, 'working');
                      setDiagramMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium text-[#F97316] hover:bg-orange-500/10"
                  >
                    <Plus className="w-3.5 h-3.5" /> New Blank Diagram
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      duplicateDiagram(activeDiagram.id);
                      setDiagramMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#22262F]"
                  >
                    <Copy className="w-3.5 h-3.5" /> Duplicate Diagram (+ Subprocesses)
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        <span
          title={`CRM Profile: ${PROFILE_META[activeProject.profile].label}`}
          className="hidden xl:inline-flex shrink-0 items-center whitespace-nowrap rounded-md bg-slate-100 dark:bg-[#22262F] px-2 py-1 text-[10.5px] font-medium text-slate-600 dark:text-slate-300"
        >
          {PROFILE_META[activeProject.profile].shortLabel}
        </span>
      </div>

      {/* Center: Editing & Layout Controls */}
      <div className="flex shrink-0 items-center gap-1 whitespace-nowrap">
        <button
          type="button"
          onClick={undo}
          disabled={!canUndo}
          title="Undo (Ctrl/Cmd+Z)"
          aria-label="Undo"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#222730] disabled:opacity-35"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={!canRedo}
          title="Redo (Ctrl/Cmd+Shift+Z)"
          aria-label="Redo"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#222730] disabled:opacity-35"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <div className="mx-0.5 h-4 w-px shrink-0 bg-slate-200 dark:bg-[#2B313D]" />

        <button
          type="button"
          onClick={toggleSnapToGrid}
          title={snapToGrid ? 'Snap-to-Grid: On' : 'Snap-to-Grid: Off'}
          aria-label="Toggle Snap-to-Grid"
          className={`flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-xs font-medium ${
            snapToGrid
              ? 'bg-[#F97316]/15 text-[#F97316]'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#222730]'
          }`}
        >
          <Grid className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden 2xl:inline">Grid</span>
        </button>

        <button
          type="button"
          onClick={() => autoLayout('LR')}
          title="Automatic Horizontal Layout (Left-to-Right)"
          aria-label="Automatic Horizontal Layout"
          className="flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#222730]"
        >
          <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden 2xl:inline">Layout H</span>
        </button>

        <button
          type="button"
          onClick={() => autoLayout('TB')}
          title="Automatic Vertical Layout (Top-to-Bottom)"
          aria-label="Automatic Vertical Layout"
          className="flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#222730]"
        >
          <ArrowDownUp className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden 2xl:inline">Layout V</span>
        </button>

        <button
          type="button"
          onClick={onRequestFitView}
          title="Fit Diagram to View (Shift+1)"
          aria-label="Fit Diagram to View"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#222730]"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => setQuickSearchOpen(true)}
          title="Search Elements (Ctrl/Cmd+K)"
          aria-label="Search Elements"
          className="flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 dark:border-[#2B313D] bg-slate-50 dark:bg-[#1C2028] px-2 text-xs text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600"
        >
          <Search className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden 2xl:inline">Find</span>
          <kbd className="hidden xl:inline rounded bg-slate-200/70 dark:bg-[#2B313D] px-1 text-[9.5px] font-mono">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* Right: Persistence Indicator, Notebook, Export, Presentation, Theme, Inspector */}
      <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
        {persistenceStatus === 'error' ? (
          <button
            type="button"
            onClick={() => runExport('json')}
            title={persistenceError || 'Local browser save failed. Click to download JSON backup.'}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-red-500/15 px-2 py-1 text-[10.5px] font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/25"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline">Save Failed — Backup</span>
          </button>
        ) : (
          <span
            title="Saved automatically in local browser storage (not cloud-synchronized). Export JSON to back up or share."
            className="hidden 2xl:inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 text-[10px] font-medium text-slate-400"
          >
            <HardDrive className="w-3 h-3 shrink-0 text-emerald-500" />
            Saved locally
          </span>
        )}

        <button
          type="button"
          onClick={toggleNotebook}
          title={`Discovery Notebook — ${activeDiagramUnresolvedCount} unresolved in active diagram (${projectUnresolvedCount} across project)`}
          className={`relative flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-xs font-medium border transition-colors ${
            notebookOpen
              ? 'border-[#F97316] bg-[#F97316]/15 text-[#F97316]'
              : 'border-slate-200 dark:border-[#2B313D] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#222730]'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden md:inline">Notebook</span>
          {unresolvedCount > 0 && (
            <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
              {unresolvedCount}
            </span>
          )}
        </button>

        {/* Export Menu */}
        <div className="relative shrink-0">
          <button
            type="button"
            disabled={exporting}
            onClick={() => {
              setExportMenuOpen((v) => !v);
              setProjectMenuOpen(false);
              setDiagramMenuOpen(false);
            }}
            title="Export Diagram or Project"
            className="flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 dark:border-[#2B313D] px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#222730]"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden md:inline">{exporting ? 'Exporting...' : 'Export'}</span>
          </button>

          {exportMenuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setExportMenuOpen(false)} />
              <div className="absolute right-0 top-9 z-50 w-60 rounded-lg border border-slate-200 dark:border-[#2C323D] bg-white dark:bg-[#181B20] shadow-xl py-1.5 px-1.5 space-y-0.5">
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Visual Exports (Full Diagram)
                </div>
                <button
                  type="button"
                  onClick={() => runExport('png')}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#22262F]"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-[#F97316]" /> Export PNG Image
                </button>
                <button
                  type="button"
                  onClick={() => runExport('pdf')}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#22262F]"
                >
                  <FileText className="w-3.5 h-3.5 text-red-500" /> Print-Friendly PDF + Table
                </button>

                <div className="my-1 border-t border-slate-100 dark:border-[#252A34]" />
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Data & Inventory
                </div>
                <button
                  type="button"
                  onClick={() => runExport('json')}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#22262F]"
                >
                  <FileJson className="w-3.5 h-3.5 text-blue-500" /> Editable Project JSON
                </button>
                <button
                  type="button"
                  onClick={() => runExport('md')}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#22262F]"
                >
                  <FileText className="w-3.5 h-3.5 text-emerald-500" /> Markdown Inventory (.md)
                </button>
                <button
                  type="button"
                  onClick={() => runExport('csv')}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#22262F]"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-purple-500" /> Structured Inventory (.csv)
                </button>
              </div>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={togglePresentationMode}
          title="Presentation Mode (hide editing panels for screen sharing)"
          className="flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#F97316] px-2.5 text-xs font-semibold text-white hover:bg-[#EA580C] transition-colors"
        >
          <Presentation className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden lg:inline">Present</span>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-[#222730]"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={toggleRightPanel}
          title="Toggle Properties Inspector"
          aria-label="Toggle Properties Inspector"
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-[#222730] ${
            rightPanelOpen ? 'text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-[#222730]' : ''
          }`}
        >
          <PanelRight className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
