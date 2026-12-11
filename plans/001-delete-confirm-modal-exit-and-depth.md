# 001 — Coordinate DeleteConfirmModal exit transition and background depth recess

- **Status**: DONE
- **Commit**: 76c150b
- **Severity**: HIGH
- **Category**: Preventing a jarring change & Spatial consistency
- **Estimated scope**: 3 files (`src/components/ui/DeleteConfirmModal.tsx`, `src/features/admin/UserList.tsx`, `src/index.css`), small

## Problem

`DeleteConfirmModal` immediately returns `null` when `isOpen` flips to `false`, causing the permanent-delete confirmation dialog to vanish in a single frame with no exit bridge. It also renders a flat `bg-black/50` scrim with no blur materialization, lacks `prefers-reduced-motion` / `prefers-reduced-transparency` handling, and provides no background depth separation for a high-stakes destructive action.

```tsx
/* src/components/ui/DeleteConfirmModal.tsx:26-35 — current */
    if (!isOpen) return null;

    return (
        <div
            className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4 animate-in fade-in duration-200"
            onClick={(e) => {
                if (e.target === e.currentTarget && !loading) onClose();
            }}
        >
            <div className="bg-white rounded-xl shadow-xl w-full max-w-md relative overflow-hidden animate-in zoom-in-95 duration-200 border border-gray-100">
```

```tsx
/* src/features/admin/UserList.tsx:309-311 — current */
    return (
        <div className="space-y-8 max-w-7xl mx-auto py-4 sm:py-6">
```

## Target

- Keep `DeleteConfirmModal` mounted through its exit transition via `@headlessui/react` `Transition` + `TransitionChild` (rendered into `document.body` via `createPortal`).
- **Scrim**: `bg-slate-950/35 backdrop-blur-md` entering over `200ms cubic-bezier(0.23, 1, 0.32, 1)` (`opacity: 0 → 1`) and exiting over `150ms cubic-bezier(0.23, 1, 0.32, 1)` (`opacity: 1 → 0`).
- **Dialog panel**: critically damped feel (zero overshoot on a destructive warning) — enter `opacity: 0; transform: scale(0.95)` → `opacity: 1; transform: scale(1)` over `200ms cubic-bezier(0.23, 1, 0.32, 1)`; exit `opacity: 1; transform: scale(1)` → `opacity: 0; transform: scale(0.97)` over `160ms cubic-bezier(0.23, 1, 0.32, 1)`.
- **Background depth recess** in `UserList.tsx`: when `deleteModal.isOpen` is `true`, apply `scale-[0.985]` to the main directory wrapper (`transform` only, `transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]`), restoring to `scale-100` on close.
- **Reduced motion (`@media (prefers-reduced-motion: reduce)`)**: `150ms` opacity crossfade on modal & scrim (`scale-100`), no background recess scale (`motion-reduce:scale-100`).
- **Reduced transparency (`@media (prefers-reduced-transparency: reduce)`)**: solid scrim `bg-slate-950/55` with `backdrop-filter: none`.

## Repo conventions to follow

- `@headlessui/react` (`^2.2.9`) is already installed and is the standard transition primitive in this repo.
- Exemplar: `src/features/admin/UserList.tsx:508-544` uses `createPortal` + `Transition` + `TransitionChild` with `cubic-bezier(0.23, 1, 0.32, 1)` and `motion-reduce:` overrides.
- Global reduced-motion and reduced-transparency utilities live in `src/index.css`.

## Steps

1. **Add reduced-transparency scrim helper to `src/index.css`** (at the bottom of the file, after the `@media (prefers-reduced-motion: reduce)` block):
   ```css
   @media (prefers-reduced-transparency: reduce) {
       .modal-scrim {
           background-color: rgb(2 6 23 / 0.55);
           backdrop-filter: none;
           -webkit-backdrop-filter: none;
       }
   }
   ```
2. **Update `src/components/ui/DeleteConfirmModal.tsx`** to wrap the modal in `createPortal` + Headless UI `Transition` / `TransitionChild`:
   - Import `Fragment` from `'react'`, `createPortal` from `'react-dom'`, and `Transition, TransitionChild` from `'@headlessui/react'`.
   - Remove `if (!isOpen) return null;`.
   - Return `createPortal(<Transition show={isOpen} as={Fragment}>...</Transition>, document.body)` with:
     - Outer wrapper: `role="alertdialog" aria-modal="true" className="fixed inset-0 z-[60] flex items-center justify-center pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]"`
     - First `TransitionChild` (backdrop):
       - `enter="transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-[150ms]"`
       - `enterFrom="opacity-0"` / `enterTo="opacity-100"`
       - `leave="transition-opacity duration-[150ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-[150ms]"`
       - `leaveFrom="opacity-100"` / `leaveTo="opacity-0"`
       - Backdrop element: `<div aria-hidden="true" className="modal-scrim fixed inset-0 bg-slate-950/35 backdrop-blur-md" onClick={() => { if (!loading) onClose(); }} />`
     - Second `TransitionChild` (dialog panel):
       - `enter="transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-[150ms]"`
       - `enterFrom="opacity-0 scale-[0.95] motion-reduce:scale-100"` / `enterTo="opacity-100 scale-100"`
       - `leave="transition-[opacity,transform] duration-[160ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-[150ms]"`
       - `leaveFrom="opacity-100 scale-100"` / `leaveTo="opacity-0 scale-[0.97] motion-reduce:scale-100"`
       - Panel element: add `relative z-10` and remove `animate-in zoom-in-95 duration-200`.
3. **Add background depth recess in `src/features/admin/UserList.tsx`**:
   - On the root `<div className="space-y-8 max-w-7xl mx-auto py-4 sm:py-6">` (line 310), wrap or apply:
     ```tsx
     <div
         className={`space-y-8 max-w-7xl mx-auto py-4 sm:py-6 origin-top transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${
             deleteModal.isOpen ? 'scale-[0.985] motion-reduce:scale-100' : 'scale-100'
         }`}
     >
     ```
   - Also add `modal-scrim` class to the Add/Edit modal backdrop in `src/features/admin/UserList.tsx:529` so both modals honor `prefers-reduced-transparency`.

## Boundaries

- Do NOT change `DeleteConfirmModalProps` or any copy/button handlers in `DeleteConfirmModal.tsx`.
- Do NOT add new npm dependencies.
- Do NOT touch other admin pages that consume `DeleteConfirmModal` — the portal + `Transition` change is drop-in compatible.
- If line numbers or markup have drifted since commit `76c150b`, STOP and report before editing.

## Verification

- **Mechanical**: Run `npx tsc -b && npx eslint src/components/ui/DeleteConfirmModal.tsx src/features/admin/UserList.tsx && npm run build` — must exit with code `0`.
- **Feel check**: Open `Manajemen Pengguna`, deactivate a test user (or filter `Nonaktif`), click `Hapus Permanen`, then click `Batal` and click backdrop:
  - Confirm the modal and frosted scrim animate *out* smoothly instead of disappearing on frame 1.
  - Confirm the underlying user directory subtly recesses (`scale(0.985)`) while the confirmation dialog is open and returns to `1` on close with zero overshoot.
  - In Chrome DevTools → **Animations** panel, set playback to `10%` and confirm scrim + panel animate in sync with no layout jump.
  - In DevTools → **Rendering** panel, emulate `prefers-reduced-motion: reduce` and confirm only a `150ms` opacity crossfade runs (no scale or background recess).
  - Emulate `prefers-reduced-transparency: reduce` and confirm the scrim switches to solid `rgb(2 6 23 / 0.55)` with `backdrop-filter: none`.
- **Done when**: Mechanical checks pass and all five feel checks hold.
