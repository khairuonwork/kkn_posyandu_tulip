# Basis Data

| | |
|---|---|
| **Jenis** | Rujukan |
| **Status** | hidup |
| **Perubahan berarti terakhir** | 13 November 2026 |

Bentuk tabel, relasi antar tabel, dan aturan integritas SIMPATIK Posyandu. Migrasi berada di `server/db/migrations/`; `030_panggilan_kms.sql` menambahkan penugasan meja dan catatan panggilan KMS, sedangkan 031–034 menambahkan data layanan dan penyesuaian pelatihan.

Setiap tabel di skema `public` menyalakan RLS tanpa policy, dan peran Data API Supabase (`anon`, `authenticated`) tidak punya hak apa pun di sana (`040_tutup_akses_data_api.sql`). Hanya server, sebagai pemilik tabel, yang membaca dan menulis. Tabel baru wajib ikut `ALTER TABLE … ENABLE ROW LEVEL SECURITY` di migrasinya.

Kenapa bentuknya begini dan bukan yang lain, ada di [ADR-0001](adr/0001-primary-key-strategy.md) (kunci utama) dan [ADR-0006](adr/0006-pindah-ke-express-react-postgres.md) (pindah ke PostgreSQL). Aturan data yang mengikat seluruh sistem — DR-01 sampai DR-11 yang berkali-kali dirujuk di bawah — ada di [PRD utama](prd/prd-utama.md).

---

## ERD

```mermaid
erDiagram
    POSYANDU ||--o{ WILAYAH_RT : "menaungi"
    POSYANDU ||--o{ PERIODE : "menyelenggarakan"
    WILAYAH_RT ||--o{ ANAK : "menaungi"
    WILAYAH_RT ||--o{ PENGGUNA : "RT binaan kader"
    ORANG_TUA ||--o{ ANAK : "memiliki"
    ANAK ||--o{ PENGUKURAN : "menjalani"
    PERIODE ||--o{ PENGUKURAN : "mewadahi"
    PENGGUNA ||--o{ PENGUKURAN : "mencatat"
    PENGGUNA ||--o{ SESI : "memegang"
    PENGGUNA ||--o{ AUDIT : "melakukan"
    PENGUKURAN ||--o{ PENILAIAN_GIZI : "menghasilkan"
    ANAK ||--o{ LAYANAN : "menerima"
    PERIODE ||--o{ LAYANAN : "mewadahi"
    PERIODE ||--o{ CAKUPAN_HARI_H : "mewadahi"
    WILAYAH_RT ||--o{ CAKUPAN_HARI_H : "memiliki"
    IMPORT_BATCH ||--o{ IMPORT_KONFLIK : "menghasilkan"
    PENGGUNA ||--o{ PELATIHAN_SESI : "menginisiasi"
    PERIODE ||--o{ PELATIHAN_SESI : "disalin sebagai sumber"
    PENGGUNA ||--o{ PERANGKAT_POSYANDU : "melaporkan status"

    POSYANDU {
        id id PK
        string nama
        string slug
        string rw
        string kelurahan
    }
    PENGGUNA {
        id id PK
        string nama
        string username "unik, huruf kecil, untuk masuk"
        string kata_sandi_hash "scrypt"
        enum peran "kader, bidan, admin"
        id wilayah_rt_id FK "nullable, wajib bila kader"
        bool aktif
        timestamp terakhir_masuk "nullable"
    }
    SESI {
        string ringkasan PK "SHA-256 token"
        id pengguna_id FK
        timestamp kedaluwarsa
    }
    AUDIT {
        id id PK
        string tabel
        id baris_id "bukan FK — jejak bertahan setelah barisnya dihapus"
        enum aksi "insert, update, delete"
        json sebelum "nullable"
        json sesudah "nullable"
        id pengguna_id FK "nullable"
        string sumber
        timestamp pada
    }
    WILAYAH_RT {
        id id PK
        id posyandu_id FK
        string rt
        string rw
    }
    ORANG_TUA {
        id id PK
        string nik "nullable unique"
        uuid id_keluarga "UUID keluarga; dapat dipakai bersama"
        string nama
        bool kb_ibu "nullable"
    }
    ANAK {
        id id PK
        uuid id_publik "UUID unik untuk integrasi"
        string nik "nullable unique"
        id orang_tua_id FK "nullable"
        id wilayah_rt_id FK "nullable"
        string nama
        string nama_baku
        date tgl_lahir
        enum jk "L, P"
        int anak_ke "nullable"
        decimal bb_lahir_kg "nullable"
        decimal pb_lahir_cm "nullable"
        bool buku_kia
        bool imd
        enum status "aktif, lulus, pindah, meninggal"
    }
    PERIODE {
        id id PK
        id posyandu_id FK
        int bulan
        int tahun
        date tanggal_kegiatan "nullable"
    }
    PENGUKURAN {
        id id PK
        id anak_id FK
        id periode_id FK
        id dicatat_oleh FK "nullable"
        date tanggal_ukur
        decimal bb_kg "nullable"
        decimal tinggi_cm "nullable"
        enum jenis_ukur "PB, TB, nullable"
        decimal lila_cm "nullable"
        decimal lika_cm "nullable"
        string ntob_raw "nullable"
        enum status_kehadiran
        text catatan "nullable"
        enum sumber "import, manual, tablet"
    }
    PENILAIAN_GIZI {
        id id PK
        id pengukuran_id FK
        string standar_versi
        enum indeks
        decimal z_score "nullable"
        string kategori "nullable"
        bool tidak_wajar
        json catatan_perhitungan "nullable"
        timestamp dihitung_pada
    }
    STANDAR_LMS {
        id id PK
        string versi
        enum indeks
        enum jk
        decimal kunci
        decimal l
        decimal m
        decimal s
    }
    LAYANAN {
        id id PK
        id anak_id FK
        id periode_id FK "nullable"
        enum jenis
        string keterangan "nullable"
        date tanggal "nullable"
    }
    IMPORT_BATCH {
        id id PK
        string sumber_file
        string sheet "nullable"
        id dijalankan_oleh FK "nullable"
        timestamp dijalankan_pada
        json ringkasan
    }
    IMPORT_KONFLIK {
        id id PK
        id import_batch_id FK
        int baris_asal
        enum jenis
        json payload
        enum status "terbuka, selesai, diabaikan"
    }
    CAKUPAN_HARI_H {
        id id PK
        id periode_id FK
        id wilayah_rt_id FK
        date tanggal_hari_h
        int jumlah_hadir
        id dicatat_oleh FK "nullable"
    }
```

## Kamus data

Hanya kolom yang menuntut penjelasan. Kolom `id`, `created_at`, dan `updated_at` seragam di seluruh tabel dan tidak diulang di sini. `updated_at` dijaga trigger `set_updated_at`, bukan kode aplikasi — lihat `server/db/migrations/003_updated_at_dan_nik_terhapus.sql`.

### `wilayah_rt`

| Kolom | Tipe | Aturan |
|---|---|---|
| `posyandu_id` | FK → `posyandu` | Selalu Posyandu Tulip untuk saat ini. |
| `rt` | `string(3)` | String, bukan integer — menjaga bentuk `01`. |
| `rw` | `string(3)` | Selalu `18` untuk saat ini. |

*Unique:* `(posyandu_id, rt, rw)`

### `pengguna_posyandu`

Keanggotaan akun ke cluster. Akun operasional memiliki satu baris untuk satu Posyandu/RW; Mirae sebagai superadmin global tidak memiliki baris keanggotaan.

| Kolom | Tipe | Aturan |
|---|---|---|
| `pengguna_id` | FK → `pengguna` | Bagian dari primary key; dihapus saat akun dihapus. |
| `posyandu_id` | FK → `posyandu` | Cluster akses akun. |
| `created_at` | `timestamptz` | Waktu keanggotaan dibuat. |

*Primary key:* `(pengguna_id, posyandu_id)` · *Index:* `(posyandu_id, pengguna_id)`

`pengguna.super_admin` membedakan superadmin global dari Admin Posyandu. Hanya Mirae ditandai global melalui migrasi `021_super_admin_global.sql`; perubahan ini tidak mengubah kata sandi atau hash akun.

`pengguna.boleh_lihat_data` (migrasi `038_boleh_lihat_data.sql`, bawaan `false`) dicentang admin agar kader boleh melihat Beranda, Data Balita, dan Detail Balita di web. Hanya bermakna untuk kader dan KMS; akses tablet (token Bearer) tidak terpengaruh.

### `orang_tua`

| Kolom | Tipe | Aturan |
|---|---|---|
| `nik` | `string(16)` `nullable` | *Unique*, boleh `NULL` (DR-02). |
| `id_keluarga` | `uuid` | ID keluarga terpisah dari NIK; beberapa anak/orang tua dapat berbagi ID ini. |
| `nama` | `string` | Data sumber memuat bentuk `AYAH - IBU` dalam satu sel. Disimpan apa adanya; pemisahan menjadi dua entitas ditunda sampai ada kebutuhan nyata. |
| `kb_ibu` | `boolean` `nullable` | Status keikutsertaan KB ibu (`true` = Iya, `false` = Tidak, `NULL` = Belum tercatat). Ditambahkan pada migrasi `024_kb_ibu.sql`. |

### `anak`

| Kolom | Tipe | Aturan |
|---|---|---|
| `nik` | `string(16)` `nullable` | *Unique*, boleh `NULL` (DR-01, DR-02). |
| `id_publik` | `uuid` | ID anak stabil dan unik untuk integrasi web/tablet; tidak menggantikan `id` internal atau NIK. |
| `nama` | `string` | Nama sebagaimana tertulis di sumber. |
| `nama_baku` | `string` | Nama yang sudah dibakukan, dipakai untuk pencarian dan pencocokan. Berasal dari kolom `NAMA_BAKU` arsip; bila kosong, diisi dari `nama`. |
| `tgl_lahir` | `date` | Wajib. Tanpa ini status gizi tidak dapat dihitung. |
| `jk` | `enum('L','P')` | Wajib. |
| `bb_lahir_kg` | `decimal(5,2)` `nullable` | **Kilogram.** Nilai sumber bersatuan gram (mis. `2986`) menjadi konflik impor, bukan dikonversi diam-diam. |
| `buku_kia`, `imd` | `boolean` | Sumber memuat teks `ada`/kosong; dinormalisasi saat impor. |
| `status` | `enum` | `aktif`, `lulus` (> 60 bulan), `pindah`, `meninggal`. Hanya `aktif` yang masuk hitungan sasaran (S). |

*Unique:* `nik` (mengizinkan banyak `NULL`)
*Index:* `nama_baku`, `wilayah_rt_id`, `tgl_lahir`

NIK anak mengidentifikasi anak dan tidak boleh dipakai bersama oleh saudara. NIK orang tua berada di `orang_tua`, sehingga dapat sama-sama dirujuk oleh beberapa anak. `id_keluarga` adalah pengelompokan keluarga yang terpisah dari kedua NIK; riwayat ukur tetap terikat ke `anak.id` masing-masing.

### `periode`

| Kolom | Tipe | Aturan |
|---|---|---|
| `bulan` | `tinyint` | 1–12. |
| `tahun` | `smallint` | |
| `tanggal_kegiatan` | `date` `nullable` | Tanggal penimbangan. Boleh kosong untuk periode hasil impor arsip. |

*Unique:* `(posyandu_id, bulan, tahun)`

### `pengukuran`

| Kolom | Tipe | Aturan |
|---|---|---|
| `tanggal_ukur` | `date` | Wajib. Bersama `anak.tgl_lahir` menentukan umur (DR-03). |
| `bb_kg` | `decimal(5,2)` `nullable` | Kosong berbeda dari nol (DR-04). |
| `tinggi_cm` | `decimal(5,1)` `nullable` | Nilai ukur asli, sebelum konversi PB↔TB. |
| `jenis_ukur` | `enum('PB','TB')` `nullable` | DR-05. `NULL` berarti tidak diketahui; perhitungan mengasumsikan dari umur dan mencatat asumsinya. |
| `ntob_raw` | `string(8)` `nullable` | Nilai mentah dari sumber, sudah di-*trim*. **Tidak ada logika turunan** sampai definisinya dikonfirmasi (DR-08). |
| `status_kehadiran` | `enum` | `hadir`, `tidak_hadir`, `pindah`, `tidak_dapat_diukur`. Menampung teks seperti `PINDAH RUMAH` yang di sumber menempati kolom berat (DR-04). |
| `sumber` | `enum` | `import`, `manual`, `tablet`. Membuat asal setiap rekam dapat ditelusuri dan membuat pengiriman ulang bersifat *idempotent*. |

*Unique:* `(anak_id, periode_id)` — DR-10
*Index:* `periode_id`, `tanggal_ukur`

### `penilaian_gizi`

| Kolom | Tipe | Aturan |
|---|---|---|
| `standar_versi` | `string(20)` | Mis. `WHO-2006`. DR-06. |
| `indeks` | `enum` | `BB_U`, `TB_U`, `BB_TB`, `IMT_U`, `LILA_U`, `LIKA_U`. |
| `z_score` | `decimal(6,3)` `nullable` | `NULL` bila prasyarat tidak lengkap (DR-07). |
| `kategori` | `string(40)` `nullable` | Label PMK 2/2020. `NULL` untuk `LILA_U` sampai OI-04 selesai. |
| `tidak_wajar` | `boolean` | Nilai di luar rentang biologis WHO. Ditandai, bukan dibuang. |
| `catatan_perhitungan` | `json` `nullable` | Mis. `{"jenis_ukur":"diasumsikan dari umur"}`. Membuat asumsi terlihat, bukan tersembunyi. |

*Unique:* `(pengukuran_id, indeks, standar_versi)`

### `standar_lms`

| Kolom | Tipe | Aturan |
|---|---|---|
| `versi` | `string(20)` | `WHO-2006`. Versi baru ditambahkan, tidak menimpa. |
| `kunci` | `decimal(5,1)` | Umur dalam bulan (indeks `*_U`) atau panjang/tinggi cm (`BB_TB`). |
| `l`, `m`, `s` | `decimal(10,6)` | Disimpan **per baris**, bukan per tabel — lihat temuan OI-05 di [`rujukan/antropometri.md`](rujukan/antropometri.md). |

*Unique:* `(versi, indeks, jk, kunci)`
Isi awal: 906 baris.

### `layanan`

Satu tabel untuk imunisasi, Vitamin A, dan obat cacing, dibedakan kolom `jenis`. Tiga tabel terpisah tidak menyediakan apa pun yang tidak disediakan satu kolom enum, sementara ketiganya sama-sama berupa "anak menerima sesuatu pada suatu periode".

| Kolom | Tipe | Aturan |
|---|---|---|
| `jenis` | `enum` | `imunisasi`, `vitamin_a`, `obat_cacing`. |
| `keterangan` | `string` `nullable` | Nama antigen atau dosis. |
| `periode_id` | FK `nullable` | Boleh kosong untuk layanan di luar jadwal Posyandu. |

### `import_batch`, `import_konflik`

Jejak audit impor (DR-09). `import_konflik.jenis`: `nik_ganda`, `tgl_lahir_bentrok`, `nama_mirip`, `satuan_meragukan`, `nilai_bukan_angka`, `anak_tidak_dikenal`.

### `berkas_sasaran`

Berkas Data Sasaran asli dari Puskesmas, satu per periode, ditambahkan pada migrasi `042_berkas_sasaran.sql`. Disimpan saat impor dan diganti oleh unggahan terakhir. Tombol **Unduh Data Sasaran** di Laporan mengisi kolom ukurnya pada salinan; berkas tersimpan tidak pernah diubah.

| Kolom | Tipe | Aturan |
|---|---|---|
| `periode_id` | PK, FK → `periode` | `ON DELETE CASCADE`. |
| `nama_file`, `sheet` | `text` | Nama berkas dan sheet yang diimpor. |
| `isi` | `bytea` | Isi `.xlsx`, paling besar 3 MB. |
| `diunggah_oleh` | FK → `pengguna` `nullable` | Kosong bila disimpan lewat `db/simpan-berkas-sasaran.ts`. |

Periode yang diimpor sebelum migrasi ini belum punya berkas. Simpan dengan `db/simpan-berkas-sasaran.ts`; impor ulang juga bisa, tetapi menimpa profil balita dengan isi Excel dan membuka kembali sesi.

### `cakupan_hari_h`

Rekap kehadiran fisik hari H per RT untuk periode tertentu. Digunakan untuk menghitung *Real D/S* (kehadiran riil hari H) disandingkan dengan D/S keseluruhan (termasuk sweeping). Ditambahkan pada migrasi `025_cakupan_hari_h.sql` dan `026_cakupan_hari_h_audit_id.sql`.

| Kolom | Tipe | Aturan |
|---|---|---|
| `id` | `bigint` | Generated always as identity unique, identitas baris untuk audit. |
| `periode_id` | FK → `periode` | Periode kegiatan Posyandu (`ON DELETE CASCADE`). |
| `wilayah_rt_id` | FK → `wilayah_rt` | RT sasaran. |
| `tanggal_hari_h` | `date` | Tanggal pelaksanaan hari kegiatan. |
| `jumlah_hadir` | `integer` | Jumlah balita hadir fisik di meja posyandu (0 s.d. 100.000). |
| `dicatat_oleh` | FK → `pengguna` `nullable` | Petugas pencatat konfirmasi (`ON DELETE SET NULL`). |

*Primary key:* `(periode_id, wilayah_rt_id)` · *Audit:* trigger `cakupan_hari_h_catat_audit` aktif.

### `perangkat_posyandu`

Merekam laporan status perangkat (tablet Android & browser web) yang terhubung. Ditambahkan pada migrasi `022_status_perangkat_posyandu.sql`.

| Kolom | Tipe | Aturan |
|---|---|---|
| `pengguna_id` | FK → `pengguna` | Pengguna yang sedang masuk. |
| `device_id` | `text` | Pengenal unik perangkat (UUID per instalasi/browser). |
| `posyandu_id` | FK → `posyandu` `nullable` | Wilayah Posyandu binaan akun. |
| `device_name` | `text` | Nama model (mis. `Samsung SM-S711B`) atau browser. |
| `app_version` | `text` | Versi APK (mis. `1.12.4`) atau versi Web. |
| `transport` | `text` | Jalur koneksi: `lan`, `cloudflare`, atau `direct`. |
| `last_seen_at` | `timestamptz` | Waktu ping heartbeat terakhir diterima server. |

*Primary key:* `(pengguna_id, device_id)`. Perangkat dianggap online bila `last_seen_at <= 45 detik`, siaga bila `<= 120 detik`, dan offline bila lebih dari 120 detik.

### `pelatihan_sesi`

Metadata kendali sesi mode simulasi/pelatihan kader. Ditambahkan pada migrasi `027_pelatihan.sql`.

| Kolom | Tipe | Aturan |
|---|---|---|
| `id` | `uuid` PK | ID sesi pelatihan. |
| `nomor` | `bigint` | Generated always as identity unique. |
| `skema` | `text` UNIQUE | Nama skema PostgreSQL khusus sesi: `latihan_<uuid_32hex>`. |
| `periode_id` | FK → `periode` | Periode sumber yang disalin sasaran pelatihannya. |
| `dibuat_oleh` | FK → `pengguna` | Superadmin pembuat sesi (hanya `super_admin=true`). |
| `jumlah_sasaran` | `integer` | Jumlah sasaran anak latihan yang disalin. |
| `mulai_pada` | `timestamptz` | Waktu sesi dimulai. |
| `selesai_pada` | `timestamptz` `nullable` | Waktu sesi diakhiri (`NULL` bila sedang aktif). |

*Aturan integritas:* indeks unik parsial `pelatihan_satu_aktif` memastikan **hanya ada satu sesi aktif** pada satu waktu di server.

### `percobaan_masuk`

Salinan hitungan pembatas percobaan masuk (`server/src/http/batas-masuk.ts`) agar tidak hilang saat server dinyalakan ulang. Ditambahkan pada migrasi `039_percobaan_masuk.sql`. Server membaca isinya sekali saat menyala, lalu menulis perubahan di latar belakang; hitungan yang sedang dipakai tetap ada di memori.

| Kolom | Tipe | Aturan |
|---|---|---|
| `kunci` | `text` PK | `akun\|<username>`, `ip\|<alamat>`, atau `perangkat\|<username>\|<id perangkat>`. Username disimpan huruf kecil, terdaftar atau tidak. |
| `gagal` | `integer` | Jumlah salah yang masih berlaku (≥ 0). |
| `terakhir` | `timestamptz` | Waktu percobaan terakhir; dasar hitungan jeda. |
| `kedaluwarsa` | `timestamptz` | Hitungan akun 24 jam, IP 15 menit, penanda perangkat 180 hari sejak masuk terakhir. |

RLS menyala tanpa policy, dan hak `anon`/`authenticated` dicabut: hanya server (pemilik tabel) yang membaca dan menulis. Tabel ini memuat username yang pernah dicoba dan alamat IP, jadi termasuk data pribadi; baris kedaluwarsa dihapus setiap server menyala.

---

## Skema Dinamis Mode Pelatihan (Dual-Schema Sandbox `latihan_<uuid>`)

Untuk menjamin keamanan data riil Posyandu tanpa risiko salah hapus atau polusi saat kader berlatih:
1. Saat sesi dimulai via `POST /api/v1/pelatihan/mulai`, server membuat skema PostgreSQL baru: `latihan_<uuid>`.
2. Struktur tabel clone dari skema `public` dibuat di dalam skema tersebut.
3. Sasaran anak disalin dengan NIK khusus berawalan `0099...` dan nama keluarga yang disamarkan.
4. Token sesi yang masuk dalam mode latihan diberi tanda konteks sandbox. Seluruh query dialihkan secara dinamis dengan mengeset `search_path = latihan_<uuid>` pada koneksi transaksi.
5. Saat superadmin mengakhiri sesi via `POST /api/v1/pelatihan/akhiri`, server menghapus skema latihan. Metadata minimal sesi dipertahankan; lihat [panduan sesi pelatihan](sesi-pelatihan.md).

---

### `audit`

Jejak perubahan (DR-09). Diisi **trigger**, bukan kode aplikasi, sehingga tidak ada jalur mutasi yang bisa lupa mencatat — termasuk perubahan lewat `psql` langsung. Keputusannya di [ADR-0007](adr/0007-jejak-audit-lewat-trigger.md).

| Kolom | Tipe | Aturan |
|---|---|---|
| `tabel`, `baris_id` | `text`, `bigint` | Baris mana yang berubah. Bukan *foreign key*: jejaknya harus bertahan setelah barisnya dihapus |
| `aksi` | `text` | `insert`, `update`, atau `delete` |
| `sebelum`, `sesudah` | `jsonb` | Snapshot baris, **kecuali `pengguna.kata_sandi_hash`**. `sebelum` NULL pada insert, `sesudah` NULL pada delete. Perubahan sandi tetap menghasilkan audit tanpa hash |
| `pengguna_id` | FK → `pengguna` `nullable` | `ON DELETE SET NULL` — menghapus akun tidak menghapus jejaknya. Kosong untuk perubahan dari baris perintah |
| `sumber` | `text` | Mis. `aplikasi`, `cli`, `hitung-gizi`. `tidak diketahui` bila aplikasi tidak menyetelnya |
| `pada` | `timestamptz` | Waktu peristiwa di database, memakai `clock_timestamp()` |

*Index:* `(tabel, baris_id, pada DESC)` dan `(pengguna_id, pada DESC)` — dua bentuk pertanyaan yang nyata: riwayat satu baris, dan apa yang dikerjakan satu pengguna.

**Tabel yang diaudit:** `anak`, `orang_tua`, `pengukuran`, `layanan`, `periode`, `wilayah_rt`, `pengguna`, `cakupan_hari_h`.

`penilaian_gizi` sengaja di luar daftar: ia hasil turunan yang dihitung ulang setiap kali nilai ukur dikoreksi, dan menghitung ulang satu periode 101 anak menulis sekitar 1.200 baris untuk angka yang dapat dihasilkan ulang kapan saja.

Tabel ini tidak pernah menghapus isinya sendiri. Kebijakan retensinya menunggu [OI-10](pertanyaan-terbuka.md).

Migrasi `004_audit.sql` mulai merekam perubahan setelah dipasang; data lama tidak mendapat riwayat buatan. Update tanpa perubahan tidak menambah audit. Perubahan data dan audit commit atau rollback bersama. Menghapus akun pelaku mengosongkan `pengguna_id`, termasuk pada peristiwa penghapusan akun sendiri.

Perilaku snapshot tanpa hash, waktu peristiwa, dan penghapusan akun sendiri berlaku setelah migrasi `005_audit_tanpa_hash_sandi.sql`. Migrasi ini juga menghapus kolom hash dari snapshot pengguna yang telanjur dicatat versi 004, tanpa mengubah kolom lain maupun menghapus peristiwa audit.

Audit mencakup INSERT/UPDATE/DELETE biasa, termasuk soft delete lewat UPDATE. Akses baca dan TRUNCATE tidak dicatat. Pemilik database masih dapat mengubah audit atau menonaktifkan trigger; ini bukan perlindungan antimanipulasi. Identitas pelaku berasal dari konteks yang diberikan aplikasi, bukan hasil autentikasi oleh trigger. Cara mengirim konteks ada di [Arsitektur](arsitektur.md#transaksi-dan-audit).

## Enum

Enum berupa *union type* TypeScript, bukan `string` bebas — di `server/src/antropometri/indeks.ts`, `server/src/auth/peran.ts`, dan `client/src/types/posyandu.ts`. Bukan `enum` TypeScript: Node menjalankan berkas `.ts` dengan membuang anotasi tipe, dan `enum` bukan sintaks yang dapat dibuang begitu saja (`erasableSyntaxOnly`).

Di basis data nilainya tersimpan sebagai `text` dengan `CHECK`, bukan tipe enum PostgreSQL: menambah satu nilai pada `CHECK` adalah satu `ALTER`, sedangkan pada tipe enum ia menyeret dependensi tipe. Tersimpan sebagai teks juga agar terbaca saat inspeksi manual.

## Panggilan KMS migrasi 030

`pengguna_posyandu.meja_kms` menyimpan nomor meja 1–99 atau NULL. `antrean_layanan.meja_kms` menyimpan meja peserta aktif dan `tiba_kms` mencatat kedatangannya; kedatangan mensyaratkan meja. Indeks unik parsial membatasi satu antrean yang belum selesai atau dibatalkan per periode, tanggal dan meja.

Tabel `panggilan_kms` menyimpan `id`, `antrean_id`, `nomor`, dan `meja`. Penghapusan antrean menghapus catatan panggilannya. Nama tidak disalin ke tabel ini: API mengambil nama balita yang terhubung saat membaca panggilan. Row-level security diaktifkan. Lihat [kontrak API](SIMPATIK_Posyandu_REST_API_Contract.md#34-antrean--pemeriksaan-kms-real-time) untuk akses dan respons.

Migrasi 033 mencatat petugas KMS pada antrean. Migrasi 034 menambahkan struktur panggilan meja pada skema pelatihan yang sudah aktif saat migrasi 030 dijalankan.

---
