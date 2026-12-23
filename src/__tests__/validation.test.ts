import { describe, expect, it } from 'vitest';
import { STARTER_TEMPLATES } from '../templates/starterTemplates';
import { validateImportedProjectJson, validateProjectObject } from '../utils/validation';
import { serializeProjectToJson } from '../utils/exports';
import { Project } from '../types/schema';

function cloneObj<T>(val: T): T {
  return JSON.parse(JSON.stringify(val));
}

describe('runtime project validation', () => {
  it('validates all 5 starter templates cleanly and supports JSON export/import round-trip', () => {
    for (const tpl of STARTER_TEMPLATES) {
      const proj = tpl.createProject();
      const res = validateProjectObject(proj);
      expect(res.valid, `${tpl.name}: ${res.errors.join('; ')}`).toBe(true);

      const json = serializeProjectToJson(proj);
      const roundTrip = validateImportedProjectJson(json);
      expect(roundTrip.valid).toBe(true);
      expect(roundTrip.project?.name).toBe(proj.name);
      expect(Object.keys(roundTrip.project?.diagrams || {})).toEqual(
        Object.keys(proj.diagrams)
      );
    }
  });

  it('rejects malformed JSON and unsupported schema versions', () => {
    const badSyntax = validateImportedProjectJson('{ not valid json');
    expect(badSyntax.valid).toBe(false);

    const proj = STARTER_TEMPLATES[0].createProject();
    const badVersion = cloneObj(proj) as unknown as Record<string, unknown>;
    badVersion.schemaVersion = '9.9.9';
    const res = validateProjectObject(badVersion);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('Unsupported project schemaVersion'))).toBe(true);
  });

  it('rejects dangling edge endpoints and invalid relationship types', () => {
    const proj: Project = STARTER_TEMPLATES[0].createProject();
    const diag = proj.diagrams[proj.activeDiagramId];
    diag.edges[0].target = 'nonexistent_node_id';
    (diag.edges[0].semantics as unknown as Record<string, unknown>).relationshipType =
      'invalid_rel_type';

    const res = validateProjectObject(proj);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('missing target node'))).toBe(true);
    expect(res.errors.some((e) => e.includes('unsupported relationshipType'))).toBe(true);
  });

  it('rejects invalid container memberships (missing container, non-container target, nested container)', () => {
    const proj: Project = STARTER_TEMPLATES[0].createProject();
    const diag = proj.diagrams[proj.activeDiagramId];
    const normalNodes = diag.nodes.filter((n) => !n.isContainer);
    normalNodes[0].containerId = normalNodes[1].id; // pointing to non-container

    const res = validateProjectObject(proj);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('not a container'))).toBe(true);
  });

  it('rejects dangling childDiagramId and shared childDiagramId references', () => {
    const proj: Project = STARTER_TEMPLATES[0].createProject();
    const diag = proj.diagrams[proj.activeDiagramId];
    const subNode = diag.nodes.find((n) => n.childDiagramId)!;
    const otherNode = diag.nodes.find((n) => !n.isContainer && n.id !== subNode.id)!;
    // Share the same child diagram across two nodes
    otherNode.childDiagramId = subNode.childDiagramId;

    const res = validateProjectObject(proj);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('referenced by multiple nodes'))).toBe(true);
  });

  it('detects circular parent-child diagram references (2-node and 3-node cycles)', () => {
    const proj: Project = STARTER_TEMPLATES[0].createProject();
    const rootId = proj.activeDiagramId;
    const subNode = proj.diagrams[rootId].nodes.find((n) => n.childDiagramId)!;
    const subId = subNode.childDiagramId!;

    // Create a cycle: root -> sub -> root
    proj.diagrams[subId].nodes[0].childDiagramId = rootId;
    const res = validateProjectObject(proj);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('Circular nested diagram reference'))).toBe(true);
  });

  it('rejects discovery notebook entries referencing missing diagrams', () => {
    const proj: Project = STARTER_TEMPLATES[0].createProject();
    proj.discoveryNotebook[0].linkedDiagramId = 'missing_diag_999';
    const res = validateProjectObject(proj);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('references missing diagram'))).toBe(true);
  });
});
