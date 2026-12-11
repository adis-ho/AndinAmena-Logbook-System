# 003 — Convert mobile Add/Edit modal into a draggable bottom sheet with velocity handoff

- **Status**: DONE
- **Commit**: 76c150b
- **Severity**: MEDIUM
- **Category**: Physicality, Direct Manipulation & Interruptibility
- **Estimated scope**: 2 files (`src/features/admin/UserList.tsx`, `src/index.css`), medium (depends on `src/utils/spring.ts` from Plan `002`)

## Problem

On mobile viewports (`< md`), the Add/Edit user dialog renders as a centered modal (`src/features/admin/UserList.tsx:508-544`) that can only be dismissed by tapping the backdrop, `Batal`, or the top-right `X` button. It supports no direct manipulation, no 1:1 pointer tracking, no upward boundary rubber-banding, and its CSS transition (`200ms` / `160ms`) cannot be grabbed or redirected mid-flight.

```tsx
/* src/features/admin/UserList.tsx:510-544 — current */
                    <div
                        ref={modalRef}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="user-modal-title"
                        className="fixed inset-0 z-50 flex items-center justify-center pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]"
                        style={{ overscrollBehavior: 'contain' }}
                    >
                        ...
                        <TransitionChild ...>
                            <div className="relative z-10 w-full max-w-md p-1.5 rounded-[2.25rem] bg-white/30 ring-1 ring-white/40 shadow-[0_32px_80px_-20px_rgba(15,23,42,0.3)]">
                                <div className="bg-white rounded-[calc(2.25rem-0.375rem)] ring-1 ring-slate-900/[0.06] overflow-hidden flex flex-col max-h-[calc(100dvh-2.75rem)]">
```

## Target

- **Desktop (`>= md` / `768px`)**: Preserve the existing centered Double-Bezel modal behavior unchanged.
- **Mobile (`< md`)**: Align the dialog to the bottom (`items-end md:items-center`) as a sheet with a top grab handle bar (`touch-action: pan-x`) inside the sheet header:
  - **1:1 Pointer Tracking**: On `pointerdown` on the grab handle/header (only on `< 768px` and when `prefers-reduced-motion` is not `reduce`), call `setPointerCapture(e.pointerId)`, record `grabOffset` / start `clientY`, and track a short `(y, timestamp)` history (last 4–5 samples within 100ms) to compute `releaseVelocity` in px/s.
  - **Rubber-banding on upward over-drag**: When `deltaY < 0`, apply `rubberband(deltaY, sheetHeight, 0.55)` so pulling up resists smoothly instead of hard-stopping.
  - **Momentum projection & velocity handoff on `pointerup` / `pointercancel`**:
    - Compute `projectedY = currentY + projectMomentum(releaseVelocity, 0.998)`.
    - If `projectedY > sheetHeight * 0.35` (or `releaseVelocity > 650`), animate `translateY` to `sheetHeight + 32` using `stepSpring` with `{ dampingRatio: 0.8, response: 0.3 }` seeded with `velocity: releaseVelocity`, then call `closeModal()` once settled.
    - Otherwise, spring back to `0` using `stepSpring` with `{ dampingRatio: 0.8, response: 0.3 }` seeded with `velocity: releaseVelocity`.
  - **Interruptibility**: Grabbing the sheet mid-spring cancels the active `requestAnimationFrame` and resumes 1:1 tracking from the live on-screen `currentY` (no jump).
  - **Reduced motion**: Disable drag-spring animation and fall back to the existing `120ms` opacity crossfade (`transform: none`).
  - **Reduced transparency**: Scrim uses `.modal-scrim` from Plan `001` (`bg-slate-950/55`, `backdrop-filter: none`).

## Repo conventions to follow

- Reuse `stepSpring`, `projectMomentum`, and `rubberband` from `src/utils/spring.ts` (introduced in Plan `002`).
- Keep all modal safe-area insets (`env(safe-area-inset-*)`), `overscroll-contain` on the scrollable form body, focus trap, and `Escape` handling intact.
- Keep `touch-action: pan-x` strictly on the drag handle/header zone — NEVER put `touch-action: none` on the scrollable form body (`overflow-y-auto overscroll-contain`), or users cannot scroll the form inputs.

## Steps

1. **Ensure `src/utils/spring.ts` exists** (from Plan `002`, exporting `stepSpring`, `projectMomentum`, and `rubberband`).
2. **Add mobile sheet drag state and handlers in `src/features/admin/UserList.tsx`**:
   - Import `stepSpring, projectMomentum, rubberband` from `'../../utils/spring'`.
   - Add `sheetRef = useRef<HTMLDivElement>(null)` and a `dragRef` holding `{ active, pointerId, startY, startOffset, currentY, samples: Array<{ y: number; t: number }>, rafId }`.
   - Implement `animateSheetTo(targetY: number, initialVelocity: number, onComplete?: () => void)` using `requestAnimationFrame` + `stepSpring` (`{ dampingRatio: 0.8, response: 0.3 }`), writing `sheetRef.current.style.transform = \`translate3d(0, \${state.value}px, 0)\``.
   - Implement `handleSheetPointerDown`, `handleSheetPointerMove`, `handleSheetPointerUp`:
     - Guard: ignore if `window.innerWidth >= 768` or `window.matchMedia('(prefers-reduced-motion: reduce)').matches` or if `e.target` is inside a `<button>` (so tapping `X` never initiates a drag).
     - On `pointerdown`: cancel `dragRef.current.rafId`, call `e.currentTarget.setPointerCapture(e.pointerId)`, record `startY = e.clientY`, `startOffset = dragRef.current.currentY`, reset `samples`.
     - On `pointermove`: compute `rawY = dragRef.current.startOffset + (e.clientY - dragRef.current.startY)`. If `rawY < 0`, clamp with `rubberband(rawY, sheetHeight, 0.55)`. Write `translate3d(0, ${y}px, 0)` directly to `sheetRef.current.style.transform` and append `{ y, t: performance.now() }` (keeping samples within the last `100ms`).
     - On `pointerup` / `pointercancel`: compute `releaseVelocity` (px/s) from oldest to newest sample, compute `projected = currentY + projectMomentum(releaseVelocity, 0.998)`, and either dismiss (`animateSheetTo(sheetHeight + 32, releaseVelocity, closeModal)`) or snap back (`animateSheetTo(0, releaseVelocity)`).
   - Reset `dragRef.current.currentY = 0` and clear `sheetRef.current.style.transform` in `clearForm` (`afterLeave`) and cleanup `cancelAnimationFrame` on unmount.
3. **Update mobile modal alignment & grab handle in `src/features/admin/UserList.tsx`**:
   - On `ref={modalRef}` (line 515), change `items-center` to `items-end md:items-center` so the dialog docks as a bottom sheet on `< md` and stays centered on `>= md`.
   - Attach `ref={sheetRef}` to the Double-Bezel outer modal shell (`div.relative.z-10.w-full.max-w-md...`).
   - Add a mobile-only grab handle pill at the top of the modal header (`md:hidden flex justify-center pt-3 pb-1 touch-pan-x cursor-grab active:cursor-grabbing`) and attach `onPointerDown`, `onPointerMove`, `onPointerUp`, `onPointerCancel` to the mobile handle + header strip (with `touch-pan-x md:touch-auto`).

## Boundaries

- Do NOT modify desktop (`>= md`) modal positioning, animations, or `Select` dropdown (`position="top"`).
- Do NOT put `touch-action: none` on the form inputs or the `overflow-y-auto` body.
- Do NOT add new npm dependencies.
- If line numbers or markup have drifted since commit `76c150b`, STOP and report before editing.

## Verification

- **Mechanical**: Run `npx tsc -b && npx eslint src/features/admin/UserList.tsx && npm run build` — must exit with code `0`.
- **Feel check (requires real iOS Safari / Android Chrome over LAN IP `vite --host`)**:
  - Tap `Tambah Pengguna` on a phone: confirm the sheet docks at the bottom and clears the home indicator (`env(safe-area-inset-bottom)`).
  - Drag the handle down slowly and release above 35%: confirm it springs back to `0` smoothly; grab it again mid-spring and confirm it tracks your finger immediately from its live position with no jump.
  - Flick down quickly from near the top: confirm momentum projection dismisses the sheet smoothly at your finger's release velocity.
  - Pull upward past the top edge: confirm progressive rubber-band resistance instead of a hard stop.
  - Scroll the form inputs with the software keyboard open: confirm form scrolling works normally without triggering sheet drag.
  - Toggle `prefers-reduced-motion: reduce`: confirm drag-spring is disabled and modal opens/closes via opacity crossfade only.
- **Done when**: Mechanical checks pass and all real-device feel checks hold.
