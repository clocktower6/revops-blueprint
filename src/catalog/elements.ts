import {
  CRMProfile,
  ContainerKind,
  ElementCategory,
  ImplementationStatus,
  RelationshipType,
  EdgePathStyle,
  EdgeStrokeStyle,
} from '../types/schema';

export interface CatalogElement {
  key: string;
  label: string;
  category: ElementCategory;
  iconKey: string;
  common?: boolean;
  presetApp?: string;
  defaultSystem?: string;
  isContainer?: boolean;
  containerKind?: ContainerKind;
  description: string;
  profileLabels?: Partial<Record<CRMProfile, string>>;
}

export const CATEGORY_META: Record<
  ElementCategory,
  { label: string; accent: string; badgeBg: string; border: string }
> = {
  business_process: {
    label: 'Business Processes',
    accent: '#F97316',
    badgeBg: 'bg-orange-500/10 text-orange-600 dark:text-orange-400',
    border: '#F97316',
  },
  crm: {
    label: 'CRM',
    accent: '#3B82F6',
    badgeBg: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
    border: '#3B82F6',
  },
  automation: {
    label: 'Automation',
    accent: '#A855F7',
    badgeBg: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
    border: '#A855F7',
  },
  systems_data: {
    label: 'Systems & Data',
    accent: '#10B981',
    badgeBg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    border: '#10B981',
  },
  people: {
    label: 'People',
    accent: '#EC4899',
    badgeBg: 'bg-pink-500/10 text-pink-600 dark:text-pink-400',
    border: '#EC4899',
  },
  container: {
    label: 'Containers & Groups',
    accent: '#64748B',
    badgeBg: 'bg-slate-500/10 text-slate-600 dark:text-slate-300',
    border: '#64748B',
  },
  custom: {
    label: 'Custom Elements',
    accent: '#14B8A6',
    badgeBg: 'bg-teal-500/10 text-teal-600 dark:text-teal-400',
    border: '#14B8A6',
  },
};

export const STATUS_META: Record<
  ImplementationStatus,
  { label: string; dotColor: string; pillClass: string }
> = {
  existing: {
    label: 'Existing',
    dotColor: '#64748B',
    pillClass: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
  },
  proposed: {
    label: 'Proposed',
    dotColor: '#F97316',
    pillClass: 'bg-orange-500/15 text-orange-600 dark:text-orange-400',
  },
  needs_modification: {
    label: 'Needs Modification',
    dotColor: '#EAB308',
    pillClass: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  },
  needs_clarification: {
    label: 'Needs Clarification',
    dotColor: '#EF4444',
    pillClass: 'bg-red-500/15 text-red-600 dark:text-red-400',
  },
  approved: {
    label: 'Approved',
    dotColor: '#3B82F6',
    pillClass: 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
  },
  implemented: {
    label: 'Implemented',
    dotColor: '#10B981',
    pillClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  },
  deprecated: {
    label: 'Deprecated',
    dotColor: '#6B7280',
    pillClass: 'bg-zinc-500/15 text-zinc-500 line-through',
  },
};

export const RELATIONSHIP_META: Record<
  RelationshipType,
  {
    label: string;
    defaultPath: EdgePathStyle;
    defaultStroke: EdgeStrokeStyle;
    defaultColor: string;
    defaultAnimated: boolean;
    defaultBidirectional?: boolean;
    supportsCardinality?: boolean;
  }
> = {
  process_transition: {
    label: 'Process Transition',
    defaultPath: 'smoothstep',
    defaultStroke: 'solid',
    defaultColor: '#64748B',
    defaultAnimated: false,
  },
  conditional_branch: {
    label: 'Conditional Branch',
    defaultPath: 'smoothstep',
    defaultStroke: 'dashed',
    defaultColor: '#F97316',
    defaultAnimated: false,
  },
  data_flow: {
    label: 'Data Flow',
    defaultPath: 'bezier',
    defaultStroke: 'solid',
    defaultColor: '#10B981',
    defaultAnimated: true,
  },
  bidirectional_sync: {
    label: 'Bidirectional Sync',
    defaultPath: 'bezier',
    defaultStroke: 'solid',
    defaultColor: '#0EA5E9',
    defaultAnimated: true,
    defaultBidirectional: true,
  },
  crm_association: {
    label: 'CRM Association',
    defaultPath: 'straight',
    defaultStroke: 'dotted',
    defaultColor: '#3B82F6',
    defaultAnimated: false,
    supportsCardinality: true,
  },
  automation_trigger: {
    label: 'Automation Trigger',
    defaultPath: 'smoothstep',
    defaultStroke: 'solid',
    defaultColor: '#A855F7',
    defaultAnimated: true,
  },
  record_mutation: {
    label: 'Record Create / Update',
    defaultPath: 'smoothstep',
    defaultStroke: 'solid',
    defaultColor: '#2563EB',
    defaultAnimated: false,
  },
  manual_handoff: {
    label: 'Manual Handoff',
    defaultPath: 'smoothstep',
    defaultStroke: 'dashed',
    defaultColor: '#EC4899',
    defaultAnimated: false,
  },
  dependency: {
    label: 'Dependency',
    defaultPath: 'straight',
    defaultStroke: 'dotted',
    defaultColor: '#94A3B8',
    defaultAnimated: false,
  },
  notification: {
    label: 'Notification',
    defaultPath: 'bezier',
    defaultStroke: 'dashed',
    defaultColor: '#EAB308',
    defaultAnimated: false,
  },
  exception_fallback: {
    label: 'Exception / Fallback',
    defaultPath: 'smoothstep',
    defaultStroke: 'dashed',
    defaultColor: '#EF4444',
    defaultAnimated: false,
  },
};

export const PROFILE_META: Record<
  CRMProfile,
  { label: string; shortLabel: string; description: string }
> = {
  hubspot: {
    label: 'HubSpot',
    shortLabel: 'HubSpot',
    description:
      'Distinguishes Contacts, Companies, Deals, Tickets, Leads, Custom Objects, Lifecycle Stages, Pipeline Stages, and Workflows.',
  },
  salesforce: {
    label: 'Salesforce',
    shortLabel: 'Salesforce',
    description:
      'Uses Salesforce terminology: Accounts, Contacts, Leads, Opportunities, Cases, Flows, Assignment Rules, and Territories.',
  },
  crm_agnostic: {
    label: 'CRM-Agnostic',
    shortLabel: 'CRM-Agnostic',
    description:
      'Platform-neutral revenue operations vocabulary suitable for discovery before CRM selection or multi-CRM environments.',
  },
  custom: {
    label: 'Custom Profile',
    shortLabel: 'Custom',
    description: 'Flexible architecture profile tailored to custom stacks and bespoke terminology.',
  },
};

export const CORE_ELEMENTS: CatalogElement[] = [
  // --- Business Processes (10) ---
  {
    key: 'process',
    label: 'Process',
    category: 'business_process',
    iconKey: 'workflow',
    common: true,
    description: 'End-to-end or bounded operational process',
  },
  {
    key: 'process_step',
    label: 'Process Step',
    category: 'business_process',
    iconKey: 'square_play',
    common: true,
    description: 'Discrete operational action or step',
  },
  {
    key: 'decision',
    label: 'Decision',
    category: 'business_process',
    iconKey: 'git_branch',
    common: true,
    description: 'Branching business logic or qualification gate',
  },
  {
    key: 'start_end',
    label: 'Start / End',
    category: 'business_process',
    iconKey: 'circle_dot',
    description: 'Entry or termination event for a process',
  },
  {
    key: 'milestone',
    label: 'Milestone',
    category: 'business_process',
    iconKey: 'flag',
    description: 'Key revenue or operational checkpoint',
  },
  {
    key: 'manual_task',
    label: 'Manual Task',
    category: 'business_process',
    iconKey: 'clipboard_check',
    description: 'Human-executed task or follow-up',
  },
  {
    key: 'approval',
    label: 'Approval',
    category: 'business_process',
    iconKey: 'shield_check',
    description: 'Formal sign-off or deal desk review',
  },
  {
    key: 'delay',
    label: 'Delay / Wait',
    category: 'business_process',
    iconKey: 'clock',
    description: 'Time-based or event-based wait period',
  },
  {
    key: 'exception',
    label: 'Exception',
    category: 'business_process',
    iconKey: 'alert_triangle',
    description: 'Error handling, SLA breach, or fallback path',
  },
  {
    key: 'subprocess',
    label: 'Subprocess',
    category: 'business_process',
    iconKey: 'layers',
    common: true,
    description: 'Process node that drills into a nested child diagram',
  },

  // --- CRM (13) ---
  {
    key: 'crm_platform',
    label: 'CRM Platform',
    category: 'crm',
    iconKey: 'database',
    profileLabels: { hubspot: 'HubSpot Portal', salesforce: 'Salesforce Org' },
    description: 'Core CRM platform instance',
  },
  {
    key: 'crm_object',
    label: 'CRM Object',
    category: 'crm',
    iconKey: 'box',
    description: 'Generic or standard CRM record object',
  },
  {
    key: 'contact',
    label: 'Contact',
    category: 'crm',
    iconKey: 'user',
    common: true,
    description: 'Individual person record in the CRM',
  },
  {
    key: 'company_account',
    label: 'Company / Account',
    category: 'crm',
    iconKey: 'building',
    common: true,
    profileLabels: { hubspot: 'Company', salesforce: 'Account' },
    description: 'Organization or account record',
  },
  {
    key: 'deal_opportunity',
    label: 'Deal / Opportunity',
    category: 'crm',
    iconKey: 'briefcase',
    common: true,
    profileLabels: { hubspot: 'Deal', salesforce: 'Opportunity' },
    description: 'Revenue transaction tracked through a pipeline',
  },
  {
    key: 'ticket_case',
    label: 'Ticket / Case',
    category: 'crm',
    iconKey: 'ticket',
    profileLabels: { hubspot: 'Ticket', salesforce: 'Case' },
    description: 'Support, service, or onboarding request record',
  },
  {
    key: 'lead',
    label: 'Lead',
    category: 'crm',
    iconKey: 'user_plus',
    profileLabels: { hubspot: 'Lead (Prospecting Object)', salesforce: 'Lead' },
    description: 'Prospective buyer undergoing qualification',
  },
  {
    key: 'custom_object',
    label: 'Custom Object',
    category: 'crm',
    iconKey: 'cubes',
    description: 'Bespoke CRM object (e.g., Location, Subscription, Asset)',
  },
  {
    key: 'lifecycle_stage',
    label: 'Lifecycle Stage',
    category: 'crm',
    iconKey: 'milestone',
    profileLabels: { hubspot: 'Lifecycle Stage', salesforce: 'Lead / Account Status' },
    description: 'Buyer journey milestone (e.g., MQL, SQL, Customer)',
  },
  {
    key: 'pipeline',
    label: 'Pipeline',
    category: 'crm',
    iconKey: 'kanban',
    profileLabels: { hubspot: 'Pipeline', salesforce: 'Sales Process / Path' },
    description: 'Structured stage sequence for deals or tickets',
  },
  {
    key: 'pipeline_stage',
    label: 'Pipeline Stage',
    category: 'crm',
    iconKey: 'step_forward',
    profileLabels: { hubspot: 'Deal / Ticket Stage', salesforce: 'Opportunity Stage' },
    description: 'Individual stage with entry/exit criteria',
  },
  {
    key: 'form',
    label: 'Form',
    category: 'crm',
    iconKey: 'file_input',
    common: true,
    description: 'Inbound capture form creating or updating records',
  },
  {
    key: 'segment_list',
    label: 'Segment / List',
    category: 'crm',
    iconKey: 'list_filter',
    profileLabels: { hubspot: 'Active / Static List', salesforce: 'Campaign / List View' },
    description: 'Filtered audience or operational record segment',
  },

  // --- Automation (9) ---
  {
    key: 'workflow',
    label: 'Workflow',
    category: 'automation',
    iconKey: 'zap',
    common: true,
    profileLabels: { hubspot: 'HubSpot Workflow', salesforce: 'Salesforce Flow' },
    description: 'Automated sequence of triggers, branches, and actions',
  },
  {
    key: 'enrollment_trigger',
    label: 'Enrollment Trigger',
    category: 'automation',
    iconKey: 'radio',
    description: 'Criteria or event initiating automation',
  },
  {
    key: 'condition',
    label: 'Condition / Branch',
    category: 'automation',
    iconKey: 'split',
    description: 'If/then evaluation inside an automation',
  },
  {
    key: 'automated_action',
    label: 'Automated Action',
    category: 'automation',
    iconKey: 'cog',
    description: 'System update, property copy, or record creation',
  },
  {
    key: 'assignment_rule',
    label: 'Assignment Rule',
    category: 'automation',
    iconKey: 'user_cog',
    description: 'Lead/deal ownership rotation or territory routing',
  },
  {
    key: 'notification',
    label: 'Notification',
    category: 'automation',
    iconKey: 'bell',
    description: 'Internal alert via Slack, email, or in-app',
  },
  {
    key: 'communication',
    label: 'Communication',
    category: 'automation',
    iconKey: 'mail',
    description: 'Automated email, SMS, or customer message',
  },
  {
    key: 'lead_scoring',
    label: 'Lead Scoring',
    category: 'automation',
    iconKey: 'gauge',
    description: 'Fit and engagement scoring model',
  },
  {
    key: 'escalation',
    label: 'Escalation',
    category: 'automation',
    iconKey: 'arrow_up_circle',
    description: 'SLA breach reassignment or management alert',
  },

  // --- Systems & Data (9) ---
  {
    key: 'external_app',
    label: 'External Application',
    category: 'systems_data',
    iconKey: 'app_window',
    common: true,
    description: 'Third-party SaaS or internal business platform',
  },
  {
    key: 'database',
    label: 'Database / Warehouse',
    category: 'systems_data',
    iconKey: 'hard_drive',
    description: 'Operational database or cloud data warehouse',
  },
  {
    key: 'website',
    label: 'Website',
    category: 'systems_data',
    iconKey: 'globe',
    description: 'Public site, landing page, or customer portal',
  },
  {
    key: 'lead_source',
    label: 'Lead Source',
    category: 'systems_data',
    iconKey: 'megaphone',
    common: true,
    description: 'Inbound acquisition channel (Ads, SEO, Referral, Events)',
  },
  {
    key: 'api',
    label: 'API',
    category: 'systems_data',
    iconKey: 'code',
    description: 'REST/GraphQL API endpoint or custom integration',
  },
  {
    key: 'webhook',
    label: 'Webhook',
    category: 'systems_data',
    iconKey: 'webhook',
    description: 'Event-driven HTTP push payload',
  },
  {
    key: 'middleware',
    label: 'Middleware / iPaaS',
    category: 'systems_data',
    iconKey: 'network',
    description: 'Integration layer (Zapier, Make, Workato, LeadConduit)',
  },
  {
    key: 'data_sync',
    label: 'Data Sync',
    category: 'systems_data',
    iconKey: 'refresh_cw',
    description: 'Scheduled or real-time synchronization job',
  },
  {
    key: 'reporting_system',
    label: 'Reporting / BI',
    category: 'systems_data',
    iconKey: 'bar_chart',
    description: 'Analytics dashboard, attribution, or BI suite',
  },

  // --- People (8) ---
  {
    key: 'person',
    label: 'Person / Role',
    category: 'people',
    iconKey: 'user_circle',
    description: 'Individual stakeholder or role',
  },
  {
    key: 'team',
    label: 'Team',
    category: 'people',
    iconKey: 'users',
    common: true,
    description: 'Functional team (SDRs, AEs, CS, RevOps)',
  },
  {
    key: 'department',
    label: 'Department',
    category: 'people',
    iconKey: 'landmark',
    description: 'Organizational department (Sales, Marketing, Finance)',
  },
  {
    key: 'business_unit',
    label: 'Business Unit',
    category: 'people',
    iconKey: 'building_2',
    description: 'Division, brand, or regional business unit',
  },
  {
    key: 'territory',
    label: 'Territory / Location',
    category: 'people',
    iconKey: 'map_pin',
    description: 'Geographic territory, franchise, or market segment',
  },
  {
    key: 'record_owner',
    label: 'Record Owner',
    category: 'people',
    iconKey: 'user_check',
    description: 'Accountable CRM record owner',
  },
  {
    key: 'customer',
    label: 'Customer',
    category: 'people',
    iconKey: 'smile',
    description: 'External prospect, buyer, or active customer',
  },
  {
    key: 'partner',
    label: 'Partner',
    category: 'people',
    iconKey: 'handshake',
    description: 'Channel partner, agency, or referral source',
  },

  // --- Containers (4) ---
  {
    key: 'system_container',
    label: 'System Container',
    category: 'container',
    iconKey: 'box_select',
    common: true,
    isContainer: true,
    containerKind: 'system',
    description: 'Group elements belonging to a platform (e.g., HubSpot, ERP)',
  },
  {
    key: 'department_container',
    label: 'Department / Team Group',
    category: 'container',
    iconKey: 'users',
    isContainer: true,
    containerKind: 'department',
    description: 'Group processes owned by a department or team',
  },
  {
    key: 'swimlane_container',
    label: 'Swimlane / Stage Group',
    category: 'container',
    iconKey: 'columns',
    isContainer: true,
    containerKind: 'swimlane',
    description: 'Logical swimlane or phase boundary',
  },
  {
    key: 'business_unit_container',
    label: 'Business Unit / Location',
    category: 'container',
    iconKey: 'map_pin',
    isContainer: true,
    containerKind: 'business_unit',
    description: 'Group elements for a territory, brand, or location',
  },
];

export const APPLICATION_PRESETS: CatalogElement[] = [
  {
    key: 'preset_hubspot',
    label: 'HubSpot',
    category: 'crm',
    iconKey: 'database',
    presetApp: 'HubSpot',
    defaultSystem: 'HubSpot',
    description: 'HubSpot CRM, Marketing, Sales & Service Hub',
  },
  {
    key: 'preset_salesforce',
    label: 'Salesforce',
    category: 'crm',
    iconKey: 'database',
    presetApp: 'Salesforce',
    defaultSystem: 'Salesforce',
    description: 'Salesforce Sales & Service Cloud',
  },
  {
    key: 'preset_zapier',
    label: 'Zapier',
    category: 'systems_data',
    iconKey: 'network',
    presetApp: 'Zapier',
    defaultSystem: 'Zapier',
    description: 'No-code automation & app integration middleware',
  },
  {
    key: 'preset_make',
    label: 'Make',
    category: 'systems_data',
    iconKey: 'network',
    presetApp: 'Make',
    defaultSystem: 'Make',
    description: 'Visual scenario automation & API orchestration',
  },
  {
    key: 'preset_leadconduit',
    label: 'LeadConduit',
    category: 'systems_data',
    iconKey: 'network',
    presetApp: 'LeadConduit',
    defaultSystem: 'LeadConduit',
    description: 'Real-time lead filtering, enrichment & routing',
  },
  {
    key: 'preset_airtable',
    label: 'Airtable',
    category: 'systems_data',
    iconKey: 'hard_drive',
    presetApp: 'Airtable',
    defaultSystem: 'Airtable',
    description: 'Operational relational database & workflow tracking',
  },
  {
    key: 'preset_quickbooks',
    label: 'QuickBooks',
    category: 'systems_data',
    iconKey: 'app_window',
    presetApp: 'QuickBooks',
    defaultSystem: 'QuickBooks',
    description: 'Accounting, invoicing & billing system',
  },
  {
    key: 'preset_marketo',
    label: 'Marketo',
    category: 'systems_data',
    iconKey: 'megaphone',
    presetApp: 'Marketo',
    defaultSystem: 'Marketo',
    description: 'Enterprise marketing automation platform',
  },
  {
    key: 'preset_google_sheets',
    label: 'Google Sheets',
    category: 'systems_data',
    iconKey: 'hard_drive',
    presetApp: 'Google Sheets',
    defaultSystem: 'Google Sheets',
    description: 'Spreadsheet data source, tracker, or export target',
  },
  {
    key: 'preset_slack',
    label: 'Slack',
    category: 'automation',
    iconKey: 'bell',
    presetApp: 'Slack',
    defaultSystem: 'Slack',
    description: 'Real-time team alerts, deal rooms & approvals',
  },
  {
    key: 'preset_stripe',
    label: 'Stripe',
    category: 'systems_data',
    iconKey: 'app_window',
    presetApp: 'Stripe',
    defaultSystem: 'Stripe',
    description: 'Subscription billing and payment processing',
  },
  {
    key: 'preset_calendly',
    label: 'Calendly',
    category: 'systems_data',
    iconKey: 'clock',
    presetApp: 'Calendly',
    defaultSystem: 'Calendly',
    description: 'Automated meeting scheduling & round-robin routing',
  },
  {
    key: 'preset_pandadoc',
    label: 'PandaDoc',
    category: 'systems_data',
    iconKey: 'file_input',
    presetApp: 'PandaDoc',
    defaultSystem: 'PandaDoc',
    description: 'CPQ, proposals & e-signature workflows',
  },
  {
    key: 'preset_snowflake',
    label: 'Snowflake',
    category: 'systems_data',
    iconKey: 'hard_drive',
    presetApp: 'Snowflake',
    defaultSystem: 'Snowflake',
    description: 'Cloud data warehouse & BI source of truth',
  },
  {
    key: 'preset_intercom',
    label: 'Intercom',
    category: 'systems_data',
    iconKey: 'mail',
    presetApp: 'Intercom',
    defaultSystem: 'Intercom',
    description: 'Live chat, product messaging & customer support',
  },
  {
    key: 'preset_outreach',
    label: 'Outreach',
    category: 'systems_data',
    iconKey: 'mail',
    presetApp: 'Outreach',
    defaultSystem: 'Outreach',
    description: 'Sales engagement sequences & dialer',
  },
  {
    key: 'preset_gong',
    label: 'Gong',
    category: 'systems_data',
    iconKey: 'bar_chart',
    presetApp: 'Gong',
    defaultSystem: 'Gong',
    description: 'Revenue intelligence & call recording',
  },
];

export function getProfileElementLabel(element: CatalogElement, profile: CRMProfile): string {
  if (element.profileLabels && element.profileLabels[profile]) {
    return element.profileLabels[profile]!;
  }
  return element.label;
}

export function findCatalogElement(key: string): CatalogElement | undefined {
  return (
    CORE_ELEMENTS.find((e) => e.key === key) ||
    APPLICATION_PRESETS.find((e) => e.key === key)
  );
}

export function getElementTypeDisplayName(
  elementType: string,
  profile: CRMProfile,
  customElements: { key: string; label: string }[] = []
): string {
  const found = findCatalogElement(elementType);
  if (found) return getProfileElementLabel(found, profile);
  const custom = customElements.find((c) => c.key === elementType);
  if (custom) return custom.label;
  return elementType.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
}
