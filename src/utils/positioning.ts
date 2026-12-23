import { BlueprintNode } from '../types/schema';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const DEFAULT_NODE_W = 244;
const DEFAULT_NODE_H = 96;
const EXPANDED_NODE_H = 220;
const DEFAULT_CONTAINER_W = 440;
const DEFAULT_CONTAINER_H = 280;
const COLLAPSED_CONTAINER_H = 58;

/**
 * Computes absolute bounding boxes for all visible nodes and containers on the canvas.
 */
export function getOccupiedRects(nodes: BlueprintNode[]): Rect[] {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const rects: Rect[] = [];

  for (const node of nodes) {
    const parent = node.containerId ? nodeMap.get(node.containerId) : undefined;
    if (parent?.visual.collapsed) continue;

    const absX = parent
      ? parent.visual.position.x + node.visual.position.x
      : node.visual.position.x;
    const absY = parent
      ? parent.visual.position.y + node.visual.position.y
      : node.visual.position.y;

    const width = node.isContainer
      ? node.visual.width || DEFAULT_CONTAINER_W
      : node.visual.width || DEFAULT_NODE_W;
    const height = node.isContainer
      ? node.visual.collapsed
        ? COLLAPSED_CONTAINER_H
        : node.visual.height || DEFAULT_CONTAINER_H
      : node.visual.expanded
      ? EXPANDED_NODE_H
      : DEFAULT_NODE_H;

    rects.push({ x: absX, y: absY, width, height });
  }

  return rects;
}

function rectsOverlap(a: Rect, b: Rect, margin: number): boolean {
  return (
    a.x < b.x + b.width + margin &&
    a.x + a.width + margin > b.x &&
    a.y < b.y + b.height + margin &&
    a.y + a.height + margin > b.y
  );
}

/**
 * Finds the nearest unoccupied top-level canvas position near `preferredPos`
 * that does not overlap any existing node or container.
 * Used for click-to-add so new elements never stack onto existing nodes or
 * unintentionally auto-parent into containers.
 */
export function findUnoccupiedPosition(
  nodes: BlueprintNode[],
  preferredPos: { x: number; y: number },
  width = DEFAULT_NODE_W,
  height = DEFAULT_NODE_H,
  margin = 24
): { x: number; y: number } {
  const occupied = getOccupiedRects(nodes);
  const snap = (v: number) => Math.round(v / 16) * 16;

  const baseX = snap(preferredPos.x);
  const baseY = snap(preferredPos.y);

  const isFree = (x: number, y: number): boolean => {
    const candidate: Rect = { x, y, width, height };
    return !occupied.some((r) => rectsOverlap(candidate, r, margin));
  };

  if (isFree(baseX, baseY)) {
    return { x: baseX, y: baseY };
  }

  // Spiral outward in grid-aligned increments preferring right/bottom/left/top nearby space
  const stepX = Math.max(128, snap(width * 0.6));
  const stepY = Math.max(80, snap(height * 0.85));

  for (let ring = 1; ring <= 14; ring++) {
    const candidates: Array<{ x: number; y: number; dist: number }> = [];
    for (let dx = -ring; dx <= ring; dx++) {
      for (let dy = -ring; dy <= ring; dy++) {
        if (Math.abs(dx) !== ring && Math.abs(dy) !== ring) continue;
        const cx = snap(baseX + dx * stepX);
        const cy = snap(baseY + dy * stepY);
        const dist = Math.hypot(cx - baseX, cy - baseY);
        candidates.push({ x: cx, y: cy, dist });
      }
    }
    candidates.sort((a, b) => a.dist - b.dist);
    for (const c of candidates) {
      if (isFree(c.x, c.y)) {
        return { x: c.x, y: c.y };
      }
    }
  }

  // Fallback: place cleanly to the right of the rightmost occupied element
  const maxRight = occupied.reduce((m, r) => Math.max(m, r.x + r.width), baseX);
  return { x: snap(maxRight + margin * 2), y: baseY };
}
