# Animation Improvement Plans (`UserList` & Modals)

Generated from `/find-animation-opportunities` + `/apple-design` physical motion audit at commit `76c150b`.

## Plans

| # | Plan | Severity | Scope | Dependencies | Status |
| --- | --- | --- | --- | --- | --- |
| 001 | [Coordinate DeleteConfirmModal exit transition and background depth recess](001-delete-confirm-modal-exit-and-depth.md) | HIGH | `DeleteConfirmModal.tsx`, `UserList.tsx`, `index.css` | None | DONE |
| 002 | [Replace status filter CSS transition with interruptible critically damped spring](002-status-filter-spring-retarget.md) | MEDIUM | `src/utils/spring.ts`, `UserList.tsx`, `index.css` | None | DONE |
| 003 | [Convert mobile Add/Edit modal into a draggable bottom sheet with velocity handoff](003-mobile-add-edit-draggable-sheet.md) | MEDIUM | `UserList.tsx`, `index.css` | Plan `002` (`src/utils/spring.ts`) | DONE |

## Recommended Execution Order

1. **`001`** — Highest immediate leverage; fixes the hard-snap close on `DeleteConfirmModal` and establishes `.modal-scrim` (`prefers-reduced-transparency`) used by both modals.
2. **`002`** — Introduces the zero-dependency `src/utils/spring.ts` physics primitives (`stepSpring`, `projectMomentum`, `rubberband`) and upgrades the status filter pill to an interruptible critically damped spring.
3. **`003`** — Builds on `src/utils/spring.ts` from `002` to turn the mobile Add/Edit dialog into a 1:1 draggable bottom sheet with rubber-banding and momentum projection. Requires real-phone testing over LAN IP (`vite --host`) to verify gesture feel.
