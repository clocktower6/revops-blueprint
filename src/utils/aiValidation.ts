import { z } from 'zod';
import {
  AI_CONTRACT_VERSION,
  AiArchitectureProposal,
  AiGenerationLimits,
  AiProjectContext,
  AiProposedContainer,
  AiProposedEdge,
  AiProposedNode,
  AiValidationResult,
  DEFAULT_AI_LIMITS,
} from '../types/ai';
import {
  BlueprintEdge,
  BlueprintNode,
  Diagram,
  DiscoveryEntry,
  Project,
  RelationshipType,
  SCHEMA_VERSION,
} from '../types/schema';
import {
  APPLICATION_PRESETS,
  CATEGORY_META,
  CORE_ELEMENTS,
  findCatalogElement,
  RELATIONSHIP_META,
} from '../catalog/elements';
import { createId } from './id';
import { applyDagreLayout, orientEdgesForLayout } from './layout';
import { validateProjectObject } from './validation';

const VALID_CATALOG_KEYS = new Set<string>([
  ...CORE_ELEMENTS.map((e) => e.key),
  ...APPLICATION_PRESETS.map((e) => e.key),
]);

const VALID_CONTAINER_CATALOG_KEYS = new Set<string>(
  CORE_ELEMENTS.filter((e) => e.isContainer).map((e) => e.key)
);

const VALID_RELATIONSHIP_TYPES = Object.keys(RELATIONSHIP_META) as [
  RelationshipType,
  ...RelationshipType[]
];

const containerKindEnum = z.enum([
  'system',
  'department',
  'team',
  'business_unit',
  'swimlane',
  'logical_group',
]);

const priorityEnum = z.enum(['low', 'medium', 'high', 'critical']);
const statusEnum = z.enum([
  'existing',
  'proposed',
  'needs_modification',
  'needs_clarification',
  'approved',
  'implemented',
  'deprecated',
]);
const provenanceEnum = z.enum(['confirmed', 'assumption']);

const proposedContainerSchema = z.object({
  tempId: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(140),
  elementType: z.string().trim().min(1).max(64),
  containerKind: containerKindEnum.optional(),
  description: z.string().max(1000).optional().default(''),
  associatedSystem: z.string().max(120).optional().default(''),
  owner: z.string().max(120).optional().default(''),
  provenance: provenanceEnum.optional().default('confirmed'),
});

const proposedNodeSchema = z.object({
  tempId: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(140),
  elementType: z.string().trim().min(1).max(64),
  containerTempId: z.string().trim().min(1).max(64).optional(),
  description: z.string().max(1500).optional().default(''),
  associatedSystem: z.string().max(120).optional().default(''),
  businessObjective: z.string().max(600).optional().default(''),
  owner: z.string().max(120).optional().default(''),
  businessRequirements: z.string().max(1500).optional().default(''),
  notes: z.string().max(1500).optional().default(''),
  priority: priorityEnum.optional().default('medium'),
  status: statusEnum.optional().default('proposed'),
  provenance: provenanceEnum.optional().default('confirmed'),
  subscriptionDependent: z.string().max(400).optional(),
});

const proposedEdgeSchema = z.object({
  tempId: z.string().trim().min(1).max(64),
  sourceTempId: z.string().trim().min(1).max(64),
  targetTempId: z.string().trim().min(1).max(64),
  label: z.string().max(120).optional().default(''),
  relationshipType: z.enum(VALID_RELATIONSHIP_TYPES),
  direction: z.enum(['unidirectional', 'bidirectional']).optional(),
  condition: z.string().max(400).optional().default(''),
  businessRule: z.string().max(600).optional().default(''),
  dataTransferred: z.string().max(400).optional().default(''),
  integrationMethod: z.string().max(200).optional().default(''),
  frequency: z.string().max(120).optional().default(''),
  notes: z.string().max(800).optional().default(''),
  provenance: provenanceEnum.optional().default('confirmed'),
});

const proposedSubprocessSchema = z.object({
  tempId: z.string().trim().min(1).max(64),
  parentNodeTempId: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(140),
  description: z.string().max(1000).optional().default(''),
  containers: z.array(proposedContainerSchema).optional().default([]),
  nodes: z.array(proposedNodeSchema).min(1),
  edges: z.array(proposedEdgeSchema).optional().default([]),
});

export const aiArchitectureProposalSchema = z.object({
  contractVersion: z.literal(AI_CONTRACT_VERSION),
  summary: z.string().trim().min(1).max(2000),
  rootDiagram: z.object({
    name: z.string().trim().min(1).max(140),
    description: z.string().max(1500).optional().default(''),
    stateTag: z.enum(['current_state', 'future_state']).optional().default('current_state'),
    containers: z.array(proposedContainerSchema).optional().default([]),
    nodes: z.array(proposedNodeSchema).min(1),
    edges: z.array(proposedEdgeSchema).optional().default([]),
  }),
  subprocesses: z.array(proposedSubprocessSchema).optional().default([]),
  confirmedRequirements: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(180),
        content: z.string().max(1500).optional().default(''),
        targetNodeTempId: z.string().trim().min(1).max(64).optional(),
      })
    )
    .optional()
    .default([]),
  assumptions: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(180),
        rationale: z.string().max(1500).optional().default(''),
        targetNodeTempId: z.string().trim().min(1).max(64).optional(),
      })
    )
    .optional()
    .default([]),
  openQuestions: z
    .array(
      z.object({
        question: z.string().trim().min(1).max(500),
        context: z.string().max(1000).optional().default(''),
        targetNodeTempId: z.string().trim().min(1).max(64).optional(),
      })
    )
    .optional()
    .default([]),
  subscriptionFlags: z
    .array(
      z.object({
        feature: z.string().trim().min(1).max(180),
        note: z.string().max(1000).optional().default(''),
        targetNodeTempId: z.string().trim().min(1).max(64).optional(),
      })
    )
    .optional()
    .default([]),
});

function stripMarkdownFences(rawText: string): string {
  const trimmed = rawText.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

/**
 * Strictly validates an untrusted AI architecture proposal (raw JSON string or object)
 * against the V1.1 AI contract, supported catalog elements, unique temporary IDs,
 * valid container/edge/nested-diagram relationships, and total complexity caps
 * across root and all nested diagrams combined.
 */
export function parseAndValidateAiProposal(
  rawInput: unknown,
  limitsOverride?: Partial<AiGenerationLimits>
): AiValidationResult {
  const limits: AiGenerationLimits = { ...DEFAULT_AI_LIMITS, ...limitsOverride };
  const emptyStats = { totalDiagrams: 0, totalNodes: 0, totalEdges: 0 };

  let parsedUnknown: unknown = rawInput;
  if (typeof rawInput === 'string') {
    const cleaned = stripMarkdownFences(rawInput);
    if (!cleaned) {
      return {
        valid: false,
        errors: ['AI returned an empty response.'],
        stats: emptyStats,
      };
    }
    try {
      parsedUnknown = JSON.parse(cleaned);
    } catch (err) {
      return {
        valid: false,
        errors: [
          `Malformed or truncated JSON in AI response: ${
            err instanceof Error ? err.message : 'Unable to parse JSON.'
          }`,
        ],
        stats: emptyStats,
      };
    }
  }

  const zodResult = aiArchitectureProposalSchema.safeParse(parsedUnknown);
  if (!zodResult.success) {
    const zodErrors = zodResult.error.issues.map(
      (issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`
    );
    return {
      valid: false,
      errors: zodErrors,
      stats: emptyStats,
    };
  }

  const proposal = zodResult.data as AiArchitectureProposal;
  const errors: string[] = [];

  // Track global tempIds to reject duplicates anywhere across root and nested diagrams
  const globalNodeTempIds = new Set<string>();
  const globalEdgeTempIds = new Set<string>();
  const globalDiagramTempIds = new Set<string>(['__root__']);
  const nonContainerNodeToDiagram = new Map<string, string>();
  const containerTempIdsGlobal = new Set<string>();

  const validateDiagramBlock = (
    diagLabel: string,
    diagKey: string,
    containers: AiProposedContainer[],
    nodes: AiProposedNode[],
    edges: AiProposedEdge[]
  ) => {
    const localContainerIds = new Set<string>();
    const localAllNodeIds = new Set<string>();

    for (const c of containers) {
      if (globalNodeTempIds.has(c.tempId)) {
        errors.push(`${diagLabel}: duplicate temporary node/container id "${c.tempId}".`);
        continue;
      }
      if (!VALID_CONTAINER_CATALOG_KEYS.has(c.elementType)) {
        errors.push(
          `${diagLabel}: container "${c.tempId}" uses unsupported container elementType "${c.elementType}".`
        );
      }
      globalNodeTempIds.add(c.tempId);
      containerTempIdsGlobal.add(c.tempId);
      localContainerIds.add(c.tempId);
      localAllNodeIds.add(c.tempId);
    }

    for (const n of nodes) {
      if (globalNodeTempIds.has(n.tempId)) {
        errors.push(`${diagLabel}: duplicate temporary node id "${n.tempId}".`);
        continue;
      }
      if (!VALID_CATALOG_KEYS.has(n.elementType)) {
        errors.push(
          `${diagLabel}: node "${n.tempId}" uses unsupported catalog elementType "${n.elementType}".`
        );
      } else if (VALID_CONTAINER_CATALOG_KEYS.has(n.elementType)) {
        errors.push(
          `${diagLabel}: node "${n.tempId}" uses container type "${n.elementType}" in nodes[] instead of containers[].`
        );
      }
      globalNodeTempIds.add(n.tempId);
      localAllNodeIds.add(n.tempId);
      nonContainerNodeToDiagram.set(n.tempId, diagKey);
    }

    // Validate container memberships within this diagram
    for (const n of nodes) {
      if (n.containerTempId) {
        if (!localContainerIds.has(n.containerTempId)) {
          errors.push(
            `${diagLabel}: node "${n.tempId}" references invalid or non-container containerTempId "${n.containerTempId}".`
          );
        }
      }
    }

    // Validate edges within this diagram
    for (const e of edges) {
      if (globalEdgeTempIds.has(e.tempId)) {
        errors.push(`${diagLabel}: duplicate temporary edge id "${e.tempId}".`);
        continue;
      }
      globalEdgeTempIds.add(e.tempId);

      if (!localAllNodeIds.has(e.sourceTempId)) {
        errors.push(
          `${diagLabel}: edge "${e.tempId}" references missing sourceTempId "${e.sourceTempId}".`
        );
      }
      if (!localAllNodeIds.has(e.targetTempId)) {
        errors.push(
          `${diagLabel}: edge "${e.tempId}" references missing targetTempId "${e.targetTempId}".`
        );
      }
      if (e.sourceTempId === e.targetTempId) {
        errors.push(`${diagLabel}: edge "${e.tempId}" cannot connect node "${e.sourceTempId}" to itself.`);
      }
    }
  };

  validateDiagramBlock(
    'rootDiagram',
    '__root__',
    proposal.rootDiagram.containers,
    proposal.rootDiagram.nodes,
    proposal.rootDiagram.edges
  );

  // Validate nested subprocesses
  const claimedParentNodes = new Set<string>();
  const subprocessParentDiag = new Map<string, string>();

  for (const sub of proposal.subprocesses) {
    if (globalDiagramTempIds.has(sub.tempId) || globalNodeTempIds.has(sub.tempId)) {
      errors.push(`subprocess "${sub.tempId}": duplicate temporary diagram id.`);
      continue;
    }
    globalDiagramTempIds.add(sub.tempId);

    validateDiagramBlock(
      `subprocess(${sub.tempId})`,
      sub.tempId,
      sub.containers,
      sub.nodes,
      sub.edges
    );
  }

  for (const sub of proposal.subprocesses) {
    if (containerTempIdsGlobal.has(sub.parentNodeTempId)) {
      errors.push(
        `subprocess "${sub.tempId}": parentNodeTempId "${sub.parentNodeTempId}" cannot be a container.`
      );
      continue;
    }
    const parentDiagKey = nonContainerNodeToDiagram.get(sub.parentNodeTempId);
    if (!parentDiagKey) {
      errors.push(
        `subprocess "${sub.tempId}": parentNodeTempId "${sub.parentNodeTempId}" does not reference any valid node.`
      );
      continue;
    }
    if (parentDiagKey === sub.tempId) {
      errors.push(
        `subprocess "${sub.tempId}": cannot reference a node inside itself ("${sub.parentNodeTempId}").`
      );
      continue;
    }
    if (claimedParentNodes.has(sub.parentNodeTempId)) {
      errors.push(
        `subprocess "${sub.tempId}": parentNodeTempId "${sub.parentNodeTempId}" is already linked to another subprocess.`
      );
      continue;
    }
    claimedParentNodes.add(sub.parentNodeTempId);
    subprocessParentDiag.set(sub.tempId, parentDiagKey);
  }

  // Detect circular nested diagram hierarchies
  for (const sub of proposal.subprocesses) {
    const visited = new Set<string>([sub.tempId]);
    let curr = subprocessParentDiag.get(sub.tempId);
    while (curr && curr !== '__root__') {
      if (visited.has(curr)) {
        errors.push(`Circular nested subprocess hierarchy detected involving "${sub.tempId}".`);
        break;
      }
      visited.add(curr);
      curr = subprocessParentDiag.get(curr);
    }
  }

  // Validate total complexity across root + ALL nested diagrams combined
  const totalDiagrams = 1 + proposal.subprocesses.length;
  const totalNodes =
    proposal.rootDiagram.containers.length +
    proposal.rootDiagram.nodes.length +
    proposal.subprocesses.reduce((sum, s) => sum + s.containers.length + s.nodes.length, 0);
  const totalEdges =
    proposal.rootDiagram.edges.length +
    proposal.subprocesses.reduce((sum, s) => sum + s.edges.length, 0);

  if (totalDiagrams > limits.maxDiagrams) {
    errors.push(
      `Total generated diagrams (${totalDiagrams}) exceeds maximum allowed (${limits.maxDiagrams}).`
    );
  }
  if (totalNodes > limits.maxTotalNodes) {
    errors.push(
      `Total generated elements across all diagrams (${totalNodes}) exceeds maximum allowed (${limits.maxTotalNodes}).`
    );
  }
  if (totalEdges > limits.maxTotalEdges) {
    errors.push(
      `Total generated connections across all diagrams (${totalEdges}) exceeds maximum allowed (${limits.maxTotalEdges}).`
    );
  }

  const stats = { totalDiagrams, totalNodes, totalEdges };
  if (errors.length > 0) {
    return { valid: false, errors, stats };
  }

  return { valid: true, proposal, errors: [], stats };
}

/**
 * Converts a validated AiArchitectureProposal into a complete, laid-out,
 * V1-schema-compatible Project with preserved provenance for confirmed requirements,
 * AI assumptions, open questions, and subscription-dependent flags.
 */
export function buildProjectFromAiProposal(
  proposal: AiArchitectureProposal,
  context: AiProjectContext
): { ok: true; project: Project } | { ok: false; errors: string[] } {
  const now = new Date().toISOString();
  const projectId = createId('proj');
  const rootDiagramId = createId('diag');

  // Pre-allocate real IDs for diagrams and nodes so all cross-references resolve cleanly
  const diagTempToReal = new Map<string, string>([['__root__', rootDiagramId]]);
  for (const sub of proposal.subprocesses) {
    diagTempToReal.set(sub.tempId, createId('sub'));
  }

  const nodeTempToReal = new Map<string, string>();
  const nodeTempToDiagReal = new Map<string, string>();
  const parentNodeToSubDiagReal = new Map<string, string>();

  for (const sub of proposal.subprocesses) {
    parentNodeToSubDiagReal.set(sub.parentNodeTempId, diagTempToReal.get(sub.tempId)!);
  }

  const registerBlockIds = (
    diagRealId: string,
    containers: AiProposedContainer[],
    nodes: AiProposedNode[]
  ) => {
    for (const c of containers) {
      const realId = createId('cnt');
      nodeTempToReal.set(c.tempId, realId);
      nodeTempToDiagReal.set(c.tempId, diagRealId);
    }
    for (const n of nodes) {
      const realId = createId('node');
      nodeTempToReal.set(n.tempId, realId);
      nodeTempToDiagReal.set(n.tempId, diagRealId);
    }
  };

  registerBlockIds(rootDiagramId, proposal.rootDiagram.containers, proposal.rootDiagram.nodes);
  for (const sub of proposal.subprocesses) {
    registerBlockIds(diagTempToReal.get(sub.tempId)!, sub.containers, sub.nodes);
  }

  // Index node-linked open questions so they attach directly to their target nodes
  const nodeQuestionsMap = new Map<string, Array<{ question: string; context?: string }>>();
  for (const q of proposal.openQuestions) {
    if (q.targetNodeTempId && nodeTempToReal.has(q.targetNodeTempId)) {
      const list = nodeQuestionsMap.get(q.targetNodeTempId) || [];
      list.push({ question: q.question, context: q.context });
      nodeQuestionsMap.set(q.targetNodeTempId, list);
    }
  }

  const buildDiagram = (
    realId: string,
    name: string,
    description: string,
    stateTag: Diagram['stateTag'],
    containers: AiProposedContainer[],
    nodes: AiProposedNode[],
    edges: AiProposedEdge[],
    parentDiagramId?: string,
    parentNodeId?: string
  ): Diagram => {
    const builtNodes: BlueprintNode[] = [];

    for (const c of containers) {
      const catalogEl = findCatalogElement(c.elementType);
      const catKey = catalogEl?.category || 'container';
      const accent = CATEGORY_META[catKey]?.accent || '#F97316';
      builtNodes.push({
        id: nodeTempToReal.get(c.tempId)!,
        isContainer: true,
        semantics: {
          name: c.name,
          elementType: c.elementType,
          category: 'container',
          iconKey: catalogEl?.iconKey || 'box',
          description: c.description || '',
          associatedSystem: c.associatedSystem || '',
          businessObjective: '',
          owner: c.owner || '',
          businessRequirements: '',
          notes:
            c.provenance === 'assumption'
              ? '[AI Assumption] Container inferred from discovery context — verify with customer.'
              : '',
          openQuestions: [],
          priority: 'medium',
          status: c.provenance === 'assumption' ? 'needs_clarification' : 'proposed',
          typeConfig: {},
          containerKind: c.containerKind || catalogEl?.containerKind || 'system',
          extensionData: {
            aiProvenance: c.provenance,
            aiGenerated: true,
          },
        },
        visual: {
          position: { x: 0, y: 0 },
          width: 460,
          height: 280,
          expanded: false,
          collapsed: false,
          accentColor: accent,
        },
      });
    }

    for (const n of nodes) {
      const catalogEl = findCatalogElement(n.elementType);
      const linkedQs = (nodeQuestionsMap.get(n.tempId) || []).map((q) => ({
        id: createId('q'),
        question: q.context ? `${q.question} (${q.context})` : q.question,
        resolved: false,
        createdAt: now,
      }));

      const notesParts: string[] = [];
      if (n.notes) notesParts.push(n.notes);
      if (n.provenance === 'assumption') {
        notesParts.push('[AI Assumption] Inferred from context — confirm with stakeholder.');
      }
      if (n.subscriptionDependent) {
        notesParts.push(`[Verify Subscription] ${n.subscriptionDependent}`);
      }

      builtNodes.push({
        id: nodeTempToReal.get(n.tempId)!,
        isContainer: false,
        containerId: n.containerTempId ? nodeTempToReal.get(n.containerTempId) : undefined,
        childDiagramId: parentNodeToSubDiagReal.get(n.tempId),
        semantics: {
          name: n.name,
          elementType: n.elementType,
          category: catalogEl?.category || 'business_process',
          iconKey: catalogEl?.iconKey || 'workflow',
          presetApp: catalogEl?.presetApp,
          description: n.description || '',
          associatedSystem: n.associatedSystem || catalogEl?.defaultSystem || '',
          businessObjective: n.businessObjective || '',
          owner: n.owner || '',
          businessRequirements: n.businessRequirements || '',
          notes: notesParts.join('\n'),
          openQuestions: linkedQs,
          priority: n.priority || 'medium',
          status:
            n.provenance === 'assumption' || n.subscriptionDependent
              ? 'needs_clarification'
              : n.status || (stateTag === 'current_state' ? 'existing' : 'proposed'),
          typeConfig: {},
          extensionData: {
            aiProvenance: n.provenance,
            aiGenerated: true,
            ...(n.subscriptionDependent
              ? { subscriptionDependent: n.subscriptionDependent }
              : {}),
          },
        },
        visual: {
          position: { x: 0, y: 0 },
          expanded: false,
        },
      });
    }

    const builtEdges: BlueprintEdge[] = edges.map((e) => {
      const relMeta = RELATIONSHIP_META[e.relationshipType];
      return {
        id: createId('edge'),
        source: nodeTempToReal.get(e.sourceTempId)!,
        target: nodeTempToReal.get(e.targetTempId)!,
        semantics: {
          label: e.label || '',
          relationshipType: e.relationshipType,
          direction:
            e.direction || (relMeta.defaultBidirectional ? 'bidirectional' : 'unidirectional'),
          condition: e.condition || '',
          businessRule: e.businessRule || '',
          dataTransferred: e.dataTransferred || '',
          integrationMethod: e.integrationMethod || '',
          frequency: e.frequency || '',
          cardinality: '',
          notes: e.notes || '',
          extensionData: {
            aiProvenance: e.provenance,
            aiGenerated: true,
          },
        },
      };
    });

    const laidOutNodes = applyDagreLayout(builtNodes, builtEdges, 'LR');
    const orientedEdges = orientEdgesForLayout(laidOutNodes, builtEdges, 'LR');

    return {
      id: realId,
      name,
      description,
      stateTag,
      parentDiagramId,
      parentNodeId,
      nodes: laidOutNodes,
      edges: orientedEdges,
      createdAt: now,
      updatedAt: now,
    };
  };

  const diagrams: Record<string, Diagram> = {};
  const diagramOrder: string[] = [rootDiagramId];

  diagrams[rootDiagramId] = buildDiagram(
    rootDiagramId,
    proposal.rootDiagram.name,
    proposal.rootDiagram.description || proposal.summary,
    proposal.rootDiagram.stateTag || context.stateTag,
    proposal.rootDiagram.containers,
    proposal.rootDiagram.nodes,
    proposal.rootDiagram.edges
  );

  for (const sub of proposal.subprocesses) {
    const subRealId = diagTempToReal.get(sub.tempId)!;
    const parentNodeRealId = nodeTempToReal.get(sub.parentNodeTempId)!;
    const parentDiagRealId = nodeTempToDiagReal.get(sub.parentNodeTempId)!;

    diagrams[subRealId] = buildDiagram(
      subRealId,
      sub.name,
      sub.description || '',
      proposal.rootDiagram.stateTag || context.stateTag,
      sub.containers,
      sub.nodes,
      sub.edges,
      parentDiagRealId,
      parentNodeRealId
    );
    diagramOrder.push(subRealId);
  }

  // Build Discovery Notebook entries with explicit provenance preserved in extensionData
  const discoveryNotebook: DiscoveryEntry[] = [];

  for (const req of proposal.confirmedRequirements) {
    const linkedNodeId = req.targetNodeTempId
      ? nodeTempToReal.get(req.targetNodeTempId)
      : undefined;
    const linkedDiagramId = req.targetNodeTempId
      ? nodeTempToDiagReal.get(req.targetNodeTempId) || rootDiagramId
      : rootDiagramId;
    discoveryNotebook.push({
      id: createId('dn'),
      type: 'requirement',
      title: req.title,
      content: req.content,
      linkedDiagramId,
      linkedNodeId,
      extensionData: { aiProvenance: 'confirmed', aiGenerated: true },
      createdAt: now,
      updatedAt: now,
    });
  }

  for (const assumption of proposal.assumptions) {
    const linkedNodeId = assumption.targetNodeTempId
      ? nodeTempToReal.get(assumption.targetNodeTempId)
      : undefined;
    const linkedDiagramId = assumption.targetNodeTempId
      ? nodeTempToDiagReal.get(assumption.targetNodeTempId) || rootDiagramId
      : rootDiagramId;
    discoveryNotebook.push({
      id: createId('dn'),
      type: 'note',
      title: `[AI Assumption] ${assumption.title}`,
      content: assumption.rationale,
      linkedDiagramId,
      linkedNodeId,
      extensionData: { aiProvenance: 'assumption', aiGenerated: true },
      createdAt: now,
      updatedAt: now,
    });
  }

  // Unlinked open questions go to Discovery Notebook; node-linked ones are already on their nodes
  for (const q of proposal.openQuestions) {
    if (q.targetNodeTempId && nodeTempToReal.has(q.targetNodeTempId)) continue;
    discoveryNotebook.push({
      id: createId('dn'),
      type: 'question',
      title: q.question,
      content: q.context || '',
      resolved: false,
      linkedDiagramId: rootDiagramId,
      extensionData: { aiProvenance: 'unresolved_question', aiGenerated: true },
      createdAt: now,
      updatedAt: now,
    });
  }

  for (const flag of proposal.subscriptionFlags) {
    const linkedNodeId = flag.targetNodeTempId
      ? nodeTempToReal.get(flag.targetNodeTempId)
      : undefined;
    const linkedDiagramId = flag.targetNodeTempId
      ? nodeTempToDiagReal.get(flag.targetNodeTempId) || rootDiagramId
      : rootDiagramId;
    discoveryNotebook.push({
      id: createId('dn'),
      type: 'question',
      title: `[Verify Subscription] ${flag.feature}`,
      content: flag.note,
      resolved: false,
      linkedDiagramId,
      linkedNodeId,
      extensionData: { aiProvenance: 'subscription_flag', aiGenerated: true },
      createdAt: now,
      updatedAt: now,
    });
  }

  const candidateProject: Project = {
    id: projectId,
    schemaVersion: SCHEMA_VERSION,
    name: context.projectName.trim() || proposal.rootDiagram.name,
    description: proposal.summary,
    profile: context.profile,
    metadata: {
      customerName: '',
      crmLicensingContext: context.crmLicensingContext.trim(),
      industry: context.industry.trim(),
      consultantName: '',
      ...(context.businessModel.trim() ? { businessModel: context.businessModel.trim() } : {}),
      ...(context.locationsOrUnits.trim()
        ? { locationsOrUnits: context.locationsOrUnits.trim() }
        : {}),
      architectureFocus: context.stateTag,
    },
    diagrams,
    diagramOrder,
    activeDiagramId: rootDiagramId,
    discoveryNotebook,
    customElements: [],
    createdAt: now,
    updatedAt: now,
  };

  // Final strict V1 schema integrity gate
  const validation = validateProjectObject(candidateProject);
  if (!validation.valid || !validation.project) {
    return {
      ok: false,
      errors: validation.errors,
    };
  }

  return { ok: true, project: validation.project };
}
