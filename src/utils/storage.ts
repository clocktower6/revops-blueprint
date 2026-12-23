import { Project } from '../types/schema';
import { validateProjectObject, validateImportedProjectJson, ProjectValidationResult } from './validation';

const PROJECTS_KEY = 'revops_blueprint_projects_v1';
const ACTIVE_PROJECT_KEY = 'revops_blueprint_active_project_v1';
const THEME_KEY = 'revops_blueprint_theme_v1';

export interface StorageSaveResult {
  ok: boolean;
  error?: string;
  quotaExceeded?: boolean;
}

export interface StorageLoadResult {
  projects: Record<string, Project>;
  warnings: string[];
  hadStoredData: boolean;
}

/**
 * Loads and validates all projects stored in localStorage.
 * Isolates corrupted project entries so valid projects still load safely.
 */
export function loadStoredProjectsValidated(): StorageLoadResult {
  try {
    const raw = localStorage.getItem(PROJECTS_KEY);
    if (!raw) {
      return { projects: {}, warnings: [], hadStoredData: false };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        projects: {},
        warnings: ['Stored project data was malformed and could not be loaded.'],
        hadStoredData: true,
      };
    }

    const validProjects: Record<string, Project> = {};
    const warnings: string[] = [];

    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      const check = validateProjectObject(value);
      if (check.valid && check.project) {
        validProjects[check.project.id] = check.project;
      } else {
        warnings.push(
          `Skipped invalid stored project "${key}": ${check.errors[0] || 'validation failed'}`
        );
      }
    }

    return { projects: validProjects, warnings, hadStoredData: true };
  } catch (err) {
    return {
      projects: {},
      warnings: [
        `Failed to read local storage: ${err instanceof Error ? err.message : 'unknown error'}`,
      ],
      hadStoredData: true,
    };
  }
}

/**
 * Persists projects to localStorage with explicit failure/quota detection and read-back check.
 */
export function saveStoredProjects(projects: Record<string, Project>): StorageSaveResult {
  try {
    const serialized = JSON.stringify(projects);
    localStorage.setItem(PROJECTS_KEY, serialized);
    // Read-back verification ensures storage actually committed the payload
    const verified = localStorage.getItem(PROJECTS_KEY);
    if (verified === null || verified.length !== serialized.length) {
      return {
        ok: false,
        error: 'Browser storage did not retain the saved project data.',
      };
    }
    return { ok: true };
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' ||
        err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        err.code === 22 ||
        err.code === 1014);

    return {
      ok: false,
      quotaExceeded: isQuota,
      error: isQuota
        ? 'Browser localStorage quota exceeded. Export your project as JSON to prevent data loss.'
        : `Failed to save to local browser storage: ${
            err instanceof Error ? err.message : 'storage unavailable'
          }`,
    };
  }
}

export function loadActiveProjectId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_PROJECT_KEY);
  } catch {
    return null;
  }
}

export function saveActiveProjectId(id: string): boolean {
  try {
    localStorage.setItem(ACTIVE_PROJECT_KEY, id);
    return true;
  } catch {
    return false;
  }
}

export function loadThemePreference(): 'dark' | 'light' {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  return 'dark';
}

export function saveThemePreference(theme: 'dark' | 'light'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export function validateImportedProject(rawJson: string): ProjectValidationResult {
  return validateImportedProjectJson(rawJson);
}
