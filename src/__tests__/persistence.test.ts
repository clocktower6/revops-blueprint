import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STARTER_TEMPLATES } from '../templates/starterTemplates';
import {
  loadStoredProjectsValidated,
  saveStoredProjects,
} from '../utils/storage';
import { useBlueprintStore } from '../store/useBlueprintStore';
import { CORE_ELEMENTS } from '../catalog/elements';

describe('localStorage persistence reliability', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('saves and loads validated projects cleanly', () => {
    const proj = STARTER_TEMPLATES[0].createProject();
    const saveRes = saveStoredProjects({ [proj.id]: proj });
    expect(saveRes.ok).toBe(true);

    const loaded = loadStoredProjectsValidated();
    expect(loaded.warnings).toEqual([]);
    expect(loaded.projects[proj.id]).toBeDefined();
    expect(loaded.projects[proj.id].name).toBe(proj.name);
  });

  it('detects QuotaExceededError and surfaces persistence error state without faking success', () => {
    const setItemSpy = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      });

    const proj = STARTER_TEMPLATES[0].createProject();
    const res = saveStoredProjects({ [proj.id]: proj });
    expect(res.ok).toBe(false);
    expect(res.quotaExceeded).toBe(true);
    expect(res.error).toContain('quota exceeded');

    // Triggering a store mutation while storage fails must mark persistenceStatus = 'error'
    useBlueprintStore.getState().addNodeFromCatalog(CORE_ELEMENTS[0], { x: 100, y: 100 });
    const state = useBlueprintStore.getState();
    expect(state.persistenceStatus).toBe('error');
    expect(state.persistenceError).toBeTruthy();

    setItemSpy.mockRestore();

    // Retry persistence recovers cleanly once storage is writable again
    const recovered = useBlueprintStore.getState().retryPersistence();
    expect(recovered).toBe(true);
    expect(useBlueprintStore.getState().persistenceStatus).toBe('saved');
    expect(useBlueprintStore.getState().persistenceError).toBeNull();
  });

  it('isolates corrupted projects in localStorage while still loading valid ones', () => {
    const goodProj = STARTER_TEMPLATES[1].createProject();
    localStorage.setItem(
      'revops_blueprint_projects_v1',
      JSON.stringify({
        [goodProj.id]: goodProj,
        corrupt_proj: { id: 'corrupt_proj', name: 'Broken', diagrams: {} },
      })
    );

    const loaded = loadStoredProjectsValidated();
    expect(Object.keys(loaded.projects)).toEqual([goodProj.id]);
    expect(loaded.warnings.length).toBe(1);
    expect(loaded.warnings[0]).toContain('corrupt_proj');
  });
});
