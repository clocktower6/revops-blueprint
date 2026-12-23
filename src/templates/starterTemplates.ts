import {
  BlueprintEdge,
  BlueprintNode,
  CRMProfile,
  ContainerKind,
  Diagram,
  DiscoveryEntry,
  ElementCategory,
  ImplementationStatus,
  Project,
  RelationshipType,
  SCHEMA_VERSION,
  TypeSpecificConfig,
} from '../types/schema';
import { createId } from '../utils/id';

export interface TemplateDefinition {
  id: string;
  name: string;
  profile: CRMProfile;
  summary: string;
  createProject: () => Project;
}

function makeNode(params: {
  id: string;
  name: string;
  elementType: string;
  category: ElementCategory;
  iconKey: string;
  x: number;
  y: number;
  status?: ImplementationStatus;
  system?: string;
  owner?: string;
  description?: string;
  requirements?: string;
  notes?: string;
  containerId?: string;
  childDiagramId?: string;
  questions?: string[];
  typeConfig?: TypeSpecificConfig;
  expanded?: boolean;
}): BlueprintNode {
  const now = new Date().toISOString();
  return {
    id: params.id,
    isContainer: false,
    containerId: params.containerId,
    childDiagramId: params.childDiagramId,
    semantics: {
      name: params.name,
      elementType: params.elementType,
      category: params.category,
      iconKey: params.iconKey,
      description: params.description || '',
      associatedSystem: params.system || '',
      businessObjective: '',
      owner: params.owner || '',
      businessRequirements: params.requirements || '',
      notes: params.notes || '',
      openQuestions: (params.questions || []).map((q, idx) => ({
        id: `${params.id}_q${idx + 1}`,
        question: q,
        resolved: false,
        createdAt: now,
      })),
      priority: 'medium',
      status: params.status || 'existing',
      typeConfig: params.typeConfig || {},
    },
    visual: {
      position: { x: params.x, y: params.y },
      expanded: Boolean(params.expanded),
    },
  };
}

function makeContainer(params: {
  id: string;
  name: string;
  kind: ContainerKind;
  x: number;
  y: number;
  width: number;
  height: number;
  system?: string;
  owner?: string;
  accentColor?: string;
  description?: string;
}): BlueprintNode {
  return {
    id: params.id,
    isContainer: true,
    semantics: {
      name: params.name,
      elementType: `${params.kind}_container`,
      category: 'container',
      iconKey: params.kind === 'system' ? 'box_select' : 'users',
      containerKind: params.kind,
      description: params.description || '',
      associatedSystem: params.system || params.name,
      businessObjective: '',
      owner: params.owner || '',
      businessRequirements: '',
      notes: '',
      openQuestions: [],
      priority: 'medium',
      status: 'existing',
      typeConfig: {},
    },
    visual: {
      position: { x: params.x, y: params.y },
      width: params.width,
      height: params.height,
      expanded: false,
      collapsed: false,
      accentColor: params.accentColor || '#F97316',
    },
  };
}

function makeEdge(params: {
  id: string;
  source: string;
  target: string;
  label?: string;
  type: RelationshipType;
  condition?: string;
  method?: string;
  frequency?: string;
  data?: string;
  direction?: 'unidirectional' | 'bidirectional';
  cardinality?: '1:1' | '1:many' | 'many:1' | 'many:many' | '';
}): BlueprintEdge {
  return {
    id: params.id,
    source: params.source,
    target: params.target,
    semantics: {
      label: params.label || '',
      relationshipType: params.type,
      direction: params.direction || (params.type === 'bidirectional_sync' ? 'bidirectional' : 'unidirectional'),
      condition: params.condition || '',
      businessRule: '',
      dataTransferred: params.data || '',
      integrationMethod: params.method || '',
      frequency: params.frequency || '',
      cardinality: params.cardinality || '',
      notes: '',
    },
  };
}

function makeNote(
  id: string,
  type: DiscoveryEntry['type'],
  title: string,
  content: string,
  linkedDiagramId?: string,
  linkedNodeId?: string
): DiscoveryEntry {
  const now = new Date().toISOString();
  return {
    id,
    type,
    title,
    content,
    resolved: false,
    linkedDiagramId,
    linkedNodeId,
    createdAt: now,
    updatedAt: now,
  };
}

// ---------------------------------------------------------------------------
// 1. HubSpot Inbound Lead Management (with Container + Nested Subprocess)
// ---------------------------------------------------------------------------
function buildHubSpotInboundTemplate(): Project {
  const now = new Date().toISOString();
  const rootId = 'diag_hs_inbound';
  const subId = 'diag_hs_qual_sub';

  const subDiagram: Diagram = {
    id: subId,
    name: 'Lead Qualification Subprocess',
    description: 'Detailed SDR verification, service fit check, decision-maker confirmation, and booking flow.',
    stateTag: 'future_state',
    parentDiagramId: rootId,
    parentNodeId: 'hs_qual_proc',
    createdAt: now,
    updatedAt: now,
    nodes: [
      makeNode({
        id: 'sub_verify',
        name: 'Verify Contact & Domain',
        elementType: 'process_step',
        category: 'business_process',
        iconKey: 'square_play',
        x: 60,
        y: 160,
        system: 'HubSpot',
        owner: 'SDR Team',
        status: 'proposed',
        description: 'Confirm corporate email, phone validity, and existing account match.',
        requirements: 'Auto-associate Contact to Company by domain; flag existing customers.',
      }),
      makeNode({
        id: 'sub_service_fit',
        name: 'Service & ICP Qualification',
        elementType: 'decision',
        category: 'business_process',
        iconKey: 'git_branch',
        x: 360,
        y: 160,
        system: 'HubSpot',
        owner: 'SDR Team',
        status: 'proposed',
        typeConfig: {
          condition: 'Company size >= 25 employees AND requested service in core catalog',
          outcomes: 'Qualified -> Confirm Decision Maker | Unqualified -> Nurture List',
          fallback: 'Route ambiguous leads to SDR Manager queue',
        },
      }),
      makeNode({
        id: 'sub_dm',
        name: 'Confirm Decision Maker',
        elementType: 'manual_task',
        category: 'business_process',
        iconKey: 'clipboard_check',
        x: 680,
        y: 70,
        system: 'HubSpot',
        owner: 'SDR Team',
        status: 'proposed',
        description: 'Discovery call or email check verifying authority, timeline, and budget range.',
      }),
      makeNode({
        id: 'sub_nurture',
        name: 'Marketing Nurture List',
        elementType: 'segment_list',
        category: 'crm',
        iconKey: 'list_filter',
        x: 680,
        y: 270,
        system: 'HubSpot',
        owner: 'Marketing Ops',
        status: 'existing',
      }),
      makeNode({
        id: 'sub_book',
        name: 'Book AE Discovery Meeting',
        elementType: 'external_app',
        category: 'systems_data',
        iconKey: 'clock',
        x: 980,
        y: 70,
        system: 'Calendly',
        owner: 'SDR / AE',
        status: 'proposed',
        requirements: 'Round-robin AE scheduling; automatically creates Deal in Stage 1.',
      }),
    ],
    edges: [
      makeEdge({ id: 'se1', source: 'sub_verify', target: 'sub_service_fit', label: 'Verified', type: 'process_transition' }),
      makeEdge({ id: 'se2', source: 'sub_service_fit', target: 'sub_dm', label: 'ICP Fit', type: 'conditional_branch', condition: 'ICP Score >= 60' }),
      makeEdge({ id: 'se3', source: 'sub_service_fit', target: 'sub_nurture', label: 'Not Ready / Out of ICP', type: 'conditional_branch' }),
      makeEdge({ id: 'se4', source: 'sub_dm', target: 'sub_book', label: 'SQL Confirmed', type: 'manual_handoff' }),
    ],
  };

  const rootDiagram: Diagram = {
    id: rootId,
    name: 'Inbound Lead Management (Future State)',
    description: 'Multi-channel lead capture into HubSpot with scoring, qualification subprocess, and deal creation.',
    stateTag: 'future_state',
    createdAt: now,
    updatedAt: now,
    nodes: [
      makeContainer({
        id: 'cnt_hubspot',
        name: 'HubSpot CRM Portal',
        kind: 'system',
        x: 340,
        y: 40,
        width: 960,
        height: 520,
        system: 'HubSpot',
        owner: 'RevOps',
        accentColor: '#F97316',
        description: 'Central CRM housing Contacts, Lifecycle Stages, Scoring Workflows, and Sales Pipeline.',
      }),
      makeNode({
        id: 'src_web',
        name: 'Website Organic & SEO',
        elementType: 'lead_source',
        category: 'systems_data',
        iconKey: 'globe',
        x: 40,
        y: 100,
        system: 'Website',
        owner: 'Marketing',
        status: 'existing',
      }),
      makeNode({
        id: 'src_ads',
        name: 'Paid Search & LinkedIn Ads',
        elementType: 'lead_source',
        category: 'systems_data',
        iconKey: 'megaphone',
        x: 40,
        y: 250,
        system: 'Ad Platforms',
        owner: 'Demand Gen',
        status: 'existing',
        questions: ['Are UTM parameters standardized across LinkedIn and Google Ads?'],
      }),
      makeNode({
        id: 'src_partner',
        name: 'Partner Referral Portal',
        elementType: 'partner',
        category: 'people',
        iconKey: 'handshake',
        x: 40,
        y: 400,
        system: 'Partner Form',
        owner: 'Partnerships',
        status: 'needs_modification',
      }),
      // Inside HubSpot Container
      makeNode({
        id: 'hs_form',
        name: 'HubSpot Demo Request Form',
        elementType: 'form',
        category: 'crm',
        iconKey: 'file_input',
        x: 36,
        y: 170,
        containerId: 'cnt_hubspot',
        system: 'HubSpot',
        owner: 'Marketing Ops',
        status: 'existing',
        description: 'Captures lead details and hidden UTM attribution fields.',
      }),
      makeNode({
        id: 'hs_contact',
        name: 'Contact & Lifecycle Stage',
        elementType: 'contact',
        category: 'crm',
        iconKey: 'user',
        x: 36,
        y: 340,
        containerId: 'cnt_hubspot',
        system: 'HubSpot',
        owner: 'RevOps',
        status: 'existing',
        typeConfig: {
          keyProperties: 'Email, Lifecycle Stage, Original Source, Lead Score, Lead Status',
          associations: '1:1 Primary Company, 1:Many Deals',
          sourceOfTruth: 'HubSpot CRM',
        },
      }),
      makeNode({
        id: 'hs_scoring',
        name: 'MQL Scoring & Routing Workflow',
        elementType: 'workflow',
        category: 'automation',
        iconKey: 'zap',
        x: 340,
        y: 110,
        containerId: 'cnt_hubspot',
        system: 'HubSpot',
        owner: 'RevOps',
        status: 'proposed',
        requirements: 'Score >= 50 sets Lifecycle = MQL, creates Lead object, assigns SDR via rotation.',
        typeConfig: {
          triggers: 'Form submitted OR HubSpot Score crosses 50',
          enrollmentCriteria: 'Lifecycle Stage is Subscriber or Lead; not existing customer',
          actions: 'Set Lifecycle = MQL; Rotate Owner; Send Slack Alert; Create SDR Task',
          exclusions: 'Internal test domains and competitors',
        },
        questions: ['Should high-intent Demo Requests bypass scoring threshold and route immediately?'],
      }),
      makeNode({
        id: 'hs_qual_proc',
        name: 'Lead Qualification Process',
        elementType: 'subprocess',
        category: 'business_process',
        iconKey: 'layers',
        x: 340,
        y: 320,
        containerId: 'cnt_hubspot',
        childDiagramId: subId,
        system: 'HubSpot',
        owner: 'SDR Team',
        status: 'proposed',
        description: 'Double-click or open subprocess to view step-by-step SDR qualification workflow.',
        requirements: '15-minute speed-to-lead SLA during business hours.',
      }),
      makeNode({
        id: 'hs_deal',
        name: 'New Business Deal',
        elementType: 'deal_opportunity',
        category: 'crm',
        iconKey: 'briefcase',
        x: 660,
        y: 220,
        containerId: 'cnt_hubspot',
        system: 'HubSpot',
        owner: 'Account Executives',
        status: 'proposed',
        description: 'Created upon confirmed AE discovery meeting in Sales Pipeline.',
        typeConfig: {
          keyProperties: 'Deal Name, Amount, Close Date, Deal Stage, Source Campaign',
          associations: 'Associated with Contact + Primary Company',
          sourceOfTruth: 'HubSpot CRM',
        },
      }),
      makeNode({
        id: 'ext_slack',
        name: 'Slack #inbound-leads Alert',
        elementType: 'notification',
        category: 'automation',
        iconKey: 'bell',
        x: 1370,
        y: 140,
        system: 'Slack',
        owner: 'Sales Leadership',
        status: 'proposed',
        description: 'Instant alert with contact link, source, and assigned SDR.',
      }),
    ],
    edges: [
      makeEdge({ id: 'e1', source: 'src_web', target: 'hs_form', label: 'Submission', type: 'data_flow', method: 'Native Embed', frequency: 'Real-time' }),
      makeEdge({ id: 'e2', source: 'src_ads', target: 'hs_form', label: 'UTM + Form', type: 'data_flow', method: 'Ad Sync / Form', frequency: 'Real-time' }),
      makeEdge({ id: 'e3', source: 'src_partner', target: 'hs_contact', label: 'Webhook Create', type: 'record_mutation', method: 'Webhook', frequency: 'Real-time' }),
      makeEdge({ id: 'e4', source: 'hs_form', target: 'hs_contact', label: 'Upsert Contact', type: 'record_mutation' }),
      makeEdge({ id: 'e5', source: 'hs_contact', target: 'hs_scoring', label: 'Enrolls', type: 'automation_trigger' }),
      makeEdge({ id: 'e6', source: 'hs_scoring', target: 'hs_qual_proc', label: 'MQL Assigned', type: 'process_transition' }),
      makeEdge({ id: 'e7', source: 'hs_scoring', target: 'ext_slack', label: 'Notify Team', type: 'notification', method: 'HubSpot Slack App', frequency: 'Real-time' }),
      makeEdge({ id: 'e8', source: 'hs_qual_proc', target: 'hs_deal', label: 'SQL -> Create Deal', type: 'record_mutation', condition: 'Meeting Booked' }),
    ],
  };

  return {
    id: createId('proj'),
    schemaVersion: SCHEMA_VERSION,
    name: 'HubSpot Inbound Lead Management',
    description: 'Reference HubSpot inbound architecture from multi-channel capture through SDR qualification and deal creation.',
    profile: 'hubspot',
    metadata: {
      customerName: 'Acme SaaS Corp (Template)',
      crmLicensingContext: 'HubSpot Marketing Hub Pro + Sales Hub Pro',
      industry: 'B2B SaaS',
      consultantName: 'RevOps Architect',
    },
    diagrams: {
      [rootId]: rootDiagram,
      [subId]: subDiagram,
    },
    diagramOrder: [rootId, subId],
    activeDiagramId: rootId,
    discoveryNotebook: [
      makeNote(
        'dn_1',
        'pain_point',
        'Slow Speed-to-Lead on Demo Requests',
        'SDRs currently check a shared inbox manually; average response time exceeds 4 hours.',
        rootId,
        'hs_scoring'
      ),
      makeNote(
        'dn_2',
        'requirement',
        'Strict Separation of Lifecycle Stage vs Lead Status',
        'Keep Lifecycle Stage for funnel milestones (MQL/SQL/Customer) and Lead Status for SDR working states.',
        rootId,
        'hs_contact'
      ),
      makeNote(
        'dn_3',
        'decision',
        'Create Deals Only After Discovery Meeting Booked',
        'Agreed with VP of Sales to avoid inflating pipeline with unqualified MQLs.',
        rootId,
        'hs_deal'
      ),
    ],
    customElements: [],
    createdAt: now,
    updatedAt: now,
  };
}

// ---------------------------------------------------------------------------
// 2. Multi-Location Lead Routing & Qualification
// ---------------------------------------------------------------------------
function buildMultiLocationTemplate(): Project {
  const now = new Date().toISOString();
  const rootId = 'diag_multiloc_main';

  const diagram: Diagram = {
    id: rootId,
    name: 'Multi-Location Lead Routing',
    description: 'Centralized intake, LeadConduit validation, zip-code territory routing, and SLA escalation.',
    stateTag: 'future_state',
    createdAt: now,
    updatedAt: now,
    nodes: [
      makeNode({
        id: 'ml_src_google',
        name: 'Google Local Services Ads',
        elementType: 'lead_source',
        category: 'systems_data',
        iconKey: 'megaphone',
        x: 40,
        y: 80,
        system: 'Google Ads',
        owner: 'Paid Media',
        status: 'existing',
      }),
      makeNode({
        id: 'ml_src_web',
        name: 'Location Finder Web Form',
        elementType: 'form',
        category: 'crm',
        iconKey: 'file_input',
        x: 40,
        y: 250,
        system: 'Website',
        owner: 'Marketing',
        status: 'existing',
      }),
      makeNode({
        id: 'ml_lc',
        name: 'LeadConduit Validation & Enrichment',
        elementType: 'middleware',
        category: 'systems_data',
        iconKey: 'network',
        x: 340,
        y: 160,
        system: 'LeadConduit',
        owner: 'RevOps',
        status: 'proposed',
        requirements: 'Deduplicate phone/email, validate US zip code, append Territory ID.',
        questions: ['How should out-of-service-area zip codes be handled?'],
      }),
      makeNode({
        id: 'ml_route_dec',
        name: 'Zip Code Territory Decision',
        elementType: 'decision',
        category: 'business_process',
        iconKey: 'git_branch',
        x: 640,
        y: 160,
        system: 'CRM',
        owner: 'RevOps',
        status: 'proposed',
        typeConfig: {
          condition: 'Match Postal Code against Territory lookup table',
          outcomes: 'Northeast Hub | Southeast Hub | Out-of-Area Waitlist',
          fallback: 'Assign to National Call Center queue',
        },
      }),
      makeContainer({
        id: 'cnt_ne',
        name: 'Northeast Region',
        kind: 'business_unit',
        x: 960,
        y: 30,
        width: 340,
        height: 220,
        accentColor: '#3B82F6',
        owner: 'NE Regional Director',
      }),
      makeNode({
        id: 'ml_ne_assign',
        name: 'NE Location Round-Robin',
        elementType: 'assignment_rule',
        category: 'automation',
        iconKey: 'user_cog',
        x: 36,
        y: 72,
        containerId: 'cnt_ne',
        system: 'CRM',
        owner: 'NE Sales Ops',
        status: 'proposed',
      }),
      makeContainer({
        id: 'cnt_se',
        name: 'Southeast Region',
        kind: 'business_unit',
        x: 960,
        y: 280,
        width: 340,
        height: 220,
        accentColor: '#10B981',
        owner: 'SE Regional Director',
      }),
      makeNode({
        id: 'ml_se_assign',
        name: 'SE Location Round-Robin',
        elementType: 'assignment_rule',
        category: 'automation',
        iconKey: 'user_cog',
        x: 36,
        y: 72,
        containerId: 'cnt_se',
        system: 'CRM',
        owner: 'SE Sales Ops',
        status: 'proposed',
      }),
      makeNode({
        id: 'ml_sla',
        name: '30-Min SLA Escalation',
        elementType: 'escalation',
        category: 'automation',
        iconKey: 'arrow_up_circle',
        x: 1360,
        y: 160,
        system: 'CRM',
        owner: 'Call Center Manager',
        status: 'proposed',
        description: 'Reassigns unworked lead to central call center if untouched after 30 minutes.',
      }),
    ],
    edges: [
      makeEdge({ id: 'mle1', source: 'ml_src_google', target: 'ml_lc', label: 'Webhook', type: 'data_flow', method: 'Webhook', frequency: 'Real-time' }),
      makeEdge({ id: 'mle2', source: 'ml_src_web', target: 'ml_lc', label: 'Form Post', type: 'data_flow', method: 'API', frequency: 'Real-time' }),
      makeEdge({ id: 'mle3', source: 'ml_lc', target: 'ml_route_dec', label: 'Enriched Lead', type: 'record_mutation' }),
      makeEdge({ id: 'mle4', source: 'ml_route_dec', target: 'ml_ne_assign', label: 'NE Zip Codes', type: 'conditional_branch' }),
      makeEdge({ id: 'mle5', source: 'ml_route_dec', target: 'ml_se_assign', label: 'SE Zip Codes', type: 'conditional_branch' }),
      makeEdge({ id: 'mle6', source: 'ml_ne_assign', target: 'ml_sla', label: 'No Activity > 30m', type: 'exception_fallback' }),
      makeEdge({ id: 'mle7', source: 'ml_se_assign', target: 'ml_sla', label: 'No Activity > 30m', type: 'exception_fallback' }),
    ],
  };

  return {
    id: createId('proj'),
    schemaVersion: SCHEMA_VERSION,
    name: 'Multi-Location Lead Routing & Qualification',
    description: 'Regional lead ingestion, zip-based routing, franchise ownership, and SLA escalation architecture.',
    profile: 'crm_agnostic',
    metadata: {
      customerName: 'Multi-Site Services Group (Template)',
      crmLicensingContext: 'Multi-location CRM + LeadConduit middleware',
      industry: 'Home & Regional Services',
      consultantName: 'RevOps Architect',
    },
    diagrams: { [rootId]: diagram },
    diagramOrder: [rootId],
    activeDiagramId: rootId,
    discoveryNotebook: [
      makeNote(
        'ml_n1',
        'question',
        'After-Hours Lead Escalation Rules',
        'Confirm whether the 30-minute SLA clock pauses outside 8am-6pm local location business hours.',
        rootId,
        'ml_sla'
      ),
    ],
    customElements: [],
    createdAt: now,
    updatedAt: now,
  };
}

// ---------------------------------------------------------------------------
// 3. B2B Sales Pipeline (Salesforce Profile)
// ---------------------------------------------------------------------------
function buildB2BSalesPipelineTemplate(): Project {
  const now = new Date().toISOString();
  const rootId = 'diag_b2b_sales';

  const diagram: Diagram = {
    id: rootId,
    name: 'B2B Enterprise Sales Pipeline',
    description: 'Structured Salesforce Opportunity stages, Deal Desk approval gate, CPQ proposal sync, and CS handoff.',
    stateTag: 'future_state',
    createdAt: now,
    updatedAt: now,
    nodes: [
      makeContainer({
        id: 'cnt_sf',
        name: 'Salesforce Sales Cloud — New Business Pipeline',
        kind: 'system',
        x: 40,
        y: 40,
        width: 1120,
        height: 410,
        accentColor: '#3B82F6',
        system: 'Salesforce',
        owner: 'Sales Operations',
      }),
      makeNode({
        id: 'sf_s1',
        name: '1. Discovery',
        elementType: 'pipeline_stage',
        category: 'crm',
        iconKey: 'step_forward',
        x: 36,
        y: 80,
        containerId: 'cnt_sf',
        system: 'Salesforce',
        owner: 'AE',
        status: 'existing',
        typeConfig: {
          entryCriteria: 'Qualified meeting completed with target account',
          exitCriteria: 'Pain points, stakeholders, and target timeline documented',
          requiredProperties: 'Next Step, Close Date, Primary Contact Role',
          probability: '15%',
        },
      }),
      makeNode({
        id: 'sf_s2',
        name: '2. Solution & Demo',
        elementType: 'pipeline_stage',
        category: 'crm',
        iconKey: 'step_forward',
        x: 320,
        y: 80,
        containerId: 'cnt_sf',
        system: 'Salesforce',
        owner: 'AE + SE',
        status: 'existing',
        typeConfig: {
          entryCriteria: 'Discovery validated; technical requirements captured',
          exitCriteria: 'Technical win confirmed by Solutions Engineer',
          requiredProperties: 'SE Assigned, Use Case Summary, Competitor',
          probability: '40%',
        },
      }),
      makeNode({
        id: 'sf_s3',
        name: '3. Proposal & Commercials',
        elementType: 'pipeline_stage',
        category: 'crm',
        iconKey: 'step_forward',
        x: 604,
        y: 80,
        containerId: 'cnt_sf',
        system: 'Salesforce',
        owner: 'AE',
        status: 'needs_modification',
        typeConfig: {
          entryCriteria: 'Mutual action plan agreed',
          exitCriteria: 'Quote delivered and redlines reviewed',
          requiredProperties: 'ARR Amount, Contract Term, Discount %',
          probability: '65%',
        },
      }),
      makeNode({
        id: 'sf_approval',
        name: 'Deal Desk Discount Approval',
        elementType: 'approval',
        category: 'business_process',
        iconKey: 'shield_check',
        x: 604,
        y: 255,
        containerId: 'cnt_sf',
        system: 'Salesforce',
        owner: 'Finance / Deal Desk',
        status: 'proposed',
        requirements: 'Required whenever discount > 15% or non-standard payment terms requested.',
        questions: ['Who is backup approver when VP Finance is OOO?'],
      }),
      makeNode({
        id: 'sf_won',
        name: '4. Closed Won',
        elementType: 'milestone',
        category: 'business_process',
        iconKey: 'flag',
        x: 860,
        y: 80,
        containerId: 'cnt_sf',
        system: 'Salesforce',
        owner: 'AE',
        status: 'existing',
      }),
      makeNode({
        id: 'sf_pandadoc',
        name: 'PandaDoc e-Signature',
        elementType: 'external_app',
        category: 'systems_data',
        iconKey: 'file_input',
        x: 644,
        y: 500,
        system: 'PandaDoc',
        owner: 'Sales Ops',
        status: 'proposed',
      }),
      makeNode({
        id: 'sf_cs_handoff',
        name: 'Customer Success Onboarding',
        elementType: 'team',
        category: 'people',
        iconKey: 'users',
        x: 1230,
        y: 120,
        system: 'Salesforce',
        owner: 'CS Leadership',
        status: 'proposed',
        description: 'Receives automated handoff brief and onboarding Case upon Closed Won.',
      }),
    ],
    edges: [
      makeEdge({ id: 'sfe1', source: 'sf_s1', target: 'sf_s2', label: 'Qualified', type: 'process_transition' }),
      makeEdge({ id: 'sfe2', source: 'sf_s2', target: 'sf_s3', label: 'Tech Win', type: 'process_transition' }),
      makeEdge({ id: 'sfe3', source: 'sf_s3', target: 'sf_approval', label: 'Discount > 15%', type: 'conditional_branch', condition: 'DiscountPct > 15' }),
      makeEdge({ id: 'sfe4', source: 'sf_approval', target: 'sf_s3', label: 'Approved', type: 'process_transition' }),
      makeEdge({ id: 'sfe5', source: 'sf_s3', target: 'sf_pandadoc', label: 'Sync Quote & Status', type: 'bidirectional_sync', method: 'Native Integration', frequency: 'Real-time' }),
      makeEdge({ id: 'sfe6', source: 'sf_s3', target: 'sf_won', label: 'Signed Order Form', type: 'process_transition' }),
      makeEdge({ id: 'sfe7', source: 'sf_won', target: 'sf_cs_handoff', label: 'Trigger Handoff Flow', type: 'automation_trigger' }),
    ],
  };

  return {
    id: createId('proj'),
    schemaVersion: SCHEMA_VERSION,
    name: 'B2B Sales Pipeline',
    description: 'Enterprise Salesforce opportunity lifecycle with governance gates and e-signature sync.',
    profile: 'salesforce',
    metadata: {
      customerName: 'Enterprise B2B Co (Template)',
      crmLicensingContext: 'Salesforce Enterprise Edition + PandaDoc',
      industry: 'Enterprise Software',
      consultantName: 'RevOps Architect',
    },
    diagrams: { [rootId]: diagram },
    diagramOrder: [rootId],
    activeDiagramId: rootId,
    discoveryNotebook: [
      makeNote(
        'sf_n1',
        'requirement',
        'Enforce Exit Criteria with Validation Rules',
        'Block stage progression if required fields for the prior stage are blank.',
        rootId,
        'sf_s2'
      ),
    ],
    customElements: [],
    createdAt: now,
    updatedAt: now,
  };
}

// ---------------------------------------------------------------------------
// 4. Customer Onboarding
// ---------------------------------------------------------------------------
function buildCustomerOnboardingTemplate(): Project {
  const now = new Date().toISOString();
  const rootId = 'diag_onboarding';

  const diagram: Diagram = {
    id: rootId,
    name: 'Customer Onboarding Architecture',
    description: 'Post-sale handoff from Closed Won through provisioning, kickoff, invoicing, and go-live.',
    stateTag: 'future_state',
    createdAt: now,
    updatedAt: now,
    nodes: [
      makeNode({
        id: 'ob_trigger',
        name: 'Deal Closed Won Trigger',
        elementType: 'enrollment_trigger',
        category: 'automation',
        iconKey: 'radio',
        x: 40,
        y: 190,
        system: 'HubSpot',
        owner: 'RevOps',
        status: 'proposed',
      }),
      makeContainer({
        id: 'cnt_ob',
        name: 'HubSpot Service Hub — Onboarding',
        kind: 'system',
        x: 340,
        y: 40,
        width: 650,
        height: 410,
        accentColor: '#10B981',
        system: 'HubSpot',
        owner: 'Customer Success',
      }),
      makeNode({
        id: 'ob_ticket',
        name: 'Create Onboarding Ticket',
        elementType: 'ticket_case',
        category: 'crm',
        iconKey: 'ticket',
        x: 36,
        y: 80,
        containerId: 'cnt_ob',
        system: 'HubSpot',
        owner: 'CSM',
        status: 'proposed',
        description: 'Tracks onboarding stages: Kickoff -> Configuration -> Training -> Live.',
      }),
      makeNode({
        id: 'ob_welcome',
        name: 'Automated Welcome & Intake Form',
        elementType: 'communication',
        category: 'automation',
        iconKey: 'mail',
        x: 36,
        y: 250,
        containerId: 'cnt_ob',
        system: 'HubSpot',
        owner: 'CS Ops',
        status: 'proposed',
      }),
      makeNode({
        id: 'ob_kickoff',
        name: 'Kickoff Call & Success Plan',
        elementType: 'manual_task',
        category: 'business_process',
        iconKey: 'clipboard_check',
        x: 350,
        y: 80,
        containerId: 'cnt_ob',
        system: 'HubSpot',
        owner: 'CSM',
        status: 'existing',
      }),
      makeNode({
        id: 'ob_golive',
        name: 'Customer Go-Live Milestone',
        elementType: 'milestone',
        category: 'business_process',
        iconKey: 'flag',
        x: 350,
        y: 250,
        containerId: 'cnt_ob',
        system: 'HubSpot',
        owner: 'CSM',
        status: 'proposed',
        requirements: 'Update Company Lifecycle = Active Customer; trigger 30-day NPS survey.',
      }),
      makeNode({
        id: 'ob_qb',
        name: 'QuickBooks Invoice Generation',
        elementType: 'external_app',
        category: 'systems_data',
        iconKey: 'app_window',
        x: 1060,
        y: 100,
        system: 'QuickBooks',
        owner: 'Finance',
        status: 'needs_clarification',
        questions: ['Should invoices auto-send or remain as Draft in QuickBooks for Finance review?'],
      }),
      makeNode({
        id: 'ob_slack',
        name: 'Create Customer Slack Channel',
        elementType: 'automated_action',
        category: 'automation',
        iconKey: 'cog',
        x: 1060,
        y: 270,
        system: 'Slack',
        owner: 'CS Ops',
        status: 'proposed',
      }),
    ],
    edges: [
      makeEdge({ id: 'obe1', source: 'ob_trigger', target: 'ob_ticket', label: 'Create Ticket', type: 'record_mutation' }),
      makeEdge({ id: 'obe2', source: 'ob_trigger', target: 'ob_welcome', label: 'Send Welcome', type: 'automation_trigger' }),
      makeEdge({ id: 'obe3', source: 'ob_ticket', target: 'ob_kickoff', label: 'CSM Assigned', type: 'manual_handoff' }),
      makeEdge({ id: 'obe4', source: 'ob_kickoff', target: 'ob_golive', label: 'Config Approved', type: 'process_transition' }),
      makeEdge({ id: 'obe5', source: 'ob_ticket', target: 'ob_qb', label: 'Sync Billing Details', type: 'data_flow', method: 'Zapier / API', frequency: 'Event-driven' }),
      makeEdge({ id: 'obe6', source: 'ob_ticket', target: 'ob_slack', label: 'Provision Channel', type: 'automation_trigger', method: 'Webhook' }),
    ],
  };

  return {
    id: createId('proj'),
    schemaVersion: SCHEMA_VERSION,
    name: 'Customer Onboarding',
    description: 'Automated post-sale handoff connecting CRM onboarding tickets, Finance billing, and Slack.',
    profile: 'hubspot',
    metadata: {
      customerName: 'ScaleUp Services (Template)',
      crmLicensingContext: 'HubSpot Sales Hub Pro + Service Hub Pro + QuickBooks Online',
      industry: 'B2B Services',
      consultantName: 'RevOps Architect',
    },
    diagrams: { [rootId]: diagram },
    diagramOrder: [rootId],
    activeDiagramId: rootId,
    discoveryNotebook: [
      makeNote(
        'ob_n1',
        'pain_point',
        'Sales-to-CS Context Loss',
        'CSMs currently re-ask discovery questions because AE notes are scattered across emails.',
        rootId,
        'ob_ticket'
      ),
    ],
    customElements: [],
    createdAt: now,
    updatedAt: now,
  };
}

// ---------------------------------------------------------------------------
// 5. CRM Systems & Integration Architecture
// ---------------------------------------------------------------------------
function buildSystemsIntegrationTemplate(): Project {
  const now = new Date().toISOString();
  const rootId = 'diag_sys_arch';

  const diagram: Diagram = {
    id: rootId,
    name: 'CRM Systems & Integration Landscape',
    description: 'High-level systems topology showing source-of-truth ownership, middleware, ERP sync, and BI reporting.',
    stateTag: 'current_state',
    createdAt: now,
    updatedAt: now,
    nodes: [
      makeNode({
        id: 'sys_web',
        name: 'Public Website & App',
        elementType: 'website',
        category: 'systems_data',
        iconKey: 'globe',
        x: 40,
        y: 120,
        system: 'Web Platform',
        owner: 'Marketing / Product',
        status: 'existing',
      }),
      makeNode({
        id: 'sys_marketo',
        name: 'Marketing Automation',
        elementType: 'external_app',
        category: 'systems_data',
        iconKey: 'megaphone',
        x: 40,
        y: 300,
        system: 'Marketo',
        owner: 'Marketing Ops',
        status: 'existing',
      }),
      makeContainer({
        id: 'cnt_crm_core',
        name: 'Core CRM Platform (System of Record)',
        kind: 'system',
        x: 370,
        y: 40,
        width: 360,
        height: 440,
        accentColor: '#F97316',
        system: 'CRM',
        owner: 'RevOps',
      }),
      makeNode({
        id: 'sys_accounts',
        name: 'Accounts & Contacts',
        elementType: 'company_account',
        category: 'crm',
        iconKey: 'building',
        x: 44,
        y: 78,
        containerId: 'cnt_crm_core',
        system: 'CRM',
        owner: 'RevOps',
        status: 'existing',
        typeConfig: {
          sourceOfTruth: 'CRM (mastered for commercial fields)',
          associations: '1:Many Contacts, 1:Many Deals',
        },
      }),
      makeNode({
        id: 'sys_opps',
        name: 'Deals & Subscriptions',
        elementType: 'deal_opportunity',
        category: 'crm',
        iconKey: 'briefcase',
        x: 44,
        y: 205,
        containerId: 'cnt_crm_core',
        system: 'CRM',
        owner: 'Sales Ops',
        status: 'existing',
      }),
      makeNode({
        id: 'sys_tickets',
        name: 'Support Cases / Tickets',
        elementType: 'ticket_case',
        category: 'crm',
        iconKey: 'ticket',
        x: 44,
        y: 330,
        containerId: 'cnt_crm_core',
        system: 'CRM',
        owner: 'Support Ops',
        status: 'needs_modification',
      }),
      makeNode({
        id: 'sys_ipaas',
        name: 'Make / Workato Middleware',
        elementType: 'middleware',
        category: 'systems_data',
        iconKey: 'network',
        x: 820,
        y: 140,
        system: 'Make',
        owner: 'RevOps Engineering',
        status: 'proposed',
        requirements: 'Retry queue, dead-letter alerts, and idempotent upsert keys.',
      }),
      makeNode({
        id: 'sys_erp',
        name: 'ERP & Billing (QuickBooks)',
        elementType: 'external_app',
        category: 'systems_data',
        iconKey: 'app_window',
        x: 1150,
        y: 140,
        system: 'QuickBooks',
        owner: 'Finance',
        status: 'existing',
        typeConfig: {
          purpose: 'Financial ledger, invoicing, AR/AP, revenue recognition',
          dataOwnership: 'Source of truth for Invoice Status and Paid Dates',
          integrationRequirements: 'Sync Closed Won Deals -> Draft Invoice; return Paid Status',
        },
      }),
      makeNode({
        id: 'sys_dw',
        name: 'Snowflake & Executive BI',
        elementType: 'reporting_system',
        category: 'systems_data',
        iconKey: 'bar_chart',
        x: 820,
        y: 340,
        system: 'Snowflake',
        owner: 'Data Team',
        status: 'existing',
        description: 'Hourly ELT sync combining CRM pipeline, product telemetry, and ERP revenue.',
      }),
    ],
    edges: [
      makeEdge({ id: 'sae1', source: 'sys_web', target: 'sys_accounts', label: 'Signup Webhook', type: 'data_flow', method: 'Webhook', frequency: 'Real-time' }),
      makeEdge({ id: 'sae2', source: 'sys_marketo', target: 'sys_accounts', label: 'Lead & Campaign Sync', type: 'bidirectional_sync', method: 'Native Connector', frequency: 'Every 5 min' }),
      makeEdge({ id: 'sae3', source: 'sys_accounts', target: 'sys_opps', label: '1:Many', type: 'crm_association', cardinality: '1:many' }),
      makeEdge({ id: 'sae4', source: 'sys_opps', target: 'sys_ipaas', label: 'Closed Won Event', type: 'automation_trigger', method: 'Webhook', frequency: 'Real-time' }),
      makeEdge({ id: 'sae5', source: 'sys_ipaas', target: 'sys_erp', label: 'Customer & Invoice Sync', type: 'bidirectional_sync', method: 'REST API', frequency: 'Real-time + Hourly Reconciliation' }),
      makeEdge({ id: 'sae6', source: 'cnt_crm_core', target: 'sys_dw', label: 'Fivetran ELT', type: 'data_flow', method: 'Bulk API', frequency: 'Hourly' }),
      makeEdge({ id: 'sae7', source: 'sys_erp', target: 'sys_dw', label: 'GL & Invoices', type: 'data_flow', method: 'ELT Connector', frequency: 'Daily' }),
    ],
  };

  return {
    id: createId('proj'),
    schemaVersion: SCHEMA_VERSION,
    name: 'CRM Systems & Integration Architecture',
    description: 'Cross-system data flow, middleware orchestration, ERP synchronization, and BI warehouse architecture.',
    profile: 'crm_agnostic',
    metadata: {
      customerName: 'Mid-Market Tech Stack (Template)',
      crmLicensingContext: 'CRM + Marketo + QuickBooks + Snowflake',
      industry: 'Technology',
      consultantName: 'Solutions Architect',
    },
    diagrams: { [rootId]: diagram },
    diagramOrder: [rootId],
    activeDiagramId: rootId,
    discoveryNotebook: [
      makeNote(
        'sa_n1',
        'decision',
        'CRM Owns Commercial Account Data; ERP Owns Billing Status',
        'Prevent circular sync loops by enforcing field-level write ownership in middleware.',
        rootId,
        'sys_ipaas'
      ),
    ],
    customElements: [],
    createdAt: now,
    updatedAt: now,
  };
}

export const STARTER_TEMPLATES: TemplateDefinition[] = [
  {
    id: 'tpl_hubspot_inbound',
    name: 'HubSpot Inbound Lead Management',
    profile: 'hubspot',
    summary: 'Multi-channel lead capture into HubSpot container with MQL scoring, nested Lead Qualification subprocess, and deal creation.',
    createProject: buildHubSpotInboundTemplate,
  },
  {
    id: 'tpl_multi_location',
    name: 'Multi-Location Lead Routing & Qualification',
    profile: 'crm_agnostic',
    summary: 'LeadConduit enrichment, zip-code territory branching, regional containers, round-robin assignment, and 30-min SLA escalation.',
    createProject: buildMultiLocationTemplate,
  },
  {
    id: 'tpl_b2b_sales',
    name: 'B2B Sales Pipeline',
    profile: 'salesforce',
    summary: 'Salesforce Opportunity stages with exit criteria, Deal Desk discount approval gate, PandaDoc sync, and CS handoff.',
    createProject: buildB2BSalesPipelineTemplate,
  },
  {
    id: 'tpl_customer_onboarding',
    name: 'Customer Onboarding',
    profile: 'hubspot',
    summary: 'Closed Won automation creating HubSpot onboarding tickets, welcome intake, QuickBooks invoicing, and customer Slack channels.',
    createProject: buildCustomerOnboardingTemplate,
  },
  {
    id: 'tpl_systems_integration',
    name: 'CRM Systems & Integration Architecture',
    profile: 'crm_agnostic',
    summary: 'Enterprise systems topology connecting Web, Marketo, Core CRM, Middleware, QuickBooks ERP, and Snowflake BI.',
    createProject: buildSystemsIntegrationTemplate,
  },
];

export function createBlankProject(name: string, profile: CRMProfile): Project {
  const now = new Date().toISOString();
  const rootId = createId('diag');
  return {
    id: createId('proj'),
    schemaVersion: SCHEMA_VERSION,
    name: name.trim() || 'Untitled RevOps Blueprint',
    description: '',
    profile,
    metadata: {
      customerName: '',
      crmLicensingContext: '',
      industry: '',
      consultantName: '',
    },
    diagrams: {
      [rootId]: {
        id: rootId,
        name: 'Current State Architecture',
        description: '',
        stateTag: 'current_state',
        nodes: [],
        edges: [],
        createdAt: now,
        updatedAt: now,
      },
    },
    diagramOrder: [rootId],
    activeDiagramId: rootId,
    discoveryNotebook: [],
    customElements: [],
    createdAt: now,
    updatedAt: now,
  };
}
