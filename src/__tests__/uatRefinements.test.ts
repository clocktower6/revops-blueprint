import { describe, expect, it } from 'vitest';
import { useBlueprintStore } from '../store/useBlueprintStore';

describe('UAT usability refinements (expand, edge reconnect/delete, undo/redo)', () => {
  it('reconnectEdge updates endpoints while preserving all semantics and styling, and supports undo/redo', () => {
    const store = useBlueprintStore.getState();
    const diag = store.getActiveDiagram();
    const edge = diag.edges[0];
    expect(edge).toBeDefined();

    // Customize edge semantics & visual overrides to verify full preservation
    store.updateEdgeSemantics(
      edge.id,
      {
        label: 'Qualified Sync',
        relationshipType: 'bidirectional_sync',
        businessRule: 'Only sync MQLs',
        notes: 'Critical CRM bridge',
      },
      true
    );
    store.updateEdgeVisual(edge.id, { color: '#3B82F6', strokeStyle: 'dashed' });

    const beforeEdge = useBlueprintStore
      .getState()
      .getActiveDiagram()
      .edges.find((e) => e.id === edge.id)!;

    // Pick a different valid target node
    const alternateTarget = diag.nodes.find(
      (n) => !n.isContainer && n.id !== beforeEdge.source && n.id !== beforeEdge.target
    )!;
    expect(alternateTarget).toBeDefined();

    // Self-loop must be rejected without modifying edge
    const selfLoopOk = useBlueprintStore.getState().reconnectEdge(edge.id, {
      source: beforeEdge.source,
      target: beforeEdge.source,
      sourceHandle: 'right',
      targetHandle: 'left',
    });
    expect(selfLoopOk).toBe(false);

    // Valid reconnection
    const ok = useBlueprintStore.getState().reconnectEdge(edge.id, {
      source: beforeEdge.source,
      target: alternateTarget.id,
      sourceHandle: 'bottom',
      targetHandle: 'top',
    });
    expect(ok).toBe(true);

    const reconnected = useBlueprintStore
      .getState()
      .getActiveDiagram()
      .edges.find((e) => e.id === edge.id)!;
    expect(reconnected.target).toBe(alternateTarget.id);
    expect(reconnected.sourceHandle).toBe('bottom');
    expect(reconnected.targetHandle).toBe('top');
    // All semantics & visual styling preserved
    expect(reconnected.semantics).toEqual(beforeEdge.semantics);
    expect(reconnected.visual).toEqual(beforeEdge.visual);

    // Undo restores original endpoints
    useBlueprintStore.getState().undo();
    const undone = useBlueprintStore
      .getState()
      .getActiveDiagram()
      .edges.find((e) => e.id === edge.id)!;
    expect(undone.target).toBe(beforeEdge.target);
    expect(undone.sourceHandle).toBe(beforeEdge.sourceHandle);
    expect(undone.targetHandle).toBe(beforeEdge.targetHandle);

    // Redo reapplies reconnected endpoints
    useBlueprintStore.getState().redo();
    const redone = useBlueprintStore
      .getState()
      .getActiveDiagram()
      .edges.find((e) => e.id === edge.id)!;
    expect(redone.target).toBe(alternateTarget.id);
    expect(redone.semantics.label).toBe('Qualified Sync');
  });

  it('deletes a selected connection via deleteSelected and restores it on undo', () => {
    const store = useBlueprintStore.getState();
    const diag = store.getActiveDiagram();
    const targetEdge = diag.edges[0];
    const countBefore = diag.edges.length;

    store.setSelection([], targetEdge.id);
    expect(useBlueprintStore.getState().selectedEdgeId).toBe(targetEdge.id);

    useBlueprintStore.getState().deleteSelected();
    const afterDelete = useBlueprintStore.getState().getActiveDiagram();
    expect(afterDelete.edges.length).toBe(countBefore - 1);
    expect(afterDelete.edges.find((e) => e.id === targetEdge.id)).toBeUndefined();
    expect(useBlueprintStore.getState().selectedEdgeId).toBeNull();

    // Undo restores deleted edge
    useBlueprintStore.getState().undo();
    const afterUndo = useBlueprintStore.getState().getActiveDiagram();
    expect(afterUndo.edges.length).toBe(countBefore);
    expect(afterUndo.edges.find((e) => e.id === targetEdge.id)).toBeDefined();

    // Redo removes it again
    useBlueprintStore.getState().redo();
    expect(useBlueprintStore.getState().getActiveDiagram().edges.length).toBe(
      countBefore - 1
    );

    // Restore clean state
    useBlueprintStore.getState().undo();
  });

  it('toggleNodeExpanded toggles expanded state cleanly', () => {
    const store = useBlueprintStore.getState();
    const node = store.getActiveDiagram().nodes.find((n) => !n.isContainer)!;
    const initial = node.visual.expanded;

    store.toggleNodeExpanded(node.id);
    expect(
      useBlueprintStore
        .getState()
        .getActiveDiagram()
        .nodes.find((n) => n.id === node.id)!.visual.expanded
    ).toBe(!initial);

    store.toggleNodeExpanded(node.id);
    expect(
      useBlueprintStore
        .getState()
        .getActiveDiagram()
        .nodes.find((n) => n.id === node.id)!.visual.expanded
    ).toBe(initial);
  });

  it('commits multiline description edits as a single undo/redo step', () => {
    const store = useBlueprintStore.getState();
    const node = store.getActiveDiagram().nodes.find((n) => !n.isContainer)!;
    const originalDesc = node.semantics.description;
    const updatedDesc = 'Line 1: Capture inbound lead\nLine 2: Route to SDR queue';

    store.updateNodeSemantics(node.id, { description: updatedDesc }, true);
    expect(
      useBlueprintStore
        .getState()
        .getActiveDiagram()
        .nodes.find((n) => n.id === node.id)!.semantics.description
    ).toBe(updatedDesc);

    useBlueprintStore.getState().undo();
    expect(
      useBlueprintStore
        .getState()
        .getActiveDiagram()
        .nodes.find((n) => n.id === node.id)!.semantics.description
    ).toBe(originalDesc);

    useBlueprintStore.getState().redo();
    expect(
      useBlueprintStore
        .getState()
        .getActiveDiagram()
        .nodes.find((n) => n.id === node.id)!.semantics.description
    ).toBe(updatedDesc);

    useBlueprintStore.getState().undo();
  });
});
