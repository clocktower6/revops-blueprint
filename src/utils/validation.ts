import {
  CRMProfile,
  Diagram,
  DiscoveryEntry,
  ElementCategory,
  ImplementationStatus,
  PriorityLevel,
  Project,
  RelationshipType,
  SCHEMA_VERSION,
  WorkspaceExportBundle,
} from '../types/schema';
import { CATEGORY_META, RELATIONSHIP_META, STATUS_META } from '../catalog/elements';

export const SUPPORTED_SCHEMA_VERSIONS: readonly string[] = [SCHEMA_VERSION];

const VALID_PROFILES: readonly CRMProfile[] = [
  'hubspot',
  'salesforce',
  'crm_agnostic',
  'custom',
];

const VALID_PRIORITIES: readonly PriorityLevel[] = ['low', 'medium', 'high', 'critical'];

const VALID_STATE_TAGS: readonly Diagram['stateTag'][] = [
  'current_state',
  'future_state',
  'working',
  'reference',
];

const VALID_DIRECTIONS = ['unidirectional', 'bidirectional'] as const;

const VALID_ENTRY_TYPES: readonly DiscoveryEntry['type'][] = [
  'note',
  'requirement',
  'question',
  'decision',
  'pain_point',
];

export interface ProjectValidationResult {
  valid: boolean;
  project?: Project;
  errors: string[];
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

/**
 * Validates a parsed project object (from JSON import or localStorage hydration).
 * Verifies schema version, identifiers, node/edge structures, relationship types,
 * connection endpoints, container memberships, nested diagram references, and cycles.
 */
export function validateProjectObject(input: unknown): ProjectValidationResult {
  const errors: string[] = [];

  if (!isRecord(input)) {
    return { valid: false, errors: ['Input does not contain a valid JSON object.'] };
  }

  // Unwrap WorkspaceExportBundle if present
  let candidate: Record<string, unknown> = input;
  if ('project' in input && isRecord(input.project)) {
    const bundle = input as unknown as Partial<WorkspaceExportBundle>;
    if (
      bundle.schemaVersion &&
      !SUPPORTED_SCHEMA_VERSIONS.includes(String(bundle.schemaVersion))
    ) {
      errors.push(
        `Unsupported export schema version "${bundle.schemaVersion}". Supported: ${SUPPORTED_SCHEMA_VERSIONS.join(', ')}.`
      );
    }
    candidate = input.project;
  }

  // Schema version check on project
  if (candidate.schemaVersion !== undefined) {
    if (
      typeof candidate.schemaVersion !== 'string' ||
      !SUPPORTED_SCHEMA_VERSIONS.includes(candidate.schemaVersion)
    ) {
      errors.push(
        `Unsupported project schemaVersion "${String(candidate.schemaVersion)}". Supported: ${SUPPORTED_SCHEMA_VERSIONS.join(', ')}.`
      );
    }
  }

  if (!isNonEmptyString(candidate.id)) {
    errors.push('Project is missing a valid non-empty string "id".');
  }
  if (!isNonEmptyString(candidate.name)) {
    errors.push('Project is missing a valid non-empty string "name".');
  }

  const profile = candidate.profile as CRMProfile;
  if (!VALID_PROFILES.includes(profile)) {
    errors.push(`Invalid CRM profile "${String(candidate.profile)}".`);
  }

  if (!isRecord(candidate.diagrams)) {
    errors.push('Project is missing a valid "diagrams" map.');
    return { valid: false, errors };
  }

  const diagramEntries = Object.entries(candidate.diagrams);
  if (diagramEntries.length === 0) {
    errors.push('Project must contain at least one diagram.');
    return { valid: false, errors };
  }

  const diagramIds = new Set(diagramEntries.map(([k]) => k));

  // Track which parent node claims each childDiagramId to catch shared mutable references
  const childDiagramOwners = new Map<string, { diagramId: string; nodeId: string }>();

  // Validate each diagram, its nodes, containers, and edges
  for (const [diagKey, rawDiag] of diagramEntries) {
    if (!isRecord(rawDiag)) {
      errors.push(`Diagram "${diagKey}" is not an object.`);
      continue;
    }
    if (!isNonEmptyString(rawDiag.id) || rawDiag.id !== diagKey) {
      errors.push(`Diagram key "${diagKey}" does not match diagram.id "${String(rawDiag.id)}".`);
    }
    if (!isNonEmptyString(rawDiag.name)) {
      errors.push(`Diagram "${diagKey}" is missing a valid name.`);
    }
    if (
      rawDiag.stateTag !== undefined &&
      !VALID_STATE_TAGS.includes(rawDiag.stateTag as Diagram['stateTag'])
    ) {
      errors.push(`Diagram "${diagKey}" has invalid stateTag "${String(rawDiag.stateTag)}".`);
    }
    if (!Array.isArray(rawDiag.nodes)) {
      errors.push(`Diagram "${diagKey}" is missing a "nodes" array.`);
      continue;
    }
    if (!Array.isArray(rawDiag.edges)) {
      errors.push(`Diagram "${diagKey}" is missing an "edges" array.`);
      continue;
    }

    // Validate nodes
    const nodeMap = new Map<string, Record<string, unknown>>();
    for (let i = 0; i < rawDiag.nodes.length; i++) {
      const node = rawDiag.nodes[i];
      if (!isRecord(node)) {
        errors.push(`Diagram "${diagKey}" node[${i}] is not an object.`);
        continue;
      }
      if (!isNonEmptyString(node.id)) {
        errors.push(`Diagram "${diagKey}" node[${i}] is missing a valid id.`);
        continue;
      }
      if (nodeMap.has(node.id)) {
        errors.push(`Diagram "${diagKey}" contains duplicate node id "${node.id}".`);
        continue;
      }
      nodeMap.set(node.id, node);

      if (typeof node.isContainer !== 'boolean') {
        errors.push(`Node "${node.id}" in diagram "${diagKey}" must have boolean isContainer.`);
      }

      // Semantics checks
      if (!isRecord(node.semantics)) {
        errors.push(`Node "${node.id}" is missing semantics.`);
      } else {
        const sem = node.semantics;
        if (typeof sem.name !== 'string') {
          errors.push(`Node "${node.id}" is missing string semantics.name.`);
        }
        if (!isNonEmptyString(sem.elementType)) {
          errors.push(`Node "${node.id}" is missing semantics.elementType.`);
        }
        if (!(String(sem.category) in CATEGORY_META)) {
          errors.push(`Node "${node.id}" has invalid category "${String(sem.category)}".`);
        }
        if (!(String(sem.status) in STATUS_META)) {
          errors.push(`Node "${node.id}" has invalid implementation status "${String(sem.status)}".`);
        }
        if (!VALID_PRIORITIES.includes(sem.priority as PriorityLevel)) {
          errors.push(`Node "${node.id}" has invalid priority "${String(sem.priority)}".`);
        }
        if (sem.openQuestions !== undefined && !Array.isArray(sem.openQuestions)) {
          errors.push(`Node "${node.id}" openQuestions must be an array.`);
        }
      }

      // Visual checks
      if (!isRecord(node.visual) || !isRecord(node.visual.position)) {
        errors.push(`Node "${node.id}" is missing visual.position.`);
      } else {
        const pos = node.visual.position;
        if (
          typeof pos.x !== 'number' ||
          typeof pos.y !== 'number' ||
          !Number.isFinite(pos.x) ||
          !Number.isFinite(pos.y)
        ) {
          errors.push(`Node "${node.id}" has non-finite position coordinates.`);
        }
      }

      // Nested diagram reference checks
      if (node.childDiagramId !== undefined && node.childDiagramId !== null) {
        if (!isNonEmptyString(node.childDiagramId)) {
          errors.push(`Node "${node.id}" has invalid childDiagramId.`);
        } else if (!diagramIds.has(node.childDiagramId)) {
          errors.push(
            `Node "${node.id}" references missing childDiagramId "${node.childDiagramId}".`
          );
        } else if (node.childDiagramId === diagKey) {
          errors.push(`Node "${node.id}" references its own diagram "${diagKey}" as a subprocess.`);
        } else if (childDiagramOwners.has(node.childDiagramId)) {
          const other = childDiagramOwners.get(node.childDiagramId)!;
          errors.push(
            `Subprocess diagram "${node.childDiagramId}" is referenced by multiple nodes ("${other.nodeId}" and "${node.id}").`
          );
        } else {
          childDiagramOwners.set(node.childDiagramId, {
            diagramId: diagKey,
            nodeId: node.id,
          });
        }
      }
    }

    // Validate container memberships after all nodes in diagram are indexed
    for (const [nodeId, node] of nodeMap.entries()) {
      if (node.containerId !== undefined && node.containerId !== null) {
        if (!isNonEmptyString(node.containerId)) {
          errors.push(`Node "${nodeId}" has invalid containerId.`);
        } else if (node.containerId === nodeId) {
          errors.push(`Node "${nodeId}" cannot be contained inside itself.`);
        } else {
          const parent = nodeMap.get(node.containerId);
          if (!parent) {
            errors.push(
              `Node "${nodeId}" in diagram "${diagKey}" references missing container "${node.containerId}".`
            );
          } else if (parent.isContainer !== true) {
            errors.push(
              `Node "${nodeId}" references "${node.containerId}" as a container, but it is not a container.`
            );
          } else if (node.isContainer === true) {
            errors.push(
              `Container "${nodeId}" cannot be nested inside another container ("${node.containerId}").`
            );
          }
        }
      }
    }

    // Validate edges
    const edgeIds = new Set<string>();
    for (let i = 0; i < rawDiag.edges.length; i++) {
      const edge = rawDiag.edges[i];
      if (!isRecord(edge)) {
        errors.push(`Diagram "${diagKey}" edge[${i}] is not an object.`);
        continue;
      }
      if (!isNonEmptyString(edge.id)) {
        errors.push(`Diagram "${diagKey}" edge[${i}] is missing a valid id.`);
        continue;
      }
      if (edgeIds.has(edge.id)) {
        errors.push(`Diagram "${diagKey}" contains duplicate edge id "${edge.id}".`);
        continue;
      }
      edgeIds.add(edge.id);

      if (!isNonEmptyString(edge.source) || !nodeMap.has(edge.source)) {
        errors.push(
          `Edge "${edge.id}" in diagram "${diagKey}" references missing source node "${String(edge.source)}".`
        );
      }
      if (!isNonEmptyString(edge.target) || !nodeMap.has(edge.target)) {
        errors.push(
          `Edge "${edge.id}" in diagram "${diagKey}" references missing target node "${String(edge.target)}".`
        );
      }

      if (!isRecord(edge.semantics)) {
        errors.push(`Edge "${edge.id}" is missing semantics.`);
      } else {
        const rel = String(edge.semantics.relationshipType);
        if (!(rel in RELATIONSHIP_META)) {
          errors.push(
            `Edge "${edge.id}" has unsupported relationshipType "${rel}".`
          );
        }
        if (
          !VALID_DIRECTIONS.includes(
            edge.semantics.direction as (typeof VALID_DIRECTIONS)[number]
          )
        ) {
          errors.push(
            `Edge "${edge.id}" has invalid direction "${String(edge.semantics.direction)}".`
          );
        }
      }
    }
  }

  // Validate diagram parentDiagramId / parentNodeId links and detect circular diagram hierarchies
  const diagGraph = new Map<string, string[]>();
  for (const id of diagramIds) diagGraph.set(id, []);

  for (const [diagKey, rawDiag] of diagramEntries) {
    if (!isRecord(rawDiag)) continue;
    if (rawDiag.parentDiagramId !== undefined && rawDiag.parentDiagramId !== null) {
      if (!isNonEmptyString(rawDiag.parentDiagramId) || !diagramIds.has(rawDiag.parentDiagramId)) {
        errors.push(
          `Diagram "${diagKey}" references missing parentDiagramId "${String(rawDiag.parentDiagramId)}".`
        );
      } else if (rawDiag.parentDiagramId === diagKey) {
        errors.push(`Diagram "${diagKey}" cannot be its own parent.`);
      } else if (isNonEmptyString(rawDiag.parentNodeId)) {
        const parentDiag = candidate.diagrams[rawDiag.parentDiagramId];
        if (isRecord(parentDiag) && Array.isArray(parentDiag.nodes)) {
          const parentNode = parentDiag.nodes.find(
            (n) => isRecord(n) && n.id === rawDiag.parentNodeId
          ) as Record<string, unknown> | undefined;
          if (!parentNode) {
            errors.push(
              `Diagram "${diagKey}" references missing parentNodeId "${rawDiag.parentNodeId}" in diagram "${rawDiag.parentDiagramId}".`
            );
          } else if (parentNode.childDiagramId !== diagKey) {
            errors.push(
              `Parent node "${rawDiag.parentNodeId}" does not reference child diagram "${diagKey}".`
            );
          }
        }
      }
    }

    if (Array.isArray(rawDiag.nodes)) {
      for (const n of rawDiag.nodes) {
        if (isRecord(n) && isNonEmptyString(n.childDiagramId) && diagramIds.has(n.childDiagramId)) {
          diagGraph.get(diagKey)!.push(n.childDiagramId);
        }
      }
    }
  }

  // DFS cycle detection on diagram child references
  const visitState = new Map<string, 0 | 1 | 2>(); // 0=unvisited, 1=visiting, 2=visited
  const hasCycle = (id: string, stack: string[]): boolean => {
    visitState.set(id, 1);
    for (const next of diagGraph.get(id) || []) {
      const state = visitState.get(next) || 0;
      if (state === 1) {
        errors.push(
          `Circular nested diagram reference detected: ${[...stack, id, next].join(' -> ')}.`
        );
        return true;
      }
      if (state === 0 && hasCycle(next, [...stack, id])) {
        return true;
      }
    }
    visitState.set(id, 2);
    return false;
  };
  for (const id of diagramIds) {
    if ((visitState.get(id) || 0) === 0) {
      hasCycle(id, []);
    }
  }

  // Also check parentDiagramId upward chains for cycles even without matching childDiagramId
  for (const [diagKey] of diagramEntries) {
    const seen = new Set<string>([diagKey]);
    let curr = diagKey;
    while (true) {
      const raw = candidate.diagrams[curr];
      if (!isRecord(raw) || !isNonEmptyString(raw.parentDiagramId)) break;
      const parentId = raw.parentDiagramId;
      if (seen.has(parentId)) {
        errors.push(`Circular parentDiagramId chain detected involving "${parentId}".`);
        break;
      }
      seen.add(parentId);
      if (!diagramIds.has(parentId)) break;
      curr = parentId;
    }
  }

  // Validate discovery notebook entries
  if (candidate.discoveryNotebook !== undefined) {
    if (!Array.isArray(candidate.discoveryNotebook)) {
      errors.push('Project "discoveryNotebook" must be an array.');
    } else {
      for (let i = 0; i < candidate.discoveryNotebook.length; i++) {
        const entry = candidate.discoveryNotebook[i];
        if (!isRecord(entry)) {
          errors.push(`Discovery notebook entry[${i}] is not an object.`);
          continue;
        }
        if (!isNonEmptyString(entry.id)) {
          errors.push(`Discovery notebook entry[${i}] is missing a valid id.`);
        }
        if (!VALID_ENTRY_TYPES.includes(entry.type as DiscoveryEntry['type'])) {
          errors.push(`Discovery notebook entry "${String(entry.id)}" has invalid type.`);
        }
        if (
          entry.linkedDiagramId !== undefined &&
          entry.linkedDiagramId !== null &&
          entry.linkedDiagramId !== ''
        ) {
          if (!diagramIds.has(String(entry.linkedDiagramId))) {
            errors.push(
              `Discovery entry "${String(entry.id)}" references missing diagram "${String(entry.linkedDiagramId)}".`
            );
          }
        }
      }
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  // Normalize safe defaults on validated structure
  const rawMeta = isRecord(candidate.metadata) ? candidate.metadata : {};
  const allDiagIds = Array.from(diagramIds);
  const rawOrder = Array.isArray(candidate.diagramOrder)
    ? (candidate.diagramOrder as unknown[]).filter(
        (id): id is string => typeof id === 'string' && diagramIds.has(id)
      )
    : [];
  // Ensure every diagram in map appears in diagramOrder
  const finalOrder = [...rawOrder, ...allDiagIds.filter((id) => !rawOrder.includes(id))];

  const activeDiagramId =
    typeof candidate.activeDiagramId === 'string' && diagramIds.has(candidate.activeDiagramId)
      ? candidate.activeDiagramId
      : finalOrder[0];

  const normalized: Project = {
    id: candidate.id as string,
    schemaVersion: SCHEMA_VERSION,
    name: (candidate.name as string).trim(),
    description: typeof candidate.description === 'string' ? candidate.description : '',
    profile,
    metadata: {
      customerName: typeof rawMeta.customerName === 'string' ? rawMeta.customerName : '',
      crmLicensingContext:
        typeof rawMeta.crmLicensingContext === 'string' ? rawMeta.crmLicensingContext : '',
      industry: typeof rawMeta.industry === 'string' ? rawMeta.industry : '',
      consultantName: typeof rawMeta.consultantName === 'string' ? rawMeta.consultantName : '',
      ...(typeof rawMeta.businessModel === 'string' && rawMeta.businessModel
        ? { businessModel: rawMeta.businessModel }
        : {}),
      ...(typeof rawMeta.locationsOrUnits === 'string' && rawMeta.locationsOrUnits
        ? { locationsOrUnits: rawMeta.locationsOrUnits }
        : {}),
      ...(rawMeta.architectureFocus === 'current_state' ||
      rawMeta.architectureFocus === 'future_state' ||
      rawMeta.architectureFocus === 'both'
        ? { architectureFocus: rawMeta.architectureFocus }
        : {}),
    },
    diagrams: candidate.diagrams as Record<string, Diagram>,
    diagramOrder: finalOrder,
    activeDiagramId,
    discoveryNotebook: Array.isArray(candidate.discoveryNotebook)
      ? (candidate.discoveryNotebook as DiscoveryEntry[])
      : [],
    customElements: Array.isArray(candidate.customElements)
      ? (candidate.customElements as Project['customElements'])
      : [],
    createdAt:
      typeof candidate.createdAt === 'string' ? candidate.createdAt : new Date().toISOString(),
    updatedAt:
      typeof candidate.updatedAt === 'string' ? candidate.updatedAt : new Date().toISOString(),
  };

  return { valid: true, project: normalized, errors: [] };
}

export function validateImportedProjectJson(rawJson: string): ProjectValidationResult {
  try {
    const parsed: unknown = JSON.parse(rawJson);
    return validateProjectObject(parsed);
  } catch (err) {
    return {
      valid: false,
      errors: [
        `Invalid JSON syntax: ${err instanceof Error ? err.message : 'Unable to parse file.'}`,
      ],
    };
  }
}
