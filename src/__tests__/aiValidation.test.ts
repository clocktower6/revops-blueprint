import { describe, expect, it } from 'vitest';
import {
  AI_CONTRACT_VERSION,
  AiArchitectureProposal,
  AiProjectContext,
} from '../types/ai';
import { SCHEMA_VERSION } from '../types/schema';
import {
  buildProjectFromAiProposal,
  parseAndValidateAiProposal,
} from '../utils/aiValidation';
import { validateProjectObject } from '../utils/validation';
import { useBlueprintStore } from '../store/useBlueprintStore';

const BASE_CONTEXT: AiProjectContext = {
  projectName: 'Synthetic RevOps Blueprint',
  industry: 'B2B SaaS',
  businessModel: 'Direct Sales',
  profile: 'hubspot',
  crmLicensingContext: 'HubSpot Sales Pro (unverified)',
  locationsOrUnits: '2 regions',
  stateTag: 'current_state',
};

function makeValidProposal(): AiArchitectureProposal {
  return {
    contractVersion: AI_CONTRACT_VERSION,
    summary: 'Lead capture from website into HubSpot CRM with sales qualification and onboarding subprocess.',
    rootDiagram: {
      name: 'Current State Lead-to-Customer',
      description: 'Core lead intake and deal pipeline.',
      stateTag: 'current_state',
      containers: [
        {
          tempId: 'c1',
          name: 'HubSpot CRM',
          elementType: 'system_container',
          containerKind: 'system',
          associatedSystem: 'HubSpot',
          provenance: 'confirmed',
        },
      ],
      nodes: [
        {
          tempId: 'n1',
          name: 'Website Demo Form',
          elementType: 'form',
          description: 'Inbound demo request form',
          provenance: 'confirmed',
        },
        {
          tempId: 'n2',
          name: 'Contact Record',
          elementType: 'contact',
          containerTempId: 'c1',
          description: 'Primary HubSpot contact',
          provenance: 'confirmed',
        },
        {
          tempId: 'n3',
          name: 'Sales Deal Pipeline',
          elementType: 'deal_opportunity',
          containerTempId: 'c1',
          description: 'Opportunity tracking',
          provenance: 'assumption',
          subscriptionDependent: 'Multi-pipeline deals require Sales Hub Starter or higher.',
        },
      ],
      edges: [
        {
          tempId: 'e1',
          sourceTempId: 'n1',
          targetTempId: 'n2',
          label: 'Creates Contact',
          relationshipType: 'record_mutation',
          direction: 'unidirectional',
          provenance: 'confirmed',
        },
        {
          tempId: 'e2',
          sourceTempId: 'n2',
          targetTempId: 'n3',
          label: 'Qualifies to Deal',
          relationshipType: 'automation_trigger',
          direction: 'unidirectional',
          provenance: 'assumption',
        },
      ],
    },
    subprocesses: [
      {
        tempId: 'sub1',
        parentNodeTempId: 'n3',
        name: 'Customer Onboarding Flow',
        description: 'Post-close handoff steps',
        containers: [],
        nodes: [
          {
            tempId: 'sn1',
            name: 'Onboarding Kickoff',
            elementType: 'manual_task',
            provenance: 'confirmed',
          },
          {
            tempId: 'sn2',
            name: 'Support Ticket',
            elementType: 'ticket_case',
            provenance: 'assumption',
          },
        ],
        edges: [
          {
            tempId: 'se1',
            sourceTempId: 'sn1',
            targetTempId: 'sn2',
            label: 'Opens Ticket',
            relationshipType: 'manual_handoff',
            direction: 'unidirectional',
            provenance: 'confirmed',
          },
        ],
      },
    ],
    confirmedRequirements: [
      {
        title: 'Inbound Web Form Capture',
        content: 'Website demo requests must create Contact records in HubSpot.',
        targetNodeTempId: 'n2',
      },
    ],
    assumptions: [
      {
        title: 'Automated Deal Creation',
        rationale: 'Assumed workflow creates a Deal on qualification; confirm whether manual.',
        targetNodeTempId: 'n3',
      },
    ],
    openQuestions: [
      {
        question: 'What MQL criteria qualify a Contact for a Sales Deal?',
        context: 'Not specified in initial discovery notes.',
        targetNodeTempId: 'n2',
      },
      {
        question: 'Which team owns regional territory assignment?',
        context: 'Unlinked project-level discovery question.',
      },
    ],
    subscriptionFlags: [
      {
        feature: 'Multiple Deal Pipelines',
        note: 'Verify HubSpot Sales Hub tier before configuring regional pipelines.',
        targetNodeTempId: 'n3',
      },
    ],
  };
}

describe('AI Documentarian proposal validation & project assembly', () => {
  it('validates a well-formed proposal and builds a V1-compatible project with provenance', () => {
    const proposal = makeValidProposal();
    const res = parseAndValidateAiProposal(JSON.stringify(proposal));
    expect(res.valid).toBe(true);
    expect(res.proposal).toBeDefined();
    expect(res.stats).toEqual({ totalDiagrams: 2, totalNodes: 6, totalEdges: 3 });

    const built = buildProjectFromAiProposal(res.proposal!, BASE_CONTEXT);
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    const project = built.project;
    expect(project.schemaVersion).toBe(SCHEMA_VERSION);
    expect(project.metadata.businessModel).toBe('Direct Sales');
    expect(project.metadata.locationsOrUnits).toBe('2 regions');
    expect(project.metadata.architectureFocus).toBe('current_state');

    // Passes V1 runtime validator cleanly
    const v1Check = validateProjectObject(project);
    expect(v1Check.valid).toBe(true);

    // Subprocess linked properly
    expect(project.diagramOrder.length).toBe(2);
    const rootDiag = project.diagrams[project.activeDiagramId];
    const dealNode = rootDiag.nodes.find((n) => n.semantics.name === 'Sales Deal Pipeline');
    expect(dealNode?.childDiagramId).toBeDefined();
    expect(dealNode?.semantics.extensionData?.aiProvenance).toBe('assumption');
    const subDiag = project.diagrams[dealNode!.childDiagramId!];
    expect(subDiag.parentDiagramId).toBe(rootDiag.id);
    expect(subDiag.parentNodeId).toBe(dealNode!.id);

    // Provenance preserved in Discovery Notebook and node openQuestions
    const provenances = project.discoveryNotebook.map(
      (e) => e.extensionData?.aiProvenance
    );
    expect(provenances).toContain('confirmed');
    expect(provenances).toContain('assumption');
    expect(provenances).toContain('unresolved_question');
    expect(provenances).toContain('subscription_flag');

    const contactNode = rootDiag.nodes.find((n) => n.semantics.name === 'Contact Record');
    expect(contactNode?.semantics.openQuestions.length).toBe(1);
    expect(contactNode?.semantics.openQuestions[0].question).toContain('MQL criteria');
  });

  it('rejects malformed JSON and truncated JSON responses', () => {
    const malformed = parseAndValidateAiProposal('not json at all');
    expect(malformed.valid).toBe(false);
    expect(malformed.errors[0]).toMatch(/valid JSON|Malformed/i);

    const truncated = parseAndValidateAiProposal(
      JSON.stringify(makeValidProposal()).slice(0, 120)
    );
    expect(truncated.valid).toBe(false);
    expect(truncated.errors[0]).toMatch(/Malformed|truncated|JSON/i);
  });

  it('rejects duplicate temporary IDs across nodes, containers, and subprocesses', () => {
    const p = makeValidProposal();
    p.subprocesses[0].nodes[0].tempId = 'n1'; // collides with root node n1
    const res = parseAndValidateAiProposal(JSON.stringify(p));
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => /duplicate.*n1|n1.*duplicate/i.test(e))).toBe(true);
  });

  it('rejects unsupported catalog element types and container keys used as nodes', () => {
    const p = makeValidProposal();
    p.rootDiagram.nodes[0].elementType = 'made_up_ai_element';
    p.rootDiagram.nodes[1].elementType = 'system_container';
    const res = parseAndValidateAiProposal(JSON.stringify(p));
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => /made_up_ai_element/i.test(e))).toBe(true);
    expect(res.errors.some((e) => /system_container/i.test(e))).toBe(true);
  });

  it('rejects invalid nested diagram relationships (missing parent, container parent, duplicate parent)', () => {
    const missingParent = makeValidProposal();
    missingParent.subprocesses[0].parentNodeTempId = 'does_not_exist';
    const r1 = parseAndValidateAiProposal(JSON.stringify(missingParent));
    expect(r1.valid).toBe(false);
    expect(r1.errors.some((e) => /does_not_exist/i.test(e))).toBe(true);

    const containerParent = makeValidProposal();
    containerParent.subprocesses[0].parentNodeTempId = 'c1';
    const r2 = parseAndValidateAiProposal(JSON.stringify(containerParent));
    expect(r2.valid).toBe(false);
    expect(r2.errors.some((e) => /container/i.test(e))).toBe(true);

    const duplicateParent = makeValidProposal();
    duplicateParent.subprocesses.push({
      tempId: 'sub2',
      parentNodeTempId: 'n3',
      name: 'Duplicate Subprocess',
      containers: [],
      nodes: [{ tempId: 'sn3', name: 'Step', elementType: 'manual_task', provenance: 'confirmed' }],
      edges: [],
    });
    const r3 = parseAndValidateAiProposal(JSON.stringify(duplicateParent));
    expect(r3.valid).toBe(false);
    expect(r3.errors.some((e) => /already linked|multiple/i.test(e))).toBe(true);
  });

  it('enforces total complexity caps across root and nested diagrams combined', () => {
    const p = makeValidProposal(); // 2 diagrams, 6 total elements (1 container + 3 root + 2 sub), 3 total edges
    const tooManyNodes = parseAndValidateAiProposal(JSON.stringify(p), {
      maxTotalNodes: 5,
      maxTotalEdges: 90,
      maxDiagrams: 5,
      maxOutputTokens: 6144,
    });
    expect(tooManyNodes.valid).toBe(false);
    expect(tooManyNodes.errors.some((e) => /5/.test(e))).toBe(true);

    const tooManyDiagrams = parseAndValidateAiProposal(JSON.stringify(p), {
      maxTotalNodes: 60,
      maxTotalEdges: 90,
      maxDiagrams: 1,
      maxOutputTokens: 6144,
    });
    expect(tooManyDiagrams.valid).toBe(false);
    expect(tooManyDiagrams.errors.some((e) => /1/.test(e))).toBe(true);
  });

  it('applies generated project non-destructively and rejects corrupt projects without modifying existing ones', () => {
    const initialCount = Object.keys(useBlueprintStore.getState().projects).length;
    const initialActiveId = useBlueprintStore.getState().activeProjectId;

    // Invalid project must be rejected without changing store
    const badApplied = useBlueprintStore
      .getState()
      .applyGeneratedProject({ id: 'bad' } as never);
    expect(badApplied).toBe(false);
    expect(Object.keys(useBlueprintStore.getState().projects).length).toBe(initialCount);
    expect(useBlueprintStore.getState().activeProjectId).toBe(initialActiveId);

    // Valid generated project adds cleanly without modifying existing projects
    const built = buildProjectFromAiProposal(makeValidProposal(), BASE_CONTEXT);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const ok = useBlueprintStore.getState().applyGeneratedProject(built.project);
    expect(ok).toBe(true);
    expect(Object.keys(useBlueprintStore.getState().projects).length).toBe(initialCount + 1);
    expect(useBlueprintStore.getState().projects[initialActiveId]).toBeDefined();
    expect(useBlueprintStore.getState().activeProjectId).toBe(built.project.id);
  });
});
