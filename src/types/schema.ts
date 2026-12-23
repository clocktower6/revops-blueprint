export const SCHEMA_VERSION = '1.0.0' as const;

export type CRMProfile = 'hubspot' | 'salesforce' | 'crm_agnostic' | 'custom';

export type ElementCategory =
  | 'business_process'
  | 'crm'
  | 'automation'
  | 'systems_data'
  | 'people'
  | 'container'
  | 'custom';

export type ImplementationStatus =
  | 'existing'
  | 'proposed'
  | 'needs_modification'
  | 'needs_clarification'
  | 'approved'
  | 'implemented'
  | 'deprecated';

export type PriorityLevel = 'low' | 'medium' | 'high' | 'critical';

export type ContainerKind =
  | 'system'
  | 'department'
  | 'team'
  | 'business_unit'
  | 'swimlane'
  | 'logical_group';

export type RelationshipType =
  | 'process_transition'
  | 'conditional_branch'
  | 'data_flow'
  | 'bidirectional_sync'
  | 'crm_association'
  | 'automation_trigger'
  | 'record_mutation'
  | 'manual_handoff'
  | 'dependency'
  | 'notification'
  | 'exception_fallback';

export type EdgePathStyle = 'smoothstep' | 'bezier' | 'straight';
export type EdgeStrokeStyle = 'solid' | 'dashed' | 'dotted';
export type AssociationCardinality = '1:1' | '1:many' | 'many:1' | 'many:many' | '';

export interface NodeOpenQuestion {
  id: string;
  question: string;
  resolved: boolean;
  answer?: string;
  createdAt: string;
}

/**
 * Type-specific structured metadata fields.
 * Extensible for deeper technical config in future releases.
 */
export interface TypeSpecificConfig {
  // Workflows / Automation
  triggers?: string;
  enrollmentCriteria?: string;
  actions?: string;
  exclusions?: string;
  // Pipeline Stages
  entryCriteria?: string;
  exitCriteria?: string;
  requiredProperties?: string;
  probability?: string;
  // External Applications / Systems
  purpose?: string;
  dataOwnership?: string;
  integrationRequirements?: string;
  // Decisions
  condition?: string;
  outcomes?: string;
  fallback?: string;
  // CRM Objects
  keyProperties?: string;
  associations?: string;
  sourceOfTruth?: string;
}

export interface NodeSemantics {
  name: string;
  elementType: string; // Semantic key from catalog or custom key
  category: ElementCategory;
  iconKey: string;
  presetApp?: string;
  description: string;
  associatedSystem: string;
  businessObjective: string;
  owner: string;
  businessRequirements: string;
  notes: string;
  openQuestions: NodeOpenQuestion[];
  priority: PriorityLevel;
  status: ImplementationStatus;
  typeConfig: TypeSpecificConfig;
  // Container-specific semantics
  containerKind?: ContainerKind;
  // Extensible metadata slot for future capabilities
  extensionData?: Record<string, unknown>;
}

export interface NodeVisualState {
  position: { x: number; y: number };
  width?: number;
  height?: number;
  expanded: boolean; // For regular nodes: expanded detail card.
  collapsed?: boolean; // For containers: collapse contents.
  accentColor?: string;
  backgroundTint?: string;
}

export interface BlueprintNode {
  id: string;
  isContainer: boolean;
  containerId?: string; // Parent container node ID
  childDiagramId?: string; // Linked nested subprocess diagram ID
  semantics: NodeSemantics;
  visual: NodeVisualState;
}

export interface EdgeSemantics {
  label: string;
  relationshipType: RelationshipType;
  direction: 'unidirectional' | 'bidirectional';
  condition: string;
  businessRule: string;
  dataTransferred: string;
  integrationMethod: string;
  frequency: string;
  cardinality: AssociationCardinality;
  notes: string;
  extensionData?: Record<string, unknown>;
}

export interface EdgeVisualOverrides {
  pathStyle?: EdgePathStyle;
  strokeStyle?: EdgeStrokeStyle;
  color?: string;
  animated?: boolean;
}

export interface BlueprintEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  targetHandle?: string;
  semantics: EdgeSemantics;
  visual?: EdgeVisualOverrides;
}

export interface Diagram {
  id: string;
  name: string;
  description: string;
  stateTag: 'current_state' | 'future_state' | 'working' | 'reference';
  parentDiagramId?: string;
  parentNodeId?: string;
  nodes: BlueprintNode[];
  edges: BlueprintEdge[];
  viewport?: { x: number; y: number; zoom: number };
  createdAt: string;
  updatedAt: string;
}

export type DiscoveryEntryType =
  | 'note'
  | 'requirement'
  | 'question'
  | 'decision'
  | 'pain_point';

export interface DiscoveryEntry {
  id: string;
  type: DiscoveryEntryType;
  title: string;
  content: string;
  resolved?: boolean;
  linkedDiagramId?: string;
  linkedNodeId?: string;
  extensionData?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface CustomElementDefinition {
  id: string;
  key: string;
  label: string;
  category: ElementCategory;
  iconKey: string;
  defaultSystem?: string;
  description?: string;
}

export interface ProjectMetadata {
  customerName: string;
  crmLicensingContext: string;
  industry: string;
  consultantName: string;
  businessModel?: string;
  locationsOrUnits?: string;
  architectureFocus?: 'current_state' | 'future_state' | 'both';
}

export interface Project {
  id: string;
  schemaVersion: typeof SCHEMA_VERSION;
  name: string;
  description: string;
  profile: CRMProfile;
  metadata: ProjectMetadata;
  diagrams: Record<string, Diagram>;
  diagramOrder: string[]; // Root & ordered diagram IDs
  activeDiagramId: string;
  discoveryNotebook: DiscoveryEntry[];
  customElements: CustomElementDefinition[];
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceExportBundle {
  schemaVersion: typeof SCHEMA_VERSION;
  exportedAt: string;
  application: 'RevOps Blueprint';
  project: Project;
}
