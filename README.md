# RevOps Blueprint

**Map your business. Architect your CRM.**  
A visual Revenue Operations (RevOps) process mapping and CRM systems architecture application developed by **[Clock Tower 6](https://clocktower6.com/)**.

**[Launch Live Application → https://blueprint.clocktower6.com/](https://blueprint.clocktower6.com/)**

---

## Product Overview

**RevOps Blueprint** is a desktop-first architecture and process-mapping workspace built to solve a recurring problem in CRM consulting and revenue operations: general-purpose whiteboards produce disconnected boxes and arrows, while CRM admin screens hide the end-to-end customer journey.

RevOps Blueprint combines **fast, live-discovery diagramming** with a **structured, versioned semantic data model** underneath every node and connection.

### Who It Serves

- **RevOps Consultants & Implementation Partners** running live customer discovery sessions over screen-share and delivering clear current-state vs. future-state architecture specifications.
- **Solutions Architects** mapping multi-system topologies across CRM, marketing automation, middleware, billing, and BI platforms.
- **CRM Administrators & Operations Teams** documenting lifecycle stages, deal pipelines, automation triggers, ownership rules, exceptions, and unresolved business decisions in one place.

---

## Product Demonstration

Explore the live production release (`v1.0.0`) at **[https://blueprint.clocktower6.com/](https://blueprint.clocktower6.com/)** — no sign-up required.

### 1. Live Discovery Workspace (Dark Theme)

The default starter template (**HubSpot Inbound Lead Management**) illustrates lead sources, a resizable CRM system container, workflow routing, a linked nested subprocess, contextual connection handles, and the **Properties Inspector** on the right.

![RevOps Blueprint dark theme workspace showing HubSpot Inbound Lead Management diagram](docs/screenshots/workspace-dark.png)

### 2. Discovery Notebook & Open Questions (Light Theme)

The **Discovery Notebook** aggregates unresolved questions across elements and captures structured requirements, decisions, and pain points with **Active Diagram** and **Entire Project** scope filters.

![RevOps Blueprint light theme workspace with Discovery Notebook open](docs/screenshots/workspace-light-discovery.png)

### 3. Multi-System CRM Architecture Mapping

The **CRM Systems & Integration Architecture** template demonstrates platform-neutral (CRM-Agnostic) topology mapping across websites, marketing automation, core CRM objects, middleware, ERP/billing, and BI reporting.

![RevOps Blueprint showing CRM Systems and Integration Architecture template](docs/screenshots/crm-architecture-template.png)

---

## Verified Capabilities (`v1.0.0` Production)

All capabilities listed below are implemented and verified in the current `v1.0.0` production release:

- **Desktop-First Interactive Canvas**: Built on React Flow (`@xyflow/react` v12) with `grab`/`grabbing` panning, `Shift+drag` box selection, snap-to-grid, high-contrast MiniMap, zoom controls, responsive single-row toolbar (`1280px+`), Presentation Mode (auto-fit + single-line control bar), and Light/Dark themes.
- **RevOps Semantic Element Catalog**: 50+ semantic element types across **Business Processes**, **CRM**, **Automation**, **Systems & Data**, **People**, and **Containers**, plus 17 application presets (HubSpot, Salesforce, Zapier, Make, LeadConduit, Airtable, QuickBooks, Marketo, Google Sheets, Slack, Stripe, Calendly, PandaDoc, Snowflake, Intercom, Outreach, Gong) and custom element creation.
- **CRM Project Profiles**: Switch terminology cleanly between **HubSpot**, **Salesforce**, **CRM-Agnostic**, and **Custom** profiles while keeping core CRM concepts (objects, lifecycle stages, pipeline stages, workflows, associations) distinct.
- **3-Level Progressive Disclosure**:
  1. Compact semantic node card on the canvas.
  2. In-place expanded card (double-click card or chevron) with inline multiline description editing (`Ctrl/Cmd+Enter` or blur to save, `Escape` to cancel).
  3. Full **Properties Inspector** with status, priority, owner, business objective, requirements, type-specific technical configuration, and open questions.
- **First-Class Connections**: Wide `28px` hit area, color-preserving selection glow/stroke/arrowheads/handles, draggable source and target endpoint reconnection (preserving all semantics and styling), opaque high-contrast labels rendered above paths, and contextual handles that appear only when needed.
- **Containers & Nested Subprocess Diagrams**: Resizable System, Department, Team, Business Unit, and Swimlane containers with automatic drag-in/drag-out membership and collapse/expand; link any element to a nested subprocess diagram with breadcrumb navigation and recursive independent duplication for future-state modeling.
- **Orientation-Aware Auto-Layout**: Container-aware Horizontal (`LR`) and Vertical (`TB`) Dagre layout with orientation-aligned handles and skip-edge routing detours.
- **Discovery Notebook**: Capture project-level and element-linked notes, requirements, pain points, and decisions alongside an aggregated Open Questions list synced with toolbar badge counts.
- **Local Persistence, Exports & Validated Import**:
  - Automatic browser `localStorage` persistence with explicit write-failure alerts and a React `ErrorBoundary` offering non-destructive JSON backup recovery.
  - Full-diagram **PNG** (Light/Dark), compressed print-friendly **PDF** with architecture inventory table, scoped **Markdown** and **CSV** inventories, and **Editable Project JSON** export/import with runtime schema validation and non-destructive collision handling.
- **5 Built-In Synthetic Starter Templates**: HubSpot Inbound Lead Management, Multi-Location Lead Routing & Qualification, B2B Sales Pipeline, Customer Onboarding, and CRM Systems & Integration Architecture.

> **Note on AI Capabilities**: AI-assisted diagram generation (**AI Documentarian**, planned for `v1.1`) is currently in active development on a separate feature branch and is **not** enabled on the public `v1.0.0` production release. See [ROADMAP.md](ROADMAP.md) for details.

---

## Technical Overview

### Technology Stack

| Layer | Technologies |
|---|---|
| **UI & Language** | React 18, TypeScript 5.7, Vite 6, Tailwind CSS 3 |
| **Diagram Engine** | `@xyflow/react` (v12), `dagre` (container-aware auto-layout) |
| **State Management** | `zustand` (project-scoped 50-step Undo/Redo history) |
| **Exports & Icons** | `html-to-image` (PNG), `jspdf` (PDF), `lucide-react` |
| **Testing** | `vitest` + `jsdom` (unit/integration), Playwright + Chromium (real-browser regression) |
| **Hosting** | Static SPA deployment on Vercel (`vercel.json`) |

### High-Level Architecture (`v1.0.0`)

```mermaid
flowchart LR
    UI["Workspace UI\n(TopToolbar, ElementLibrary,\nCanvasWorkspace, Inspector, Notebook)"]
    STORE["Zustand Store\n(useBlueprintStore.ts)\n50-Step Undo/Redo"]
    MODEL["Versioned Domain Model\n(schemaVersion: 1.0.0)\nValidation & Cloning"]
    LAYOUT["Layout & Positioning\n(Dagre LR/TB, Skip-Edge Detours)"]
    STORAGE["Browser localStorage\n(Validated Read/Write\n+ Error Recovery)"]
    EXPORTS["Export Pipeline\n(PNG, PDF, JSON,\nMarkdown, CSV)"]

    UI <--> STORE
    STORE --> MODEL
    STORE --> LAYOUT
    STORE <--> STORAGE
    STORE --> EXPORTS
```

### Architecture & Security Highlights

- **Domain/View Separation**: `src/types/schema.ts` keeps business/technical semantics (`NodeSemantics`, `EdgeSemantics`, `DiscoveryEntry`) strictly separated from React Flow rendering state (`NodeVisualState`, transient drag/resize state).
- **Runtime Validation Boundary**: All stored and imported JSON projects pass through `validateProjectObject` (`src/utils/validation.ts`) before entering application state, preventing malformed files from corrupting existing work.
- **Client-Side Privacy (`v1.0.0`)**: The `v1.0.0` production application runs entirely in the browser with no backend database, no user tracking, and no third-party telemetry. Project data stays on the user's device unless exported.
- **Planned AI Security Architecture (`v1.1` in development)**: Designed with server-side provider adapters (no client-side API keys), `HttpOnly`/`Secure`/`SameSite=Strict` signed session cookies, failed-auth rate limiting, fail-closed distributed rate limiting, global daily usage ceilings, and strict schema validation of untrusted AI output. See [ARCHITECTURE.md](ARCHITECTURE.md).

---

## Developer Instructions

### Prerequisites

- **Node.js** 20+ (tested on Node 22) and **npm**
- **Python 3.10+** and **Playwright Chromium** (optional, required only for the real-browser regression suite)

### Installation & Local Development

```bash
# 1. Clone the repository
git clone https://github.com/clocktower6/revops-blueprint.git
cd revops-blueprint

# 2. Install dependencies from package-lock.json
npm ci

# 3. Start the local Vite dev server
npm run dev
```

Open `http://localhost:5173` in a desktop browser.

### Environment Variables

The `v1.0.0` production application is a self-contained client-side SPA and **requires no environment variables** to run, build, or test locally.

### Testing & Production Build

```bash
# Static TypeScript type check
npm run typecheck

# Unit & integration test suite (Vitest + jsdom)
npm test

# Production build (TypeScript check + Vite bundle -> dist/)
npm run build

# Preview production build locally
npm run preview

# Real-browser Chromium regression suite (optional one-time setup):
#   python3 -m pip install playwright
#   python3 -m playwright install chromium
npm run test:browser
```

---

## Current Limitations (`v1.0.0`)

- **Local-Only Browser Storage**: Projects persist in browser `localStorage` and are not cloud-synchronized. Use **Export → Editable Project JSON** for backups or sharing across devices.
- **Desktop-First Layout**: Designed for desktop/laptop discovery and architecture sessions (`1280px+`) rather than mobile touch editing.
- **Bundle Size**: The main production chunk is ~1.07 MB minified (~325 KB gzipped) because PDF/PNG export and layout libraries (`jspdf`, `html-to-image`, `dagre`) are bundled eagerly.
- **Export Font Fallback**: PNG/PDF capture uses `skipFonts: true` for reliable offline/cross-origin rendering, falling back to system sans-serif if `Inter` is not installed locally.

---

## Documentation

- **[ARCHITECTURE.md](ARCHITECTURE.md)** — Detailed application structure, domain model, canvas rendering, persistence, export pipeline, and security boundaries.
- **[CHANGELOG.md](CHANGELOG.md)** — Verified release history.
- **[ROADMAP.md](ROADMAP.md)** — Completed milestones, in-progress `v1.1` work, and exploratory future ideas.
- **[SECURITY.md](SECURITY.md)** — Responsible vulnerability reporting and security policy.
- **[CONTRIBUTING.md](CONTRIBUTING.md)** — Feedback, bug reports, feature requests, and contribution policy.

---

## Release Status, Ownership & Licensing

- **Current Production Release**: `v1.0.0` ([GitHub Release](https://github.com/clocktower6/revops-blueprint/releases/tag/v1.0.0))
- **Live Application**: [https://blueprint.clocktower6.com/](https://blueprint.clocktower6.com/)
- **Developer & Portfolio**: [Clock Tower 6](https://clocktower6.com/)

**Copyright © 2026 Clock Tower 6. All rights reserved.**

This repository is publicly visible for portfolio review, evaluation, and transparency. **It is not open-source software.** No license is granted to copy, modify, redistribute, sublicense, or commercially use this codebase without prior written permission from Clock Tower 6. Third-party dependencies remain subject to their respective licenses.
