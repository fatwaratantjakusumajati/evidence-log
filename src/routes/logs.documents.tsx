import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type FormEvent,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  ImagePlus,
  Inbox,
  Loader2,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Tag,
  Trash2,
  Truck,
  Upload,
  X,
} from "lucide-react";
import { API_BASE_URL } from "@/lib/api-config";
import { authFetch, downloadFile } from "@/lib/auth";
import { arucoMatrix, arucoSvg, ARUCO_POOL_MAX } from "@/lib/aruco";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

// ============================================================================
// Tipe & helper
// ============================================================================

type KV = { label: string; nilai: unknown };
type Tabel = { nama: string | null; kolom: string[]; baris: unknown[][] };

type DocumentRow = {
  id: number;
  jenis_dokumen: string;
  tipe?: string | null;
  judul: string | null;
  ringkasan: KV[];
  file_name: string | null;
  po_number: string | null;
  ekspedisi: string | null;
  tanggal_kedatangan: string | null; // "YYYY-MM-DD"
  pallet_ids: number[];
  pallet_bersama?: number[];
  created_at: string;
};

type PalletRow = {
  id: number;
  pallet_no: number;
  aruco_id: number;
  status: "ACTIVE" | "RELEASED";
  sticker_removed: boolean;
  milik_sendiri?: boolean;
  po_lain?: string[];
};

type PalletAktif = { id: number; aruco_id: number; po_list: string[] };

type DocumentDetail = DocumentRow & {
  informasi: KV[];
  tabel: Tabel[];
  catatan: string | null;
  duplicate_of: number | null;
  pallets: PalletRow[];
};

const PAGE_SIZE = 20;
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** "2026-11-27" -> "27 Nov 2026" (tanpa konversi zona waktu) */
function formatTanggal(ymd: string | null | undefined) {
  const m = ymd?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return "-";
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Tanggal lokal hari ini, format "YYYY-MM-DD" (default input tanggal) */
function todayLocalYmd() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Selisih hari kalender (target - today) dari string "YYYY-MM-DD". */
function getArrivalMeta(tgl: string | null | undefined, todayYmd: string) {
  if (!tgl) return null;
  const parseUtc = (s: string) => {
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  };
  const a = parseUtc(tgl);
  const b = parseUtc(todayYmd);
  if (a === null || b === null) return null;
  const diff = Math.round((a - b) / 86400000);
  if (diff === 0) return { label: "Hari ini", tone: "today" as const };
  if (diff === 1) return { label: "Besok", tone: "soon" as const };
  if (diff > 1 && diff <= 7) return { label: `${diff} hr lagi`, tone: "upcoming" as const };
  if (diff > 7) return { label: null, tone: "upcoming" as const };
  return { label: `Lewat ${Math.abs(diff)} hr`, tone: "past" as const };
}

function ArrivalDateCell({ tgl, todayYmd }: { tgl: string | null | undefined; todayYmd: string }) {
  if (!tgl) return <span className="text-slate-400">-</span>;
  const meta = getArrivalMeta(tgl, todayYmd);
  const badgeCls =
    meta?.tone === "today"
      ? "border-indigo-200 bg-indigo-50 text-[#4338ca] dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-[#818cf8]"
      : meta?.tone === "soon"
        ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300"
        : meta?.tone === "past"
          ? "border-slate-200 bg-slate-100 text-slate-500 dark:border-[#2e2e25] dark:bg-[#13130e] dark:text-slate-400"
          : "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-300";

  return (
    <div className="inline-flex items-center gap-2">
      <span
        className={`font-mono text-xs ${
          meta?.tone === "today"
            ? "font-semibold text-[#4338ca] dark:text-[#818cf8]"
            : meta?.tone === "past"
              ? "text-slate-400 dark:text-slate-500"
              : "font-medium text-slate-700 dark:text-slate-200"
        }`}
      >
        {formatTanggal(tgl)}
      </span>
      {meta?.label && (
        <span className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${badgeCls}`}>
          {meta.label}
        </span>
      )}
    </div>
  );
}

function formatValue(v: unknown) {
  if (v === null || v === undefined || v === "") return "-";
  if (typeof v === "number") return v.toLocaleString("id-ID");
  return String(v);
}

/** Pembuat label "Pallet 1/3" / "Pallet gabungan" untuk daftar id marker. */
function palletLabeler(ids: number[], bersama: number[] = []) {
  const tunggal = ids.filter((id) => !bersama.includes(id));
  return (id: number) =>
    bersama.includes(id) ? "Pallet gabungan" : `Pallet ${tunggal.indexOf(id) + 1}/${tunggal.length}`;
}

/** Ambil pesan error dari respons API. */
async function readError(res: Response, fallback?: string) {
  const err = await res.json().catch(() => null);
  return (err?.error as string | undefined) || fallback || `Server merespons status ${res.status}`;
}

// ============================================================================
// Komponen UI bersama
// ============================================================================

const inputCls =
  "w-full rounded-md border border-slate-200 dark:border-[#2e2e25] bg-white dark:bg-[#13130e] px-3 py-2 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#4338ca]/40";

const cardCls =
  "rounded-xl border border-slate-200 dark:border-[#2e2e25] bg-white dark:bg-[#1a1a14]";

const borderCls = "border-slate-200 dark:border-[#2e2e25]";

const buttonVariants = {
  primary:
    "inline-flex items-center justify-center gap-2 rounded-md bg-[#4338ca] px-4 py-2 text-sm font-medium text-white hover:bg-[#3730a3] disabled:opacity-50 transition-colors",
  outline:
    "inline-flex items-center justify-center gap-2 rounded-md border border-slate-200 dark:border-[#2e2e25] px-4 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#22221a] disabled:opacity-50 transition-colors",
  icon: "inline-flex items-center justify-center rounded-md p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#22221a] disabled:opacity-50 transition-colors",
  small:
    "inline-flex items-center justify-center gap-2 rounded-md bg-[#4338ca] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#3730a3] disabled:opacity-50 transition-colors",
} as const;

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof buttonVariants;
  loading?: boolean;
};

function Button({
  variant = "outline",
  loading,
  disabled,
  className = "",
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      disabled={disabled || loading}
      className={`${buttonVariants[variant]} ${className}`}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

function Modal({
  onClose,
  locked = false,
  size = "max-w-lg",
  z = "z-50",
  children,
}: {
  onClose: () => void;
  locked?: boolean;
  size?: string;
  z?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`fixed inset-0 ${z} flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm`}
      onClick={() => !locked && onClose()}
    >
      <div
        className={`relative flex max-h-[90vh] w-full ${size} flex-col overflow-hidden rounded-lg bg-white dark:bg-[#1a1a14] shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          disabled={locked}
          aria-label="Tutup"
          className="absolute right-3 top-3 z-10 rounded-full p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-[#22221a] disabled:opacity-40"
        >
          <X className="h-5 w-5" />
        </button>
        <div className="space-y-4 overflow-y-auto p-6">{children}</div>
      </div>
    </div>
  );
}

function Field({
  label,
  hint,
  required,
  children,
}: {
  label: string;
  hint?: ReactNode;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
        {label}
        {required && <span className="text-red-500"> *</span>}
      </span>
      {children}
      {hint && <span className="block text-xs text-slate-500 dark:text-slate-400">{hint}</span>}
    </label>
  );
}

function Collapsible({
  title,
  badge,
  children,
}: {
  title: string;
  badge?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`rounded-md border ${borderCls}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-sm font-medium text-slate-700 dark:text-slate-200"
      >
        <span>
          {title}
          {badge && (
            <span className="ml-2 text-xs font-normal text-[#4338ca] dark:text-[#818cf8]">
              {badge}
            </span>
          )}
        </span>
        <span className="text-xs text-slate-500">{open ? "Tutup" : "Pilih"}</span>
      </button>
      {open && <div className={`border-t p-2 ${borderCls}`}>{children}</div>}
    </div>
  );
}

function TypeBadge({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-[#22221a] text-slate-600 dark:text-slate-300 px-2.5 py-1 text-xs font-medium">
      <Tag className="h-3 w-3" /> {children}
    </span>
  );
}

function TipeBadge({ tipe }: { tipe?: string | null }) {
  if (tipe === "Lokal") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-[#4338ca] dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-[#818cf8]">
        Lokal
      </span>
    );
  }
  if (tipe === "Non Lokal") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/35 dark:text-amber-300">
        Non Lokal
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-dashed border-slate-200 px-2.5 py-1 text-[11px] font-mono text-slate-400 dark:border-[#2e2e25] dark:text-slate-500">
      Belum diset
    </span>
  );
}

/** Daftar pasangan label : nilai (dipakai untuk informasi & ringkasan dokumen). */
function KeyValueList({
  items,
  strong = false,
  className = "",
}: {
  items: { label: string; value: ReactNode }[];
  strong?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`rounded-lg border divide-y divide-slate-100 dark:divide-[#22221a] ${borderCls} ${className}`}
    >
      {items.map((e, i) => (
        <div key={i} className="flex justify-between gap-4 px-4 py-2 text-sm">
          <span className="text-slate-500 dark:text-slate-400">{e.label}</span>
          <span
            className={`text-right font-mono text-slate-800 dark:text-slate-100 ${
              strong ? "font-semibold" : "font-medium"
            }`}
          >
            {e.value}
          </span>
        </div>
      ))}
    </div>
  );
}

// ============================================================================
// Marker ArUco, cetak, dan gabung pallet
// ============================================================================

/* ------------------------------ marker & cetak ------------------------------ */

function ArucoMarker({ id, size = 96 }: { id: number; size?: number }) {
  const m = arucoMatrix(id);
  if (!m) return null;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 7 7"
      shapeRendering="crispEdges"
      className="rounded-sm bg-white"
      role="img"
      aria-label={`Marker ArUco ID ${id}`}
    >
      <rect width="7" height="7" fill="#fff" />
      {m.flatMap((row, r) =>
        row.map((white, c) =>
          white ? null : <rect key={`${r}-${c}`} x={c + 0.5} y={r + 0.5} width="1" height="1" />,
        ),
      )}
    </svg>
  );
}

type PrintItem = { id: number; label: string };

const PRINT_SIZE_CM = 20.8;

function printAruco(opts: { items: PrintItem[]; po?: string | null; sizeCm?: number }) {
  const { items, po, sizeCm = PRINT_SIZE_CM } = opts;
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const poSize = (cm: number, text: string) => {
    const maxW = Math.min(cm * 1.15, 19);
    return Math.max(Math.min(cm * 0.09, 1.5, maxW / (text.length * 0.62)), 0.35).toFixed(2);
  };
  const page = (it: PrintItem) => `
    <div class="single">
      <div class="cell">
        ${arucoSvg(it.id, `${sizeCm}cm`)}
        ${po ? `<div class="po" style="font-size:${poSize(sizeCm, po)}cm">${esc(po)}</div>` : ""}
        <div class="lbl">${esc(it.label)} · ID ${it.id}</div>
      </div>
    </div>`;

  const w = window.open("", "_blank");
  if (!w) {
    toast.error("Pop-up diblokir browser. Izinkan pop-up lalu coba lagi.");
    return;
  }
  w.document.write(`<!doctype html><html><head><meta charset="utf-8">
<title>ArUco ${esc(po || "")}</title>
<style>
  @page { size: A4; margin: 0 }
  * { box-sizing: border-box }
  body { margin: 0; font-family: Arial, Helvetica, sans-serif; background: #fff; color: #000 }
  .cell { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center }
  .po { margin-top: .3cm; color: #000; font-family: monospace; font-weight: 700; white-space: nowrap }
  .lbl { margin-top: .2cm; color: #000; font-family: monospace; font-weight: 700; font-size: .7cm }
  .single { width: 210mm; height: 296mm; display: flex; align-items: center; justify-content: center }
  .single:not(:last-child) { break-after: page }
</style></head><body>${items.map(page).join("")}
<script>window.onload=function(){setTimeout(function(){window.print()},200)}</script>
</body></html>`);
  w.document.close();
}

/** Cetak semua marker milik satu dokumen dari data daftar (pallet_ids + pallet_bersama). */
function printDocumentMarkers(doc: {
  po_number: string | null;
  pallet_ids: number[];
  pallet_bersama?: number[];
}) {
  const label = palletLabeler(doc.pallet_ids, doc.pallet_bersama);
  printAruco({
    po: doc.po_number,
    items: doc.pallet_ids.map((id) => ({ id, label: label(id) })),
  });
}

/* ------------------------------ badge di tabel ------------------------------ */

const Dash = () => <span className="text-slate-400">-</span>;

function PoBadge({ po }: { po: string | null }) {
  if (!po) {
    return (
      <span className="inline-flex items-center rounded-md border border-dashed border-slate-200 px-2 py-0.5 text-[11px] font-mono text-slate-400 dark:border-[#2e2e25] dark:text-slate-500">
        Belum ada PO
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-semibold text-slate-800 dark:border-[#2e2e25] dark:bg-[#13130e] dark:text-slate-100">
      {po}
    </span>
  );
}

function ArucoBadge({ ids, bersama }: { ids: number[] | null; bersama?: number[] }) {
  if (!ids || ids.length === 0) return <Dash />;
  const nBersama = bersama?.length ?? 0;
  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200/80 bg-emerald-50/70 px-2 py-0.5 font-mono text-xs font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
        <QrCode className="h-3 w-3 shrink-0" />
        <span>
          {ids.length} pallet · #{ids.slice(0, 3).join(", #")}
          {ids.length > 3 ? ` +${ids.length - 3}` : ""}
        </span>
      </span>
      {nBersama > 0 && (
        <span
          className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300"
          title={`ID ${bersama!.join(", ")} dipakai bersama PO lain`}
        >
          {nBersama} gabung
        </span>
      )}
    </div>
  );
}

/* ------------------------------ pilih pallet untuk digabung ------------------------------ */

function usePalletAktif() {
  return useQuery({
    queryKey: ["documents_pallets_aktif"],
    queryFn: async () => {
      const res = await authFetch(`${API_BASE_URL}/api/documents/pallets/aktif`);
      if (!res.ok) throw new Error(`status ${res.status}`);
      return res.json() as Promise<PalletAktif[]>;
    },
  });
}

function PalletChecklist({
  pallets,
  selected,
  onChange,
  emptyText,
  loading,
}: {
  pallets: PalletAktif[];
  selected: number[];
  onChange: (ids: number[]) => void;
  emptyText: string;
  loading?: boolean;
}) {
  if (loading) return <p className="px-1 py-2 text-xs text-slate-500">Memuat…</p>;
  if (pallets.length === 0) return <p className="px-1 py-2 text-xs text-slate-500">{emptyText}</p>;
  return (
    <div className="max-h-44 space-y-1 overflow-y-auto">
      {pallets.map((p) => (
        <label
          key={p.id}
          className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 text-xs hover:bg-slate-50 dark:hover:bg-[#22221a]"
        >
          <input
            type="checkbox"
            checked={selected.includes(p.id)}
            onChange={(e) =>
              onChange(e.target.checked ? [...selected, p.id] : selected.filter((x) => x !== p.id))
            }
            className="mt-0.5"
          />
          <span className="font-mono text-slate-700 dark:text-slate-200">
            ID {p.aruco_id}
            <span className="text-slate-500 dark:text-slate-400">
              {" "}
              · {p.po_list.length ? p.po_list.join(", ") : "belum ada PO"}
            </span>
          </span>
        </label>
      ))}
    </div>
  );
}

function GabungPicker({
  docId,
  pallets,
  onChanged,
}: {
  docId: number;
  pallets: PalletRow[];
  onChanged: () => void;
}) {
  const [pilih, setPilih] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const { data: palletAktif = [], isLoading } = usePalletAktif();

  const tersedia = useMemo(() => {
    const sudah = new Set(pallets.map((p) => p.id));
    return palletAktif.filter((p) => !sudah.has(p.id));
  }, [palletAktif, pallets]);

  const simpan = async () => {
    if (!pilih.length) return;
    setSaving(true);
    try {
      const res = await authFetch(`${API_BASE_URL}/api/documents/${docId}/gabung`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pallet_ids: pilih }),
      });
      if (!res.ok) throw new Error(await readError(res));
      toast.success("PO digabung ke pallet.");
      setPilih([]);
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal menggabungkan.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Collapsible title="Gabung ke pallet yang sudah ada">
      <div className="space-y-2">
        <PalletChecklist
          pallets={tersedia}
          selected={pilih}
          onChange={setPilih}
          loading={isLoading}
          emptyText="Tidak ada pallet aktif lain yang bisa digabung."
        />
        <div className="flex justify-end">
          <Button variant="small" onClick={simpan} disabled={!pilih.length} loading={saving}>
            Gabungkan{pilih.length ? ` (${pilih.length})` : ""}
          </Button>
        </div>
      </div>
    </Collapsible>
  );
}

/* ------------------------------ kartu marker di detail dokumen ------------------------------ */

function ArucoCard({
  po,
  docId,
  pallets,
  bolehGabung,
  onChanged,
}: {
  po: string | null;
  docId: number;
  pallets: PalletRow[];
  bolehGabung: boolean;
  onChanged: () => void;
}) {
  const aktif = pallets.filter((p) => p.status === "ACTIVE");
  const menunggu = pallets.filter((p) => p.status === "RELEASED" && !p.sticker_removed);
  const gabungan = (p: PalletRow) => p.milik_sendiri === false || (p.po_lain?.length ?? 0) > 0;
  const labelOf = palletLabeler(
    aktif.map((p) => p.aruco_id),
    aktif.filter(gabungan).map((p) => p.aruco_id),
  );
  const items: PrintItem[] = aktif.map((p) => ({ id: p.aruco_id, label: labelOf(p.aruco_id) }));

  const lepasGabungan = async (p: PalletRow) => {
    const sisa = p.po_lain?.join(", ") || "PO lain";
    if (!confirm(`Keluarkan PO ini dari pallet ID ${p.aruco_id}? Pallet tetap ada untuk ${sisa}.`))
      return;
    const res = await authFetch(`${API_BASE_URL}/api/documents/${docId}/gabung/${p.id}`, {
      method: "DELETE",
    });
    if (!res.ok) return void toast.error(await readError(res, "Gagal melepas gabungan."));
    toast.success("Gabungan dilepas.");
    onChanged();
  };

  const stikerDicopot = async (palletId: number) => {
    const res = await authFetch(
      `${API_BASE_URL}/api/documents/pallets/${palletId}/sticker-removed`,
      { method: "POST" },
    );
    if (!res.ok) return void toast.error("Gagal memperbarui status stiker.");
    toast.success("Nomor marker kembali tersedia.");
    onChanged();
  };

  const gabungPicker = bolehGabung && (
    <GabungPicker docId={docId} pallets={pallets} onChanged={onChanged} />
  );

  if (aktif.length === 0) {
    return (
      <div
        className={`space-y-3 rounded-lg border border-dashed p-4 text-sm text-slate-500 dark:text-slate-400 ${borderCls}`}
      >
        <div className="flex items-center gap-2">
          <QrCode className="h-4 w-4" />
          {po
            ? `Nomor PO ${po} terdeteksi, marker ArUco belum dibuat.`
            : "Dokumen ini bukan PO (atau nomor PO tidak terbaca), jadi belum punya marker ArUco."}
        </div>
        {gabungPicker}
      </div>
    );
  }

  return (
    <div className={`space-y-3 rounded-lg border p-4 ${borderCls}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Nomor PO · {aktif.length} pallet
          </p>
          <p className="break-all font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
            {po || "-"}
          </p>
        </div>
        <Button variant="small" onClick={() => printAruco({ items, po })}>
          <Printer className="h-3.5 w-3.5" /> Cetak semua ({items.length} halaman)
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {aktif.map((p, i) => (
          <div
            key={p.id}
            className={`flex flex-col items-center gap-1.5 rounded-md border p-2 ${borderCls}`}
          >
            <ArucoMarker id={p.aruco_id} size={72} />
            <p className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
              {items[i].label} · ID {p.aruco_id}
            </p>
            {p.po_lain && p.po_lain.length > 0 && (
              <>
                <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
                  Digabung dengan {p.po_lain.join(", ")}
                </p>
                <button
                  type="button"
                  onClick={() => lepasGabungan(p)}
                  className="text-[11px] text-red-600 hover:underline dark:text-red-400"
                >
                  Lepas gabungan
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => printAruco({ items: [items[i]], po })}
              className="inline-flex items-center gap-1 text-[11px] text-[#4338ca] hover:underline dark:text-[#818cf8]"
            >
              <Printer className="h-3 w-3" /> Cetak
            </button>
          </div>
        ))}
      </div>

      {menunggu.length > 0 && (
        <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3 dark:border-amber-900/50 dark:bg-amber-950/20">
          <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
            Marker dilepas, stiker belum dikonfirmasi dicopot:
          </p>
          {menunggu.map((p) => (
            <div key={p.id} className="flex items-center justify-between text-xs">
              <span className="font-mono text-slate-700 dark:text-slate-200">
                Pallet {p.pallet_no} · ID {p.aruco_id}
              </span>
              <button
                type="button"
                onClick={() => stikerDicopot(p.id)}
                className="rounded border border-amber-300 px-2 py-0.5 text-amber-800 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900/30"
              >
                Stiker sudah dicopot
              </button>
            </div>
          ))}
        </div>
      )}

      {gabungPicker}
    </div>
  );
}

// ============================================================================
// Modal Edit PO
// ============================================================================

function EditPoModal({
  detail,
  onClose,
  onSaved,
}: {
  detail: DocumentDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const aktif = (detail.pallets ?? []).filter(
    (p) => p.status === "ACTIVE" && p.milik_sendiri !== false,
  );
  const [po, setPo] = useState(detail.po_number ?? "");
  const [tipe, setTipe] = useState<string>(detail.tipe ?? "");
  const [jumlah, setJumlah] = useState(String(aktif.length));
  const [ekspedisi, setEkspedisi] = useState(detail.ekspedisi ?? "");
  const [tanggal, setTanggal] = useState(detail.tanggal_kedatangan ?? "");
  const [saving, setSaving] = useState(false);

  const n = Number(jumlah);
  const valid =
    po.trim() !== "" &&
    Number.isInteger(n) &&
    (n === aktif.length || (n >= 1 && n <= ARUCO_POOL_MAX));
  const selisih = n - aktif.length;

  const save = async () => {
    if (selisih < 0) {
      const lepas = aktif
        .slice(n)
        .map((p) => `Pallet ${p.pallet_no} (ID ${p.aruco_id})`)
        .join(", ");
      if (!confirm(`Marker ini akan dilepas: ${lepas}.\nCopot stikernya dari pallet fisik. Lanjut?`))
        return;
    }
    setSaving(true);
    try {
      const res = await authFetch(`${API_BASE_URL}/api/documents/${detail.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          po_number: po.trim(),
          tipe,
          ekspedisi: ekspedisi.trim(),
          tanggal_kedatangan: tanggal,
          ...(selisih !== 0 && { jumlah_pallet: n }),
        }),
      });
      if (!res.ok) throw new Error(await readError(res));
      toast.success("Data PO diperbarui.");
      onSaved();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal onClose={onClose} locked={saving} size="max-w-md" z="z-[60]">
      <h2 className="font-space text-lg font-bold text-slate-900 dark:text-slate-100">
        {detail.po_number ? "Edit PO" : "Isi nomor PO"}
      </h2>
      {!detail.po_number && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Nomor PO tidak terbaca otomatis. Isi nomornya sesuai dokumen. Untuk menggabung ke pallet
          yang sudah ada, gunakan kartu marker setelah nomor tersimpan.
        </p>
      )}

      <Field label="Nomor PO" required>
        <input value={po} onChange={(e) => setPo(e.target.value)} className={`${inputCls} font-mono`} />
      </Field>

      <div className="space-y-1">
        <span className="text-sm font-medium text-slate-700 dark:text-slate-200">Jenis</span>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Jenis">
          {(["Lokal", "Non Lokal"] as const).map((opt) => (
            <button
              key={opt}
              type="button"
              role="radio"
              aria-checked={tipe === opt}
              onClick={() => setTipe(tipe === opt ? "" : opt)}
              className={`rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                tipe === opt
                  ? "border-[#4338ca] bg-indigo-50 text-[#4338ca] dark:bg-indigo-500/10 dark:text-indigo-300"
                  : "border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-[#2e2e25] dark:text-slate-200 dark:hover:bg-[#22221a]/50"
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Ekspedisi">
          <input
            value={ekspedisi}
            maxLength={100}
            onChange={(e) => setEkspedisi(e.target.value)}
            placeholder="mis. SINDO"
            className={inputCls}
          />
        </Field>
        <Field label="Tanggal kedatangan">
          <input type="date" value={tanggal} onChange={(e) => setTanggal(e.target.value)} className={inputCls} />
        </Field>
      </div>

      <Field
        label="Jumlah pallet"
        hint={
          valid && selisih > 0 ? (
            `Akan dibuat ${selisih} marker baru (cetak dari kartu marker).`
          ) : valid && selisih < 0 ? (
            <span className="text-amber-700 dark:text-amber-400">
              {-selisih} marker akan dilepas. Stikernya harus dicopot dari pallet.
            </span>
          ) : undefined
        }
      >
        <input
          type="number"
          min={0}
          max={ARUCO_POOL_MAX}
          value={jumlah}
          onChange={(e) => setJumlah(e.target.value)}
          className={`${inputCls} font-mono`}
        />
      </Field>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Perubahan di sini tidak otomatis mengubah baris di Google Sheet.
      </p>

      <div className="flex justify-end gap-2">
        <Button onClick={onClose} disabled={saving}>
          Batal
        </Button>
        <Button variant="primary" onClick={save} disabled={!valid} loading={saving}>
          Simpan
        </Button>
      </div>
    </Modal>
  );
}

// ============================================================================
// Modal Upload Dokumen
// ============================================================================

function UploadModal({
  initialMode = "upload",
  onClose,
  onDone,
  onManualCreated,
}: {
  initialMode?: "upload" | "manual";
  onClose: () => void;
  onDone: () => void;
  onManualCreated: (id: number) => void;
}) {
  const [mode, setMode] = useState<"upload" | "manual">(initialMode);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const [poNumber, setPoNumber] = useState("");
  const [judul, setJudul] = useState("");
  const [catatan, setCatatan] = useState("");
  const [supplier, setSupplier] = useState("");
  const [item, setItem] = useState("");
  const [qty, setQty] = useState("");
  const [uom, setUom] = useState("");
  const [tipe, setTipe] = useState<"" | "Lokal" | "Non Lokal">("");
  const [ekspedisi, setEkspedisi] = useState("");
  const [tanggal, setTanggal] = useState(todayLocalYmd);
  const [jumlahPallet, setJumlahPallet] = useState("");
  const [gabung, setGabung] = useState<number[]>([]);

  const { data: palletAktif = [] } = usePalletAktif();
  const { data: poolInfo } = useQuery({
    queryKey: ["documents_pool"],
    queryFn: async () => {
      const res = await authFetch(`${API_BASE_URL}/api/documents/pool`);
      if (!res.ok) throw new Error(`status ${res.status}`);
      return res.json() as Promise<{ total: number; terpakai: number; sisa: number }>;
    },
  });

  const nPallet = jumlahPallet.trim() === "" ? 0 : Number(jumlahPallet);
  const melebihiSisa = !!poolInfo && nPallet > poolInfo.sisa;
  const validPallet =
    Number.isInteger(nPallet) &&
    nPallet >= 0 &&
    nPallet <= ARUCO_POOL_MAX &&
    !melebihiSisa &&
    (mode === "manual" || nPallet + gabung.length >= 1);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const pick = (f: File | null | undefined) => {
    if (!f) return;
    if (!["image/jpeg", "image/png", "application/pdf"].includes(f.type))
      return void toast.error("Format harus JPG, PNG, atau PDF.");
    if (f.size > MAX_UPLOAD_BYTES) return void toast.error("Ukuran file maksimal 8 MB.");
    setFile(f);
    // PDF tidak bisa ditampilkan lewat <img>, jadi tanpa preview gambar
    setPreview(f.type.startsWith("image/") ? URL.createObjectURL(f) : null);
  };

  const canSubmit =
    mode === "upload"
      ? Boolean(file && validPallet && tanggal && tipe)
      : Boolean(poNumber.trim() && validPallet);

  const submit = async () => {
    if (!canSubmit) return;
    setUploading(true);
    try {
      if (mode === "manual") {
        const res = await authFetch(`${API_BASE_URL}/api/documents/manual`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            po_number: poNumber.trim(),
            judul: judul.trim() || undefined,
            catatan: catatan.trim() || undefined,
            tipe,
            ekspedisi: ekspedisi.trim() || undefined,
            tanggal_kedatangan: tanggal,
            jumlah_pallet: nPallet,
            gabung_ke: gabung,
            supplier: supplier.trim() || undefined,
            item: item.trim() || undefined,
            qty: qty.trim() || undefined,
            uom: uom.trim() || undefined,
          }),
        });
        if (!res.ok) throw new Error(await readError(res));
        const created = (await res.json()) as { id: number };
        toast.success("Dokumen manual tersimpan.");
        onManualCreated(created.id);
        onClose();
        return;
      }

      if (!file) return;
      const body = new FormData();
      body.append("file", file);
      body.append("tipe", tipe);
      body.append("jumlah_pallet", String(nPallet));
      if (gabung.length) body.append("gabung_ke", gabung.join(","));
      if (ekspedisi.trim()) body.append("ekspedisi", ekspedisi.trim());
      body.append("tanggal_kedatangan", tanggal);

      const res = await authFetch(`${API_BASE_URL}/api/documents/upload`, { method: "POST", body });
      if (!res.ok) throw new Error(await readError(res));
      toast.success("File diterima. Sedang diproses, daftar akan ter-update otomatis.");
      onDone();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal menyimpan data.");
    } finally {
      setUploading(false);
    }
  };

  const extraFilledCount = [supplier, item, qty, uom, catatan].filter((v) => v.trim() !== "").length;

  return (
    <Modal onClose={onClose} locked={uploading} size="max-w-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 pr-8">
        <div>
          <h2 className="font-space text-lg font-bold text-slate-900 dark:text-slate-100">
            {mode === "manual" ? "Input Dokumen Manual" : "Upload Dokumen"}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {mode === "manual"
              ? "Isi data PO langsung tanpa upload file."
              : "Upload JPG, PNG, atau PDF (maks. 8 MB) untuk diproses OCR."}
          </p>
        </div>
        {poolInfo && (
          <span
            className={`rounded-full border px-2.5 py-1 font-mono text-[11px] font-medium ${
              melebihiSisa
                ? "border-red-200 bg-red-50 text-red-600 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-400"
                : "border-slate-200 bg-slate-50 text-slate-600 dark:border-[#2e2e25] dark:bg-[#13130e] dark:text-slate-300"
            }`}
          >
            Slot ArUco: {poolInfo.sisa}/{poolInfo.total}
          </span>
        )}
      </div>

      <div
        className={`grid grid-cols-2 gap-1 rounded-lg border p-1 bg-slate-50 dark:bg-[#13130e] ${borderCls}`}
        role="tablist"
        aria-label="Metode input dokumen"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "upload"}
          onClick={() => setMode("upload")}
          disabled={uploading}
          className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
            mode === "upload"
              ? "bg-white text-[#4338ca] shadow-sm dark:bg-[#1a1a14] dark:text-[#818cf8]"
              : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          <Upload className="h-3.5 w-3.5" /> Upload File (OCR)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "manual"}
          onClick={() => setMode("manual")}
          disabled={uploading}
          className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
            mode === "manual"
              ? "bg-white text-[#4338ca] shadow-sm dark:bg-[#1a1a14] dark:text-[#818cf8]"
              : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          <Plus className="h-3.5 w-3.5" /> Input Manual
        </button>
      </div>

      {mode === "upload" ? (
        <div>
          <div
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              pick(e.dataTransfer.files?.[0]);
            }}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-4 text-center transition-colors ${
              dragOver
                ? "border-[#4338ca] bg-indigo-50 dark:bg-indigo-500/10"
                : "border-slate-300 hover:bg-slate-50 dark:border-[#2e2e25] dark:hover:bg-[#22221a]/50"
            }`}
          >
            {preview ? (
              <img src={preview} alt="Preview" className="max-h-40 rounded-md object-contain" />
            ) : file ? (
              <div className="flex items-center gap-2.5">
                <FileText className="h-6 w-6 text-[#4338ca] dark:text-[#818cf8]" strokeWidth={1.5} />
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  {file.name} ({(file.size / 1024).toFixed(0)} KB)
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 py-1">
                <ImagePlus className="h-6 w-6 text-slate-400" strokeWidth={1.5} />
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  Klik atau seret file ke sini (JPG, PNG, PDF)
                </span>
              </div>
            )}
            <input
              ref={inputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
              className="hidden"
              onChange={(e) => pick(e.target.files?.[0])}
            />
          </div>
          {file && preview && (
            <p className="mt-1 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {file.name} · {(file.size / 1024).toFixed(0)} KB (klik kotak untuk mengganti)
            </p>
          )}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nomor PO" required>
            <input
              value={poNumber}
              onChange={(e) => setPoNumber(e.target.value)}
              placeholder="mis. 202612-PO-1234"
              className={`${inputCls} font-mono`}
            />
          </Field>
          <Field label="Judul / Keterangan">
            <input
              value={judul}
              onChange={(e) => setJudul(e.target.value)}
              placeholder="Opsional (default: No. PO)"
              className={inputCls}
            />
          </Field>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
            Jenis{mode === "upload" && <span className="text-red-500"> *</span>}
          </span>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Jenis">
            {(["Lokal", "Non Lokal"] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                role="radio"
                aria-checked={tipe === opt}
                onClick={() => setTipe(mode === "manual" && tipe === opt ? "" : opt)}
                className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                  tipe === opt
                    ? "border-[#4338ca] bg-indigo-50 text-[#4338ca] dark:bg-indigo-500/10 dark:text-indigo-300"
                    : "border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-[#2e2e25] dark:text-slate-200 dark:hover:bg-[#22221a]/50"
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>

        <Field label="Tanggal kedatangan" required={mode === "upload"}>
          <input
            type="date"
            value={tanggal}
            onChange={(e) => setTanggal(e.target.value)}
            className={inputCls}
          />
        </Field>

        <Field
          label="Jumlah pallet baru"
          required={mode === "upload" && gabung.length === 0}
          hint={melebihiSisa ? <span className="text-red-600 dark:text-red-400">Melebihi sisa slot</span> : undefined}
        >
          <input
            type="number"
            min={0}
            max={ARUCO_POOL_MAX}
            value={jumlahPallet}
            onChange={(e) => setJumlahPallet(e.target.value)}
            placeholder={gabung.length ? "0 (digabung)" : mode === "manual" ? "Opsional, mis. 2" : "mis. 5"}
            className={`${inputCls} font-mono`}
          />
        </Field>

        <Field label="Ekspedisi">
          <input
            value={ekspedisi}
            maxLength={100}
            onChange={(e) => setEkspedisi(e.target.value)}
            placeholder="Opsional, mis. SINDO"
            className={inputCls}
          />
        </Field>
      </div>

      <div className="space-y-2">
        {mode === "manual" && (
          <Collapsible
            title="Detail barang & catatan (opsional)"
            badge={extraFilledCount > 0 ? `${extraFilledCount} terisi` : undefined}
          >
            <div className="space-y-3 p-1">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Supplier">
                  <input
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                    placeholder="Nama supplier"
                    className={inputCls}
                  />
                </Field>
                <Field label="Item">
                  <input
                    value={item}
                    onChange={(e) => setItem(e.target.value)}
                    placeholder="Nama barang"
                    className={inputCls}
                  />
                </Field>
                <Field label="Qty">
                  <input
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                    placeholder="Jumlah"
                    className={`${inputCls} font-mono`}
                  />
                </Field>
                <Field label="UoM">
                  <input
                    value={uom}
                    onChange={(e) => setUom(e.target.value)}
                    placeholder="mis. PCS, BOX, KG"
                    className={inputCls}
                  />
                </Field>
              </div>
              <Field label="Catatan">
                <textarea
                  rows={2}
                  value={catatan}
                  onChange={(e) => setCatatan(e.target.value)}
                  placeholder="Catatan tambahan..."
                  className={inputCls}
                />
              </Field>
            </div>
          </Collapsible>
        )}

        <Collapsible
          title="Gabung ke pallet yang sudah ada (opsional)"
          badge={gabung.length > 0 ? `${gabung.length} dipilih` : undefined}
        >
          <PalletChecklist
            pallets={palletAktif}
            selected={gabung}
            onChange={setGabung}
            emptyText="Belum ada pallet aktif."
          />
        </Collapsible>
      </div>

      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-[#22221a]">
        <Button onClick={onClose} disabled={uploading}>
          Batal
        </Button>
        <Button
          variant="primary"
          onClick={submit}
          disabled={!canSubmit}
          loading={uploading}
        >
          {!uploading && (mode === "manual" ? <Plus className="h-4 w-4" /> : <Upload className="h-4 w-4" />)}
          {uploading
            ? "Menyimpan..."
            : mode === "manual"
              ? "Simpan"
              : "Kirim & Proses"}
        </Button>
      </div>
    </Modal>
  );
}

// ============================================================================
// Modal Detail Dokumen
// ============================================================================

function DetailModal({
  id,
  onClose,
  onChanged,
  onDownload,
}: {
  id: number;
  onClose: () => void;
  onChanged: () => void;
  onDownload: (doc: DocumentDetail) => void;
}) {
  const [editOpen, setEditOpen] = useState(false);

  const { data: detail, isLoading } = useQuery({
    queryKey: ["document_detail", id],
    queryFn: async () => {
      const res = await authFetch(`${API_BASE_URL}/api/documents/${id}`);
      if (!res.ok) throw new Error(`Server merespons status ${res.status}`);
      return res.json() as Promise<DocumentDetail>;
    },
  });

  return (
    <>
      <Modal onClose={onClose} size="max-w-3xl">
        {isLoading || !detail ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
          </div>
        ) : (
          <DetailBody
            detail={detail}
            onChanged={onChanged}
            onEdit={() => setEditOpen(true)}
            onDownload={() => onDownload(detail)}
          />
        )}
      </Modal>

      {editOpen && detail && (
        <EditPoModal detail={detail} onClose={() => setEditOpen(false)} onSaved={onChanged} />
      )}
    </>
  );
}

function DetailBody({
  detail,
  onChanged,
  onEdit,
  onDownload,
}: {
  detail: DocumentDetail;
  onChanged: () => void;
  onEdit: () => void;
  onDownload: () => void;
}) {
  return (
    <>
      <div className="pr-8">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <TipeBadge tipe={detail.tipe} />
          {detail.jenis_dokumen && <TypeBadge>{detail.jenis_dokumen}</TypeBadge>}
        </div>
        <h2 className="font-space text-xl font-bold text-slate-900 dark:text-slate-100">
          {detail.judul || detail.jenis_dokumen}
        </h2>
        <p className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400">
          Diarsipkan {formatDateTime(detail.created_at)}
        </p>
      </div>

      <KeyValueList
        items={[
          { label: "Ekspedisi", value: formatValue(detail.ekspedisi) },
          { label: "Tanggal kedatangan", value: formatTanggal(detail.tanggal_kedatangan) },
        ]}
      />

      {detail.duplicate_of && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-400">
          Nomor PO ini sudah ada (dokumen #{detail.duplicate_of}). Marker tidak dibuat untuk dokumen
          ini.
        </div>
      )}

      {(detail.po_number || detail.pallets?.length > 0) && (
        <ArucoCard
          po={detail.po_number}
          docId={detail.id}
          pallets={detail.pallets ?? []}
          bolehGabung={!!detail.po_number && !detail.duplicate_of}
          onChanged={onChanged}
        />
      )}

      {detail.informasi?.length > 0 && (
        <KeyValueList
          items={detail.informasi.map((e) => ({ label: e.label, value: formatValue(e.nilai) }))}
        />
      )}

      {detail.tabel?.map((t, ti) => (
        <div key={ti} className="space-y-2">
          {t.nama && (
            <p className="text-sm font-semibold italic text-[#4338ca] dark:text-[#818cf8]">
              {t.nama}
            </p>
          )}
          <div className={`overflow-x-auto rounded-lg border ${borderCls}`}>
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#305496] text-white">
                  {t.kolom.map((k, ki) => (
                    <th key={ki} className="whitespace-nowrap px-3 py-2 text-left font-medium">
                      {k}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {t.baris.map((row, ri) => (
                  <tr key={ri} className="border-t border-slate-100 dark:border-[#22221a]">
                    {row.map((cell, ci) => (
                      <td
                        key={ci}
                        className="whitespace-nowrap px-3 py-2 font-mono text-slate-700 dark:text-slate-200"
                      >
                        {formatValue(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {detail.ringkasan?.length > 0 && (
        <KeyValueList
          strong
          className="ml-auto max-w-xs"
          items={detail.ringkasan.map((e) => ({ label: e.label, value: formatValue(e.nilai) }))}
        />
      )}

      {detail.catatan && (
        <div className={`rounded-lg border bg-slate-50 p-3 dark:bg-[#13130e] ${borderCls}`}>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Catatan
          </p>
          <p className="whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">
            {detail.catatan}
          </p>
        </div>
      )}

      <div className={`flex justify-end gap-2 border-t pt-4 ${borderCls}`}>
        {!detail.duplicate_of && (
          <Button onClick={onEdit}>{detail.po_number ? "Edit PO" : "Isi nomor PO"}</Button>
        )}
        {detail.file_name && (
          <Button variant="primary" onClick={onDownload}>
            <Download className="h-4 w-4" /> Unduh Excel
          </Button>
        )}
      </div>
    </>
  );
}

// ============================================================================
// Halaman Arsip Dokumen
// ============================================================================

export const Route = createFileRoute("/logs/documents")({
  head: () => ({
    meta: [
      { title: "Dokumen · Arsip OCR" },
      {
        name: "description",
        content: "Daftar dokumen hasil OCR (invoice, PO, kwitansi, surat jalan, dll).",
      },
    ],
  }),
  component: DocumentsPage,
});

type SortKey =
  | "tipe"
  | "judul"
  | "po_number"
  | "ekspedisi"
  | "tanggal_kedatangan"
  | "aruco"
  | "created_at";
type SortField = "upcoming" | SortKey;
type SortDir = "asc" | "desc";

const COLUMNS: { label: string; sortKey: SortKey }[] = [
  { label: "Jenis", sortKey: "tipe" },
  { label: "Judul & Ringkasan", sortKey: "judul" },
  { label: "No. PO", sortKey: "po_number" },
  { label: "Ekspedisi", sortKey: "ekspedisi" },
  { label: "Jadwal Kedatangan", sortKey: "tanggal_kedatangan" },
  { label: "Marker ArUco", sortKey: "aruco" },
  { label: "Diarsipkan", sortKey: "created_at" },
];

const thCls =
  "px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400";

function BreadcrumbNav() {
  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink asChild>
            <Link
              to="/dashboard"
              className="text-sm text-slate-500 transition-colors hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              Dashboard
            </Link>
          </BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem>
          <BreadcrumbPage className="font-space text-lg font-semibold text-slate-800 dark:text-slate-100">
            Dokumen
          </BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  );
}

function DocumentsPage() {
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [jenis, setJenis] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [sortBy, setSortBy] = useState<SortField>("upcoming");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [uploadMode, setUploadMode] = useState<"upload" | "manual" | null>(null);

  const todayYmd = todayLocalYmd();

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === search) return;
    const t = setTimeout(() => {
      setPage(1);
      setSearch(trimmed);
    }, 350);
    return () => clearTimeout(t);
  }, [searchInput, search]);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["documents", page, search, jenis, startDate, endDate, sortBy, sortDir],
    meta: { showErrorToast: true, errorLabel: "Arsip Dokumen" },
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
        sort_by: sortBy,
        sort_dir: sortDir,
      });
      if (search) params.append("search", search);
      if (jenis !== "all") params.append("jenis", jenis);
      if (startDate) params.append("start_date", startDate);
      if (endDate) params.append("end_date", endDate);
      const res = await authFetch(`${API_BASE_URL}/api/documents?${params}`);
      if (!res.ok) throw new Error(`Server merespons status ${res.status}`);
      return res.json() as Promise<{ data: DocumentRow[]; total: number; totalPages: number }>;
    },
  });

  const { data: poolInfo } = useQuery({
    queryKey: ["documents_pool"],
    queryFn: async () => {
      const res = await authFetch(`${API_BASE_URL}/api/documents/pool`);
      if (!res.ok) throw new Error(`status ${res.status}`);
      return res.json() as Promise<{ total: number; terpakai: number; sisa: number }>;
    },
  });

  const documents = useMemo(() => data?.data ?? [], [data?.data]);
  const totalPages = data?.totalPages ?? 1;
  const total = data?.total ?? 0;

  const pageStats = useMemo(() => {
    let todayCount = 0;
    let upcomingCount = 0;
    let pastCount = 0;
    let noPoCount = 0;
    for (const d of documents) {
      if (!d.po_number) noPoCount += 1;
      if (!d.tanggal_kedatangan) continue;
      if (d.tanggal_kedatangan === todayYmd) todayCount += 1;
      else if (d.tanggal_kedatangan > todayYmd) upcomingCount += 1;
      else pastCount += 1;
    }
  return { todayCount, upcomingCount, pastCount, noPoCount };
  }, [documents, todayYmd]);

  const refreshAll = () => {
    for (const key of [
      "documents",
      "document_detail",
      "documents_pool",
      "documents_pallets_aktif",
      "tracking_pos",
      "tracking_summary",
    ]) {
      queryClient.invalidateQueries({ queryKey: [key] });
    }
  };

  // OCR berjalan di n8n, jadi daftar di-refresh beberapa kali setelah upload
  const handleUploaded = () => {
    [8000, 16000, 28000, 45000].forEach((ms) =>
      setTimeout(() => queryClient.invalidateQueries({ queryKey: ["documents"] }), ms),
    );
  };

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const resetPageAnd = (setter: (v: string) => void) => (v: string) => {
    setter(v);
    setPage(1);
  };

  const toggleColumnSort = (colKey: SortKey) => {
    if (sortBy === colKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(colKey);
      setSortDir(colKey === "created_at" ? "desc" : "asc");
    }
    setPage(1);
  };

  const resetSortDefault = () => {
    setSortBy("upcoming");
    setSortDir("asc");
    setPage(1);
  };

  const handleDownload = async (doc: {
    id: number;
    file_name: string | null;
    jenis_dokumen: string;
  }) => {
    try {
      await downloadFile(
        `${API_BASE_URL}/api/documents/${doc.id}/file`,
        doc.file_name || `${doc.jenis_dokumen}.xlsx`,
      );
    } catch {
      toast.error("Gagal mengunduh file.");
    }
  };

  const handleDelete = async (id: number) => {
    if (
      !confirm(
        "Hapus dokumen ini? Marker pallet-nya akan dilepas (copot stikernya dari pallet). Tindakan ini tidak bisa dibatalkan.",
      )
    )
      return;
    setDeletingId(id);
    try {
      const res = await authFetch(`${API_BASE_URL}/api/documents/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(`Server merespons status ${res.status}`);
      toast.success("Dokumen dihapus.");
      if (selectedId === id) setSelectedId(null);
      queryClient.invalidateQueries({ queryKey: ["documents"] });
    } catch {
      toast.error("Gagal menghapus dokumen (butuh akses admin).");
    } finally {
      setDeletingId(null);
    }
  };

  const hasActiveFilter = Boolean(search || jenis !== "all" || startDate || endDate || sortBy !== "upcoming");

  const resetAllFilters = () => {
    setSearchInput("");
    setSearch("");
    setJenis("all");
    setStartDate("");
    setEndDate("");
    setSortBy("upcoming");
    setSortDir("asc");
    setPage(1);
  };

  return (
    <main className="flex-1 min-h-screen bg-[#f8fafc] dark:bg-[#13130e] text-slate-900 dark:text-slate-100 transition-colors duration-300">
      {/* Header Sticky */}
      <header className="sticky top-0 z-20 border-b border-[#e2e8f0] dark:border-[#2e2e25] bg-white/95 dark:bg-[#13130e]/95 backdrop-blur-xl">
        <div className="mx-auto max-w-[1680px] px-6 py-4">
          <div className="mb-3">
            <BreadcrumbNav />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-[#4338ca] dark:bg-indigo-500/10 dark:text-[#818cf8]">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-space text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Arsip Dokumen & Jadwal Kedatangan
                </h1>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  Hasil OCR PO/Invoice, jadwal barang tiba, & alokasi marker ArUco
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-[#e2e8f0] dark:border-[#2e2e25] bg-slate-50 dark:bg-[#1a1a14] px-3 py-1 font-mono text-xs font-medium text-slate-600 dark:text-slate-300">
                {total} dokumen
              </span>
              <Button variant="icon" onClick={() => refetch()} disabled={isFetching} title="Muat ulang daftar">
                <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
              </Button>
              <Button variant="outline" onClick={() => setUploadMode("manual")}>
                <Plus className="h-4 w-4" /> Input Manual
              </Button>
              <Button variant="primary" onClick={() => setUploadMode("upload")}>
                <Upload className="h-4 w-4" /> Upload Dokumen
              </Button>
            </div>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-[1680px] space-y-5 px-6 py-6">
        {/* Ringkasan KPI */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className={`${cardCls} p-4 shadow-sm`}>
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Total Arsip
              </span>
              <FileText className="h-4 w-4 text-indigo-500" />
            </div>
            <p className="mt-2 font-space text-2xl font-bold text-slate-900 dark:text-slate-100">
              {total}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {pageStats.noPoCount > 0
                ? `${pageStats.noPoCount} belum ada No. PO`
                : `Halaman ${page} dari ${totalPages}`}
            </p>
          </div>
          <div className={`${cardCls} p-4 shadow-sm`}>
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Kedatangan Hari Ini
              </span>
              <Calendar className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="mt-2 font-space text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {pageStats.todayCount}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {pageStats.upcomingCount} jadwal akan datang
            </p>
          </div>
          <div className={`${cardCls} p-4 shadow-sm`}>
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Lewat Jadwal
              </span>
              <AlertTriangle className="h-4 w-4 text-amber-500" />
            </div>
            <p className="mt-2 font-space text-2xl font-bold text-slate-900 dark:text-slate-100">
              {pageStats.pastCount}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
              ditaruh di bawah jadwal aktif
            </p>
          </div>
          <div className={`${cardCls} p-4 shadow-sm`}>
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Slot Marker ArUco
              </span>
              <QrCode className="h-4 w-4 text-indigo-500" />
            </div>
            <p className="mt-2 font-space text-2xl font-bold text-slate-900 dark:text-slate-100">
              {poolInfo ? poolInfo.sisa : "..."}
              {poolInfo && (
                <span className="ml-1 font-mono text-xs font-normal text-slate-400">
                  / {poolInfo.total}
                </span>
              )}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {poolInfo ? `${poolInfo.terpakai} sedang terpakai` : "Memuat ketersediaan..."}
            </p>
          </div>
        </div>

        {/* Filter Toolbar */}
        <form onSubmit={handleSearch} className={`${cardCls} p-4 shadow-sm`}>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Cari No. PO (mis. 1234), judul, ekspedisi, ArUco, atau isi dokumen..."
                className={`${inputCls} pl-9`}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={jenis}
                onChange={(e) => resetPageAnd(setJenis)(e.target.value)}
                aria-label="Filter jenis Lokal atau Non Lokal"
                className={`${inputCls} w-auto`}
              >
                <option value="all">Semua Jenis</option>
                <option value="Lokal">Lokal</option>
                <option value="Non Lokal">Non Lokal</option>
                <option value="unset">Belum Diset</option>
              </select>
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 dark:border-[#2e2e25] bg-slate-50/70 dark:bg-[#13130e] px-2.5 py-1.5 text-xs text-slate-500 dark:text-slate-400">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                <span className="font-mono whitespace-nowrap">Diarsipkan:</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => resetPageAnd(setStartDate)(e.target.value)}
                  aria-label="Diarsipkan dari tanggal"
                  className="bg-transparent font-mono text-xs text-slate-800 dark:text-slate-100 focus:outline-none"
                />
                <span>–</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => resetPageAnd(setEndDate)(e.target.value)}
                  aria-label="Diarsipkan sampai tanggal"
                  className="bg-transparent font-mono text-xs text-slate-800 dark:text-slate-100 focus:outline-none"
                />
              </div>
              {hasActiveFilter && (
                <Button
                  variant="outline"
                  onClick={resetAllFilters}
                  title="Reset semua filter & kembalikan urutan ke Kedatangan Terdekat"
                  className="!px-3 !py-2 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset
                </Button>
              )}
              <Button type="submit" variant="primary">
                <Search className="h-4 w-4" /> Cari
              </Button>
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-[#22221a] pt-2.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            <span>
              {sortBy === "upcoming"
                ? "Urutan aktif: Jadwal kedatangan hari ini & terdekat di atas (yang lewat di bawah)"
                : `Urutan aktif: ${COLUMNS.find((c) => c.sortKey === sortBy)?.label ?? sortBy} (${sortDir === "asc" ? "Ascending ↑" : "Descending ↓"})`}
            </span>
            <span>Klik judul kolom tabel untuk sortir Ascending / Descending</span>
          </div>
        </form>

        {/* Tabel Desktop + Kartu Mobile */}
        <div className={`${cardCls} overflow-hidden shadow-sm`}>
          {isLoading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16">
              <Loader2 className="h-6 w-6 animate-spin text-[#4338ca] dark:text-[#818cf8]" />
              <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                Memuat arsip dokumen...
              </p>
            </div>
          ) : documents.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center px-4">
              <Inbox className="mb-3 h-10 w-10 text-slate-400" strokeWidth={1.5} />
              <h4 className="font-space text-base font-semibold text-slate-900 dark:text-slate-100">
                Belum Ada Dokumen
              </h4>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Upload dokumen lewat tombol Upload Dokumen atau ubah kata kunci pencarian Anda.
              </p>
            </div>
          ) : (
            <>
              {/* Mobile Card List */}
              <div className="divide-y divide-slate-100 dark:divide-[#22221a] md:hidden">
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    onClick={() => setSelectedId(doc.id)}
                    className="cursor-pointer space-y-2.5 p-4 transition-colors hover:bg-slate-50 dark:hover:bg-[#22221a]/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <TipeBadge tipe={doc.tipe} />
                        <PoBadge po={doc.po_number} />
                      </div>
                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {doc.pallet_ids?.length > 0 && (
                          <Button
                            variant="icon"
                            title="Cetak semua marker PO ini"
                            onClick={() => printDocumentMarkers(doc)}
                          >
                            <Printer className="h-4 w-4" />
                          </Button>
                        )}
                        {doc.file_name && (
                          <Button
                            variant="icon"
                            title="Unduh file Excel"
                            onClick={() => handleDownload(doc)}
                          >
                            <FileSpreadsheet className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                    <div>
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {doc.judul || "-"}
                      </p>
                      {doc.ringkasan?.length > 0 && (
                        <p className="mt-0.5 truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                          {doc.ringkasan
                            .slice(0, 2)
                            .map((r) => `${r.label}: ${formatValue(r.nilai)}`)
                            .join(" · ")}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <ArrivalDateCell tgl={doc.tanggal_kedatangan} todayYmd={todayYmd} />
                      {doc.ekspedisi && (
                        <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                          <Truck className="h-3 w-3 text-slate-400" /> {doc.ekspedisi}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <ArucoBadge ids={doc.pallet_ids} bersama={doc.pallet_bersama} />
                      <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                        {formatDateTime(doc.created_at)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-sm">
                  <thead>
                    <tr className={`border-b bg-slate-50/90 dark:bg-[#161610] ${borderCls}`}>
                      {COLUMNS.map((c) => {
                        const active = sortBy === c.sortKey;
                        const isDefaultArrival =
                          sortBy === "upcoming" && c.sortKey === "tanggal_kedatangan";
                        return (
                          <th key={c.label} className={thCls}>
                            <button
                              type="button"
                              onClick={() => toggleColumnSort(c.sortKey)}
                              title={`Urutkan ${c.label} (${active && sortDir === "asc" ? "Descending" : "Ascending"})`}
                              className={`inline-flex items-center gap-1.5 whitespace-nowrap uppercase tracking-wider transition-colors hover:text-slate-800 dark:hover:text-slate-200 ${
                                active || isDefaultArrival
                                  ? "text-[#4338ca] dark:text-[#818cf8]"
                                  : ""
                              }`}
                            >
                              <span>{c.label}</span>
                              {active ? (
                                sortDir === "asc" ? (
                                  <ArrowUp className="h-3.5 w-3.5" />
                                ) : (
                                  <ArrowDown className="h-3.5 w-3.5" />
                                )
                              ) : (
                                <ArrowUpDown
                                  className={`h-3.5 w-3.5 ${isDefaultArrival ? "opacity-90" : "opacity-45"}`}
                                />
                              )}
                            </button>
                          </th>
                        );
                      })}
                      <th className={`${thCls} text-right`}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {documents.map((doc) => (
                      <DocumentTableRow
                        key={doc.id}
                        doc={doc}
                        todayYmd={todayYmd}
                        deleting={deletingId === doc.id}
                        onOpen={() => setSelectedId(doc.id)}
                        onDownload={() => handleDownload(doc)}
                        onDelete={() => handleDelete(doc.id)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {totalPages > 1 && (
            <div className={`flex items-center justify-between border-t px-4 py-3 ${borderCls}`}>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                Halaman {page} dari {totalPages} · {total} total dokumen
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  className="!p-1.5"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1 || isFetching}
                  aria-label="Halaman sebelumnya"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  className="!p-1.5"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages || isFetching}
                  aria-label="Halaman berikutnya"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </div>
      </section>

      {uploadMode !== null && (
        <UploadModal
          initialMode={uploadMode}
          onClose={() => setUploadMode(null)}
          onDone={handleUploaded}
          onManualCreated={(newId) => {
            refreshAll();
            setSelectedId(newId);
          }}
        />
      )}

      {selectedId !== null && (
        <DetailModal
          id={selectedId}
          onClose={() => setSelectedId(null)}
          onChanged={refreshAll}
          onDownload={handleDownload}
        />
      )}
    </main>
  );
}

function DocumentTableRow({
  doc,
  todayYmd,
  deleting,
  onOpen,
  onDownload,
  onDelete,
}: {
  doc: DocumentRow;
  todayYmd: string;
  deleting: boolean;
  onOpen: () => void;
  onDownload: () => void;
  onDelete: () => void;
}) {
  const muted = "whitespace-nowrap px-4 py-3.5 font-mono text-xs text-slate-500 dark:text-slate-400";
  return (
    <tr
      onClick={onOpen}
      className="cursor-pointer border-b border-slate-100 transition-colors last:border-0 hover:bg-slate-50 dark:border-[#22221a] dark:hover:bg-[#22221a]/50"
    >
      <td className="px-4 py-3.5">
        <TipeBadge tipe={doc.tipe} />
      </td>
      <td className="max-w-xs px-4 py-3.5">
        <p className="truncate font-medium text-slate-800 dark:text-slate-100">
          {doc.judul || doc.jenis_dokumen || "-"}
        </p>
        {doc.ringkasan?.length > 0 && (
          <p className="mt-0.5 truncate font-mono text-xs text-slate-500 dark:text-slate-400">
            {doc.ringkasan
              .slice(0, 2)
              .map((r) => `${r.label}: ${formatValue(r.nilai)}`)
              .join(" · ")}
          </p>
        )}
      </td>
      <td className="whitespace-nowrap px-4 py-3.5">
        <PoBadge po={doc.po_number} />
      </td>
      <td className="whitespace-nowrap px-4 py-3.5 text-slate-700 dark:text-slate-200">
        {doc.ekspedisi ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium">
            <Truck className="h-3.5 w-3.5 text-slate-400" />
            {doc.ekspedisi}
          </span>
        ) : (
          <span className="text-slate-400">-</span>
        )}
      </td>
      <td className="whitespace-nowrap px-4 py-3.5">
        <ArrivalDateCell tgl={doc.tanggal_kedatangan} todayYmd={todayYmd} />
      </td>
      <td className="whitespace-nowrap px-4 py-3.5">
        <ArucoBadge ids={doc.pallet_ids} bersama={doc.pallet_bersama} />
      </td>
      <td className={muted}>{formatDateTime(doc.created_at)}</td>
      <td className="px-4 py-3">
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {doc.pallet_ids?.length > 0 && (
            <Button
              variant="icon"
              title="Cetak semua marker PO ini"
              onClick={() => printDocumentMarkers(doc)}
              className="hover:text-[#4338ca] dark:hover:text-[#818cf8]"
            >
              <Printer className="h-4 w-4" />
            </Button>
          )}
          {doc.file_name && (
            <Button
              variant="icon"
              title="Unduh file Excel"
              onClick={onDownload}
              className="hover:text-green-600 dark:hover:text-green-400"
            >
              <FileSpreadsheet className="h-4 w-4" />
            </Button>
          )}
          <Button
            variant="icon"
            title="Hapus dokumen"
            onClick={onDelete}
            loading={deleting}
            className="hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
          >
            {!deleting && <Trash2 className="h-4 w-4" />}
          </Button>
        </div>
      </td>
    </tr>
  );
}