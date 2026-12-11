# 002 — Replace status filter CSS transition with interruptible critically damped spring

- **Status**: DONE
- **Commit**: 76c150b
- **Severity**: MEDIUM
- **Category**: Interruptibility & Physicality
- **Estimated scope**: 3 files (`src/utils/spring.ts` [new], `src/features/admin/UserList.tsx`, `src/index.css`), small

## Problem

The status filter segmented control (`Semua` / `Aktif` / `Nonaktif`) slides its active white pill via a fixed-duration CSS transition (`200ms`). When an admin rapidly flips `Semua → Nonaktif → Aktif`, CSS resets the trajectory instead of carrying momentum from the live presentation position, creating a subtle "brick wall" reversal.

```tsx
/* src/features/admin/UserList.tsx:465-473 — current */
                        {tabIndicator.ready && (
                            <span
                                aria-hidden="true"
                                className="filter-tab-indicator pointer-events-none absolute top-1 bottom-1 left-0 w-[100px] origin-left rounded-full bg-white shadow-[0_4px_12px_-4px_rgba(15,23,42,0.12)] ring-1 ring-slate-900/[0.05]"
                                style={{
                                    transform: `translateX(${tabIndicator.left}px) scaleX(${tabIndicator.width / 100})`
                                }}
                            />
                        )}
```

```css
/* src/index.css:131-135 — current */
.filter-tab-indicator {
    transition:
        transform 200ms cubic-bezier(0.23, 1, 0.32, 1),
        opacity 120ms cubic-bezier(0.23, 1, 0.32, 1);
}
```

## Target

- Drive the indicator pill's `x` (translateX) and `width` (`scaleX(width / 100)`) independently with a critically damped spring (`dampingRatio: 1.0`, `response: 0.25` seconds — zero overshoot, snappy enough for a tens-of-times/day control).
- On mid-flight retarget (rapid tab taps), read the live presentation `value` and `velocity` and smoothly redirect toward the new target without snapping or cutting velocity.
- Keep hover color transitions gated behind `@media (hover: hover) and (pointer: fine)` and `:active { transform: scale(0.97) }` at `120ms`.
- Under `prefers-reduced-motion: reduce`, skip spring stepping and snap `transform` immediately while keeping a `120ms` opacity fade on mount.

## Repo conventions to follow

- Utility modules live in `src/utils/` (e.g. `src/utils/cn.ts`).
- No animation library (`motion` / `framer-motion`) is installed in `package.json`; keep the spring solver zero-dependency in `src/utils/spring.ts` using `requestAnimationFrame` and direct DOM `style.transform` writes (zero React re-renders per frame).
- Exemplar of pointer-gated hover and reduced-motion rules: `src/index.css:112-162`.

## Steps

1. **Create `src/utils/spring.ts`** implementing Apple's WWDC 2018 *Designing Fluid Interfaces* physics primitives (also reused by Plan `003`):
   ```ts
   export interface SpringConfig {
       /** Damping ratio: 1.0 = critically damped (no overshoot), ~0.8 = slight momentum bounce */
       dampingRatio: number;
       /** Response time in seconds (e.g. 0.25 for snappy tabs, 0.3 for sheets) */
       response: number;
   }

   export interface SpringState {
       value: number;
       velocity: number;
   }

   /**
    * Advance a 1D spring by dt seconds toward target using semi-implicit integration
    * parameterized by Apple's (dampingRatio, response) pair.
    */
   export function stepSpring(
       state: SpringState,
       target: number,
       dt: number,
       config: SpringConfig
   ): SpringState {
       const clampedDt = Math.min(dt, 1 / 30);
       const stiffness = Math.pow((2 * Math.PI) / config.response, 2);
       const damping = (4 * Math.PI * config.dampingRatio) / config.response;

       const displacement = state.value - target;
       const force = -stiffness * displacement - damping * state.velocity;
       const nextVelocity = state.velocity + force * clampedDt;
       const nextValue = state.value + nextVelocity * clampedDt;

       if (Math.abs(nextValue - target) < 0.05 && Math.abs(nextVelocity) < 0.05) {
           return { value: target, velocity: 0 };
       }
       return { value: nextValue, velocity: nextVelocity };
   }

   /** Apple exponential deceleration projection (decelerationRate = 0.998 for scroll/sheet feel) */
   export function projectMomentum(initialVelocityPxPerSec: number, decelerationRate = 0.998): number {
       return ((initialVelocityPxPerSec / 1000) * decelerationRate) / (1 - decelerationRate);
   }

   /** Apple progressive boundary resistance */
   export function rubberband(overshoot: number, dimension: number, constant = 0.55): number {
       return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
   }
   ```
2. **Update `src/features/admin/UserList.tsx`** to drive the indicator pill via `requestAnimationFrame` + `stepSpring`:
   - Import `stepSpring` from `'../../utils/spring'`.
   - Add `indicatorRef = useRef<HTMLSpanElement>(null)` and a ref holding live spring state:
     `const springRef = useRef({ x: { value: 0, velocity: 0 }, w: { value: 0, velocity: 0 }, initialized: false, rafId: 0 });`
   - In `useLayoutEffect` (lines 288-297), measure `activeBtn.offsetLeft` and `activeBtn.offsetWidth`:
     - If `!springRef.current.initialized` or `window.matchMedia('(prefers-reduced-motion: reduce)').matches`, set `x.value = left`, `w.value = width`, `velocity = 0`, `initialized = true`, and write `indicatorRef.current.style.transform = \`translateX(\${left}px) scaleX(\${width / 100})\`` immediately (no spring jump on initial mount).
     - Otherwise, cancel any existing `rafId` and start a `requestAnimationFrame` loop stepping `springRef.current.x` and `springRef.current.w` toward `left` and `width` with `{ dampingRatio: 1.0, response: 0.25 }`, writing `indicatorRef.current.style.transform` on each frame until both settle (`velocity === 0`).
   - Clean up `cancelAnimationFrame(springRef.current.rafId)` in the effect cleanup.
   - Attach `ref={indicatorRef}` to the indicator `<span>` and remove the inline `style={{ transform: ... }}` prop (let the ref own `transform` exclusively so React renders never clobber mid-flight spring values).
3. **Update `src/index.css`**:
   - Change `.filter-tab-indicator` (lines 131-135) so CSS no longer fights the rAF spring on `transform`:
     ```css
     .filter-tab-indicator {
         transition: opacity 120ms cubic-bezier(0.23, 1, 0.32, 1);
         will-change: transform;
     }
     ```
   - Keep `.filter-tab-btn`, `.filter-tab-btn:active`, and `@media (hover: hover) and (pointer: fine)` unchanged.

## Boundaries

- Do NOT add `motion`, `framer-motion`, or any other npm package.
- Do NOT animate `width` or `left` directly — animate `transform` (`translateX` + `scaleX`) only.
- Do NOT add overshoot (`dampingRatio` MUST stay `1.0` for this tap-triggered control).
- If line numbers or markup have drifted since commit `76c150b`, STOP and report before editing.

## Verification

- **Mechanical**: Run `npx tsc -b && npx eslint src/utils/spring.ts src/features/admin/UserList.tsx && npm run build` — must exit with code `0`.
- **Feel check**: Open `Manajemen Pengguna` and rapidly click `Semua → Nonaktif → Aktif → Semua`:
  - Confirm the white pill smoothly reverses mid-flight with no velocity cut, no jump back to start, and zero overshoot at settle.
  - Confirm on initial page load the pill appears at `Semua` immediately without sliding in from `0px`.
  - Confirm `prefers-reduced-motion: reduce` (DevTools Rendering panel) snaps the pill position immediately without sliding.
  - Confirm DevTools Performance panel shows zero layout recalculations during tab switches (compositor-only `transform`).
- **Done when**: Mechanical checks pass and all four feel checks hold.
