import React, { useEffect, useRef, useState } from 'react';
import {
  BaseEdge,
  Edge,
  EdgeLabelRenderer,
  EdgeProps,
  getBezierPath,
  getSmoothStepPath,
  getStraightPath,
} from '@xyflow/react';
import { BlueprintEdge } from '../../types/schema';
import { RELATIONSHIP_META } from '../../catalog/elements';
import { useBlueprintStore } from '../../store/useBlueprintStore';

export type SemanticFlowEdge = Edge<
  { blueprintEdge: BlueprintEdge; skipDetourY?: number },
  'semantic'
>;

export const SemanticEdge: React.FC<EdgeProps<SemanticFlowEdge>> = ({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
  markerEnd,
  markerStart,
}) => {
  const edge = data?.blueprintEdge;
  const skipDetourY = data?.skipDetourY;
  const updateEdgeSemantics = useBlueprintStore((s) => s.updateEdgeSemantics);
  const setSelection = useBlueprintStore((s) => s.setSelection);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(edge?.semantics.label || '');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(edge?.semantics.label || '');
  }, [edge?.semantics.label]);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const relMeta =
    RELATIONSHIP_META[edge?.semantics.relationshipType || 'process_transition'];

  const pathStyle = edge?.visual?.pathStyle || relMeta.defaultPath;
  const strokeStyle = edge?.visual?.strokeStyle || relMeta.defaultStroke;
  const effectiveColor = edge?.visual?.color || relMeta.defaultColor;

  let edgePath = '';
  let labelX = 0;
  let labelY = 0;

  if (skipDetourY && skipDetourY > 0 && Math.abs(targetX - sourceX) > 120) {
    const dir = targetX >= sourceX ? 1 : -1;
    const stub = 22 * dir;
    const r = 12;
    const x1 = sourceX + stub;
    const x2 = targetX - stub;
    const detourY = Math.max(sourceY, targetY) + skipDetourY;
    const dy1 = Math.max(r, detourY - sourceY);
    const dy2 = Math.max(r, detourY - targetY);

    edgePath = [
      `M ${sourceX} ${sourceY}`,
      `L ${x1 - r * dir} ${sourceY}`,
      `Q ${x1} ${sourceY} ${x1} ${sourceY + Math.min(r, dy1)}`,
      `L ${x1} ${detourY - r}`,
      `Q ${x1} ${detourY} ${x1 + r * dir} ${detourY}`,
      `L ${x2 - r * dir} ${detourY}`,
      `Q ${x2} ${detourY} ${x2} ${detourY - r}`,
      `L ${x2} ${targetY + Math.min(r, dy2)}`,
      `Q ${x2} ${targetY} ${x2 + r * dir} ${targetY}`,
      `L ${targetX} ${targetY}`,
    ].join(' ');
    labelX = (x1 + x2) / 2;
    labelY = detourY;
  } else if (pathStyle === 'bezier') {
    [edgePath, labelX, labelY] = getBezierPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
    });
  } else if (pathStyle === 'straight') {
    [edgePath, labelX, labelY] = getStraightPath({
      sourceX,
      sourceY,
      targetX,
      targetY,
    });
  } else {
    [edgePath, labelX, labelY] = getSmoothStepPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
      borderRadius: 10,
    });
  }

  const dashArray =
    strokeStyle === 'dashed'
      ? '6 4'
      : strokeStyle === 'dotted'
      ? '2 4'
      : undefined;

  const displayLabel = edge?.semantics.label || '';
  const cardinality = edge?.semantics.cardinality || '';

  const commitLabel = () => {
    updateEdgeSemantics(id, { label: draft.trim() }, true);
    setEditing(false);
  };

  return (
    <>
      {selected && (
        <path
          d={edgePath}
          fill="none"
          stroke={effectiveColor}
          strokeOpacity={0.32}
          strokeWidth={11}
          strokeLinecap="round"
          data-edge-glow={id}
          className="pointer-events-none blueprint-no-export"
        />
      )}
      <BaseEdge
        id={id}
        path={edgePath}
        interactionWidth={28}
        markerEnd={markerEnd}
        markerStart={markerStart}
        style={{
          stroke: effectiveColor,
          strokeWidth: selected ? 3 : 1.85,
          strokeDasharray: dashArray,
        }}
      />
      <EdgeLabelRenderer>
        <div
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            pointerEvents: 'all',
            zIndex: selected ? 1000 : 100,
          }}
          className="nodrag nopan"
          onClick={(e) => {
            e.stopPropagation();
            setSelection([], id);
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            setSelection([], id);
            setEditing(true);
          }}
        >
          {editing ? (
            <input
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commitLabel}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') commitLabel();
                if (e.key === 'Escape') {
                  setDraft(displayLabel);
                  setEditing(false);
                }
              }}
              placeholder="Connection label..."
              style={{ borderColor: effectiveColor }}
              className="rounded border bg-white dark:bg-[#181B20] px-2.5 py-0.5 text-[11px] font-medium text-slate-900 dark:text-slate-100 shadow-md outline-none min-w-[110px]"
            />
          ) : displayLabel || cardinality || selected ? (
            <div
              data-edge-label={id}
              data-edge-color={effectiveColor}
              title="Click to select connection • Double-click to edit label"
              style={
                selected
                  ? {
                      borderColor: effectiveColor,
                      boxShadow: `0 0 0 2px color-mix(in srgb, ${effectiveColor} 32%, transparent), 0 2px 6px rgba(15, 23, 42, 0.16)`,
                    }
                  : undefined
              }
              className={`flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] leading-snug whitespace-nowrap cursor-pointer transition-colors ${
                selected
                  ? 'font-semibold bg-white dark:bg-[#181B20] text-slate-900 dark:text-white'
                  : 'font-medium border-slate-300 dark:border-[#3A4252] bg-white dark:bg-[#181B20] text-slate-800 dark:text-slate-100 shadow-sm hover:border-slate-400 dark:hover:border-slate-400'
              }`}
            >
              <span>{displayLabel || (selected ? 'Double-click to label' : '')}</span>
              {cardinality && (
                <span className="rounded bg-blue-500/15 px-1 text-[9.5px] font-semibold text-blue-600 dark:text-blue-400">
                  {cardinality}
                </span>
              )}
            </div>
          ) : null}
        </div>
      </EdgeLabelRenderer>
    </>
  );
};
