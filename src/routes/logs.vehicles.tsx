import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { API_BASE_URL } from "@/lib/api-config";
import { DateRangeFilter } from "@/components/DateRangeFilter";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  Car,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  X,
  MapPin,
  Calendar,
  BarChart3,
  Box,
  Eye,
  AlertCircle,
  Truck,
  Flag,
  Loader2,
  History,
  ZoomIn,
  ShipWheel,
  Search,
  Clock,
  Camera,
} from "lucide-react";
import { useState, useEffect, useMemo } from "react";
import {
  formatShortDate,
  generateAutoDescription,
  classifyMuatanProcess,
  classifyAktivitas, // [AKTIVITAS]
  classifyAktivitasFromEvents, // [AKTIVITAS]
} from "@/lib/evidence";
import { toast } from "sonner";
import { authFetch } from "@/lib/auth";
import { VehicleHistoryModal } from "@/components/VehicleHistoryModal";

const DEFAULT_PAGE_SIZE = 10;
const PAGE_SIZE_OPTIONS = [10, 20, 50];

type VehicleLog = {
  id: number;
  timestamp: string;
  jenis_kendaraan: string;
  kamera_nama?: string | null;
  confidence: number;
  bbox_x1: number;
  bbox_y1: number;
  bbox_x2: number;
  bbox_y2: number;
  gambar_base64: string;
  created_at: string;
  is_false_positive?: boolean;
  status_muatan?: string | null;
  status_aktivitas?: string | null; // [AKTIVITAS]
  jenis_kejadian?: string;
  track_id?: number;
  vehicle_id?: string | null;
  plat_nomor?: string | null;
  plat_confidence?: number | null;
};

function parseVehicleResponse(json: unknown, pageSize: number) {
  if (json && typeof json === "object" && "data" in json && Array.isArray(json.data)) {
    return json as { data: VehicleLog[]; total: number; totalPages: number };
  } else if (Array.isArray(json))
    return {
      data: json as VehicleLog[],
      total: json.length,
      totalPages: Math.ceil(json.length / pageSize),
    };
  return { data: [], total: 0, totalPages: 1 };
}

function getConfidenceTone(confidence: number) {
  if (confidence < 0.4)
    return {
      label: "Rendah",
      className:
        "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 border-red-200 dark:border-red-900/50",
    };
  if (confidence < 0.7)
    return {
      label: "Sedang",
      className:
        "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400 border-yellow-200 dark:border-yellow-900/50",
    };
  return {
    label: "Tinggi",
    className:
      "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 border-green-200 dark:border-green-900/50",
  };
}

function ConfidenceBadge({ confidence }: { confidence: number }) {
  const { label, className } = getConfidenceTone(confidence);
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold font-mono ${className}`}
    >
      {label} · {confidence.toFixed(2)}
    </span>
  );
}

export const Route = createFileRoute("/logs/vehicles")({
  head: () => ({
    meta: [
      { title: "Log Kendaraan · Dashboard Pemantauan" },
      { name: "description", content: "Daftar lengkap log kendaraan yang terdeteksi CCTV." },
    ],
  }),
  component: VehicleLogsPage,
});

function VehicleLogsPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [isPageSizeOpen, setIsPageSizeOpen] = useState(false);
  const [filterJenis, setFilterJenis] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [searchPlat, setSearchPlat] = useState("");
  const [isJenisOpen, setIsJenisOpen] = useState(false);

  // Debounce 400ms -- supaya tidak nembak request tiap 1 huruf diketik,
  // nunggu user berhenti ngetik dulu sebentar.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchPlat(searchInput.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);
  const [selectedVehicle, setSelectedVehicle] = useState<VehicleLog | null>(null);
  const [historyVehicleId, setHistoryVehicleId] = useState<string | null>(null);
  const [zoomImage, setZoomImage] = useState<string | null>(null);
  const [filterKamera, setFilterKamera] = useState("all");

  useEffect(() => {
    const hasModal = Boolean(selectedVehicle || historyVehicleId || zoomImage);
    document.body.style.overflow = hasModal ? "hidden" : "unset";
    return () => {
      document.body.style.overflow = "unset";
    };
  }, [selectedVehicle, historyVehicleId, zoomImage]);

  const {
    data: response,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["vehicle_log", page, pageSize, filterJenis, startDate, endDate, searchPlat],
    meta: { showErrorToast: true, errorLabel: "Log Kendaraan" },
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(pageSize),
        jenis: filterJenis,
      });
      if (startDate) params.append("start_date", startDate);
      if (endDate) params.append("end_date", endDate);
      if (searchPlat) params.append("search", searchPlat);
      const res = await authFetch(`${API_BASE_URL}/api/vehicles/log?${params}`);
      if (!res.ok) throw new Error(`Server merespons status ${res.status}`);
      const json = await res.json();
      return parseVehicleResponse(json, pageSize);
    },
    staleTime: 0,
    refetchInterval: 15000,
  });

  const paginatedVehicles = useMemo(() => response?.data ?? [], [response?.data]);

  const groupedVehicles = useMemo(() => {
    const groups = new Map<string, VehicleLog[]>();
    const standalone: VehicleLog[] = [];

    for (const v of paginatedVehicles as VehicleLog[]) {
      if (v.vehicle_id) {
        const arr = groups.get(v.vehicle_id) || [];
        arr.push(v);
        groups.set(v.vehicle_id, arr);
      } else {
        standalone.push(v);
      }
    }

    type Group = { key: string; events: VehicleLog[] };
    const result: Group[] = [];
    groups.forEach((events, vehicle_id) => {
      events.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
      result.push({ key: vehicle_id, events });
    });
    standalone.forEach((v) => result.push({ key: `single-${v.id}`, events: [v] }));

    result.sort((a, b) => {
      const aLatest = Math.max(...a.events.map((e) => new Date(e.timestamp).getTime()));
      const bLatest = Math.max(...b.events.map((e) => new Date(e.timestamp).getTime()));
      return bLatest - aLatest;
    });

    return result;
  }, [paginatedVehicles]);
  const availableCameras = useMemo(() => {
    const set = new Set<string>();
    for (const g of groupedVehicles) {
      const cam = g.events[0]?.kamera_nama;
      if (cam) set.add(cam);
    }
    return Array.from(set).sort();
  }, [groupedVehicles]);

  const visibleGroups = useMemo(() => {
    if (filterKamera === "all") return groupedVehicles;
    return groupedVehicles.filter((g) =>
      g.events.some((e) => (e.kamera_nama || "") === filterKamera),
    );
  }, [groupedVehicles, filterKamera]);

  const pageStats = useMemo(() => {
    let cycles = 0;
    let loading = 0;
    let unloading = 0;
    let review = 0;
    for (const g of visibleGroups) {
      if (g.events.length >= 2) cycles += 1;
      const first = g.events[0];
      const isTruk =
        (first?.jenis_kendaraan || "").includes("Truk") || first?.jenis_kendaraan === "Pickup";
      if (!isTruk) continue;
      const akt = classifyAktivitasFromEvents(g.events);
      if (!akt) continue;
      if (akt.tone === "loading") loading += 1;
      else if (akt.tone === "unloading") unloading += 1;
      else review += 1;
    }
    return { total: visibleGroups.length, cycles, loading, unloading, review };
  }, [visibleGroups]);

  const totalPages = response?.totalPages || 1;
  const totalItems = response?.total || 0;

  const mutationToggleFalsePositive = useMutation({
    mutationFn: async ({ id, value }: { id: number; value: boolean }) => {
      const res = await authFetch(`${API_BASE_URL}/api/vehicles/log/${id}/flag`, {
        method: "PATCH",
        headers: { "content-Type": "application/json" },
        body: JSON.stringify({ is_false_positive: value }),
      });
      if (!res.ok) throw new Error("Gagal memperbarui status deteksi");
      return value;
    },
    onSuccess: (value) => {
      queryClient.invalidateQueries({ queryKey: ["vehicle_log"] });
      setSelectedVehicle((prev) => (prev ? { ...prev, is_false_positive: value } : prev));
      toast.success(
        value ? "Ditandai sebagai deteksi salah (false positive)." : "Tanda false positive dihapus.",
      );
    },
    onError: (err: Error) => toast.error(`Gagal: ${err.message}`),
  });

  const handleFilterChange = (value: string) => {
    setFilterJenis(value);
    setPage(1);
  };
  const handlePageSizeChange = (value: number) => {
    setPageSize(value);
    setPage(1);
  };
  const handleDateChange = () => setPage(1);

  return (
    <main className="flex-1 min-h-screen bg-[#f8fafc] dark:bg-[#13130e] text-[#0f172a] dark:text-[#e2e8f0] transition-colors duration-300 font-sans">
      <header className="sticky top-0 z-20 border-b bg-white dark:bg-[#13130e] border-[#e2e8f0] dark:border-[#22221a] backdrop-blur-xl transition-colors duration-300">
        <div className="mx-auto max-w-[1680px] px-6 py-4">
          <div className="mb-4">
            <Breadcrumb>
              <BreadcrumbList>
                <BreadcrumbItem>
                  <BreadcrumbLink asChild>
                    <Link
                      to="/dashboard"
                      className="text-muted-foreground hover:text-primary transition-colors text-sm font-mono"
                    >
                      Home
                    </Link>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbPage className="font-space font-semibold text-lg text-slate-900 dark:text-slate-100">
                    Log Kendaraan
                  </BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Car className="h-5 w-5 text-[#4338ca] dark:text-[#818cf8]" />
              <h1 className="text-lg font-semibold tracking-tight font-space transition-colors">
                Log Kendaraan
              </h1>
            </div>
            {totalItems > 0 && (
              <span className="rounded-full bg-[#eef2ff] dark:bg-[#13130e] px-3 py-1 text-xs font-medium text-[#4338ca] dark:text-[#818cf8] border border-[#c7d2fe] dark:border-[#22221a]">
                {totalItems} total
              </span>
            )}
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-[1680px] px-6 py-6">
        {/* Ringkasan Cepat + Toolbar Filter */}
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-[#e2e8f0] dark:border-[#2e2e25] bg-white dark:bg-[#1a1a14] px-4 py-3">
            <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Entri Tampil
            </p>
            <p className="mt-1 text-xl font-bold font-space text-slate-900 dark:text-slate-100">
              {pageStats.total}{" "}
              <span className="text-xs font-mono font-normal text-slate-400">
                ({pageStats.cycles} siklus)
              </span>
            </p>
          </div>
          <div className="rounded-xl border border-[#e2e8f0] dark:border-[#2e2e25] bg-white dark:bg-[#1a1a14] px-4 py-3">
            <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Loading
            </p>
            <p className="mt-1 text-xl font-bold font-space text-orange-600 dark:text-orange-400">
              {pageStats.loading}
            </p>
          </div>
          <div className="rounded-xl border border-[#e2e8f0] dark:border-[#2e2e25] bg-white dark:bg-[#1a1a14] px-4 py-3">
            <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Unloading
            </p>
            <p className="mt-1 text-xl font-bold font-space text-emerald-600 dark:text-emerald-400">
              {pageStats.unloading}
            </p>
          </div>
          <div className="rounded-xl border border-[#e2e8f0] dark:border-[#2e2e25] bg-white dark:bg-[#1a1a14] px-4 py-3">
            <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Perlu Review
            </p>
            <p className="mt-1 text-xl font-bold font-space text-amber-600 dark:text-amber-400">
              {pageStats.review}
            </p>
          </div>
        </div>

        <div className="mb-5 flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-[#64748b] dark:text-[#94a3b8]">
              Filter Kamera:
            </span>
            <button
              type="button"
              onClick={() => setFilterKamera("all")}
              className={`rounded-full border px-3 py-1 text-xs font-mono transition-colors ${
                filterKamera === "all"
                  ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-300"
                  : "border-[#e2e8f0] bg-white text-slate-600 hover:bg-slate-50 dark:border-[#2e2e25] dark:bg-[#1a1a14] dark:text-slate-400"
              }`}
            >
              Semua
            </button>
            {availableCameras.map((cam) => (
              <button
                key={cam}
                type="button"
                onClick={() => setFilterKamera(cam)}
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-mono transition-colors ${
                  filterKamera === cam
                    ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-300"
                    : "border-[#e2e8f0] bg-white text-slate-600 hover:bg-slate-50 dark:border-[#2e2e25] dark:bg-[#1a1a14] dark:text-slate-400"
                }`}
              >
                <Camera className="h-3 w-3" /> {cam}
              </button>
            ))}
          </div>

          {/* Group Tombol Filter */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Search Plat / ID */}
            <div className="relative w-44 sm:w-52">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Cari plat / ID..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-700 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-[#2e2e25] dark:bg-[#13130e] dark:text-slate-200"
              />
            </div>

            {/* Filter Tanggal */}
            <div>
              <DateRangeFilter
                startDate={startDate}
                endDate={endDate}
                onChange={(start, end) => {
                  setStartDate(start);
                  setEndDate(end);
                  handleDateChange();
                }}
              />
            </div>

            {/* Filter Dropdown "Semua Jenis" */}
            <div className="relative w-40 shrink-0 sm:w-48">
              <button
                type="button"
                onClick={() => setIsJenisOpen(!isJenisOpen)}
                className="flex h-11 w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm outline-none transition-all hover:border-indigo-300 hover:bg-indigo-50/30 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 dark:border-[#2e2e25] dark:bg-[#13130e] dark:text-slate-200 dark:hover:bg-indigo-500/10"
              >
                <div className="flex items-center gap-2 truncate">
                  <span className="text-base">
                    {filterJenis === "truk" ? (
                      "🚚"
                    ) : filterJenis === "mobil" ? (
                      "🚗"
                    ) : (
                      <ShipWheel className="h-4 w-4 text-indigo-500" />
                    )}
                  </span>
                  <span className="capitalize truncate">
                    {filterJenis === "all" ? "Semua Jenis" : filterJenis}
                  </span>
                </div>

                <svg
                  className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
                    isJenisOpen ? "rotate-180" : ""
                  }`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 9l-7 7-7-7"
                  />
                </svg>
              </button>

              {/* Popover / Menu Dropdown */}
              {isJenisOpen && (
                <div className="absolute left-0 right-0 z-50 mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10 dark:border-[#2e2e25] dark:bg-[#13130e]">
                  <div className="space-y-1">
                    {[
                      {
                        value: "all",
                        label: "Semua Jenis",
                        icon: <ShipWheel className="h-4 w-4 text-indigo-500" />,
                      },
                      { value: "truk", label: "Truk", icon: "🚚" },
                      { value: "mobil", label: "Mobil", icon: "🚗" },
                    ].map((item) => (
                      <button
                        type="button"
                        key={item.value}
                        onClick={() => {
                          handleFilterChange(item.value);
                          setIsJenisOpen(false);
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium transition-all sm:text-sm ${
                          filterJenis === item.value
                            ? "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-400"
                            : "text-slate-700 hover:bg-slate-100/70 dark:text-slate-200 dark:hover:bg-[#1a1a14]/60"
                        }`}
                      >
                        <span className="text-base">{item.icon}</span>
                        <span className="flex-1 truncate">{item.label}</span>
                        {filterJenis === item.value && (
                          <span className="h-1.5 w-1.5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Dropdown Jumlah Data per Halaman */}
            <div className="relative w-32 shrink-0 sm:w-36">
              <button
                type="button"
                onClick={() => setIsPageSizeOpen(!isPageSizeOpen)}
                className="flex h-11 w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm outline-none transition-all hover:border-indigo-300 hover:bg-indigo-50/30 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 dark:border-[#2e2e25] dark:bg-[#13130e] dark:text-slate-200 dark:hover:bg-indigo-500/10"
              >
                <span className="truncate">{pageSize} / halaman</span>
                <svg
                  className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
                    isPageSizeOpen ? "rotate-180" : ""
                  }`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 9l-7 7-7-7"
                  />
                </svg>
              </button>

              {isPageSizeOpen && (
                <div className="absolute left-0 right-0 z-50 mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10 dark:border-[#2e2e25] dark:bg-[#13130e]">
                  <div className="space-y-1">
                    {PAGE_SIZE_OPTIONS.map((size) => (
                      <button
                        type="button"
                        key={size}
                        onClick={() => {
                          handlePageSizeChange(size);
                          setIsPageSizeOpen(false);
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium transition-all sm:text-sm ${
                          pageSize === size
                            ? "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-400"
                            : "text-slate-700 hover:bg-slate-100/70 dark:text-slate-200 dark:hover:bg-[#1a1a14]/60"
                        }`}
                      >
                        <span className="flex-1 truncate">{size} / halaman</span>
                        {pageSize === size && (
                          <span className="h-1.5 w-1.5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Tombol Reset */}
            {(filterJenis !== "all" || filterKamera !== "all" || startDate || endDate || searchInput) && (
              <button
                type="button"
                onClick={() => {
                  setFilterJenis("all");
                  setFilterKamera("all");
                  setStartDate("");
                  setEndDate("");
                  setSearchInput("");
                  setPage(1);
                }}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-[#e2e8f0] bg-white px-3 text-sm font-medium text-[#64748b] transition-colors hover:bg-[#f1f5f9] dark:border-[#2e2e25] dark:bg-[#1a1a14] dark:text-[#94a3b8] dark:hover:bg-[#13130e]"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
            )}
          </div>
        </div>

        {isLoading && (
          <div className="overflow-hidden rounded-xl border border-[#e2e8f0] dark:border-[#2e2e25] bg-white dark:bg-[#1a1a14] shadow-sm">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#e2e8f0] dark:border-[#2e2e25] bg-[#f8fafc] dark:bg-[#161610] text-left text-[11px] font-semibold uppercase tracking-wide text-[#64748b] dark:text-[#94a3b8]">
                  <th className="px-4 py-3">Kendaraan & Aktivitas</th>
                  <th className="px-4 py-3">Linimasa</th>
                  <th className="px-4 py-3">Kamera & Info</th>
                  <th className="px-4 py-3 text-right">Bukti Foto</th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: pageSize }).map((_, i) => (
                  <tr
                    key={i}
                    className="animate-pulse border-b border-[#e2e8f0] dark:border-[#2e2e25] last:border-0"
                  >
                    <td className="px-4 py-3">
                      <div className="h-4 w-32 rounded bg-[#f1f5f9] dark:bg-[#13130e]" />
                    </td>
                    <td className="px-4 py-3">
                      <div className="h-4 w-36 rounded bg-[#f1f5f9] dark:bg-[#13130e]" />
                    </td>
                    <td className="px-4 py-3">
                      <div className="h-4 w-28 rounded bg-[#f1f5f9] dark:bg-[#13130e]" />
                    </td>
                    <td className="px-4 py-3">
                      <div className="ml-auto h-14 w-36 rounded bg-[#f1f5f9] dark:bg-[#13130e]" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {isError && (
          <p className="rounded-xl border p-6 text-sm bg-red-50 dark:bg-[#450a0a] border-red-200 dark:border-[#7f1d1d] text-red-600 dark:text-[#fca5a5]">
            Gagal memuat data.
          </p>
        )}

        {!isLoading && !isError && visibleGroups.length === 0 && (
          <div className="flex w-full flex-col items-center justify-center rounded-xl border border-dashed bg-white dark:bg-[#1a1a14] border-[#e2e8f0] dark:border-[#2e2e25] p-16 text-center shadow-sm">
            <Car className="mb-4 h-14 w-14 text-[#94a3b8]" strokeWidth={1.5} />
            <h3 className="text-base font-semibold font-space text-[#0f172a] dark:text-[#e2e8f0]">
              Belum Ada Data Kendaraan
            </h3>
            <p className="mt-1.5 max-w-md text-sm text-[#64748b] dark:text-[#94a3b8] font-mono">
              Sistem deteksi CCTV belum mencatat log kendaraan pada filter ini.
            </p>
          </div>
        )}

        {!isLoading && !isError && visibleGroups.length > 0 && (
          <>
            {/* Mobile Card List */}
            <div className="space-y-3 md:hidden">
              {visibleGroups.map((group) => {
                if (group.events.length >= 2) {
                  const masuk =
                    group.events.find((e) => e.jenis_kejadian === "MASUK") || group.events[0];
                  const keluar =
                    group.events.find(
                      (e) => e.jenis_kejadian === "SIKLUS_SELESAI" || e.jenis_kejadian === "KELUAR",
                    ) || group.events[group.events.length - 1];
                  const durasiMs =
                    new Date(keluar.timestamp).getTime() - new Date(masuk.timestamp).getTime();
                  const durasiMenit = Math.max(0, Math.round(durasiMs / 60000));
                  const durasiText =
                    durasiMenit >= 60
                      ? `${Math.floor(durasiMenit / 60)}j ${durasiMenit % 60}m`
                      : `${durasiMenit} mnt`;
                  const isTrukGroup =
                    masuk.jenis_kendaraan.includes("Truk") || masuk.jenis_kendaraan === "Pickup";
                  const muatanEvents = group.events
                    .filter((e) => e.status_muatan && e.status_muatan.trim() !== "")
                    .sort(
                      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
                    );
                  const muatanProcess =
                    (isTrukGroup ? classifyAktivitasFromEvents(group.events) : null) ??
                    (isTrukGroup && muatanEvents.length >= 1
                      ? classifyMuatanProcess(
                          muatanEvents[0].status_muatan,
                          muatanEvents[muatanEvents.length - 1].status_muatan,
                        )
                      : null);

                  return (
                    <div
                      key={group.key}
                      onClick={() => setHistoryVehicleId(group.key)}
                      className="cursor-pointer rounded-xl border border-[#e2e8f0] dark:border-[#2e2e25] bg-white dark:bg-[#1a1a14] p-4 shadow-sm space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 capitalize">
                            {masuk.jenis_kendaraan}
                          </p>
                          <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                            {masuk.kamera_nama || "–"} · {durasiText}
                          </p>
                        </div>
                        {muatanProcess && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              muatanProcess.tone === "loading"
                                ? "bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-400"
                                : muatanProcess.tone === "unloading"
                                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400"
                                  : "bg-slate-100 text-slate-600 dark:bg-[#13130e] dark:text-slate-400"
                            }`}
                          >
                            {muatanProcess.label}
                          </span>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <div className="relative h-20 flex-1 overflow-hidden rounded-lg border border-slate-200 dark:border-[#2e2e25]">
                          <img
                            src={`data:image/jpeg;base64,${masuk.gambar_base64}`}
                            alt="Masuk"
                            className="h-full w-full object-cover"
                          />
                          <span className="absolute top-1.5 left-1.5 rounded bg-emerald-600/90 px-1.5 py-0.5 text-[10px] font-mono font-bold text-white">
                            IN · {formatShortDate(masuk.timestamp)}
                          </span>
                        </div>
                        <div className="relative h-20 flex-1 overflow-hidden rounded-lg border border-slate-200 dark:border-[#2e2e25]">
                          <img
                            src={`data:image/jpeg;base64,${keluar.gambar_base64}`}
                            alt="Keluar"
                            className="h-full w-full object-cover"
                          />
                          <span className="absolute top-1.5 left-1.5 rounded bg-orange-600/90 px-1.5 py-0.5 text-[10px] font-mono font-bold text-white">
                            OUT · {formatShortDate(keluar.timestamp)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                }

                const v = group.events[0];
                return (
                  <div
                    key={v.id}
                    onClick={() => setSelectedVehicle(v)}
                    className="flex cursor-pointer items-center gap-3 rounded-xl border border-[#e2e8f0] dark:border-[#2e2e25] bg-white dark:bg-[#1a1a14] p-3.5 shadow-sm"
                  >
                    <img
                      src={`data:image/jpeg;base64,${v.gambar_base64}`}
                      alt={v.jenis_kendaraan}
                      className="h-16 w-24 shrink-0 rounded-lg object-cover border border-slate-200 dark:border-[#2e2e25]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 capitalize">
                        {v.jenis_kendaraan}
                      </p>
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        {v.kamera_nama || "–"} · {formatShortDate(v.timestamp)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto rounded-xl border border-[#e2e8f0] dark:border-[#2e2e25] bg-white dark:bg-[#1a1a14] shadow-sm">
              <table className="w-full min-w-[780px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#e2e8f0] dark:border-[#2e2e25] bg-[#f8fafc] dark:bg-[#161610] text-left text-[11px] font-semibold uppercase tracking-wide text-[#64748b] dark:text-[#94a3b8]">
                    <th className="px-4 py-3">Kendaraan & Aktivitas</th>
                    <th className="px-4 py-3">Linimasa (Masuk → Keluar)</th>
                    <th className="px-4 py-3">Kamera & Info</th>
                    <th className="px-4 py-3 text-right">Bukti Foto</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleGroups.map((group) => {
                    if (group.events.length >= 2) {
                      const masuk =
                        group.events.find((e) => e.jenis_kejadian === "MASUK") || group.events[0];
                      const keluar =
                        group.events.find(
                          (e) =>
                            e.jenis_kejadian === "SIKLUS_SELESAI" || e.jenis_kejadian === "KELUAR",
                        ) || group.events[group.events.length - 1];

                      const durasiMs =
                        new Date(keluar.timestamp).getTime() - new Date(masuk.timestamp).getTime();
                      const durasiMenit = Math.max(0, Math.round(durasiMs / 60000));
                      const durasiText =
                        durasiMenit >= 60
                          ? `${Math.floor(durasiMenit / 60)}j ${durasiMenit % 60}m`
                          : `${durasiMenit} mnt`;

                      const platNomor = masuk.plat_nomor || keluar.plat_nomor;

                      const isTrukGroup =
                        masuk.jenis_kendaraan.includes("Truk") ||
                        masuk.jenis_kendaraan === "Pickup";
                      const muatanEvents = group.events
                        .filter((e) => e.status_muatan && e.status_muatan.trim() !== "")
                        .sort(
                          (a, b) =>
                            new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
                        );
                      const muatanProcess =
                        (isTrukGroup ? classifyAktivitasFromEvents(group.events) : null) ??
                        (isTrukGroup && muatanEvents.length >= 1
                          ? classifyMuatanProcess(
                              muatanEvents[0].status_muatan,
                              muatanEvents[muatanEvents.length - 1].status_muatan,
                            )
                          : null);

                      return (
                        <tr
                          key={group.key}
                          className="cursor-pointer border-b border-[#e2e8f0] dark:border-[#2e2e25] last:border-0 transition-colors hover:bg-[#f8fafc] dark:hover:bg-[#161610]"
                          onClick={() => setHistoryVehicleId(group.key)}
                        >
                          <td className="px-4 py-3.5 align-middle">
                            <div className="flex items-start gap-3">
                              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-[#22221a] dark:text-slate-300">
                                {isTrukGroup ? (
                                  <Truck className="h-4 w-4 text-orange-500" />
                                ) : (
                                  <Car className="h-4 w-4 text-blue-500" />
                                )}
                              </div>
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-semibold text-[#0f172a] dark:text-[#e2e8f0] capitalize">
                                    {masuk.jenis_kendaraan}
                                  </span>
                                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono text-slate-600 dark:bg-[#22221a] dark:text-slate-300">
                                    <Clock className="h-2.5 w-2.5" /> {durasiText}
                                  </span>
                                </div>
                                {muatanProcess && (
                                  <span
                                    className={`mt-1.5 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                                      muatanProcess.tone === "loading"
                                        ? "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-900/50 dark:bg-orange-950/35 dark:text-orange-400"
                                        : muatanProcess.tone === "unloading"
                                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/35 dark:text-emerald-400"
                                          : "border-amber-200 bg-amber-50/70 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/25 dark:text-amber-300"
                                    }`}
                                  >
                                    <Box className="h-3 w-3" /> {muatanProcess.label}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 align-middle">
                            <div className="space-y-1.5 font-mono text-xs">
                              <div className="flex items-center gap-2">
                                <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                                <span className="w-12 font-semibold text-emerald-700 dark:text-emerald-400">
                                  Masuk
                                </span>
                                <span className="text-[#475569] dark:text-[#cbd5e1]">
                                  {formatShortDate(masuk.timestamp)}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="h-2 w-2 rounded-full bg-orange-500 shrink-0" />
                                <span className="w-12 font-semibold text-orange-700 dark:text-orange-400">
                                  Keluar
                                </span>
                                <span className="text-[#475569] dark:text-[#cbd5e1]">
                                  {formatShortDate(keluar.timestamp)}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 align-middle">
                            <div className="flex flex-col items-start gap-1.5">
                              <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 dark:border-[#2e2e25] dark:bg-[#13130e] dark:text-slate-300">
                                <MapPin className="h-3 w-3 text-indigo-500" />
                                {masuk.kamera_nama || "–"}
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {platNomor && (
                                  <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-mono font-semibold text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300">
                                    {platNomor}
                                  </span>
                                )}
                                <ConfidenceBadge confidence={Number(keluar.confidence || masuk.confidence)} />
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 align-middle">
                            <div className="ml-auto flex w-fit gap-1.5">
                              <div className="group relative h-14 w-20 overflow-hidden rounded-lg border border-[#e2e8f0] dark:border-[#2e2e25] bg-[#f1f5f9] dark:bg-[#13130e]">
                                <img
                                  src={`data:image/jpeg;base64,${masuk.gambar_base64}`}
                                  alt={`Kendaraan ${masuk.jenis_kendaraan} - Masuk`}
                                  loading="lazy"
                                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                                />
                                <span className="absolute top-1 left-1 rounded bg-emerald-600/90 px-1 py-0.5 text-[9px] font-mono font-bold leading-none text-white">
                                  IN
                                </span>
                              </div>
                              <div className="group relative h-14 w-20 overflow-hidden rounded-lg border border-[#e2e8f0] dark:border-[#2e2e25] bg-[#f1f5f9] dark:bg-[#13130e]">
                                <img
                                  src={`data:image/jpeg;base64,${keluar.gambar_base64}`}
                                  alt={`Kendaraan ${keluar.jenis_kendaraan} - Keluar`}
                                  loading="lazy"
                                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                                />
                                <span className="absolute top-1 left-1 rounded bg-orange-600/90 px-1 py-0.5 text-[9px] font-mono font-bold leading-none text-white">
                                  OUT
                                </span>
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    const v = group.events[0];
                    const isFP = v.is_false_positive === true;
                    const isTruk =
                      v.jenis_kendaraan.includes("Truk") || v.jenis_kendaraan === "Pickup";

                    const statusKejadianBadge =
                      v.jenis_kejadian === "MASUK" ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                          <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                          Masuk
                        </span>
                      ) : v.jenis_kejadian === "SIKLUS_SELESAI" || v.jenis_kejadian === "KELUAR" ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-orange-700 dark:text-orange-400">
                          <span className="h-2 w-2 rounded-full bg-orange-500 shrink-0" />
                          Keluar
                        </span>
                      ) : (
                        <span className="text-xs font-mono text-slate-400">Terdeteksi</span>
                      );

                    const aktivitasV = isTruk ? classifyAktivitas(v.status_aktivitas) : null;

                    return (
                      <tr
                        key={v.id}
                        onClick={() => setSelectedVehicle(v)}
                        className={`cursor-pointer border-b border-[#e2e8f0] dark:border-[#2e2e25] last:border-0 transition-colors hover:bg-[#f8fafc] dark:hover:bg-[#161610] ${isFP ? "bg-red-50/40 dark:bg-red-900/10" : ""}`}
                      >
                        <td className="px-4 py-3.5 align-middle">
                          <div className="flex items-start gap-3">
                            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-[#22221a] dark:text-slate-300">
                              {isTruk ? (
                                <Truck className="h-4 w-4 text-orange-500" />
                              ) : (
                                <Car className="h-4 w-4 text-blue-500" />
                              )}
                            </div>
                            <div>
                              <span className="text-sm font-semibold text-[#0f172a] dark:text-[#e2e8f0] capitalize">
                                {v.jenis_kendaraan}
                              </span>
                              {isFP && (
                                <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:bg-red-900/40 dark:text-red-300">
                                  False Positive
                                </span>
                              )}
                              {aktivitasV && (
                                <div className="mt-1">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                                      aktivitasV.tone === "loading"
                                        ? "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-900/50 dark:bg-orange-950/35 dark:text-orange-400"
                                        : aktivitasV.tone === "unloading"
                                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/35 dark:text-emerald-400"
                                          : "border-slate-200 bg-slate-100 text-slate-600 dark:border-[#2e2e25] dark:bg-[#13130e] dark:text-slate-400"
                                    }`}
                                  >
                                    <Box className="h-3 w-3" /> {aktivitasV.label}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-middle">
                          <div className="flex flex-col gap-1">
                            {statusKejadianBadge}
                            <span className="font-mono text-xs text-[#64748b] dark:text-[#94a3b8]">
                              {formatShortDate(v.timestamp)}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-middle">
                          <div className="flex flex-col items-start gap-1.5">
                            <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 dark:border-[#2e2e25] dark:bg-[#13130e] dark:text-slate-300">
                              <MapPin className="h-3 w-3 text-indigo-500" />
                              {v.kamera_nama || "–"}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {v.plat_nomor && (
                                <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-mono font-semibold text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300">
                                  {v.plat_nomor}
                                </span>
                              )}
                              <ConfidenceBadge confidence={Number(v.confidence)} />
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-middle">
                          <div className="group relative ml-auto h-14 w-20 overflow-hidden rounded-lg border border-[#e2e8f0] dark:border-[#2e2e25] bg-[#f1f5f9] dark:bg-[#13130e]">
                            <img
                              src={`data:image/jpeg;base64,${v.gambar_base64}`}
                              alt={`Kendaraan ${v.jenis_kendaraan}`}
                              loading="lazy"
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                            <div className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition-opacity group-hover:opacity-100">
                              <Eye className="h-4 w-4 text-white" />
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              page={page}
              totalPages={totalPages}
              total={totalItems}
              pageSize={pageSize}
              onChange={setPage}
            />
          </>
        )}
      </section>

      {/* ========================================================== */}
      {/* MODAL LIGHTBOX */}
      {/* ========================================================== */}
      {selectedVehicle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setSelectedVehicle(null)}
        >
          <div
            className="relative flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg bg-white dark:bg-[#1a1a14] shadow-2xl md:flex-row"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setSelectedVehicle(null)}
              aria-label="Tutup"
              className="absolute right-3 top-3 z-10 rounded-full bg-black/50 p-1.5 text-white transition-colors hover:bg-black/70"
            >
              <X className="h-5 w-5" />
            </button>
            <div className="viewfinder relative flex flex-1 items-center justify-center bg-[#f1f5f9] dark:bg-[#13130e] p-2 md:w-2/3">
              <span className="vf-tr" />
              <span className="vf-bl" />
              <img
                src={`data:image/jpeg;base64,${selectedVehicle.gambar_base64}`}
                alt={`Kendaraan ${selectedVehicle.jenis_kendaraan}`}
                className="max-h-[70vh] w-full object-contain cursor-zoom-in"
                onClick={() => setZoomImage(selectedVehicle.gambar_base64)}
              />
              {/* Tombol Perbesar */}
              <button
                onClick={() => setZoomImage(selectedVehicle.gambar_base64)}
                className="absolute bottom-4 right-4 z-20 inline-flex items-center gap-2 rounded-full bg-black/70 px-4 py-2 text-sm font-semibold text-white hover:bg-black/90 transition-all shadow-lg"
              >
                <ZoomIn className="h-4 w-4" />
                Perbesar
              </button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-6 md:w-1/3 bg-white dark:bg-[#1a1a14] text-[#0f172a] dark:text-[#e2e8f0]">
              <div>
                <div className="flex items-center gap-3 mb-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#eef2ff] dark:bg-[#1a1a14] text-[#4338ca] dark:text-[#818cf8]">
                    {selectedVehicle.jenis_kendaraan.includes("Truk") ? (
                      <Truck className="h-6 w-6" />
                    ) : (
                      <Car className="h-6 w-6" />
                    )}
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold text-[#0f172a] dark:text-[#e2e8f0] font-space">
                      {selectedVehicle.jenis_kendaraan}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <ConfidenceBadge confidence={Number(selectedVehicle.confidence)} />
                      {selectedVehicle.is_false_positive && (
                        <span className="inline-flex items-center rounded-full bg-red-100 dark:bg-red-900/30 px-2 py-0.5 text-[10px] font-semibold text-red-700 dark:text-red-400">
                          <AlertCircle className="mr-1 h-3 w-3" /> False Positive
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* [AKTIVITAS] Kotak aktivitas (Loading / Unloading) menggantikan kotak "Muatan Terdeteksi" */}
                {selectedVehicle.jenis_kendaraan.includes("Truk") &&
                  (() => {
                    const akt = classifyAktivitas(selectedVehicle.status_aktivitas);
                    if (!akt) return null;
                    const warna =
                      akt.tone === "loading"
                        ? "bg-orange-50 dark:bg-orange-900/20 border-orange-200 dark:border-orange-900/50"
                        : akt.tone === "unloading"
                          ? "bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-900/50"
                          : "bg-slate-50 dark:bg-[#1a1a14]/40 border-slate-200 dark:border-[#2e2e25]";
                    const teks =
                      akt.tone === "loading"
                        ? "text-[#ea580c] dark:text-[#f97316]"
                        : akt.tone === "unloading"
                          ? "text-[#15803d] dark:text-[#34d399]"
                          : "text-[#64748b] dark:text-[#94a3b8]";
                    return (
                      <div
                        className={`mt-3 flex items-center gap-2 rounded-lg px-3 py-2 border ${warna}`}
                      >
                        <Box className={`h-5 w-5 ${teks}`} />
                        <div>
                          <p className="text-xs text-[#64748b] dark:text-[#94a3b8] font-mono uppercase tracking-wider">
                            Aktivitas Terdeteksi
                          </p>
                          <p className={`text-sm font-semibold font-mono ${teks}`}>{akt.label}</p>
                        </div>
                      </div>
                    );
                  })()}
              </div>

              {/* METADATA TERSTRUKTUR */}
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#e2e8f0] dark:border-[#2e2e25]">
                <div className="rounded-lg border border-slate-200/80 dark:border-[#26261e] bg-slate-50/70 dark:bg-[#13130e]/70 p-2.5">
                  <p className="flex items-center gap-1.5 text-[10px] text-[#64748b] dark:text-[#94a3b8] font-mono uppercase tracking-wider">
                    <Calendar className="h-3 w-3" /> Waktu
                  </p>
                  <p className="mt-1 text-xs font-semibold font-mono text-slate-900 dark:text-slate-100">
                    {formatShortDate(selectedVehicle.timestamp)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200/80 dark:border-[#26261e] bg-slate-50/70 dark:bg-[#13130e]/70 p-2.5">
                  <p className="flex items-center gap-1.5 text-[10px] text-[#64748b] dark:text-[#94a3b8] font-mono uppercase tracking-wider">
                    <MapPin className="h-3 w-3" /> Kamera
                  </p>
                  <p className="mt-1 text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {selectedVehicle.kamera_nama || "Tidak tersedia"}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200/80 dark:border-[#26261e] bg-slate-50/70 dark:bg-[#13130e]/70 p-2.5">
                  <p className="flex items-center gap-1.5 text-[10px] text-[#64748b] dark:text-[#94a3b8] font-mono uppercase tracking-wider">
                    <Flag className="h-3 w-3" /> Plat Nomor
                  </p>
                  {selectedVehicle.plat_nomor ? (
                    <div className="mt-1">
                      <p className="text-xs font-semibold font-mono plate-number text-slate-900 dark:text-slate-100">
                        {selectedVehicle.plat_nomor}
                      </p>
                      {Number(selectedVehicle.plat_confidence) > 0 && (
                        <p className="text-[10px] text-[#64748b] dark:text-[#94a3b8] font-mono">
                          {Math.round((selectedVehicle.plat_confidence ?? 0) * 100)}%
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="mt-1 text-xs font-medium text-[#64748b] dark:text-[#94a3b8]">-</p>
                  )}
                </div>
                <div className="rounded-lg border border-slate-200/80 dark:border-[#26261e] bg-slate-50/70 dark:bg-[#13130e]/70 p-2.5">
                  <p className="flex items-center gap-1.5 text-[10px] text-[#64748b] dark:text-[#94a3b8] font-mono uppercase tracking-wider">
                    <BarChart3 className="h-3 w-3" /> ID Log
                  </p>
                  <p className="mt-1 text-xs font-semibold font-mono text-slate-900 dark:text-slate-100">
                    #{selectedVehicle.id}
                  </p>
                </div>
                <div className="col-span-2 rounded-lg border border-slate-200/80 dark:border-[#26261e] bg-slate-50/70 dark:bg-[#13130e]/70 p-2.5">
                  <p className="flex items-center gap-1.5 text-[10px] text-[#64748b] dark:text-[#94a3b8] font-mono uppercase tracking-wider">
                    <Box className="h-3 w-3" /> Bounding Box
                  </p>
                  <p className="mt-1 text-xs font-medium font-mono text-slate-700 dark:text-slate-300">
                    {(() => {
                      const hasBBox =
                        selectedVehicle.bbox_x1 > 0 ||
                        selectedVehicle.bbox_y1 > 0 ||
                        selectedVehicle.bbox_x2 > 0 ||
                        selectedVehicle.bbox_y2 > 0;
                      return hasBBox
                        ? `(${selectedVehicle.bbox_x1}, ${selectedVehicle.bbox_y1}) → (${selectedVehicle.bbox_x2}, ${selectedVehicle.bbox_y2})`
                        : "Tidak tersedia";
                    })()}
                  </p>
                </div>
              </div>

              <p className="rounded-lg border border-slate-200/60 dark:border-[#26261e] bg-slate-50/40 dark:bg-[#13130e]/40 px-3 py-2 text-xs leading-relaxed text-[#64748b] dark:text-[#94a3b8]">
                {generateAutoDescription(selectedVehicle)}
              </p>
              <div className="pt-3 border-t border-[#e2e8f0] dark:border-[#2e2e25] flex flex-col gap-2">
                {selectedVehicle.vehicle_id && (
                  <button
                    onClick={() => setHistoryVehicleId(selectedVehicle.vehicle_id!)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-md px-4 py-2.5 text-sm font-medium transition-colors bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-900/50"
                  >
                    <History className="h-4 w-4" />
                    Lihat Riwayat Kendaraan (Masuk–Keluar)
                  </button>
                )}
                <button
                  onClick={() =>
                    mutationToggleFalsePositive.mutate({
                      id: selectedVehicle.id,
                      value: !selectedVehicle.is_false_positive,
                    })
                  }
                  disabled={mutationToggleFalsePositive.isPending}
                  className={`inline-flex w-full items-center justify-center gap-2 rounded-md px-4 py-2.5 text-sm font-medium transition-colors ${
                    selectedVehicle.is_false_positive
                      ? "bg-[#f1f5f9] dark:bg-[#13130e] text-[#64748b] dark:text-[#94a3b8] hover:bg-[#e2e8f0] dark:hover:bg-[#22221a]"
                      : "bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/30 border border-red-200 dark:border-red-900/50"
                  }`}
                >
                  {mutationToggleFalsePositive.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : selectedVehicle.is_false_positive ? (
                    <RotateCcw className="h-4 w-4" />
                  ) : (
                    <Flag className="h-4 w-4" />
                  )}
                  {selectedVehicle.is_false_positive
                    ? "Batalkan tanda deteksi salah"
                    : "Tandai sebagai deteksi salah"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================== */}
      {/* MODAL ZOOM FULLSCREEN - DILUAR MODAL UTAMA */}
      {/* ========================================================== */}
      {zoomImage && (
        <div
          className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/85 backdrop-blur-sm"
          onClick={() => setZoomImage(null)}
        >
          <button
            onClick={() => setZoomImage(null)}
            aria-label="Tutup gambar"
            className="absolute top-5 right-5 z-10 rounded-full bg-white/10 p-3 text-white hover:bg-white/20 transition-colors"
          >
            <X className="h-6 w-6" />
          </button>
          <img
            src={`data:image/jpeg;base64,${zoomImage}`}
            alt="Zoom Kendaraan"
            className="max-h-[80vh] max-w-[80vw] object-contain p-6"
          />
          <p className="absolute bottom-5 left-1/2 -translate-x-1/2 text-xs text-white/70 font-mono">
            Klik di mana saja untuk menutup
          </p>
        </div>
      )}

      {historyVehicleId && (
        <VehicleHistoryModal
          vehicleId={historyVehicleId}
          onClose={() => setHistoryVehicleId(null)}
        />
      )}
    </main>
  );
}

// Pagination
function Pagination({
  page,
  totalPages,
  total,
  pageSize,
  onChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  onChange: (p: number) => void;
}) {
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const getPageNumbers = () => {
    const pages: (number | "ellipsis")[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (page > 3) pages.push("ellipsis");
      const start = Math.max(2, page - 1);
      const end = Math.min(totalPages - 1, page + 1);
      for (let i = start; i <= end; i++) pages.push(i);
      if (page < totalPages - 2) pages.push("ellipsis");
      pages.push(totalPages);
    }
    return pages;
  };
  const pageNumbers = getPageNumbers();
  return (
    <div className="mt-8 flex flex-col items-center gap-3">
      <p className="text-xs text-[#64748b] dark:text-[#94a3b8] font-mono">
        Menampilkan {from}–{to} dari {total} data
      </p>
      <div className="flex items-center gap-1">
        <button
          onClick={() => onChange(page - 1)}
          disabled={page === 1}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border bg-white dark:bg-[#1a1a14] border-[#e2e8f0] dark:border-[#2e2e25] text-[#64748b] dark:text-[#94a3b8] transition-colors hover:bg-[#f1f5f9] dark:hover:bg-[#13130e] disabled:opacity-40 disabled:cursor-not-allowed"
          aria-label="Halaman sebelumnya"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        {pageNumbers.map((p, idx) =>
          p === "ellipsis" ? (
            <span
              key={`ellipsis-${idx}`}
              className="px-1 text-xs text-[#64748b] dark:text-[#94a3b8]"
            >
              …
            </span>
          ) : (
            <button
              key={p}
              onClick={() => onChange(p)}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-md border text-xs font-medium font-mono transition-colors ${p === page ? "bg-[#4338ca] dark:bg-[#6366f1] text-white dark:text-[#0f172a] border-[#4338ca] dark:border-[#6366f1]" : "bg-white dark:bg-[#1a1a14] border-[#e2e8f0] dark:border-[#2e2e25] text-[#0f172a] dark:text-[#e2e8f0] hover:bg-[#f1f5f9] dark:hover:bg-[#13130e]"}`}
            >
              {p}
            </button>
          ),
        )}
        <button
          onClick={() => onChange(page + 1)}
          disabled={page === totalPages}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border bg-white dark:bg-[#1a1a14] border-[#e2e8f0] dark:border-[#2e2e25] text-[#64748b] dark:text-[#94a3b8] transition-colors hover:bg-[#f1f5f9] dark:hover:bg-[#13130e] disabled:opacity-40 disabled:cursor-not-allowed"
          aria-label="Halaman berikutnya"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
