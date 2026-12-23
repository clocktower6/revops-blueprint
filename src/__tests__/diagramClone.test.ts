import { describe, expect, it } from 'vitest';
import { STARTER_TEMPLATES } from '../templates/starterTemplates';
import { cloneDiagramTree } from '../utils/diagramClone';
import { validateProjectObject } from '../utils/validation';
import { Diagram, Project } from '../types/schema';

describe('cloneDiagramTree (nested diagram duplication & isolation)', () => {
  it('recursively clones multi-level subprocess trees with fresh IDs and remapped references', () => {
    const project: Project = STARTER_TEMPLATES[0].createProject();
    const rootId = project.activeDiagramId;
    const origRoot = project.diagrams[rootId];
    const origQualNode = origRoot.nodes.find((n) => n.childDiagramId);
    expect(origQualNode).toBeDefined();
    const origSubId = origQualNode!.childDiagramId!;
    const origSub = project.diagrams[origSubId];

    // Add a 3rd nesting level (grandchild subprocess) to verify deep recursion
    const grandChildId = 'sub_grandchild_test';
    const subFirstNode = origSub.nodes[0];
    subFirstNode.childDiagramId = grandChildId;
    const grandChildDiagram: Diagram = {
      id: grandChildId,
      name: 'Domain Verification Sub-Flow',
      description: 'Level-3 nested diagram',
      stateTag: 'future_state',
      parentDiagramId: origSubId,
      parentNodeId: subFirstNode.id,
      nodes: [
        {
          id: 'gc_n1',
          isContainer: false,
          semantics: {
            name: 'DNS MX Check',
            elementType: 'automated_action',
            category: 'automation',
            iconKey: 'cog',
            description: '',
            associatedSystem: 'Middleware',
            businessObjective: '',
            owner: 'RevOps',
            businessRequirements: '',
            notes: '',
            openQuestions: [
              {
                id: 'gc_q1',
                question: 'Block freemail domains?',
                resolved: false,
                createdAt: new Date().toISOString(),
              },
            ],
            priority: 'medium',
            status: 'proposed',
            typeConfig: {},
          },
          visual: { position: { x: 100, y: 100 }, expanded: false },
        },
      ],
      edges: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    project.diagrams[grandChildId] = grandChildDiagram;
    project.diagramOrder.push(grandChildId);

    const cloned = cloneDiagramTree(project, rootId, {
      newRootName: 'Inbound Lead Management (Future State Copy)',
      newStateTag: 'future_state',
      includeNotebookEntries: true,
    });

    expect(cloned).not.toBeNull();
    expect(cloned!.clonedDiagramOrder).toHaveLength(3);

    const origDiagIds = new Set([rootId, origSubId, grandChildId]);
    for (const newDiagId of cloned!.clonedDiagramOrder) {
      expect(origDiagIds.has(newDiagId)).toBe(false);
    }

    const clonedRoot = cloned!.clonedDiagrams[cloned!.rootCloneId];
    expect(clonedRoot.name).toBe('Inbound Lead Management (Future State Copy)');
    expect(clonedRoot.parentDiagramId).toBeUndefined();
    expect(clonedRoot.parentNodeId).toBeUndefined();

    // Verify container membership and edges in cloned root reference ONLY cloned node IDs
    const origNodeIds = new Set(origRoot.nodes.map((n) => n.id));
    const clonedRootNodeIds = new Set(clonedRoot.nodes.map((n) => n.id));
    for (const cn of clonedRoot.nodes) {
      expect(origNodeIds.has(cn.id)).toBe(false);
      if (cn.containerId) {
        expect(clonedRootNodeIds.has(cn.containerId)).toBe(true);
        expect(origNodeIds.has(cn.containerId)).toBe(false);
      }
    }
    for (const ce of clonedRoot.edges) {
      expect(clonedRootNodeIds.has(ce.source)).toBe(true);
      expect(clonedRootNodeIds.has(ce.target)).toBe(true);
    }

    // Verify Level-2 subprocess parent-child remapping
    const clonedQualNode = clonedRoot.nodes.find((n) => n.childDiagramId);
    expect(clonedQualNode).toBeDefined();
    const clonedSubId = clonedQualNode!.childDiagramId!;
    expect(clonedSubId).not.toBe(origSubId);
    const clonedSub = cloned!.clonedDiagrams[clonedSubId];
    expect(clonedSub.parentDiagramId).toBe(clonedRoot.id);
    expect(clonedSub.parentNodeId).toBe(clonedQualNode!.id);

    // Verify Level-3 grandchild subprocess parent-child remapping and fresh question IDs
    const clonedSubFirstNode = clonedSub.nodes.find((n) => n.childDiagramId);
    expect(clonedSubFirstNode).toBeDefined();
    const clonedGrandId = clonedSubFirstNode!.childDiagramId!;
    expect(clonedGrandId).not.toBe(grandChildId);
    const clonedGrand = cloned!.clonedDiagrams[clonedGrandId];
    expect(clonedGrand.parentDiagramId).toBe(clonedSubId);
    expect(clonedGrand.parentNodeId).toBe(clonedSubFirstNode!.id);
    expect(clonedGrand.nodes[0].semantics.openQuestions[0].id).not.toBe('gc_q1');

    // Verify discovery notebook entries were cloned and remapped
    expect(cloned!.clonedNotebookEntries.length).toBeGreaterThan(0);
    for (const entry of cloned!.clonedNotebookEntries) {
      expect(entry.linkedDiagramId).toBe(clonedRoot.id);
      if (entry.linkedNodeId) {
        expect(clonedRootNodeIds.has(entry.linkedNodeId)).toBe(true);
        expect(origNodeIds.has(entry.linkedNodeId)).toBe(false);
      }
    }

    // Mutating the future-state copy must NEVER modify the original architecture
    clonedRoot.nodes[0].semantics.name = 'MUTATED FUTURE NODE';
    clonedSub.nodes[0].semantics.name = 'MUTATED FUTURE SUB NODE';
    clonedGrand.nodes[0].semantics.openQuestions[0].resolved = true;
    expect(origRoot.nodes[0].semantics.name).not.toBe('MUTATED FUTURE NODE');
    expect(origSub.nodes[0].semantics.name).not.toBe('MUTATED FUTURE SUB NODE');
    expect(grandChildDiagram.nodes[0].semantics.openQuestions[0].resolved).toBe(false);

    // Combined project must pass strict runtime schema validation
    const combinedProject: Project = {
      ...project,
      diagrams: { ...project.diagrams, ...cloned!.clonedDiagrams },
      diagramOrder: [...project.diagramOrder, ...cloned!.clonedDiagramOrder],
      discoveryNotebook: [...cloned!.clonedNotebookEntries, ...project.discoveryNotebook],
    };
    const validation = validateProjectObject(combinedProject);
    expect(validation.valid).toBe(true);
    expect(validation.errors).toEqual([]);
  });
});
