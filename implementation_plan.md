# Implementation Plan

## Overview

Memperbaiki 5 masalah frontend: (1) dark mode yang tidak sinkron, (2) logo perusahaan yang sulit terlihat di dark mode, (3) tampilan yang kurang memuaskan, (4) urutan KPI "Log Terbaru" yang tidak sesuai, dan (5) export yang belum terkoneksi dengan tracking. **Tidak menyentuh backend sama sekali.**

## Masalah yang Ditemukan

### 1. Dark Mode Tidak Sinkron
- __root.tsx__ dan __dashboard.tsx__ memakai warna hardcoded (`#13130e`, `#1a1a14`, `#22221a`, `#2e2e25`) langsung di class Tailwind
- __theme-tokens.ts__ punya palet berbeda yang dipakai halaman Logs & Settings
- __styles.css__ punya CSS variables (`--background`, `--card`, dll) tapi juga override hardcoded dengan `!important`
- Halaman Logs pakai __MutationObserver__ untuk deteksi dark mode, sedangkan ____root.tsx____ pakai __useTheme()__ context — dua mekanisme berbeda
- Toggle tema di sidebar hanya toggle dark/light, tidak mendukung "system"
- Beberapa komponen (DateRangeFilter, KpiCard) tidak menerima theme tokens, pakai warna hardcoded

### 2. Logo Tidak Terlihat di Dark Mode
- Logo (__aristides-logo.png__) ditempatkan di container __bg-white__ di sidebar — di dark mode container putih ini kontras tajam dan terlihat aneh
- Logo juga terlalu kecil (h-9) dan tidak ada fallback/invert untuk dark mode

### 3. Tampilan Kurang Memuaskan
- Warna dark mode terlalu pekat (#13130e hampir hitam total) tanpa depth
- Kontras teks di dark mode terlalu rendah di beberapa tempat
- Spacing dan hierarki visual bisa diperbaiki
- Transisi antara light/dark tidak smooth di semua elemen

### 4. KPI "Log Terbaru" Urutan Salah
- Di __dashboard.tsx__, __recentActivity__ menggabungkan 4 sumber (vehicle, tracking, camera, document) lalu sort by __parseTime(b.time) - parseTime(a.time)__
- Masalah: __time__ field untuk vehicle items menggunakan __created_at || timestamp__, untuk tracking pakai __event_time__, untuk camera pakai __created_at__, untuk document pakai __created_at__ — format campuran tapi seharusnya semua ISO string
- Bug sebenarnya: __parseTime__ returns 0 untuk invalid dates, dan beberapa item mungkin punya __time__ yang undefined atau format tidak konsisten
- Sorting perlu diperbaiki dengan normalisasi waktu yang lebih robust

### 5. Export Belum Terkoneksi dengan Tracking
- Export di sidebar (__root.tsx__) selalu export semua data tanpa filter
- Halaman Tracking punya filter tanggal, tapi export tidak menggunakannya
- User ingin export di halaman Tracking menggunakan rentang tanggal yang sedang aktif di halaman tersebut
- Solusi frontend-only: tambahkan tombol export di halaman Tracking yang meneruskan __start_date__/__end_date__ ke endpoint export yang sudah ada

## Files

### File Baru:
| File | Tujuan |
|------|--------|
| __src/lib/theme-context.tsx__ | Context provider terpadu untuk dark mode yang menggantikan __useTheme__() + __MutationObserver__ yang terpisah |
| __src/components/Logo.tsx__ | Komponen logo adaptif (invert brightness di dark mode, ukuran responsif) |
| __src/components/ExportButton.tsx__ | Tombol export yang menerima date range, dipakai di halaman Tracking & Logs |

### File yang Dimodifikasi:
| File | Perubahan |
|------|-----------|
| __src/styles.css__ | Perbaiki palet dark mode (kurangi kepekatan, tambah depth), hapus override __!important__ yang berlebihan, sinkronkan CSS variables dengan theme-tokens |
| __src/lib/theme-tokens.ts__ | Tambah token __surfaceHover__, __overlay__, __logoBg__ untuk konsistensi |
| __src/lib/theme-provider.tsx__ | Tambah dukungan "system" di toggle, expose __resolvedTheme__ lebih reliable |
| __src/routes/__root.tsx__ | Ganti warna hardcoded dengan CSS variables/theme tokens, perbaiki logo, perbaiki toggle tema (3-state: light/dark/system), perbaiki export dropdown |
| __src/routes/dashboard.tsx__ | Perbaiki sorting __recentActivity__, ganti warna hardcoded dengan tokens, perbaiki KpiCard |
| __src/routes/logs.vehicles.tsx__ | Ganti __MutationObserver__ dengan theme context, sinkronkan warna |
| __src/routes/logs.tracking.tsx__ | Ganti __MutationObserver__ dengan theme context, tambah ExportButton dengan date range |
| __src/routes/logs.documents.tsx__ | Ganti warna hardcoded dengan tokens |
| __src/routes/logs.cameras.tsx__ | Ganti __MutationObserver__ dengan theme context |
| __src/routes/logs.staging.tsx__ | Ganti __MutationObserver__ dengan theme context |
| __src/routes/settings.tsx__ | Ganti warna hardcoded dengan tokens |
| __src/components/KpiCard.tsx__ | Terima theme tokens, perbaiki dark mode |
| __src/components/DateRangeFilter.tsx__ | Terima theme tokens (sudah ada, tapi perlu diperbaiki default-nya) |
| __src/components/dashboard/RecentActivityCard.tsx__ | Perbaiki dark mode colors |
| __src/components/dashboard/accents.ts__ | Tambah token untuk dark mode yang lebih soft |

## Functions

### Functions Baru:
| Function | File | Tujuan |
|----------|------|--------|
| __useThemeContext()__ | __src/lib/theme-context.tsx__ | Hook terpadu untuk theme + resolvedTheme + setTheme (3-state) |
| __Logo({ size, showText })__ | __src/components/Logo.tsx__ | Logo adaptif dengan auto-invert di dark mode |
| __ExportButton({ startDate, endDate, reportType })__ | __src/components/ExportButton.tsx__ | Tombol export dengan date range dari halaman |

### Functions Dimodifikasi:
| Function | File | Perubahan |
|----------|------|-----------|
| __RootComponent()__ | ____root.tsx__ | Ganti semua __dark:bg-[#hex]__ dengan CSS variables/theme tokens, perbaiki logo, 3-state theme toggle |
| __SidebarNav()__ | ____root.tsx__ | Terima theme context, perbaiki logo container |
| __Dashboard()__ | __dashboard.tsx__ | Perbaiki __recentActivity__ sorting dengan __normalizeTime__ helper |
| __TrackingPage()__ | __logs.tracking.tsx__ | Ganti __MutationObserver__, tambah ExportButton |
| __CamerasPage()__ | __logs.cameras.tsx__ | Ganti __MutationObserver__ dengan theme context |
| __StagingPage()__ | __logs.staging.tsx__ | Ganti __MutationObserver__ dengan theme context |

### Functions Dihapus:
| Function | File | Strategi |
|----------|------|----------|
| __checkDarkMode()__ + __MutationObserver__ | __logs.tracking.tsx__, __logs.cameras.tsx__, __logs.staging.tsx__ | Diganti dengan __useThemeContext__() |

## Classes

### Classes Baru:
| Class | File | Metode |
|-------|------|--------|
| __ThemeContextProvider__ | __src/lib/theme-context.tsx__ | __useState__, __useEffect__ (localStorage + matchMedia) |
| __Logo__ | __src/components/Logo.tsx__ | Props: __size?: "sm"|"md"|"lg"__, __showText?: boolean__ |
| __ExportButton__ | __src/components/ExportButton.tsx__ | Props: __startDate?__, __endDate?__, __reportType?__, __variant?__ |

### Classes Dimodifikasi:
| Class | File | Perubahan |
|-------|------|-----------|
| __ThemeProvider__ | __theme-provider.tsx__ | Tambah 3-state (light/dark/system), persist ke localStorage |
| __KpiCard__ | __KpiCard.tsx__ | Terima __theme?__ prop, gunakan CSS variables |
| __RecentActivityCard__ | __RecentActivityCard.tsx__ | Gunakan CSS variables untuk dark mode |

## Dependencies

Tidak ada dependency baru. Semua menggunakan library yang sudah ada (React, Tailwind, lucide-react, sonner).

## Testing

1. **Visual testing**: Toggle dark/light/system di setiap halaman, pastikan semua warna konsisten
2. **Logo visibility**: Cek logo di sidebar desktop, mobile topbar, dan login page di kedua mode
3. **Log Terbaru ordering**: Verifikasi item terbaru muncul di urutan paling atas
4. **Export from Tracking**: Pilih tanggal di halaman Tracking, klik export, pastikan request mengirim __start_date__/__end_date__
5. **Build check**: __npm run build__ untuk memastikan tidak ada error TypeScript
6. **Lint check**: __npm run lint__ untuk memastikan tidak ada warning baru

## Implementation Order

1. **Buat __src/lib/theme-context.tsx__** — Context provider terpadu (fondasi untuk semua perbaikan dark mode)
2. **Buat __src/components/Logo.tsx__** — Komponen logo adaptif
3. **Perbaiki __src/styles.css__** — Palet dark mode baru (less pekat, more depth), sinkron dengan theme-tokens
4. **Perbaiki __src/lib/theme-tokens.ts__** — Tambah token baru
5. **Perbaiki __src/lib/theme-provider.tsx__** — 3-state support
6. **Perbaiki __src/routes/__root.tsx__** — Ganti hardcoded colors, logo, 3-state toggle
7. **Perbaiki __src/routes/dashboard.tsx__** — Fix recentActivity sorting, ganti colors
8. **Perbaiki __src/components/KpiCard.tsx__ & __RecentActivityCard.tsx__** — Theme-aware
9. **Buat __src/components/ExportButton.tsx__** — Export dengan date range
10. **Perbaiki __src/routes/logs.tracking.tsx__** — Theme context + ExportButton
11. **Perbaiki __src/routes.logs.vehicles.tsx__, __logs.cameras.tsx__, __logs.staging.tsx__, __logs.documents.tsx__** — Theme context
12. **Perbaiki __src/routes/settings.tsx__** — Theme tokens
13. **Perbaiki __src/components/DateRangeFilter.tsx__** — Default colors
14. **Build & lint test** — __npm run build__ + __npm run lint__