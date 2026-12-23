import React, { useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Copy,
  ExternalLink,
  HelpCircle,
  Layers,
  Plus,
  RefreshCw,
  Trash2,
  Unlink,
} from 'lucide-react';
import { useBlueprintStore } from '../store/useBlueprintStore';
import {
  CATEGORY_META,
  getElementTypeDisplayName,
  PROFILE_META,
  RELATIONSHIP_META,
  STATUS_META,
} from '../catalog/elements';
import {
  AssociationCardinality,
  BlueprintEdge,
  BlueprintNode,
  ContainerKind,
  CRMProfile,
  Diagram,
  EdgePathStyle,
  EdgeStrokeStyle,
  ImplementationStatus,
  PriorityLevel,
  RelationshipType,
  TypeSpecificConfig,
} from '../types/schema';
import { createId } from '../utils/id';
import { IconRenderer } from './IconRenderer';

const ACCENT_SWATCHES = [
  '#F97316',
  '#3B82F6',
  '#10B981',
  '#A855F7',
  '#EC4899',
  '#64748B',
  '#EAB308',
  '#0EA5E9',
];

const WORKFLOW_TYPES = new Set([
  'workflow',
  'enrollment_trigger',
  'condition',
  'automated_action',
  'assignment_rule',
  'lead_scoring',
  'escalation',
]);

const PIPELINE_STAGE_TYPES = new Set(['pipeline_stage', 'pipeline', 'lifecycle_stage']);

const EXTERNAL_APP_TYPES = new Set([
  'external_app',
  'database',
  'website',
  'api',
  'webhook',
  'middleware',
  'data_sync',
  'reporting_system',
  'lead_source',
]);

const DECISION_TYPES = new Set(['decision', 'approval']);

const CRM_OBJECT_TYPES = new Set([
  'crm_object',
  'contact',
  'company_account',
  'deal_opportunity',
  'ticket_case',
  'lead',
  'custom_object',
  'crm_platform',
]);

const FIELD_LABEL =
  'block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1';
const INPUT_CLS =
  'w-full rounded-md border border-slate-200 dark:border-[#2C323D] bg-slate-50 dark:bg-[#111317] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#F97316] outline-none';

export const PropertiesInspector: React.FC = () => {
  const project = useBlueprintStore((s) => s.getActiveProject());
  const diagram = useBlueprintStore((s) => s.getActiveDiagram());
  const selectedNodeIds = useBlueprintStore((s) => s.selectedNodeIds);
  const selectedEdgeId = useBlueprintStore((s) => s.selectedEdgeId);

  const updateNodeSemantics = useBlueprintStore((s) => s.updateNodeSemantics);
  const updateNodeVisual = useBlueprintStore((s) => s.updateNodeVisual);
  const assignNodeContainer = useBlueprintStore((s) => s.assignNodeContainer);
  const createOrOpenSubprocess = useBlueprintStore((s) => s.createOrOpenSubprocess);
  const unlinkSubprocess = useBlueprintStore((s) => s.unlinkSubprocess);
  const toggleContainerCollapsed = useBlueprintStore((s) => s.toggleContainerCollapsed);
  const jumpToNode = useBlueprintStore((s) => s.jumpToNode);

  const updateEdgeSemantics = useBlueprintStore((s) => s.updateEdgeSemantics);
  const updateEdgeVisual = useBlueprintStore((s) => s.updateEdgeVisual);
  const reverseEdgeDirection = useBlueprintStore((s) => s.reverseEdgeDirection);
  const deleteEdgeById = useBlueprintStore((s) => s.deleteEdgeById);

  const updateDiagramMeta = useBlueprintStore((s) => s.updateDiagramMeta);
  const duplicateDiagram = useBlueprintStore((s) => s.duplicateDiagram);
  const renameProject = useBlueprintStore((s) => s.renameProject);
  const updateProjectProfile = useBlueprintStore((s) => s.updateProjectProfile);
  const updateProjectMetadata = useBlueprintStore((s) => s.updateProjectMetadata);

  const [newQuestionText, setNewQuestionText] = useState('');

  const selectedNode: BlueprintNode | undefined =
    selectedNodeIds.length === 1
      ? diagram.nodes.find((n) => n.id === selectedNodeIds[0])
      : undefined;

  const selectedEdge: BlueprintEdge | undefined = selectedEdgeId
    ? diagram.edges.find((e) => e.id === selectedEdgeId)
    : undefined;

  const containers = diagram.nodes.filter((n) => n.isContainer);

  // -------------------------------------------------------------------------
  // Multi-selection summary view
  // -------------------------------------------------------------------------
  if (selectedNodeIds.length > 1) {
    return (
      <aside className="flex h-full w-80 shrink-0 flex-col border-l border-slate-200 dark:border-[#262B35] bg-white dark:bg-[#15181E]">
        <div className="border-b border-slate-200 dark:border-[#262B35] px-4 py-3">
          <div className="text-xs font-bold text-slate-900 dark:text-white">
            {selectedNodeIds.length} Elements Selected
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Drag together to reposition, press <kbd className="font-mono">Ctrl/Cmd+D</kbd> to
            duplicate, or <kbd className="font-mono">Delete</kbd> to remove.
          </p>
        </div>
      </aside>
    );
  }

  // -------------------------------------------------------------------------
  // Selected Edge Inspector
  // -------------------------------------------------------------------------
  if (selectedEdge) {
    const srcNode = diagram.nodes.find((n) => n.id === selectedEdge.source);
    const tgtNode = diagram.nodes.find((n) => n.id === selectedEdge.target);
    const relMeta = RELATIONSHIP_META[selectedEdge.semantics.relationshipType];

    return (
      <aside className="flex h-full w-80 shrink-0 flex-col border-l border-slate-200 dark:border-[#262B35] bg-white dark:bg-[#15181E]">
        <div className="border-b border-slate-200 dark:border-[#262B35] px-4 py-3 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#F97316]">
              Connection Properties
            </div>
            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate max-w-[210px]">
              {srcNode?.semantics.name || 'Source'} → {tgtNode?.semantics.name || 'Target'}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => reverseEdgeDirection(selectedEdge.id)}
              title="Reverse connection direction"
              className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-[#22262F]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => deleteEdgeById(selectedEdge.id)}
              title="Delete connection"
              className="rounded p-1.5 text-red-500 hover:bg-red-500/10"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          <div>
            <label className={FIELD_LABEL}>Label</label>
            <input
              value={selectedEdge.semantics.label}
              onChange={(e) =>
                updateEdgeSemantics(selectedEdge.id, { label: e.target.value }, 'coalesce')
              }
              placeholder="e.g., Qualified, Webhook Sync, If Score >= 50"
              className={INPUT_CLS}
            />
          </div>

          <div>
            <label className={FIELD_LABEL}>Relationship Type</label>
            <select
              value={selectedEdge.semantics.relationshipType}
              onChange={(e) => {
                const rt = e.target.value as RelationshipType;
                updateEdgeSemantics(
                  selectedEdge.id,
                  {
                    relationshipType: rt,
                    direction: RELATIONSHIP_META[rt].defaultBidirectional
                      ? 'bidirectional'
                      : selectedEdge.semantics.direction,
                  },
                  true
                );
              }}
              className={INPUT_CLS}
            >
              {(Object.keys(RELATIONSHIP_META) as RelationshipType[]).map((rt) => (
                <option key={rt} value={rt}>
                  {RELATIONSHIP_META[rt].label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={FIELD_LABEL}>Direction</label>
              <select
                value={selectedEdge.semantics.direction}
                onChange={(e) =>
                  updateEdgeSemantics(
                    selectedEdge.id,
                    { direction: e.target.value as 'unidirectional' | 'bidirectional' },
                    true
                  )
                }
                className={INPUT_CLS}
              >
                <option value="unidirectional">One-Way (→)</option>
                <option value="bidirectional">Bidirectional (↔)</option>
              </select>
            </div>

            <div>
              <label className={FIELD_LABEL}>Cardinality</label>
              <select
                value={selectedEdge.semantics.cardinality}
                onChange={(e) =>
                  updateEdgeSemantics(
                    selectedEdge.id,
                    { cardinality: e.target.value as AssociationCardinality },
                    true
                  )
                }
                className={INPUT_CLS}
              >
                <option value="">None</option>
                <option value="1:1">1 : 1</option>
                <option value="1:many">1 : Many</option>
                <option value="many:1">Many : 1</option>
                <option value="many:many">Many : Many</option>
              </select>
            </div>
          </div>

          <div>
            <label className={FIELD_LABEL}>Condition / Branch Criteria</label>
            <input
              value={selectedEdge.semantics.condition}
              onChange={(e) =>
                updateEdgeSemantics(selectedEdge.id, { condition: e.target.value }, 'coalesce')
              }
              placeholder="e.g., Discount > 15%, ICP Fit = True"
              className={INPUT_CLS}
            />
          </div>

          <div>
            <label className={FIELD_LABEL}>Business Rule</label>
            <textarea
              rows={2}
              value={selectedEdge.semantics.businessRule}
              onChange={(e) =>
                updateEdgeSemantics(selectedEdge.id, { businessRule: e.target.value }, 'coalesce')
              }
              placeholder="Operational rule governing this handoff or sync..."
              className={INPUT_CLS}
            />
          </div>

          <div>
            <label className={FIELD_LABEL}>Data Transferred</label>
            <input
              value={selectedEdge.semantics.dataTransferred}
              onChange={(e) =>
                updateEdgeSemantics(
                  selectedEdge.id,
                  { dataTransferred: e.target.value },
                  'coalesce'
                )
              }
              placeholder="e.g., Contact email, UTMs, Deal amount"
              className={INPUT_CLS}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={FIELD_LABEL}>Integration Method</label>
              <input
                value={selectedEdge.semantics.integrationMethod}
                onChange={(e) =>
                  updateEdgeSemantics(
                    selectedEdge.id,
                    { integrationMethod: e.target.value },
                    'coalesce'
                  )
                }
                placeholder="Native, Webhook, API"
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={FIELD_LABEL}>Frequency</label>
              <input
                value={selectedEdge.semantics.frequency}
                onChange={(e) =>
                  updateEdgeSemantics(
                    selectedEdge.id,
                    { frequency: e.target.value },
                    'coalesce'
                  )
                }
                placeholder="Real-time, Hourly"
                className={INPUT_CLS}
              />
            </div>
          </div>

          <div>
            <label className={FIELD_LABEL}>Notes</label>
            <textarea
              rows={2}
              value={selectedEdge.semantics.notes}
              onChange={(e) =>
                updateEdgeSemantics(selectedEdge.id, { notes: e.target.value }, 'coalesce')
              }
              className={INPUT_CLS}
            />
          </div>

          {/* Visual Overrides */}
          <div className="border-t border-slate-200 dark:border-[#262B35] pt-3 space-y-2.5">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
              Visual Overrides
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={FIELD_LABEL}>Path Style</label>
                <select
                  value={selectedEdge.visual?.pathStyle || relMeta.defaultPath}
                  onChange={(e) =>
                    updateEdgeVisual(selectedEdge.id, {
                      pathStyle: e.target.value as EdgePathStyle,
                    })
                  }
                  className={INPUT_CLS}
                >
                  <option value="smoothstep">Orthogonal Step</option>
                  <option value="bezier">Curved Bezier</option>
                  <option value="straight">Straight</option>
                </select>
              </div>
              <div>
                <label className={FIELD_LABEL}>Line Style</label>
                <select
                  value={selectedEdge.visual?.strokeStyle || relMeta.defaultStroke}
                  onChange={(e) =>
                    updateEdgeVisual(selectedEdge.id, {
                      strokeStyle: e.target.value as EdgeStrokeStyle,
                    })
                  }
                  className={INPUT_CLS}
                >
                  <option value="solid">Solid</option>
                  <option value="dashed">Dashed</option>
                  <option value="dotted">Dotted</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <label className="text-xs text-slate-600 dark:text-slate-300">
                Animated flow
              </label>
              <input
                type="checkbox"
                checked={
                  selectedEdge.visual?.animated !== undefined
                    ? selectedEdge.visual.animated
                    : relMeta.defaultAnimated
                }
                onChange={(e) =>
                  updateEdgeVisual(selectedEdge.id, { animated: e.target.checked })
                }
                className="accent-[#F97316]"
              />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {ACCENT_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => updateEdgeVisual(selectedEdge.id, { color: hex })}
                  className={`h-5 w-5 rounded-full border-2 ${
                    (selectedEdge.visual?.color || relMeta.defaultColor) === hex
                      ? 'border-slate-900 dark:border-white scale-110'
                      : 'border-transparent'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>
        </div>
      </aside>
    );
  }

  // -------------------------------------------------------------------------
  // Selected Container Inspector
  // -------------------------------------------------------------------------
  if (selectedNode && selectedNode.isContainer) {
    const members = diagram.nodes.filter((n) => n.containerId === selectedNode.id);

    return (
      <aside className="flex h-full w-80 shrink-0 flex-col border-l border-slate-200 dark:border-[#262B35] bg-white dark:bg-[#15181E]">
        <div className="border-b border-slate-200 dark:border-[#262B35] px-4 py-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#F97316]">
            Container / Group
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
            {selectedNode.semantics.name}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          <div>
            <label className={FIELD_LABEL}>Container Label</label>
            <input
              value={selectedNode.semantics.name}
              onChange={(e) =>
                updateNodeSemantics(selectedNode.id, { name: e.target.value }, 'coalesce')
              }
              className={INPUT_CLS}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={FIELD_LABEL}>Group Kind</label>
              <select
                value={selectedNode.semantics.containerKind || 'system'}
                onChange={(e) =>
                  updateNodeSemantics(
                    selectedNode.id,
                    { containerKind: e.target.value as ContainerKind },
                    true
                  )
                }
                className={INPUT_CLS}
              >
                <option value="system">System / App</option>
                <option value="department">Department</option>
                <option value="team">Team</option>
                <option value="business_unit">Business Unit</option>
                <option value="swimlane">Swimlane</option>
                <option value="logical_group">Logical Group</option>
              </select>
            </div>

            <div>
              <label className={FIELD_LABEL}>Owner / Team</label>
              <input
                value={selectedNode.semantics.owner}
                onChange={(e) =>
                  updateNodeSemantics(selectedNode.id, { owner: e.target.value }, 'coalesce')
                }
                placeholder="e.g., RevOps"
                className={INPUT_CLS}
              />
            </div>
          </div>

          <div>
            <label className={FIELD_LABEL}>Accent Color</label>
            <div className="flex items-center gap-1.5 flex-wrap">
              {ACCENT_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() =>
                    updateNodeVisual(selectedNode.id, { accentColor: hex }, true)
                  }
                  className={`h-5 w-5 rounded-full border-2 ${
                    (selectedNode.visual.accentColor || '#F97316') === hex
                      ? 'border-slate-900 dark:border-white scale-110'
                      : 'border-transparent'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-md border border-slate-200 dark:border-[#2C323D] bg-slate-50 dark:bg-[#111317] px-3 py-2">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Collapse Contents
            </span>
            <button
              type="button"
              onClick={() => toggleContainerCollapsed(selectedNode.id)}
              className="rounded bg-slate-200 dark:bg-[#252A34] px-2.5 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-100 hover:bg-[#F97316] hover:text-white transition-colors"
            >
              {selectedNode.visual.collapsed ? 'Expand' : 'Collapse'}
            </button>
          </div>

          <div>
            <label className={FIELD_LABEL}>Description</label>
            <textarea
              rows={3}
              value={selectedNode.semantics.description}
              onChange={(e) =>
                updateNodeSemantics(selectedNode.id, { description: e.target.value }, 'coalesce')
              }
              className={`${INPUT_CLS} resize-y leading-relaxed`}
            />
          </div>

          <div>
            <label className={FIELD_LABEL}>Notes</label>
            <textarea
              rows={2}
              value={selectedNode.semantics.notes}
              onChange={(e) =>
                updateNodeSemantics(selectedNode.id, { notes: e.target.value }, 'coalesce')
              }
              className={INPUT_CLS}
            />
          </div>

          {/* Contained Elements List */}
          <div className="border-t border-slate-200 dark:border-[#262B35] pt-3">
            <div className={FIELD_LABEL}>Contained Elements ({members.length})</div>
            {members.length === 0 ? (
              <p className="text-xs text-slate-400 italic">
                Drag elements onto this container to add them.
              </p>
            ) : (
              <div className="space-y-1">
                {members.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => jumpToNode(diagram.id, m.id)}
                    className="flex w-full items-center gap-2 rounded-md border border-slate-200/70 dark:border-[#282D38] px-2 py-1.5 text-left text-xs hover:border-[#F97316]"
                  >
                    <IconRenderer
                      iconKey={m.semantics.iconKey}
                      className="w-3.5 h-3.5 text-slate-400 shrink-0"
                    />
                    <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                      {m.semantics.name}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>
    );
  }

  // -------------------------------------------------------------------------
  // Selected Semantic Node Inspector
  // -------------------------------------------------------------------------
  if (selectedNode) {
    const sem = selectedNode.semantics;
    const catMeta = CATEGORY_META[sem.category] || CATEGORY_META.custom;
    const typeDisplay = getElementTypeDisplayName(
      sem.elementType,
      project.profile,
      project.customElements
    );

    const updateTypeConfig = (patch: Partial<TypeSpecificConfig>) => {
      updateNodeSemantics(
        selectedNode.id,
        { typeConfig: { ...sem.typeConfig, ...patch } },
        'coalesce'
      );
    };

    const handleAddQuestion = (e: React.FormEvent) => {
      e.preventDefault();
      const q = newQuestionText.trim();
      if (!q) return;
      updateNodeSemantics(
        selectedNode.id,
        {
          openQuestions: [
            ...sem.openQuestions,
            {
              id: createId('q'),
              question: q,
              resolved: false,
              createdAt: new Date().toISOString(),
            },
          ],
        },
        true
      );
      setNewQuestionText('');
    };

    const handleToggleQuestion = (qId: string) => {
      updateNodeSemantics(
        selectedNode.id,
        {
          openQuestions: sem.openQuestions.map((q) =>
            q.id === qId ? { ...q, resolved: !q.resolved } : q
          ),
        },
        true
      );
    };

    const handleRemoveQuestion = (qId: string) => {
      updateNodeSemantics(
        selectedNode.id,
        {
          openQuestions: sem.openQuestions.filter((q) => q.id !== qId),
        },
        true
      );
    };

    const handleContainerSelect = (targetContainerId: string) => {
      const currentParent = selectedNode.containerId
        ? diagram.nodes.find((n) => n.id === selectedNode.containerId)
        : undefined;
      const absX = (currentParent ? currentParent.visual.position.x : 0) + selectedNode.visual.position.x;
      const absY = (currentParent ? currentParent.visual.position.y : 0) + selectedNode.visual.position.y;

      if (!targetContainerId) {
        assignNodeContainer(selectedNode.id, undefined, { x: absX, y: absY });
        return;
      }

      const target = diagram.nodes.find((n) => n.id === targetContainerId);
      if (!target) return;
      const relX = Math.max(24, Math.min(absX - target.visual.position.x, (target.visual.width || 440) - 260));
      const relY = Math.max(60, Math.min(absY - target.visual.position.y, (target.visual.height || 280) - 100));
      assignNodeContainer(selectedNode.id, targetContainerId, {
        x: Number.isFinite(relX) ? relX : 36,
        y: Number.isFinite(relY) ? relY : 72,
      });
    };

    const isWorkflow = WORKFLOW_TYPES.has(sem.elementType);
    const isPipelineStage = PIPELINE_STAGE_TYPES.has(sem.elementType);
    const isExternalApp = EXTERNAL_APP_TYPES.has(sem.elementType) || Boolean(sem.presetApp);
    const isDecision = DECISION_TYPES.has(sem.elementType);
    const isCrmObject = CRM_OBJECT_TYPES.has(sem.elementType);

    return (
      <aside className="flex h-full w-80 shrink-0 flex-col border-l border-slate-200 dark:border-[#262B35] bg-white dark:bg-[#15181E]">
        {/* Header */}
        <div className="border-b border-slate-200 dark:border-[#262B35] px-4 py-3 flex items-center gap-2.5">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md"
            style={{ backgroundColor: `${catMeta.accent}1E`, color: catMeta.accent }}
          >
            <IconRenderer iconKey={sem.iconKey} className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {typeDisplay}
            </div>
            <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
              {sem.name}
            </div>
          </div>
        </div>

        {/* Scrollable Structured Fields */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {/* Core Identity */}
          <div>
            <label className={FIELD_LABEL}>Element Name</label>
            <input
              value={sem.name}
              onChange={(e) =>
                updateNodeSemantics(selectedNode.id, { name: e.target.value }, 'coalesce')
              }
              className={INPUT_CLS}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={FIELD_LABEL}>Status</label>
              <select
                value={sem.status}
                onChange={(e) =>
                  updateNodeSemantics(
                    selectedNode.id,
                    { status: e.target.value as ImplementationStatus },
                    true
                  )
                }
                className={INPUT_CLS}
              >
                {(Object.keys(STATUS_META) as ImplementationStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {STATUS_META[st].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={FIELD_LABEL}>Priority</label>
              <select
                value={sem.priority}
                onChange={(e) =>
                  updateNodeSemantics(
                    selectedNode.id,
                    { priority: e.target.value as PriorityLevel },
                    true
                  )
                }
                className={INPUT_CLS}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={FIELD_LABEL}>Associated System</label>
              <input
                value={sem.associatedSystem}
                onChange={(e) =>
                  updateNodeSemantics(
                    selectedNode.id,
                    { associatedSystem: e.target.value },
                    'coalesce'
                  )
                }
                placeholder="HubSpot, Slack..."
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={FIELD_LABEL}>Owner / Team</label>
              <input
                value={sem.owner}
                onChange={(e) =>
                  updateNodeSemantics(selectedNode.id, { owner: e.target.value }, 'coalesce')
                }
                placeholder="RevOps, SDRs..."
                className={INPUT_CLS}
              />
            </div>
          </div>

          {/* Container Membership Selector */}
          {containers.length > 0 && (
            <div>
              <label className={FIELD_LABEL}>Container / System Group</label>
              <select
                value={selectedNode.containerId || ''}
                onChange={(e) => handleContainerSelect(e.target.value)}
                className={INPUT_CLS}
              >
                <option value="">None (Top-level canvas)</option>
                {containers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.semantics.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Nested Subprocess Control */}
          <div className="rounded-lg border border-slate-200 dark:border-[#2C323D] bg-slate-50 dark:bg-[#111317] p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                <Layers className="w-3.5 h-3.5 text-[#F97316]" />
                Nested Subprocess Diagram
              </span>
            </div>
            {selectedNode.childDiagramId && project.diagrams[selectedNode.childDiagramId] ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => createOrOpenSubprocess(selectedNode.id)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[#F97316] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#EA580C]"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Open Subprocess
                </button>
                <button
                  type="button"
                  onClick={() => unlinkSubprocess(selectedNode.id)}
                  title="Unlink subprocess (keeps child diagram as standalone)"
                  className="rounded-md border border-slate-200 dark:border-[#2C323D] p-1.5 text-slate-500 hover:text-red-500"
                >
                  <Unlink className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => createOrOpenSubprocess(selectedNode.id)}
                className="flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-[#F97316]/60 px-2.5 py-1.5 text-xs font-semibold text-[#F97316] hover:bg-orange-500/10"
              >
                <Plus className="w-3.5 h-3.5" /> Create Subprocess Diagram
              </button>
            )}
          </div>

          {/* Core Business Semantics */}
          <div>
            <label className={FIELD_LABEL}>Description</label>
            <textarea
              rows={3}
              value={sem.description}
              onChange={(e) =>
                updateNodeSemantics(selectedNode.id, { description: e.target.value }, 'coalesce')
              }
              placeholder="Functional purpose in the revenue lifecycle..."
              className={`${INPUT_CLS} resize-y leading-relaxed`}
            />
          </div>

          <div>
            <label className={FIELD_LABEL}>Business Objective</label>
            <input
              value={sem.businessObjective}
              onChange={(e) =>
                updateNodeSemantics(
                  selectedNode.id,
                  { businessObjective: e.target.value },
                  'coalesce'
                )
              }
              placeholder="e.g., Reduce speed-to-lead under 15 minutes"
              className={INPUT_CLS}
            />
          </div>

          <div>
            <label className={FIELD_LABEL}>Business Requirements</label>
            <textarea
              rows={3}
              value={sem.businessRequirements}
              onChange={(e) =>
                updateNodeSemantics(
                  selectedNode.id,
                  { businessRequirements: e.target.value },
                  'coalesce'
                )
              }
              placeholder="Key configuration or operational requirements..."
              className={INPUT_CLS}
            />
          </div>

          {/* Type-Specific Structured Configuration */}
          {isWorkflow && (
            <div className="border-t border-slate-200 dark:border-[#262B35] pt-3 space-y-2.5">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-purple-500">
                Automation Configuration
              </div>
              <div>
                <label className={FIELD_LABEL}>Triggers</label>
                <input
                  value={sem.typeConfig.triggers || ''}
                  onChange={(e) => updateTypeConfig({ triggers: e.target.value })}
                  placeholder="Form submitted, Deal stage changed..."
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={FIELD_LABEL}>Enrollment Criteria</label>
                <textarea
                  rows={2}
                  value={sem.typeConfig.enrollmentCriteria || ''}
                  onChange={(e) => updateTypeConfig({ enrollmentCriteria: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={FIELD_LABEL}>Actions</label>
                <textarea
                  rows={2}
                  value={sem.typeConfig.actions || ''}
                  onChange={(e) => updateTypeConfig({ actions: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={FIELD_LABEL}>Exclusions / Suppression</label>
                <input
                  value={sem.typeConfig.exclusions || ''}
                  onChange={(e) => updateTypeConfig({ exclusions: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
            </div>
          )}

          {isPipelineStage && (
            <div className="border-t border-slate-200 dark:border-[#262B35] pt-3 space-y-2.5">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-blue-500">
                Stage Governance
              </div>
              <div>
                <label className={FIELD_LABEL}>Entry Criteria</label>
                <textarea
                  rows={2}
                  value={sem.typeConfig.entryCriteria || ''}
                  onChange={(e) => updateTypeConfig({ entryCriteria: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={FIELD_LABEL}>Exit Criteria</label>
                <textarea
                  rows={2}
                  value={sem.typeConfig.exitCriteria || ''}
                  onChange={(e) => updateTypeConfig({ exitCriteria: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className={FIELD_LABEL}>Required Properties</label>
                  <input
                    value={sem.typeConfig.requiredProperties || ''}
                    onChange={(e) => updateTypeConfig({ requiredProperties: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={FIELD_LABEL}>Prob. %</label>
                  <input
                    value={sem.typeConfig.probability || ''}
                    onChange={(e) => updateTypeConfig({ probability: e.target.value })}
                    placeholder="40%"
                    className={INPUT_CLS}
                  />
                </div>
              </div>
            </div>
          )}

          {isDecision && (
            <div className="border-t border-slate-200 dark:border-[#262B35] pt-3 space-y-2.5">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#F97316]">
                Decision Logic
              </div>
              <div>
                <label className={FIELD_LABEL}>Condition</label>
                <textarea
                  rows={2}
                  value={sem.typeConfig.condition || ''}
                  onChange={(e) => updateTypeConfig({ condition: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={FIELD_LABEL}>Outcomes</label>
                <input
                  value={sem.typeConfig.outcomes || ''}
                  onChange={(e) => updateTypeConfig({ outcomes: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={FIELD_LABEL}>Fallback Path</label>
                <input
                  value={sem.typeConfig.fallback || ''}
                  onChange={(e) => updateTypeConfig({ fallback: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
            </div>
          )}

          {isCrmObject && (
            <div className="border-t border-slate-200 dark:border-[#262B35] pt-3 space-y-2.5">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-blue-500">
                CRM Object Schema Context
              </div>
              <div>
                <label className={FIELD_LABEL}>Key Properties</label>
                <textarea
                  rows={2}
                  value={sem.typeConfig.keyProperties || ''}
                  onChange={(e) => updateTypeConfig({ keyProperties: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={FIELD_LABEL}>Associations</label>
                <input
                  value={sem.typeConfig.associations || ''}
                  onChange={(e) => updateTypeConfig({ associations: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={FIELD_LABEL}>Source of Truth</label>
                <input
                  value={sem.typeConfig.sourceOfTruth || ''}
                  onChange={(e) => updateTypeConfig({ sourceOfTruth: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
            </div>
          )}

          {isExternalApp && (
            <div className="border-t border-slate-200 dark:border-[#262B35] pt-3 space-y-2.5">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-500">
                System & Integration Details
              </div>
              <div>
                <label className={FIELD_LABEL}>System Purpose</label>
                <input
                  value={sem.typeConfig.purpose || ''}
                  onChange={(e) => updateTypeConfig({ purpose: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={FIELD_LABEL}>Data Ownership</label>
                <input
                  value={sem.typeConfig.dataOwnership || ''}
                  onChange={(e) => updateTypeConfig({ dataOwnership: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={FIELD_LABEL}>Integration Requirements</label>
                <textarea
                  rows={2}
                  value={sem.typeConfig.integrationRequirements || ''}
                  onChange={(e) =>
                    updateTypeConfig({ integrationRequirements: e.target.value })
                  }
                  className={INPUT_CLS}
                />
              </div>
            </div>
          )}

          {/* Notes */}
          <div>
            <label className={FIELD_LABEL}>Notes</label>
            <textarea
              rows={2}
              value={sem.notes}
              onChange={(e) =>
                updateNodeSemantics(selectedNode.id, { notes: e.target.value }, 'coalesce')
              }
              className={INPUT_CLS}
            />
          </div>

          {/* Open Questions (auto-aggregated in Discovery Notebook) */}
          <div className="border-t border-slate-200 dark:border-[#262B35] pt-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wider text-red-500">
                <HelpCircle className="w-3.5 h-3.5" /> Open Questions ({sem.openQuestions.length})
              </span>
            </div>

            <div className="space-y-1.5">
              {sem.openQuestions.map((q) => (
                <div
                  key={q.id}
                  className="flex items-start gap-2 rounded-md border border-slate-200 dark:border-[#2C323D] bg-slate-50 dark:bg-[#111317] p-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => handleToggleQuestion(q.id)}
                    className="mt-0.5 shrink-0 text-slate-400 hover:text-emerald-500"
                  >
                    {q.resolved ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Circle className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <span
                    className={`flex-1 leading-snug ${
                      q.resolved
                        ? 'line-through text-slate-400'
                        : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {q.question}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveQuestion(q.id)}
                    className="text-slate-400 hover:text-red-500"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>

            <form onSubmit={handleAddQuestion} className="flex gap-1.5">
              <input
                value={newQuestionText}
                onChange={(e) => setNewQuestionText(e.target.value)}
                placeholder="Add discovery question..."
                className={INPUT_CLS}
              />
              <button
                type="submit"
                className="shrink-0 rounded-md bg-slate-200 dark:bg-[#252A34] px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-[#F97316] hover:text-white transition-colors"
              >
                Add
              </button>
            </form>
          </div>
        </div>
      </aside>
    );
  }

  // -------------------------------------------------------------------------
  // Nothing Selected: Active Diagram & Project Profile Settings
  // -------------------------------------------------------------------------
  return (
    <aside className="flex h-full w-80 shrink-0 flex-col border-l border-slate-200 dark:border-[#262B35] bg-white dark:bg-[#15181E]">
      <div className="border-b border-slate-200 dark:border-[#262B35] px-4 py-3">
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#F97316]">
          Diagram & Project Settings
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Select any element or connection to inspect its fields.
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Active Diagram Section */}
        <div className="space-y-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Active Diagram
          </div>
          <div>
            <label className={FIELD_LABEL}>Diagram Name</label>
            <input
              value={diagram.name}
              onChange={(e) => updateDiagramMeta(diagram.id, { name: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={FIELD_LABEL}>Architecture State</label>
            <select
              value={diagram.stateTag}
              onChange={(e) =>
                updateDiagramMeta(diagram.id, {
                  stateTag: e.target.value as Diagram['stateTag'],
                })
              }
              className={INPUT_CLS}
            >
              <option value="current_state">Current State</option>
              <option value="future_state">Future State</option>
              <option value="working">Working Draft</option>
              <option value="reference">Reference</option>
            </select>
          </div>
          <div>
            <label className={FIELD_LABEL}>Diagram Description</label>
            <textarea
              rows={4}
              value={diagram.description}
              onChange={(e) =>
                updateDiagramMeta(diagram.id, { description: e.target.value })
              }
              className={`${INPUT_CLS} resize-y leading-relaxed`}
            />
          </div>
          <button
            type="button"
            onClick={() => duplicateDiagram(diagram.id)}
            className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2C323D] bg-slate-50 dark:bg-[#1C2028] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#F97316] hover:text-[#F97316]"
          >
            <Copy className="w-3.5 h-3.5" /> Duplicate as Future-State Copy
          </button>
        </div>

        {/* Project Profile & Metadata Section */}
        <div className="border-t border-slate-200 dark:border-[#262B35] pt-4 space-y-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Project Profile & Context
          </div>
          <div>
            <label className={FIELD_LABEL}>Project Name</label>
            <input
              value={project.name}
              onChange={(e) => renameProject(project.id, e.target.value)}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={FIELD_LABEL}>CRM Profile</label>
            <select
              value={project.profile}
              onChange={(e) => updateProjectProfile(e.target.value as CRMProfile)}
              className={INPUT_CLS}
            >
              {(Object.keys(PROFILE_META) as CRMProfile[]).map((p) => (
                <option key={p} value={p}>
                  {PROFILE_META[p].label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[10.5px] text-slate-400 leading-snug">
              {PROFILE_META[project.profile].description}
            </p>
          </div>
          <div>
            <label className={FIELD_LABEL}>Customer / Organization</label>
            <input
              value={project.metadata.customerName}
              onChange={(e) =>
                updateProjectMetadata({ customerName: e.target.value })
              }
              placeholder="Client company name"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={FIELD_LABEL}>CRM Subscription & Licensing Context</label>
            <textarea
              rows={2}
              value={project.metadata.crmLicensingContext}
              onChange={(e) =>
                updateProjectMetadata({ crmLicensingContext: e.target.value })
              }
              placeholder="e.g., HubSpot Sales Pro + Marketing Pro (15 seats)"
              className={INPUT_CLS}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={FIELD_LABEL}>Industry</label>
              <input
                value={project.metadata.industry}
                onChange={(e) =>
                  updateProjectMetadata({ industry: e.target.value })
                }
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={FIELD_LABEL}>Architect</label>
              <input
                value={project.metadata.consultantName}
                onChange={(e) =>
                  updateProjectMetadata({ consultantName: e.target.value })
                }
                className={INPUT_CLS}
              />
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
};
