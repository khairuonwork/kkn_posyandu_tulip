-- Berkas Data Sasaran asli dari Puskesmas, satu per periode. Laporan mengisi
-- kolom ukurnya saat diunduh; berkas di sini tidak pernah diubah. Kolom lain di
-- berkas itu (imunisasi, ASI, KPSP, desil) tidak ada di tabel mana pun.
CREATE TABLE berkas_sasaran (
    periode_id     bigint PRIMARY KEY REFERENCES periode(id) ON DELETE CASCADE,
    nama_file      text NOT NULL,
    sheet          text NOT NULL,
    isi            bytea NOT NULL,
    diunggah_oleh  bigint REFERENCES pengguna(id) ON DELETE SET NULL,
    diunggah_pada  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE berkas_sasaran ENABLE ROW LEVEL SECURITY;

-- Sesi latihan yang sudah aktif tidak otomatis mengikuti tabel publik baru.
DO $$
DECLARE latihan record;
BEGIN
    FOR latihan IN SELECT skema FROM pelatihan_sesi
        WHERE selesai_pada IS NULL AND skema ~ '^latihan_[a-f0-9]{32}$'
    LOOP
        EXECUTE format('CREATE TABLE IF NOT EXISTS %I.berkas_sasaran (periode_id bigint PRIMARY KEY REFERENCES %I.periode(id) ON DELETE CASCADE, nama_file text NOT NULL, sheet text NOT NULL, isi bytea NOT NULL, diunggah_oleh bigint REFERENCES %I.pengguna(id) ON DELETE SET NULL, diunggah_pada timestamptz NOT NULL DEFAULT now())', latihan.skema, latihan.skema, latihan.skema);
        EXECUTE format('ALTER TABLE %I.berkas_sasaran ENABLE ROW LEVEL SECURITY', latihan.skema);
    END LOOP;
END $$;
