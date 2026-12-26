# RevOps Blueprint — Architecture

This document describes the actual implementation architecture of **RevOps Blueprint** (`v1.0.0` on `main`), developed by **[Clock Tower 6](https://clocktower6.com/)**. Where upcoming `v1.1` capabilities are referenced, they are explicitly labeled as **in development on a feature branch** rather than deployed in production.

---

## 1. Application Structure

```text
revops-blueprint/
├── public/
│   └── favicon.svg                 # Application icon
├── src/
│   ├── main.tsx                    # Entry point mounting ErrorBoundary + App
│   ├── App.tsx                     # Root workspace shell, ReactFlowProvider, modals
│   ├── index.css                   # Tailwind base styles, cursor & handle rules
│   ├── types/
│   │   └── schema.ts               # Versioned domain model (SCHEMA_VERSION = "1.0.0")
│   ├── catalog/
│   │   └── elements.ts             # 50+ semantic element types, 17 app presets, CRM profiles
│   ├── templates/
│   │   └── starterTemplates.ts     # 5 synthetic RevOps starter architectures
│   ├── store/
│   │   └── useBlueprintStore.ts    # Zustand store, 50-step Undo/Redo, persistence orchestration
│   ├── components/
│   │   ├── TopToolbar.tsx          # Responsive single-row toolbar, project/diagram/export menus
│   │   ├── ElementLibrary.tsx      # Searchable categorized palette + custom element modal
│   │   ├── CanvasWorkspace.tsx     # React Flow canvas, drag/drop, context menus, Presentation Mode
│   │   ├── PropertiesInspector.tsx # Contextual node, edge, and diagram/project inspector
│   │   ├── DiscoveryNotebook.tsx   # Scoped Open Questions & Notes/Decisions drawer
│   │   ├── ProjectModal.tsx        # Starter templates & blank project creation modal
│   │   ├── QuickSearchModal.tsx    # Cmd/Ctrl+K cross-diagram element search
│   │   ├── ErrorBoundary.tsx       # Crash recovery with non-destructive JSON backup download
│   │   ├── IconRenderer.tsx        # Dynamic Lucide icon mapping
│   │   ├── nodes/
│   │   │   ├── SemanticNode.tsx    # 3-level expandable card, inline rename/description, contextual handles
│   │   │   └── ContainerNode.tsx   # Resizable container with collapse/expand & cross-edge badge
│   │   └── edges/
│   │       └── SemanticEdge.tsx    # Color-preserving glow, 28px hit target, opaque labels, skip-edge detours
│   ├── utils/
│   │   ├── validation.ts           # Runtime JSON schema validator & normalizer
│   │   ├── storage.ts              # Safe localStorage read/write with explicit failure reporting
│   │   ├── layout.ts               # Container-aware Dagre LR/TB layout + skip-edge detour calculation
│   │   ├── positioning.ts          # Collision-aware unoccupied placement for click-to-add
│   │   ├── diagramClone.ts         # Recursive diagram/subprocess cloning with ID remapping
│   │   ├── exports.ts              # PNG, PDF, JSON, Markdown, and CSV export generators
│   │   └── id.ts                   # Stable prefixed ID generator
│   └── __tests__/                  # Vitest + jsdom unit and integration test suites
├── tests/
│   └── browser-mount.spec.py       # Playwright Chromium real-browser regression suite
├── docs/screenshots/               # Verified application screenshots
├── vercel.json                     # Vercel SPA rewrite configuration
└── vite.config.ts                  # Vite + React build configuration
```

---

## 2. Domain Data Model (`src/types/schema.ts`)

RevOps Blueprint maintains a strict boundary between **semantic architecture data** and **React Flow rendering state**. Every project carries `schemaVersion: "1.0.0"`.

```mermaid
erDiagram
    PROJECT ||--o{ DIAGRAM : contains
    PROJECT ||--o{ DISCOVERY_ENTRY : records
    PROJECT ||--o{ CUSTOM_ELEMENT : defines
    DIAGRAM ||--o{ BLUEPRINT_NODE : contains
    DIAGRAM ||--o{ BLUEPRINT_EDGE : connects
    BLUEPRINT_NODE ||--o| DIAGRAM : links_subprocess
    BLUEPRINT_NODE ||--o{ BLUEPRINT_NODE : contains_in_container
```

### Core Entities

- **`Project`**: Top-level container holding `id`, `schemaVersion`, `name`, `description`, `profile` (`hubspot` | `salesforce` | `crm_agnostic` | `custom`), `metadata` (customer/organization, CRM licensing context, industry, consultant), `diagrams` (`Record<string, Diagram>`), `diagramOrder`, `activeDiagramId`, `discoveryNotebook`, and `customElements`.
- **`Diagram`**: Holds `id`, `name`, `description`, `stateTag` (`current_state` | `future_state`), `nodes: BlueprintNode[]`, `edges: BlueprintEdge[]`, and optional `parentDiagramId` / `parentNodeId` for nested subprocess hierarchies.
- **`BlueprintNode`**: Separates `semantics` (`elementType`, `category`, `name`, `description`, `associatedSystem`, `businessObjective`, `owner`, `businessRequirements`, `notes`, `priority`, `status`, `openQuestions`, `typeConfig`, `extensionData`) from `visual` (`position`, `width`, `height`, `expanded`, `collapsed`, `accentColor`, `backgroundTint`). Containers use `isContainer: true` and children reference `containerId`.
- **`BlueprintEdge`**: Separates `semantics` (`label`, `relationshipType`, `direction`, `cardinality`, `condition`, `businessRule`, `dataTransferred`, `integrationMethod`, `frequency`, `notes`, `extensionData`) from optional `visual` overrides (`pathStyle`, `strokeStyle`, `color`, `animated`).
- **`DiscoveryEntry`**: Structured project or diagram/node-linked entry (`note`, `requirement`, `pain_point`, `decision`, `question`) supporting `Active Diagram` and `Entire Project` scope views.

---

## 3. State Management & Data Flow (`src/store/useBlueprintStore.ts`)

Application state is centralized in a single Zustand store (`useBlueprintStore`):

- **Project-Scoped Undo/Redo**: Maintains `past` and `future` snapshot stacks (up to 50 steps per project) covering `diagrams`, `diagramOrder`, `activeDiagramId`, and `discoveryNotebook`. Continuous typing edits in the inspector use a 650 ms coalescing window so logical edits undo as a single step; completed inline card description edits commit as one discrete history action.
- **Transient 60 fps Drag/Resize Isolation**: `CanvasWorkspace.tsx` keeps live node drag positions and container resize dimensions in local React state during pointer interaction and commits a single store update (`commitNodeDragStop` / `commitContainerResize`) on release. This prevents `localStorage` thrashing and keeps Undo/Redo clean.
- **No-Op Selection Guard**: `setSelection` short-circuits identical selection arrays/IDs to prevent React Flow `<StoreUpdater>` render loops.

---

## 4. Canvas Rendering, Interaction & Layout

- **React Flow Integration (`CanvasWorkspace.tsx`)**:
  - Containers are always sorted before their children so React Flow parent-child coordinate transforms remain consistent.
  - `width`/`height` (containers) and `initialWidth`/`initialHeight` (semantic nodes) are supplied explicitly so the MiniMap renders accurately in both light and dark themes.
  - Custom node types (`SemanticNode`, `ContainerNode`) and edge type (`SemanticEdge`) read visual styling from domain semantics and theme state.
- **Contextual Connection Handles**: Unselected cards hide handle bubbles via CSS opacity without removing handle DOM nodes (preserving edge anchor geometry). Handles reveal on selected cards and dynamically highlight on valid destination cards during active connection creation or reconnection; all handles hide in Presentation Mode and visual exports.
- **Edge Routing & Readability (`SemanticEdge.tsx`, `layout.ts`)**:
  - Wide `28px` invisible hit path (`pointer` cursor) makes thin connections easy to select.
  - Selected connections derive stroke, glow, arrowhead, and draggable endpoint handle colors from the edge's effective color (including manual overrides).
  - Labels render via `<EdgeLabelRenderer>` above edge paths with opaque theme-aware backgrounds so lines never obscure text.
  - `computeSkipEdgeDetours` adds downward detours for long horizontal skip-edges that would otherwise pass behind intermediate cards.
- **Auto-Layout (`src/utils/layout.ts`)**: Runs container-aware Dagre layout (`LR` or `TB`), resizes containers around laid-out children with padding, and re-orients source/target handles (`right`/`left` for horizontal, `bottom`/`top` for vertical) via `orientEdgesForLayout`.

---

## 5. Persistence, Validation & Export Pipeline

- **Persistence (`src/utils/storage.ts`)**: Automatically serializes projects to `localStorage` (`revops_blueprint_projects_v1`). Quota or write failures surface an explicit non-blocking error banner with a **Retry Save** action and JSON backup export rather than silently losing changes.
- **Runtime Validation (`src/utils/validation.ts`)**: `validateProjectObject` normalizes and verifies schema version, diagram integrity, node/edge references, and container/subprocess links on startup and JSON import. Invalid imports are rejected without altering existing projects; valid imports auto-resolve ID/name collisions without overwriting existing work.
- **Crash Recovery (`src/components/ErrorBoundary.tsx`)**: Catches unexpected runtime errors and provides **Reload Workspace** and **Download Backup JSON** directly from `localStorage` without discarding stored projects.
- **Exports (`src/utils/exports.ts`)**:
  - **PNG**: Computes full bounding box across all rendered nodes, containers, SVG edge paths, and HTML edge labels, then captures unclipped high-DPI PNGs via `html-to-image` (`skipFonts: true` to avoid cross-origin stylesheet failures).
  - **PDF**: Compresses the captured diagram canvas to JPEG and embeds it into a landscape `jsPDF` document alongside a structured architecture inventory table (keeping standard starter templates well under 1 MB).
  - **JSON / Markdown / CSV**: Generates editable project JSON (`schemaVersion: "1.0.0"`), Markdown architecture documentation, and CSV inventories honoring active-diagram vs. entire-project discovery scoping.

---

## 6. Security Boundaries & Future AI Architecture

### Current Production (`v1.0.0`)

- **Attack Surface**: Pure static client-side SPA served over HTTPS via Vercel. No server endpoints, no server secrets, no user authentication database, and no external API calls at runtime (aside from Google Fonts stylesheet loading for `Inter`).
- **Untrusted Input Boundary**: User-imported JSON files are validated structurally before entering Zustand state; React escapes all rendered text (no `dangerouslySetInnerHTML`).

### Planned AI Integration (`v1.1` — In Development on Feature Branch)

The upcoming `v1.1` **AI Documentarian** architecture (under development on `feat/v1.1-ai-documentarian`, not yet merged to `main` or enabled in production) establishes strict server-side boundaries:

- **Server-Only Provider Layer**: LLM SDK calls (`@google/genai`) live strictly in Vercel Serverless Functions (`/api/ai/*`) behind a swappable `AiProviderAdapter` interface. API keys never enter browser bundles or client storage.
- **Session & Access Control**: Consultant access codes are exchanged server-side (`POST /api/ai/session`) for short-lived, HMAC-SHA256 signed `HttpOnly`, `Secure`, `SameSite=Strict` cookies — never persisted in `sessionStorage` or `localStorage`. Failed attempts are rate-limited per IP.
- **Fail-Closed Usage Controls**: Per-client hourly rate limits and a global daily usage ceiling are enforced via Upstash Redis, failing closed (`503`) in production if distributed state is unavailable, alongside a server-side `AI_ENABLED` / `AI_KILL_SWITCH` control.
- **Untrusted AI Output Gate**: Model responses are parsed and validated with Zod plus graph-integrity and cross-diagram complexity caps before rendering a read-only visual preview requiring explicit user approval.

---

## 7. Key Architectural Decisions & Trade-Offs

| Decision | Rationale | Trade-Off |
|---|---|---|
| **Local-first `localStorage` in `v1.0.0`** | Zero friction for live consulting sessions; no account creation or backend maintenance. | No multi-device cloud sync; relies on JSON export/import for sharing. |
| **Strict domain/view schema separation** | Keeps project JSON clean, portable, and ready for future AI generation and architecture audits. | Requires mapping domain objects to React Flow `Node[]`/`Edge[]` on render (memoized in `CanvasWorkspace`). |
| **Eagerly bundled export libraries (`jspdf`, `html-to-image`)** | Reliable offline/instant PNG & PDF export with simple Vite build config. | Produces a ~1.07 MB minified main bundle; candidate for future dynamic `import()` code-splitting. |
| **Container-aware Dagre layout** | Deterministic, readable horizontal and vertical diagrams with minimal dependencies. | Complex cyclic graphs still benefit from occasional manual node fine-tuning. |
