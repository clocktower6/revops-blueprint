import { create } from 'zustand';
import {
  BlueprintEdge,
  BlueprintNode,
  CRMProfile,
  CustomElementDefinition,
  Diagram,
  DiscoveryEntry,
  DiscoveryEntryType,
  EdgeSemantics,
  EdgeVisualOverrides,
  NodeSemantics,
  NodeVisualState,
  Project,
  ProjectMetadata,
  RelationshipType,
} from '../types/schema';
import { CatalogElement, RELATIONSHIP_META } from '../catalog/elements';
import { createBlankProject, STARTER_TEMPLATES } from '../templates/starterTemplates';
import { createId } from '../utils/id';
import { applyDagreLayout, orientEdgesForLayout } from '../utils/layout';
import {
  cloneDiagramTree,
  cloneSubprocessFromMap,
  collectSubtreeDiagramIds,
} from '../utils/diagramClone';
import {
  loadActiveProjectId,
  loadStoredProjectsValidated,
  loadThemePreference,
  saveActiveProjectId,
  saveStoredProjects,
  saveThemePreference,
} from '../utils/storage';
import { validateProjectObject } from '../utils/validation';

interface ProjectSnapshot {
  diagrams: Record<string, Diagram>;
  diagramOrder: string[];
  activeDiagramId: string;
  discoveryNotebook: DiscoveryEntry[];
}

interface ClipboardData {
  nodes: BlueprintNode[];
  edges: BlueprintEdge[];
  subprocessDiagrams: Record<string, Diagram>;
}

interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'error';
}

export interface NodeDragCommit {
  id: string;
  position: { x: number; y: number };
  containerId?: string;
  updateContainer?: boolean;
}

interface BlueprintStoreState {
  projects: Record<string, Project>;
  activeProjectId: string;

  // Selection & Editing UI State
  selectedNodeIds: string[];
  selectedEdgeId: string | null;
  editingNodeId: string | null;
  focusNodeRequest: { nodeId: string; nonce: number } | null;

  // Workspace UI & Persistence Status
  theme: 'dark' | 'light';
  leftPanelOpen: boolean;
  rightPanelOpen: boolean;
  notebookOpen: boolean;
  notebookScope: 'active_diagram' | 'entire_project';
  presentationMode: boolean;
  snapToGrid: boolean;
  quickSearchOpen: boolean;
  persistenceStatus: 'saved' | 'error';
  persistenceError: string | null;
  lastSavedAt: string | null;
  startupWarnings: string[];
  toast: ToastMessage | null;

  // Project-scoped History (1 logical action = 1 undo step)
  past: Record<string, ProjectSnapshot[]>;
  future: Record<string, ProjectSnapshot[]>;
  lastCoalescedEditKey: string | null;
  lastCoalescedEditAt: number;

  // Clipboard
  clipboard: ClipboardData | null;

  // Helpers
  getActiveProject: () => Project;
  getActiveDiagram: () => Diagram;

  // Theme & Workspace toggles
  setTheme: (theme: 'dark' | 'light') => void;
  toggleTheme: () => void;
  toggleLeftPanel: () => void;
  toggleRightPanel: () => void;
  toggleNotebook: () => void;
  setNotebookOpen: (open: boolean) => void;
  setNotebookScope: (scope: 'active_diagram' | 'entire_project') => void;
  togglePresentationMode: () => void;
  setPresentationMode: (on: boolean) => void;
  toggleSnapToGrid: () => void;
  setQuickSearchOpen: (open: boolean) => void;
  retryPersistence: () => boolean;
  dismissStartupWarnings: () => void;
  showToast: (text: string, tone?: 'info' | 'success' | 'error') => void;

  // Selection & Focus
  setSelection: (nodeIds: string[], edgeId: string | null) => void;
  setEditingNodeId: (nodeId: string | null) => void;
  jumpToNode: (diagramId: string, nodeId: string) => void;

  // Project Management
  switchProject: (projectId: string) => void;
  createBlankProjectAction: (name: string, profile: CRMProfile) => void;
  createProjectFromTemplate: (templateId: string) => void;
  importProjectAction: (project: Project) => void;
  applyGeneratedProject: (project: Project) => boolean;
  renameProject: (projectId: string, name: string) => void;
  duplicateProject: (projectId: string) => void;
  deleteProject: (projectId: string) => void;
  updateProjectProfile: (profile: CRMProfile) => void;
  updateProjectMetadata: (patch: Partial<ProjectMetadata> & { description?: string }) => void;
  addCustomElement: (def: Omit<CustomElementDefinition, 'id' | 'key'>) => void;

  // Diagram Management & Subprocesses
  switchDiagram: (diagramId: string) => void;
  createDiagram: (name: string, stateTag?: Diagram['stateTag']) => void;
  duplicateDiagram: (
    diagramId: string,
    newName?: string,
    stateTag?: Diagram['stateTag']
  ) => string | null;
  renameDiagram: (diagramId: string, name: string) => void;
  updateDiagramMeta: (
    diagramId: string,
    patch: Partial<Pick<Diagram, 'name' | 'description' | 'stateTag'>>
  ) => void;
  deleteDiagram: (diagramId: string) => void;
  createOrOpenSubprocess: (nodeId: string) => string | null;
  unlinkSubprocess: (nodeId: string) => void;

  // Node & Container Operations
  addNodeFromCatalog: (
    item: CatalogElement,
    position: { x: number; y: number },
    containerId?: string
  ) => string;
  updateNodeSemantics: (
    nodeId: string,
    patch: Partial<NodeSemantics>,
    historyMode?: boolean | 'coalesce'
  ) => void;
  updateNodeVisual: (
    nodeId: string,
    patch: Partial<NodeVisualState>,
    recordHistory?: boolean
  ) => void;
  commitNodeDragStop: (commits: NodeDragCommit[]) => void;
  commitContainerResize: (
    containerId: string,
    bounds: { x: number; y: number; width: number; height: number }
  ) => void;
  assignNodeContainer: (
    nodeId: string,
    containerId: string | undefined,
    newRelativePosition: { x: number; y: number }
  ) => void;
  toggleNodeExpanded: (nodeId: string) => void;
  toggleContainerCollapsed: (containerId: string) => void;
  deleteSelected: () => void;
  deleteNodeById: (nodeId: string) => void;
  duplicateNodes: (nodeIds: string[]) => string[];
  copySelected: () => void;
  pasteClipboard: (offset?: { x: number; y: number }) => string[];

  // Edge Operations
  addEdge: (params: {
    source: string;
    target: string;
    sourceHandle?: string | null;
    targetHandle?: string | null;
    relationshipType?: RelationshipType;
    label?: string;
  }) => string;
  updateEdgeSemantics: (
    edgeId: string,
    patch: Partial<EdgeSemantics>,
    historyMode?: boolean | 'coalesce'
  ) => void;
  updateEdgeVisual: (edgeId: string, patch: Partial<EdgeVisualOverrides>) => void;
  reconnectEdge: (
    edgeId: string,
    connection: {
      source: string;
      target: string;
      sourceHandle?: string | null;
      targetHandle?: string | null;
    }
  ) => boolean;
  reverseEdgeDirection: (edgeId: string) => void;
  deleteEdgeById: (edgeId: string) => void;

  // Auto Layout & History
  autoLayout: (direction: 'LR' | 'TB') => void;
  pushHistorySnapshot: (coalesceKey?: string) => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;

  // Discovery Notebook
  addDiscoveryEntry: (entry: {
    type: DiscoveryEntryType;
    title: string;
    content: string;
    linkedDiagramId?: string;
    linkedNodeId?: string;
  }) => void;
  updateDiscoveryEntry: (id: string, patch: Partial<DiscoveryEntry>) => void;
  deleteDiscoveryEntry: (id: string) => void;
  toggleNodeOpenQuestionResolved: (
    diagramId: string,
    nodeId: string,
    questionId: string
  ) => void;
}

const MAX_HISTORY = 50;
const COALESCE_WINDOW_MS = 650;

function deepClone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val));
}

function createProjectSnapshot(project: Project): ProjectSnapshot {
  return {
    diagrams: deepClone(project.diagrams),
    diagramOrder: [...project.diagramOrder],
    activeDiagramId: project.activeDiagramId,
    discoveryNotebook: deepClone(project.discoveryNotebook),
  };
}

function persistState(
  projects: Record<string, Project>,
  activeProjectId: string
): {
  persistenceStatus: 'saved' | 'error';
  persistenceError: string | null;
  lastSavedAt: string | null;
} {
  const res = saveStoredProjects(projects);
  if (res.ok) {
    saveActiveProjectId(activeProjectId);
    return {
      persistenceStatus: 'saved',
      persistenceError: null,
      lastSavedAt: new Date().toISOString(),
    };
  }
  return {
    persistenceStatus: 'error',
    persistenceError: res.error || 'Failed to persist project to local storage.',
    lastSavedAt: null,
  };
}

function initializeWorkspace(): {
  projects: Record<string, Project>;
  activeProjectId: string;
  startupWarnings: string[];
  persistenceStatus: 'saved' | 'error';
  persistenceError: string | null;
  lastSavedAt: string | null;
} {
  const loaded = loadStoredProjectsValidated();
  if (Object.keys(loaded.projects).length > 0) {
    const savedActive = loadActiveProjectId();
    const activeId =
      savedActive && loaded.projects[savedActive]
        ? savedActive
        : Object.keys(loaded.projects)[0];
    return {
      projects: loaded.projects,
      activeProjectId: activeId,
      startupWarnings: loaded.warnings,
      persistenceStatus: 'saved',
      persistenceError: null,
      lastSavedAt: new Date().toISOString(),
    };
  }

  const starter = STARTER_TEMPLATES[0].createProject();
  const projects = { [starter.id]: starter };
  const saveRes = persistState(projects, starter.id);
  return {
    projects,
    activeProjectId: starter.id,
    startupWarnings: loaded.warnings,
    ...saveRes,
  };
}

const initialData = initializeWorkspace();

export const useBlueprintStore = create<BlueprintStoreState>((set, get) => ({
  projects: initialData.projects,
  activeProjectId: initialData.activeProjectId,

  selectedNodeIds: [],
  selectedEdgeId: null,
  editingNodeId: null,
  focusNodeRequest: null,

  theme: loadThemePreference(),
  leftPanelOpen: true,
  rightPanelOpen: true,
  notebookOpen: false,
  notebookScope: 'active_diagram',
  presentationMode: false,
  snapToGrid: true,
  quickSearchOpen: false,
  persistenceStatus: initialData.persistenceStatus,
  persistenceError: initialData.persistenceError,
  lastSavedAt: initialData.lastSavedAt,
  startupWarnings: initialData.startupWarnings,
  toast: null,

  past: {},
  future: {},
  lastCoalescedEditKey: null,
  lastCoalescedEditAt: 0,
  clipboard: null,

  getActiveProject: () => {
    const state = get();
    return state.projects[state.activeProjectId] || Object.values(state.projects)[0];
  },

  getActiveDiagram: () => {
    const project = get().getActiveProject();
    return (
      project.diagrams[project.activeDiagramId] ||
      Object.values(project.diagrams)[0]
    );
  },

  setTheme: (theme) => {
    saveThemePreference(theme);
    set({ theme });
  },

  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark';
    saveThemePreference(next);
    set({ theme: next });
  },

  toggleLeftPanel: () => set((s) => ({ leftPanelOpen: !s.leftPanelOpen })),
  toggleRightPanel: () => set((s) => ({ rightPanelOpen: !s.rightPanelOpen })),
  toggleNotebook: () => set((s) => ({ notebookOpen: !s.notebookOpen })),
  setNotebookOpen: (open) => set({ notebookOpen: open }),
  setNotebookScope: (scope) => set({ notebookScope: scope }),
  togglePresentationMode: () =>
    set((s) => ({
      presentationMode: !s.presentationMode,
      notebookOpen: false,
      quickSearchOpen: false,
    })),
  setPresentationMode: (on) =>
    set({ presentationMode: on, notebookOpen: false, quickSearchOpen: false }),
  toggleSnapToGrid: () => set((s) => ({ snapToGrid: !s.snapToGrid })),
  setQuickSearchOpen: (open) => set({ quickSearchOpen: open }),

  retryPersistence: () => {
    const state = get();
    const res = persistState(state.projects, state.activeProjectId);
    set({
      persistenceStatus: res.persistenceStatus,
      persistenceError: res.persistenceError,
      lastSavedAt: res.lastSavedAt ?? state.lastSavedAt,
    });
    if (res.persistenceStatus === 'saved') {
      get().showToast('Saved to local browser storage', 'success');
      return true;
    }
    get().showToast(res.persistenceError || 'Save failed', 'error');
    return false;
  },

  dismissStartupWarnings: () => set({ startupWarnings: [] }),

  showToast: (text, tone = 'info') => {
    const id = createId('toast');
    set({ toast: { id, text, tone } });
    setTimeout(() => {
      if (get().toast?.id === id) {
        set({ toast: null });
      }
    }, 3200);
  },

  setSelection: (nodeIds, edgeId) => {
    const { selectedNodeIds, selectedEdgeId } = get();
    if (
      selectedEdgeId === edgeId &&
      selectedNodeIds.length === nodeIds.length &&
      selectedNodeIds.every((id, idx) => id === nodeIds[idx])
    ) {
      return;
    }
    set({ selectedNodeIds: nodeIds, selectedEdgeId: edgeId });
  },

  setEditingNodeId: (nodeId) => set({ editingNodeId: nodeId }),

  jumpToNode: (diagramId, nodeId) => {
    const project = get().getActiveProject();
    if (!project.diagrams[diagramId]) return;
    if (project.activeDiagramId !== diagramId) {
      get().switchDiagram(diagramId);
    }
    set({
      selectedNodeIds: [nodeId],
      selectedEdgeId: null,
      focusNodeRequest: { nodeId, nonce: Date.now() },
      quickSearchOpen: false,
    });
  },

  // --- Project-Level History (Undo / Redo) ---
  pushHistorySnapshot: (coalesceKey) => {
    const state = get();
    const now = Date.now();
    if (
      coalesceKey &&
      state.lastCoalescedEditKey === coalesceKey &&
      now - state.lastCoalescedEditAt < COALESCE_WINDOW_MS
    ) {
      set({ lastCoalescedEditAt: now });
      return;
    }

    const project = state.getActiveProject();
    const snap = createProjectSnapshot(project);
    set((s) => {
      const prevList = s.past[project.id] || [];
      return {
        past: {
          ...s.past,
          [project.id]: [...prevList.slice(-(MAX_HISTORY - 1)), snap],
        },
        future: { ...s.future, [project.id]: [] },
        lastCoalescedEditKey: coalesceKey || null,
        lastCoalescedEditAt: coalesceKey ? now : 0,
      };
    });
  },

  canUndo: () => {
    const project = get().getActiveProject();
    return (get().past[project.id]?.length || 0) > 0;
  },

  canRedo: () => {
    const project = get().getActiveProject();
    return (get().future[project.id]?.length || 0) > 0;
  },

  undo: () => {
    const state = get();
    const project = state.getActiveProject();
    const stack = state.past[project.id] || [];
    if (stack.length === 0) return;

    const previous = stack[stack.length - 1];
    const currentSnap = createProjectSnapshot(project);

    const updatedProject: Project = {
      ...project,
      diagrams: previous.diagrams,
      diagramOrder: previous.diagramOrder,
      activeDiagramId: previous.diagrams[previous.activeDiagramId]
        ? previous.activeDiagramId
        : previous.diagramOrder[0],
      discoveryNotebook: previous.discoveryNotebook,
      updatedAt: new Date().toISOString(),
    };

    const updatedProjects = { ...state.projects, [project.id]: updatedProject };
    const pState = persistState(updatedProjects, project.id);

    set({
      projects: updatedProjects,
      persistenceStatus: pState.persistenceStatus,
      persistenceError: pState.persistenceError,
      lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      past: { ...state.past, [project.id]: stack.slice(0, -1) },
      future: {
        ...state.future,
        [project.id]: [...(state.future[project.id] || []), currentSnap],
      },
      lastCoalescedEditKey: null,
      selectedNodeIds: [],
      selectedEdgeId: null,
    });
  },

  redo: () => {
    const state = get();
    const project = state.getActiveProject();
    const futureStack = state.future[project.id] || [];
    if (futureStack.length === 0) return;

    const nextSnap = futureStack[futureStack.length - 1];
    const currentSnap = createProjectSnapshot(project);

    const updatedProject: Project = {
      ...project,
      diagrams: nextSnap.diagrams,
      diagramOrder: nextSnap.diagramOrder,
      activeDiagramId: nextSnap.diagrams[nextSnap.activeDiagramId]
        ? nextSnap.activeDiagramId
        : nextSnap.diagramOrder[0],
      discoveryNotebook: nextSnap.discoveryNotebook,
      updatedAt: new Date().toISOString(),
    };

    const updatedProjects = { ...state.projects, [project.id]: updatedProject };
    const pState = persistState(updatedProjects, project.id);

    set({
      projects: updatedProjects,
      persistenceStatus: pState.persistenceStatus,
      persistenceError: pState.persistenceError,
      lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      past: {
        ...state.past,
        [project.id]: [...(state.past[project.id] || []), currentSnap],
      },
      future: { ...state.future, [project.id]: futureStack.slice(0, -1) },
      lastCoalescedEditKey: null,
      selectedNodeIds: [],
      selectedEdgeId: null,
    });
  },

  // --- Project Management ---
  switchProject: (projectId) => {
    if (!get().projects[projectId]) return;
    saveActiveProjectId(projectId);
    set({
      activeProjectId: projectId,
      selectedNodeIds: [],
      selectedEdgeId: null,
      editingNodeId: null,
      lastCoalescedEditKey: null,
    });
  },

  createBlankProjectAction: (name, profile) => {
    const project = createBlankProject(name, profile);
    set((state) => {
      const projects = { ...state.projects, [project.id]: project };
      const pState = persistState(projects, project.id);
      return {
        projects,
        activeProjectId: project.id,
        selectedNodeIds: [],
        selectedEdgeId: null,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
    get().showToast(`Created project "${project.name}"`, 'success');
  },

  createProjectFromTemplate: (templateId) => {
    const tpl = STARTER_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const project = tpl.createProject();
    set((state) => {
      const projects = { ...state.projects, [project.id]: project };
      const pState = persistState(projects, project.id);
      return {
        projects,
        activeProjectId: project.id,
        selectedNodeIds: [],
        selectedEdgeId: null,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
    get().showToast(`Loaded template "${project.name}"`, 'success');
  },

  importProjectAction: (project) => {
    const existingProjects = get().projects;
    const hasIdCollision = Boolean(existingProjects[project.id]);
    const existingNames = new Set(
      Object.values(existingProjects).map((p) => p.name.trim().toLowerCase())
    );
    const hasNameCollision = existingNames.has(project.name.trim().toLowerCase());

    const buildImportedName = (rawName: string): string => {
      if (!hasIdCollision && !hasNameCollision) return rawName;
      const base =
        rawName.replace(/\s*\(Imported(?:\s+\d+)?\)\s*$/i, '').trim() || rawName.trim();
      const first = `${base} (Imported)`;
      if (!existingNames.has(first.toLowerCase())) return first;
      let idx = 2;
      while (existingNames.has(`${base} (Imported ${idx})`.toLowerCase())) {
        idx += 1;
      }
      return `${base} (Imported ${idx})`;
    };

    const imported: Project = {
      ...deepClone(project),
      id: hasIdCollision ? createId('proj') : project.id,
      name: buildImportedName(project.name),
    };

    set((state) => {
      const projects = { ...state.projects, [imported.id]: imported };
      const pState = persistState(projects, imported.id);
      return {
        projects,
        activeProjectId: imported.id,
        selectedNodeIds: [],
        selectedEdgeId: null,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
    get().showToast(`Imported "${imported.name}"`, 'success');
  },

  applyGeneratedProject: (project) => {
    const validation = validateProjectObject(project);
    if (!validation.valid || !validation.project) {
      get().showToast(
        validation.errors[0] || 'Generated project failed validation and was not applied.',
        'error'
      );
      return false;
    }

    const existingProjects = get().projects;
    const validProject = deepClone(validation.project);
    if (existingProjects[validProject.id]) {
      validProject.id = createId('proj');
    }

    set((state) => {
      const projects = { ...state.projects, [validProject.id]: validProject };
      const pState = persistState(projects, validProject.id);
      return {
        projects,
        activeProjectId: validProject.id,
        selectedNodeIds: [],
        selectedEdgeId: null,
        editingNodeId: null,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
    get().showToast(`Created AI blueprint "${validProject.name}"`, 'success');
    return true;
  },

  renameProject: (projectId, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    set((state) => {
      const proj = state.projects[projectId];
      if (!proj) return state;
      const projects = {
        ...state.projects,
        [projectId]: { ...proj, name: trimmed, updatedAt: new Date().toISOString() },
      };
      const pState = persistState(projects, state.activeProjectId);
      return {
        projects,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  duplicateProject: (projectId) => {
    const src = get().projects[projectId];
    if (!src) return;
    const now = new Date().toISOString();
    const copy: Project = deepClone(src);
    copy.id = createId('proj');
    copy.name = `${src.name} (Copy)`;
    copy.createdAt = now;
    copy.updatedAt = now;

    set((state) => {
      const projects = { ...state.projects, [copy.id]: copy };
      const pState = persistState(projects, copy.id);
      return {
        projects,
        activeProjectId: copy.id,
        selectedNodeIds: [],
        selectedEdgeId: null,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
    get().showToast(`Duplicated project as "${copy.name}"`, 'success');
  },

  deleteProject: (projectId) => {
    set((state) => {
      const ids = Object.keys(state.projects);
      if (ids.length <= 1) {
        const fresh = createBlankProject('New RevOps Blueprint', 'crm_agnostic');
        const projects = { [fresh.id]: fresh };
        const pState = persistState(projects, fresh.id);
        return {
          projects,
          activeProjectId: fresh.id,
          selectedNodeIds: [],
          selectedEdgeId: null,
          persistenceStatus: pState.persistenceStatus,
          persistenceError: pState.persistenceError,
          lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
        };
      }
      const nextProjects = { ...state.projects };
      delete nextProjects[projectId];
      const nextActive =
        state.activeProjectId === projectId
          ? Object.keys(nextProjects)[0]
          : state.activeProjectId;
      const pState = persistState(nextProjects, nextActive);
      return {
        projects: nextProjects,
        activeProjectId: nextActive,
        selectedNodeIds: [],
        selectedEdgeId: null,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
    get().showToast('Project deleted', 'info');
  },

  updateProjectProfile: (profile) => {
    set((state) => {
      const proj = state.getActiveProject();
      const updated = { ...proj, profile, updatedAt: new Date().toISOString() };
      const projects = { ...state.projects, [proj.id]: updated };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  updateProjectMetadata: (patch) => {
    set((state) => {
      const proj = state.getActiveProject();
      const { description, ...metaPatch } = patch;
      const updated: Project = {
        ...proj,
        description: description !== undefined ? description : proj.description,
        metadata: { ...proj.metadata, ...metaPatch },
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updated };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  addCustomElement: (def) => {
    const key = `custom_${createId('el')}`;
    const newDef: CustomElementDefinition = {
      id: createId('cdef'),
      key,
      label: def.label.trim(),
      category: def.category,
      iconKey: def.iconKey || 'box',
      defaultSystem: def.defaultSystem,
      description: def.description,
    };
    set((state) => {
      const proj = state.getActiveProject();
      const updated: Project = {
        ...proj,
        customElements: [...proj.customElements, newDef],
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updated };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
    get().showToast(`Added custom element "${newDef.label}"`, 'success');
  },

  // --- Diagrams & Nested Subprocesses ---
  switchDiagram: (diagramId) => {
    set((state) => {
      const proj = state.getActiveProject();
      if (!proj.diagrams[diagramId]) return state;
      const updated = { ...proj, activeDiagramId: diagramId };
      const projects = { ...state.projects, [proj.id]: updated };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        selectedNodeIds: [],
        selectedEdgeId: null,
        editingNodeId: null,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  createDiagram: (name, stateTag = 'working') => {
    get().pushHistorySnapshot();
    const now = new Date().toISOString();
    const id = createId('diag');
    const newDiag: Diagram = {
      id,
      name: name.trim() || 'New Diagram',
      description: '',
      stateTag,
      nodes: [],
      edges: [],
      createdAt: now,
      updatedAt: now,
    };
    set((state) => {
      const proj = state.getActiveProject();
      const updated: Project = {
        ...proj,
        diagrams: { ...proj.diagrams, [id]: newDiag },
        diagramOrder: [...proj.diagramOrder, id],
        activeDiagramId: id,
        updatedAt: now,
      };
      const projects = { ...state.projects, [proj.id]: updated };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        selectedNodeIds: [],
        selectedEdgeId: null,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  duplicateDiagram: (diagramId, newName, stateTag) => {
    const proj = get().getActiveProject();
    const cloned = cloneDiagramTree(proj, diagramId, {
      newRootName: newName,
      newStateTag: stateTag,
      includeNotebookEntries: true,
    });
    if (!cloned) return null;

    get().pushHistorySnapshot();
    const now = new Date().toISOString();

    set((state) => {
      const p = state.getActiveProject();
      const updated: Project = {
        ...p,
        diagrams: { ...p.diagrams, ...cloned.clonedDiagrams },
        diagramOrder: [...p.diagramOrder, ...cloned.clonedDiagramOrder],
        activeDiagramId: cloned.rootCloneId,
        discoveryNotebook: [...cloned.clonedNotebookEntries, ...p.discoveryNotebook],
        updatedAt: now,
      };
      const projects = { ...state.projects, [p.id]: updated };
      const pState = persistState(projects, p.id);
      return {
        projects,
        selectedNodeIds: [],
        selectedEdgeId: null,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });

    const subCount = cloned.clonedDiagramOrder.length - 1;
    get().showToast(
      subCount > 0
        ? `Duplicated diagram and ${subCount} nested subprocess${subCount > 1 ? 'es' : ''}`
        : `Duplicated diagram as "${cloned.clonedDiagrams[cloned.rootCloneId].name}"`,
      'success'
    );
    return cloned.rootCloneId;
  },

  renameDiagram: (diagramId, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    get().updateDiagramMeta(diagramId, { name: trimmed });
  },

  updateDiagramMeta: (diagramId, patch) => {
    get().pushHistorySnapshot(`diag_meta_${diagramId}`);
    set((state) => {
      const proj = state.getActiveProject();
      const diag = proj.diagrams[diagramId];
      if (!diag) return state;
      const updatedDiag = { ...diag, ...patch, updatedAt: new Date().toISOString() };
      const updatedProj: Project = {
        ...proj,
        diagrams: { ...proj.diagrams, [diagramId]: updatedDiag },
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  deleteDiagram: (diagramId) => {
    const proj = get().getActiveProject();
    // Collect this diagram AND any nested subprocesses owned exclusively under it
    const toDelete = new Set(collectSubtreeDiagramIds(proj.diagrams, diagramId));
    const remainingIds = Object.keys(proj.diagrams).filter((id) => !toDelete.has(id));
    if (remainingIds.length === 0) return;

    get().pushHistorySnapshot();

    set((state) => {
      const p = state.getActiveProject();
      const nextDiagrams: Record<string, Diagram> = {};
      for (const [id, d] of Object.entries(p.diagrams)) {
        if (toDelete.has(id)) continue;
        nextDiagrams[id] = d.nodes.some((n) => n.childDiagramId && toDelete.has(n.childDiagramId))
          ? {
              ...d,
              nodes: d.nodes.map((n) =>
                n.childDiagramId && toDelete.has(n.childDiagramId)
                  ? { ...n, childDiagramId: undefined }
                  : n
              ),
            }
          : d;
      }

      // Clear broken diagram/node references from Discovery Notebook entries
      const nextNotebook = p.discoveryNotebook.map((entry) =>
        entry.linkedDiagramId && toDelete.has(entry.linkedDiagramId)
          ? { ...entry, linkedDiagramId: undefined, linkedNodeId: undefined }
          : entry
      );

      const nextOrder = p.diagramOrder.filter((id) => !toDelete.has(id));
      const nextActive = toDelete.has(p.activeDiagramId)
        ? nextOrder[0] || remainingIds[0]
        : p.activeDiagramId;

      const updatedProj: Project = {
        ...p,
        diagrams: nextDiagrams,
        diagramOrder: nextOrder,
        activeDiagramId: nextActive,
        discoveryNotebook: nextNotebook,
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [p.id]: updatedProj };
      const pState = persistState(projects, p.id);
      return {
        projects,
        selectedNodeIds: [],
        selectedEdgeId: null,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  createOrOpenSubprocess: (nodeId) => {
    const proj = get().getActiveProject();
    const diag = get().getActiveDiagram();
    const node = diag.nodes.find((n) => n.id === nodeId);
    if (!node) return null;

    if (node.childDiagramId && proj.diagrams[node.childDiagramId]) {
      get().switchDiagram(node.childDiagramId);
      return node.childDiagramId;
    }

    get().pushHistorySnapshot();
    const now = new Date().toISOString();
    const subId = createId('sub');
    const subDiagram: Diagram = {
      id: subId,
      name: `${node.semantics.name} — Subprocess`,
      description: `Detailed subprocess diagram for "${node.semantics.name}".`,
      stateTag: diag.stateTag,
      parentDiagramId: diag.id,
      parentNodeId: node.id,
      nodes: [
        {
          id: createId('node'),
          isContainer: false,
          semantics: {
            name: `Start: ${node.semantics.name}`,
            elementType: 'start_end',
            category: 'business_process',
            iconKey: 'circle_dot',
            description: 'Subprocess entry point',
            associatedSystem: node.semantics.associatedSystem,
            businessObjective: '',
            owner: node.semantics.owner,
            businessRequirements: '',
            notes: '',
            openQuestions: [],
            priority: 'medium',
            status: node.semantics.status,
            typeConfig: {},
          },
          visual: { position: { x: 100, y: 180 }, expanded: false },
        },
      ],
      edges: [],
      createdAt: now,
      updatedAt: now,
    };

    const updatedParentDiag: Diagram = {
      ...diag,
      nodes: diag.nodes.map((n) =>
        n.id === nodeId ? { ...n, childDiagramId: subId } : n
      ),
      updatedAt: now,
    };

    set((state) => {
      const p = state.getActiveProject();
      const updatedProj: Project = {
        ...p,
        diagrams: {
          ...p.diagrams,
          [diag.id]: updatedParentDiag,
          [subId]: subDiagram,
        },
        diagramOrder: [...p.diagramOrder, subId],
        activeDiagramId: subId,
        updatedAt: now,
      };
      const projects = { ...state.projects, [p.id]: updatedProj };
      const pState = persistState(projects, p.id);
      return {
        projects,
        selectedNodeIds: [],
        selectedEdgeId: null,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
    get().showToast(`Created subprocess for "${node.semantics.name}"`, 'success');
    return subId;
  },

  unlinkSubprocess: (nodeId) => {
    get().pushHistorySnapshot();
    set((state) => {
      const proj = state.getActiveProject();
      const diag = state.getActiveDiagram();
      const targetNode = diag.nodes.find((n) => n.id === nodeId);
      const childId = targetNode?.childDiagramId;

      const updatedDiag: Diagram = {
        ...diag,
        nodes: diag.nodes.map((n) =>
          n.id === nodeId ? { ...n, childDiagramId: undefined } : n
        ),
        updatedAt: new Date().toISOString(),
      };

      const nextDiagrams: Record<string, Diagram> = {
        ...proj.diagrams,
        [diag.id]: updatedDiag,
      };
      // Promote unlinked child diagram cleanly to a standalone top-level diagram
      if (childId && nextDiagrams[childId]) {
        nextDiagrams[childId] = {
          ...nextDiagrams[childId],
          parentDiagramId: undefined,
          parentNodeId: undefined,
        };
      }

      const updatedProj: Project = {
        ...proj,
        diagrams: nextDiagrams,
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  // --- Node & Container Operations ---
  addNodeFromCatalog: (item, position, containerId) => {
    get().pushHistorySnapshot();
    const id = createId(item.isContainer ? 'cnt' : 'node');
    const isContainer = Boolean(item.isContainer);
    const newNode: BlueprintNode = {
      id,
      isContainer,
      containerId: isContainer ? undefined : containerId,
      semantics: {
        name: item.label,
        elementType: item.key,
        category: item.category,
        iconKey: item.iconKey,
        presetApp: item.presetApp,
        containerKind: item.containerKind,
        description: '',
        associatedSystem: item.defaultSystem || item.presetApp || '',
        businessObjective: '',
        owner: '',
        businessRequirements: '',
        notes: '',
        openQuestions: [],
        priority: 'medium',
        status: 'proposed',
        typeConfig: {},
      },
      visual: {
        position: { x: Math.round(position.x), y: Math.round(position.y) },
        width: isContainer ? 460 : undefined,
        height: isContainer ? 300 : undefined,
        expanded: false,
        collapsed: false,
        accentColor: isContainer ? '#F97316' : undefined,
      },
    };

    set((state) => {
      const proj = state.getActiveProject();
      const diag = state.getActiveDiagram();
      const updatedDiag: Diagram = {
        ...diag,
        nodes: [...diag.nodes, newNode],
        updatedAt: new Date().toISOString(),
      };
      const updatedProj: Project = {
        ...proj,
        diagrams: { ...proj.diagrams, [diag.id]: updatedDiag },
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        selectedNodeIds: [id],
        selectedEdgeId: null,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });

    return id;
  },

  updateNodeSemantics: (nodeId, patch, historyMode = false) => {
    if (historyMode === true) {
      get().pushHistorySnapshot();
    } else if (historyMode === 'coalesce') {
      get().pushHistorySnapshot(`node_sem_${nodeId}`);
    }
    set((state) => {
      const proj = state.getActiveProject();
      const diag = state.getActiveDiagram();
      const updatedDiag: Diagram = {
        ...diag,
        nodes: diag.nodes.map((n) =>
          n.id === nodeId ? { ...n, semantics: { ...n.semantics, ...patch } } : n
        ),
        updatedAt: new Date().toISOString(),
      };
      const updatedProj: Project = {
        ...proj,
        diagrams: { ...proj.diagrams, [diag.id]: updatedDiag },
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  updateNodeVisual: (nodeId, patch, recordHistory = false) => {
    if (recordHistory) get().pushHistorySnapshot();
    set((state) => {
      const proj = state.getActiveProject();
      const diag = state.getActiveDiagram();
      const updatedDiag: Diagram = {
        ...diag,
        nodes: diag.nodes.map((n) =>
          n.id === nodeId ? { ...n, visual: { ...n.visual, ...patch } } : n
        ),
        updatedAt: new Date().toISOString(),
      };
      const updatedProj: Project = {
        ...proj,
        diagrams: { ...proj.diagrams, [diag.id]: updatedDiag },
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  /**
   * Atomically commits node drag positions and container membership changes in 1 undo step.
   */
  commitNodeDragStop: (commits) => {
    if (commits.length === 0) return;
    const diag = get().getActiveDiagram();
    const map = new Map(commits.map((c) => [c.id, c]));

    // Check if anything actually changed before pushing a history snapshot
    const hasRealChange = diag.nodes.some((n) => {
      const c = map.get(n.id);
      if (!c) return false;
      const posChanged =
        Math.round(c.position.x) !== Math.round(n.visual.position.x) ||
        Math.round(c.position.y) !== Math.round(n.visual.position.y);
      const containerChanged = c.updateContainer && c.containerId !== n.containerId;
      return posChanged || containerChanged;
    });
    if (!hasRealChange) return;

    get().pushHistorySnapshot();
    set((state) => {
      const proj = state.getActiveProject();
      const d = state.getActiveDiagram();
      const updatedDiag: Diagram = {
        ...d,
        nodes: d.nodes.map((n) => {
          const c = map.get(n.id);
          if (!c) return n;
          return {
            ...n,
            containerId:
              c.updateContainer && !n.isContainer ? c.containerId : n.containerId,
            visual: {
              ...n.visual,
              position: {
                x: Math.round(c.position.x),
                y: Math.round(c.position.y),
              },
            },
          };
        }),
        updatedAt: new Date().toISOString(),
      };
      const updatedProj: Project = {
        ...proj,
        diagrams: { ...proj.diagrams, [d.id]: updatedDiag },
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  commitContainerResize: (containerId, bounds) => {
    get().pushHistorySnapshot();
    set((state) => {
      const proj = state.getActiveProject();
      const diag = state.getActiveDiagram();
      const existingContainer = diag.nodes.find(
        (n) => n.id === containerId && n.isContainer
      );
      const newX = Math.round(bounds.x);
      const newY = Math.round(bounds.y);
      const dx = existingContainer ? existingContainer.visual.position.x - newX : 0;
      const dy = existingContainer ? existingContainer.visual.position.y - newY : 0;

      const updatedDiag: Diagram = {
        ...diag,
        nodes: diag.nodes.map((n) => {
          if (n.id === containerId && n.isContainer) {
            return {
              ...n,
              visual: {
                ...n.visual,
                position: { x: newX, y: newY },
                width: Math.max(260, Math.round(bounds.width)),
                height: Math.max(160, Math.round(bounds.height)),
              },
            };
          }
          if (!n.isContainer && n.containerId === containerId && (dx !== 0 || dy !== 0)) {
            return {
              ...n,
              visual: {
                ...n.visual,
                position: {
                  x: Math.max(12, Math.round(n.visual.position.x + dx)),
                  y: Math.max(54, Math.round(n.visual.position.y + dy)),
                },
              },
            };
          }
          return n;
        }),
        updatedAt: new Date().toISOString(),
      };
      const updatedProj: Project = {
        ...proj,
        diagrams: { ...proj.diagrams, [diag.id]: updatedDiag },
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  assignNodeContainer: (nodeId, containerId, newRelativePosition) => {
    get().commitNodeDragStop([
      {
        id: nodeId,
        position: newRelativePosition,
        containerId,
        updateContainer: true,
      },
    ]);
  },

  toggleNodeExpanded: (nodeId) => {
    set((state) => {
      const proj = state.getActiveProject();
      const diag = state.getActiveDiagram();
      const updatedDiag: Diagram = {
        ...diag,
        nodes: diag.nodes.map((n) =>
          n.id === nodeId
            ? { ...n, visual: { ...n.visual, expanded: !n.visual.expanded } }
            : n
        ),
      };
      const updatedProj: Project = {
        ...proj,
        diagrams: { ...proj.diagrams, [diag.id]: updatedDiag },
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  toggleContainerCollapsed: (containerId) => {
    get().pushHistorySnapshot();
    set((state) => {
      const proj = state.getActiveProject();
      const diag = state.getActiveDiagram();
      const updatedDiag: Diagram = {
        ...diag,
        nodes: diag.nodes.map((n) =>
          n.id === containerId && n.isContainer
            ? { ...n, visual: { ...n.visual, collapsed: !n.visual.collapsed } }
            : n
        ),
      };
      const updatedProj: Project = {
        ...proj,
        diagrams: { ...proj.diagrams, [diag.id]: updatedDiag },
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  deleteNodeById: (nodeId) => {
    const diag = get().getActiveDiagram();
    if (!diag.nodes.some((n) => n.id === nodeId)) return;
    set({ selectedNodeIds: [nodeId], selectedEdgeId: null });
    get().deleteSelected();
  },

  deleteSelected: () => {
    const { selectedNodeIds, selectedEdgeId } = get();
    if (selectedNodeIds.length === 0 && !selectedEdgeId) return;
    get().pushHistorySnapshot();

    set((state) => {
      const proj = state.getActiveProject();
      const diag = state.getActiveDiagram();
      const delSet = new Set(selectedNodeIds);

      const deletedContainers = new Map(
        diag.nodes
          .filter((n) => n.isContainer && delSet.has(n.id))
          .map((n) => [n.id, n])
      );

      // Promote any orphaned child diagrams to standalone if their parent node was deleted
      const orphanedChildDiagramIds = new Set(
        diag.nodes
          .filter((n) => delSet.has(n.id) && n.childDiagramId)
          .map((n) => n.childDiagramId!)
      );

      const nextNodes = diag.nodes
        .filter((n) => !delSet.has(n.id))
        .map((n) => {
          if (n.containerId && deletedContainers.has(n.containerId)) {
            const parent = deletedContainers.get(n.containerId)!;
            return {
              ...n,
              containerId: undefined,
              visual: {
                ...n.visual,
                position: {
                  x: parent.visual.position.x + n.visual.position.x,
                  y: parent.visual.position.y + n.visual.position.y,
                },
              },
            };
          }
          return n;
        });

      const nextEdges = diag.edges.filter(
        (e) =>
          e.id !== selectedEdgeId &&
          !delSet.has(e.source) &&
          !delSet.has(e.target)
      );

      const nextDiagrams: Record<string, Diagram> = {
        ...proj.diagrams,
        [diag.id]: {
          ...diag,
          nodes: nextNodes,
          edges: nextEdges,
          updatedAt: new Date().toISOString(),
        },
      };

      for (const childId of orphanedChildDiagramIds) {
        if (nextDiagrams[childId]) {
          nextDiagrams[childId] = {
            ...nextDiagrams[childId],
            parentDiagramId: undefined,
            parentNodeId: undefined,
          };
        }
      }

      // Keep discovery notebook consistent by clearing linkedNodeId for deleted nodes
      const nextNotebook = proj.discoveryNotebook.map((entry) =>
        entry.linkedDiagramId === diag.id &&
        entry.linkedNodeId &&
        delSet.has(entry.linkedNodeId)
          ? { ...entry, linkedNodeId: undefined }
          : entry
      );

      const updatedProj: Project = {
        ...proj,
        diagrams: nextDiagrams,
        discoveryNotebook: nextNotebook,
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        selectedNodeIds: [],
        selectedEdgeId: null,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  duplicateNodes: (nodeIds) => {
    if (nodeIds.length === 0) return [];
    const proj = get().getActiveProject();
    const diag = get().getActiveDiagram();
    const selectedSet = new Set(nodeIds);
    for (const n of diag.nodes) {
      if (n.containerId && selectedSet.has(n.containerId)) {
        selectedSet.add(n.id);
      }
    }

    const toClone = diag.nodes.filter((n) => selectedSet.has(n.id));
    if (toClone.length === 0) return [];

    get().pushHistorySnapshot();
    const idMap = new Map<string, string>();
    for (const n of toClone) {
      idMap.set(n.id, createId(n.isContainer ? 'cnt' : 'node'));
    }

    const extraDiagrams: Record<string, Diagram> = {};
    const extraOrder: string[] = [];

    const clonedNodes: BlueprintNode[] = toClone.map((n) => {
      const cloned: BlueprintNode = deepClone(n);
      cloned.id = idMap.get(n.id)!;
      const parentAlsoCloned = Boolean(n.containerId && idMap.has(n.containerId));
      cloned.containerId = parentAlsoCloned ? idMap.get(n.containerId!) : n.containerId;
      if (!parentAlsoCloned) {
        cloned.visual.position = {
          x: cloned.visual.position.x + 36,
          y: cloned.visual.position.y + 36,
        };
      }
      cloned.semantics.name = `${n.semantics.name} (Copy)`;
      cloned.semantics.openQuestions = cloned.semantics.openQuestions.map((q) => ({
        ...q,
        id: createId('q'),
      }));

      // Recursively clone any attached subprocess so original and copy are 100% independent
      if (n.childDiagramId && proj.diagrams[n.childDiagramId]) {
        const subClone = cloneSubprocessFromMap(
          proj.diagrams,
          n.childDiagramId,
          diag.id,
          cloned.id
        );
        if (subClone) {
          cloned.childDiagramId = subClone.newChildDiagramId;
          Object.assign(extraDiagrams, subClone.clonedDiagrams);
          extraOrder.push(...subClone.clonedOrder);
        } else {
          cloned.childDiagramId = undefined;
        }
      }

      return cloned;
    });

    const clonedEdges: BlueprintEdge[] = diag.edges
      .filter((e) => idMap.has(e.source) && idMap.has(e.target))
      .map((e) => ({
        ...deepClone(e),
        id: createId('edge'),
        source: idMap.get(e.source)!,
        target: idMap.get(e.target)!,
      }));

    set((state) => {
      const p = state.getActiveProject();
      const d = state.getActiveDiagram();
      const updatedDiag: Diagram = {
        ...d,
        nodes: [...d.nodes, ...clonedNodes],
        edges: [...d.edges, ...clonedEdges],
        updatedAt: new Date().toISOString(),
      };
      const updatedProj: Project = {
        ...p,
        diagrams: { ...p.diagrams, ...extraDiagrams, [d.id]: updatedDiag },
        diagramOrder: [...p.diagramOrder, ...extraOrder],
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [p.id]: updatedProj };
      const pState = persistState(projects, p.id);
      return {
        projects,
        selectedNodeIds: clonedNodes.map((n) => n.id),
        selectedEdgeId: null,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });

    return clonedNodes.map((n) => n.id);
  },

  copySelected: () => {
    const { selectedNodeIds } = get();
    if (selectedNodeIds.length === 0) return;
    const proj = get().getActiveProject();
    const diag = get().getActiveDiagram();
    const setIds = new Set(selectedNodeIds);
    for (const n of diag.nodes) {
      if (n.containerId && setIds.has(n.containerId)) {
        setIds.add(n.id);
      }
    }
    const nodes = deepClone(diag.nodes.filter((n) => setIds.has(n.id)));
    const edges = deepClone(
      diag.edges.filter((e) => setIds.has(e.source) && setIds.has(e.target))
    );

    // Snapshot any nested subprocess subtrees referenced by copied nodes
    const subprocessDiagrams: Record<string, Diagram> = {};
    for (const n of nodes) {
      if (n.childDiagramId && proj.diagrams[n.childDiagramId]) {
        const subIds = collectSubtreeDiagramIds(proj.diagrams, n.childDiagramId);
        for (const sid of subIds) {
          subprocessDiagrams[sid] = deepClone(proj.diagrams[sid]);
        }
      }
    }

    set({ clipboard: { nodes, edges, subprocessDiagrams } });
    get().showToast(
      `Copied ${nodes.length} element${nodes.length > 1 ? 's' : ''}`,
      'info'
    );
  },

  pasteClipboard: (offset = { x: 40, y: 40 }) => {
    const clip = get().clipboard;
    if (!clip || clip.nodes.length === 0) return [];
    const diag = get().getActiveDiagram();
    get().pushHistorySnapshot();

    const idMap = new Map<string, string>();
    for (const n of clip.nodes) {
      idMap.set(n.id, createId(n.isContainer ? 'cnt' : 'node'));
    }

    const extraDiagrams: Record<string, Diagram> = {};
    const extraOrder: string[] = [];

    const pastedNodes: BlueprintNode[] = clip.nodes.map((n) => {
      const clone: BlueprintNode = deepClone(n);
      clone.id = idMap.get(n.id)!;
      const parentInClip = Boolean(n.containerId && idMap.has(n.containerId));
      clone.containerId = parentInClip ? idMap.get(n.containerId!) : undefined;
      if (!parentInClip) {
        clone.visual.position = {
          x: clone.visual.position.x + offset.x,
          y: clone.visual.position.y + offset.y,
        };
      }
      clone.semantics.openQuestions = clone.semantics.openQuestions.map((q) => ({
        ...q,
        id: createId('q'),
      }));

      // Always re-clone subprocess diagrams with fresh IDs on every paste
      if (n.childDiagramId && clip.subprocessDiagrams[n.childDiagramId]) {
        const subClone = cloneSubprocessFromMap(
          clip.subprocessDiagrams,
          n.childDiagramId,
          diag.id,
          clone.id
        );
        if (subClone) {
          clone.childDiagramId = subClone.newChildDiagramId;
          Object.assign(extraDiagrams, subClone.clonedDiagrams);
          extraOrder.push(...subClone.clonedOrder);
        } else {
          clone.childDiagramId = undefined;
        }
      } else {
        clone.childDiagramId = undefined;
      }

      return clone;
    });

    const pastedEdges: BlueprintEdge[] = clip.edges.map((e) => ({
      ...deepClone(e),
      id: createId('edge'),
      source: idMap.get(e.source)!,
      target: idMap.get(e.target)!,
    }));

    set((state) => {
      const proj = state.getActiveProject();
      const d = state.getActiveDiagram();
      const updatedDiag: Diagram = {
        ...d,
        nodes: [...d.nodes, ...pastedNodes],
        edges: [...d.edges, ...pastedEdges],
        updatedAt: new Date().toISOString(),
      };
      const updatedProj: Project = {
        ...proj,
        diagrams: { ...proj.diagrams, ...extraDiagrams, [d.id]: updatedDiag },
        diagramOrder: [...proj.diagramOrder, ...extraOrder],
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        selectedNodeIds: pastedNodes.map((n) => n.id),
        selectedEdgeId: null,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });

    return pastedNodes.map((n) => n.id);
  },

  // --- Edge Operations ---
  addEdge: ({
    source,
    target,
    sourceHandle,
    targetHandle,
    relationshipType = 'process_transition',
    label = '',
  }) => {
    get().pushHistorySnapshot();
    const id = createId('edge');
    const relMeta = RELATIONSHIP_META[relationshipType];
    const newEdge: BlueprintEdge = {
      id,
      source,
      target,
      sourceHandle: sourceHandle || undefined,
      targetHandle: targetHandle || undefined,
      semantics: {
        label,
        relationshipType,
        direction: relMeta.defaultBidirectional ? 'bidirectional' : 'unidirectional',
        condition: '',
        businessRule: '',
        dataTransferred: '',
        integrationMethod: '',
        frequency: '',
        cardinality: '',
        notes: '',
      },
    };

    set((state) => {
      const proj = state.getActiveProject();
      const diag = state.getActiveDiagram();
      const updatedDiag: Diagram = {
        ...diag,
        edges: [...diag.edges, newEdge],
        updatedAt: new Date().toISOString(),
      };
      const updatedProj: Project = {
        ...proj,
        diagrams: { ...proj.diagrams, [diag.id]: updatedDiag },
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        selectedNodeIds: [],
        selectedEdgeId: id,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
    return id;
  },

  updateEdgeSemantics: (edgeId, patch, historyMode = false) => {
    if (historyMode === true) {
      get().pushHistorySnapshot();
    } else if (historyMode === 'coalesce') {
      get().pushHistorySnapshot(`edge_sem_${edgeId}`);
    }
    set((state) => {
      const proj = state.getActiveProject();
      const diag = state.getActiveDiagram();
      const updatedDiag: Diagram = {
        ...diag,
        edges: diag.edges.map((e) =>
          e.id === edgeId ? { ...e, semantics: { ...e.semantics, ...patch } } : e
        ),
        updatedAt: new Date().toISOString(),
      };
      const updatedProj: Project = {
        ...proj,
        diagrams: { ...proj.diagrams, [diag.id]: updatedDiag },
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  updateEdgeVisual: (edgeId, patch) => {
    get().pushHistorySnapshot();
    set((state) => {
      const proj = state.getActiveProject();
      const diag = state.getActiveDiagram();
      const updatedDiag: Diagram = {
        ...diag,
        edges: diag.edges.map((e) =>
          e.id === edgeId ? { ...e, visual: { ...e.visual, ...patch } } : e
        ),
        updatedAt: new Date().toISOString(),
      };
      const updatedProj: Project = {
        ...proj,
        diagrams: { ...proj.diagrams, [diag.id]: updatedDiag },
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  reverseEdgeDirection: (edgeId) => {
    get().pushHistorySnapshot();
    set((state) => {
      const proj = state.getActiveProject();
      const diag = state.getActiveDiagram();
      const updatedDiag: Diagram = {
        ...diag,
        edges: diag.edges.map((e) =>
          e.id === edgeId
            ? {
                ...e,
                source: e.target,
                target: e.source,
                sourceHandle: e.targetHandle,
                targetHandle: e.sourceHandle,
              }
            : e
        ),
        updatedAt: new Date().toISOString(),
      };
      const updatedProj: Project = {
        ...proj,
        diagrams: { ...proj.diagrams, [diag.id]: updatedDiag },
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  reconnectEdge: (edgeId, connection) => {
    const { source, target, sourceHandle, targetHandle } = connection;
    if (!source || !target || source === target) return false;

    const currentDiag = get().getActiveDiagram();
    const existing = currentDiag.edges.find((e) => e.id === edgeId);
    if (!existing) return false;

    const nodeIds = new Set(currentDiag.nodes.map((n) => n.id));
    if (!nodeIds.has(source) || !nodeIds.has(target)) return false;

    const nextSourceHandle = sourceHandle || undefined;
    const nextTargetHandle = targetHandle || undefined;
    if (
      existing.source === source &&
      existing.target === target &&
      existing.sourceHandle === nextSourceHandle &&
      existing.targetHandle === nextTargetHandle
    ) {
      return false;
    }

    get().pushHistorySnapshot();
    set((state) => {
      const proj = state.getActiveProject();
      const diag = state.getActiveDiagram();
      const updatedDiag: Diagram = {
        ...diag,
        edges: diag.edges.map((e) =>
          e.id === edgeId
            ? {
                ...e,
                source,
                target,
                sourceHandle: nextSourceHandle,
                targetHandle: nextTargetHandle,
              }
            : e
        ),
        updatedAt: new Date().toISOString(),
      };
      const updatedProj: Project = {
        ...proj,
        diagrams: { ...proj.diagrams, [diag.id]: updatedDiag },
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        selectedEdgeId: edgeId,
        selectedNodeIds: [],
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
    return true;
  },

  deleteEdgeById: (edgeId) => {
    get().pushHistorySnapshot();
    set((state) => {
      const proj = state.getActiveProject();
      const diag = state.getActiveDiagram();
      const updatedDiag: Diagram = {
        ...diag,
        edges: diag.edges.filter((e) => e.id !== edgeId),
        updatedAt: new Date().toISOString(),
      };
      const updatedProj: Project = {
        ...proj,
        diagrams: { ...proj.diagrams, [diag.id]: updatedDiag },
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        selectedEdgeId: state.selectedEdgeId === edgeId ? null : state.selectedEdgeId,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  // --- Auto Layout ---
  autoLayout: (direction) => {
    get().pushHistorySnapshot();
    set((state) => {
      const proj = state.getActiveProject();
      const diag = state.getActiveDiagram();
      const laidOut = applyDagreLayout(diag.nodes, diag.edges, direction);
      const orientedEdges = orientEdgesForLayout(laidOut, diag.edges, direction);
      const updatedDiag: Diagram = {
        ...diag,
        nodes: laidOut,
        edges: orientedEdges,
        updatedAt: new Date().toISOString(),
      };
      const updatedProj: Project = {
        ...proj,
        diagrams: { ...proj.diagrams, [diag.id]: updatedDiag },
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
    get().showToast(
      `Applied ${direction === 'LR' ? 'Horizontal' : 'Vertical'} auto-layout`,
      'info'
    );
  },

  // --- Discovery Notebook ---
  addDiscoveryEntry: (entry) => {
    get().pushHistorySnapshot();
    const now = new Date().toISOString();
    const newEntry: DiscoveryEntry = {
      id: createId('dn'),
      type: entry.type,
      title: entry.title.trim(),
      content: entry.content.trim(),
      resolved: false,
      linkedDiagramId: entry.linkedDiagramId,
      linkedNodeId: entry.linkedNodeId,
      createdAt: now,
      updatedAt: now,
    };
    set((state) => {
      const proj = state.getActiveProject();
      const updatedProj: Project = {
        ...proj,
        discoveryNotebook: [newEntry, ...proj.discoveryNotebook],
        updatedAt: now,
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  updateDiscoveryEntry: (id, patch) => {
    get().pushHistorySnapshot(`dn_${id}`);
    set((state) => {
      const proj = state.getActiveProject();
      const updatedProj: Project = {
        ...proj,
        discoveryNotebook: proj.discoveryNotebook.map((e) =>
          e.id === id ? { ...e, ...patch, updatedAt: new Date().toISOString() } : e
        ),
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  deleteDiscoveryEntry: (id) => {
    get().pushHistorySnapshot();
    set((state) => {
      const proj = state.getActiveProject();
      const updatedProj: Project = {
        ...proj,
        discoveryNotebook: proj.discoveryNotebook.filter((e) => e.id !== id),
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },

  toggleNodeOpenQuestionResolved: (diagramId, nodeId, questionId) => {
    get().pushHistorySnapshot();
    set((state) => {
      const proj = state.getActiveProject();
      const diag = proj.diagrams[diagramId];
      if (!diag) return state;
      const updatedDiag: Diagram = {
        ...diag,
        nodes: diag.nodes.map((n) => {
          if (n.id !== nodeId) return n;
          return {
            ...n,
            semantics: {
              ...n.semantics,
              openQuestions: n.semantics.openQuestions.map((q) =>
                q.id === questionId ? { ...q, resolved: !q.resolved } : q
              ),
            },
          };
        }),
        updatedAt: new Date().toISOString(),
      };
      const updatedProj: Project = {
        ...proj,
        diagrams: { ...proj.diagrams, [diagramId]: updatedDiag },
        updatedAt: new Date().toISOString(),
      };
      const projects = { ...state.projects, [proj.id]: updatedProj };
      const pState = persistState(projects, proj.id);
      return {
        projects,
        persistenceStatus: pState.persistenceStatus,
        persistenceError: pState.persistenceError,
        lastSavedAt: pState.lastSavedAt ?? state.lastSavedAt,
      };
    });
  },
}));
