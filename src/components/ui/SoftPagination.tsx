import { useId, useLayoutEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Select from './Select';
import { stepSpring, type SpringState } from '../../utils/spring';

export interface SoftPaginationProps {
    currentPage: number;
    totalItems: number;
    pageSize: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: number) => void;
    pageSizeOptions?: number[];
    itemLabel?: string;
    ariaLabel?: string;
}

const INDICATOR_BASE_WIDTH = 36;

const PRESS_TRANSITION =
    'transition-[transform,background-color,color,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:active:scale-100';

type PageToken = number | 'ellipsis-start' | 'ellipsis-end';

function buildPageTokens(currentPage: number, totalPages: number): PageToken[] {
    if (totalPages <= 7) {
        return Array.from({ length: totalPages }, (_, i) => i + 1);
    }

    if (currentPage <= 3) {
        return [1, 2, 3, 4, 'ellipsis-end', totalPages];
    }

    if (currentPage >= totalPages - 2) {
        return [1, 'ellipsis-start', totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    }

    return [
        1,
        'ellipsis-start',
        currentPage - 1,
        currentPage,
        currentPage + 1,
        'ellipsis-end',
        totalPages
    ];
}

export default function SoftPagination({
    currentPage,
    totalItems,
    pageSize,
    onPageChange,
    onPageSizeChange,
    pageSizeOptions = [5, 10, 20, 50],
    itemLabel = 'item',
    ariaLabel = 'Navigasi halaman'
}: SoftPaginationProps) {
    const pageSizeId = useId();
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.min(Math.max(1, currentPage), totalPages);
    const startItem = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
    const endItem = Math.min(safePage * pageSize, totalItems);
    const pageTokens = buildPageTokens(safePage, totalPages);

    const trackRef = useRef<HTMLDivElement>(null);
    const pageBtnRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
    const indicatorRef = useRef<HTMLSpanElement>(null);
    const springRef = useRef<{
        x: SpringState;
        w: SpringState;
        initialized: boolean;
        rafId: number;
    }>({
        x: { value: 0, velocity: 0 },
        w: { value: 0, velocity: 0 },
        initialized: false,
        rafId: 0
    });

    useLayoutEffect(() => {
        const spring = springRef.current;
        if (totalItems === 0) {
            spring.initialized = false;
            return;
        }

        const activeBtn = pageBtnRefs.current.get(safePage);
        const indicator = indicatorRef.current;
        const track = trackRef.current;
        if (!activeBtn || !indicator || !track) return;

        let targetLeft = activeBtn.offsetLeft;
        let targetWidth = activeBtn.offsetWidth;
        const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        const applyIndicatorTransform = (el: HTMLSpanElement, left: number, width: number) => {
            el.style.transform = `translateX(${left}px) scaleX(${width / INDICATOR_BASE_WIDTH})`;
        };

        const ensureActiveVisible = () => {
            if (track.scrollWidth <= track.clientWidth) return;
            const edgePadding = 8;
            const btnLeft = activeBtn.offsetLeft;
            const btnRight = btnLeft + activeBtn.offsetWidth;
            const viewLeft = track.scrollLeft;
            const viewRight = viewLeft + track.clientWidth;

            let nextScrollLeft: number | null = null;
            if (btnLeft - edgePadding < viewLeft) {
                nextScrollLeft = Math.max(0, btnLeft - edgePadding);
            } else if (btnRight + edgePadding > viewRight) {
                nextScrollLeft = Math.min(
                    track.scrollWidth - track.clientWidth,
                    btnRight + edgePadding - track.clientWidth
                );
            }

            if (nextScrollLeft !== null && Math.abs(nextScrollLeft - track.scrollLeft) > 1) {
                track.scrollTo({
                    left: nextScrollLeft,
                    behavior: prefersReducedMotion ? 'auto' : 'smooth'
                });
            }
        };

        const syncToLayout = () => {
            const nextLeft = activeBtn.offsetLeft;
            const nextWidth = activeBtn.offsetWidth;
            if (nextWidth === 0) return;

            if (!spring.initialized) {
                targetLeft = nextLeft;
                targetWidth = nextWidth;
                spring.x = { value: nextLeft, velocity: 0 };
                spring.w = { value: nextWidth, velocity: 0 };
                spring.initialized = true;
                applyIndicatorTransform(indicator, nextLeft, nextWidth);
                indicator.style.opacity = '1';
                ensureActiveVisible();
                return;
            }

            if (Math.abs(nextLeft - targetLeft) < 0.5 && Math.abs(nextWidth - targetWidth) < 0.5) {
                return;
            }

            targetLeft = nextLeft;
            targetWidth = nextWidth;
            if (spring.rafId === 0 || prefersReducedMotion) {
                spring.x = { value: nextLeft, velocity: 0 };
                spring.w = { value: nextWidth, velocity: 0 };
                applyIndicatorTransform(indicator, nextLeft, nextWidth);
            }
        };

        const resizeObserver =
            typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncToLayout) : null;
        resizeObserver?.observe(track);
        resizeObserver?.observe(activeBtn);

        cancelAnimationFrame(spring.rafId);

        if (targetWidth === 0) {
            return () => {
                resizeObserver?.disconnect();
            };
        }

        ensureActiveVisible();

        if (!spring.initialized || prefersReducedMotion) {
            spring.x = { value: targetLeft, velocity: 0 };
            spring.w = { value: targetWidth, velocity: 0 };
            spring.initialized = true;
            applyIndicatorTransform(indicator, targetLeft, targetWidth);
            spring.rafId = requestAnimationFrame(() => {
                if (indicatorRef.current) {
                    indicatorRef.current.style.opacity = '1';
                }
                spring.rafId = 0;
            });
            return () => {
                resizeObserver?.disconnect();
                cancelAnimationFrame(spring.rafId);
            };
        }

        if (
            Math.abs(spring.x.value - targetLeft) < 0.05 &&
            Math.abs(spring.w.value - targetWidth) < 0.05 &&
            spring.x.velocity === 0 &&
            spring.w.velocity === 0
        ) {
            return () => {
                resizeObserver?.disconnect();
            };
        }

        const config = { dampingRatio: 1.0, response: 0.25 };
        let lastTime = performance.now();

        const tick = (now: number) => {
            const dt = Math.max((now - lastTime) / 1000, 1 / 240);
            lastTime = now;

            spring.x = stepSpring(spring.x, targetLeft, dt, config);
            spring.w = stepSpring(spring.w, targetWidth, dt, config);

            if (indicatorRef.current) {
                applyIndicatorTransform(indicatorRef.current, spring.x.value, spring.w.value);
            }

            if (spring.x.velocity !== 0 || spring.w.velocity !== 0) {
                spring.rafId = requestAnimationFrame(tick);
            } else {
                spring.rafId = 0;
            }
        };

        spring.rafId = requestAnimationFrame(tick);

        return () => {
            resizeObserver?.disconnect();
            cancelAnimationFrame(spring.rafId);
        };
    }, [safePage, totalPages, totalItems, pageSize]);

    if (totalItems === 0) return null;

    const isFirstPage = safePage <= 1;
    const isLastPage = safePage >= totalPages;

    return (
        <nav
            aria-label={ariaLabel}
            className="@container p-1.5 rounded-[1.75rem] bg-slate-900/[0.03] ring-1 ring-slate-900/[0.06] contrast-border"
        >
            <div className="bg-white rounded-[calc(1.75rem-0.375rem)] px-4 py-3 @md:px-5 @md:py-3.5 shadow-[0_20px_40px_-24px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-slate-900/[0.04] flex flex-col @2xl:flex-row @2xl:items-center @2xl:justify-between gap-3.5">
                {/* Leading Group: Range Summary */}
                <p
                    aria-live="polite"
                    aria-atomic="true"
                    className="text-xs font-medium text-slate-500 tabular-nums min-w-0 text-start"
                >
                    Menampilkan{' '}
                    <span className="font-semibold text-slate-950">
                        {startItem}–{endItem}
                    </span>{' '}
                    dari{' '}
                    <span className="font-semibold text-slate-950">{totalItems}</span>{' '}
                    {itemLabel}
                </p>

                {/* Trailing Group: Page Controls + Page Size */}
                <div className="flex flex-wrap items-center justify-between @2xl:justify-end gap-3 min-w-0">
                    {/* Page Navigation Controls */}
                    <div className="flex items-center gap-1.5 min-w-0 max-w-full">
                        <button
                            type="button"
                            onClick={() => onPageChange(safePage - 1)}
                            disabled={isFirstPage}
                            aria-label="Halaman sebelumnya"
                            className={`shrink-0 group inline-flex items-center justify-center min-h-[44px] min-w-[44px] @md:min-h-[38px] @md:min-w-[38px] [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px] rounded-full bg-slate-900/[0.04] ring-1 ring-slate-900/[0.07] text-slate-700 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-slate-900/[0.08] [@media(hover:hover)_and_(pointer:fine)]:hover:text-slate-950 active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed disabled:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${PRESS_TRANSITION}`}
                        >
                            <ChevronLeft
                                className="h-4 w-4 transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] [@media(hover:hover)_and_(pointer:fine)]:group-hover:-translate-x-0.5 motion-reduce:transition-none"
                                strokeWidth={1.5}
                                aria-hidden="true"
                            />
                        </button>

                        {/* Spring-Driven Numbered Page Pill Track */}
                        <div
                            ref={trackRef}
                            className="inline-flex relative items-center p-1 rounded-full bg-slate-900/[0.07] ring-1 ring-slate-900/[0.07] max-w-full min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                        >
                            <span
                                ref={indicatorRef}
                                aria-hidden="true"
                                className="filter-tab-indicator opacity-0 pointer-events-none absolute top-1 bottom-1 left-0 w-[36px] origin-left rounded-full bg-white shadow-[0_2px_10px_-2px_rgba(15,23,42,0.18)] ring-1 ring-slate-900/[0.08]"
                            />
                            <ol className="flex items-center">
                                {pageTokens.map((token) => {
                                    if (typeof token !== 'number') {
                                        return (
                                            <li key={token} aria-hidden="true" className="shrink-0">
                                                <span className="relative z-10 inline-flex items-center justify-center min-w-[24px] @md:min-w-[28px] min-h-[32px] text-xs font-semibold text-slate-400 select-none">
                                                    …
                                                </span>
                                            </li>
                                        );
                                    }

                                    const isCurrent = token === safePage;
                                    return (
                                        <li key={token} className="shrink-0">
                                            <button
                                                ref={(el) => {
                                                    if (el) {
                                                        pageBtnRefs.current.set(token, el);
                                                    } else {
                                                        pageBtnRefs.current.delete(token);
                                                    }
                                                }}
                                                type="button"
                                                onClick={() => onPageChange(token)}
                                                aria-label={`Halaman ${token}`}
                                                aria-current={isCurrent ? 'page' : undefined}
                                                className={`filter-tab-btn relative z-10 inline-flex items-center justify-center min-w-[44px] min-h-[44px] @md:min-w-[34px] @md:min-h-[34px] [@media(pointer:coarse)]:min-w-[44px] [@media(pointer:coarse)]:min-h-[44px] px-2.5 rounded-full text-xs tabular-nums whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                                                    isCurrent
                                                        ? 'text-slate-950 font-bold'
                                                        : 'filter-tab-inactive text-slate-600 font-semibold'
                                                }`}
                                            >
                                                {token}
                                            </button>
                                        </li>
                                    );
                                })}
                            </ol>
                        </div>

                        <button
                            type="button"
                            onClick={() => onPageChange(safePage + 1)}
                            disabled={isLastPage}
                            aria-label="Halaman berikutnya"
                            className={`shrink-0 group inline-flex items-center justify-center min-h-[44px] min-w-[44px] @md:min-h-[38px] @md:min-w-[38px] [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px] rounded-full bg-slate-900/[0.04] ring-1 ring-slate-900/[0.07] text-slate-700 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-slate-900/[0.08] [@media(hover:hover)_and_(pointer:fine)]:hover:text-slate-950 active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed disabled:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${PRESS_TRANSITION}`}
                        >
                            <ChevronRight
                                className="h-4 w-4 transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5 motion-reduce:transition-none"
                                strokeWidth={1.5}
                                aria-hidden="true"
                            />
                        </button>
                    </div>

                    {/* Page Size Selector */}
                    <div className="min-w-[7.25rem]">
                        <label htmlFor={pageSizeId} className="sr-only">
                            Jumlah {itemLabel} per halaman
                        </label>
                        <Select
                            id={pageSizeId}
                            value={String(pageSize)}
                            onChange={(val) => onPageSizeChange(Number(val))}
                            position="top"
                            options={pageSizeOptions.map((option) => ({
                                value: String(option),
                                label: `${option} / hal`
                            }))}
                            className="[&>button]:min-h-[44px] @md:[&>button]:min-h-[38px] [@media(pointer:coarse)]:[&>button]:min-h-[44px] [&>button]:rounded-full [&>button]:py-1.5 [&>button]:ps-3.5 [&>button]:pe-9 [&>button]:bg-slate-900/[0.03] [&>button]:border-0 [&>button]:ring-1 [&>button]:ring-slate-900/[0.07] [&>button]:focus:ring-2 [&>button]:focus:ring-blue-600/30 [&>button]:text-xs [&>button]:font-semibold [&>button]:text-slate-700"
                        />
                    </div>
                </div>
            </div>
        </nav>
    );
}
