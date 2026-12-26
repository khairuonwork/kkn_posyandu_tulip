# Arsitektur

| | |
|---|---|
| **Jenis** | Rujukan |
| **Status** | hidup — daftar endpoint menyusul saat dibangun |
| **Perubahan berarti terakhir** | 14 November 2026 |

Bagaimana SIMPATIK Posyandu disusun: teknologinya apa, permintaan mengalir ke mana, berkas ditaruh di mana, dan siapa boleh melakukan apa.

Bentuk tabel dan relasinya ada di [Basis Data](database.md). Alasan di balik keputusan besar ada di [`adr/`](adr).

Judul bagiannya deskriptif, bukan bernomor. Komentar di kode menyebut namanya (`docs/arsitektur.md — Otorisasi`), sehingga urutannya boleh berubah tanpa memutus rujukan.

---

## Tumpukan teknologi

Ditetapkan [ADR-0006](adr/0006-pindah-ke-express-react-postgres.md).

| Lapisan | Teknologi |
|---|---|
| Arsitektur makro | Decoupled client-server: SPA + REST API |
| Runtime server | Node.js 24, TypeScript dijalankan langsung tanpa langkah build |
| Server HTTP | Express 5 |
| Arsitektur mikro server | Controller - Service - Repository |
| Basis data | PostgreSQL 17 (Docker saat pengembangan) |
| Akses basis data | `pg`, SQL ditulis tangan — tanpa ORM |
| Autentikasi | dibangun sendiri: scrypt (`node:crypto`) + sesi di basis data |
| UI | React 19 + TypeScript 5.9 |
| Build UI | Vite 8 |
| Styling | Tailwind CSS v4 |
| Komponen | Ditulis sendiri di `client/src/components/`; hanya tabel yang diambil dari shadcn/ui. Dialog memakai `<dialog>` bawaan peramban, tanpa Radix |
| Ikon | Lucide React |
| Uji | `node:test` bawaan Node, di `server/` dan `client/` |
| Lint & format | ESLint 9, Prettier |

Dua dependensi runtime di seluruh server: `express` dan `pg`. Di client tujuh: `react`, `react-dom`, `lucide-react`, `clsx`, `tailwind-merge`, `qrcode.react` untuk QR kartu, dan `@zxing/browser` untuk kamera pemindai. Yang terakhir baru diunduh saat kamera dibuka.

## Prinsip

**Client dan server terpisah, dihubungkan REST.** Server tidak pernah merender HTML aplikasi; ia menjawab JSON. Saat produksi keduanya disajikan dari **satu origin** — Express menyajikan hasil build client sekaligus API-nya — sehingga tidak ada CORS dan tidak ada cookie lintas situs. Pengembangan meniru bentuk itu lewat proxy Vite `/api`, bukan `cors`.

**Apa pun yang hasilnya mengikat dihitung di server.** Status gizi, status pertumbuhan, angka rekap, dan validasi yang menentukan boleh-tidaknya tersimpan adalah milik server. Client boleh menghitung salinannya untuk pratinjau seketika — dan bila itu dilakukan, salinannya **wajib diikat ke acuan yang sama**. Satu-satunya salinan yang ada sekarang adalah z-score di editor baris, diikat `client/test/z-score.test.ts` ke 2.076 kasus milik server.

**Otorisasi ditegakkan server, bukan antarmuka.** Menyembunyikan menu hanya membuat antarmuka jujur; yang mengikat adalah `wajibBoleh()`.

**Data hanya lewat API SIMPATIK.** Web dan APK tidak memakai Supabase secara langsung (Data API `/rest/v1`, `supabase-js`, Supabase Auth). Server tersambung sebagai pemilik tabel; peran `anon` dan `authenticated` tidak punya hak di skema `public`, dan setiap tabel menyalakan RLS tanpa policy (migrasi `040`). Fitur yang kelak ingin memakai Supabase langsung harus menambahkan `GRANT` dan policy secara sengaja, per tabel.

**Tidak ada abstraksi tanpa pemakai kedua.** Tidak ada antarmuka repository dengan satu implementasi, tidak ada lapisan service untuk controller yang hanya memanggil satu query.

**Tanpa dependensi yang dapat digantikan beberapa baris.** Pengurai cookie dan pelari migrasi ditulis sendiri karena masing-masing muat dalam belasan baris. Pembatas percobaan masuk (`server/src/http/batas-masuk.ts`) juga ditulis sendiri: hitungan per akun, per perangkat dikenal, dan per IP, dengan salinan di tabel `percobaan_masuk` agar bertahan saat restart. Pustaka rate limit umum tidak menyediakan aturan perangkat dikenal itu.

## Alur permintaan

```mermaid
sequenceDiagram
    participant B as Browser (SPA React)
    participant M as Middleware
    participant C as Controller
    participant S as Service
    participant R as Repository
    participant D as PostgreSQL

    B->>M: POST /api/masuk {username, kataSandi}
    M->>C: wajibJson
    C->>S: masuk()
    S->>R: cariUntukMasuk()
    R->>D: SELECT ... JOIN wilayah_rt
    S->>S: verifikasiKataSandi (scrypt)
    S->>R: simpan sesi
    C-->>B: Set-Cookie: sesi (httpOnly) + JSON

    B->>M: GET /api/... (cookie sesi)
    M->>R: cariAktif(ringkasan token)
    R->>D: SELECT ... WHERE kedaluwarsa > now() AND p.aktif
    M->>M: wajibMasuk, wajibBoleh(aksi)
    M->>C: req.pengguna
    C-->>B: JSON
```

Pemeriksaan `p.aktif` dilakukan di SQL pada setiap permintaan, tanpa cache. Dengan begitu menonaktifkan akun langsung mematikan sesi yang sedang berjalan.

## Struktur folder

```text
server/
  src/http/           Express composition, middleware dan controller per domain
  src/services/       use case per domain; laporan dipisah menjadi service,
                      perhitungan murni, dan renderer Excel
  src/repositories/   query PostgreSQL dan pemetaan hasil query
  src/antropometri/   rumus domain, kategori, standar PMK dan tabel WHO
  src/auth/           peran/izin, kata sandi, sesi, aturan akun
  src/db/             pool koneksi dan transaksi/audit
  db/migrations/      perubahan skema berurutan; hanya runner yang menerapkan
  db/                 utilitas migrasi, verifikasi koneksi dan administrasi akun
  test/               uji unit, integrasi, kontrak, dan acuan perhitungan
  .env.example        nama variabel saja; tidak memuat kredensial
  package.json        perintah server yang dapat dijalankan terpisah
client/
  index.html                  entri aplikasi
  src/main.tsx, src/app.tsx   entri dan cangkang aplikasi
  src/app-shell.tsx           router, penjaga rute, sidebar
  src/layar.tsx               pemasok props — titik ganti saat endpoint datang
  src/pages/                  dashboard, layanan, anak/{index,show,riwayat},
                              kartu-sasaran, laporan, sasaran, pengaturan,
                              auth/login
  src/components/             kms-chart, status-gizi-badge, kartu-balita,
                              dialog, halaman, filter-periode, empty-state,
                              ui/table
  src/lib/                    nav, sesi, pengguna, format, kartu-sasaran,
                              z-score, kategori, utils
  src/data/contoh/            data contoh — sementara, sampai endpoint ada
  src/assets/fonts/
  test/
  demo/                       entri demo statis, tanpa backend
docs/
```

Panduan penyerahan operasional dan batas tanggung jawab modul ada di
[Panduan serah-terima server](panduan-serah-terima-server.md).

Halaman memakai modul per domain. `pages/laporan/index.tsx` memilih tab SKDN, rekap live, atau tumbuh kembang; state dan unduhan ada di `laporan-live.tsx`, sedangkan filter, tabel, ringkasan, bantuan, format umur, dan tipe memiliki berkas tersendiri. `pages/dashboard/index.tsx` merakit beranda dengan komponen ringkasan/tren dan tipe terpisah. Entry point lama `pages/dashboard.tsx` tetap tersedia untuk kompatibilitas pemanggil.

Aplikasi dan demo berbagi seluruh `src/`; yang berbeda hanya entri, cara masuk, dan pemilih peran.

---

## Otorisasi

Hak akses ditentukan oleh dua hal: peran dan cluster Posyandu/RW pada akun. Kader, Bidan, Admin Posyandu, dan Petugas KMS bekerja hanya di Posyandu yang ditautkan ke akun. Superadmin Mirae dapat melihat seluruh cluster.

| Aksi | Kader | Bidan | Admin | Petugas KMS |
|---|:---:|:---:|:---:|:---:|
| Lihat dashboard dan antrean layanan | ✅ | ✅ | ✅ | ✅ |
| Cari & lihat data anak, status gizi, dan kurva KMS | ✅ | ✅ | ✅ | ✅ |
| Catat diskusi tumbuh kembang (survei Buku KIA) | ✅ | ✅ | ✅ | ✅ |
| Lihat rekap di Laporan | ✅ | ✅ | ✅ | ❌ |
| Lihat Rekap Meja KMS | ❌ | ✅ | ✅ | ✅ |
| Ubah data profil anak | ✅* | ✅ | ✅ | ❌ |
| Tambah data anak | ✅ | ✅ | ✅ | ❌ |
| Catat antrean layanan dan hasil pengukuran | ✅ | ✅ | ✅ | ✅ |
| Ubah nilai pengukuran | ❌ | ✅ | ✅ | ❌ |
| Gabungkan profil / selesaikan konflik impor | ❌ | ✅ | ✅ | ❌ |
| Unduh *export* rekap | ❌ | ✅ | ✅ | ❌ |
| Kelola wilayah, periode, data, akun, impor | ❌ | ❌ | ✅ | ❌ |
| Tutup sesi sasaran (menandai sasaran tersisa tidak hadir) | ❌ | ❌ | ✅ | ❌ |
| Konfirmasi tahap penjelasan KMS selesai | ❌ | ❌ | ❌ | ✅ |

Konfirmasi KMS juga tersedia bagi superadmin. Sumber kebenaran hak akses adalah [`server/src/auth/peran.ts`](../server/src/auth/peran.ts); tabel ini merupakan ringkasan.

Penegakan berlapis:

1. **`boleh(peran, aksi)`** sebagai sumber kebenaran.
2. **`wajibBoleh(aksi)`** sebagai middleware per rute. Ini yang mengikat: ia yang menjawab 403.
3. **Antarmuka** menyembunyikan menu yang tidak boleh dipakai — kenyamanan, **bukan** pengamanan.

Ke-19 aksi diuji untuk setiap peran di `server/test/auth.test.ts`, ditambah invarian pewarisan untuk tiga peran operasional. Tabel harapan di berkas uji ditulis ulang dari dokumen ini, **tidak** diimpor dari kode yang diujinya.

### Cakupan Posyandu/RW

Setiap akun operasional terhubung ke satu cluster lewat `pengguna_posyandu`. Semua kader dapat melihat sasaran lintas RT **di dalam Posyandu/RW akun tersebut**; RT pada profil kader hanya menunjukkan penugasan. Admin Posyandu mengelola akun di cluster miliknya. Hanya superadmin yang dapat mengelola seluruh cluster. Mirae ditandai dengan `pengguna.super_admin`; akun dan hash kata sandinya tidak berubah.

Sesi memuat daftar id Posyandu dan penanda superadmin dari basis data. Query beranda, anak, sasaran, pengukuran, antrean, laporan, dan sinkronisasi tablet membatasi hasil ke daftar tersebut. Akun operasional tanpa keanggotaan cluster ditolak saat sesi diperiksa. Penutupan sesi sasaran tetap hanya dapat dilakukan Admin Posyandu dalam cluster terkait.

Skema ikut menegakkannya lewat `CHECK ((peran = 'kader') = (wilayah_rt_id IS NOT NULL))`, sehingga keadaan itu tidak dapat tersimpan sejak awal.

---

## Endpoint

Endpoint operasional mencakup:

| Method | URI | Aksi | Peran minimum |
|---|---|---|---|
| POST | `/api/masuk` | masuk, memasang cookie sesi | — (terbuka) |
| POST | `/api/keluar` | mencabut sesi | — (terbuka) |
| GET | `/api/saya` | identitas pengguna yang sedang masuk | sudah masuk |
| GET | `/api/pengguna` | daftar akun tanpa hash kata sandi, pilihan Posyandu/RW dan RT cluster | Admin Posyandu (cluster sendiri), superadmin (semua cluster) |
| POST | `/api/pengguna` | akun baru dengan kata sandi awal dan satu Posyandu/RW | Admin Posyandu (cluster sendiri), superadmin (semua cluster) |
| PATCH | `/api/pengguna/:id` | ubah akun dalam cluster; kata sandi kosong berarti tidak diganti | Admin Posyandu (cluster sendiri), superadmin (semua cluster) |
| GET | `/api/v1/anak/:id/pendampingan-kia` | panduan Buku KIA 2024 sesuai usia dan riwayat diskusi | kader, bidan, admin, KMS (`lihat-anak`) |
| POST | `/api/v1/anak/:id/pendampingan-kia` | simpan atau perbarui catatan diskusi tumbuh kembang | kader, bidan, admin, KMS (`catat-survei-kia`) |
| GET | `/api/v1/antrean?periodeId=&tanggal=` | antrean layanan pada tanggal itu | kader, bidan, admin, KMS (`lihat-anak`) |
| POST | `/api/v1/antrean` | check-in sasaran ke antrean | kader, bidan, admin, KMS (`catat-pengukuran-lapangan`) |
| PATCH | `/api/v1/antrean/:id` | panggil, mulai ukur, atau kirim ke tahap KMS | kader, bidan, admin, KMS (`catat-pengukuran-lapangan`) |
| POST | `/api/v1/antrean/:id/konfirmasi-kms` | tandai antrean dan sasaran selesai setelah penjelasan | KMS (`konfirmasi-kms`) |

Status layanan bergerak `waiting → called → serving → kms_review → done`. Hasil pengukuran mengisi tahap ketiga, tetapi tidak melepas satu dari empat slot dan tidak menutup sasaran. Akun Petugas KMS membuka `#/kms`, membaca analisis dari profil anak, lalu mengonfirmasi setelah menjelaskan kepada orang tua. Endpoint konfirmasi memperbarui antrean dan sasaran dalam transaksi yang sama. Penutupan sesi bulanan oleh admin tetap tindakan terpisah.

Seluruh rute berada di bawah `sesiMiddleware`, yang mengenali sesi tanpa menolak. Penolakan adalah tugas `wajibMasuk` dan `wajibBoleh(aksi)`, dipasang per rute. Permintaan yang mengubah data wajib berbadan `application/json` (`wajibJson`, 415 bila bukan) — berpasangan dengan `SameSite=Lax` untuk menutup CSRF tanpa token tersendiri.

Aturan kelola akun ditegakkan di server (`src/auth/akun.ts` dan `src/services/pengguna-service.ts`); layar hanya memeriksanya lebih awal. Setiap akun operasional harus memiliki satu Posyandu/RW; RT kader dipilih dari Posyandu tersebut. Admin Posyandu tidak dapat melihat atau memindahkan akun ke cluster lain. Akun Mirae tetap global dan tidak dapat dibuat dari form biasa. Tidak ada `DELETE`: akun dinonaktifkan, bukan dihapus. Setiap perubahan berjalan dalam satu transaksi yang menyebut pelakunya, sehingga audit mencatatnya dengan sumber `aplikasi`.

---

## Frontend

### Halaman

Alamatnya memakai hash (`#/balita/12`), bukan path. Router dan penjaga rutenya ada di `client/src/app-shell.tsx`; props tiap halaman dipasok `client/src/layar.tsx`. Tangkapan layar tiap halaman ada di [Mulai di sini](mulai-di-sini.md#peta-layar).

| Alamat | Berkas di `client/src/pages/` | Peran | Isi |
|---|---|---|---|
| `#/beranda` | `dashboard.tsx` | semua | Angka S, D, D/S, N, dan T; sebaran status gizi (BB/U, TB/U, BB/TB); filter RT; Real D/S (kehadiran hari H) vs cakupan sweeping; tren gizi; daftar Perlu perhatian |
| `#/balita` | `anak/index.tsx` | semua | Data Balita: tabel, pencarian nama anak/ibu, filter balita aktif (<60 bln) vs arsip, filter RT, tambah dan ubah |
| `#/balita/{id}` | `anak/show.tsx` | semua | Detail Balita: identitas (termasuk kelompok Desil dan KB Ibu), kurva KMS, grafik pertumbuhan 6 indeks (dengan kurva acuan KIA untuk BB/PB dan BB/TB), status gizi & diskusi Buku KIA, dialog Ubah data dan Cetak kartu |
| `#/balita/{id}/riwayat` | `anak/riwayat.tsx` | semua | Seluruh hasil ukur satu balita beserta z-score |
| `#/kms` | `kms/index.tsx` | petugas KMS, superadmin | Pemeriksaan KMS: antrean anak menunggu penjelasan hasil ukur, riwayat balita, dan konfirmasi selesai |
| `#/kartu-sasaran`, `#/kartu-sasaran/{id}` | `kartu-sasaran/index.tsx` | bidan, admin | Kartu Balita: pilih balita, pratinjau, cetak kartu ber-QR |
| `#/laporan` | `laporan/index.tsx` | bidan, admin, KMS | Rekap Z-score, riwayat 1T dan 2T+, tumbuh kembang, dan rekap balita per meja KMS. Petugas KMS hanya melihat rekap per meja |
| `#/sasaran` | `sasaran/index.tsx` | admin | Sasaran & Impor: rancangan alur impor data Puskesmas, belum membaca berkas |
| `#/pengaturan` | `pengaturan/index.tsx` | bidan, admin | Batas angka ukur, ambang rujukan, pengguna dan peran (admin, tersambung ke `/api/pengguna`), standar perhitungan, riwayat perubahan |
| `#/hasil/{token}` | `hasil/lembar.tsx` | publik dengan tautan sah | Lembar hasil orang tua, kurva KMS interaktif, pratinjau dan cetak PDF |
| — | `auth/login.tsx` | — | Layar Masuk |

Alamat lain jatuh ke Beranda, dan alamat yang tidak boleh dibuka suatu peran dikembalikan ke Beranda. Itu kenyamanan; penolakan yang mengikat tetap di server.

Input pengukuran hanya ada di aplikasi Android. Implementasi React lama untuk
`#/layanan` disimpan di [`archive-fitur/penimbangan`](../archive-fitur/penimbangan/README.md)
dan tidak ikut dalam build website.

Yang pernah dirancang tetapi tidak dibangun: halaman Periode dan form profil anak tersendiri. Penggantinya pemilih periode di sidebar dan dialog Ubah data.

### Komponen

Daftar lengkapnya di [UI/UX bagian 4](rujukan/ui-ux.md#4-inventory-komponen). Dua yang paling sering disentuh:

| Komponen | Keterangan |
|---|---|
| `components/grafik-pertumbuhan.tsx` | Grafik pertumbuhan dan kurva KMS BB/U interaktif pada detail balita dan lembar hasil orang tua; menggambar titik pengukuran dan acuan sebagai SVG. |
| `components/grafik-statis.tsx` | Grafik pertumbuhan statis untuk pratinjau cetak dan PDF lembar hasil, memakai acuan dan penyusunan titik yang sama. |
| `components/ui/table.tsx` | Tabel dari shadcn/ui, satu-satunya komponen yang diambil dari sana. Dipakai lima layar bertabel. |

### Kartu balita

Kode dan QR kartu ditulis sekali di `client/src/lib/kartu-sasaran.ts`. Formatnya sama dengan pemindai Android v1.6:

| Bagian | Bentuk | Contoh |
|---|---|---|
| Kode yang dicetak | `SPT-` dan id balita delapan digit | `SPT-00000110` |
| Isi QR | `SIMPATIK:SASARAN:1:<id>:<NIK tanpa spasi>` | `SIMPATIK:SASARAN:1:110:3204016201250002` |

Angka `1` adalah versi format; pemindai menolak versi yang tidak dikenalnya. Mengubah bentuknya berarti menaikkan versi di Portal dan aplikasi Android sekaligus. Karena kodenya memakai id, id balita harus sama di kedua aplikasi ([OI-03](pertanyaan-terbuka.md#oi-03--mekanisme-aliran-data-portal--aplikasi-tablet)).

### Konvensi

- Navigasi memakai `Link`, `navigate`, dan `useAlamat` dari `client/src/lib/nav.tsx` — router berbasis alamat hash, tanpa pustaka. Alamat hash dipilih supaya hasil build dapat disajikan static host mana pun tanpa aturan *rewrite*.
- **Desain Modular Komponen (v2.1-Modular):** Halaman-halaman besar di `client/src/pages/` diorganisir menggunakan pola *Single Responsibility Principle* (SRP). File `index.tsx` dan `show.tsx` berfungsi sebagai *orchestrator*, sedangkan sub-komponen dialog, tab, filter, dan tabel dipecah ke subdirektori modular (`anak/daftar/`, `anak/detail/`, `sasaran/komponen/`, `pengaturan/bagian/`) dengan kontrak antarmuka tipe data terisolasi di file `tipe.ts` masing-masing.
- Form adalah form React biasa. Pesan kesalahan datang dari server sebagai JSON `{ galat }`, dalam bahasa Indonesia.
- Sesi dibaca lewat `useSesi()` di `client/src/lib/sesi.ts`; token sesinya cookie `httpOnly` dan tidak pernah terjangkau JavaScript.
- Komunikasi data menggunakan domain custom hooks (`useAnakServer`, `useDetailAnakServer`, `useBerandaServer`, `useLaporanServer`, `usePenggunaServer`). Rincian lengkap pemetaan endpoint ada di [Spesifikasi Kontrak REST API](SIMPATIK_Posyandu_REST_API_Contract.md) dan [Spesifikasi Komponen Web](SIMPATIK_Posyandu_Web_Components.md).
- Tipe data dari server dideklarasikan di `client/src/types/posyandu.ts`.
- Props tiap halaman dipasok satu tempat, `client/src/layar.tsx` — itulah yang berubah saat endpoint data datang. Bentuk props tiap halaman adalah kontrak untuk endpoint REST-nya: field baru masuk `client/src/types/posyandu.ts`, tidak diketik ulang per halaman.
- Tanpa pustaka router, chart, atau state manager eksternal. Grafik pertumbuhan memakai SVG dan state memakai hooks React.
- Aset lokal saja: huruf `.woff2` di `client/src/assets/fonts/`, ikon dari paket `lucide-react`. Tidak ada rujukan ke CDN, sehingga aplikasi tetap utuh saat offline di LAN.

### TypeScript

`strict: true` di `client/` dan `server/`. Alias `@/*` menunjuk `client/src/*`.

| Aturan | Ketentuan |
|---|---|
| Alias impor | Selalu `@/components/…`, tidak pernah `../../components/…` |
| `any` | ESLint mengizinkannya, tetapi **tipe data domain wajib dideklarasikan**. `any` hanya boleh di batas pustaka pihak ketiga yang memang tidak bertipe |
| Tipe domain | Satu tempat: `client/src/types/posyandu.ts` |
| Props halaman | Dideklarasikan sebagai `type Props = { … }` di berkas halaman itu sendiri |
| Nilai kosong | `null` untuk "tidak ada nilai", bukan `undefined` dan bukan `0`. Ini menurun dari DR-04 dan DR-07 pada [PRD utama](prd/prd-utama.md) |

Node 24 menjalankan TypeScript server lewat *type stripping*. Karena itu `server/` juga memakai `erasableSyntaxOnly` dan `verbatimModuleSyntax`: `enum`, `namespace`, dan *constructor parameter property* dilarang di sana. Rinciannya di [ADR-0006](adr/0006-pindah-ke-express-react-postgres.md).

### Selesai berarti

Sebuah perubahan dinyatakan selesai bila seluruhnya terpenuhi:

1. Pemeriksaan di [README](../README.md#pemeriksaan) lulus: uji, `types:check`, `lint:check`, dan `format:check`.
2. Nol pesan kesalahan dan peringatan di konsol peramban.
3. Layar yang dikerjakan punya keadaan kosong dan keadaan memuat yang dirancang, bukan kebetulan.
4. Nilai kosong tampil sebagai `—`, tidak pernah `0`.
5. Tidak ada `TODO` tanpa isu di [Pertanyaan terbuka](pertanyaan-terbuka.md) yang menaunginya.

---

## Kinerja

| Titik | Risiko | Penanganan |
|---|---|---|
| Daftar anak | Ratusan baris | Indeks pada `nama_baku` dan `wilayah_rt_id`; paging ditambahkan bila daftarnya tumbuh melewati satu RW. |
| Rekap periode | Ribuan pengukuran × 6 penilaian | Satu `JOIN` yang mengambil pengukuran beserta penilaiannya sekaligus — satu *query* per halaman, bukan N+1. |
| Perhitungan massal | 906 baris standar dicari ribuan kali | Seluruh tabel standar dimuat sekali ke memori per proses. |
| *Export* | Seluruh periode sekaligus | Kursor `pg` yang dialirkan baris demi baris ke respons, bukan menyusun seluruh larik di memori. |
| Kirim ukur tablet | Kiriman serentak atau relai berulang | Advisory lock transaksi per anak/periode, transaksi atomik ukur + gizi, batch insert penilaian, dan idempotensi relai identik tanpa duplikasi audit. |
| Unduh sinkronisasi | Lonjakan permintaan baca saat banyak tablet terhubung | Penggabungan permintaan in-flight per pool dan cluster Posyandu; hasil dibuang setelah siklus baca selesai tanpa cache kedaluwarsa. |

Angka yang dihadapi (ratusan anak, ribuan pengukuran) tidak menuntut *cache* lintas-permintaan, *queue*, atau denormalisasi. Tidak ada satu pun dari itu yang dibangun sekarang.

## Transaksi dan audit

`server/src/db/transaksi.ts` menyediakan `dalamTransaksi(pool, pelaku, callback)`. Callback wajib memakai `PoolClient` yang diberikan untuk seluruh query dalam transaksi. Memakai `pool.query()` di dalamnya dapat menjalankan query pada koneksi lain tanpa konteks pelaku.

```ts
await dalamTransaksi(pool, { pengguna: pengguna.id, sumber: 'aplikasi' }, async (klien) => {
    await klien.query('UPDATE anak SET nama = $1 WHERE id = $2', [nama, anakId]);
});
```

`pengguna.id` harus berasal dari sesi yang sudah diverifikasi dan mutasi harus melewati otorisasi. CLI memakai `{ pengguna: null, sumber: 'cli' }`; login dan pembaruan hash memakai ID akun terverifikasi dengan sumber `autentikasi`. Penyimpanan gizi memakai sumber bawaan `hitung-gizi`, dengan pelaku opsional dari pemanggil.

Helper membuka transaksi, menyetel `app.pengguna_id` dan `app.sumber` secara lokal transaksi, commit bila berhasil, rollback bila gagal, dan selalu melepas koneksi. Koneksi dibuang bila rollback gagal. Trigger merekam perubahan pada koneksi yang sama; rincian cakupan dan pengecualian ada di [Basis Data — audit](database.md#audit). Endpoint mutasi domain belum tersedia; endpoint tersebut nantinya harus menggunakan pola ini setelah memeriksa izin.
