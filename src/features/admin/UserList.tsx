import { Fragment, useCallback, useEffect, useLayoutEffect, useState, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Transition, TransitionChild } from '@headlessui/react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiService } from '../../services/api';
import type { User, UserRole } from '../../types';
import {
    Plus,
    Pencil,
    Trash2,
    X,
    Check,
    UserCheck,
    UserX,
    AlertCircle,
    Search,
    RefreshCw,
    Users,
    ShieldCheck,
    Car,
    Eye,
    EyeOff,
    Loader2
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { SkeletonUserList } from '../../components/ui/Skeleton';
import Select from '../../components/ui/Select';
import DeleteConfirmModal from '../../components/ui/DeleteConfirmModal';
import { MIN_PASSWORD_LENGTH } from '../../constants';
import { queryKeys } from '../../lib/queryKeys';
import { stepSpring, type SpringState } from '../../utils/spring';

type FormMode = 'add' | 'edit';
type StatusFilter = 'all' | 'active' | 'inactive';

interface UserFormData {
    email: string;
    password: string;
    username: string;
    full_name: string;
    role: UserRole;
}

const SPRING_TRANSITION = 'transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]';
const PRESS_TRANSITION =
    'transition-[transform,background-color,color,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:active:scale-100';
const INPUT_CORE =
    'w-full px-4 py-3 bg-slate-50/70 ring-1 rounded-2xl focus:bg-white focus:ring-2 font-medium text-base md:text-sm text-slate-900 outline-none placeholder:text-slate-400 transition-[background-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none';
const INPUT_BASE = `${INPUT_CORE} ring-slate-900/[0.08] focus:ring-blue-600/30`;
const INPUT_ERROR = `${INPUT_CORE} ring-rose-500/60 focus:ring-rose-500/40`;

export default function UserList() {
    const { showToast } = useToast();
    const queryClient = useQueryClient();
    const [users, setUsers] = useState<User[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [pendingUserId, setPendingUserId] = useState<string | null>(null);

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [formMode, setFormMode] = useState<FormMode>('add');
    const [editingUser, setEditingUser] = useState<User | null>(null);
    const [formData, setFormData] = useState<UserFormData>({
        email: '',
        password: '',
        username: '',
        full_name: '',
        role: 'driver'
    });
    const [formLoading, setFormLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [emailTouched, setEmailTouched] = useState(false);
    const [discardConfirm, setDiscardConfirm] = useState(false);
    const [scrollEdges, setScrollEdges] = useState<{ top: boolean; bottom: boolean }>({
        top: false,
        bottom: false
    });

    const modalRef = useRef<HTMLDivElement>(null);
    const formScrollRef = useRef<HTMLDivElement>(null);
    const continueEditBtnRef = useRef<HTMLButtonElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);
    const previousFocusRef = useRef<HTMLElement | null>(null);
    const tabRefs = useRef<Record<StatusFilter, HTMLButtonElement | null>>({
        all: null,
        active: null,
        inactive: null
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

    const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; userId: string; userName: string }>({
        isOpen: false,
        userId: '',
        userName: ''
    });

    const fetchUsers = async () => {
        setError('');
        try {
            const data = await ApiService.getUsers();
            setUsers(data);
        } catch (err) {
            setError('Gagal memuat data pengguna');
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchUsers();
    }, []);

    const trimmedEmail = formData.email.trim();
    const isEmailInvalid =
        formMode === 'add' &&
        emailTouched &&
        (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail));
    const emailErrorText = !trimmedEmail
        ? 'Email wajib diisi.'
        : 'Format email belum valid (contoh: nama@domain.com).';

    const trimmedUsername = formData.username.trim();
    const isDuplicateUsername = useMemo(() => {
        const normalized = trimmedUsername.toLowerCase();
        if (!normalized) return false;
        return users.some(
            (u) =>
                u.username.trim().toLowerCase() === normalized &&
                (formMode !== 'edit' || u.id !== editingUser?.id)
        );
    }, [users, trimmedUsername, formMode, editingUser?.id]);

    const isEditDirty =
        formMode === 'edit' &&
        editingUser !== null &&
        (formData.username.trim() !== editingUser.username ||
            formData.full_name.trim() !== editingUser.full_name ||
            formData.role !== editingUser.role);

    const hasUnsavedChanges =
        formMode === 'add'
            ? Boolean(formData.email || formData.password || formData.full_name || formData.username)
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
        const active = users.filter((u) => u.status === 'active').length;
        const admins = users.filter((u) => u.role === 'admin').length;
        const drivers = users.filter((u) => u.role === 'driver').length;
        return { total: users.length, active, inactive: users.length - active, admins, drivers };
    }, [users]);

    const filteredUsers = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return users.filter((user) => {
            if (statusFilter !== 'all' && user.status !== statusFilter) return false;
            if (!q) return true;
            return (
                (user.full_name || '').toLowerCase().includes(q) ||
                user.username.toLowerCase().includes(q) ||
                (user.email || '').toLowerCase().includes(q)
            );
        });
    }, [users, searchQuery, statusFilter]);

    const closeModal = () => {
        setDiscardConfirm(false);
        setIsModalOpen(false);
    };

    const clearForm = () => {
        setFormData({ email: '', password: '', username: '', full_name: '', role: 'driver' });
        setEditingUser(null);
        setShowPassword(false);
        setEmailTouched(false);
        setDiscardConfirm(false);
    };

    const handleAdd = () => {
        clearForm();
        setFormMode('add');
        setIsModalOpen(true);
    };

    const handleEdit = (user: User) => {
        setEditingUser(user);
        setShowPassword(false);
        setEmailTouched(false);
        setFormData({
            email: user.email || '',
            password: '',
            username: user.username,
            full_name: user.full_name,
            role: user.role
        });
        setFormMode('edit');
        setIsModalOpen(true);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isDuplicateUsername || (formMode === 'edit' && !isEditDirty)) return;
        setFormLoading(true);

        try {
            if (formMode === 'add') {
                if (!formData.email || !formData.password) {
                    showToast('error', 'Email dan password wajib diisi');
                    setFormLoading(false);
                    return;
                }
                await ApiService.createUser({
                    email: formData.email,
                    password: formData.password,
                    username: formData.username,
                    full_name: formData.full_name,
                    role: formData.role
                });
            } else if (formMode === 'edit' && editingUser) {
                await ApiService.updateUser(editingUser.id, {
                    username: formData.username,
                    full_name: formData.full_name,
                    role: formData.role
                });
            }
            showToast('success', formMode === 'add' ? 'Pengguna berhasil ditambahkan' : 'Data pengguna diperbarui');
            closeModal();
            fetchUsers();
            await queryClient.invalidateQueries({ queryKey: queryKeys.users });
        } catch (err) {
            showToast('error', formMode === 'add' ? 'Gagal menambah pengguna' : 'Gagal memperbarui pengguna. Coba lagi.');
            console.error(err);
        } finally {
            setFormLoading(false);
        }
    };

    const handleDelete = async (id: string) => {
        if (pendingUserId === id) return;
        setPendingUserId(id);
        try {
            await ApiService.deleteUser(id);
            setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, status: 'inactive' } : u)));
            await queryClient.invalidateQueries({ queryKey: queryKeys.users });
            showToast('success', 'Pengguna berhasil dinonaktifkan');
        } catch (err) {
            showToast('error', 'Gagal menonaktifkan pengguna');
            console.error(err);
        } finally {
            setPendingUserId(null);
        }
    };

    const handleReactivate = async (id: string) => {
        if (pendingUserId === id) return;
        setPendingUserId(id);
        try {
            await ApiService.reactivateUser(id);
            setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, status: 'active' } : u)));
            await queryClient.invalidateQueries({ queryKey: queryKeys.users });
            showToast('success', 'Pengguna berhasil diaktifkan kembali');
        } catch (err) {
            showToast('error', 'Gagal mengaktifkan pengguna');
            console.error(err);
        } finally {
            setPendingUserId(null);
        }
    };

    const handleHardDeleteClick = (id: string, name: string) => {
        setDeleteModal({ isOpen: true, userId: id, userName: name });
    };

    const executeHardDelete = async () => {
        if (!deleteModal.userId) return;
        setFormLoading(true);

        try {
            await ApiService.deleteUserPermanently(deleteModal.userId);
            setUsers((prev) => prev.filter((u) => u.id !== deleteModal.userId));
            await queryClient.invalidateQueries({ queryKey: queryKeys.users });
            showToast('success', 'Pengguna berhasil dihapus permanen');
            setDeleteModal((prev) => ({ ...prev, isOpen: false }));
        } catch (err: unknown) {
            showToast('error', 'Gagal menghapus pengguna. Coba lagi beberapa saat lagi.');
            console.error(err);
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
    }, [statusFilter, stats.total, stats.active, stats.inactive, loading, error]);

    if (loading) {
        return <SkeletonUserList />;
    }

    const filterTabs: { id: StatusFilter; label: string; count: number }[] = [
        { id: 'all', label: 'Semua', count: stats.total },
        { id: 'active', label: 'Aktif', count: stats.active },
        { id: 'inactive', label: 'Nonaktif', count: stats.inactive }
    ];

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
                                Direktori Akses
                            </span>
                            <div>
                                <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 tracking-[-0.03em] leading-tight">
                                    Manajemen Pengguna
                                </h1>
                                <p className="text-sm text-slate-500 mt-1.5 max-w-lg leading-relaxed">
                                    Kelola akun, peran, dan status akses driver serta admin.
                                </p>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                            <button
                                type="button"
                                onClick={handleAdd}
                                className={`group w-full sm:w-auto inline-flex items-center justify-between sm:justify-center gap-3.5 bg-slate-950 hover:bg-slate-800 active:scale-[0.98] text-white pl-5 pr-2 py-2 rounded-full font-semibold text-sm shadow-[0_14px_30px_-12px_rgba(15,23,42,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 min-h-[48px] ${PRESS_TRANSITION}`}
                            >
                                <span>Tambah Pengguna</span>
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

                {/* Operational Telemetry Bento (5 cols) */}
                <div className="lg:col-span-5 grid grid-cols-2 gap-4">
                    {/* Active Users Metric */}
                    <div className="col-span-2 p-1.5 rounded-[2rem] bg-slate-900/[0.03] ring-1 ring-slate-900/[0.06]">
                        <div className="h-full bg-white rounded-[calc(2rem-0.375rem)] p-5 sm:p-6 shadow-[0_20px_40px_-24px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-slate-900/[0.04] flex items-center justify-between">
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                                    Pengguna Aktif
                                </p>
                                <div className="mt-1.5 flex items-baseline gap-2">
                                    <span className="text-3xl font-bold tracking-[-0.03em] text-slate-950 tabular-nums">
                                        {stats.active}
                                    </span>
                                    <span className="text-xs font-medium text-slate-500">
                                        dari {stats.total} pengguna
                                    </span>
                                </div>
                            </div>
                            <div
                                aria-hidden="true"
                                className="w-11 h-11 rounded-2xl bg-emerald-50 ring-1 ring-emerald-600/15 flex items-center justify-center text-emerald-700 shrink-0"
                            >
                                <Users className="h-5 w-5" strokeWidth={1.25} />
                            </div>
                        </div>
                    </div>

                    {/* Drivers Metric */}
                    <div className="p-1.5 rounded-[1.75rem] bg-slate-900/[0.03] ring-1 ring-slate-900/[0.06]">
                        <div className="h-full bg-white rounded-[calc(1.75rem-0.375rem)] p-4 sm:p-5 shadow-[0_18px_36px_-22px_rgba(15,23,42,0.07),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-slate-900/[0.04] flex flex-col justify-between gap-3">
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                                    Driver
                                </span>
                                <Car className="h-4 w-4 text-blue-600" strokeWidth={1.25} aria-hidden="true" />
                            </div>
                            <p className="text-2xl font-bold tracking-[-0.03em] text-slate-950 tabular-nums">
                                {stats.drivers}
                            </p>
                        </div>
                    </div>

                    {/* Admins Metric */}
                    <div className="p-1.5 rounded-[1.75rem] bg-slate-900/[0.03] ring-1 ring-slate-900/[0.06]">
                        <div className="h-full bg-white rounded-[calc(1.75rem-0.375rem)] p-4 sm:p-5 shadow-[0_18px_36px_-22px_rgba(15,23,42,0.07),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-slate-900/[0.04] flex flex-col justify-between gap-3">
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                                    Admin
                                </span>
                                <ShieldCheck className="h-4 w-4 text-purple-600" strokeWidth={1.25} aria-hidden="true" />
                            </div>
                            <p className="text-2xl font-bold tracking-[-0.03em] text-slate-950 tabular-nums">
                                {stats.admins}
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
                                <p className="text-xs text-slate-500">Periksa koneksi jaringan lalu muat ulang daftar pengguna.</p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={fetchUsers}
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
                    className="flex flex-col md:flex-row md:items-center justify-between gap-3 animate-vanguard-reveal"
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
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Cari nama, username, atau email…"
                            aria-label="Cari pengguna"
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
                        aria-label="Filter status pengguna"
                        className="relative inline-flex items-center p-1 rounded-full bg-slate-900/[0.04] ring-1 ring-slate-900/[0.06] self-start md:self-auto"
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
                                    onClick={() => setStatusFilter(tab.id)}
                                    className={`filter-tab-btn relative z-10 inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[36px] rounded-full text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                                        isSelected
                                            ? 'text-slate-950'
                                            : 'filter-tab-inactive text-slate-600'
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
                        aria-labelledby="user-modal-title"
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
                            <div
                                className="relative z-10 w-full max-w-md p-1 md:p-1.5 rounded-[1.75rem] md:rounded-[2.25rem] bg-white/30 ring-1 ring-white/40 shadow-[0_32px_80px_-20px_rgba(15,23,42,0.3)]"
                            >
                                <div className="bg-white rounded-[calc(1.75rem-0.25rem)] md:rounded-[calc(2.25rem-0.375rem)] ring-1 ring-slate-900/[0.06] overflow-hidden flex flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2.75rem)]">
                                    <div
                                        className={`px-5 md:px-6 py-5 md:py-6 border-b transition-colors duration-150 flex items-center justify-between gap-4 shrink-0 ${
                                            scrollEdges.top ? 'border-slate-100' : 'border-transparent'
                                        }`}
                                    >
                                            <div>
                                                <span className="inline-block text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500 mb-1">
                                                    {formMode === 'add' ? 'Akun Baru' : 'Pembaruan Profil'}
                                                </span>
                                                <h2 id="user-modal-title" className="text-lg font-bold text-slate-950 tracking-[-0.02em]">
                                                    {formMode === 'add' ? 'Tambah Pengguna Baru' : 'Edit Pengguna'}
                                                </h2>
                                                <p className="text-xs text-slate-500 mt-0.5">
                                                    {formMode === 'add' ? 'Lengkapi data identitas dan peran akses' : 'Perbarui informasi identitas pengguna'}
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
                                            {formMode === 'add' ? (
                                                <>
                                                    <div>
                                                        <label
                                                            htmlFor="user_email"
                                                            className="block text-[11px] font-semibold text-slate-600 uppercase tracking-[0.14em] mb-1.5"
                                                        >
                                                            Email *
                                                        </label>
                                                        <input
                                                            id="user_email"
                                                            type="email"
                                                            required
                                                            autoComplete="email"
                                                            enterKeyHint="next"
                                                            spellCheck={false}
                                                            autoCapitalize="none"
                                                            autoCorrect="off"
                                                            aria-invalid={isEmailInvalid}
                                                            aria-describedby={isEmailInvalid ? 'email-error' : undefined}
                                                            className={isEmailInvalid ? INPUT_ERROR : INPUT_BASE}
                                                            value={formData.email}
                                                            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                                            onBlur={() => setEmailTouched(true)}
                                                            placeholder="email@contoh.com"
                                                        />
                                                        {isEmailInvalid && (
                                                            <p
                                                                id="email-error"
                                                                role="alert"
                                                                className="inline-feedback-enter text-xs font-medium text-rose-600 mt-1.5"
                                                            >
                                                                {emailErrorText}
                                                            </p>
                                                        )}
                                                    </div>
                                                    <div>
                                                        <label
                                                            htmlFor="user_password"
                                                            className="block text-[11px] font-semibold text-slate-600 uppercase tracking-[0.14em] mb-1.5"
                                                        >
                                                            Password *
                                                        </label>
                                                        <div className="relative">
                                                            <input
                                                                id="user_password"
                                                                type={showPassword ? 'text' : 'password'}
                                                                required
                                                                autoComplete="new-password"
                                                                enterKeyHint="next"
                                                                spellCheck={false}
                                                                minLength={MIN_PASSWORD_LENGTH}
                                                                aria-describedby="password-hint"
                                                                className={`${INPUT_BASE} pe-12`}
                                                                value={formData.password}
                                                                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                                                                placeholder="Masukkan password"
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={() => setShowPassword((prev) => !prev)}
                                                                aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                                                                aria-pressed={showPassword}
                                                                className={`absolute end-0.5 top-1/2 -translate-y-1/2 w-11 h-11 inline-flex items-center justify-center rounded-full text-slate-500 hover:text-slate-900 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${PRESS_TRANSITION}`}
                                                            >
                                                                {showPassword ? (
                                                                    <EyeOff className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
                                                                ) : (
                                                                    <Eye className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
                                                                )}
                                                            </button>
                                                        </div>
                                                        <p
                                                            id="password-hint"
                                                            className={`mt-1.5 inline-flex items-center gap-1.5 text-xs tabular-nums transition-colors duration-150 ${
                                                                formData.password.length >= MIN_PASSWORD_LENGTH
                                                                    ? 'font-medium text-emerald-700'
                                                                    : 'text-slate-500'
                                                            }`}
                                                        >
                                                            {formData.password.length >= MIN_PASSWORD_LENGTH && (
                                                                <Check
                                                                    className="inline-icon-enter h-3.5 w-3.5 shrink-0"
                                                                    strokeWidth={2}
                                                                    aria-hidden="true"
                                                                />
                                                            )}
                                                            <span>
                                                                {formData.password.length}/{MIN_PASSWORD_LENGTH} karakter
                                                            </span>
                                                        </p>
                                                    </div>
                                                </>
                                            ) : (
                                                editingUser?.email && (
                                                    <div>
                                                        <label
                                                            htmlFor="user_email_readonly"
                                                            className="block text-[11px] font-semibold text-slate-500 uppercase tracking-[0.14em] mb-1.5"
                                                        >
                                                            Email Terdaftar
                                                        </label>
                                                        <input
                                                            id="user_email_readonly"
                                                            type="email"
                                                            disabled
                                                            value={editingUser.email}
                                                            className="w-full px-4 py-3 bg-slate-100/70 ring-1 ring-slate-900/[0.06] rounded-2xl text-base md:text-sm text-slate-500 cursor-not-allowed"
                                                        />
                                                    </div>
                                                )
                                            )}

                                            <div>
                                                <label
                                                    htmlFor="user_full_name"
                                                    className="block text-[11px] font-semibold text-slate-600 uppercase tracking-[0.14em] mb-1.5"
                                                >
                                                    Nama Lengkap *
                                                </label>
                                                <input
                                                    id="user_full_name"
                                                    type="text"
                                                    required
                                                    autoComplete="name"
                                                    enterKeyHint="next"
                                                    spellCheck={false}
                                                    className={INPUT_BASE}
                                                    value={formData.full_name}
                                                    onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                                                    placeholder="Contoh: Budi Santoso"
                                                />
                                            </div>

                                            <div>
                                                <label
                                                    htmlFor="user_username"
                                                    className="block text-[11px] font-semibold text-slate-600 uppercase tracking-[0.14em] mb-1.5"
                                                >
                                                    Username *
                                                </label>
                                                <input
                                                    id="user_username"
                                                    type="text"
                                                    required
                                                    autoComplete="username"
                                                    enterKeyHint="next"
                                                    spellCheck={false}
                                                    autoCapitalize="none"
                                                    autoCorrect="off"
                                                    aria-invalid={isDuplicateUsername}
                                                    aria-describedby={isDuplicateUsername ? 'username-error' : undefined}
                                                    className={isDuplicateUsername ? INPUT_ERROR : INPUT_BASE}
                                                    value={formData.username}
                                                    onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                                                    placeholder="Contoh: budi_santoso"
                                                />
                                                {isDuplicateUsername && (
                                                    <p
                                                        id="username-error"
                                                        role="alert"
                                                        className="inline-feedback-enter text-xs font-medium text-rose-600 mt-1.5"
                                                    >
                                                        Username @{trimmedUsername} sudah digunakan.
                                                    </p>
                                                )}
                                            </div>

                                            <div>
                                                <label
                                                    htmlFor="user_role"
                                                    className="block text-[11px] font-semibold text-slate-600 uppercase tracking-[0.14em] mb-1.5"
                                                >
                                                    Peran *
                                                </label>
                                                <Select
                                                    id="user_role"
                                                    position="top"
                                                    value={formData.role}
                                                    onChange={(val) => setFormData({ ...formData, role: val as UserRole })}
                                                    options={[
                                                        { value: 'driver', label: 'Driver Operasional' },
                                                        { value: 'admin', label: 'Administrator' }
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
                                                        isDuplicateUsername ||
                                                        (formMode === 'edit' && !isEditDirty)
                                                    }
                                                    className={`flex-1 min-w-[160px] whitespace-nowrap px-4 py-2.5 min-h-[44px] bg-slate-950 hover:bg-slate-800 active:scale-[0.98] text-white font-semibold text-sm rounded-full shadow-[0_10px_24px_-10px_rgba(15,23,42,0.45)] disabled:opacity-50 disabled:scale-100 flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 ${PRESS_TRANSITION}`}
                                                >
                                                    {formLoading ? (
                                                        <>
                                                            <div className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                                                            {formMode === 'add' ? 'Menambahkan…' : 'Menyimpan…'}
                                                        </>
                                                    ) : (
                                                        formMode === 'add' ? 'Tambah Pengguna' : 'Simpan Perubahan'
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
                                        <th className="text-left py-4 px-6 text-[11px] uppercase tracking-[0.16em] font-semibold text-slate-500">
                                            Pengguna
                                        </th>
                                        <th className="text-left py-4 px-6 text-[11px] uppercase tracking-[0.16em] font-semibold text-slate-500">
                                            Peran
                                        </th>
                                        <th className="text-left py-4 px-6 text-[11px] uppercase tracking-[0.16em] font-semibold text-slate-500">
                                            Status
                                        </th>
                                        <th className="text-right py-4 px-6 text-[11px] uppercase tracking-[0.16em] font-semibold text-slate-500">
                                            Aksi
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {filteredUsers.length === 0 ? (
                                        <tr>
                                            <td colSpan={4} className="py-16 px-6">
                                                <div className="flex flex-col items-center justify-center text-center max-w-sm mx-auto">
                                                    <p className="text-sm font-semibold text-slate-900">
                                                        {users.length === 0
                                                            ? 'Belum ada pengguna terdaftar'
                                                            : 'Tidak ada pengguna yang cocok'}
                                                    </p>
                                                    <p className="text-xs text-slate-500 mt-1 mb-5 leading-relaxed">
                                                        {users.length === 0
                                                            ? 'Tambahkan pengguna baru untuk mengelola akses driver dan admin.'
                                                            : 'Ubah kata kunci pencarian atau pilih filter status lainnya.'}
                                                    </p>
                                                    {users.length === 0 ? (
                                                        <button
                                                            type="button"
                                                            onClick={handleAdd}
                                                            className={`inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 active:scale-[0.98] rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${PRESS_TRANSITION}`}
                                                        >
                                                            <Plus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                                                            <span>Tambah Pengguna</span>
                                                        </button>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setSearchQuery('');
                                                                setStatusFilter('all');
                                                            }}
                                                            className={`inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 active:scale-[0.98] rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${PRESS_TRANSITION}`}
                                                        >
                                                            Hapus Filter
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ) : (
                                        filteredUsers.map((user) => {
                                            const isInactive = user.status === 'inactive';
                                            const isRowPending = pendingUserId === user.id;
                                            return (
                                                <tr
                                                    key={user.id}
                                                    className="group [@media(hover:hover)_and_(pointer:fine)]:hover:bg-slate-50/80 transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]"
                                                >
                                                    <td className="py-4 px-6">
                                                        <div className="flex items-center gap-3.5">
                                                            <div
                                                                aria-hidden="true"
                                                                className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold text-xs shrink-0 ring-1 ${
                                                                    isInactive
                                                                        ? 'bg-slate-100 text-slate-500 ring-slate-900/[0.06]'
                                                                        : 'bg-slate-900/[0.04] text-slate-800 ring-slate-900/[0.08]'
                                                                }`}
                                                            >
                                                                <span className="uppercase">
                                                                    {user.full_name
                                                                        ? user.full_name.substring(0, 2)
                                                                        : user.username.substring(0, 2)}
                                                                </span>
                                                            </div>
                                                            <div className="min-w-0">
                                                                <p
                                                                    className={`font-semibold text-sm truncate transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                                                                        isInactive
                                                                            ? 'text-slate-500'
                                                                            : 'text-slate-950 [@media(hover:hover)_and_(pointer:fine)]:group-hover:text-blue-700'
                                                                    }`}
                                                                >
                                                                    {user.full_name || 'Tanpa Nama'}
                                                                </p>
                                                                <p className="text-xs text-slate-500 truncate">
                                                                    @{user.username}
                                                                </p>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="py-4 px-6">
                                                        <span
                                                            className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ring-1 ${
                                                                isInactive ? 'opacity-60' : ''
                                                            } ${
                                                                user.role === 'admin'
                                                                    ? 'bg-purple-50/90 text-purple-700 ring-purple-600/15'
                                                                    : 'bg-blue-50/90 text-blue-700 ring-blue-600/15'
                                                            }`}
                                                        >
                                                            {user.role === 'admin' ? 'Admin' : 'Driver'}
                                                        </span>
                                                    </td>
                                                    <td className="py-4 px-6">
                                                        <span
                                                            key={user.status}
                                                            className={`status-pill-enter inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ring-1 ${
                                                                user.status === 'active'
                                                                    ? 'bg-emerald-50/90 text-emerald-700 ring-emerald-600/15'
                                                                    : 'bg-rose-50/90 text-rose-700 ring-rose-600/15'
                                                            }`}
                                                        >
                                                            <span
                                                                aria-hidden="true"
                                                                className={`w-1.5 h-1.5 rounded-full ${
                                                                    user.status === 'active' ? 'bg-emerald-600' : 'bg-rose-600'
                                                                }`}
                                                            />
                                                            {user.status === 'active' ? 'Aktif' : 'Nonaktif'}
                                                        </span>
                                                    </td>
                                                    <td className="py-4 px-6 text-right">
                                                        <div className="inline-flex items-center justify-end gap-1.5">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleEdit(user)}
                                                                disabled={isRowPending}
                                                                title="Edit pengguna"
                                                                aria-label={`Edit pengguna ${user.username}`}
                                                                className={`w-9 h-9 rounded-full inline-flex items-center justify-center text-slate-500 hover:text-blue-700 hover:bg-blue-50 active:scale-95 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${PRESS_TRANSITION}`}
                                                            >
                                                                <Pencil className="h-4 w-4" strokeWidth={1.35} aria-hidden="true" />
                                                            </button>
                                                            {user.status === 'active' ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleDelete(user.id)}
                                                                    disabled={isRowPending}
                                                                    aria-busy={isRowPending}
                                                                    title="Nonaktifkan akses"
                                                                    aria-label={`Nonaktifkan akses pengguna ${user.username}`}
                                                                    className={`w-9 h-9 rounded-full inline-flex items-center justify-center text-slate-500 hover:text-rose-700 hover:bg-rose-50 active:scale-95 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 ${PRESS_TRANSITION}`}
                                                                >
                                                                    {isRowPending ? (
                                                                        <Loader2
                                                                            className="h-4 w-4 animate-spin motion-reduce:animate-none"
                                                                            strokeWidth={1.5}
                                                                            aria-hidden="true"
                                                                        />
                                                                    ) : (
                                                                        <UserX className="h-4 w-4" strokeWidth={1.35} aria-hidden="true" />
                                                                    )}
                                                                </button>
                                                            ) : (
                                                                <>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleReactivate(user.id)}
                                                                        disabled={isRowPending}
                                                                        aria-busy={isRowPending}
                                                                        title="Aktifkan kembali"
                                                                        aria-label={`Aktifkan kembali pengguna ${user.username}`}
                                                                        className={`w-9 h-9 rounded-full inline-flex items-center justify-center text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 active:scale-95 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${PRESS_TRANSITION}`}
                                                                    >
                                                                        {isRowPending ? (
                                                                            <Loader2
                                                                                className="h-4 w-4 animate-spin motion-reduce:animate-none"
                                                                                strokeWidth={1.5}
                                                                                aria-hidden="true"
                                                                            />
                                                                        ) : (
                                                                            <UserCheck className="h-4 w-4" strokeWidth={1.35} aria-hidden="true" />
                                                                        )}
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleHardDeleteClick(user.id, user.full_name || `@${user.username}`)}
                                                                        disabled={isRowPending}
                                                                        title="Hapus permanen"
                                                                        aria-label={`Hapus permanen pengguna ${user.username}`}
                                                                        className={`w-9 h-9 rounded-full inline-flex items-center justify-center text-slate-500 hover:text-rose-700 hover:bg-rose-50 active:scale-95 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 ${PRESS_TRANSITION}`}
                                                                    >
                                                                        <Trash2 className="h-4 w-4" strokeWidth={1.35} aria-hidden="true" />
                                                                    </button>
                                                                </>
                                                            )}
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
                    {filteredUsers.length === 0 ? (
                        <div className="p-1.5 rounded-[1.75rem] bg-slate-900/[0.03] ring-1 ring-slate-900/[0.06]">
                            <div className="bg-white rounded-[calc(1.75rem-0.375rem)] p-8 text-center ring-1 ring-slate-900/[0.04]">
                                <p className="text-sm font-semibold text-slate-900">
                                    {users.length === 0 ? 'Belum ada pengguna terdaftar' : 'Tidak ada pengguna yang cocok'}
                                </p>
                                <p className="text-xs text-slate-500 mt-1 mb-5 leading-relaxed">
                                    {users.length === 0
                                        ? 'Tambahkan pengguna baru untuk mengelola akses driver dan admin.'
                                        : 'Ubah kata kunci pencarian atau pilih filter status lainnya.'}
                                </p>
                                {users.length === 0 ? (
                                    <button
                                        type="button"
                                        onClick={handleAdd}
                                        className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 active:scale-[0.98] rounded-full ${PRESS_TRANSITION}`}
                                    >
                                        <Plus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                                        <span>Tambah Pengguna</span>
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSearchQuery('');
                                            setStatusFilter('all');
                                        }}
                                        className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 active:scale-[0.98] rounded-full ${PRESS_TRANSITION}`}
                                    >
                                        Hapus Filter
                                    </button>
                                )}
                            </div>
                        </div>
                    ) : (
                        filteredUsers.map((user) => {
                            const isInactive = user.status === 'inactive';
                            const isRowPending = pendingUserId === user.id;
                            return (
                                <div
                                    key={user.id}
                                    className="p-1.5 rounded-[1.75rem] bg-slate-900/[0.03] ring-1 ring-slate-900/[0.06]"
                                >
                                    <div className="bg-white rounded-[calc(1.75rem-0.375rem)] p-5 shadow-[0_18px_36px_-22px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-slate-900/[0.04] flex flex-col">
                                        {/* Header Area */}
                                        <div className="flex justify-between items-start gap-3 mb-4">
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div
                                                    aria-hidden="true"
                                                    className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold text-xs shrink-0 ring-1 ${
                                                        isInactive
                                                            ? 'bg-slate-100 text-slate-500 ring-slate-900/[0.06]'
                                                            : 'bg-slate-900/[0.04] text-slate-800 ring-slate-900/[0.08]'
                                                    }`}
                                                >
                                                    <span className="uppercase">
                                                        {user.full_name
                                                            ? user.full_name.substring(0, 2)
                                                            : user.username.substring(0, 2)}
                                                    </span>
                                                </div>
                                                <div className="min-w-0">
                                                    <h3
                                                        className={`text-base font-bold tracking-[-0.02em] leading-snug truncate ${
                                                            isInactive ? 'text-slate-500' : 'text-slate-950'
                                                        }`}
                                                    >
                                                        {user.full_name || 'Tanpa Nama'}
                                                    </h3>
                                                    <span className="block text-xs text-slate-500 truncate">
                                                        @{user.username}
                                                    </span>
                                                </div>
                                            </div>
                                            <span
                                                key={user.status}
                                                className={`status-pill-enter inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ring-1 shrink-0 ${
                                                    user.status === 'active'
                                                        ? 'bg-emerald-50/90 text-emerald-700 ring-emerald-600/15'
                                                        : 'bg-rose-50/90 text-rose-700 ring-rose-600/15'
                                                }`}
                                            >
                                                <span
                                                    aria-hidden="true"
                                                    className={`w-1.5 h-1.5 rounded-full ${
                                                        user.status === 'active' ? 'bg-emerald-600' : 'bg-rose-600'
                                                    }`}
                                                />
                                                {user.status === 'active' ? 'Aktif' : 'Nonaktif'}
                                            </span>
                                        </div>

                                        {/* Metadata */}
                                        <div className="mb-4 flex items-center justify-between">
                                            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                                                Peran
                                            </span>
                                            <span
                                                className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ring-1 ${
                                                    isInactive ? 'opacity-60' : ''
                                                } ${
                                                    user.role === 'admin'
                                                        ? 'bg-purple-50/90 text-purple-700 ring-purple-600/15'
                                                        : 'bg-blue-50/90 text-blue-700 ring-blue-600/15'
                                                }`}
                                            >
                                                {user.role === 'admin' ? 'Admin' : 'Driver'}
                                            </span>
                                        </div>

                                        <div className="border-t border-slate-100 mb-4" />

                                        {/* Action Area */}
                                        <div className="mt-auto flex flex-wrap items-center justify-end gap-2">
                                            <button
                                                type="button"
                                                onClick={() => handleEdit(user)}
                                                disabled={isRowPending}
                                                aria-label={`Edit pengguna ${user.username}`}
                                                className={`px-4 py-2 min-h-[44px] bg-white hover:bg-slate-50 active:scale-[0.98] text-slate-700 ring-1 ring-slate-900/[0.08] rounded-full font-semibold text-xs disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${PRESS_TRANSITION}`}
                                            >
                                                Edit
                                            </button>
                                            {user.status === 'active' ? (
                                                <button
                                                    type="button"
                                                    onClick={() => handleDelete(user.id)}
                                                    disabled={isRowPending}
                                                    aria-busy={isRowPending}
                                                    aria-label={`Nonaktifkan akses pengguna ${user.username}`}
                                                    className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[44px] bg-rose-50/70 hover:bg-rose-100/80 active:scale-[0.98] text-rose-700 ring-1 ring-rose-600/15 rounded-full font-semibold text-xs disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 ${PRESS_TRANSITION}`}
                                                >
                                                    {isRowPending && (
                                                        <Loader2
                                                            className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                                                            strokeWidth={1.75}
                                                            aria-hidden="true"
                                                        />
                                                    )}
                                                    <span>{isRowPending ? 'Menonaktifkan…' : 'Nonaktifkan'}</span>
                                                </button>
                                            ) : (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleReactivate(user.id)}
                                                        disabled={isRowPending}
                                                        aria-busy={isRowPending}
                                                        aria-label={`Aktifkan kembali pengguna ${user.username}`}
                                                        className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[44px] bg-emerald-50/70 hover:bg-emerald-100/80 active:scale-[0.98] text-emerald-700 ring-1 ring-emerald-600/15 rounded-full font-semibold text-xs disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${PRESS_TRANSITION}`}
                                                    >
                                                        {isRowPending && (
                                                            <Loader2
                                                                className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                                                                strokeWidth={1.75}
                                                                aria-hidden="true"
                                                            />
                                                        )}
                                                        <span>{isRowPending ? 'Mengaktifkan…' : 'Aktifkan'}</span>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleHardDeleteClick(user.id, user.full_name || `@${user.username}`)}
                                                        disabled={isRowPending}
                                                        aria-label={`Hapus permanen pengguna ${user.username}`}
                                                        className={`px-4 py-2 min-h-[44px] bg-rose-50/70 hover:bg-rose-100/80 active:scale-[0.98] text-rose-700 ring-1 ring-rose-600/15 rounded-full font-semibold text-xs disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 ${PRESS_TRANSITION}`}
                                                    >
                                                        Hapus Permanen
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            )}

            {/* Delete Confirmation Modal */}
            <DeleteConfirmModal
                isOpen={deleteModal.isOpen}
                onClose={() => setDeleteModal((prev) => ({ ...prev, isOpen: false }))}
                onConfirm={executeHardDelete}
                title={`Hapus "${deleteModal.userName}" secara permanen?`}
                description="Akun ini akan dihapus permanen dari sistem."
                warningText="Semua data logbook milik pengguna ini akan ikut terhapus permanen dan tidak dapat dipulihkan."
                confirmText="Hapus Permanen"
                cancelText="Batal"
                loading={formLoading}
            />
        </div>
    );
}
