import { Fragment, useCallback, useEffect, useLayoutEffect, useState, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Transition, TransitionChild } from '@headlessui/react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiService } from '../../services/api';
import type { Unit } from '../../types';
import {
    Plus,
    Pencil,
    Trash2,
    X,
    AlertCircle,
    Search,
    RefreshCw,
    Car,
    KeyRound,
    Wrench
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { SkeletonUnitList } from '../../components/ui/Skeleton';
import DeleteConfirmModal from '../../components/ui/DeleteConfirmModal';
import Select from '../../components/ui/Select';
import SoftPagination from '../../components/ui/SoftPagination';
import { queryKeys } from '../../lib/queryKeys';
import { stepSpring, type SpringState } from '../../utils/spring';

type FormMode = 'add' | 'edit';
type StatusFilter = 'all' | Unit['status'];

interface UnitFormData {
    name: string;
    plate_number: string;
    status: Unit['status'];
}

const SPRING_TRANSITION = 'transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]';
const PRESS_TRANSITION =
    'transition-[transform,background-color,color,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:active:scale-100';
const INPUT_CORE =
    'w-full px-4 py-3 bg-slate-50/70 ring-1 rounded-2xl focus:bg-white focus:ring-2 font-medium text-base md:text-sm text-slate-900 outline-none placeholder:text-slate-400 transition-[background-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none';
const INPUT_BASE = `${INPUT_CORE} ring-slate-900/[0.08] focus:ring-blue-600/30 user-invalid:ring-rose-500/60 user-invalid:focus:ring-rose-500/40`;
const INPUT_ERROR = `${INPUT_CORE} ring-rose-500/60 focus:ring-rose-500/40`;

const STATUS_BADGE_MAP: Record<
    Unit['status'],
    { label: string; pillClass: string; dotClass: string }
> = {
    available: {
        label: 'Tersedia',
        pillClass: 'bg-emerald-50/90 text-emerald-700 ring-emerald-600/15',
        dotClass: 'bg-emerald-600'
    },
    'in-use': {
        label: 'Digunakan',
        pillClass: 'bg-blue-50/90 text-blue-700 ring-blue-600/15',
        dotClass: 'bg-blue-600'
    },
    maintenance: {
        label: 'Maintenance',
        pillClass: 'bg-rose-50/90 text-rose-700 ring-rose-600/15',
        dotClass: 'bg-rose-600'
    }
};

function renderStatusBadge(status: Unit['status'], compact = false) {
    const { label, pillClass, dotClass } = STATUS_BADGE_MAP[status];
    return (
        <span
            key={status}
            className={`status-pill-enter inline-flex items-center gap-1.5 ${
                compact ? 'px-2.5 py-1 shrink-0' : 'px-3 py-1'
            } rounded-full text-xs font-semibold ring-1 ${pillClass}`}
        >
            <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
            {label}
        </span>
    );
}

export default function UnitList() {
    const { showToast } = useToast();
    const queryClient = useQueryClient();
    const [units, setUnits] = useState<Unit[]>([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [formMode, setFormMode] = useState<FormMode>('add');
    const [editingUnit, setEditingUnit] = useState<Unit | null>(null);
    const [formData, setFormData] = useState<UnitFormData>({
        name: '',
        plate_number: '',
        status: 'available'
    });
    const [formLoading, setFormLoading] = useState(false);
    const [discardConfirm, setDiscardConfirm] = useState(false);
    const [scrollEdges, setScrollEdges] = useState<{ top: boolean; bottom: boolean }>({
        top: false,
        bottom: false
    });

    const modalRef = useRef<HTMLDivElement>(null);
    const formScrollRef = useRef<HTMLDivElement>(null);
    const continueEditBtnRef = useRef<HTMLButtonElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);
    const listTopRef = useRef<HTMLDivElement>(null);
    const previousFocusRef = useRef<HTMLElement | null>(null);
    const tabRefs = useRef<Record<StatusFilter, HTMLButtonElement | null>>({
        all: null,
        available: null,
        'in-use': null,
        maintenance: null
    });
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

    const [deleteModal, setDeleteModal] = useState<{
        isOpen: boolean;
        unitId: string;
        unitName: string;
        plateNumber: string;
    }>({
        isOpen: false,
        unitId: '',
        unitName: '',
        plateNumber: ''
    });

    const fetchUnits = async () => {
        setError('');
        try {
            const data = await ApiService.getUnits();
            setUnits(data);
        } catch (err) {
            setError('Gagal memuat data unit');
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchUnits();
    }, []);

    const cleanedPlate = formData.plate_number.replace(/\s+/g, ' ').trim().toUpperCase();
    const normalizedPlateKey = cleanedPlate.replace(/\s+/g, '');

    const isDuplicatePlate = useMemo(() => {
        if (!normalizedPlateKey) return false;
        return units.some(
            (u) =>
                u.plate_number.replace(/\s+/g, '').toUpperCase() === normalizedPlateKey &&
                (formMode !== 'edit' || u.id !== editingUnit?.id)
        );
    }, [units, normalizedPlateKey, formMode, editingUnit?.id]);

    const isEditDirty =
        formMode === 'edit' &&
        editingUnit !== null &&
        (formData.name.trim() !== editingUnit.name ||
            cleanedPlate !== editingUnit.plate_number.replace(/\s+/g, ' ').trim().toUpperCase() ||
            formData.status !== editingUnit.status);

    const hasUnsavedChanges =
        formMode === 'add'
            ? Boolean(formData.name || formData.plate_number || formData.status !== 'available')
            : isEditDirty;

    const attemptCloseModal = useCallback(() => {
        if (formLoading) return;
        if (hasUnsavedChanges && !discardConfirm) {
            setDiscardConfirm(true);
            return;
        }
        setDiscardConfirm(false);
        setIsModalOpen(false);
    }, [formLoading, hasUnsavedChanges, discardConfirm]);

    const attemptCloseModalRef = useRef(attemptCloseModal);
    attemptCloseModalRef.current = attemptCloseModal;

    const updateScrollEdges = useCallback(() => {
        const el = formScrollRef.current;
        if (!el) {
            setScrollEdges({ top: false, bottom: false });
            return;
        }
        const top = el.scrollTop > 2;
        const bottom = el.scrollTop + el.clientHeight < el.scrollHeight - 2;
        setScrollEdges((prev) => (prev.top === top && prev.bottom === bottom ? prev : { top, bottom }));
    }, []);

    useEffect(() => {
        setDiscardConfirm(false);
    }, [formData]);

    useEffect(() => {
        if (!discardConfirm) return;
        const frameId = requestAnimationFrame(() => {
            continueEditBtnRef.current?.focus();
        });
        return () => cancelAnimationFrame(frameId);
    }, [discardConfirm]);

    useEffect(() => {
        if (!isModalOpen) {
            setScrollEdges({ top: false, bottom: false });
            return;
        }
        const frameId = requestAnimationFrame(() => {
            updateScrollEdges();
        });
        window.addEventListener('resize', updateScrollEdges);
        return () => {
            cancelAnimationFrame(frameId);
            window.removeEventListener('resize', updateScrollEdges);
        };
    }, [isModalOpen, formMode, discardConfirm, updateScrollEdges]);

    useEffect(() => {
        if (!isModalOpen) return;

        previousFocusRef.current = document.activeElement as HTMLElement | null;
        const originalOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const frameId = requestAnimationFrame(() => {
            const firstInput = modalRef.current?.querySelector<HTMLElement>('input:not([disabled]), button');
            firstInput?.focus();
        });

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                attemptCloseModalRef.current();
                return;
            }

            if (e.key === 'Tab' && modalRef.current) {
                const focusableElements = modalRef.current.querySelectorAll<HTMLElement>(
                    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
                );
                if (focusableElements.length === 0) return;

                const firstElement = focusableElements[0];
                const lastElement = focusableElements[focusableElements.length - 1];

                if (e.shiftKey && document.activeElement === firstElement) {
                    lastElement.focus();
                    e.preventDefault();
                } else if (!e.shiftKey && document.activeElement === lastElement) {
                    firstElement.focus();
                    e.preventDefault();
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => {
            cancelAnimationFrame(frameId);
            document.body.style.overflow = originalOverflow;
            window.removeEventListener('keydown', handleKeyDown);
            previousFocusRef.current?.focus();
        };
    }, [isModalOpen]);

    const stats = useMemo(() => {
        const available = units.filter((u) => u.status === 'available').length;
        const inUse = units.filter((u) => u.status === 'in-use').length;
        const maintenance = units.filter((u) => u.status === 'maintenance').length;
        return { total: units.length, available, inUse, maintenance };
    }, [units]);

    const filteredUnits = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return units.filter((unit) => {
            if (statusFilter !== 'all' && unit.status !== statusFilter) return false;
            if (!q) return true;
            return (
                unit.name.toLowerCase().includes(q) ||
                unit.plate_number.toLowerCase().includes(q)
            );
        });
    }, [units, searchQuery, statusFilter]);

    const totalPages = Math.max(1, Math.ceil(filteredUnits.length / pageSize));
    const safeCurrentPage = Math.min(currentPage, totalPages);

    const paginatedUnits = useMemo(() => {
        const start = (safeCurrentPage - 1) * pageSize;
        return filteredUnits.slice(start, start + pageSize);
    }, [filteredUnits, safeCurrentPage, pageSize]);

    const handlePageChange = (nextPage: number) => {
        const clamped = Math.min(Math.max(1, nextPage), totalPages);
        if (clamped === safeCurrentPage) return;
        setCurrentPage(clamped);

        const topEl = listTopRef.current;
        if (topEl) {
            const rect = topEl.getBoundingClientRect();
            if (rect.top < 0) {
                const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                topEl.scrollIntoView({
                    behavior: prefersReducedMotion ? 'auto' : 'smooth',
                    block: 'start'
                });
            }
        }
    };

    const handlePageSizeChange = (nextSize: number) => {
        setPageSize(nextSize);
        setCurrentPage(1);
    };

    const closeModal = () => {
        setDiscardConfirm(false);
        setIsModalOpen(false);
    };

    const clearForm = () => {
        setFormData({ name: '', plate_number: '', status: 'available' });
        setEditingUnit(null);
        setDiscardConfirm(false);
    };

    const handleAdd = () => {
        clearForm();
        setFormMode('add');
        setIsModalOpen(true);
    };

    const handleEdit = (unit: Unit) => {
        setEditingUnit(unit);
        setFormData({
            name: unit.name,
            plate_number: unit.plate_number,
            status: unit.status
        });
        setFormMode('edit');
        setIsModalOpen(true);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isDuplicatePlate || (formMode === 'edit' && !isEditDirty)) return;

        const cleanedName = formData.name.trim();
        if (!cleanedName || !cleanedPlate) {
            showToast('warning', 'Nama unit dan plat nomor wajib diisi');
            return;
        }

        setFormLoading(true);
        const payload = {
            name: cleanedName,
            plate_number: cleanedPlate,
            status: formData.status
        };

        try {
            if (formMode === 'add') {
                await ApiService.createUnit(payload);
            } else if (formMode === 'edit' && editingUnit) {
                await ApiService.updateUnit(editingUnit.id, payload);
            }
            showToast('success', formMode === 'add' ? 'Unit berhasil ditambahkan' : 'Data unit diperbarui');
            closeModal();
            fetchUnits();
            await queryClient.invalidateQueries({ queryKey: queryKeys.units });
        } catch (err: unknown) {
            const errorObj = err as { code?: string; message?: string };
            const isUniqueViolation =
                errorObj?.code === '23505' ||
                errorObj?.message?.includes('duplicate key') ||
                errorObj?.message?.includes('unique constraint') ||
                errorObj?.message?.includes('units_plate_number_key');

            if (isUniqueViolation) {
                showToast('error', `Plat nomor ${cleanedPlate} sudah digunakan unit lain.`);
            } else {
                showToast(
                    'error',
                    formMode === 'add' ? 'Gagal menambah unit. Coba lagi.' : 'Gagal memperbarui unit. Coba lagi.'
                );
            }
            console.error('[UnitList] Submit error:', err);
        } finally {
            setFormLoading(false);
        }
    };

    const handleDeleteClick = (unit: Unit) => {
        setDeleteModal({
            isOpen: true,
            unitId: unit.id,
            unitName: unit.name,
            plateNumber: unit.plate_number
        });
    };

    const executeDelete = async () => {
        if (!deleteModal.unitId) return;
        setFormLoading(true);

        try {
            await ApiService.deleteUnit(deleteModal.unitId);
            setUnits((prev) => prev.filter((u) => u.id !== deleteModal.unitId));
            await queryClient.invalidateQueries({ queryKey: queryKeys.units });
            showToast('success', 'Unit berhasil dihapus');
            setDeleteModal((prev) => ({ ...prev, isOpen: false }));
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : '';
            if (message.includes('foreign key constraint') || message.includes('violates foreign key')) {
                showToast(
                    'error',
                    'Unit tidak dapat dihapus karena masih tercatat di riwayat logbook. Hapus logbook terkait terlebih dahulu.'
                );
            } else {
                showToast('error', 'Gagal menghapus unit. Coba lagi beberapa saat lagi.');
            }
            console.error('Delete unit error:', err);
        } finally {
            setFormLoading(false);
        }
    };

    useLayoutEffect(() => {
        const spring = springRef.current;
        if (loading || error) {
            spring.initialized = false;
            return;
        }
        const activeBtn = tabRefs.current[statusFilter];
        const indicator = indicatorRef.current;
        if (!activeBtn || !indicator) return;

        let targetLeft = activeBtn.offsetLeft;
        let targetWidth = activeBtn.offsetWidth;
        const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        const syncToLayout = () => {
            const nextLeft = activeBtn.offsetLeft;
            const nextWidth = activeBtn.offsetWidth;
            if (Math.abs(nextLeft - targetLeft) < 0.5 && Math.abs(nextWidth - targetWidth) < 0.5) {
                return;
            }
            targetLeft = nextLeft;
            targetWidth = nextWidth;
            if (spring.rafId === 0 || prefersReducedMotion) {
                spring.x = { value: nextLeft, velocity: 0 };
                spring.w = { value: nextWidth, velocity: 0 };
                indicator.style.transform = `translateX(${nextLeft}px) scaleX(${nextWidth / 100})`;
            }
        };

        const resizeObserver =
            typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncToLayout) : null;
        resizeObserver?.observe(activeBtn);
        if (activeBtn.parentElement) {
            resizeObserver?.observe(activeBtn.parentElement);
        }

        cancelAnimationFrame(spring.rafId);

        if (!spring.initialized || prefersReducedMotion) {
            spring.x = { value: targetLeft, velocity: 0 };
            spring.w = { value: targetWidth, velocity: 0 };
            spring.initialized = true;
            indicator.style.transform = `translateX(${targetLeft}px) scaleX(${targetWidth / 100})`;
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
                indicatorRef.current.style.transform = `translateX(${spring.x.value}px) scaleX(${spring.w.value / 100})`;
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
    }, [statusFilter, stats.total, stats.available, stats.inUse, stats.maintenance, loading, error]);

    if (loading) {
        return <SkeletonUnitList />;
    }

    const filterTabs: { id: StatusFilter; label: string; count: number }[] = [
        { id: 'all', label: 'Semua', count: stats.total },
        { id: 'available', label: 'Tersedia', count: stats.available },
        { id: 'in-use', label: 'Digunakan', count: stats.inUse },
        { id: 'maintenance', label: 'Maintenance', count: stats.maintenance }
    ];

    const renderEmptyState = (isMobile = false) => (
        <>
            <p className="text-sm font-semibold text-slate-900">
                {units.length === 0 ? 'Belum ada unit terdaftar' : 'Tidak ada unit yang cocok'}
            </p>
            <p className="text-xs text-slate-500 mt-1 mb-5 leading-relaxed">
                {units.length === 0
                    ? 'Tambahkan unit pertama untuk mulai mencatat logbook operasional.'
                    : 'Ubah kata kunci pencarian atau pilih filter status lainnya.'}
            </p>
            {units.length === 0 ? (
                <button
                    type="button"
                    onClick={handleAdd}
                    className={`inline-flex items-center gap-2 px-4 ${
                        isMobile ? 'py-2.5 min-h-[44px]' : 'py-2 min-h-[40px]'
                    } text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 active:scale-[0.98] rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${PRESS_TRANSITION}`}
                >
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>Tambah Unit</span>
                </button>
            ) : (
                <button
                    type="button"
                    onClick={() => {
                        setSearchQuery('');
                        setStatusFilter('all');
                        setCurrentPage(1);
                    }}
                    className={`inline-flex items-center gap-2 px-4 ${
                        isMobile ? 'py-2.5 min-h-[44px]' : 'py-2 min-h-[40px]'
                    } text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 active:scale-[0.98] rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${PRESS_TRANSITION}`}
                >
                    Hapus Filter
                </button>
            )}
        </>
    );

    return (
        <div
            className={`space-y-8 max-w-7xl mx-auto py-4 sm:py-6 origin-top transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${
                isModalOpen || deleteModal.isOpen ? 'scale-[0.985] motion-reduce:scale-100' : 'scale-100'
            }`}
        >
            {/* Asymmetrical Bento Header */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 animate-vanguard-reveal">
                {/* Editorial Title & Primary CTA (7 cols) */}
                <div className="lg:col-span-7 p-1.5 rounded-[2rem] bg-slate-900/[0.03] ring-1 ring-slate-900/[0.06]">
                    <div className="h-full bg-white rounded-[calc(2rem-0.375rem)] p-6 sm:p-8 shadow-[0_24px_48px_-24px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-slate-900/[0.04] flex flex-col justify-between gap-6">
                        <div className="space-y-3">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100/90 ring-1 ring-slate-900/[0.06] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-600">
                                <span className="h-1.5 w-1.5 rounded-full bg-blue-600" aria-hidden="true" />
                                Armada Operasional
                            </span>
                            <div>
                                <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 tracking-[-0.03em] leading-tight">
                                    Manajemen Unit
                                </h1>
                                <p className="text-sm text-slate-500 mt-1.5 max-w-lg leading-relaxed">
                                    Kelola daftar unit, plat nomor, dan status operasional.
                                </p>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                            <button
                                type="button"
                                onClick={handleAdd}
                                className={`group w-full sm:w-auto inline-flex items-center justify-between sm:justify-center gap-3.5 bg-slate-950 hover:bg-slate-800 active:scale-[0.98] text-white pl-5 pr-2 py-2 rounded-full font-semibold text-sm shadow-[0_14px_30px_-12px_rgba(15,23,42,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 min-h-[48px] ${PRESS_TRANSITION}`}
                            >
                                <span>Tambah Unit</span>
                                <span
                                    aria-hidden="true"
                                    className={`w-8 h-8 rounded-full bg-white/15 flex items-center justify-center [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-105 [@media(hover:hover)_and_(pointer:fine)]:group-hover:bg-white/25 [@media(hover:hover)_and_(pointer:fine)]:group-hover:rotate-90 ${SPRING_TRANSITION}`}
                                >
                                    <Plus className="h-4 w-4 text-white" strokeWidth={1.5} />
                                </span>
                            </button>
                        </div>
                    </div>
                </div>

                {/* Fleet Telemetry Bento (5 cols) */}
                <div className="lg:col-span-5 grid grid-cols-2 gap-4">
                    {/* Available Units Metric */}
                    <div className="col-span-2 p-1.5 rounded-[2rem] bg-slate-900/[0.03] ring-1 ring-slate-900/[0.06]">
                        <div className="h-full bg-white rounded-[calc(2rem-0.375rem)] p-5 sm:p-6 shadow-[0_20px_40px_-24px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-slate-900/[0.04] flex items-center justify-between">
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                                    Unit Tersedia
                                </p>
                                <div className="mt-1.5 flex items-baseline gap-2">
                                    <span className="text-3xl font-bold tracking-[-0.03em] text-slate-950 tabular-nums">
                                        {stats.available}
                                    </span>
                                    <span className="text-xs font-medium text-slate-500">
                                        dari {stats.total} unit
                                    </span>
                                </div>
                            </div>
                            <div
                                aria-hidden="true"
                                className="w-11 h-11 rounded-2xl bg-emerald-50 ring-1 ring-emerald-600/15 flex items-center justify-center text-emerald-700 shrink-0"
                            >
                                <Car className="h-5 w-5" strokeWidth={1.25} />
                            </div>
                        </div>
                    </div>

                    {/* In-Use Metric */}
                    <div className="p-1.5 rounded-[1.75rem] bg-slate-900/[0.03] ring-1 ring-slate-900/[0.06]">
                        <div className="h-full bg-white rounded-[calc(1.75rem-0.375rem)] p-4 sm:p-5 shadow-[0_18px_36px_-22px_rgba(15,23,42,0.07),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-slate-900/[0.04] flex flex-col justify-between gap-3">
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                                    Digunakan
                                </span>
                                <KeyRound className="h-4 w-4 text-blue-600" strokeWidth={1.25} aria-hidden="true" />
                            </div>
                            <p className="text-2xl font-bold tracking-[-0.03em] text-slate-950 tabular-nums">
                                {stats.inUse}
                            </p>
                        </div>
                    </div>

                    {/* Maintenance Metric */}
                    <div className="p-1.5 rounded-[1.75rem] bg-slate-900/[0.03] ring-1 ring-slate-900/[0.06]">
                        <div className="h-full bg-white rounded-[calc(1.75rem-0.375rem)] p-4 sm:p-5 shadow-[0_18px_36px_-22px_rgba(15,23,42,0.07),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-slate-900/[0.04] flex flex-col justify-between gap-3">
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                                    Maintenance
                                </span>
                                <Wrench className="h-4 w-4 text-rose-600" strokeWidth={1.25} aria-hidden="true" />
                            </div>
                            <p className="text-2xl font-bold tracking-[-0.03em] text-slate-950 tabular-nums">
                                {stats.maintenance}
                            </p>
                        </div>
                    </div>
                </div>
            </div>

            {/* Error Banner with Recovery */}
            {error && (
                <div
                    role="alert"
                    className="p-1.5 rounded-[1.75rem] bg-rose-500/[0.06] ring-1 ring-rose-500/15 animate-vanguard-reveal"
                >
                    <div className="bg-white rounded-[calc(1.75rem-0.375rem)] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ring-1 ring-rose-500/10">
                        <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                                <AlertCircle className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                            </div>
                            <div>
                                <p className="text-sm font-semibold text-slate-900">{error}</p>
                                <p className="text-xs text-slate-500">
                                    Periksa koneksi jaringan lalu muat ulang daftar unit.
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={fetchUnits}
                            className={`inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] rounded-full bg-slate-900 hover:bg-slate-800 active:scale-[0.98] text-white text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 ${PRESS_TRANSITION}`}
                        >
                            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                            <span>Coba Lagi</span>
                        </button>
                    </div>
                </div>
            )}

            {/* Search & Filter Toolbar */}
            {!error && (
                <div
                    ref={listTopRef}
                    className="scroll-mt-6 flex flex-col md:flex-row md:items-center justify-between gap-3 animate-vanguard-reveal"
                    style={{ animationDelay: '70ms' }}
                >
                    <div className="relative flex-1 max-w-md">
                        <Search
                            className="h-4 w-4 text-slate-400 pointer-events-none absolute start-4 top-1/2 -translate-y-1/2"
                            strokeWidth={1.5}
                            aria-hidden="true"
                        />
                        <input
                            ref={searchInputRef}
                            type="search"
                            enterKeyHint="search"
                            value={searchQuery}
                            onChange={(e) => {
                                setSearchQuery(e.target.value);
                                setCurrentPage(1);
                            }}
                            placeholder="Cari nama unit atau plat nomor…"
                            aria-label="Cari unit"
                            className="w-full ps-11 pe-11 py-2.5 min-h-[44px] bg-white rounded-full ring-1 ring-slate-900/[0.08] shadow-[0_8px_24px_-16px_rgba(15,23,42,0.12)] focus:ring-2 focus:ring-blue-600/30 text-base md:text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-[background-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none [&::-webkit-search-cancel-button]:appearance-none"
                        />
                        <div className="pointer-events-none absolute end-0 top-1/2 -translate-y-1/2">
                            <Transition
                                show={searchQuery.length > 0}
                                as={Fragment}
                                enter="transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-[100ms]"
                                enterFrom="opacity-0 scale-[0.88] motion-reduce:scale-100"
                                enterTo="opacity-100 scale-100"
                                leave="transition-[opacity,transform] duration-[120ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-[100ms]"
                                leaveFrom="opacity-100 scale-100"
                                leaveTo="opacity-0 scale-[0.88] motion-reduce:scale-100"
                            >
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSearchQuery('');
                                        setCurrentPage(1);
                                        searchInputRef.current?.focus();
                                    }}
                                    aria-label="Hapus pencarian"
                                    className={`pointer-events-auto w-11 h-11 inline-flex items-center justify-center rounded-full text-slate-500 hover:text-slate-900 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${PRESS_TRANSITION}`}
                                >
                                    <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                </button>
                            </Transition>
                        </div>
                    </div>

                    <div
                        role="tablist"
                        aria-label="Filter status unit"
                        className="relative inline-flex items-center p-1 rounded-full bg-slate-900/[0.04] ring-1 ring-slate-900/[0.06] max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden self-start md:self-auto"
                    >
                        <span
                            ref={indicatorRef}
                            aria-hidden="true"
                            className="filter-tab-indicator opacity-0 pointer-events-none absolute top-1 bottom-1 left-0 w-[100px] origin-left rounded-full bg-white shadow-[0_4px_12px_-4px_rgba(15,23,42,0.12)] ring-1 ring-slate-900/[0.05]"
                        />
                        {filterTabs.map((tab) => {
                            const isSelected = statusFilter === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    ref={(el) => {
                                        tabRefs.current[tab.id] = el;
                                    }}
                                    type="button"
                                    role="tab"
                                    aria-selected={isSelected}
                                    onClick={() => {
                                        setStatusFilter(tab.id);
                                        setCurrentPage(1);
                                    }}
                                    className={`filter-tab-btn relative z-10 inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[36px] rounded-full text-xs font-semibold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                                        isSelected ? 'text-slate-950' : 'filter-tab-inactive text-slate-600'
                                    }`}
                                >
                                    <span>{tab.label}</span>
                                    <span
                                        className={`tabular-nums px-1.5 py-0.5 rounded-full text-[10px] ${
                                            isSelected ? 'bg-slate-100 text-slate-700' : 'bg-slate-900/[0.05] text-slate-500'
                                        }`}
                                    >
                                        {tab.count}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Modal Form — Double-Bezel with Coordinated Enter/Exit */}
            {createPortal(
                <Transition show={isModalOpen} as={Fragment} afterLeave={clearForm}>
                    <div
                        ref={modalRef}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="unit-modal-title"
                        className="fixed inset-0 z-50 flex items-center justify-center pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:p-4"
                        style={{ overscrollBehavior: 'contain' }}
                    >
                        <TransitionChild
                            as={Fragment}
                            enter="transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-[120ms]"
                            enterFrom="opacity-0"
                            enterTo="opacity-100"
                            leave="transition-opacity duration-[150ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-[120ms]"
                            leaveFrom="opacity-100"
                            leaveTo="opacity-0"
                        >
                            <div
                                aria-hidden="true"
                                className="modal-scrim fixed inset-0 bg-slate-950/35 backdrop-blur-md"
                                onClick={attemptCloseModal}
                            />
                        </TransitionChild>

                        <TransitionChild
                            as={Fragment}
                            enter="transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-[120ms]"
                            enterFrom="opacity-0 scale-[0.96] motion-reduce:scale-100"
                            enterTo="opacity-100 scale-100"
                            leave="transition-[opacity,transform] duration-[160ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-[120ms]"
                            leaveFrom="opacity-100 scale-100"
                            leaveTo="opacity-0 scale-[0.97] motion-reduce:scale-100"
                        >
                            <div className="relative z-10 w-full max-w-md p-1 md:p-1.5 rounded-[1.75rem] md:rounded-[2.25rem] bg-white/30 ring-1 ring-white/40 shadow-[0_32px_80px_-20px_rgba(15,23,42,0.3)]">
                                <div className="bg-white rounded-[calc(1.75rem-0.25rem)] md:rounded-[calc(2.25rem-0.375rem)] ring-1 ring-slate-900/[0.06] overflow-hidden flex flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2.75rem)]">
                                    <div
                                        className={`px-5 md:px-6 py-5 md:py-6 border-b transition-colors duration-150 flex items-center justify-between gap-4 shrink-0 ${
                                            scrollEdges.top ? 'border-slate-100' : 'border-transparent'
                                        }`}
                                    >
                                        <div>
                                            <span className="inline-block text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500 mb-1">
                                                {formMode === 'add' ? 'Unit Baru' : 'Pembaruan Unit'}
                                            </span>
                                            <h2 id="unit-modal-title" className="text-lg font-bold text-slate-950 tracking-[-0.02em]">
                                                {formMode === 'add' ? 'Tambah Unit Baru' : 'Edit Unit'}
                                            </h2>
                                            <p className="text-xs text-slate-500 mt-0.5">
                                                {formMode === 'add'
                                                    ? 'Isi nama unit, plat nomor, dan status.'
                                                    : 'Ubah informasi atau status unit.'}
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={attemptCloseModal}
                                            aria-label="Tutup form"
                                            className={`w-11 h-11 md:w-9 md:h-9 rounded-full bg-slate-100/80 hover:bg-slate-200/80 text-slate-600 hover:text-slate-950 active:scale-95 flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${PRESS_TRANSITION}`}
                                        >
                                            <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                                        </button>
                                    </div>

                                    <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                                        <div className="relative flex-1 min-h-0 flex flex-col">
                                            <div
                                                aria-hidden="true"
                                                className={`pointer-events-none absolute inset-x-0 top-0 z-10 h-5 bg-gradient-to-b from-white to-transparent transition-opacity duration-150 ${
                                                    scrollEdges.top ? 'opacity-100' : 'opacity-0'
                                                }`}
                                            />
                                            <div
                                                ref={formScrollRef}
                                                onScroll={updateScrollEdges}
                                                className="px-5 md:px-6 py-6 space-y-4 bg-white overflow-y-auto overscroll-contain flex-1 min-h-0"
                                            >
                                                <div>
                                                    <label
                                                        htmlFor="unit_name"
                                                        className="block text-[11px] font-semibold text-slate-600 uppercase tracking-[0.14em] mb-1.5"
                                                    >
                                                        Nama Unit *
                                                    </label>
                                                    <input
                                                        id="unit_name"
                                                        type="text"
                                                        required
                                                        enterKeyHint="next"
                                                        className={INPUT_BASE}
                                                        value={formData.name}
                                                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                                        placeholder="Contoh: Avanza 1"
                                                    />
                                                </div>

                                                <div>
                                                    <label
                                                        htmlFor="plate_number"
                                                        className="block text-[11px] font-semibold text-slate-600 uppercase tracking-[0.14em] mb-1.5"
                                                    >
                                                        Plat Nomor *
                                                    </label>
                                                    <input
                                                        id="plate_number"
                                                        type="text"
                                                        required
                                                        pattern="[A-Z0-9 ]+"
                                                        autoCapitalize="characters"
                                                        autoCorrect="off"
                                                        spellCheck={false}
                                                        enterKeyHint="done"
                                                        aria-invalid={isDuplicatePlate}
                                                        aria-describedby={isDuplicatePlate ? 'plate-hint plate-error' : 'plate-hint'}
                                                        className={`${isDuplicatePlate ? INPUT_ERROR : INPUT_BASE} tabular-nums uppercase`}
                                                        value={formData.plate_number}
                                                        onChange={(e) =>
                                                            setFormData({
                                                                ...formData,
                                                                plate_number: e.target.value.toUpperCase().replace(/[^A-Z0-9 ]/g, '')
                                                            })
                                                        }
                                                        placeholder="Contoh: B 1234 ABC"
                                                    />
                                                    <p id="plate-hint" className="text-xs text-slate-500 mt-1.5">
                                                        Hanya huruf kapital, angka, dan spasi.
                                                    </p>
                                                    {isDuplicatePlate && (
                                                        <p
                                                            id="plate-error"
                                                            role="alert"
                                                            className="inline-feedback-enter text-xs font-medium text-rose-600 mt-1"
                                                        >
                                                            Plat nomor {cleanedPlate} sudah digunakan unit lain.
                                                        </p>
                                                    )}
                                                </div>

                                                <div>
                                                    <label
                                                        htmlFor="unit_status"
                                                        className="block text-[11px] font-semibold text-slate-600 uppercase tracking-[0.14em] mb-1.5"
                                                    >
                                                        Status *
                                                    </label>
                                                    <Select
                                                        id="unit_status"
                                                        position="top"
                                                        value={formData.status}
                                                        onChange={(val) => setFormData({ ...formData, status: val as Unit['status'] })}
                                                        options={[
                                                            { value: 'available', label: 'Tersedia' },
                                                            { value: 'in-use', label: 'Digunakan' },
                                                            { value: 'maintenance', label: 'Maintenance' }
                                                        ]}
                                                        className="[&>button]:rounded-2xl [&>button]:py-3 [&>button]:ps-4 [&>button]:pe-10 [&>button]:bg-slate-50/70 [&>button]:border-0 [&>button]:ring-1 [&>button]:ring-slate-900/[0.08] [&>button]:focus:ring-2 [&>button]:focus:ring-blue-600/30 [&>button]:font-medium [&>button]:text-base [&>button]:md:text-sm"
                                                    />
                                                </div>
                                            </div>
                                            <div
                                                aria-hidden="true"
                                                className={`pointer-events-none absolute inset-x-0 bottom-0 z-10 h-5 bg-gradient-to-t from-white to-transparent transition-opacity duration-150 ${
                                                    scrollEdges.bottom ? 'opacity-100' : 'opacity-0'
                                                }`}
                                            />
                                        </div>

                                        <div
                                            className={`px-5 md:px-6 py-4 bg-slate-50/70 border-t transition-colors duration-150 shrink-0 space-y-3 ${
                                                scrollEdges.bottom ? 'border-slate-100' : 'border-transparent'
                                            }`}
                                        >
                                            <Transition
                                                show={discardConfirm}
                                                as={Fragment}
                                                enter="transition-[opacity,transform] duration-[180ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-[120ms]"
                                                enterFrom="opacity-0 translate-y-1.5 scale-[0.98] motion-reduce:translate-y-0 motion-reduce:scale-100"
                                                enterTo="opacity-100 translate-y-0 scale-100"
                                                leave="transition-[opacity,transform] duration-[140ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-[120ms]"
                                                leaveFrom="opacity-100 translate-y-0 scale-100"
                                                leaveTo="opacity-0 translate-y-1.5 scale-[0.98] motion-reduce:translate-y-0 motion-reduce:scale-100"
                                            >
                                                <div
                                                    role="alert"
                                                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-amber-50/90 ring-1 ring-amber-600/20 px-3.5 py-2.5 text-xs"
                                                >
                                                    <span className="font-medium text-amber-900">
                                                        Perubahan belum disimpan
                                                    </span>
                                                    <div className="flex items-center gap-1.5">
                                                        <button
                                                            ref={continueEditBtnRef}
                                                            type="button"
                                                            onClick={() => setDiscardConfirm(false)}
                                                            className={`px-3 py-1.5 min-h-[36px] rounded-full bg-white hover:bg-amber-100/60 text-slate-700 ring-1 ring-slate-900/[0.08] font-semibold active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${PRESS_TRANSITION}`}
                                                        >
                                                            Lanjut Edit
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setIsModalOpen(false)}
                                                            className={`px-3 py-1.5 min-h-[36px] rounded-full bg-rose-600 hover:bg-rose-700 text-white font-semibold active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 ${PRESS_TRANSITION}`}
                                                        >
                                                            Buang
                                                        </button>
                                                    </div>
                                                </div>
                                            </Transition>
                                            <div className="flex flex-wrap sm:flex-nowrap gap-2.5 sm:gap-3">
                                                <button
                                                    type="button"
                                                    onClick={attemptCloseModal}
                                                    className={`flex-none px-6 py-2.5 min-h-[44px] bg-white hover:bg-slate-100/80 text-slate-700 ring-1 ring-slate-900/[0.08] font-semibold text-sm rounded-full active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${PRESS_TRANSITION}`}
                                                >
                                                    Batal
                                                </button>
                                                <button
                                                    type="submit"
                                                    disabled={
                                                        formLoading ||
                                                        isDuplicatePlate ||
                                                        (formMode === 'edit' && !isEditDirty)
                                                    }
                                                    className={`flex-1 min-w-[160px] whitespace-nowrap px-4 py-2.5 min-h-[44px] bg-slate-950 hover:bg-slate-800 active:scale-[0.98] text-white font-semibold text-sm rounded-full shadow-[0_10px_24px_-10px_rgba(15,23,42,0.45)] disabled:opacity-50 disabled:scale-100 flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 ${PRESS_TRANSITION}`}
                                                >
                                                    {formLoading ? (
                                                        <>
                                                            <div
                                                                aria-hidden="true"
                                                                className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin"
                                                            />
                                                            {formMode === 'add' ? 'Menambahkan…' : 'Menyimpan…'}
                                                        </>
                                                    ) : (
                                                        formMode === 'add' ? 'Tambah Unit' : 'Simpan Perubahan'
                                                    )}
                                                </button>
                                            </div>
                                        </div>
                                    </form>
                                </div>
                            </div>
                        </TransitionChild>
                    </div>
                </Transition>,
                document.body
            )}

            {/* Desktop Table — Double-Bezel Surface */}
            {!error && (
                <div
                    className="hidden md:block p-1.5 rounded-[2rem] bg-slate-900/[0.03] ring-1 ring-slate-900/[0.06] animate-vanguard-reveal"
                    style={{ animationDelay: '120ms' }}
                >
                    <div className="bg-white rounded-[calc(2rem-0.375rem)] shadow-[0_24px_48px_-24px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-slate-900/[0.04] overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[640px]">
                                <thead>
                                    <tr className="bg-slate-50/70 border-b border-slate-100">
                                        <th
                                            scope="col"
                                            className="text-left py-4 px-6 text-[11px] uppercase tracking-[0.16em] font-semibold text-slate-500"
                                        >
                                            Unit
                                        </th>
                                        <th
                                            scope="col"
                                            className="text-left py-4 px-6 text-[11px] uppercase tracking-[0.16em] font-semibold text-slate-500"
                                        >
                                            Status
                                        </th>
                                        <th
                                            scope="col"
                                            className="text-right py-4 px-6 text-[11px] uppercase tracking-[0.16em] font-semibold text-slate-500"
                                        >
                                            Aksi
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {filteredUnits.length === 0 ? (
                                        <tr>
                                            <td colSpan={3} className="py-16 px-6">
                                                <div className="flex flex-col items-center justify-center text-center max-w-sm mx-auto">
                                                    {renderEmptyState(false)}
                                                </div>
                                            </td>
                                        </tr>
                                    ) : (
                                        paginatedUnits.map((unit) => {
                                            const isMaintenance = unit.status === 'maintenance';
                                            return (
                                                <tr
                                                    key={unit.id}
                                                    className="group [@media(hover:hover)_and_(pointer:fine)]:hover:bg-slate-50/80 transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]"
                                                >
                                                    <td className="py-4 px-6">
                                                        <div className="flex items-center gap-3.5">
                                                            <div
                                                                aria-hidden="true"
                                                                className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold text-xs shrink-0 ring-1 ${
                                                                    isMaintenance
                                                                        ? 'bg-slate-100 text-slate-500 ring-slate-900/[0.06]'
                                                                        : 'bg-slate-900/[0.04] text-slate-800 ring-slate-900/[0.08]'
                                                                }`}
                                                            >
                                                                <span className="uppercase">{unit.name.substring(0, 2)}</span>
                                                            </div>
                                                            <div className="min-w-0">
                                                                <p
                                                                    className={`font-semibold text-sm truncate transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                                                                        isMaintenance
                                                                            ? 'text-slate-500'
                                                                            : 'text-slate-950 [@media(hover:hover)_and_(pointer:fine)]:group-hover:text-blue-700'
                                                                    }`}
                                                                >
                                                                    {unit.name}
                                                                </p>
                                                                <p className="text-xs text-slate-500 tabular-nums font-medium tracking-wide truncate">
                                                                    {unit.plate_number}
                                                                </p>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="py-4 px-6">{renderStatusBadge(unit.status)}</td>
                                                    <td className="py-4 px-6 text-right">
                                                        <div className="inline-flex items-center justify-end gap-1.5">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleEdit(unit)}
                                                                title="Edit unit"
                                                                aria-label={`Edit unit ${unit.name}`}
                                                                className={`w-9 h-9 rounded-full inline-flex items-center justify-center text-slate-500 hover:text-blue-700 hover:bg-blue-50 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${PRESS_TRANSITION}`}
                                                            >
                                                                <Pencil className="h-4 w-4" strokeWidth={1.35} aria-hidden="true" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDeleteClick(unit)}
                                                                title="Hapus unit"
                                                                aria-label={`Hapus unit ${unit.name}`}
                                                                className={`w-9 h-9 rounded-full inline-flex items-center justify-center text-slate-500 hover:text-rose-700 hover:bg-rose-50 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 ${PRESS_TRANSITION}`}
                                                            >
                                                                <Trash2 className="h-4 w-4" strokeWidth={1.35} aria-hidden="true" />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* Mobile Cards — Double-Bezel Stack */}
            {!error && (
                <div className="md:hidden space-y-4 animate-vanguard-reveal" style={{ animationDelay: '120ms' }}>
                    {filteredUnits.length === 0 ? (
                        <div className="p-1.5 rounded-[1.75rem] bg-slate-900/[0.03] ring-1 ring-slate-900/[0.06]">
                            <div className="bg-white rounded-[calc(1.75rem-0.375rem)] p-8 text-center ring-1 ring-slate-900/[0.04]">
                                {renderEmptyState(true)}
                            </div>
                        </div>
                    ) : (
                        paginatedUnits.map((unit) => {
                            const isMaintenance = unit.status === 'maintenance';
                            return (
                                <div
                                    key={unit.id}
                                    className="p-1.5 rounded-[1.75rem] bg-slate-900/[0.03] ring-1 ring-slate-900/[0.06]"
                                >
                                    <div className="bg-white rounded-[calc(1.75rem-0.375rem)] p-5 shadow-[0_18px_36px_-22px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-slate-900/[0.04] flex flex-col">
                                        {/* Header Area */}
                                        <div className="flex justify-between items-start gap-3 mb-4">
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div
                                                    aria-hidden="true"
                                                    className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold text-xs shrink-0 ring-1 ${
                                                        isMaintenance
                                                            ? 'bg-slate-100 text-slate-500 ring-slate-900/[0.06]'
                                                            : 'bg-slate-900/[0.04] text-slate-800 ring-slate-900/[0.08]'
                                                    }`}
                                                >
                                                    <span className="uppercase">{unit.name.substring(0, 2)}</span>
                                                </div>
                                                <div className="min-w-0">
                                                    <h3
                                                        className={`text-base font-bold tracking-[-0.02em] leading-snug truncate ${
                                                            isMaintenance ? 'text-slate-500' : 'text-slate-950'
                                                        }`}
                                                    >
                                                        {unit.name}
                                                    </h3>
                                                    <span className="block text-xs text-slate-500 tabular-nums font-medium tracking-wide truncate">
                                                        {unit.plate_number}
                                                    </span>
                                                </div>
                                            </div>
                                            {renderStatusBadge(unit.status, true)}
                                        </div>

                                        <div className="border-t border-slate-100 mb-4" />

                                        {/* Action Area */}
                                        <div className="mt-auto flex flex-wrap items-center justify-end gap-2">
                                            <button
                                                type="button"
                                                onClick={() => handleEdit(unit)}
                                                aria-label={`Edit unit ${unit.name}`}
                                                className={`px-4 py-2 min-h-[44px] bg-white hover:bg-slate-50 active:scale-[0.98] text-slate-700 ring-1 ring-slate-900/[0.08] rounded-full font-semibold text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${PRESS_TRANSITION}`}
                                            >
                                                Edit
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleDeleteClick(unit)}
                                                aria-label={`Hapus unit ${unit.name}`}
                                                className={`px-4 py-2 min-h-[44px] bg-rose-50/70 hover:bg-rose-100/80 active:scale-[0.98] text-rose-700 ring-1 ring-rose-600/15 rounded-full font-semibold text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 ${PRESS_TRANSITION}`}
                                            >
                                                Hapus
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            )}

            {/* Pagination — Apple-style Double-Bezel Island */}
            {!error && filteredUnits.length > 0 && (
                <div className="relative z-20 w-full min-w-0 animate-vanguard-reveal" style={{ animationDelay: '160ms' }}>
                    <SoftPagination
                        currentPage={safeCurrentPage}
                        totalItems={filteredUnits.length}
                        pageSize={pageSize}
                        onPageChange={handlePageChange}
                        onPageSizeChange={handlePageSizeChange}
                        pageSizeOptions={[5, 10, 20, 50]}
                        itemLabel="unit"
                        ariaLabel="Navigasi halaman unit"
                    />
                </div>
            )}

            {/* Delete Confirmation Modal */}
            <DeleteConfirmModal
                isOpen={deleteModal.isOpen}
                onClose={() => setDeleteModal((prev) => ({ ...prev, isOpen: false }))}
                onConfirm={executeDelete}
                title={`Hapus "${deleteModal.unitName}"?`}
                description={`Unit ${deleteModal.unitName} (${deleteModal.plateNumber}) akan dihapus permanen dari sistem.`}
                warningText="Penghapusan akan dibatalkan jika unit masih terhubung dengan data logbook atau laporan pengeluaran."
                confirmText="Hapus Unit"
                cancelText="Batal"
                loading={formLoading}
            />
        </div>
    );
}
