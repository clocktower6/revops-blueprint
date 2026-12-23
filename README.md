# RevOps Blueprint — Version 1

**Map your business. Architect your CRM.**  
A visual CRM and Revenue Operations architecture designer by **ReviseOps**.

## Overview

RevOps Blueprint is a desktop-first architecture diagramming workspace designed for CRM consultants, RevOps professionals, implementation partners, and business owners. It prioritizes fast live-discovery editing during customer screen-sharing sessions while maintaining a structured, versioned semantic data model under the hood.

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS
- **Graph Canvas:** `@xyflow/react` (v12)
- **Automatic Layout:** `dagre` (Horizontal `LR` & Vertical `TB`, container-aware)
- **State & History:** `zustand` (project-scoped 50-step Undo/Redo)
- **Icons:** `lucide-react`
- **Exports:** `html-to-image` (full-diagram PNG), `jspdf` (print-friendly PDF + inventory table)
- **Testing:** `vitest` + `jsdom`

## Setup & Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.

## Verification Commands

```bash
# TypeScript static type check
npm run typecheck

# Run automated unit & integration test suite
npm test

# Production build
npm run build

# Real-browser Playwright mount, layout, import, and export regression suite
# Prerequisites (once per machine/environment):
#   python3 -m pip install playwright
#   python3 -m playwright install chromium
npm run test:browser
```

## Implemented V1 Functionality

- **Desktop Workspace:** Collapsible searchable Element Library (left), interactive canvas with minimap/controls/breadcrumbs (center), contextual Properties Inspector (right), compact top toolbar, Presentation Mode, and Light/Dark themes.
- **Fast Live-Discovery Editing:** Drag-and-drop, click-to-add, drag connection into empty canvas to quick-create & connect, inline node and edge renaming, multi-select, copy/paste, duplicate, snap-to-grid, `Cmd/Ctrl+K` search across diagrams, right-click context menus, and H/V auto-layout.
- **RevOps Semantic Catalog:** 50+ semantic types across Business Processes, CRM, Automation, Systems & Data, People, and Containers, plus 17 application presets (HubSpot, Salesforce, Zapier, Make, LeadConduit, Airtable, QuickBooks, Marketo, Google Sheets, Slack, etc.) and custom element creation.
- **CRM Project Profiles:** HubSpot, Salesforce, CRM-Agnostic, and Custom profiles adapting terminology while keeping CRM concepts distinct, plus optional subscription/licensing context metadata.
- **3-Level Expandable Cards:** Collapsed card → in-place expanded card (without auto-repositioning unrelated elements) → complete Properties Inspector with type-specific configuration fields.
- **System Containers & Groups:** Resizable System, Department, Team, Business Unit, and Swimlane containers with automatic drag-in/drag-out membership, content collapse/expand, cross-container edges, and safe container deletion.
- **Nested Subprocess Diagrams:** Link any element to a child diagram with breadcrumb navigation and recursive independent duplication when creating future-state diagram copies.
- **Discovery Notebook:** Project-level notes, requirements, decisions, pain points, and an aggregated Open Questions view pulling unresolved questions from every element across all diagrams.
- **5 Starter Templates:** HubSpot Inbound Lead Management, Multi-Location Lead Routing & Qualification, B2B Sales Pipeline, Customer Onboarding, and CRM Systems & Integration Architecture.
- **Persistence & Exports:** Auto-saved local browser persistence with explicit write-failure detection and JSON backup prompts, runtime schema validation on import/load, full-diagram PNG, print-friendly PDF, editable JSON project export/import, and Markdown/CSV architecture inventories.

## Architecture & Data Model

`src/types/schema.ts` maintains a versioned (`schemaVersion: "1.0.0"`) domain model cleanly separated from React Flow rendering state:

- `Project` → `diagrams` (`Record<string, Diagram>`), `diagramOrder`, `profile`, `metadata`, `discoveryNotebook`, `customElements`.
- `Diagram` → `nodes` (`BlueprintNode[]`), `edges` (`BlueprintEdge[]`), `stateTag`, optional `parentDiagramId` / `parentNodeId`.
- `BlueprintNode` → `semantics` (business & technical metadata + `typeConfig` + `extensionData`) separated from `visual` (`position`, `width`, `height`, `expanded`, `collapsed`, styling).
- `BlueprintEdge` → semantic `relationshipType`, `direction`, `cardinality`, `condition`, `businessRule`, `dataTransferred`, `integrationMethod`, `frequency`, and optional `visual` overrides.

## Known Limitations (V1 Scope)

- **Local-only storage:** Projects are stored in browser `localStorage` and are not cloud-synchronized. Use **Export → Editable Project JSON** for backups or sharing across devices/browsers.
- **Desktop-first:** Optimized for desktop/laptop screen-sharing sessions rather than mobile touch editing.
- **Intentionally out of V1 scope:** AI generation/chat, automated recommendations, HubSpot API sync, authentication, real-time collaboration, billing, and full project/task management.

## Deployment (Vercel)

The repository includes `vercel.json` configured for Vite SPA builds:

1. Push the repository to GitHub.
2. Import the repository in Vercel.
3. Vercel automatically runs `npm run build` and publishes `dist/`.
