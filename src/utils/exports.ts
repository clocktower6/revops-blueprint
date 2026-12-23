import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { getViewportForBounds, Node as RFNode } from '@xyflow/react';
import {
  Diagram,
  Project,
  SCHEMA_VERSION,
  WorkspaceExportBundle,
} from '../types/schema';
import {
  getElementTypeDisplayName,
  PROFILE_META,
  RELATIONSHIP_META,
  STATUS_META,
} from '../catalog/elements';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'blueprint'
  );
}

export interface MeasuredBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Computes exact bounding box of all visible nodes AND edge paths/labels
 * using live React Flow measured dimensions whenever available.
 */
export function computeAccurateDiagramBounds(
  diagram: Diagram,
  measuredNodes?: RFNode[]
): MeasuredBounds {
  if (diagram.nodes.length === 0) {
    return { x: 0, y: 0, width: 800, height: 500 };
  }

  const measuredMap = new Map((measuredNodes || []).map((n) => [n.id, n]));
  const nodeMap = new Map(diagram.nodes.map((n) => [n.id, n]));

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const node of diagram.nodes) {
    const parent = node.containerId ? nodeMap.get(node.containerId) : undefined;
    if (parent?.visual.collapsed) continue;

    const absX = parent
      ? parent.visual.position.x + node.visual.position.x
      : node.visual.position.x;
    const absY = parent
      ? parent.visual.position.y + node.visual.position.y
      : node.visual.position.y;

    const rfNode = measuredMap.get(node.id);
    const w =
      rfNode?.measured?.width ??
      (node.isContainer ? node.visual.width || 440 : node.visual.expanded ? 292 : 244);
    const h =
      rfNode?.measured?.height ??
      (node.isContainer
        ? node.visual.collapsed
          ? 58
          : node.visual.height || 280
        : node.visual.expanded
        ? 240
        : 96);

    minX = Math.min(minX, absX);
    minY = Math.min(minY, absY);
    maxX = Math.max(maxX, absX + w);
    maxY = Math.max(maxY, absY + h);
  }

  // Account for any perimeter edge paths / curves extending slightly outside node bounding boxes
  const edgeSvg = document.querySelector(
    '.react-flow__edges'
  ) as SVGGraphicsElement | null;
  if (edgeSvg && typeof edgeSvg.getBBox === 'function') {
    try {
      const bbox = edgeSvg.getBBox();
      if (bbox.width > 0 && bbox.height > 0 && Number.isFinite(bbox.x)) {
        minX = Math.min(minX, bbox.x - 24);
        minY = Math.min(minY, bbox.y - 24);
        maxX = Math.max(maxX, bbox.x + bbox.width + 24);
        maxY = Math.max(maxY, bbox.y + bbox.height + 24);
      }
    } catch {
      // getBBox can throw if SVG has no visible paths
    }
  }

  if (!Number.isFinite(minX)) {
    return { x: 0, y: 0, width: 800, height: 500 };
  }

  return {
    x: minX,
    y: minY,
    width: Math.max(240, maxX - minX),
    height: Math.max(180, maxY - minY),
  };
}

/**
 * Captures the complete diagram (not merely the visible viewport) as a clean PNG data URL,
 * excluding handles, resizers, selection outlines, and editing UI.
 */
export async function renderCompleteDiagramPng(
  diagram: Diagram,
  captureTheme: 'dark' | 'light',
  measuredNodes?: RFNode[]
): Promise<{ dataUrl: string; width: number; height: number }> {
  const viewportEl = document.querySelector('.react-flow__viewport') as HTMLElement | null;
  if (!viewportEl) {
    throw new Error('Diagram canvas is not mounted.');
  }

  const bounds = computeAccurateDiagramBounds(diagram, measuredNodes);
  const pad = 64;
  const contentW = Math.ceil(bounds.width + pad * 2);
  const contentH = Math.ceil(bounds.height + pad * 2);

  // Cap max canvas dimensions while preserving exact aspect ratio (no excess blank space)
  const maxDim = 3600;
  const scaleClamp = Math.min(1, maxDim / Math.max(contentW, contentH));
  const imageWidth = Math.max(640, Math.round(contentW * scaleClamp));
  const imageHeight = Math.max(400, Math.round(contentH * scaleClamp));

  const transform = getViewportForBounds(
    {
      x: bounds.x - pad,
      y: bounds.y - pad,
      width: contentW,
      height: contentH,
    },
    imageWidth,
    imageHeight,
    0.1,
    2,
    0
  );

  // Temporarily switch to light theme when generating a print-friendly PDF from dark mode
  const htmlEl = document.documentElement;
  const hadDark = htmlEl.classList.contains('dark');
  const temporarilySwitchedToLight = captureTheme === 'light' && hadDark;

  document.body.classList.add('blueprint-exporting');
  if (temporarilySwitchedToLight) {
    htmlEl.classList.remove('dark');
  }

  try {
    // Allow browser to apply style recalculation before capture
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    const dataUrl = await toPng(viewportEl, {
      backgroundColor: captureTheme === 'dark' ? '#111317' : '#FFFFFF',
      width: imageWidth,
      height: imageHeight,
      pixelRatio: 2,
      style: {
        width: `${imageWidth}px`,
        height: `${imageHeight}px`,
        transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.zoom})`,
      },
      filter: (domNode) => {
        if (domNode instanceof HTMLElement) {
          if (domNode.classList.contains('blueprint-no-export')) return false;
          if (domNode.classList.contains('react-flow__handle')) return false;
          if (domNode.classList.contains('react-flow__resize-control')) return false;
        }
        return true;
      },
    });
    return { dataUrl, width: imageWidth, height: imageHeight };
  } finally {
    if (temporarilySwitchedToLight) {
      htmlEl.classList.add('dark');
    }
    document.body.classList.remove('blueprint-exporting');
  }
}

export async function exportDiagramAsPng(
  project: Project,
  diagram: Diagram,
  theme: 'dark' | 'light',
  measuredNodes?: RFNode[]
): Promise<void> {
  const { dataUrl } = await renderCompleteDiagramPng(diagram, theme, measuredNodes);
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  triggerDownload(blob, `${slugify(project.name)}-${slugify(diagram.name)}.png`);
}

export async function exportDiagramAsPdf(
  project: Project,
  diagram: Diagram,
  measuredNodes?: RFNode[]
): Promise<void> {
  const { dataUrl, width, height } = await renderCompleteDiagramPng(
    diagram,
    'light',
    measuredNodes
  );

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'letter',
  });

  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 28;

  // Header strip
  pdf.setFillColor(17, 19, 23);
  pdf.rect(0, 0, pageW, 44, 'F');
  pdf.setFillColor(249, 115, 22);
  pdf.rect(0, 42, pageW, 2, 'F');

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12.5);
  pdf.text(`${project.name}  —  ${diagram.name}`, margin, 20);

  pdf.setTextColor(180, 190, 205);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  const metaLine = [
    'RevOps Blueprint by ReviseOps',
    `Profile: ${PROFILE_META[project.profile].label}`,
    project.metadata.customerName ? `Customer: ${project.metadata.customerName}` : null,
    `Exported: ${new Date().toLocaleDateString()}`,
  ]
    .filter(Boolean)
    .join('   |   ');
  pdf.text(metaLine, margin, 34);

  // Fit complete diagram cleanly within printable region
  const availW = pageW - margin * 2;
  const availH = pageH - 64 - margin;
  const scale = Math.min(availW / width, availH / height);
  const drawW = width * scale;
  const drawH = height * scale;
  const drawX = margin + (availW - drawW) / 2;
  const drawY = 54 + (availH - drawH) / 2;

  pdf.addImage(dataUrl, 'PNG', drawX, drawY, drawW, drawH);

  // Page 2: Architecture Inventory Summary
  pdf.addPage('letter', 'landscape');
  pdf.setTextColor(17, 19, 23);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13.5);
  pdf.text(`Architecture Inventory — ${diagram.name}`, margin, 38);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(71, 85, 105);
  pdf.text(
    `${diagram.nodes.length} elements  •  ${diagram.edges.length} connections`,
    margin,
    53
  );

  let y = 74;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setFillColor(241, 245, 249);
  pdf.rect(margin, y - 12, pageW - margin * 2, 18, 'F');
  pdf.setTextColor(15, 23, 42);
  pdf.text('Element', margin + 6, y);
  pdf.text('Type', margin + 170, y);
  pdf.text('System', margin + 280, y);
  pdf.text('Status', margin + 380, y);
  pdf.text('Owner', margin + 470, y);
  pdf.text('Requirements / Notes', margin + 560, y);

  y += 18;
  pdf.setFont('helvetica', 'normal');

  for (const node of diagram.nodes) {
    if (y > pageH - 36) {
      pdf.addPage('letter', 'landscape');
      y = 44;
    }
    const typeName = getElementTypeDisplayName(
      node.semantics.elementType,
      project.profile,
      project.customElements
    );
    const statusLabel = STATUS_META[node.semantics.status].label;
    const summary = (
      node.semantics.businessRequirements ||
      node.semantics.description ||
      node.semantics.notes ||
      '—'
    )
      .replace(/\s+/g, ' ')
      .slice(0, 66);

    pdf.setTextColor(15, 23, 42);
    pdf.text(node.semantics.name.slice(0, 28), margin + 6, y);
    pdf.setTextColor(71, 85, 105);
    pdf.text(typeName.slice(0, 20), margin + 170, y);
    pdf.text((node.semantics.associatedSystem || '—').slice(0, 18), margin + 280, y);
    pdf.text(statusLabel, margin + 380, y);
    pdf.text((node.semantics.owner || '—').slice(0, 16), margin + 470, y);
    pdf.text(summary, margin + 560, y);

    pdf.setDrawColor(226, 232, 240);
    pdf.line(margin, y + 5, pageW - margin, y + 5);
    y += 18;
  }

  pdf.save(`${slugify(project.name)}-${slugify(diagram.name)}.pdf`);
}

export function serializeProjectToJson(project: Project): string {
  const bundle: WorkspaceExportBundle = {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    application: 'RevOps Blueprint',
    project,
  };
  return JSON.stringify(bundle, null, 2);
}

export function exportProjectAsJson(project: Project): void {
  const blob = new Blob([serializeProjectToJson(project)], {
    type: 'application/json',
  });
  triggerDownload(blob, `${slugify(project.name)}.revops.json`);
}

export function exportInventoryAsMarkdown(project: Project, diagram: Diagram): void {
  const nodeMap = new Map(diagram.nodes.map((n) => [n.id, n]));
  const lines: string[] = [
    `# ${project.name} — ${diagram.name}`,
    '',
    `- **Profile:** ${PROFILE_META[project.profile].label}`,
    project.metadata.customerName ? `- **Customer:** ${project.metadata.customerName}` : '',
    project.metadata.crmLicensingContext
      ? `- **CRM Licensing Context:** ${project.metadata.crmLicensingContext}`
      : '',
    `- **Exported:** ${new Date().toISOString()}`,
    '',
    '## Elements Inventory',
    '',
    '| Name | Type | Container | System | Status | Owner | Priority | Requirements / Description |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ].filter(Boolean);

  for (const node of diagram.nodes) {
    const parent = node.containerId ? nodeMap.get(node.containerId)?.semantics.name : '—';
    const typeName = getElementTypeDisplayName(
      node.semantics.elementType,
      project.profile,
      project.customElements
    );
    const desc = (node.semantics.businessRequirements || node.semantics.description || '')
      .replace(/\|/g, '\\|')
      .replace(/\n/g, ' ');
    lines.push(
      `| ${node.semantics.name} | ${typeName} | ${parent || '—'} | ${node.semantics.associatedSystem || '—'} | ${STATUS_META[node.semantics.status].label} | ${node.semantics.owner || '—'} | ${node.semantics.priority} | ${desc} |`
    );
  }

  lines.push('', '## Connections Inventory', '');
  lines.push(
    '| Source | Target | Label | Relationship | Direction | Method | Frequency | Condition / Rule |'
  );
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');

  for (const edge of diagram.edges) {
    const src = nodeMap.get(edge.source)?.semantics.name || edge.source;
    const tgt = nodeMap.get(edge.target)?.semantics.name || edge.target;
    const rel = RELATIONSHIP_META[edge.semantics.relationshipType].label;
    const cond = [edge.semantics.condition, edge.semantics.businessRule]
      .filter(Boolean)
      .join(' / ')
      .replace(/\|/g, '\\|');
    lines.push(
      `| ${src} | ${tgt} | ${edge.semantics.label || '—'} | ${rel} | ${edge.semantics.direction} | ${edge.semantics.integrationMethod || '—'} | ${edge.semantics.frequency || '—'} | ${cond || '—'} |`
    );
  }

  const nodeQuestions = diagram.nodes.flatMap((n) =>
    n.semantics.openQuestions.map((q) => ({
      node: n.semantics.name,
      question: q.question,
      resolved: q.resolved,
    }))
  );
  if (nodeQuestions.length > 0 || project.discoveryNotebook.length > 0) {
    lines.push('', '## Discovery Notes & Open Questions', '');
    for (const q of nodeQuestions) {
      lines.push(`- [${q.resolved ? 'x' : ' '}] **${q.node}:** ${q.question}`);
    }
    for (const entry of project.discoveryNotebook) {
      lines.push(
        `- **[${entry.type.toUpperCase()}] ${entry.title}:** ${entry.content.replace(/\n/g, ' ')}`
      );
    }
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  triggerDownload(blob, `${slugify(project.name)}-${slugify(diagram.name)}-inventory.md`);
}

function csvEscape(value: string): string {
  const safe = value.replace(/"/g, '""');
  return `"${safe}"`;
}

export function exportInventoryAsCsv(project: Project, diagram: Diagram): void {
  const nodeMap = new Map(diagram.nodes.map((n) => [n.id, n]));
  const rows: string[] = [
    [
      'RecordKind',
      'ID',
      'NameOrLabel',
      'TypeOrRelationship',
      'ContainerOrSource',
      'Target',
      'System',
      'Status',
      'Owner',
      'Priority',
      'RequirementsOrRule',
      'Notes',
    ]
      .map(csvEscape)
      .join(','),
  ];

  for (const node of diagram.nodes) {
    const parent = node.containerId ? nodeMap.get(node.containerId)?.semantics.name || '' : '';
    const typeName = getElementTypeDisplayName(
      node.semantics.elementType,
      project.profile,
      project.customElements
    );
    rows.push(
      [
        node.isContainer ? 'Container' : 'Element',
        node.id,
        node.semantics.name,
        typeName,
        parent,
        '',
        node.semantics.associatedSystem,
        STATUS_META[node.semantics.status].label,
        node.semantics.owner,
        node.semantics.priority,
        node.semantics.businessRequirements || node.semantics.description,
        node.semantics.notes,
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  for (const edge of diagram.edges) {
    const src = nodeMap.get(edge.source)?.semantics.name || edge.source;
    const tgt = nodeMap.get(edge.target)?.semantics.name || edge.target;
    rows.push(
      [
        'Connection',
        edge.id,
        edge.semantics.label,
        RELATIONSHIP_META[edge.semantics.relationshipType].label,
        src,
        tgt,
        edge.semantics.integrationMethod,
        edge.semantics.frequency,
        edge.semantics.direction,
        edge.semantics.cardinality,
        edge.semantics.condition || edge.semantics.businessRule,
        edge.semantics.notes,
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
  triggerDownload(blob, `${slugify(project.name)}-${slugify(diagram.name)}-inventory.csv`);
}
