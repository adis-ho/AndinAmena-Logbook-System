import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Transition } from '@headlessui/react';
import NumberFlow from '@number-flow/react';
import {
    AlertCircle,
    Car,
    Check,
    FileDown,
    FileText,
    Loader2,
    RefreshCw,
    Route,
    SlidersHorizontal,
    Wallet,
} from 'lucide-react';
import { GlassButton } from '../../components/liquid-glass/glass-button';
import { GlassTabs } from '../../components/liquid-glass/glass-tabs';
import Select from '../../components/ui/Select';
import { SkeletonMonthlyReport } from '../../components/ui/Skeleton';
import {
    GLASS_TABS_HIGHLIGHT,
    GLASS_TABS_TRACK,
    SELECT_TRIGGER_CLASS,
    SURFACE_CARD,
    SURFACE_ERROR,
    SURFACE_TILE,
} from '../../components/ui/surfaceTokens';
import { useToast } from '../../context/ToastContext';
import { useUnitsQuery, useUsersQuery } from '../../hooks/useReferenceDataQueries';
import { ApiService } from '../../services/api';

type MonthlyReportData = NonNullable<
    Awaited<ReturnType<typeof ApiService.getMonthlyReportData>>
>;

interface ReportFilterSnapshot {
    month: string;
    year: string;
    driverId: string;
    unitId: string;
}

type PeriodPreset = 'current' | 'previous' | 'custom';
type PdfStatus = 'idle' | 'pending' | 'success';

const MONTHS = [
    { value: '1', label: 'Januari' },
    { value: '2', label: 'Februari' },
    { value: '3', label: 'Maret' },
    { value: '4', label: 'April' },
    { value: '5', label: 'Mei' },
    { value: '6', label: 'Juni' },
    { value: '7', label: 'Juli' },
    { value: '8', label: 'Agustus' },
    { value: '9', label: 'September' },
    { value: '10', label: 'Oktober' },
    { value: '11', label: 'November' },
    { value: '12', label: 'Desember' },
] as const;

const PRESET_OPTIONS = [
    { value: 'current', label: 'Bulan Ini' },
    { value: 'previous', label: 'Bulan Lalu' },
    { value: 'custom', label: 'Kustom' },
] as const;

const formatRupiah = (value: number): string =>
    `Rp ${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(value)}`;

export default function MonthlyReport() {
    const { showToast } = useToast();
    const showToastRef = useRef(showToast);
    showToastRef.current = showToast;

    const [{ currentMonthStr, currentYearStr, previousMonthStr, previousYearStr, years }] = useState(() => {
        const now = new Date();
        const currYear = now.getFullYear();
        const currMonth = now.getMonth() + 1;
        // Use Date rollover so January cleanly resolves to December of the previous year.
        const prevMonthDate = new Date(currYear, currMonth - 2, 1);

        return {
            currentMonthStr: currMonth.toString(),
            currentYearStr: currYear.toString(),
            previousMonthStr: (prevMonthDate.getMonth() + 1).toString(),
            previousYearStr: prevMonthDate.getFullYear().toString(),
            years: Array.from({ length: 5 }, (_, idx) => {
                const year = currYear - idx;
                return { value: year.toString(), label: year.toString() };
            }),
        };
    });

    const [selectedMonth, setSelectedMonth] = useState(currentMonthStr);
    const [selectedYear, setSelectedYear] = useState(currentYearStr);
    const [selectedDriver, setSelectedDriver] = useState('');
    const [selectedUnit, setSelectedUnit] = useState('');
    const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('current');

    const { data: usersData = [], isLoading: usersLoading } = useUsersQuery();
    const { data: unitsData = [], isLoading: unitsLoading } = useUnitsQuery();

    const drivers = useMemo(
        () => usersData.map((u) => ({ value: u.id, label: u.full_name })),
        [usersData]
    );
    const units = useMemo(
        () => unitsData.map((u) => ({ value: u.id, label: `${u.name} (${u.plate_number})` })),
        [unitsData]
    );

    const [reportData, setReportData] = useState<MonthlyReportData | null>(null);
    const [loadedSnapshot, setLoadedSnapshot] = useState<ReportFilterSnapshot | null>(null);
    const [isGenerating, setIsGenerating] = useState(true);
    const [fetchError, setFetchError] = useState<string | null>(null);
    const [pdfStatus, setPdfStatus] = useState<PdfStatus>('idle');

    const requestIdRef = useRef(0);
    const pdfResetTimerRef = useRef<number | null>(null);

    const clearPdfTimer = useCallback(() => {
        if (pdfResetTimerRef.current !== null) {
            window.clearTimeout(pdfResetTimerRef.current);
            pdfResetTimerRef.current = null;
        }
    }, []);

    useEffect(() => {
        return () => {
            clearPdfTimer();
        };
    }, [clearPdfTimer]);

    const applyFetchedReport = useCallback(
        (snapshot: ReportFilterSnapshot, data: MonthlyReportData | null, silentEmptyToast: boolean) => {
            if (!data) {
                setFetchError('Gagal mengambil data laporan. Periksa koneksi lalu coba lagi.');
                showToastRef.current('error', 'Gagal mengambil data laporan');
                return;
            }

            clearPdfTimer();
            setPdfStatus('idle');
            setFetchError(null);
            setReportData(data);
            setLoadedSnapshot(snapshot);

            if (data.summary.total_trips === 0 && !silentEmptyToast) {
                showToastRef.current('info', 'Tidak ada data logbook untuk periode ini');
            }
        },
        [clearPdfTimer]
    );

    // Auto-load current month once on mount; sequence ref drops stale out-of-order responses.
    useEffect(() => {
        const requestId = ++requestIdRef.current;
        const initialSnapshot: ReportFilterSnapshot = {
            month: currentMonthStr,
            year: currentYearStr,
            driverId: '',
            unitId: '',
        };

        const loadInitialReport = async () => {
            try {
                const data = await ApiService.getMonthlyReportData(
                    parseInt(initialSnapshot.month, 10),
                    parseInt(initialSnapshot.year, 10)
                );
                if (requestId !== requestIdRef.current) return;
                applyFetchedReport(initialSnapshot, data, true);
            } catch (error) {
                if (requestId !== requestIdRef.current) return;
                console.error('Initial report load error:', error);
                setFetchError('Terjadi kesalahan saat memuat laporan awal.');
                showToastRef.current('error', 'Terjadi kesalahan saat memproses laporan');
            } finally {
                if (requestId === requestIdRef.current) {
                    setIsGenerating(false);
                }
            }
        };

        void loadInitialReport();
    }, [applyFetchedReport, currentMonthStr, currentYearStr]);

    const fetchReport = useCallback(
        async (snapshot: ReportFilterSnapshot, silentEmptyToast = false) => {
            const requestId = ++requestIdRef.current;
            setIsGenerating(true);
            setFetchError(null);

            try {
                const data = await ApiService.getMonthlyReportData(
                    parseInt(snapshot.month, 10),
                    parseInt(snapshot.year, 10),
                    snapshot.driverId || undefined,
                    snapshot.unitId || undefined
                );
                if (requestId !== requestIdRef.current) return;
                applyFetchedReport(snapshot, data, silentEmptyToast);
            } catch (error) {
                if (requestId !== requestIdRef.current) return;
                console.error('Preview error:', error);
                setFetchError('Terjadi kesalahan saat memproses laporan. Silakan coba lagi.');
                showToastRef.current('error', 'Terjadi kesalahan saat memproses laporan');
            } finally {
                if (requestId === requestIdRef.current) {
                    setIsGenerating(false);
                }
            }
        },
        [applyFetchedReport]
    );

    const resolvePresetFromPeriod = useCallback(
        (month: string, year: string): PeriodPreset => {
            if (month === currentMonthStr && year === currentYearStr) return 'current';
            if (month === previousMonthStr && year === previousYearStr) return 'previous';
            return 'custom';
        },
        [currentMonthStr, currentYearStr, previousMonthStr, previousYearStr]
    );

    const handleMonthChange = (nextMonth: string) => {
        setSelectedMonth(nextMonth);
        setPeriodPreset(resolvePresetFromPeriod(nextMonth, selectedYear));
    };

    const handleYearChange = (nextYear: string) => {
        setSelectedYear(nextYear);
        setPeriodPreset(resolvePresetFromPeriod(selectedMonth, nextYear));
    };

    const handlePresetChange = (nextPreset: PeriodPreset) => {
        setPeriodPreset(nextPreset);
        if (nextPreset === 'current') {
            setSelectedMonth(currentMonthStr);
            setSelectedYear(currentYearStr);
            void fetchReport({
                month: currentMonthStr,
                year: currentYearStr,
                driverId: selectedDriver,
                unitId: selectedUnit,
            });
        } else if (nextPreset === 'previous') {
            setSelectedMonth(previousMonthStr);
            setSelectedYear(previousYearStr);
            void fetchReport({
                month: previousMonthStr,
                year: previousYearStr,
                driverId: selectedDriver,
                unitId: selectedUnit,
            });
        }
    };

    const handleGeneratePreview = () => {
        void fetchReport({
            month: selectedMonth,
            year: selectedYear,
            driverId: selectedDriver,
            unitId: selectedUnit,
        });
    };

    const handleResetFilters = () => {
        setSelectedDriver('');
        setSelectedUnit('');
        void fetchReport({
            month: selectedMonth,
            year: selectedYear,
            driverId: '',
            unitId: '',
        });
    };

    const handleDownloadPDF = async () => {
        if (!reportData || !loadedSnapshot || pdfStatus === 'pending') return;

        clearPdfTimer();
        setPdfStatus('pending');

        try {
            // Export strictly uses the loaded snapshot period, never unsynced dropdown values.
            const monthName = MONTHS.find((m) => m.value === loadedSnapshot.month)?.label ?? '';
            const snapshotYear = parseInt(loadedSnapshot.year, 10);
            const { generateMonthlyReportPDF } = await import('../../utils/reportPdfGenerator');
            generateMonthlyReportPDF(reportData, monthName, snapshotYear);
            setPdfStatus('success');
            showToastRef.current('success', 'Laporan berhasil didownload');

            pdfResetTimerRef.current = window.setTimeout(() => {
                setPdfStatus('idle');
                pdfResetTimerRef.current = null;
            }, 2400);
        } catch (error) {
            console.error('PDF Generation Error:', error);
            setPdfStatus('idle');
            showToastRef.current('error', 'Gagal membuat PDF');
        }
    };

    const isFilterStale =
        loadedSnapshot !== null &&
        (selectedMonth !== loadedSnapshot.month ||
            selectedYear !== loadedSnapshot.year ||
            selectedDriver !== loadedSnapshot.driverId ||
            selectedUnit !== loadedSnapshot.unitId);

    const activePeriodLabel = useMemo(() => {
        const targetMonth = loadedSnapshot?.month ?? selectedMonth;
        const targetYear = loadedSnapshot?.year ?? selectedYear;
        const monthLabel = MONTHS.find((m) => m.value === targetMonth)?.label ?? '';
        return `${monthLabel} ${targetYear}`.trim();
    }, [loadedSnapshot, selectedMonth, selectedYear]);

    const hasEntityFilter = Boolean(
        loadedSnapshot?.driverId || loadedSnapshot?.unitId || selectedDriver || selectedUnit
    );

    if (usersLoading || unitsLoading) {
        return <SkeletonMonthlyReport />;
    }

    const pdfIcon =
        pdfStatus === 'pending' ? (
            <Loader2 className="animate-spin motion-reduce:animate-none" strokeWidth={1.75} aria-hidden="true" />
        ) : pdfStatus === 'success' ? (
            <Check className="text-emerald-400" strokeWidth={2} aria-hidden="true" />
        ) : (
            <FileDown strokeWidth={1.5} aria-hidden="true" />
        );

    const pdfLabel =
        pdfStatus === 'pending'
            ? 'Menyiapkan PDF…'
            : pdfStatus === 'success'
              ? 'PDF Terunduh'
              : 'Unduh PDF';

    return (
        <div className="space-y-8 max-w-7xl mx-auto py-4 sm:py-6 pb-10">
            {/* 12-Column Asymmetrical Bento Header */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 animate-vanguard-reveal">
                {/* Editorial Title & Primary PDF Action (7 cols) */}
                <div className={`lg:col-span-7 ${SURFACE_CARD} p-6 sm:p-8 flex flex-col justify-between gap-6`}>
                    <div className="space-y-3">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100/90 ring-1 ring-slate-900/[0.06] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-600">
                            <span className="h-1.5 w-1.5 rounded-full bg-blue-600" aria-hidden="true" />
                            Rekapitulasi Bulanan
                        </span>
                        <div>
                            <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 tracking-[-0.03em] leading-tight">
                                Laporan Bulanan
                            </h1>
                            <p className="text-sm text-slate-500 mt-1.5 max-w-lg leading-relaxed">
                                Rekapitulasi perjalanan dan biaya operasional kendaraan yang telah disetujui.
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        <GlassButton
                            material="tinted"
                            size="lg"
                            pull={true}
                            tempo="quick"
                            iconPosition="start"
                            icon={pdfIcon}
                            disabled={
                                !reportData ||
                                isGenerating ||
                                pdfStatus === 'pending' ||
                                reportData.summary.total_trips === 0
                            }
                            onClick={handleDownloadPDF}
                            className="bg-slate-950 text-white"
                        >
                            {pdfLabel}
                        </GlassButton>

                        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100/80 ring-1 ring-slate-900/[0.06] px-3.5 py-2 text-xs font-medium text-slate-600">
                            <span>Periode:</span>
                            <span className="font-semibold text-slate-900">{activePeriodLabel}</span>
                        </span>
                    </div>
                </div>

                {/* Telemetry Bento Grid (5 cols) */}
                <div className="lg:col-span-5 grid grid-cols-2 gap-4">
                    {/* Tile 1: Total Operational Cost */}
                    <div className={`col-span-2 ${SURFACE_CARD} p-5 sm:p-6 flex flex-col justify-between gap-4`}>
                        <div className="flex items-start justify-between gap-4">
                            <div className="min-w-0">
                                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                                    Total Biaya Operasional
                                </p>
                                <div className="mt-2 min-h-[36px] flex items-baseline">
                                    {!reportData && isGenerating ? (
                                        <div
                                            className="h-9 w-48 rounded-xl bg-slate-100 animate-pulse"
                                            aria-label="Memuat total biaya"
                                        />
                                    ) : reportData ? (
                                        <div
                                            className="flex items-baseline gap-1.5 text-2xl sm:text-3xl font-bold tracking-[-0.03em] text-slate-950 tabular-nums"
                                            aria-label={formatRupiah(reportData.summary.total_cost)}
                                        >
                                            <span className="text-base sm:text-lg font-semibold text-slate-500">
                                                Rp
                                            </span>
                                            <NumberFlow
                                                value={reportData.summary.total_cost}
                                                locales="id-ID"
                                                format={{ maximumFractionDigits: 0 }}
                                            />
                                        </div>
                                    ) : (
                                        <span className="text-2xl sm:text-3xl font-bold tracking-[-0.03em] text-slate-400">
                                            —
                                        </span>
                                    )}
                                </div>
                            </div>

                            <div
                                aria-hidden="true"
                                className="w-10 h-10 rounded-2xl bg-slate-100 ring-1 ring-slate-900/[0.06] flex items-center justify-center text-slate-700 shrink-0"
                            >
                                <Wallet className="h-5 w-5" strokeWidth={1.35} />
                            </div>
                        </div>

                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100/80 ring-1 ring-slate-900/[0.05] text-slate-600 text-xs font-medium w-fit">
                            <AlertCircle className="w-3.5 h-3.5 text-slate-500 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                            <span>Tidak termasuk biaya BBM</span>
                        </div>
                    </div>

                    {/* Tile 2: Total Trips */}
                    <div className={`${SURFACE_TILE} p-4 sm:p-5 flex flex-col justify-between gap-3`}>
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                                Perjalanan
                            </span>
                            <Route className="h-4 w-4 text-blue-600 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                        </div>

                        <div className="min-h-[32px] flex items-baseline gap-1.5">
                            {!reportData && isGenerating ? (
                                <div className="h-8 w-20 rounded-lg bg-slate-100 animate-pulse" />
                            ) : reportData ? (
                                <>
                                    <span className="text-2xl font-bold tracking-[-0.03em] text-slate-950 tabular-nums">
                                        <NumberFlow value={reportData.summary.total_trips} locales="id-ID" />
                                    </span>
                                    <span className="text-xs font-medium text-slate-500">trip</span>
                                </>
                            ) : (
                                <span className="text-2xl font-bold tracking-[-0.03em] text-slate-400">—</span>
                            )}
                        </div>
                    </div>

                    {/* Tile 3: Coverage (Driver & Unit) */}
                    <div className={`${SURFACE_TILE} p-4 sm:p-5 flex flex-col justify-between gap-3`}>
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                                Cakupan
                            </span>
                            <Car className="h-4 w-4 text-emerald-600 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                        </div>

                        <div className="min-h-[32px] flex items-baseline">
                            {!reportData && isGenerating ? (
                                <div className="h-8 w-28 rounded-lg bg-slate-100 animate-pulse" />
                            ) : reportData ? (
                                <p className="text-sm sm:text-base font-bold tracking-[-0.02em] text-slate-950 tabular-nums">
                                    <NumberFlow value={reportData.driver_stats.length} locales="id-ID" />{' '}
                                    <span className="font-medium text-slate-600">Driver</span>
                                    <span className="mx-1.5 text-slate-400">·</span>
                                    <NumberFlow value={reportData.unit_stats.length} locales="id-ID" />{' '}
                                    <span className="font-medium text-slate-600">Unit</span>
                                </p>
                            ) : (
                                <span className="text-2xl font-bold tracking-[-0.03em] text-slate-400">—</span>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Filter & Preset Control Card (No overflow-hidden so Select dropdowns never clip) */}
            <section
                aria-labelledby="report-filter-heading"
                className={`${SURFACE_CARD} p-5 sm:p-6 space-y-5 animate-vanguard-reveal`}
                style={{ animationDelay: '70ms' }}
            >
                <div className="pb-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <h2 id="report-filter-heading" className="text-sm font-semibold text-slate-900 tracking-[-0.01em]">
                        Filter Laporan
                    </h2>

                    <GlassTabs
                        aria-label="Preset periode laporan"
                        size="md"
                        value={periodPreset}
                        onValueChange={handlePresetChange}
                        options={PRESET_OPTIONS}
                        className={GLASS_TABS_TRACK}
                        highlightClassName={GLASS_TABS_HIGHLIGHT}
                    />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="space-y-1.5">
                        <label htmlFor="report_month" className="block text-xs font-medium text-slate-600">
                            Periode Bulan
                        </label>
                        <Select
                            id="report_month"
                            value={selectedMonth}
                            onChange={handleMonthChange}
                            options={[...MONTHS]}
                            placeholder="Pilih Bulan"
                            className={SELECT_TRIGGER_CLASS}
                        />
                    </div>

                    <div className="space-y-1.5">
                        <label htmlFor="report_year" className="block text-xs font-medium text-slate-600">
                            Tahun
                        </label>
                        <Select
                            id="report_year"
                            value={selectedYear}
                            onChange={handleYearChange}
                            options={years}
                            placeholder="Pilih Tahun"
                            className={SELECT_TRIGGER_CLASS}
                        />
                    </div>

                    <div className="space-y-1.5">
                        <label htmlFor="report_driver" className="block text-xs font-medium text-slate-600">
                            Filter Driver (Opsional)
                        </label>
                        <Select
                            id="report_driver"
                            value={selectedDriver}
                            onChange={setSelectedDriver}
                            options={[{ value: '', label: 'Semua Driver' }, ...drivers]}
                            placeholder="Semua Driver"
                            className={SELECT_TRIGGER_CLASS}
                        />
                    </div>

                    <div className="space-y-1.5">
                        <label htmlFor="report_unit" className="block text-xs font-medium text-slate-600">
                            Filter Unit (Opsional)
                        </label>
                        <Select
                            id="report_unit"
                            value={selectedUnit}
                            onChange={setSelectedUnit}
                            options={[{ value: '', label: 'Semua Unit' }, ...units]}
                            placeholder="Semua Unit"
                            className={SELECT_TRIGGER_CLASS}
                        />
                    </div>
                </div>

                <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-h-[32px] flex items-center">
                        <Transition
                            show={isFilterStale && !isGenerating}
                            as={Fragment}
                            enter="transition duration-[180ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-[120ms]"
                            enterFrom="opacity-0 translate-y-1.5 scale-[0.98] motion-reduce:translate-y-0 motion-reduce:scale-100"
                            enterTo="opacity-100 translate-y-0 scale-100"
                            leave="transition duration-[140ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-[120ms]"
                            leaveFrom="opacity-100 translate-y-0 scale-100"
                            leaveTo="opacity-0 translate-y-1.5 scale-[0.98] motion-reduce:translate-y-0 motion-reduce:scale-100"
                        >
                            <p
                                role="status"
                                className="inline-flex items-center gap-2 rounded-full bg-amber-50/95 ring-1 ring-amber-500/25 px-3.5 py-1.5 text-xs font-medium text-amber-800"
                            >
                                <span className="h-1.5 w-1.5 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
                                Filter berubah — klik Tampilkan Laporan untuk memperbarui pratinjau.
                            </p>
                        </Transition>
                    </div>

                    <GlassButton
                        material="tinted"
                        size="lg"
                        pull={true}
                        tempo="quick"
                        iconPosition="start"
                        icon={
                            isGenerating ? (
                                <Loader2
                                    className="animate-spin motion-reduce:animate-none"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                />
                            ) : (
                                <SlidersHorizontal strokeWidth={1.5} aria-hidden="true" />
                            )
                        }
                        disabled={isGenerating}
                        onClick={handleGeneratePreview}
                        className="w-full sm:w-auto bg-slate-950 text-white"
                    >
                        {isGenerating ? 'Memproses…' : 'Tampilkan Laporan'}
                    </GlassButton>
                </div>
            </section>

            {/* Error Banner */}
            <Transition
                show={Boolean(fetchError)}
                as={Fragment}
                enter="transition duration-[180ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-[120ms]"
                enterFrom="opacity-0 translate-y-1.5 scale-[0.98] motion-reduce:translate-y-0 motion-reduce:scale-100"
                enterTo="opacity-100 translate-y-0 scale-100"
                leave="transition duration-[140ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-[120ms]"
                leaveFrom="opacity-100 translate-y-0 scale-100"
                leaveTo="opacity-0 translate-y-1.5 scale-[0.98] motion-reduce:translate-y-0 motion-reduce:scale-100"
            >
                <div
                    role="alert"
                    className={`${SURFACE_ERROR} px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
                >
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-rose-50 ring-1 ring-rose-500/15 text-rose-600 flex items-center justify-center shrink-0">
                            <AlertCircle className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                        </div>
                        <p className="text-sm font-medium text-slate-800">{fetchError}</p>
                    </div>

                    <button
                        type="button"
                        onClick={handleGeneratePreview}
                        disabled={isGenerating}
                        className="inline-flex items-center justify-center gap-2 rounded-full bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white px-4 py-2 min-h-[40px] text-xs font-semibold transition-all duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] shrink-0 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2"
                    >
                        <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        Coba Lagi
                    </button>
                </div>
            </Transition>

            {/* Empty 0-Trip State Card */}
            {reportData && reportData.summary.total_trips === 0 && (
                <div
                    className={`${SURFACE_CARD} px-6 py-14 text-center flex flex-col items-center gap-3 animate-vanguard-reveal`}
                    style={{ animationDelay: '120ms' }}
                >
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 ring-1 ring-slate-900/[0.06] flex items-center justify-center text-slate-500">
                        <FileText className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
                    </div>
                    <h2 className="text-base font-semibold text-slate-900">Tidak ada perjalanan disetujui</h2>
                    <p className="text-sm text-slate-500 max-w-md leading-relaxed">
                        Belum ada logbook berstatus disetujui untuk periode {activePeriodLabel}
                        {hasEntityFilter ? ' dengan filter driver atau unit yang dipilih.' : '.'}
                    </p>
                    {hasEntityFilter && (
                        <button
                            type="button"
                            onClick={handleResetFilters}
                            disabled={isGenerating}
                            className="mt-2 inline-flex items-center gap-2 rounded-full bg-slate-950 hover:bg-slate-800 active:scale-[0.98] text-white px-5 py-2.5 min-h-[44px] text-xs font-semibold transition-all duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                        >
                            Reset Filter
                        </button>
                    )}
                </div>
            )}

            {/* Dual Breakdown Section: Driver & Unit */}
            {reportData && reportData.summary.total_trips > 0 && (
                <div
                    className="grid grid-cols-1 lg:grid-cols-2 gap-6 animate-vanguard-reveal"
                    style={{ animationDelay: '120ms' }}
                >
                    {/* Driver Stats Card */}
                    <section aria-labelledby="driver-breakdown-heading" className={`${SURFACE_CARD} overflow-hidden flex flex-col`}>
                        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex justify-between items-center gap-3">
                            <h2 id="driver-breakdown-heading" className="text-sm font-semibold text-slate-900 tracking-[-0.01em]">
                                Kinerja Per Driver
                            </h2>
                            <span className="inline-flex px-2.5 py-0.5 bg-slate-100/80 ring-1 ring-slate-900/[0.06] rounded-full text-xs font-medium text-slate-600 tabular-nums shrink-0">
                                10 Teratas
                            </span>
                        </div>

                        {/* Desktop Table */}
                        <div className="hidden md:block overflow-x-auto flex-1">
                            <table className="w-full">
                                <thead>
                                    <tr className="bg-slate-50/60 border-b border-slate-100">
                                        <th
                                            scope="col"
                                            className="text-left py-3.5 px-6 text-[11px] uppercase tracking-[0.12em] font-semibold text-slate-500"
                                        >
                                            Nama Driver
                                        </th>
                                        <th
                                            scope="col"
                                            className="text-center py-3.5 px-4 text-[11px] uppercase tracking-[0.12em] font-semibold text-slate-500 w-24"
                                        >
                                            Trip
                                        </th>
                                        <th
                                            scope="col"
                                            className="text-right py-3.5 px-6 text-[11px] uppercase tracking-[0.12em] font-semibold text-slate-500 w-40"
                                        >
                                            Biaya
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {reportData.driver_stats.slice(0, 10).map((d) => (
                                        <tr
                                            key={d.driver_id}
                                            className="[@media(hover:hover)_and_(pointer:fine)]:hover:bg-slate-50/80 transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]"
                                        >
                                            <td className="py-3.5 px-6">
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <div className="w-8 h-8 rounded-full bg-slate-100 ring-1 ring-slate-900/[0.06] flex items-center justify-center shrink-0">
                                                        <span className="text-xs font-semibold text-slate-700 uppercase">
                                                            {d.name.substring(0, 2)}
                                                        </span>
                                                    </div>
                                                    <span className="text-sm font-semibold text-slate-900 truncate">
                                                        {d.name}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="py-3.5 px-4 text-center">
                                                <span className="inline-flex items-center justify-center min-w-[28px] h-7 px-2 rounded-lg bg-slate-100 text-xs font-semibold tabular-nums text-slate-700">
                                                    {d.trips}
                                                </span>
                                            </td>
                                            <td className="py-3.5 px-6 text-right text-sm font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                                                {formatRupiah(d.total_cost)}
                                            </td>
                                        </tr>
                                    ))}
                                    {reportData.driver_stats.length > 10 && (
                                        <tr>
                                            <td colSpan={3} className="py-4 text-center">
                                                <span className="text-xs font-medium text-slate-500">
                                                    +{reportData.driver_stats.length - 10} Driver lainnya tersedia di dokumen PDF
                                                </span>
                                            </td>
                                        </tr>
                                    )}
                                    {reportData.driver_stats.length === 0 && (
                                        <tr>
                                            <td colSpan={3} className="py-12 text-center">
                                                <p className="text-xs font-medium text-slate-500">
                                                    Tidak ada data driver untuk kriteria ini
                                                </p>
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>

                        {/* Mobile Card Stack */}
                        <div className="md:hidden divide-y divide-slate-100">
                            {reportData.driver_stats.length === 0 ? (
                                <div className="p-8 text-center">
                                    <p className="text-xs font-medium text-slate-500">
                                        Tidak ada data driver untuk kriteria ini
                                    </p>
                                </div>
                            ) : (
                                reportData.driver_stats.slice(0, 10).map((d, idx) => (
                                    <div key={d.driver_id} className="p-4 flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="w-9 h-9 rounded-full bg-slate-100 ring-1 ring-slate-900/[0.06] flex items-center justify-center shrink-0">
                                                <span className="text-xs font-semibold text-slate-700 uppercase">
                                                    {d.name.substring(0, 2)}
                                                </span>
                                            </div>
                                            <div className="space-y-0.5 min-w-0">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                    <span className="text-xs font-semibold text-slate-500 shrink-0 tabular-nums">
                                                        #{idx + 1}
                                                    </span>
                                                    <p className="text-sm font-semibold text-slate-900 truncate">{d.name}</p>
                                                </div>
                                                <p className="text-xs font-medium text-slate-500">
                                                    Biaya:{' '}
                                                    <span className="font-semibold text-slate-700 tabular-nums">
                                                        {formatRupiah(d.total_cost)}
                                                    </span>
                                                </p>
                                            </div>
                                        </div>
                                        <span className="inline-flex items-center justify-center min-w-[36px] h-8 px-2.5 rounded-xl bg-blue-50 text-blue-700 text-xs font-semibold tabular-nums shrink-0">
                                            {d.trips} trip
                                        </span>
                                    </div>
                                ))
                            )}
                            {reportData.driver_stats.length > 10 && (
                                <div className="p-3 text-center bg-slate-50/50">
                                    <span className="text-xs font-medium text-slate-500">
                                        +{reportData.driver_stats.length - 10} Driver di PDF
                                    </span>
                                </div>
                            )}
                        </div>
                    </section>

                    {/* Unit Stats Card */}
                    <section aria-labelledby="unit-breakdown-heading" className={`${SURFACE_CARD} overflow-hidden flex flex-col`}>
                        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex justify-between items-center gap-3">
                            <h2 id="unit-breakdown-heading" className="text-sm font-semibold text-slate-900 tracking-[-0.01em]">
                                Utilisasi Armada
                            </h2>
                            <span className="inline-flex px-2.5 py-0.5 bg-slate-100/80 ring-1 ring-slate-900/[0.06] rounded-full text-xs font-medium text-slate-600 tabular-nums shrink-0">
                                10 Teratas
                            </span>
                        </div>

                        {/* Desktop Table */}
                        <div className="hidden md:block overflow-x-auto flex-1">
                            <table className="w-full">
                                <thead>
                                    <tr className="bg-slate-50/60 border-b border-slate-100">
                                        <th
                                            scope="col"
                                            className="text-left py-3.5 px-6 text-[11px] uppercase tracking-[0.12em] font-semibold text-slate-500"
                                        >
                                            Identitas Kendaraan
                                        </th>
                                        <th
                                            scope="col"
                                            className="text-center py-3.5 px-6 text-[11px] uppercase tracking-[0.12em] font-semibold text-slate-500 w-28"
                                        >
                                            Trip
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {reportData.unit_stats.slice(0, 10).map((u) => (
                                        <tr
                                            key={u.unit_id}
                                            className="[@media(hover:hover)_and_(pointer:fine)]:hover:bg-slate-50/80 transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]"
                                        >
                                            <td className="py-3.5 px-6">
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <div className="w-8 h-8 rounded-xl bg-slate-100 ring-1 ring-slate-900/[0.06] flex items-center justify-center shrink-0 font-semibold text-xs text-slate-700 uppercase">
                                                        {u.name.substring(0, 2)}
                                                    </div>
                                                    <div className="flex flex-col min-w-0">
                                                        <span className="text-sm font-semibold text-slate-900 uppercase truncate">
                                                            {u.name}
                                                        </span>
                                                        <span className="text-xs font-normal text-slate-500 uppercase tracking-wider mt-0.5 truncate">
                                                            {u.plate_number}
                                                        </span>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="py-3.5 px-6 text-center">
                                                <span className="inline-flex items-center justify-center min-w-[28px] h-7 px-2 rounded-lg bg-slate-100 text-xs font-semibold tabular-nums text-slate-700">
                                                    {u.trips}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                    {reportData.unit_stats.length > 10 && (
                                        <tr>
                                            <td colSpan={2} className="py-4 text-center">
                                                <span className="text-xs font-medium text-slate-500">
                                                    +{reportData.unit_stats.length - 10} Unit lainnya tersedia di dokumen PDF
                                                </span>
                                            </td>
                                        </tr>
                                    )}
                                    {reportData.unit_stats.length === 0 && (
                                        <tr>
                                            <td colSpan={2} className="py-12 text-center">
                                                <p className="text-xs font-medium text-slate-500">
                                                    Tidak ada data unit untuk kriteria ini
                                                </p>
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>

                        {/* Mobile Card Stack */}
                        <div className="md:hidden divide-y divide-slate-100">
                            {reportData.unit_stats.length === 0 ? (
                                <div className="p-8 text-center">
                                    <p className="text-xs font-medium text-slate-500">
                                        Tidak ada data unit untuk kriteria ini
                                    </p>
                                </div>
                            ) : (
                                reportData.unit_stats.slice(0, 10).map((u, idx) => (
                                    <div key={u.unit_id} className="p-4 flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="w-9 h-9 rounded-xl bg-slate-100 ring-1 ring-slate-900/[0.06] flex items-center justify-center shrink-0 font-semibold text-xs text-slate-700 uppercase">
                                                {u.name.substring(0, 2)}
                                            </div>
                                            <div className="space-y-0.5 min-w-0">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                    <span className="text-xs font-semibold text-slate-500 shrink-0 tabular-nums">
                                                        #{idx + 1}
                                                    </span>
                                                    <p className="text-sm font-semibold text-slate-900 uppercase truncate">
                                                        {u.name}
                                                    </p>
                                                </div>
                                                <p className="text-xs font-normal text-slate-500 uppercase tracking-wider truncate">
                                                    {u.plate_number}
                                                </p>
                                            </div>
                                        </div>
                                        <span className="inline-flex items-center justify-center min-w-[36px] h-8 px-2.5 rounded-xl bg-blue-50 text-blue-700 text-xs font-semibold tabular-nums shrink-0">
                                            {u.trips} trip
                                        </span>
                                    </div>
                                ))
                            )}
                            {reportData.unit_stats.length > 10 && (
                                <div className="p-3 text-center bg-slate-50/50">
                                    <span className="text-xs font-medium text-slate-500">
                                        +{reportData.unit_stats.length - 10} Unit di PDF
                                    </span>
                                </div>
                            )}
                        </div>
                    </section>
                </div>
            )}
        </div>
    );
}
