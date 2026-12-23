import {
  BlueprintEdge,
  BlueprintNode,
  Diagram,
  DiscoveryEntry,
  Project,
} from '../types/schema';
import { createId } from './id';

function deepClone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val));
}

export interface ClonedDiagramTreeResult {
  rootCloneId: string;
  clonedDiagrams: Record<string, Diagram>;
  clonedDiagramOrder: string[];
  clonedNotebookEntries: DiscoveryEntry[];
  diagramIdMap: Map<string, string>;
  nodeIdMap: Map<string, string>;
}

/**
 * Recursively collects a root diagram and all nested subprocess diagrams reachable
 * via node.childDiagramId. Uses a visited set to safely prevent infinite loops.
 */
export function collectSubtreeDiagramIds(
  diagrams: Record<string, Diagram>,
  rootDiagramId: string
): string[] {
  const ordered: string[] = [];
  const visited = new Set<string>();

  const walk = (diagId: string) => {
    if (visited.has(diagId)) return;
    const diag = diagrams[diagId];
    if (!diag) return;
    visited.add(diagId);
    ordered.push(diagId);
    for (const node of diag.nodes) {
      if (node.childDiagramId && diagrams[node.childDiagramId]) {
        walk(node.childDiagramId);
      }
    }
  };

  walk(rootDiagramId);
  return ordered;
}

/**
 * Recursively clones a diagram and all of its nested subprocess diagrams with completely
 * fresh identifiers, remapped parent-child relationships, remapped container memberships,
 * remapped edge endpoints, fresh open question IDs, and cloned linked discovery notebook entries.
 */
export function cloneDiagramTree(
  project: Project,
  rootDiagramId: string,
  options?: {
    newRootName?: string;
    newStateTag?: Diagram['stateTag'];
    attachToParent?: { parentDiagramId: string; parentNodeId: string };
    includeNotebookEntries?: boolean;
  }
): ClonedDiagramTreeResult | null {
  const rootSrc = project.diagrams[rootDiagramId];
  if (!rootSrc) return null;

  const subtreeIds = collectSubtreeDiagramIds(project.diagrams, rootDiagramId);
  const now = new Date().toISOString();

  // 1. Pre-allocate fresh IDs for every diagram and every node in the subtree
  const diagramIdMap = new Map<string, string>();
  const nodeIdMap = new Map<string, string>();

  for (const oldDiagId of subtreeIds) {
    const isRoot = oldDiagId === rootDiagramId;
    const prefix = isRoot && !options?.attachToParent ? 'diag' : 'sub';
    diagramIdMap.set(oldDiagId, createId(prefix));
    const diag = project.diagrams[oldDiagId];
    for (const n of diag.nodes) {
      nodeIdMap.set(n.id, createId(n.isContainer ? 'cnt' : 'node'));
    }
  }

  // 2. Build cloned diagrams with all references remapped
  const clonedDiagrams: Record<string, Diagram> = {};
  const clonedDiagramOrder: string[] = [];

  for (const oldDiagId of subtreeIds) {
    const src = project.diagrams[oldDiagId];
    const newDiagId = diagramIdMap.get(oldDiagId)!;
    const isRoot = oldDiagId === rootDiagramId;

    const clonedNodes: BlueprintNode[] = src.nodes.map((origNode) => {
      const n: BlueprintNode = deepClone(origNode);
      n.id = nodeIdMap.get(origNode.id)!;
      n.containerId = origNode.containerId
        ? nodeIdMap.get(origNode.containerId)
        : undefined;
      n.childDiagramId = origNode.childDiagramId
        ? diagramIdMap.get(origNode.childDiagramId)
        : undefined;
      n.semantics.openQuestions = origNode.semantics.openQuestions.map((q) => ({
        ...deepClone(q),
        id: createId('q'),
      }));
      return n;
    });

    const clonedEdges: BlueprintEdge[] = src.edges
      .filter((e) => nodeIdMap.has(e.source) && nodeIdMap.has(e.target))
      .map((origEdge) => {
        const e: BlueprintEdge = deepClone(origEdge);
        e.id = createId('edge');
        e.source = nodeIdMap.get(origEdge.source)!;
        e.target = nodeIdMap.get(origEdge.target)!;
        return e;
      });

    let parentDiagramId: string | undefined;
    let parentNodeId: string | undefined;

    if (isRoot) {
      if (options?.attachToParent) {
        parentDiagramId = options.attachToParent.parentDiagramId;
        parentNodeId = options.attachToParent.parentNodeId;
      } else {
        parentDiagramId = undefined;
        parentNodeId = undefined;
      }
    } else {
      parentDiagramId = src.parentDiagramId
        ? diagramIdMap.get(src.parentDiagramId)
        : undefined;
      parentNodeId = src.parentNodeId
        ? nodeIdMap.get(src.parentNodeId)
        : undefined;
    }

    const targetStateTag: Diagram['stateTag'] =
      isRoot && options?.newStateTag
        ? options.newStateTag
        : isRoot && !options?.attachToParent
        ? src.stateTag === 'current_state'
          ? 'future_state'
          : src.stateTag
        : options?.newStateTag || src.stateTag;

    const existingNames = new Set(
      Object.values(project.diagrams).map((d) => d.name.trim().toLowerCase())
    );

    const buildUniqueDuplicateName = (
      baseName: string,
      stateTag: Diagram['stateTag']
    ): string => {
      const stripped = baseName
        .replace(/\s*\((?:Future State|Copy)(?:\s+\d+)?\)\s*$/i, '')
        .trim() || baseName.trim();
      const suffix = stateTag === 'future_state' ? 'Future State' : 'Copy';
      const firstCandidate = `${stripped} (${suffix})`;
      if (!existingNames.has(firstCandidate.toLowerCase())) {
        return firstCandidate;
      }
      let idx = 2;
      while (existingNames.has(`${stripped} (${suffix} ${idx})`.toLowerCase())) {
        idx += 1;
      }
      return `${stripped} (${suffix} ${idx})`;
    };

    const cloned: Diagram = {
      id: newDiagId,
      name:
        isRoot && options?.newRootName
          ? options.newRootName
          : isRoot && !options?.attachToParent
          ? buildUniqueDuplicateName(src.name, targetStateTag)
          : src.name,
      description: src.description,
      stateTag: targetStateTag,
      parentDiagramId,
      parentNodeId,
      nodes: clonedNodes,
      edges: clonedEdges,
      viewport: src.viewport ? { ...src.viewport } : undefined,
      createdAt: now,
      updatedAt: now,
    };

    clonedDiagrams[newDiagId] = cloned;
    clonedDiagramOrder.push(newDiagId);
  }

  // 3. Clone and remap ONLY diagram/node-specific requirements and open questions.
  // Unlinked project-level notes and general session notes/decisions are never duplicated.
  const clonedNotebookEntries: DiscoveryEntry[] = [];
  if (options?.includeNotebookEntries !== false) {
    for (const entry of project.discoveryNotebook) {
      if (
        entry.linkedDiagramId &&
        diagramIdMap.has(entry.linkedDiagramId) &&
        (entry.type === 'requirement' || entry.type === 'question')
      ) {
        const remappedNodeId = entry.linkedNodeId
          ? nodeIdMap.get(entry.linkedNodeId)
          : undefined;
        clonedNotebookEntries.push({
          ...deepClone(entry),
          id: createId('dn'),
          linkedDiagramId: diagramIdMap.get(entry.linkedDiagramId),
          linkedNodeId: remappedNodeId,
          createdAt: now,
          updatedAt: now,
        });
      }
    }
  }

  return {
    rootCloneId: diagramIdMap.get(rootDiagramId)!,
    clonedDiagrams,
    clonedDiagramOrder,
    clonedNotebookEntries,
    diagramIdMap,
    nodeIdMap,
  };
}

/**
 * Clones a subprocess diagram tree from an arbitrary diagram map (used by both
 * duplicateNodes and clipboard paste so pasted nodes never share mutable diagrams).
 */
export function cloneSubprocessFromMap(
  sourceDiagrams: Record<string, Diagram>,
  sourceChildDiagramId: string,
  targetParentDiagramId: string,
  targetParentNodeId: string
): {
  newChildDiagramId: string;
  clonedDiagrams: Record<string, Diagram>;
  clonedOrder: string[];
} | null {
  const pseudoProject = {
    diagrams: sourceDiagrams,
    discoveryNotebook: [],
  } as unknown as Project;

  const res = cloneDiagramTree(pseudoProject, sourceChildDiagramId, {
    attachToParent: {
      parentDiagramId: targetParentDiagramId,
      parentNodeId: targetParentNodeId,
    },
    includeNotebookEntries: false,
  });

  if (!res) return null;
  return {
    newChildDiagramId: res.rootCloneId,
    clonedDiagrams: res.clonedDiagrams,
    clonedOrder: res.clonedDiagramOrder,
  };
}
