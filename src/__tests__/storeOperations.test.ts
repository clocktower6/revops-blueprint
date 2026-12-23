import { beforeEach, describe, expect, it } from 'vitest';
import { useBlueprintStore } from '../store/useBlueprintStore';
import { CORE_ELEMENTS } from '../catalog/elements';
import { validateProjectObject } from '../utils/validation';

function resetStoreToTemplate() {
  localStorage.clear();
  useBlueprintStore.getState().createProjectFromTemplate('tpl_hubspot_inbound');
}

describe('store graph operations, undo/redo, containers, and subprocess clipboard', () => {
  beforeEach(() => {
    resetStoreToTemplate();
  });

  it('undoes and redoes subprocess creation in a single logical undo step', () => {
    const store = useBlueprintStore.getState();
    const rootDiagId = store.getActiveDiagram().id;
    const initialDiagramCount = Object.keys(store.getActiveProject().diagrams).length;

    const newNodeId = store.addNodeFromCatalog(CORE_ELEMENTS[0], { x: 80, y: 80 });
    const subId = useBlueprintStore.getState().createOrOpenSubprocess(newNodeId);
    expect(subId).toBeTruthy();
    expect(useBlueprintStore.getState().getActiveDiagram().id).toBe(subId);
    expect(Object.keys(useBlueprintStore.getState().getActiveProject().diagrams).length).toBe(
      initialDiagramCount + 1
    );

    // 1 Undo removes the subprocess, unlinks parent node, and returns to parent diagram
    useBlueprintStore.getState().undo();
    const afterUndoProj = useBlueprintStore.getState().getActiveProject();
    expect(afterUndoProj.activeDiagramId).toBe(rootDiagId);
    expect(Object.keys(afterUndoProj.diagrams).length).toBe(initialDiagramCount);
    const parentNode = afterUndoProj.diagrams[rootDiagId].nodes.find((n) => n.id === newNodeId);
    expect(parentNode?.childDiagramId).toBeUndefined();

    // 1 Redo restores the subprocess cleanly
    useBlueprintStore.getState().redo();
    expect(useBlueprintStore.getState().getActiveDiagram().id).toBe(subId);
  });

  it('duplicates and pastes nodes with subprocesses without sharing mutable childDiagramIds', () => {
    const diag = useBlueprintStore.getState().getActiveDiagram();
    const qualNode = diag.nodes.find((n) => n.childDiagramId)!;
    const origChildId = qualNode.childDiagramId!;

    // Duplicate node containing subprocess
    const dupIds = useBlueprintStore.getState().duplicateNodes([qualNode.id]);
    expect(dupIds).toHaveLength(1);
    const dupNode = useBlueprintStore
      .getState()
      .getActiveDiagram()
      .nodes.find((n) => n.id === dupIds[0])!;
    expect(dupNode.childDiagramId).toBeDefined();
    expect(dupNode.childDiagramId).not.toBe(origChildId);

    // Copy original and paste TWICE — each paste must get a brand-new subprocess ID
    useBlueprintStore.getState().setSelection([qualNode.id], null);
    useBlueprintStore.getState().copySelected();
    const paste1Ids = useBlueprintStore.getState().pasteClipboard();
    const paste2Ids = useBlueprintStore.getState().pasteClipboard();

    const updatedDiag = useBlueprintStore.getState().getActiveDiagram();
    const p1Child = updatedDiag.nodes.find((n) => n.id === paste1Ids[0])?.childDiagramId;
    const p2Child = updatedDiag.nodes.find((n) => n.id === paste2Ids[0])?.childDiagramId;

    const allChildIds = [origChildId, dupNode.childDiagramId, p1Child, p2Child];
    expect(new Set(allChildIds).size).toBe(4);

    // Full project remains strictly schema-valid (no shared childDiagramId errors)
    const validation = validateProjectObject(useBlueprintStore.getState().getActiveProject());
    expect(validation.valid, validation.errors.join('; ')).toBe(true);
  });

  it('preserves container child positions on drag-out, collapse/expand, delete, and undo', () => {
    const diag = useBlueprintStore.getState().getActiveDiagram();
    const container = diag.nodes.find((n) => n.isContainer)!;
    const origHeight = container.visual.height;
    const child = diag.nodes.find((n) => n.containerId === container.id)!;

    // Collapse & expand must preserve stored visual height
    useBlueprintStore.getState().toggleContainerCollapsed(container.id);
    let currentContainer = useBlueprintStore
      .getState()
      .getActiveDiagram()
      .nodes.find((n) => n.id === container.id)!;
    expect(currentContainer.visual.collapsed).toBe(true);
    expect(currentContainer.visual.height).toBe(origHeight);

    useBlueprintStore.getState().toggleContainerCollapsed(container.id);
    currentContainer = useBlueprintStore
      .getState()
      .getActiveDiagram()
      .nodes.find((n) => n.id === container.id)!;
    expect(currentContainer.visual.collapsed).toBe(false);
    expect(currentContainer.visual.height).toBe(origHeight);

    // Deleting a container converts children to exact absolute coordinates and preserves them
    const expectedAbsX = container.visual.position.x + child.visual.position.x;
    const expectedAbsY = container.visual.position.y + child.visual.position.y;
    useBlueprintStore.getState().deleteNodeById(container.id);

    const freedChild = useBlueprintStore
      .getState()
      .getActiveDiagram()
      .nodes.find((n) => n.id === child.id)!;
    expect(freedChild).toBeDefined();
    expect(freedChild.containerId).toBeUndefined();
    expect(freedChild.visual.position).toEqual({ x: expectedAbsX, y: expectedAbsY });

    // 1 Undo restores container AND re-establishes child membership & relative position
    useBlueprintStore.getState().undo();
    const restoredChild = useBlueprintStore
      .getState()
      .getActiveDiagram()
      .nodes.find((n) => n.id === child.id)!;
    expect(restoredChild.containerId).toBe(container.id);
    expect(restoredChild.visual.position).toEqual(child.visual.position);
  });

  it('clears orphaned notebook linkedNodeId on node deletion and restores it on undo', () => {
    const proj = useBlueprintStore.getState().getActiveProject();
    const linkedEntry = proj.discoveryNotebook.find((e) => e.linkedNodeId);
    expect(linkedEntry).toBeDefined();
    const targetNodeId = linkedEntry!.linkedNodeId!;

    useBlueprintStore.getState().deleteNodeById(targetNodeId);
    const afterDelEntry = useBlueprintStore
      .getState()
      .getActiveProject()
      .discoveryNotebook.find((e) => e.id === linkedEntry!.id);
    expect(afterDelEntry?.linkedNodeId).toBeUndefined();

    useBlueprintStore.getState().undo();
    const restoredEntry = useBlueprintStore
      .getState()
      .getActiveProject()
      .discoveryNotebook.find((e) => e.id === linkedEntry!.id);
    expect(restoredEntry?.linkedNodeId).toBe(targetNodeId);
  });

  it('applies Dagre horizontal and vertical auto-layout while preserving container membership', () => {
    const beforeNodes = useBlueprintStore.getState().getActiveDiagram().nodes;
    const origChildCount = beforeNodes.filter((n) => Boolean(n.containerId)).length;

    useBlueprintStore.getState().autoLayout('LR');
    const afterLR = useBlueprintStore.getState().getActiveDiagram().nodes;
    expect(afterLR.filter((n) => Boolean(n.containerId)).length).toBe(origChildCount);
    for (const n of afterLR) {
      expect(Number.isFinite(n.visual.position.x)).toBe(true);
      expect(Number.isFinite(n.visual.position.y)).toBe(true);
    }

    useBlueprintStore.getState().autoLayout('TB');
    const afterTB = useBlueprintStore.getState().getActiveDiagram().nodes;
    expect(afterTB.filter((n) => Boolean(n.containerId)).length).toBe(origChildCount);
  });
});
