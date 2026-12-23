import React, { useEffect, useRef, useState } from 'react';
import { Handle, Node, NodeProps, Position } from '@xyflow/react';
import {
  ChevronDown,
  ChevronUp,
  Edit3,
  HelpCircle,
  Layers,
  User as UserIcon,
} from 'lucide-react';
import { BlueprintNode } from '../../types/schema';
import {
  CATEGORY_META,
  getElementTypeDisplayName,
  STATUS_META,
} from '../../catalog/elements';
import { useBlueprintStore } from '../../store/useBlueprintStore';
import { IconRenderer } from '../IconRenderer';

export type SemanticFlowNode = Node<{ blueprintNode: BlueprintNode }, 'semantic'>;

const NO_EXPAND_SELECTOR =
  'input, textarea, select, button, a, [contenteditable="true"], .react-flow__handle, [data-no-expand="true"]';

export const SemanticNode: React.FC<NodeProps<SemanticFlowNode>> = ({
  id,
  data,
  selected,
}) => {
  const node = data.blueprintNode;
  const project = useBlueprintStore((s) => s.getActiveProject());
  const editingNodeId = useBlueprintStore((s) => s.editingNodeId);
  const setEditingNodeId = useBlueprintStore((s) => s.setEditingNodeId);
  const updateNodeSemantics = useBlueprintStore((s) => s.updateNodeSemantics);
  const toggleNodeExpanded = useBlueprintStore((s) => s.toggleNodeExpanded);
  const createOrOpenSubprocess = useBlueprintStore((s) => s.createOrOpenSubprocess);

  const isEditing = editingNodeId === id;
  const [draftName, setDraftName] = useState(node.semantics.name);
  const inputRef = useRef<HTMLInputElement>(null);

  const [editingDescription, setEditingDescription] = useState(false);
  const [draftDescription, setDraftDescription] = useState(node.semantics.description);
  const descRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setDraftName(node.semantics.name);
  }, [node.semantics.name]);

  useEffect(() => {
    if (!editingDescription) {
      setDraftDescription(node.semantics.description);
    }
  }, [node.semantics.description, editingDescription]);

  useEffect(() => {
    if (!node.visual.expanded && editingDescription) {
      setEditingDescription(false);
    }
  }, [node.visual.expanded, editingDescription]);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  useEffect(() => {
    if (editingDescription && descRef.current) {
      descRef.current.focus();
      const len = descRef.current.value.length;
      descRef.current.setSelectionRange(len, len);
    }
  }, [editingDescription]);

  const commitRename = () => {
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== node.semantics.name) {
      updateNodeSemantics(id, { name: trimmed }, true);
    } else {
      setDraftName(node.semantics.name);
    }
    setEditingNodeId(null);
  };

  const commitDescription = () => {
    if (draftDescription !== node.semantics.description) {
      updateNodeSemantics(id, { description: draftDescription }, true);
    }
    setEditingDescription(false);
  };

  const cancelDescription = () => {
    setDraftDescription(node.semantics.description);
    setEditingDescription(false);
  };

  const handleCardDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isEditing || editingDescription) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest(NO_EXPAND_SELECTOR)) return;
    e.stopPropagation();
    toggleNodeExpanded(id);
  };

  const catMeta = CATEGORY_META[node.semantics.category] || CATEGORY_META.custom;
  const statusMeta = STATUS_META[node.semantics.status] || STATUS_META.existing;
  const typeLabel = getElementTypeDisplayName(
    node.semantics.elementType,
    project.profile,
    project.customElements
  );

  const unresolvedQuestions = node.semantics.openQuestions.filter((q) => !q.resolved).length;
  const hasSubprocess = Boolean(node.childDiagramId);
  const isExpanded = node.visual.expanded;

  return (
    <div
      onDoubleClick={handleCardDoubleClick}
      className={`group relative rounded-lg border transition-shadow select-none bg-white dark:bg-[#1B1F27] ${
        selected
          ? 'border-[#F97316] ring-2 ring-[#F97316]/30 shadow-lg'
          : 'border-slate-200 dark:border-[#2C323D] hover:border-slate-300 dark:hover:border-slate-600 shadow-sm'
      }`}
      style={{ width: isExpanded ? 292 : 244 }}
    >
      {/* Left category accent bar */}
      <div
        className="absolute left-0 top-0 bottom-0 w-1 rounded-l-lg"
        style={{ backgroundColor: catMeta.accent }}
      />

      {/* 4 bidirectional connection handles (ConnectionMode.Loose enables any-to-any) */}
      <Handle
        id="top"
        type="source"
        position={Position.Top}
        className="!bg-white dark:!bg-[#1B1F27] !border-slate-400 dark:!border-slate-500"
      />
      <Handle
        id="right"
        type="source"
        position={Position.Right}
        className="!bg-white dark:!bg-[#1B1F27] !border-slate-400 dark:!border-slate-500"
      />
      <Handle
        id="bottom"
        type="source"
        position={Position.Bottom}
        className="!bg-white dark:!bg-[#1B1F27] !border-slate-400 dark:!border-slate-500"
      />
      <Handle
        id="left"
        type="source"
        position={Position.Left}
        className="!bg-white dark:!bg-[#1B1F27] !border-slate-400 dark:!border-slate-500"
      />

      {/* Level 1: Collapsed Card Header */}
      <div className="pl-3.5 pr-2.5 py-2.5">
        <div className="flex items-start gap-2.5">
          <div
            className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md"
            style={{ backgroundColor: `${catMeta.accent}1A`, color: catMeta.accent }}
          >
            <IconRenderer iconKey={node.semantics.iconKey} className="w-4 h-4" />
          </div>

          <div className="min-w-0 flex-1">
            {isEditing ? (
              <input
                ref={inputRef}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={commitRename}
                onDoubleClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') commitRename();
                  if (e.key === 'Escape') {
                    setDraftName(node.semantics.name);
                    setEditingNodeId(null);
                  }
                }}
                className="nodrag w-full rounded border border-[#F97316] bg-slate-50 dark:bg-[#111317] px-1.5 py-0.5 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-none"
              />
            ) : (
              <div className="flex items-center gap-1 min-w-0">
                <div
                  title={node.semantics.name}
                  className="truncate text-[13px] font-semibold leading-tight text-slate-900 dark:text-slate-100"
                >
                  {node.semantics.name}
                </div>
                <button
                  type="button"
                  data-no-expand="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingNodeId(id);
                  }}
                  onDoubleClick={(e) => e.stopPropagation()}
                  title="Rename element (F2)"
                  aria-label="Rename element"
                  className={`nodrag blueprint-no-export flex h-4 w-4 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-100 dark:hover:bg-[#252A34] hover:text-[#F97316] transition-opacity ${
                    selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
                  }`}
                >
                  <Edit3 className="w-2.5 h-2.5" />
                </button>
              </div>
            )}

            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <span className="truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
                {typeLabel}
              </span>
              {node.semantics.associatedSystem && (
                <span className="truncate rounded bg-slate-100 dark:bg-[#252A34] px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                  {node.semantics.associatedSystem}
                </span>
              )}
            </div>
          </div>

          {/* Expand / Collapse toggle */}
          <button
            type="button"
            data-no-expand="true"
            onClick={(e) => {
              e.stopPropagation();
              toggleNodeExpanded(id);
            }}
            onDoubleClick={(e) => e.stopPropagation()}
            title={isExpanded ? 'Collapse card details (or double-click card)' : 'Expand card details (or double-click card)'}
            aria-label={isExpanded ? 'Collapse card details' : 'Expand card details'}
            className="nodrag blueprint-no-export flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-100 dark:hover:bg-[#252A34] hover:text-slate-700 dark:hover:text-slate-200"
          >
            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Status, Questions & Subprocess footer strip */}
        <div className="mt-2 flex items-center justify-between gap-1.5 border-t border-slate-100 dark:border-[#262B36] pt-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: statusMeta.dotColor }}
              title={statusMeta.label}
            />
            <span className="truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
              {statusMeta.label}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {unresolvedQuestions > 0 && (
              <span
                title={`${unresolvedQuestions} unresolved discovery question(s)`}
                className="inline-flex items-center gap-0.5 rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-red-600 dark:text-red-400"
              >
                <HelpCircle className="w-2.5 h-2.5" />
                {unresolvedQuestions}
              </span>
            )}

            {hasSubprocess && (
              <button
                type="button"
                data-no-expand="true"
                onClick={(e) => {
                  e.stopPropagation();
                  createOrOpenSubprocess(id);
                }}
                onDoubleClick={(e) => e.stopPropagation()}
                title="Open nested subprocess diagram"
                className="nodrag inline-flex items-center gap-1 rounded bg-[#F97316]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#F97316] hover:bg-[#F97316]/25 transition-colors"
              >
                <Layers className="w-2.5 h-2.5" />
                Subprocess
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Level 2: Expanded Card Body (in-place, no animation jank or auto-reflow) */}
      {isExpanded && (
        <div className="border-t border-slate-200 dark:border-[#2C323D] bg-slate-50/70 dark:bg-[#15181F] pl-3.5 pr-3 py-2.5 rounded-b-lg space-y-2 text-[11px]">
          <div data-no-expand="true">
            <div className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-400">
              Description
            </div>
            {editingDescription ? (
              <textarea
                ref={descRef}
                rows={3}
                data-no-expand="true"
                data-inline-description-input={id}
                value={draftDescription}
                onChange={(e) => setDraftDescription(e.target.value)}
                onBlur={commitDescription}
                onMouseDown={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    commitDescription();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    cancelDescription();
                  }
                }}
                placeholder="Add description..."
                className="nodrag nopan nowheel mt-1 w-full resize-y rounded border border-[#F97316] bg-white dark:bg-[#111317] px-2 py-1 text-[11px] leading-snug text-slate-900 dark:text-slate-100 outline-none select-text"
              />
            ) : (
              <div
                role="button"
                tabIndex={0}
                data-no-expand="true"
                data-inline-description={id}
                onClick={(e) => {
                  e.stopPropagation();
                  setDraftDescription(node.semantics.description);
                  setEditingDescription(true);
                }}
                onMouseDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.stopPropagation();
                    setDraftDescription(node.semantics.description);
                    setEditingDescription(true);
                  }
                }}
                title="Click to edit description (Ctrl/Cmd+Enter to save, Esc to cancel)"
                className={`nodrag nopan mt-0.5 rounded px-1 -mx-1 py-0.5 cursor-text transition-colors hover:bg-slate-200/60 dark:hover:bg-[#232833] leading-snug whitespace-pre-wrap ${
                  node.semantics.description
                    ? 'text-slate-700 dark:text-slate-300'
                    : 'italic text-slate-400 dark:text-slate-500'
                }`}
              >
                {node.semantics.description || 'Add description...'}
              </div>
            )}
          </div>

          {node.semantics.businessRequirements && (
            <div>
              <div className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-400">
                Requirements
              </div>
              <p className="mt-0.5 text-slate-700 dark:text-slate-300 leading-snug">
                {node.semantics.businessRequirements}
              </p>
            </div>
          )}

          {node.semantics.notes && (
            <div>
              <div className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-400">
                Notes
              </div>
              <p className="mt-0.5 text-slate-600 dark:text-slate-400 leading-snug">
                {node.semantics.notes}
              </p>
            </div>
          )}

          <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 dark:border-[#252A34] text-[10px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1 truncate">
              <UserIcon className="w-3 h-3 shrink-0" />
              {node.semantics.owner || 'Unassigned'}
            </span>
            <span className="uppercase font-semibold tracking-wide text-[9.5px]">
              {node.semantics.priority}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
