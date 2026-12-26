# RevOps Blueprint — Roadmap

This roadmap outlines completed milestones, currently planned work, and exploratory future ideas for **RevOps Blueprint** by **[Clock Tower 6](https://clocktower6.com/)**.

> **Disclaimer**: Planned and exploratory items represent current product direction, not binding commitments or scheduled release dates. Priorities may change based on consulting engagements and user feedback.

---

## Completed — `v1.0.0` (Production)

Live at **[https://blueprint.clocktower6.com/](https://blueprint.clocktower6.com/)**.

- Desktop-first interactive RevOps canvas (`@xyflow/react` v12) with Light/Dark themes and Presentation Mode.
- 50+ semantic RevOps element types, 17 application presets, custom elements, and CRM profile vocabulary switching (HubSpot, Salesforce, CRM-Agnostic, Custom).
- 3-level progressive disclosure cards (double-click expand/collapse, inline multiline description editing, full Properties Inspector).
- First-class connections (wide hit target, color-preserving selection glow, draggable endpoint reconnection, opaque labels above paths, contextual handles).
- Resizable system/department/swimlane containers, nested subprocess diagrams with breadcrumb navigation, and independent current-state/future-state duplication.
- Container-aware Horizontal (`LR`) and Vertical (`TB`) Dagre auto-layout with skip-edge detours.
- Scoped Discovery Notebook (Active Diagram vs. Entire Project) with aggregated Open Questions.
- Auto-saved `localStorage` persistence with failure recovery, runtime JSON validation, and PNG, PDF, JSON, Markdown, and CSV exports.
- 5 synthetic starter architecture templates and automated unit + Chromium Playwright regression suites.

---

## Planned / In Progress — `v1.1` (AI Documentarian)

Currently under incremental development on a separate feature branch (`feat/v1.1-ai-documentarian`) and **not yet enabled in public production**.

- **Natural-Language Architecture Generation**: Translate business descriptions and discovery notes into validated, editable blueprints with explicit provenance distinguishing confirmed requirements, AI assumptions, unresolved discovery questions, and subscription-dependent flags.
- **Read-Only Visual Proposal Preview**: Review proposed diagrams and summaries before accepting, regenerating, or rejecting without altering existing projects.
- **Server-Side Security & Governance**: Server-only AI provider layer, signed `HttpOnly` session cookies, failed-auth rate limiting, fail-closed distributed rate limiting, global daily usage ceilings, and a server-side kill switch.
- **Guided Discovery Questionnaire** *(planned next phase)*: Optional adaptive discovery prompts for consultants and stakeholders who prefer structured input over blank-page descriptions.
- **Targeted AI-Assisted Editing** *(planned next phase)*: Scoped, reviewable, single-undo change proposals that preserve existing node IDs, manual positions, and unrelated project data.

---

## Exploratory / Potential Future Directions (Uncommitted)

These ideas are exploratory and are not currently scheduled:

- **Architecture Review & Licensing Intelligence (`v1.2+` concept)**: Automated gap analysis, CRM best-practice checks, and subscription entitlement verification (e.g., HubSpot tier mapping).
- **Bundle Code-Splitting & Dependency Modernization**: Lazy-loading PDF/PNG export libraries to reduce initial JS bundle size and upgrading major dependency versions (`jspdf`, `vitest`, `jsdom`).
- **Cloud Workspace Sync & Team Sharing**: Optional authenticated cloud storage and shareable read-only architecture links.
- **CRM Metadata Import**: Read-only schema/pipeline discovery import from connected CRM sandboxes.
