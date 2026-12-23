import {
  ContainerKind,
  CRMProfile,
  ImplementationStatus,
  PriorityLevel,
  RelationshipType,
} from './schema';

export const AI_CONTRACT_VERSION = '1.1.0' as const;

export type AiProvenance =
  | 'confirmed'
  | 'assumption'
  | 'unresolved_question'
  | 'subscription_flag';

export interface AiGenerationLimits {
  maxTotalNodes: number;
  maxTotalEdges: number;
  maxDiagrams: number;
  maxOutputTokens: number;
}

export const DEFAULT_AI_LIMITS: AiGenerationLimits = {
  maxTotalNodes: 60,
  maxTotalEdges: 90,
  maxDiagrams: 5,
  maxOutputTokens: 6144,
};

export interface AiStatusResponse {
  enabled: boolean;
  configured: boolean;
  requiresAccessToken: boolean;
  authenticated: boolean;
  sessionExpiresAt?: number;
  provider: string;
  model: string;
  limits: AiGenerationLimits;
  reason?: string;
}

export interface AiProjectContext {
  projectName: string;
  industry: string;
  businessModel: string;
  profile: CRMProfile;
  crmLicensingContext: string;
  locationsOrUnits: string;
  stateTag: 'current_state' | 'future_state';
}

export interface AiGenerateRequest {
  context: AiProjectContext;
  description: string;
}

export interface AiProposedContainer {
  tempId: string;
  name: string;
  elementType: string;
  containerKind?: ContainerKind;
  description?: string;
  associatedSystem?: string;
  owner?: string;
  provenance: 'confirmed' | 'assumption';
}

export interface AiProposedNode {
  tempId: string;
  name: string;
  elementType: string;
  containerTempId?: string;
  description?: string;
  associatedSystem?: string;
  businessObjective?: string;
  owner?: string;
  businessRequirements?: string;
  notes?: string;
  priority?: PriorityLevel;
  status?: ImplementationStatus;
  provenance: 'confirmed' | 'assumption';
  subscriptionDependent?: string;
}

export interface AiProposedEdge {
  tempId: string;
  sourceTempId: string;
  targetTempId: string;
  label?: string;
  relationshipType: RelationshipType;
  direction?: 'unidirectional' | 'bidirectional';
  condition?: string;
  businessRule?: string;
  dataTransferred?: string;
  integrationMethod?: string;
  frequency?: string;
  notes?: string;
  provenance: 'confirmed' | 'assumption';
}

export interface AiProposedSubprocess {
  tempId: string;
  parentNodeTempId: string;
  name: string;
  description?: string;
  containers: AiProposedContainer[];
  nodes: AiProposedNode[];
  edges: AiProposedEdge[];
}

export interface AiProposedRequirement {
  title: string;
  content: string;
  targetNodeTempId?: string;
}

export interface AiProposedAssumption {
  title: string;
  rationale: string;
  targetNodeTempId?: string;
}

export interface AiProposedOpenQuestion {
  question: string;
  context?: string;
  targetNodeTempId?: string;
}

export interface AiProposedSubscriptionFlag {
  feature: string;
  note: string;
  targetNodeTempId?: string;
}

export interface AiArchitectureProposal {
  contractVersion: typeof AI_CONTRACT_VERSION;
  summary: string;
  rootDiagram: {
    name: string;
    description: string;
    stateTag: 'current_state' | 'future_state';
    containers: AiProposedContainer[];
    nodes: AiProposedNode[];
    edges: AiProposedEdge[];
  };
  subprocesses: AiProposedSubprocess[];
  confirmedRequirements: AiProposedRequirement[];
  assumptions: AiProposedAssumption[];
  openQuestions: AiProposedOpenQuestion[];
  subscriptionFlags: AiProposedSubscriptionFlag[];
}

export interface AiValidationResult {
  valid: boolean;
  proposal?: AiArchitectureProposal;
  errors: string[];
  stats: {
    totalDiagrams: number;
    totalNodes: number;
    totalEdges: number;
  };
}
