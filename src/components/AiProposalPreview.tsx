import React, { useMemo, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  Edge,
  MarkerType,
  Node,
  ReactFlow,
  ReactFlowProvider,
} from '@xyflow/react';
import {
  AlertCircle,
  CheckCircle2,
  GitBranch,
  HelpCircle,
  Layers,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AiArchitectureProposal,
  AiProjectContext,
} from '../types/ai';
import { Diagram, Project } from '../types/schema';
import { RELATIONSHIP_META } from '../catalog/elements';
import { buildProjectFromAiProposal } from '../utils/aiValidation';
import { computeSkipEdgeDetours } from '../utils/layout';
import { SemanticNode } from './nodes/SemanticNode';
import { ContainerNode } from './nodes/ContainerNode';
import { SemanticEdge } from './edges/SemanticEdge';
import { useBlueprintStore } from '../store/useBlueprintStore';

const PREVIEW_NODE_TYPES = {
  semantic: SemanticNode,
  container: ContainerNode,
};

const PREVIEW_EDGE_TYPES = {
  semantic: SemanticEdge,
};

interface AiProposalPreviewProps {
  proposal: AiArchitectureProposal;
  context: AiProjectContext;
  meta?: {
    provider: string;
    model: string;
    latencyMs?: number;
    usage?: {
      promptTokens?: number;
      outputTokens?: number;
      totalTokens?: number;
    };
    remainingRequests: number;
    rateLimitPerHour: number;
    dailyRemaining?: number;
    dailyLimit?: number;
  };
  regenerating: boolean;
  onAccept: (project: Project) => void;
  onRegenerate: () => void;
  onReject: () => void;
}

function buildPreviewFlowGraph(diagram: Diagram): { nodes: Node[]; edges: Edge[] } {
  const memberCounts = new Map<string, number>();
  const containerChildrenMap = new Map<string, Set<string>>();
  for (const n of diagram.nodes) {
    if (n.isContainer) {
      memberCounts.set(n.id, 0);
      containerChildrenMap.set(n.id, new Set());
    }
  }
  for (const n of diagram.nodes) {
    if (!n.isContainer && n.containerId && memberCounts.has(n.containerId)) {
      memberCounts.set(n.containerId, (memberCounts.get(n.containerId) || 0) + 1);
      containerChildrenMap.get(n.containerId)!.add(n.id);
    }
  }

  const crossEdgeCounts = new Map<string, number>();
  for (const [cntId, childSet] of containerChildrenMap.entries()) {
    let ext = 0;
    for (const e of diagram.edges) {
      const sIn = childSet.has(e.source);
      const tIn = childSet.has(e.target);
      if ((sIn && !tIn) || (!sIn && tIn)) ext++;
    }
    crossEdgeCounts.set(cntId, ext);
  }

  const sorted = [
    ...diagram.nodes.filter((n) => n.isContainer),
    ...diagram.nodes.filter((n) => !n.isContainer),
  ];

  const nodes: Node[] = sorted.map((bn) => {
    if (bn.isContainer) {
      const w = bn.visual.width || 440;
      const h = bn.visual.height || 280;
      return {
        id: bn.id,
        type: 'container',
        position: bn.visual.position,
        selected: false,
        draggable: false,
        selectable: false,
        zIndex: 0,
        width: w,
        height: h,
        style: { width: w, height: h, pointerEvents: 'none' },
        data: {
          blueprintNode: bn,
          memberCount: memberCounts.get(bn.id) || 0,
          crossEdgeCount: crossEdgeCounts.get(bn.id) || 0,
        },
      };
    }

    return {
      id: bn.id,
      type: 'semantic',
      position: bn.visual.position,
      parentId: bn.containerId,
      selected: false,
      draggable: false,
      selectable: false,
      zIndex: 10,
      initialWidth: bn.visual.width || 244,
      initialHeight: 88,
      style: { pointerEvents: 'none' },
      data: {
        blueprintNode: bn,
      },
    };
  });

  const skipDetours = computeSkipEdgeDetours(diagram.nodes, diagram.edges);
  const edges: Edge[] = diagram.edges.map((be) => {
    const relMeta = RELATIONSHIP_META[be.semantics.relationshipType];
    const color = be.visual?.color || relMeta.defaultColor;
    const animated =
      be.visual?.animated !== undefined ? be.visual.animated : relMeta.defaultAnimated;
    return {
      id: be.id,
      type: 'semantic',
      source: be.source,
      target: be.target,
      sourceHandle: be.sourceHandle,
      targetHandle: be.targetHandle,
      selected: false,
      selectable: false,
      animated,
      reconnectable: false,
      zIndex: 5,
      style: { '--edge-color': color } as React.CSSProperties,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color,
        width: 16,
        height: 16,
      },
      markerStart:
        be.semantics.direction === 'bidirectional'
          ? {
              type: MarkerType.ArrowClosed,
              color,
              width: 16,
              height: 16,
            }
          : undefined,
      data: {
        blueprintEdge: be,
        skipDetourY: skipDetours[be.id],
      },
    };
  });

  return { nodes, edges };
}

export const AiProposalPreview: React.FC<AiProposalPreviewProps> = ({
  proposal,
  context,
  meta,
  regenerating,
  onAccept,
  onRegenerate,
  onReject,
}) => {
  const theme = useBlueprintStore((s) => s.theme);

  const built = useMemo(
    () => buildProjectFromAiProposal(proposal, context),
    [proposal, context]
  );

  const previewProject = built.ok ? built.project : undefined;

  const [activeDiagramId, setActiveDiagramId] = useState<string>(
    () => previewProject?.activeDiagramId || ''
  );

  const activeDiagram = useMemo(() => {
    if (!previewProject) return undefined;
    return (
      previewProject.diagrams[activeDiagramId] ||
      previewProject.diagrams[previewProject.activeDiagramId]
    );
  }, [previewProject, activeDiagramId]);

  const { nodes: flowNodes, edges: flowEdges } = useMemo(() => {
    if (!activeDiagram) return { nodes: [], edges: [] };
    return buildPreviewFlowGraph(activeDiagram);
  }, [activeDiagram]);

  if (!built.ok || !previewProject || !activeDiagram) {
    const buildErrors = built.ok ? ['Active diagram not found.'] : built.errors;
    return (
      <div className="p-5 space-y-4">
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-600 dark:text-red-300 space-y-1.5">
          <div className="font-bold flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4" />
            Unable to assemble validated blueprint preview
          </div>
          <ul className="list-disc pl-5 space-y-0.5">
            {buildErrors.map((err, idx) => (
              <li key={idx}>{err}</li>
            ))}
          </ul>
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onReject}
            className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#22262F]"
          >
            Back to Description
          </button>
          <button
            type="button"
            disabled={regenerating}
            onClick={onRegenerate}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#F97316] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#EA580C] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`} />
            Regenerate
          </button>
        </div>
      </div>
    );
  }

  const diagramsList = previewProject.diagramOrder
    .map((id) => previewProject.diagrams[id])
    .filter((d): d is Diagram => Boolean(d));

  const totalContainers =
    proposal.rootDiagram.containers.length +
    proposal.subprocesses.reduce((sum, s) => sum + s.containers.length, 0);
  const totalNodes =
    proposal.rootDiagram.nodes.length +
    proposal.subprocesses.reduce((sum, s) => sum + s.nodes.length, 0);
  const totalEdges =
    proposal.rootDiagram.edges.length +
    proposal.subprocesses.reduce((sum, s) => sum + s.edges.length, 0);

  return (
    <div className="flex flex-col max-h-[78vh]">
      {/* Summary Header */}
      <div className="px-5 py-3 border-b border-slate-200 dark:border-[#262B35] bg-slate-50/70 dark:bg-[#13161B] flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#F97316] shrink-0" />
            <h3 className="text-xs font-bold text-slate-900 dark:text-white truncate">
              Proposed Architecture: {previewProject.name}
            </h3>
            <span className="rounded bg-[#F97316]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#F97316]">
              Read-Only Preview
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            {proposal.summary}
          </p>
        </div>
        <div className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
          <span className="rounded bg-slate-200/70 dark:bg-[#232832] px-2 py-0.5">
            {totalContainers} Containers
          </span>
          <span className="rounded bg-slate-200/70 dark:bg-[#232832] px-2 py-0.5">
            {totalNodes} Elements
          </span>
          <span className="rounded bg-slate-200/70 dark:bg-[#232832] px-2 py-0.5">
            {totalEdges} Connections
          </span>
          {proposal.subprocesses.length > 0 && (
            <span className="rounded bg-slate-200/70 dark:bg-[#232832] px-2 py-0.5">
              {proposal.subprocesses.length} Subprocess
              {proposal.subprocesses.length > 1 ? 'es' : ''}
            </span>
          )}
        </div>
      </div>

      {/* Main Split: Visual Read-Only Diagram Preview + Structured Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-0 flex-1 overflow-hidden">
        {/* Left: Visual Diagram Preview */}
        <div className="lg:col-span-7 flex flex-col border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-[#262B35] min-h-[300px] lg:min-h-[420px]">
          {diagramsList.length > 1 && (
            <div className="flex items-center gap-1.5 px-3 py-2 border-b border-slate-200 dark:border-[#262B35] bg-slate-50 dark:bg-[#14171D] overflow-x-auto">
              <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              {diagramsList.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setActiveDiagramId(d.id)}
                  className={`rounded px-2 py-1 text-[10.5px] font-semibold whitespace-nowrap transition-colors ${
                    d.id === activeDiagram.id
                      ? 'bg-[#F97316] text-white'
                      : 'bg-slate-200/60 dark:bg-[#22262F] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#2C323D]'
                  }`}
                >
                  {d.parentDiagramId ? `↳ ${d.name}` : d.name}
                </button>
              ))}
            </div>
          )}

          <div
            data-testid="ai-proposal-visual-preview"
            className="relative flex-1 min-h-[300px] bg-slate-100 dark:bg-[#0F1115] blueprint-presentation"
          >
            <ReactFlowProvider key={activeDiagram.id}>
              <ReactFlow
                nodes={flowNodes}
                edges={flowEdges}
                nodeTypes={PREVIEW_NODE_TYPES}
                edgeTypes={PREVIEW_EDGE_TYPES}
                nodesDraggable={false}
                nodesConnectable={false}
                elementsSelectable={false}
                edgesReconnectable={false}
                panOnDrag={true}
                zoomOnScroll={true}
                fitView
                fitViewOptions={{ padding: 0.16 }}
                colorMode={theme}
                proOptions={{ hideAttribution: true }}
              >
                <Background
                  variant={BackgroundVariant.Dots}
                  gap={20}
                  size={1}
                  color={theme === 'dark' ? '#262B35' : '#CBD5E1'}
                />
                <Controls showInteractive={false} />
              </ReactFlow>
            </ReactFlowProvider>
          </div>
        </div>

        {/* Right: Structured Architecture Summary & Provenance */}
        <div className="lg:col-span-5 overflow-y-auto p-4 space-y-4 text-xs bg-white dark:bg-[#181B20]">
          {/* Proposed Systems / Containers */}
          {proposal.rootDiagram.containers.length > 0 && (
            <section className="space-y-1.5">
              <h4 className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Proposed Systems & Containers ({proposal.rootDiagram.containers.length})
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {proposal.rootDiagram.containers.map((c) => (
                  <span
                    key={c.tempId}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-[#2C323D] bg-slate-50 dark:bg-[#14171D] px-2 py-1 text-[11px] text-slate-700 dark:text-slate-200"
                  >
                    {c.name}
                    {c.provenance === 'assumption' && (
                      <span className="rounded bg-amber-500/15 px-1 text-[9.5px] font-semibold text-amber-600 dark:text-amber-400">
                        Assumed
                      </span>
                    )}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Proposed Elements */}
          <section className="space-y-1.5">
            <h4 className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Proposed Process Elements ({proposal.rootDiagram.nodes.length})
            </h4>
            <ul className="space-y-1">
              {proposal.rootDiagram.nodes.map((n) => (
                <li
                  key={n.tempId}
                  className="flex items-center justify-between gap-2 rounded border border-slate-200/80 dark:border-[#252A34] bg-slate-50/70 dark:bg-[#14171D] px-2.5 py-1.5"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                    {n.name}
                  </span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-semibold ${
                      n.provenance === 'confirmed'
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {n.provenance === 'confirmed' ? 'Confirmed' : 'Assumed'}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* Proposed Connections */}
          {proposal.rootDiagram.edges.length > 0 && (
            <section className="space-y-1.5">
              <h4 className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <GitBranch className="w-3 h-3" />
                Proposed Connections ({proposal.rootDiagram.edges.length})
              </h4>
              <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                {proposal.rootDiagram.edges.slice(0, 12).map((e) => {
                  const src =
                    proposal.rootDiagram.nodes.find((n) => n.tempId === e.sourceTempId)?.name ||
                    proposal.rootDiagram.containers.find((c) => c.tempId === e.sourceTempId)
                      ?.name ||
                    e.sourceTempId;
                  const tgt =
                    proposal.rootDiagram.nodes.find((n) => n.tempId === e.targetTempId)?.name ||
                    proposal.rootDiagram.containers.find((c) => c.tempId === e.targetTempId)
                      ?.name ||
                    e.targetTempId;
                  return (
                    <li
                      key={e.tempId}
                      className="rounded border border-slate-200/60 dark:border-[#252A34] px-2 py-1"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-200">{src}</span>
                      <span className="mx-1 text-[#F97316]">→</span>
                      <span className="font-medium text-slate-800 dark:text-slate-200">{tgt}</span>
                      {e.label && (
                        <span className="ml-1.5 text-slate-500 dark:text-slate-400">
                          ({e.label})
                        </span>
                      )}
                    </li>
                  );
                })}
                {proposal.rootDiagram.edges.length > 12 && (
                  <li className="text-[10.5px] text-slate-400">
                    +{proposal.rootDiagram.edges.length - 12} more connections shown on canvas
                  </li>
                )}
              </ul>
            </section>
          )}

          {/* Confirmed Requirements */}
          {proposal.confirmedRequirements.length > 0 && (
            <section className="space-y-1.5">
              <h4 className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Confirmed Requirements ({proposal.confirmedRequirements.length})
              </h4>
              <ul className="space-y-1.5">
                {proposal.confirmedRequirements.map((req, idx) => (
                  <li
                    key={idx}
                    className="rounded border border-emerald-500/25 bg-emerald-500/5 px-2.5 py-1.5"
                  >
                    <div className="font-semibold text-slate-800 dark:text-slate-100">
                      {req.title}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                      {req.content}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* AI Assumptions */}
          {proposal.assumptions.length > 0 && (
            <section className="space-y-1.5">
              <h4 className="text-[10.5px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5" />
                AI Assumptions to Confirm ({proposal.assumptions.length})
              </h4>
              <ul className="space-y-1.5">
                {proposal.assumptions.map((a, idx) => (
                  <li
                    key={idx}
                    className="rounded border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5"
                  >
                    <div className="font-semibold text-slate-800 dark:text-slate-100">
                      {a.title}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                      {a.rationale}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Open Discovery Questions */}
          {proposal.openQuestions.length > 0 && (
            <section className="space-y-1.5">
              <h4 className="text-[10.5px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400 flex items-center gap-1">
                <HelpCircle className="w-3.5 h-3.5" />
                Open Discovery Questions ({proposal.openQuestions.length})
              </h4>
              <ul className="space-y-1.5">
                {proposal.openQuestions.map((q, idx) => (
                  <li
                    key={idx}
                    className="rounded border border-sky-500/25 bg-sky-500/5 px-2.5 py-1.5"
                  >
                    <div className="font-semibold text-slate-800 dark:text-slate-100">
                      {q.question}
                    </div>
                    {q.context && (
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                        {q.context}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Subscription-Dependent Flags */}
          {proposal.subscriptionFlags.length > 0 && (
            <section className="space-y-1.5">
              <h4 className="text-[10.5px] font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400 flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5" />
                Subscription Verification Flags ({proposal.subscriptionFlags.length})
              </h4>
              <ul className="space-y-1.5">
                {proposal.subscriptionFlags.map((flag, idx) => (
                  <li
                    key={idx}
                    className="rounded border border-purple-500/25 bg-purple-500/5 px-2.5 py-1.5"
                  >
                    <div className="font-semibold text-slate-800 dark:text-slate-100">
                      {flag.feature}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                      {flag.note}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-[#262B35] px-5 py-3 bg-slate-50/70 dark:bg-[#13161B]">
        <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
          {meta
            ? [
                `Model: ${meta.model}`,
                meta.latencyMs !== undefined ? `${(meta.latencyMs / 1000).toFixed(1)}s` : null,
                meta.usage?.totalTokens ? `${meta.usage.totalTokens.toLocaleString()} tokens` : null,
                `${meta.remainingRequests}/${meta.rateLimitPerHour} hourly`,
                meta.dailyRemaining !== undefined && meta.dailyLimit !== undefined
                  ? `${meta.dailyRemaining}/${meta.dailyLimit} daily`
                  : null,
                'Existing projects are not modified.',
              ]
                .filter(Boolean)
                .join(' · ')
            : 'Accepting creates a new editable project without modifying existing projects.'}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onReject}
            disabled={regenerating}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-[#2C323D] px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#22262F] disabled:opacity-50"
          >
            <X className="w-3.5 h-3.5" />
            Reject
          </button>
          <button
            type="button"
            onClick={onRegenerate}
            disabled={regenerating}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2C323D] bg-white dark:bg-[#1E222B] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#F97316] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`} />
            {regenerating ? 'Regenerating...' : 'Regenerate'}
          </button>
          <button
            type="button"
            disabled={regenerating}
            onClick={() => onAccept(previewProject)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#F97316] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#EA580C] disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Accept & Create Project
          </button>
        </div>
      </div>
    </div>
  );
};
