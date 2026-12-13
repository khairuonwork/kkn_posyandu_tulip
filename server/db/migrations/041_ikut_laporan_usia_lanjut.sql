CREATE TABLE ikut_laporan_periode (
    anak_id bigint NOT NULL REFERENCES anak(id) ON DELETE CASCADE,
    periode_id bigint NOT NULL REFERENCES periode(id) ON DELETE CASCADE,
    ditetapkan_oleh bigint REFERENCES pengguna(id) ON DELETE SET NULL,
    ditetapkan_pada timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (anak_id, periode_id)
);
ALTER TABLE ikut_laporan_periode ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE latihan record;
BEGIN
    FOR latihan IN SELECT skema FROM pelatihan_sesi
        WHERE selesai_pada IS NULL AND skema ~ '^latihan_[a-f0-9]{32}$'
    LOOP
        EXECUTE format('CREATE TABLE IF NOT EXISTS %I.ikut_laporan_periode (anak_id bigint NOT NULL REFERENCES %I.anak(id) ON DELETE CASCADE, periode_id bigint NOT NULL REFERENCES %I.periode(id) ON DELETE CASCADE, ditetapkan_oleh bigint REFERENCES %I.pengguna(id) ON DELETE SET NULL, ditetapkan_pada timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (anak_id, periode_id))', latihan.skema, latihan.skema, latihan.skema, latihan.skema);
        EXECUTE format('ALTER TABLE %I.ikut_laporan_periode ENABLE ROW LEVEL SECURITY', latihan.skema);
    END LOOP;
END $$;
