import { toJpeg, toPng } from 'html-to-image';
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

  // Account for ALL rendered SVG edge paths / curves extending outside node bounding boxes
  const edgePaths = document.querySelectorAll('.react-flow__edge-path');
  edgePaths.forEach((el) => {
    const pathEl = el as SVGGraphicsElement;
    if (typeof pathEl.getBBox === 'function') {
      try {
        const bbox = pathEl.getBBox();
        if (
          (bbox.width > 0 || bbox.height > 0) &&
          Number.isFinite(bbox.x) &&
          Number.isFinite(bbox.y)
        ) {
          minX = Math.min(minX, bbox.x - 36);
          minY = Math.min(minY, bbox.y - 36);
          maxX = Math.max(maxX, bbox.x + bbox.width + 36);
          maxY = Math.max(maxY, bbox.y + bbox.height + 36);
        }
      } catch {
        // getBBox can throw if SVG path is hidden or empty
      }
    }
  });

  // Also account for HTML edge labels rendered in .react-flow__edgelabel-renderer
  const edgeLabelEls = document.querySelectorAll('.react-flow__edgelabel-renderer > div');
  edgeLabelEls.forEach((el) => {
    const htmlEl = el as HTMLElement;
    const transform = htmlEl.style.transform || '';
    const matches = Array.from(
      transform.matchAll(/translate\(\s*(-?\d+(?:\.\d+)?)px\s*,\s*(-?\d+(?:\.\d+)?)px\s*\)/g)
    );
    const last = matches[matches.length - 1];
    if (last) {
      const cx = parseFloat(last[1]);
      const cy = parseFloat(last[2]);
      if (Number.isFinite(cx) && Number.isFinite(cy)) {
        const halfW = Math.max(48, (htmlEl.offsetWidth || 120) / 2);
        const halfH = Math.max(16, (htmlEl.offsetHeight || 28) / 2);
        minX = Math.min(minX, cx - halfW - 16);
        minY = Math.min(minY, cy - halfH - 16);
        maxX = Math.max(maxX, cx + halfW + 16);
        maxY = Math.max(maxY, cy + halfH + 16);
      }
    }
  });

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
 * Captures the complete diagram (not merely the visible viewport) as a clean PNG or JPEG data URL,
 * excluding handles, resizers, selection outlines, and editing UI.
 */
async function renderCompleteDiagramImage(
  diagram: Diagram,
  captureTheme: 'dark' | 'light',
  measuredNodes?: RFNode[],
  options?: {
    format?: 'png' | 'jpeg';
    quality?: number;
    maxDim?: number;
    pixelRatio?: number;
  }
): Promise<{ dataUrl: string; width: number; height: number }> {
  const viewportEl = document.querySelector('.react-flow__viewport') as HTMLElement | null;
  if (!viewportEl) {
    throw new Error('Diagram canvas is not mounted.');
  }

  const format = options?.format || 'png';
  const quality = options?.quality ?? 0.9;
  const maxDim = options?.maxDim ?? 3200;
  const pixelRatio = options?.pixelRatio ?? 2;

  const bounds = computeAccurateDiagramBounds(diagram, measuredNodes);
  const pad = 80;
  const contentW = Math.ceil(bounds.width + pad * 2);
  const contentH = Math.ceil(bounds.height + pad * 2);

  // Cap max canvas dimensions while preserving exact aspect ratio (no excess blank space)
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

    const captureOpts = {
      backgroundColor: captureTheme === 'dark' ? '#111317' : '#FFFFFF',
      width: imageWidth,
      height: imageHeight,
      pixelRatio,
      quality,
      skipFonts: true,
      style: {
        width: `${imageWidth}px`,
        height: `${imageHeight}px`,
        transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.zoom})`,
      },
      filter: (domNode: HTMLElement) => {
        if (domNode instanceof HTMLElement) {
          if (domNode.classList.contains('blueprint-no-export')) return false;
          if (domNode.classList.contains('react-flow__handle')) return false;
          if (domNode.classList.contains('react-flow__resize-control')) return false;
        }
        return true;
      },
    };

    const dataUrl =
      format === 'jpeg'
        ? await toJpeg(viewportEl, captureOpts)
        : await toPng(viewportEl, captureOpts);

    return { dataUrl, width: imageWidth, height: imageHeight };
  } finally {
    if (temporarilySwitchedToLight) {
      htmlEl.classList.add('dark');
    }
    document.body.classList.remove('blueprint-exporting');
  }
}

export async function renderCompleteDiagramPng(
  diagram: Diagram,
  captureTheme: 'dark' | 'light',
  measuredNodes?: RFNode[]
): Promise<{ dataUrl: string; width: number; height: number }> {
  return renderCompleteDiagramImage(diagram, captureTheme, measuredNodes, {
    format: 'png',
    maxDim: 3200,
    pixelRatio: 2,
  });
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
  // Capture high-clarity print-ready JPEG (~220+ DPI on US Letter landscape)
  // to keep PDF file sizes crisp and compact (well under 5 MB).
  const { dataUrl, width, height } = await renderCompleteDiagramImage(
    diagram,
    'light',
    measuredNodes,
    {
      format: 'jpeg',
      quality: 0.9,
      maxDim: 2200,
      pixelRatio: 1.5,
    }
  );

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'letter',
    compress: true,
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
    'RevOps Blueprint by Clock Tower 6',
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

  pdf.addImage(dataUrl, 'JPEG', drawX, drawY, drawW, drawH, undefined, 'MEDIUM');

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

export function buildInventoryMarkdown(project: Project, diagram: Diagram): string {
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
  const relevantNotebookEntries = project.discoveryNotebook.filter(
    (entry) => !entry.linkedDiagramId || entry.linkedDiagramId === diagram.id
  );

  if (nodeQuestions.length > 0 || relevantNotebookEntries.length > 0) {
    lines.push('', '## Discovery Notes & Open Questions', '');
    for (const q of nodeQuestions) {
      lines.push(`- [${q.resolved ? 'x' : ' '}] **${q.node}:** ${q.question}`);
    }
    for (const entry of relevantNotebookEntries) {
      const scopeTag = entry.linkedDiagramId ? '' : ' (Project-level)';
      lines.push(
        `- **[${entry.type.toUpperCase()}]${scopeTag} ${entry.title}:** ${entry.content.replace(/\n/g, ' ')}`
      );
    }
  }

  return lines.join('\n');
}

export function exportInventoryAsMarkdown(project: Project, diagram: Diagram): void {
  const md = buildInventoryMarkdown(project, diagram);
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  triggerDownload(blob, `${slugify(project.name)}-${slugify(diagram.name)}-inventory.md`);
}

function csvEscape(value: string): string {
  const safe = value.replace(/"/g, '""');
  return `"${safe}"`;
}

export function buildInventoryCsv(project: Project, diagram: Diagram): string {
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

  for (const node of diagram.nodes) {
    for (const q of node.semantics.openQuestions) {
      rows.push(
        [
          'OpenQuestion',
          q.id,
          q.question,
          'Node Open Question',
          node.semantics.name,
          '',
          node.semantics.associatedSystem,
          q.resolved ? 'Resolved' : 'Open',
          node.semantics.owner,
          node.semantics.priority,
          '',
          '',
        ]
          .map(csvEscape)
          .join(',')
      );
    }
  }

  const relevantNotebookEntries = project.discoveryNotebook.filter(
    (entry) => !entry.linkedDiagramId || entry.linkedDiagramId === diagram.id
  );
  for (const entry of relevantNotebookEntries) {
    const linkedNodeName = entry.linkedNodeId
      ? nodeMap.get(entry.linkedNodeId)?.semantics.name || ''
      : '';
    rows.push(
      [
        'DiscoveryNote',
        entry.id,
        entry.title,
        entry.type,
        linkedNodeName || (entry.linkedDiagramId ? diagram.name : 'Project-level'),
        '',
        '',
        entry.type === 'question' ? (entry.resolved ? 'Resolved' : 'Open') : '',
        '',
        '',
        entry.content,
        '',
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  return rows.join('\n');
}

export function exportInventoryAsCsv(project: Project, diagram: Diagram): void {
  const csv = buildInventoryCsv(project, diagram);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  triggerDownload(blob, `${slugify(project.name)}-${slugify(diagram.name)}-inventory.csv`);
}
