import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Node, ReactFlowProvider } from '@xyflow/react';
import { AlertTriangle, Download, RefreshCw, X } from 'lucide-react';
import { useBlueprintStore } from './store/useBlueprintStore';
import { CatalogElement } from './catalog/elements';
import { exportProjectAsJson } from './utils/exports';
import { TopToolbar } from './components/TopToolbar';
import { ElementLibrary } from './components/ElementLibrary';
import { CanvasWorkspace } from './components/CanvasWorkspace';
import { PropertiesInspector } from './components/PropertiesInspector';
import { DiscoveryNotebook } from './components/DiscoveryNotebook';
import { QuickSearchModal } from './components/QuickSearchModal';
import { ConfirmModal, ProjectModal } from './components/ProjectModal';

export default function App() {
  const theme = useBlueprintStore((s) => s.theme);
  const leftPanelOpen = useBlueprintStore((s) => s.leftPanelOpen);
  const rightPanelOpen = useBlueprintStore((s) => s.rightPanelOpen);
  const notebookOpen = useBlueprintStore((s) => s.notebookOpen);
  const presentationMode = useBlueprintStore((s) => s.presentationMode);
  const persistenceStatus = useBlueprintStore((s) => s.persistenceStatus);
  const persistenceError = useBlueprintStore((s) => s.persistenceError);
  const retryPersistence = useBlueprintStore((s) => s.retryPersistence);
  const startupWarnings = useBlueprintStore((s) => s.startupWarnings);
  const dismissStartupWarnings = useBlueprintStore((s) => s.dismissStartupWarnings);
  const activeProject = useBlueprintStore((s) => s.getActiveProject());
  const toast = useBlueprintStore((s) => s.toast);

  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [confirmConfig, setConfirmConfig] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);

  const flowApiRef = useRef<{
    fitView: () => void;
    addAtViewportCenter: (item: CatalogElement) => void;
    getMeasuredNodes: () => Node[];
  } | null>(null);

  // Synchronize light/dark class on root document element
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const handleRegisterFlowApi = useCallback(
    (api: {
      fitView: () => void;
      addAtViewportCenter: (item: CatalogElement) => void;
      getMeasuredNodes: () => Node[];
    }) => {
      flowApiRef.current = api;
    },
    []
  );

  const handleFitView = useCallback(() => {
    flowApiRef.current?.fitView();
  }, []);

  const handleClickAddElement = useCallback((item: CatalogElement) => {
    flowApiRef.current?.addAtViewportCenter(item);
  }, []);

  const handleGetMeasuredNodes = useCallback(() => {
    return flowApiRef.current?.getMeasuredNodes() || [];
  }, []);

  return (
    <ReactFlowProvider>
      <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#111317] dark:text-slate-100">
        {/* Top Toolbar (hidden during Presentation Mode) */}
        {!presentationMode && (
          <TopToolbar
            onOpenProjectModal={() => setProjectModalOpen(true)}
            onRequestFitView={handleFitView}
            getMeasuredNodes={handleGetMeasuredNodes}
            onConfirmAction={setConfirmConfig}
          />
        )}

        {/* Persistence Failure Banner (never fakes successful save) */}
        {persistenceStatus === 'error' && !presentationMode && (
          <div className="z-30 flex items-center justify-between gap-3 border-b border-red-500/30 bg-red-600 px-4 py-2 text-xs text-white">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span className="font-medium truncate">
                {persistenceError ||
                  'Unable to save changes to local browser storage. Your latest edits are only in memory.'}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => exportProjectAsJson(activeProject)}
                className="inline-flex items-center gap-1 rounded bg-white px-2.5 py-1 text-[11px] font-bold text-red-700 hover:bg-red-50"
              >
                <Download className="w-3.5 h-3.5" /> Export JSON Backup
              </button>
              <button
                type="button"
                onClick={() => retryPersistence()}
                className="inline-flex items-center gap-1 rounded border border-white/40 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
              >
                <RefreshCw className="w-3 h-3" /> Retry Save
              </button>
            </div>
          </div>
        )}

        {/* Startup Storage Validation Warnings */}
        {startupWarnings.length > 0 && !presentationMode && (
          <div className="z-30 flex items-center justify-between gap-3 border-b border-amber-500/30 bg-amber-500/15 px-4 py-1.5 text-xs text-amber-800 dark:text-amber-300">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{startupWarnings[0]}</span>
            </div>
            <button
              type="button"
              onClick={dismissStartupWarnings}
              className="rounded p-0.5 hover:bg-amber-500/20"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Main Workspace Body */}
        <div className="relative flex flex-1 min-h-0 overflow-hidden">
          {!presentationMode && leftPanelOpen && (
            <ElementLibrary onClickAddElement={handleClickAddElement} />
          )}

          <CanvasWorkspace onRegisterFlowApi={handleRegisterFlowApi} />

          {!presentationMode && rightPanelOpen && <PropertiesInspector />}

          {!presentationMode && notebookOpen && <DiscoveryNotebook />}
        </div>

        {/* Modals & Notifications */}
        <QuickSearchModal />
        <ProjectModal
          open={projectModalOpen}
          onClose={() => setProjectModalOpen(false)}
        />
        <ConfirmModal
          config={confirmConfig}
          onClose={() => setConfirmConfig(null)}
        />

        {toast && (
          <div
            role="status"
            aria-live="polite"
            className={`pointer-events-none fixed left-1/2 -translate-x-1/2 z-50 whitespace-nowrap rounded-lg border px-3.5 py-2 text-xs font-semibold shadow-lg transition-all ${
              presentationMode ? 'bottom-20' : 'bottom-5'
            } ${
              toast.tone === 'error'
                ? 'border-red-500/40 bg-red-600 text-white'
                : toast.tone === 'success'
                ? 'border-emerald-500/40 bg-emerald-600 text-white'
                : 'border-slate-200 dark:border-[#2E3440] bg-white dark:bg-[#1E222B] text-slate-900 dark:text-slate-100'
            }`}
          >
            {toast.text}
          </div>
        )}
      </div>
    </ReactFlowProvider>
  );
}
