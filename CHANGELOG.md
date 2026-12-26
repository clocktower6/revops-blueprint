# Changelog

All notable changes to **RevOps Blueprint** are documented in this file.

## [1.0.0] - 2026-12-23

Initial production release of **RevOps Blueprint** — *Map your business. Architect your CRM.* by **[Clock Tower 6](https://clocktower6.com/)**.

### Added
- **Desktop-First RevOps Workspace**: Collapsible searchable Element Library, interactive React Flow canvas (`grab`/`grabbing` panning, `Shift+drag` box selection, snap-to-grid, high-contrast MiniMap, zoom controls, breadcrumb navigation), contextual Properties Inspector, responsive single-row Top Toolbar (`1280px+`), and Light/Dark themes.
- **RevOps Semantic Catalog & CRM Profiles**: 50+ semantic element types across Business Processes, CRM, Automation, Systems & Data, People, and Containers, 17 application presets, custom element creation, and CRM profile vocabulary switching (HubSpot, Salesforce, CRM-Agnostic, Custom).
- **Live Customer Discovery Editing**:
  - Unoccupied click-to-add placement (preserving deliberate drag-and-drop container membership), drag-from-handle to empty canvas quick-create & connect, inline node renaming (dedicated pencil button, `F2`, context menu, or Inspector), right-click context menus, `Cmd/Ctrl+K` cross-diagram search, and 50-step project-scoped Undo/Redo.
  - **3-Level Expandable Cards**: Double-click anywhere on a card (or click the chevron) to expand/collapse in-place; inline multiline description editing inside expanded cards (`Ctrl/Cmd+Enter` or blur to save, `Escape` to cancel, immediate Properties Inspector sync, single-step Undo/Redo).
  - **First-Class Connections**: Wide `28px` click hit area, color-preserving selected glow/stroke/arrowheads/endpoint handles, draggable source & target endpoint reconnection (preserving all semantics and styling with Undo/Redo and safe cancel), opaque high-contrast labels stacked above paths, and deletion via `Delete`/`Backspace`, context menu, or Inspector.
  - **Contextual Connection Handles**: Hidden on unselected cards without disrupting layout, revealed on selected cards, and dynamically revealed/highlighted on hovered destination cards during active connection creation or reconnection; hidden in Presentation Mode and visual exports.
- **Containers, Subprocesses & Duplication**: Resizable containers with header-click selection and child position preservation, collapse/expand with cross-edge counts, nested subprocess diagrams with breadcrumb navigation, and independent diagram/subprocess duplication without repeated `(Future State)` suffixes.
- **Orientation-Aware Auto-Layout & Presentation Mode**: Container-aware Horizontal (`LR`) and Vertical (`TB`) Dagre auto-layout with orientation-aligned handles and downward horizontal skip-edge detours; Presentation Mode auto-fits the diagram with a single-line floating control bar.
- **Discovery Notebook & Local Persistence**: Active-diagram and entire-project scope filters for Open Questions and Notes & Decisions (synced with toolbar badge counts), automatic `localStorage` persistence with explicit write-failure banners, runtime schema validation, and a React `ErrorBoundary` offering non-destructive `localStorage` JSON backup recovery.
- **Exports & Validated JSON Import**: Unclipped Light/Dark PNG exports, compressed print-friendly PDF + inventory table, scoped Markdown & CSV architecture inventories, and Editable Project JSON export/import that rejects malformed/unsupported files and prevents overwriting existing projects.
- **Starter Templates**: 5 synthetic starter architectures (HubSpot Inbound Lead Management, Multi-Location Lead Routing & Qualification, B2B Sales Pipeline, Customer Onboarding, CRM Systems & Integration Architecture).
- **Automated Verification**: 28 Vitest unit/integration tests and a 16-check real-browser Chromium Playwright regression suite (`npm run test:browser`).

### Known Limitations (V1 Scope)
- **Local-Only Browser Storage**: Projects persist in browser `localStorage` and are not cloud-synchronized. Use **Export → Editable Project JSON** for backups or sharing across devices/browsers.
- **Desktop-First**: Optimized for desktop/laptop screen-sharing sessions rather than mobile touch editing.
- **Bundle Size**: Production build emits a Vite large-chunk warning (~1.07 MB minified main chunk) due to bundled export/layout libraries (`jspdf`, `html-to-image`, `dagre`).
- **Export Font Fallback**: Visual exports use `skipFonts: true` to guarantee error-free offline/cross-origin capture, falling back to system sans-serif when `Inter` is not locally installed.
- **Out of V1 Scope**: AI generation/chat, CRM API integrations, user authentication, and real-time multi-user collaboration.
