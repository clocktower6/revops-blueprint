import { describe, expect, it } from 'vitest';
import { STARTER_TEMPLATES } from '../templates/starterTemplates';
import { cloneDiagramTree } from '../utils/diagramClone';
import { buildInventoryCsv, buildInventoryMarkdown, serializeProjectToJson } from '../utils/exports';
import { computeSkipEdgeDetours } from '../utils/layout';
import { validateImportedProject } from '../utils/storage';
import { useBlueprintStore } from '../store/useBlueprintStore';
import { BlueprintEdge, BlueprintNode, Project } from '../types/schema';

describe('V1 data integrity, exports, and skip-edge routing', () => {
  it('prevents repeated (Future State) suffixes and filters duplicated notebook entries', () => {
    const project: Project = STARTER_TEMPLATES[0].createProject();
    const rootId = project.activeDiagramId;
    const targetNodeId = project.diagrams[rootId].nodes.find((n) => !n.isContainer)!.id;

    // Add an unlinked project-level note, a diagram-linked note, a diagram-linked requirement,
    // and a node-linked question
    const now = new Date().toISOString();
    project.discoveryNotebook.push(
      {
        id: 'unlinked_proj_note',
        type: 'note',
        title: 'Executive Sponsor Mandate',
        content: 'Applies to entire project, not one diagram.',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'linked_diag_decision',
        type: 'decision',
        title: 'Current-State Historical Decision',
        content: 'Decision made during discovery call 1.',
        linkedDiagramId: rootId,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'linked_node_question',
        type: 'question',
        title: 'Verify SLA Timer',
        content: 'Does SLA pause on weekends?',
        resolved: false,
        linkedDiagramId: rootId,
        linkedNodeId: targetNodeId,
        createdAt: now,
        updatedAt: now,
      }
    );

    const firstClone = cloneDiagramTree(project, rootId, {
      includeNotebookEntries: true,
    });
    expect(firstClone).not.toBeNull();
    const firstRoot = firstClone!.clonedDiagrams[firstClone!.rootCloneId];
    expect(firstRoot.name).not.toContain('(Future State) (Future State)');
    expect(firstRoot.name).toMatch(/\(Future State\s*2?\)$/);

    // Unlinked project notes and session decisions/notes/pain_points must NOT be cloned
    const clonedTitles = firstClone!.clonedNotebookEntries.map((e) => e.title);
    expect(clonedTitles).not.toContain('Executive Sponsor Mandate');
    expect(clonedTitles).not.toContain('Current-State Historical Decision');
    expect(clonedTitles).not.toContain('Slow Speed-to-Lead on Demo Requests');

    // Diagram/node-linked requirements and questions MUST be cloned with remapped IDs
    expect(clonedTitles).toContain('Strict Separation of Lifecycle Stage vs Lead Status');
    expect(clonedTitles).toContain('Verify SLA Timer');

    const clonedQuestion = firstClone!.clonedNotebookEntries.find(
      (e) => e.title === 'Verify SLA Timer'
    )!;
    expect(clonedQuestion.linkedDiagramId).toBe(firstRoot.id);
    expect(clonedQuestion.linkedNodeId).toBe(firstClone!.nodeIdMap.get(targetNodeId));
    expect(clonedQuestion.linkedNodeId).not.toBe(targetNodeId);

    // Duplicating the already Future-State diagram must NOT double-append (Future State)
    const projectWithFirstClone: Project = {
      ...project,
      diagrams: { ...project.diagrams, ...firstClone!.clonedDiagrams },
      diagramOrder: [...project.diagramOrder, ...firstClone!.clonedDiagramOrder],
    };
    const secondClone = cloneDiagramTree(projectWithFirstClone, firstRoot.id, {
      includeNotebookEntries: true,
    });
    expect(secondClone).not.toBeNull();
    const secondRoot = secondClone!.clonedDiagrams[secondClone!.rootCloneId];
    expect(secondRoot.name).not.toContain('(Future State) (Future State)');
    expect(secondRoot.name).not.toBe(firstRoot.name);
  });

  it('imports valid JSON without overwriting existing projects and rejects malformed/unsupported payloads', () => {
    const store = useBlueprintStore.getState();
    const original = store.getActiveProject();
    const initialCount = Object.keys(store.projects).length;

    // 1. Malformed JSON rejected
    const badJson = validateImportedProject('{invalid json');
    expect(badJson.valid).toBe(false);

    // 2. Unsupported schema rejected
    const unsupported = validateImportedProject(JSON.stringify({ hello: 'world' }));
    expect(unsupported.valid).toBe(false);

    // Existing store untouched
    expect(Object.keys(useBlueprintStore.getState().projects).length).toBe(initialCount);

    // 3. Valid exported JSON imports as a distinct project without overwriting original
    const serialized = serializeProjectToJson(original);
    const parsed = validateImportedProject(serialized);
    expect(parsed.valid).toBe(true);
    expect(parsed.project).toBeDefined();

    useBlueprintStore.getState().importProjectAction(parsed.project!);
    const afterImport = useBlueprintStore.getState();
    expect(Object.keys(afterImport.projects).length).toBe(initialCount + 1);
    expect(afterImport.projects[original.id]).toBeDefined();
    expect(afterImport.activeProjectId).not.toBe(original.id);
    expect(afterImport.getActiveProject().name).toContain('(Imported)');

    // Re-importing the already-imported project must not produce (Imported) (Imported)
    const reSerialized = serializeProjectToJson(afterImport.getActiveProject());
    const reParsed = validateImportedProject(reSerialized);
    useBlueprintStore.getState().importProjectAction(reParsed.project!);
    expect(useBlueprintStore.getState().getActiveProject().name).not.toContain(
      '(Imported) (Imported)'
    );
  });

  it('Markdown and CSV exports scope discovery notes to the active diagram plus project-level notes', () => {
    const project: Project = STARTER_TEMPLATES[0].createProject();
    const rootId = project.activeDiagramId;
    const now = new Date().toISOString();

    project.discoveryNotebook.push(
      {
        id: 'proj_level_1',
        type: 'note',
        title: 'Project-Wide Governance Policy',
        content: 'All CRM changes require RevOps sign-off.',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'other_diag_note',
        type: 'requirement',
        title: 'Other Diagram Only Requirement',
        content: 'Should not appear when exporting the original diagram.',
        linkedDiagramId: 'some_other_diagram_id',
        createdAt: now,
        updatedAt: now,
      }
    );

    const md = buildInventoryMarkdown(project, project.diagrams[rootId]);
    expect(md).toContain('Project-Wide Governance Policy');
    expect(md).toContain('Strict Separation of Lifecycle Stage vs Lead Status');
    expect(md).not.toContain('Other Diagram Only Requirement');

    const csv = buildInventoryCsv(project, project.diagrams[rootId]);
    expect(csv).toContain('Project-Wide Governance Policy');
    expect(csv).toContain('DiscoveryNote');
    expect(csv).toContain('OpenQuestion');
    expect(csv).not.toContain('Other Diagram Only Requirement');
  });

  it('computeSkipEdgeDetours detours horizontal skip-edges crossing intermediate cards without affecting adjacent edges', () => {
    const makeNode = (id: string, x: number, y: number): BlueprintNode => ({
      id,
      isContainer: false,
      semantics: {
        name: id,
        elementType: 'process_step',
        category: 'business_process',
        iconKey: 'workflow',
        description: '',
        associatedSystem: '',
        businessObjective: '',
        owner: '',
        businessRequirements: '',
        notes: '',
        openQuestions: [],
        priority: 'medium',
        status: 'existing',
        typeConfig: {},
      },
      visual: { position: { x, y }, expanded: false },
    });

    const nodes = [
      makeNode('n1', 0, 100),
      makeNode('n2', 320, 100),
      makeNode('n3', 640, 100),
    ];
    const edges: BlueprintEdge[] = [
      {
        id: 'e_adj',
        source: 'n1',
        target: 'n2',
        semantics: {
          label: 'Next',
          relationshipType: 'process_transition',
          direction: 'unidirectional',
          cardinality: '',
          condition: '',
          businessRule: '',
          dataTransferred: '',
          integrationMethod: '',
          frequency: '',
          notes: '',
        },
      },
      {
        id: 'e_skip',
        source: 'n1',
        target: 'n3',
        semantics: {
          label: 'Skip to End',
          relationshipType: 'notification',
          direction: 'unidirectional',
          cardinality: '',
          condition: '',
          businessRule: '',
          dataTransferred: '',
          integrationMethod: '',
          frequency: '',
          notes: '',
        },
      },
    ];

    const detours = computeSkipEdgeDetours(nodes, edges);
    expect(detours['e_adj']).toBeUndefined();
    expect(detours['e_skip']).toBeGreaterThanOrEqual(56);
  });
});
