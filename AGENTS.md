# RevOps Blueprint — Developer & Coding Agent Guide

This guide provides repository-specific conventions, architecture invariants, and verification commands for developers and coding agents working on **RevOps Blueprint** by **Clock Tower 6**.

## Project Overview

- **Product:** RevOps Blueprint (desktop-first visual CRM and Revenue Operations architecture designer)
- **Live Application:** https://blueprint.clocktower6.com/
- **Stack:** React 18, TypeScript 5.7, Vite 6, Tailwind CSS 3, `@xyflow/react` (v12), `dagre`, `zustand`, `html-to-image`, `jspdf`, `vitest`, Playwright Chromium.

## Architecture Invariants

1. **Preserve the Versioned Semantic Schema (`src/types/schema.ts`)**: Keep domain semantics (`NodeSemantics`, `EdgeSemantics`, `DiscoveryEntry`) cleanly separated from React Flow visual/transient state (`NodeVisualState`). Maintain backward compatibility with `SCHEMA_VERSION = '1.0.0'` project files using optional fields and `extensionData`.
2. **Validate All Untrusted Input**: Route imported or externally generated project JSON through `validateProjectObject` (`src/utils/validation.ts`) before mutating Zustand store state.
3. **Preserve 60 fps Canvas Performance & Undo/Redo**: Keep transient node drag positions and container resize bounds in local React state inside `CanvasWorkspace.tsx` and commit once on drag/resize stop. Maintain no-op guards in `setSelection` (`src/store/useBlueprintStore.ts`) to avoid React Flow `<StoreUpdater>` render loops.
4. **Maintain Design System & Theme Parity**: Preserve the charcoal/orange visual identity, large desktop editing canvas (`1280px+`), and full Light/Dark theme parity (including MiniMap, opaque edge labels, and contextual handles).
5. **Synthetic Data Only**: Use strictly synthetic company/workflow names in tests, templates, screenshots, and documentation. Never commit real customer data, PII, or credentials.

## Standard Verification Commands

```bash
# Install dependencies cleanly from lockfile
npm ci

# Static TypeScript check
npm run typecheck

# Unit & integration test suite (Vitest + jsdom)
npm test

# Production build (TypeScript check + Vite bundle)
npm run build

# Real-browser Chromium regression suite (requires Playwright + Chromium)
npm run test:browser
```

## Change Discipline

- Prefer targeted, minimal changes over sweeping refactors.
- Add regression tests for bug fixes and new user-facing interactions.
- Report actual test and build results truthfully, including any warnings or skipped checks.
- Never commit secrets, `.env.local`, or unverified production configuration changes.
