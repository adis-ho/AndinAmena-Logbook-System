import { useId, useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { GlassTabs, type GlassTabOption } from '../liquid-glass/glass-tabs';
import Select from './Select';
import { GLASS_TABS_HIGHLIGHT, GLASS_TABS_TRACK, SURFACE_CARD } from './surfaceTokens';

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

const MAX_VISIBLE_WINDOW = 5;

const PRESS_TRANSITION =
    'transition-[transform,background-color,color,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:active:scale-100';

const SOFT_NAV_BUTTON_CLASS = `shrink-0 inline-flex items-center justify-center min-h-[44px] min-w-[44px] @md:min-h-10 @md:min-w-10 [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px] rounded-full bg-slate-900/[0.04] border border-slate-200 text-slate-700 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-slate-900/[0.08] [@media(hover:hover)_and_(pointer:fine)]:hover:text-slate-950 active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed disabled:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 select-none touch-manipulation ${PRESS_TRANSITION}`;

interface PageWindow {
    pages: number[];
    showFirstJump: boolean;
    showStartEllipsis: boolean;
    showLastJump: boolean;
    showEndEllipsis: boolean;
}

function getPageWindow(safePage: number, totalPages: number): PageWindow {
    if (totalPages <= MAX_VISIBLE_WINDOW) {
        return {
            pages: Array.from({ length: totalPages }, (_, i) => i + 1),
            showFirstJump: false,
            showStartEllipsis: false,
            showLastJump: false,
            showEndEllipsis: false
        };
    }

    const half = Math.floor(MAX_VISIBLE_WINDOW / 2);
    let start = Math.max(1, safePage - half);
    const end = Math.min(totalPages, start + MAX_VISIBLE_WINDOW - 1);
    start = Math.max(1, end - MAX_VISIBLE_WINDOW + 1);

    return {
        pages: Array.from({ length: end - start + 1 }, (_, i) => start + i),
        showFirstJump: start > 1,
        showStartEllipsis: start > 2,
        showLastJump: end < totalPages,
        showEndEllipsis: end < totalPages - 1
    };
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

    const { pages, showFirstJump, showStartEllipsis, showLastJump, showEndEllipsis } = useMemo(
        () => getPageWindow(safePage, totalPages),
        [safePage, totalPages]
    );

    const pageOptions = useMemo<GlassTabOption<string>[]>(
        () =>
            pages.map((page) => ({
                value: String(page),
                'aria-label': `Halaman ${page}`,
                label: <span className="tabular-nums">{page}</span>
            })),
        [pages]
    );

    if (totalItems === 0) return null;

    const isFirstPage = safePage <= 1;
    const isLastPage = safePage >= totalPages;

    return (
        <nav
            aria-label={ariaLabel}
            className={`${SURFACE_CARD} @container px-4 py-3 @md:px-5 @md:py-3.5 contrast-border`}
        >
            <div className="flex flex-col @2xl:flex-row @2xl:items-center @2xl:justify-between gap-3.5">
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
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
                        <button
                            type="button"
                            onClick={() => onPageChange(safePage - 1)}
                            disabled={isFirstPage}
                            aria-label="Halaman sebelumnya"
                            className={`group ${SOFT_NAV_BUTTON_CLASS}`}
                        >
                            <ChevronLeft
                                className="h-4 w-4 transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] [@media(hover:hover)_and_(pointer:fine)]:group-hover:-translate-x-0.5 motion-reduce:transition-none"
                                strokeWidth={1.5}
                                aria-hidden="true"
                            />
                        </button>

                        {showFirstJump && (
                            <button
                                type="button"
                                onClick={() => onPageChange(1)}
                                aria-label="Halaman 1"
                                className={`${SOFT_NAV_BUTTON_CLASS} px-2.5 text-[13px] font-semibold tabular-nums`}
                            >
                                1
                            </button>
                        )}

                        {showStartEllipsis && (
                            <span
                                aria-hidden="true"
                                className="shrink-0 inline-flex items-center justify-center min-w-4 text-xs font-semibold text-slate-400 select-none pointer-events-none"
                            >
                                …
                            </span>
                        )}

                        <GlassTabs<string>
                            aria-label="Pilih nomor halaman"
                            size="md"
                            value={String(safePage)}
                            onValueChange={(next) => onPageChange(Number(next))}
                            options={pageOptions}
                            className={`${GLASS_TABS_TRACK} max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&_[role=radio]]:shrink-0 [&_[role=radio]]:px-2.5 [&_[role=radio]]:min-h-[44px] [&_[role=radio]]:min-w-[44px] @md:[&_[role=radio]]:min-h-8 @md:[&_[role=radio]]:min-w-8 [@media(pointer:coarse)]:[&_[role=radio]]:min-h-[44px] [@media(pointer:coarse)]:[&_[role=radio]]:min-w-[44px]`}
                            highlightClassName={GLASS_TABS_HIGHLIGHT}
                        />

                        {showEndEllipsis && (
                            <span
                                aria-hidden="true"
                                className="shrink-0 inline-flex items-center justify-center min-w-4 text-xs font-semibold text-slate-400 select-none pointer-events-none"
                            >
                                …
                            </span>
                        )}

                        {showLastJump && (
                            <button
                                type="button"
                                onClick={() => onPageChange(totalPages)}
                                aria-label={`Halaman ${totalPages}`}
                                className={`${SOFT_NAV_BUTTON_CLASS} px-2.5 text-[13px] font-semibold tabular-nums`}
                            >
                                {totalPages}
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={() => onPageChange(safePage + 1)}
                            disabled={isLastPage}
                            aria-label="Halaman berikutnya"
                            className={`group ${SOFT_NAV_BUTTON_CLASS}`}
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
                            className="[&>button]:min-h-[44px] @md:[&>button]:min-h-10 [@media(pointer:coarse)]:[&>button]:min-h-[44px] [&>button]:rounded-full [&>button]:py-1.5 [&>button]:ps-3.5 [&>button]:pe-9 [&>button]:bg-slate-50/70 [&>button]:border-0 [&>button]:ring-1 [&>button]:ring-slate-900/[0.08] [&>button]:text-xs [&>button]:font-semibold [&>button]:text-slate-700 [&>button]:focus:bg-white [&>button]:focus:ring-2 [&>button]:focus:ring-blue-600/25"
                        />
                    </div>
                </div>
            </div>
        </nav>
    );
}
