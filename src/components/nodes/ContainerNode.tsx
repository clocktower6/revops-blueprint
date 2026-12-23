import React, { useEffect, useRef, useState } from 'react';
import { Handle, Node, NodeProps, NodeResizer, Position } from '@xyflow/react';
import { ChevronDown, ChevronRight, Layers } from 'lucide-react';
import { BlueprintNode } from '../../types/schema';
import { useBlueprintStore } from '../../store/useBlueprintStore';
import { IconRenderer } from '../IconRenderer';

export type ContainerFlowNode = Node<
  { blueprintNode: BlueprintNode; memberCount: number; crossEdgeCount: number },
  'container'
>;

const KIND_LABELS: Record<string, string> = {
  system: 'System',
  department: 'Department',
  team: 'Team',
  business_unit: 'Business Unit',
  swimlane: 'Swimlane',
  logical_group: 'Group',
};

export const ContainerNode: React.FC<NodeProps<ContainerFlowNode>> = ({
  id,
  data,
  selected,
}) => {
  const node = data.blueprintNode;
  const memberCount = data.memberCount;
  const crossEdgeCount = data.crossEdgeCount;
  const setSelection = useBlueprintStore((s) => s.setSelection);
  const editingNodeId = useBlueprintStore((s) => s.editingNodeId);
  const setEditingNodeId = useBlueprintStore((s) => s.setEditingNodeId);
  const updateNodeSemantics = useBlueprintStore((s) => s.updateNodeSemantics);
  const toggleContainerCollapsed = useBlueprintStore((s) => s.toggleContainerCollapsed);
  const commitContainerResize = useBlueprintStore((s) => s.commitContainerResize);

  const isEditing = editingNodeId === id;
  const [draftName, setDraftName] = useState(node.semantics.name);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraftName(node.semantics.name);
  }, [node.semantics.name]);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const commitRename = () => {
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== node.semantics.name) {
      updateNodeSemantics(id, { name: trimmed }, true);
    } else {
      setDraftName(node.semantics.name);
    }
    setEditingNodeId(null);
  };

  const accent = node.visual.accentColor || '#F97316';
  const isCollapsed = Boolean(node.visual.collapsed);
  const kindLabel = KIND_LABELS[node.semantics.containerKind || 'system'] || 'Group';

  return (
    <div
      className={`relative h-full w-full rounded-xl border-2 transition-colors ${
        selected
          ? 'border-[#F97316] shadow-md'
          : 'border-dashed border-slate-300 dark:border-[#373E4C]'
      }`}
      style={{
        backgroundColor: isCollapsed ? `${accent}14` : `${accent}0B`,
      }}
    >
      {!isCollapsed && (
        <NodeResizer
          isVisible={selected}
          minWidth={260}
          minHeight={160}
          lineClassName="!border-[#F97316]"
          handleClassName="!h-3 !w-3 !bg-[#F97316] !border-2 !border-white dark:!border-[#111317] !rounded-sm"
          onResizeEnd={(_event, params) => {
            commitContainerResize(id, {
              x: params.x,
              y: params.y,
              width: params.width,
              height: params.height,
            });
          }}
        />
      )}

      <Handle
        id="top"
        type="source"
        position={Position.Top}
        className="!bg-white dark:!bg-[#181B20] !border-slate-400"
      />
      <Handle
        id="right"
        type="source"
        position={Position.Right}
        className="!bg-white dark:!bg-[#181B20] !border-slate-400"
      />
      <Handle
        id="bottom"
        type="source"
        position={Position.Bottom}
        className="!bg-white dark:!bg-[#181B20] !border-slate-400"
      />
      <Handle
        id="left"
        type="source"
        position={Position.Left}
        className="!bg-white dark:!bg-[#181B20] !border-slate-400"
      />

      {/* Container Header Bar */}
      <div
        onMouseDown={(e) => {
          if (!e.shiftKey && !selected) {
            setSelection([id], null);
          }
        }}
        className={`flex items-center justify-between gap-2 px-3 py-2 cursor-grab active:cursor-grabbing border-slate-200/80 dark:border-[#2C323D]/90 bg-white/95 dark:bg-[#181B20]/95 backdrop-blur-sm ${
          isCollapsed ? 'rounded-[10px]' : 'rounded-t-[10px] border-b'
        }`}
        style={{ borderTop: `3px solid ${accent}` }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleContainerCollapsed(id);
            }}
            title={isCollapsed ? 'Expand container contents' : 'Collapse container contents'}
            className="nodrag blueprint-no-export flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-[#252A34]"
          >
            {isCollapsed ? (
              <ChevronRight className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          <div
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded"
            style={{ backgroundColor: `${accent}20`, color: accent }}
          >
            <IconRenderer iconKey={node.semantics.iconKey} className="w-3.5 h-3.5" />
          </div>

          {isEditing ? (
            <input
              ref={inputRef}
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') commitRename();
                if (e.key === 'Escape') {
                  setDraftName(node.semantics.name);
                  setEditingNodeId(null);
                }
              }}
              className="nodrag rounded border border-[#F97316] bg-white dark:bg-[#111317] px-1.5 py-0.5 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-none"
            />
          ) : (
            <span
              onDoubleClick={(e) => {
                e.stopPropagation();
                setEditingNodeId(id);
              }}
              title="Double-click to rename container"
              className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100"
            >
              {node.semantics.name}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
            style={{ backgroundColor: `${accent}1C`, color: accent }}
          >
            {kindLabel}
          </span>
          <span className="inline-flex items-center gap-1 rounded bg-slate-100 dark:bg-[#252A34] px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
            <Layers className="w-2.5 h-2.5" />
            {memberCount}
            {isCollapsed && memberCount > 0
              ? ` hidden${crossEdgeCount > 0 ? ` • ${crossEdgeCount} ext` : ''}`
              : ''}
          </span>
        </div>
      </div>

      {!isCollapsed && memberCount === 0 && (
        <div className="pointer-events-none flex h-[calc(100%-44px)] items-center justify-center p-4 text-center text-xs text-slate-400 dark:text-slate-500">
          Drag elements into this container to group them
        </div>
      )}
    </div>
  );
};
