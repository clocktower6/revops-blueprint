import dagre from 'dagre';
import { BlueprintEdge, BlueprintNode } from '../types/schema';

const DEFAULT_NODE_W = 240;
const DEFAULT_NODE_H = 88;
const EXPANDED_NODE_H = 210;
const CONTAINER_PAD_X = 36;
const CONTAINER_PAD_TOP = 76;
const CONTAINER_PAD_BOTTOM = 36;

/**
 * Automatic horizontal (LR) or vertical (TB) layout using Dagre.
 * Preserves container membership by laying out children inside each container first,
 * resizing the container cleanly to wrap them, and then laying out top-level items.
 */
export function applyDagreLayout(
  nodes: BlueprintNode[],
  edges: BlueprintEdge[],
  direction: 'LR' | 'TB'
): BlueprintNode[] {
  const cloned: BlueprintNode[] = nodes.map((n) => ({
    ...n,
    visual: { ...n.visual, position: { ...n.visual.position } },
  }));

  const nodeMap = new Map(cloned.map((n) => [n.id, n]));
  const containers = cloned.filter((n) => n.isContainer);
  const containerChildren = new Map<string, BlueprintNode[]>();

  for (const c of containers) {
    containerChildren.set(c.id, []);
  }
  for (const n of cloned) {
    if (!n.isContainer && n.containerId && containerChildren.has(n.containerId)) {
      containerChildren.get(n.containerId)!.push(n);
    }
  }

  // 1. Lay out children inside each expanded container
  for (const container of containers) {
    const children = containerChildren.get(container.id) || [];
    if (children.length === 0 || container.visual.collapsed) continue;

    const childIds = new Set(children.map((c) => c.id));
    const g = new dagre.graphlib.Graph();
    g.setDefaultEdgeLabel(() => ({}));
    g.setGraph({
      rankdir: direction,
      nodesep: 40,
      ranksep: 65,
      marginx: 10,
      marginy: 10,
    });

    for (const child of children) {
      const w = child.visual.width || DEFAULT_NODE_W;
      const h = child.visual.expanded ? EXPANDED_NODE_H : DEFAULT_NODE_H;
      g.setNode(child.id, { width: w, height: h });
    }

    for (const e of edges) {
      if (childIds.has(e.source) && childIds.has(e.target)) {
        g.setEdge(e.source, e.target);
      }
    }

    dagre.layout(g);

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const child of children) {
      const pos = g.node(child.id);
      const w = child.visual.width || DEFAULT_NODE_W;
      const h = child.visual.expanded ? EXPANDED_NODE_H : DEFAULT_NODE_H;
      const left = pos.x - w / 2;
      const top = pos.y - h / 2;
      minX = Math.min(minX, left);
      minY = Math.min(minY, top);
      maxX = Math.max(maxX, left + w);
      maxY = Math.max(maxY, top + h);
      child.visual.position = { x: left, y: top };
    }

    // Normalize children inside container padding
    for (const child of children) {
      child.visual.position = {
        x: Math.round(child.visual.position.x - minX + CONTAINER_PAD_X),
        y: Math.round(child.visual.position.y - minY + CONTAINER_PAD_TOP),
      };
    }

    container.visual.width = Math.max(360, Math.round(maxX - minX + CONTAINER_PAD_X * 2));
    container.visual.height = Math.max(
      220,
      Math.round(maxY - minY + CONTAINER_PAD_TOP + CONTAINER_PAD_BOTTOM)
    );
  }

  // 2. Lay out top-level nodes (containers + uncontained nodes)
  const topLevel = cloned.filter((n) => n.isContainer || !n.containerId || !nodeMap.has(n.containerId));
  const topIds = new Set(topLevel.map((n) => n.id));

  const rootGraph = new dagre.graphlib.Graph();
  rootGraph.setDefaultEdgeLabel(() => ({}));
  rootGraph.setGraph({
    rankdir: direction,
    nodesep: 64,
    ranksep: 96,
    marginx: 40,
    marginy: 40,
  });

  for (const n of topLevel) {
    const w = n.isContainer
      ? n.visual.width || 420
      : n.visual.width || DEFAULT_NODE_W;
    const h = n.isContainer
      ? n.visual.collapsed
        ? 64
        : n.visual.height || 260
      : n.visual.expanded
      ? EXPANDED_NODE_H
      : DEFAULT_NODE_H;
    rootGraph.setNode(n.id, { width: w, height: h });
  }

  // Map cross-container edges to their top-level ancestors for clean macro ranking
  const addedMacroEdges = new Set<string>();
  const getTopId = (id: string): string | undefined => {
    const node = nodeMap.get(id);
    if (!node) return undefined;
    if (topIds.has(node.id)) return node.id;
    if (node.containerId && topIds.has(node.containerId)) return node.containerId;
    return undefined;
  };

  for (const e of edges) {
    const s = getTopId(e.source);
    const t = getTopId(e.target);
    if (s && t && s !== t) {
      const key = `${s}->${t}`;
      if (!addedMacroEdges.has(key)) {
        addedMacroEdges.add(key);
        rootGraph.setEdge(s, t);
      }
    }
  }

  dagre.layout(rootGraph);

  for (const n of topLevel) {
    const pos = rootGraph.node(n.id);
    if (!pos) continue;
    const w = n.isContainer
      ? n.visual.width || 420
      : n.visual.width || DEFAULT_NODE_W;
    const h = n.isContainer
      ? n.visual.collapsed
        ? 64
        : n.visual.height || 260
      : n.visual.expanded
      ? EXPANDED_NODE_H
      : DEFAULT_NODE_H;
    n.visual.position = {
      x: Math.round(pos.x - w / 2),
      y: Math.round(pos.y - h / 2),
    };
  }

  return cloned;
}

/**
 * Re-orients edge sourceHandle/targetHandle IDs to match the chosen auto-layout
 * orientation ('LR' or 'TB') and relative node positions, preserving all edge
 * semantics (labels, conditions, types) and avoiding routing through container headers.
 */
export function orientEdgesForLayout(
  nodes: BlueprintNode[],
  edges: BlueprintEdge[],
  direction: 'LR' | 'TB'
): BlueprintEdge[] {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  const getAbsCenter = (node: BlueprintNode): { x: number; y: number } => {
    const parent = node.containerId ? nodeMap.get(node.containerId) : undefined;
    const absX = (parent ? parent.visual.position.x : 0) + node.visual.position.x;
    const absY = (parent ? parent.visual.position.y : 0) + node.visual.position.y;
    const w = node.isContainer
      ? node.visual.width || 420
      : node.visual.width || DEFAULT_NODE_W;
    const h = node.isContainer
      ? node.visual.collapsed
        ? 64
        : node.visual.height || 260
      : node.visual.expanded
      ? EXPANDED_NODE_H
      : DEFAULT_NODE_H;
    return { x: absX + w / 2, y: absY + h / 2 };
  };

  return edges.map((edge) => {
    const src = nodeMap.get(edge.source);
    const tgt = nodeMap.get(edge.target);
    if (!src || !tgt) return edge;

    const sc = getAbsCenter(src);
    const tc = getAbsCenter(tgt);
    const dx = tc.x - sc.x;
    const dy = tc.y - sc.y;

    let sourceHandle: string;
    let targetHandle: string;

    if (direction === 'LR') {
      if (Math.abs(dx) >= 60) {
        sourceHandle = dx >= 0 ? 'right' : 'left';
        targetHandle = dx >= 0 ? 'left' : 'right';
      } else {
        sourceHandle = dy >= 0 ? 'bottom' : 'top';
        targetHandle = dy >= 0 ? 'top' : 'bottom';
      }
    } else {
      // TB layout: prefer side entry when crossing into a container from the left/right
      const crossesIntoContainer =
        !src.containerId && Boolean(tgt.containerId) && Math.abs(dx) > Math.abs(dy) * 0.85;
      if (crossesIntoContainer || Math.abs(dy) < 40) {
        sourceHandle = dx >= 0 ? 'right' : 'left';
        targetHandle = dx >= 0 ? 'left' : 'right';
      } else {
        sourceHandle = dy >= 0 ? 'bottom' : 'top';
        targetHandle = dy >= 0 ? 'top' : 'bottom';
      }
    }

    return {
      ...edge,
      sourceHandle,
      targetHandle,
    };
  });
}

/**
 * Detects horizontal edges whose direct corridor between source and target
 * intersects one or more intermediate cards (common for skip-edges in LR auto-layout).
 * Returns a map of edgeId -> downward detour offset (px) that routes cleanly below
 * the blocking intermediate cards without crossing container headers.
 */
export function computeSkipEdgeDetours(
  nodes: BlueprintNode[],
  edges: BlueprintEdge[]
): Record<string, number> {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const collapsedContainers = new Set(
    nodes.filter((n) => n.isContainer && n.visual.collapsed).map((n) => n.id)
  );

  interface Box {
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    cx: number;
    cy: number;
  }

  const boxes = new Map<string, Box>();
  for (const n of nodes) {
    if (n.isContainer) continue;
    if (n.containerId && collapsedContainers.has(n.containerId)) continue;
    const parent = n.containerId ? nodeMap.get(n.containerId) : undefined;
    const x = (parent ? parent.visual.position.x : 0) + n.visual.position.x;
    const y = (parent ? parent.visual.position.y : 0) + n.visual.position.y;
    const width = n.visual.width || DEFAULT_NODE_W;
    const height = n.visual.expanded ? EXPANDED_NODE_H : DEFAULT_NODE_H;
    boxes.set(n.id, { id: n.id, x, y, width, height, cx: x + width / 2, cy: y + height / 2 });
  }

  const allBoxes = Array.from(boxes.values());
  const detours: Record<string, number> = {};
  let laneIndex = 0;

  for (const edge of edges) {
    const src = boxes.get(edge.source);
    const tgt = boxes.get(edge.target);
    if (!src || !tgt) continue;

    const dx = tgt.cx - src.cx;
    const dy = tgt.cy - src.cy;
    // Only apply to predominantly horizontal spans wide enough to skip a rank
    if (Math.abs(dx) < 280 || Math.abs(dy) > 110) continue;

    const leftX = Math.min(src.cx, tgt.cx) + 40;
    const rightX = Math.max(src.cx, tgt.cx) - 40;
    const bandTop = Math.min(src.cy, tgt.cy) - 44;
    const bandBottom = Math.max(src.cy, tgt.cy) + 44;

    let maxBlockingBottom = -Infinity;
    let blocked = false;

    for (const mid of allBoxes) {
      if (mid.id === src.id || mid.id === tgt.id) continue;
      const midRight = mid.x + mid.width;
      const midBottom = mid.y + mid.height;
      const horizOverlap = midRight > leftX && mid.x < rightX;
      const vertOverlap = midBottom > bandTop && mid.y < bandBottom;
      if (horizOverlap && vertOverlap) {
        blocked = true;
        maxBlockingBottom = Math.max(maxBlockingBottom, midBottom);
      }
    }

    if (blocked) {
      const baseRefY = Math.max(src.cy, tgt.cy);
      const rawOffset = Math.round(maxBlockingBottom - baseRefY + 34 + (laneIndex % 3) * 26);
      detours[edge.id] = Math.max(56, Math.min(200, rawOffset));
      laneIndex += 1;
    }
  }

  return detours;
}
