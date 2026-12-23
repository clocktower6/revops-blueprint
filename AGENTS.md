# RevOps Blueprint — Antigravity handoff

This is a consolidated V1 codebase generated across four Google AI Studio responses. The latest stabilization files supersede the initial files. The interrupted CanvasWorkspace component has been reassembled. The original scope is a manual desktop-first RevOps architecture editor; AI generation, CRM API integrations, authentication, and cloud persistence are intentionally out of scope.

## First task
1. Inspect the existing code; do not scaffold a replacement project.
2. Install dependencies and generate the lockfile. Run `npm run typecheck`, `npm test`, and `npm run build`; resolve actual errors in the existing code.
3. Run `npm run dev` and inspect the UI. Preserve ReviseOps charcoal/orange branding and the large editing canvas.
4. Test live editing, connecting nodes, moving/resizing containers, nested subprocess navigation, independently duplicating a current-state diagram, undo/redo, local persistence failure behavior, and exporting/reimporting a project. Use synthetic data only.
5. Verify PNG/PDF exports and presentation mode in browser. Report test results and outstanding bugs truthfully.
6. Document changes and limitations. Do not deploy or introduce new features until the functional V1 is approved.

Treat generated code as an untested baseline, not a verified release. Retain the semantic data model, stable IDs, and project schema for future AI Documentarian, architecture review, and RevOps Sandbox integration.

## Verification prior to handoff
- Dependencies installed successfully; package-lock.json is included. Prefer `npm ci`.
- TypeScript typecheck passed after aligning the drag-stop callback with React Flow's MouseEvent | TouchEvent type.
- All four test suites passed (16 tests). The missing Vite React plugin was restored.
- Production build passed. Vite reports a large-chunk warning (main chunk about 1.05 MB minified); consider lazy-loading export libraries if performance warrants it.
- Fixed the invalid toolbar width utility.
- Browser-based UX checks and real visual export inspection are still outstanding; do not confuse passing unit tests with complete user acceptance.
