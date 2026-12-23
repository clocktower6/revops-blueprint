import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Connection,
  ConnectionMode,
  Controls,
  Edge,
  FinalConnectionState,
  MarkerType,
  MiniMap,
  Node,
  OnEdgesChange,
  OnNodesChange,
  ReactFlow,
  ReactFlowInstance,
  useReactFlow,
} from '@xyflow/react';
import {
  ArrowLeft,
  ChevronRight,
  Copy,
  Edit3,
  FolderMinus,
  Layers,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { useBlueprintStore, NodeDragCommit } from '../store/useBlueprintStore';
import {
  CatalogElement,
  CORE_ELEMENTS,
  getProfileElementLabel,
  RELATIONSHIP_META,
} from '../catalog/elements';
import { BlueprintNode, Diagram, RelationshipType } from '../types/schema';
import { SemanticNode } from './nodes/SemanticNode';
import { ContainerNode } from './nodes/ContainerNode';
import { SemanticEdge } from './edges/SemanticEdge';
import { IconRenderer } from './IconRenderer';
import { findUnoccupiedPosition } from '../utils/positioning';
import { computeSkipEdgeDetours } from '../utils/layout';

const NODE_TYPES = {
  semantic: SemanticNode,
  container: ContainerNode,
};

const EDGE_TYPES = {
  semantic: SemanticEdge,
};

const SNAP_GRID: [number, number] = [16, 16];
const FIT_VIEW_OPTIONS = { padding: 0.14 };

interface CanvasWorkspaceProps {
  onRegisterFlowApi: (api: {
    fitView: () => void;
    addAtViewportCenter: (item: CatalogElement) => void;
    getMeasuredNodes: () => Node[];
  }) => void;
}

interface QuickConnectMenuState {
  screenX: number;
  screenY: number;
  flowPos: { x: number; y: number };
  fromNodeId: string;
  fromHandleId?: string | null;
}

interface ContextMenuState {
  kind: 'pane' | 'node' | 'edge';
  screenX: number;
  screenY: number;
  flowPos: { x: number; y: number };
  targetId?: string;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

/**
 * Finds the topmost expanded container whose bounding box contains point (absX, absY).
 */
function findEnclosingContainer(
  nodes: BlueprintNode[],
  absX: number,
  absY: number,
  excludeId?: string
): BlueprintNode | undefined {
  for (let i = nodes.length - 1; i >= 0; i--) {
    const c = nodes[i];
    if (!c.isContainer || c.visual.collapsed || c.id === excludeId) continue;
    const cx = c.visual.position.x;
    const cy = c.visual.position.y;
    const cw = c.visual.width || 440;
    const ch = c.visual.height || 280;
    if (absX >= cx && absX <= cx + cw && absY >= cy && absY <= cy + ch) {
      return c;
    }
  }
  return undefined;
}

export const CanvasWorkspace: React.FC<CanvasWorkspaceProps> = ({
  onRegisterFlowApi,
}) => {
  const rf = useReactFlow();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const staggerRef = useRef(0);

  const project = useBlueprintStore((s) => s.getActiveProject());
  const diagram = useBlueprintStore((s) => s.getActiveDiagram());
  const theme = useBlueprintStore((s) => s.theme);
  const snapToGrid = useBlueprintStore((s) => s.snapToGrid);
  const presentationMode = useBlueprintStore((s) => s.presentationMode);
  const setPresentationMode = useBlueprintStore((s) => s.setPresentationMode);
  const selectedNodeIds = useBlueprintStore((s) => s.selectedNodeIds);
  const selectedEdgeId = useBlueprintStore((s) => s.selectedEdgeId);
  const focusNodeRequest = useBlueprintStore((s) => s.focusNodeRequest);

  const setSelection = useBlueprintStore((s) => s.setSelection);
  const setEditingNodeId = useBlueprintStore((s) => s.setEditingNodeId);
  const addNodeFromCatalog = useBlueprintStore((s) => s.addNodeFromCatalog);
  const commitNodeDragStop = useBlueprintStore((s) => s.commitNodeDragStop);
  const assignNodeContainer = useBlueprintStore((s) => s.assignNodeContainer);
  const toggleNodeExpanded = useBlueprintStore((s) => s.toggleNodeExpanded);
  const toggleContainerCollapsed = useBlueprintStore((s) => s.toggleContainerCollapsed);
  const createOrOpenSubprocess = useBlueprintStore((s) => s.createOrOpenSubprocess);
  const duplicateNodes = useBlueprintStore((s) => s.duplicateNodes);
  const deleteSelected = useBlueprintStore((s) => s.deleteSelected);
  const deleteNodeById = useBlueprintStore((s) => s.deleteNodeById);
  const deleteEdgeById = useBlueprintStore((s) => s.deleteEdgeById);
  const copySelected = useBlueprintStore((s) => s.copySelected);
  const pasteClipboard = useBlueprintStore((s) => s.pasteClipboard);
  const addEdgeStore = useBlueprintStore((s) => s.addEdge);
  const updateEdgeSemantics = useBlueprintStore((s) => s.updateEdgeSemantics);
  const reconnectEdge = useBlueprintStore((s) => s.reconnectEdge);
  const reverseEdgeDirection = useBlueprintStore((s) => s.reverseEdgeDirection);
  const switchDiagram = useBlueprintStore((s) => s.switchDiagram);
  const undo = useBlueprintStore((s) => s.undo);
  const redo = useBlueprintStore((s) => s.redo);
  const autoLayout = useBlueprintStore((s) => s.autoLayout);
  const setQuickSearchOpen = useBlueprintStore((s) => s.setQuickSearchOpen);

  // Local transient positions/dimensions while dragging or resizing so 60fps updates never flood Zustand or localStorage
  const [liveDragPositions, setLiveDragPositions] = useState<
    Record<string, { x: number; y: number }>
  >({});
  const [liveResizeDimensions, setLiveResizeDimensions] = useState<
    Record<string, { width: number; height: number }>
  >({});
  const [isConnecting, setIsConnecting] = useState(false);

  const [quickConnect, setQuickConnect] = useState<QuickConnectMenuState | null>(null);
  const [quickFilter, setQuickFilter] = useState('');
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  // Clear transient drag/resize state when diagram changes
  useEffect(() => {
    setLiveDragPositions({});
    setLiveResizeDimensions({});
  }, [diagram.id]);

  // Build ancestor breadcrumb trail for nested subprocess diagrams
  const breadcrumbs = useMemo(() => {
    const chain: Diagram[] = [];
    const seen = new Set<string>();
    let curr: Diagram | undefined = diagram;
    while (curr && !seen.has(curr.id)) {
      seen.add(curr.id);
      chain.unshift(curr);
      curr = curr.parentDiagramId ? project.diagrams[curr.parentDiagramId] : undefined;
    }
    return chain;
  }, [diagram, project.diagrams]);

  // Map domain nodes -> React Flow nodes (containers MUST come before their children!)
  const flowNodes: Node[] = useMemo(() => {
    const collapsedContainerIds = new Set(
      diagram.nodes
        .filter((n) => n.isContainer && n.visual.collapsed)
        .map((n) => n.id)
    );

    const memberCounts = new Map<string, number>();
    const containerChildrenMap = new Map<string, Set<string>>();
    for (const n of diagram.nodes) {
      if (n.isContainer) {
        memberCounts.set(n.id, 0);
        containerChildrenMap.set(n.id, new Set());
      }
    }
    for (const n of diagram.nodes) {
      if (!n.isContainer && n.containerId && memberCounts.has(n.containerId)) {
        memberCounts.set(n.containerId, (memberCounts.get(n.containerId) || 0) + 1);
        containerChildrenMap.get(n.containerId)!.add(n.id);
      }
    }

    const crossEdgeCounts = new Map<string, number>();
    for (const [cntId, childSet] of containerChildrenMap.entries()) {
      let ext = 0;
      for (const e of diagram.edges) {
        const sIn = childSet.has(e.source);
        const tIn = childSet.has(e.target);
        if ((sIn && !tIn) || (!sIn && tIn)) ext++;
      }
      crossEdgeCounts.set(cntId, ext);
    }

    // Containers first, then non-containers
    const sorted = [
      ...diagram.nodes.filter((n) => n.isContainer),
      ...diagram.nodes.filter((n) => !n.isContainer),
    ];

    const selectedSet = new Set(selectedNodeIds);

    return sorted.map((bn) => {
      const pos = liveDragPositions[bn.id] || bn.visual.position;
      if (bn.isContainer) {
        const isCollapsed = Boolean(bn.visual.collapsed);
        const liveSize = liveResizeDimensions[bn.id];
        const w = liveSize?.width ?? (bn.visual.width || 440);
        const h = isCollapsed ? 58 : liveSize?.height ?? (bn.visual.height || 280);
        return {
          id: bn.id,
          type: 'container',
          position: pos,
          selected: selectedSet.has(bn.id),
          zIndex: 0,
          width: w,
          height: h,
          style: {
            width: w,
            height: h,
          },
          data: {
            blueprintNode: bn,
            memberCount: memberCounts.get(bn.id) || 0,
            crossEdgeCount: crossEdgeCounts.get(bn.id) || 0,
          },
        };
      }

      const hiddenByParent = Boolean(
        bn.containerId && collapsedContainerIds.has(bn.containerId)
      );

      return {
        id: bn.id,
        type: 'semantic',
        position: pos,
        parentId: bn.containerId,
        // Intentionally omit `extent: 'parent'` so users can drag elements cleanly out of containers
        hidden: hiddenByParent,
        selected: selectedSet.has(bn.id),
        zIndex: 10,
        initialWidth: bn.visual.width || 244,
        initialHeight: bn.visual.expanded ? 210 : 88,
        data: {
          blueprintNode: bn,
        },
      };
    });
  }, [diagram.nodes, diagram.edges, selectedNodeIds, liveDragPositions, liveResizeDimensions]);

  // Map domain edges -> React Flow edges
  const flowEdges: Edge[] = useMemo(() => {
    const collapsedContainerIds = new Set(
      diagram.nodes
        .filter((n) => n.isContainer && n.visual.collapsed)
        .map((n) => n.id)
    );
    const hiddenNodeIds = new Set(
      diagram.nodes
        .filter((n) => !n.isContainer && n.containerId && collapsedContainerIds.has(n.containerId))
        .map((n) => n.id)
    );

    const skipDetours = computeSkipEdgeDetours(diagram.nodes, diagram.edges);

    return diagram.edges.map((be) => {
      const relMeta = RELATIONSHIP_META[be.semantics.relationshipType];
      const color = be.visual?.color || relMeta.defaultColor;
      const animated =
        be.visual?.animated !== undefined ? be.visual.animated : relMeta.defaultAnimated;

      return {
        id: be.id,
        type: 'semantic',
        source: be.source,
        target: be.target,
        sourceHandle: be.sourceHandle,
        targetHandle: be.targetHandle,
        selected: selectedEdgeId === be.id,
        animated,
        reconnectable: !presentationMode,
        zIndex: selectedEdgeId === be.id ? 20 : 5,
        hidden: hiddenNodeIds.has(be.source) || hiddenNodeIds.has(be.target),
        style: { '--edge-color': color } as React.CSSProperties,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color,
          width: 16,
          height: 16,
        },
        markerStart:
          be.semantics.direction === 'bidirectional'
            ? {
                type: MarkerType.ArrowClosed,
                color,
                width: 16,
                height: 16,
              }
            : undefined,
        data: { blueprintEdge: be, skipDetourY: skipDetours[be.id] },
      };
    });
  }, [diagram.edges, diagram.nodes, selectedEdgeId, presentationMode]);

  // Register imperative canvas controls for TopToolbar & ElementLibrary
  useEffect(() => {
    onRegisterFlowApi({
      fitView: () => rf.fitView({ padding: 0.14, duration: 250 }),
      getMeasuredNodes: () => rf.getNodes(),
      addAtViewportCenter: (item: CatalogElement) => {
        const rect = wrapperRef.current?.getBoundingClientRect();
        const centerX = rect ? rect.left + rect.width / 2 : 500;
        const centerY = rect ? rect.top + rect.height / 2 : 350;
        const offset = (staggerRef.current % 6) * 24;
        staggerRef.current += 1;
        const preferred = rf.screenToFlowPosition({
          x: centerX + offset - (item.isContainer ? 220 : 122),
          y: centerY + offset - (item.isContainer ? 140 : 48),
        });
        const itemWidth = item.isContainer ? 440 : 244;
        const itemHeight = item.isContainer ? 280 : 96;
        const pos = findUnoccupiedPosition(
          diagram.nodes,
          preferred,
          itemWidth,
          itemHeight
        );
        // Click-to-add always places on top-level unoccupied canvas space;
        // deliberate drag-and-drop onto a container still assigns container membership.
        addNodeFromCatalog(item, pos, undefined);
      },
    });
  }, [rf, diagram.nodes, addNodeFromCatalog, onRegisterFlowApi]);

  // Auto-fit diagram when entering Presentation Mode (after chrome panels unmount)
  useEffect(() => {
    if (!presentationMode) return;
    const timer = window.setTimeout(() => {
      rf.fitView({ padding: 0.12, duration: 250 });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [presentationMode, rf]);

  // Focus & pan viewport when user jumps to a node from Search or Discovery Notebook
  useEffect(() => {
    if (!focusNodeRequest) return;
    const target = diagram.nodes.find((n) => n.id === focusNodeRequest.nodeId);
    if (!target) return;
    const parent = target.containerId
      ? diagram.nodes.find((n) => n.id === target.containerId)
      : undefined;
    const absX = (parent ? parent.visual.position.x : 0) + target.visual.position.x + 120;
    const absY = (parent ? parent.visual.position.y : 0) + target.visual.position.y + 45;
    rf.setCenter(absX, absY, { zoom: 1.05, duration: 300 });
  }, [focusNodeRequest, diagram.nodes, rf]);

  // Handle React Flow node changes (live drag coordinates, container resize dimensions, and selection)
  const onNodesChange: OnNodesChange = useCallback(
    (changes) => {
      const posUpdates: Record<string, { x: number; y: number }> = {};
      let hasPos = false;

      const dimUpdates: Record<string, { width: number; height: number } | null> = {};
      let hasDim = false;

      let hasSelect = false;
      const selectUpdates = new Map<string, boolean>();

      for (const ch of changes) {
        if (ch.type === 'position' && ch.position) {
          posUpdates[ch.id] = ch.position;
          hasPos = true;
        } else if (ch.type === 'dimensions') {
          if (ch.resizing && ch.dimensions) {
            dimUpdates[ch.id] = {
              width: Math.max(260, Math.round(ch.dimensions.width)),
              height: Math.max(160, Math.round(ch.dimensions.height)),
            };
            hasDim = true;
          } else if (ch.resizing === false) {
            dimUpdates[ch.id] = null;
            hasDim = true;
          }
        } else if (ch.type === 'select') {
          selectUpdates.set(ch.id, ch.selected);
          hasSelect = true;
        }
      }

      if (hasPos) {
        setLiveDragPositions((prev) => ({ ...prev, ...posUpdates }));
      }
      if (hasDim) {
        setLiveResizeDimensions((prev) => {
          const next = { ...prev };
          for (const [id, dims] of Object.entries(dimUpdates)) {
            if (dims === null) {
              delete next[id];
            } else {
              next[id] = dims;
            }
          }
          return next;
        });
      }
      if (hasSelect) {
        const currentSelected = new Set(useBlueprintStore.getState().selectedNodeIds);
        for (const [id, isSelected] of selectUpdates.entries()) {
          if (isSelected) currentSelected.add(id);
          else currentSelected.delete(id);
        }
        const nextNodeIds = Array.from(currentSelected);
        const nextEdgeId =
          nextNodeIds.length > 0 ? null : useBlueprintStore.getState().selectedEdgeId;
        setSelection(nextNodeIds, nextEdgeId);
      }
    },
    [setSelection]
  );

  const onEdgesChange: OnEdgesChange = useCallback(
    (changes) => {
      let nextSelectedEdgeId: string | null | undefined;
      for (const ch of changes) {
        if (ch.type === 'select') {
          if (ch.selected) {
            nextSelectedEdgeId = ch.id;
          } else if (
            nextSelectedEdgeId === undefined &&
            useBlueprintStore.getState().selectedEdgeId === ch.id
          ) {
            nextSelectedEdgeId = null;
          }
        }
      }
      if (nextSelectedEdgeId !== undefined) {
        setSelection(
          nextSelectedEdgeId ? [] : useBlueprintStore.getState().selectedNodeIds,
          nextSelectedEdgeId
        );
      }
    },
    [setSelection]
  );

  const handleSelectionChange = useCallback(
    ({ nodes, edges }: { nodes: Node[]; edges: Edge[] }) => {
      setSelection(
        nodes.map((n) => n.id),
        edges.length === 1 ? edges[0].id : null
      );
    },
    [setSelection]
  );

  // Commit final drag positions AND container entry/exit atomically in 1 undo step
  const onNodeDragStop = useCallback(
    (_event: MouseEvent | TouchEvent, draggedNode: Node, allDraggedNodes: Node[]) => {
      const draggedList = allDraggedNodes.length > 0 ? allDraggedNodes : [draggedNode];
      const nodeMap = new Map(diagram.nodes.map((n) => [n.id, n]));
      const commits: NodeDragCommit[] = [];

      // Check whether any container itself is being dragged in this gesture
      const draggedContainerIds = new Set(
        draggedList.filter((n) => n.type === 'container').map((n) => n.id)
      );

      for (const rfNode of draggedList) {
        const domainNode = nodeMap.get(rfNode.id);
        if (!domainNode) continue;

        if (domainNode.isContainer) {
          commits.push({
            id: domainNode.id,
            position: rfNode.position,
          });
          continue;
        }

        // If this node's parent container was also dragged, keep its relative coordinates intact
        if (domainNode.containerId && draggedContainerIds.has(domainNode.containerId)) {
          continue;
        }

        const currentParent = domainNode.containerId
          ? nodeMap.get(domainNode.containerId)
          : undefined;
        const absX =
          (currentParent ? currentParent.visual.position.x : 0) + rfNode.position.x;
        const absY =
          (currentParent ? currentParent.visual.position.y : 0) + rfNode.position.y;
        const nodeW = rfNode.measured?.width || 244;
        const nodeH = rfNode.measured?.height || 92;

        const targetContainer = findEnclosingContainer(
          diagram.nodes,
          absX + nodeW / 2,
          absY + nodeH / 2,
          domainNode.id
        );

        if (targetContainer) {
          const relX = Math.max(16, absX - targetContainer.visual.position.x);
          const relY = Math.max(54, absY - targetContainer.visual.position.y);
          commits.push({
            id: domainNode.id,
            position: { x: relX, y: relY },
            containerId: targetContainer.id,
            updateContainer: true,
          });
        } else if (domainNode.containerId) {
          // Dragged completely out of container -> detach at exact absolute coordinates (zero jump!)
          commits.push({
            id: domainNode.id,
            position: { x: absX, y: absY },
            containerId: undefined,
            updateContainer: true,
          });
        } else {
          commits.push({
            id: domainNode.id,
            position: rfNode.position,
          });
        }
      }

      setLiveDragPositions({});
      commitNodeDragStop(commits);
    },
    [diagram.nodes, commitNodeDragStop]
  );

  // Track active connection drag so hovered destination cards temporarily reveal & highlight handles
  const onConnectStart = useCallback(() => {
    setIsConnecting(true);
  }, []);

  // Handle manual connections between handles
  const onConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      if (connection.source === connection.target) return;
      addEdgeStore({
        source: connection.source,
        target: connection.target,
        sourceHandle: connection.sourceHandle,
        targetHandle: connection.targetHandle,
      });
    },
    [addEdgeStore]
  );

  // Dragging a connection handle into empty canvas space opens Quick-Add Element popover
  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent, connectionState: FinalConnectionState) => {
      setIsConnecting(false);
      if (connectionState.isValid || !connectionState.fromNode) return;
      const point =
        'changedTouches' in event ? event.changedTouches[0] : event;
      const flowPos = rf.screenToFlowPosition({
        x: point.clientX,
        y: point.clientY,
      });
      setQuickFilter('');
      setQuickConnect({
        screenX: point.clientX,
        screenY: point.clientY,
        flowPos,
        fromNodeId: connectionState.fromNode.id,
        fromHandleId: connectionState.fromHandle?.id,
      });
    },
    [rf]
  );

  // Draggable endpoint reconnection (preserves all edge metadata; canceling restores original)
  const onReconnectStart = useCallback(() => {
    setIsConnecting(true);
  }, []);

  const onReconnect = useCallback(
    (oldEdge: Edge, newConnection: Connection) => {
      if (!newConnection.source || !newConnection.target) return;
      if (newConnection.source === newConnection.target) return;
      reconnectEdge(oldEdge.id, {
        source: newConnection.source,
        target: newConnection.target,
        sourceHandle: newConnection.sourceHandle,
        targetHandle: newConnection.targetHandle,
      });
    },
    [reconnectEdge]
  );

  const onReconnectEnd = useCallback(() => {
    setIsConnecting(false);
  }, []);

  const onEdgeClick = useCallback(
    (_event: React.MouseEvent, edge: Edge) => {
      setContextMenu(null);
      setQuickConnect(null);
      setEditingNodeId(null);
      setSelection([], edge.id);
    },
    [setSelection, setEditingNodeId]
  );

  // Handle Drag-and-Drop from Element Library onto canvas (or directly into a container!)
  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  }, []);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const raw = e.dataTransfer.getData('application/revops-element');
      if (!raw) return;
      try {
        const item = JSON.parse(raw) as CatalogElement;
        const dropFlow = rf.screenToFlowPosition({
          x: e.clientX,
          y: e.clientY,
        });
        const centeredX = dropFlow.x - (item.isContainer ? 220 : 120);
        const centeredY = dropFlow.y - (item.isContainer ? 40 : 42);

        const targetContainer = item.isContainer
          ? undefined
          : findEnclosingContainer(diagram.nodes, dropFlow.x, dropFlow.y);

        const pos = targetContainer
          ? {
              x: Math.max(16, centeredX - targetContainer.visual.position.x),
              y: Math.max(54, centeredY - targetContainer.visual.position.y),
            }
          : { x: centeredX, y: centeredY };

        addNodeFromCatalog(item, pos, targetContainer?.id);
      } catch {
        // ignore invalid drop payload
      }
    },
    [rf, diagram.nodes, addNodeFromCatalog]
  );

  const handleQuickAddSelect = (el: CatalogElement) => {
    if (!quickConnect) return;
    const displayLabel = getProfileElementLabel(el, project.profile);
    const targetContainer = el.isContainer
      ? undefined
      : findEnclosingContainer(
          diagram.nodes,
          quickConnect.flowPos.x,
          quickConnect.flowPos.y
        );
    const pos = targetContainer
      ? {
          x: Math.max(16, quickConnect.flowPos.x - targetContainer.visual.position.x),
          y: Math.max(54, quickConnect.flowPos.y - targetContainer.visual.position.y),
        }
      : {
          x: quickConnect.flowPos.x,
          y: quickConnect.flowPos.y - 42,
        };

    const newId = addNodeFromCatalog(
      { ...el, label: displayLabel },
      pos,
      targetContainer?.id
    );
    addEdgeStore({
      source: quickConnect.fromNodeId,
      target: newId,
      sourceHandle: quickConnect.fromHandleId,
    });
    setQuickConnect(null);
  };

  // Global keyboard shortcuts (live discovery optimized)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;

      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickSearchOpen(true);
        return;
      }

      if (e.key === 'Escape') {
        setQuickConnect(null);
        setContextMenu(null);
        setEditingNodeId(null);
        if (presentationMode) setPresentationMode(false);
        return;
      }

      if (isEditableElement(e.target)) return;

      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (
        (mod && e.shiftKey && e.key.toLowerCase() === 'z') ||
        (mod && e.key.toLowerCase() === 'y')
      ) {
        e.preventDefault();
        redo();
      } else if (mod && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        copySelected();
      } else if (mod && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        pasteClipboard();
      } else if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (selectedNodeIds.length > 0) duplicateNodes(selectedNodeIds);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedNodeIds.length > 0 || selectedEdgeId) {
          e.preventDefault();
          deleteSelected();
        }
      } else if (e.shiftKey && e.key === '!') {
        e.preventDefault();
        rf.fitView({ padding: 0.14, duration: 250 });
      } else if (e.key === 'F2' && selectedNodeIds.length === 1) {
        e.preventDefault();
        setEditingNodeId(selectedNodeIds[0]);
      } else if (
        e.key.toLowerCase() === 'e' &&
        !mod &&
        selectedNodeIds.length === 1
      ) {
        e.preventDefault();
        toggleNodeExpanded(selectedNodeIds[0]);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    undo,
    redo,
    copySelected,
    pasteClipboard,
    duplicateNodes,
    deleteSelected,
    selectedNodeIds,
    selectedEdgeId,
    setEditingNodeId,
    toggleNodeExpanded,
    setQuickSearchOpen,
    presentationMode,
    setPresentationMode,
    rf,
  ]);

  const quickAddCandidates = useMemo(() => {
    const q = quickFilter.trim().toLowerCase();
    const list = CORE_ELEMENTS.filter((e) => !e.isContainer);
    if (!q) return list.filter((e) => e.common).slice(0, 10);
    return list
      .filter((e) => {
        const lbl = getProfileElementLabel(e, project.profile).toLowerCase();
        return lbl.includes(q) || e.description.toLowerCase().includes(q);
      })
      .slice(0, 10);
  }, [quickFilter, project.profile]);

  const contextNode =
    contextMenu?.kind === 'node'
      ? diagram.nodes.find((n) => n.id === contextMenu.targetId)
      : undefined;
  const contextEdge =
    contextMenu?.kind === 'edge'
      ? diagram.edges.find((e) => e.id === contextMenu.targetId)
      : undefined;

  const selectedEdgeColor = useMemo(() => {
    if (!selectedEdgeId) return undefined;
    const edge = diagram.edges.find((e) => e.id === selectedEdgeId);
    if (!edge) return undefined;
    const relMeta = RELATIONSHIP_META[edge.semantics.relationshipType];
    return edge.visual?.color || relMeta.defaultColor;
  }, [selectedEdgeId, diagram.edges]);

  return (
    <div
      ref={wrapperRef}
      style={
        selectedEdgeColor
          ? ({ '--selected-edge-color': selectedEdgeColor } as React.CSSProperties)
          : undefined
      }
      className={`relative h-full w-full flex-1 bg-slate-50 dark:bg-[#111317] ${
        isConnecting ? 'blueprint-connecting' : ''
      } ${presentationMode ? 'blueprint-presentation' : ''}`}
    >
      {/* Breadcrumb Navigation Bar for Nested Subprocesses */}
      {breadcrumbs.length > 1 && (
        <div className="absolute left-3 top-3 z-20 flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#2C323D] bg-white/95 dark:bg-[#181B20]/95 px-2.5 py-1.5 text-xs shadow-md backdrop-blur">
          <button
            type="button"
            onClick={() => {
              const parent = breadcrumbs[breadcrumbs.length - 2];
              if (parent) switchDiagram(parent.id);
            }}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold text-[#F97316] hover:bg-orange-500/10"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Parent
          </button>
          <span className="text-slate-300 dark:text-slate-600">|</span>
          {breadcrumbs.map((b, idx) => (
            <React.Fragment key={b.id}>
              {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
              <button
                type="button"
                onClick={() => switchDiagram(b.id)}
                className={`truncate max-w-[180px] rounded px-1 py-0.5 ${
                  idx === breadcrumbs.length - 1
                    ? 'font-semibold text-slate-900 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {b.name}
              </button>
            </React.Fragment>
          ))}
        </div>
      )}

      {/* Empty Canvas Prompt */}
      {diagram.nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-[#2E3440] bg-white/80 dark:bg-[#181B20]/80 px-6 py-5 text-center backdrop-blur-sm max-w-md">
            <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              Start mapping your CRM architecture
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Click or drag elements from the left library, or right-click anywhere on the canvas to add processes, CRM objects, automation, or system containers.
            </p>
          </div>
        </div>
      )}

      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        colorMode={theme}
        connectionMode={ConnectionMode.Loose}
        edgesReconnectable={!presentationMode}
        reconnectRadius={24}
        snapToGrid={snapToGrid}
        snapGrid={SNAP_GRID}
        fitView
        fitViewOptions={FIT_VIEW_OPTIONS}
        minZoom={0.15}
        maxZoom={2.2}
        multiSelectionKeyCode="Shift"
        selectionKeyCode="Shift"
        panOnDrag
        panOnScroll
        deleteKeyCode={null}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeDragStop={onNodeDragStop}
        onEdgeClick={onEdgeClick}
        onConnectStart={onConnectStart}
        onConnect={onConnect}
        onConnectEnd={onConnectEnd}
        onReconnectStart={onReconnectStart}
        onReconnect={onReconnect}
        onReconnectEnd={onReconnectEnd}
        onDragOver={onDragOver}
        onDrop={onDrop}
        onSelectionChange={handleSelectionChange}
        onPaneClick={() => {
          setContextMenu(null);
          setQuickConnect(null);
          setEditingNodeId(null);
        }}
        onPaneContextMenu={(e) => {
          e.preventDefault();
          setQuickConnect(null);
          setContextMenu({
            kind: 'pane',
            screenX: e.clientX,
            screenY: e.clientY,
            flowPos: rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }),
          });
        }}
        onNodeContextMenu={(e, node) => {
          e.preventDefault();
          setQuickConnect(null);
          setSelection([node.id], null);
          setContextMenu({
            kind: 'node',
            screenX: e.clientX,
            screenY: e.clientY,
            flowPos: rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }),
            targetId: node.id,
          });
        }}
        onEdgeContextMenu={(e, edge) => {
          e.preventDefault();
          setQuickConnect(null);
          setSelection([], edge.id);
          setContextMenu({
            kind: 'edge',
            screenX: e.clientX,
            screenY: e.clientY,
            flowPos: rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }),
            targetId: edge.id,
          });
        }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          size={1.25}
          color={theme === 'dark' ? '#2A303C' : '#CBD5E1'}
        />
        <Controls position="bottom-left" showInteractive={!presentationMode} />
        <MiniMap
          position="bottom-right"
          pannable
          zoomable
          bgColor={theme === 'dark' ? '#161920' : '#F8FAFC'}
          nodeColor={(n) =>
            n.type === 'container'
              ? theme === 'dark'
                ? 'rgba(249, 115, 22, 0.32)'
                : 'rgba(249, 115, 22, 0.24)'
              : theme === 'dark'
              ? '#94A3B8'
              : '#475569'
          }
          nodeStrokeColor={(n) =>
            n.type === 'container'
              ? '#F97316'
              : theme === 'dark'
              ? '#E2E8F0'
              : '#1E293B'
          }
          nodeStrokeWidth={2}
          maskColor={theme === 'dark' ? 'rgba(11, 13, 18, 0.62)' : 'rgba(203, 213, 225, 0.55)'}
          maskStrokeColor="#F97316"
          maskStrokeWidth={1.5}
        />
      </ReactFlow>

      {/* Quick-Add Element Popover on Drag-Connection to Empty Canvas */}
      {quickConnect && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setQuickConnect(null)} />
          <div
            style={{
              left: Math.min(quickConnect.screenX, window.innerWidth - 260),
              top: Math.min(quickConnect.screenY, window.innerHeight - 340),
            }}
            className="fixed z-50 w-60 rounded-lg border border-slate-200 dark:border-[#2C323D] bg-white dark:bg-[#181B20] shadow-2xl p-2"
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#F97316]">
                Connect New Element
              </span>
              <button
                type="button"
                onClick={() => setQuickConnect(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <input
              autoFocus
              value={quickFilter}
              onChange={(e) => setQuickFilter(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && quickAddCandidates.length > 0) {
                  e.preventDefault();
                  handleQuickAddSelect(quickAddCandidates[0]);
                }
              }}
              placeholder="Type element name..."
              className="mb-1.5 w-full rounded border border-slate-200 dark:border-[#2C323D] bg-slate-50 dark:bg-[#111317] px-2 py-1 text-xs outline-none focus:border-[#F97316]"
            />
            <div className="max-h-56 overflow-y-auto space-y-0.5">
              {quickAddCandidates.map((el) => (
                <button
                  key={el.key}
                  type="button"
                  onClick={() => handleQuickAddSelect(el)}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#232732]"
                >
                  <IconRenderer iconKey={el.iconKey} className="w-3.5 h-3.5 text-[#F97316]" />
                  <span className="truncate">
                    {getProfileElementLabel(el, project.profile)}
                  </span>
                </button>
              ))}
              {quickAddCandidates.length === 0 && (
                <div className="px-2 py-3 text-center text-xs text-slate-400">
                  No matching elements
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Contextual Right-Click Menu */}
      {contextMenu && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setContextMenu(null)} />
          <div
            style={{
              left: Math.min(contextMenu.screenX, window.innerWidth - 230),
              top: Math.min(contextMenu.screenY, window.innerHeight - 280),
            }}
            className="fixed z-50 w-56 rounded-lg border border-slate-200 dark:border-[#2C323D] bg-white dark:bg-[#181B20] shadow-xl p-1.5 text-xs space-y-0.5"
          >
            {contextMenu.kind === 'pane' && (
              <>
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Quick Add Here
                </div>
                {['process_step', 'decision', 'workflow', 'contact', 'system_container'].map(
                  (key) => {
                    const el = CORE_ELEMENTS.find((c) => c.key === key);
                    if (!el) return null;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          addNodeFromCatalog(
                            { ...el, label: getProfileElementLabel(el, project.profile) },
                            contextMenu.flowPos
                          );
                          setContextMenu(null);
                        }}
                        className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-[#22262F]"
                      >
                        <Plus className="w-3.5 h-3.5 text-[#F97316]" />
                        {getProfileElementLabel(el, project.profile)}
                      </button>
                    );
                  }
                )}
                <div className="my-1 border-t border-slate-100 dark:border-[#252A34]" />
                <button
                  type="button"
                  onClick={() => {
                    pasteClipboard();
                    setContextMenu(null);
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-[#22262F]"
                >
                  <Copy className="w-3.5 h-3.5" /> Paste Clipboard
                </button>
                <button
                  type="button"
                  onClick={() => {
                    autoLayout('LR');
                    setContextMenu(null);
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-[#22262F]"
                >
                  <Maximize2 className="w-3.5 h-3.5" /> Auto-Layout Horizontal
                </button>
              </>
            )}

            {contextMenu.kind === 'node' && contextNode && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditingNodeId(contextNode.id);
                    setContextMenu(null);
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-[#22262F]"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Rename Inline
                </button>

                {contextNode.isContainer ? (
                  <button
                    type="button"
                    onClick={() => {
                      toggleContainerCollapsed(contextNode.id);
                      setContextMenu(null);
                    }}
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-[#22262F]"
                  >
                    <Minimize2 className="w-3.5 h-3.5" />
                    {contextNode.visual.collapsed ? 'Expand Contents' : 'Collapse Contents'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        toggleNodeExpanded(contextNode.id);
                        setContextMenu(null);
                      }}
                      className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-[#22262F]"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      {contextNode.visual.expanded ? 'Collapse Card' : 'Expand Card'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        createOrOpenSubprocess(contextNode.id);
                        setContextMenu(null);
                      }}
                      className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-[#F97316] hover:bg-orange-500/10"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      {contextNode.childDiagramId ? 'Open Subprocess' : 'Create Subprocess'}
                    </button>

                    {contextNode.containerId && (
                      <button
                        type="button"
                        onClick={() => {
                          const parent = diagram.nodes.find(
                            (n) => n.id === contextNode.containerId
                          );
                          const absX =
                            (parent ? parent.visual.position.x : 0) +
                            contextNode.visual.position.x;
                          const absY =
                            (parent ? parent.visual.position.y : 0) +
                            contextNode.visual.position.y;
                          assignNodeContainer(contextNode.id, undefined, {
                            x: absX,
                            y: absY,
                          });
                          setContextMenu(null);
                        }}
                        className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-[#22262F]"
                      >
                        <FolderMinus className="w-3.5 h-3.5" /> Detach from Container
                      </button>
                    )}
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    duplicateNodes([contextNode.id]);
                    setContextMenu(null);
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-[#22262F]"
                >
                  <Copy className="w-3.5 h-3.5" /> Duplicate
                </button>
                <div className="my-1 border-t border-slate-100 dark:border-[#252A34]" />
                <button
                  type="button"
                  onClick={() => {
                    deleteNodeById(contextNode.id);
                    setContextMenu(null);
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-red-600 dark:text-red-400 hover:bg-red-500/10"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
              </>
            )}

            {contextMenu.kind === 'edge' && contextEdge && (
              <>
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Relationship Type
                </div>
                {(
                  [
                    'process_transition',
                    'conditional_branch',
                    'data_flow',
                    'bidirectional_sync',
                    'automation_trigger',
                    'manual_handoff',
                  ] as RelationshipType[]
                ).map((rt) => (
                  <button
                    key={rt}
                    type="button"
                    onClick={() => {
                      updateEdgeSemantics(
                        contextEdge.id,
                        {
                          relationshipType: rt,
                          direction: RELATIONSHIP_META[rt].defaultBidirectional
                            ? 'bidirectional'
                            : 'unidirectional',
                        },
                        true
                      );
                      setContextMenu(null);
                    }}
                    className="flex w-full items-center gap-2 rounded px-2 py-1 hover:bg-slate-100 dark:hover:bg-[#22262F]"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: RELATIONSHIP_META[rt].defaultColor }}
                    />
                    {RELATIONSHIP_META[rt].label}
                  </button>
                ))}
                <div className="my-1 border-t border-slate-100 dark:border-[#252A34]" />
                <button
                  type="button"
                  onClick={() => {
                    reverseEdgeDirection(contextEdge.id);
                    setContextMenu(null);
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-[#22262F]"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Reverse Direction
                </button>
                <button
                  type="button"
                  onClick={() => {
                    deleteEdgeById(contextEdge.id);
                    setContextMenu(null);
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-red-600 dark:text-red-400 hover:bg-red-500/10"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete Connection
                </button>
              </>
            )}
          </div>
        </>
      )}

      {/* Minimal Floating Bar in Presentation Mode */}
      {presentationMode && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 flex max-w-[calc(100vw-2rem)] items-center gap-2 whitespace-nowrap rounded-full border border-slate-200 dark:border-[#2E3440] bg-white/95 dark:bg-[#181B20]/95 px-4 py-2 shadow-2xl backdrop-blur">
          <span className="shrink-0 whitespace-nowrap text-xs font-bold text-[#F97316]">
            RevOps Blueprint
          </span>
          <span className="shrink-0 text-slate-300 dark:text-slate-600">|</span>
          <select
            value={diagram.id}
            onChange={(e) => switchDiagram(e.target.value)}
            aria-label="Switch diagram"
            className="max-w-[240px] truncate bg-transparent text-xs font-medium text-slate-800 dark:text-slate-100 outline-none"
          >
            {project.diagramOrder.map((id) => {
              const d = project.diagrams[id];
              if (!d) return null;
              return (
                <option key={id} value={id} className="bg-white dark:bg-[#181B20]">
                  {d.parentDiagramId ? '↳ ' : ''}
                  {d.name}
                </option>
              );
            })}
          </select>
          <button
            type="button"
            onClick={() => rf.fitView({ padding: 0.12, duration: 250 })}
            className="shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#252A34]"
          >
            Fit View
          </button>
          <button
            type="button"
            onClick={() => setPresentationMode(false)}
            className="shrink-0 whitespace-nowrap rounded-full bg-[#F97316] px-3 py-1 text-xs font-semibold text-white hover:bg-[#EA580C] transition-colors"
          >
            Exit Presentation (Esc)
          </button>
        </div>
      )}
    </div>
  );
};
