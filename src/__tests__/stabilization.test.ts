import { describe, expect, it } from 'vitest';
import { useBlueprintStore } from '../store/useBlueprintStore';
import { findUnoccupiedPosition, getOccupiedRects } from '../utils/positioning';
import { applyDagreLayout, orientEdgesForLayout } from '../utils/layout';

describe('V1 stabilization regressions', () => {
  it('setSelection skips no-op updates to prevent React Flow render loops', () => {
    const store = useBlueprintStore.getState();
    store.setSelection([], null);
    const firstRef = useBlueprintStore.getState().selectedNodeIds;

    store.setSelection([], null);
    const secondRef = useBlueprintStore.getState().selectedNodeIds;
    expect(secondRef).toBe(firstRef);

    store.setSelection(['node-a'], null);
    const thirdRef = useBlueprintStore.getState().selectedNodeIds;
    store.setSelection(['node-a'], null);
    expect(useBlueprintStore.getState().selectedNodeIds).toBe(thirdRef);

    store.setSelection([], null);
  });

  it('findUnoccupiedPosition places new elements outside existing nodes and containers', () => {
    const diagram = useBlueprintStore.getState().getActiveDiagram();
    const firstContainer = diagram.nodes.find((n) => n.isContainer);
    expect(firstContainer).toBeTruthy();

    // Request placement right in the middle of an existing container
    const preferred = {
      x: firstContainer!.visual.position.x + 80,
      y: firstContainer!.visual.position.y + 80,
    };

    const placed = findUnoccupiedPosition(diagram.nodes, preferred, 244, 96, 24);
    const occupied = getOccupiedRects(diagram.nodes);

    const overlapsAny = occupied.some(
      (r) =>
        placed.x < r.x + r.width + 20 &&
        placed.x + 244 + 20 > r.x &&
        placed.y < r.y + r.height + 20 &&
        placed.y + 96 + 20 > r.y
    );
    expect(overlapsAny).toBe(false);
  });

  it('commitContainerResize updates dimensions while preserving child canvas positions and edges', () => {
    const store = useBlueprintStore.getState();
    const beforeDiag = store.getActiveDiagram();
    const container = beforeDiag.nodes.find((n) => n.isContainer);
    expect(container).toBeTruthy();

    const childBefore = beforeDiag.nodes.find((n) => n.containerId === container!.id);
    expect(childBefore).toBeTruthy();
    const childAbsXBefore =
      container!.visual.position.x + childBefore!.visual.position.x;
    const childAbsYBefore =
      container!.visual.position.y + childBefore!.visual.position.y;
    const edgeCountBefore = beforeDiag.edges.length;

    // Resize from bottom-right first
    store.commitContainerResize(container!.id, {
      x: container!.visual.position.x,
      y: container!.visual.position.y,
      width: (container!.visual.width || 440) + 80,
      height: (container!.visual.height || 280) + 60,
    });

    const afterBR = useBlueprintStore.getState().getActiveDiagram();
    const containerBR = afterBR.nodes.find((n) => n.id === container!.id)!;
    expect(containerBR.visual.width).toBe((container!.visual.width || 440) + 80);
    expect(containerBR.visual.height).toBe((container!.visual.height || 280) + 60);
    expect(afterBR.edges.length).toBe(edgeCountBefore);

    // Resize from top-left (origin shifts left/up by 30px) -> child absolute position preserved
    store.commitContainerResize(container!.id, {
      x: containerBR.visual.position.x - 30,
      y: containerBR.visual.position.y - 30,
      width: (containerBR.visual.width || 520) + 30,
      height: (containerBR.visual.height || 340) + 30,
    });

    const afterTL = useBlueprintStore.getState().getActiveDiagram();
    const containerTL = afterTL.nodes.find((n) => n.id === container!.id)!;
    const childTL = afterTL.nodes.find((n) => n.id === childBefore!.id)!;
    expect(containerTL.visual.position.x + childTL.visual.position.x).toBe(childAbsXBefore);
    expect(containerTL.visual.position.y + childTL.visual.position.y).toBe(childAbsYBefore);
    expect(afterTL.edges.length).toBe(edgeCountBefore);
  });

  it('orientEdgesForLayout aligns handles with LR and TB orientations while preserving labels', () => {
    const diag = useBlueprintStore.getState().getActiveDiagram();
    const originalLabels = diag.edges.map((e) => e.semantics.label);

    const lrNodes = applyDagreLayout(diag.nodes, diag.edges, 'LR');
    const lrEdges = orientEdgesForLayout(lrNodes, diag.edges, 'LR');
    expect(lrEdges.map((e) => e.semantics.label)).toEqual(originalLabels);
    expect(lrEdges.some((e) => e.sourceHandle === 'right' && e.targetHandle === 'left')).toBe(
      true
    );

    const tbNodes = applyDagreLayout(diag.nodes, diag.edges, 'TB');
    const tbEdges = orientEdgesForLayout(tbNodes, diag.edges, 'TB');
    expect(tbEdges.map((e) => e.semantics.label)).toEqual(originalLabels);
    expect(tbEdges.some((e) => e.sourceHandle === 'bottom' && e.targetHandle === 'top')).toBe(
      true
    );
  });
});
