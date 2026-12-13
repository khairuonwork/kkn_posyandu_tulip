/**
 * Query baca untuk sumber daya anak milik REST API Portal.
 *
 * Batas RT selalu menjadi bagian query. Controller tidak boleh menjadi satu-
 * satunya tempat penyaringannya, karena rute baru mudah lupa menambah filter.
 */

import type { Pool, PoolClient } from "pg";

import type { PenggunaAktif } from "../auth/peran.ts";
import { rtYangBolehDilihat } from "../auth/peran.ts";
import { nomorAntreanKosong } from "./antrean-repository.ts";
import { umurBulanPada } from "../antropometri/penilaian-gizi.ts";
import { ntRiwayat } from "../services/laporan-pertumbuhan-bulanan.ts";

const tanggalJakarta = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta", dateStyle: "short" });

export type AnakRingkas = {
    id: number;
    idPublik: string;
    keluargaId: string | null;
    nik: string | null;
    nama: string;
    tglLahir: string;
    jk: "L" | "P";
    rt: string | null;
    namaOrtu: string | null;
    status: string;
    aktifPeriode?: boolean;
    tanggalAcuan?: string;
    pengukuranTerakhir: string | null;
    bbKg: number | null;
    tinggiCm: number | null;
    kategoriGizi: string | null;
    perluPerhatian: boolean;
    risikoLahir: string | null;
    indeksPemicu: string | null;
    kategoriPemicu: string | null;
    /** Hanya pada daftar: catatan pengukuran bulan yang dipilih. */
    catatanPendaftaran?: string | null;
    catatanKms?: string | null;
};

export type AnakDetail = Omit<
    AnakRingkas,
    | "bbKg"
    | "tinggiCm"
    | "kategoriGizi"
    | "perluPerhatian"
    | "risikoLahir"
    | "indeksPemicu"
    | "kategoriPemicu"
> & {
    namaOrtu: string | null;
    nikOrtu: string | null;
    anakKe: number | null;
    bbLahirKg: number | null;
    pbLahirCm: number | null;
    bukuKia: boolean;
    imd: boolean;
    kbIbu: boolean | null;
    jenisKb: string | null;
    gng: 'G' | 'NG' | null;
    desilKelompok: '6-10' | null;
    desil: number | null;
    noWa: string | null;
};

export type PerubahanProfilAnak = {
    kbIbu?: boolean | null;
    jenisKb?: string | null;
    gng?: 'G' | 'NG' | null;
    desilKelompok?: '6-10' | null;
    desil?: number | null;
    periodeId?: string;
    nama: string;
    nik: string | null;
    namaOrtu: string;
    noWa: string | null;
    rt: string;
    jk: "L" | "P";
    tglLahir: string;
    anakKe: number | null;
    bbLahirKg: number | null;
    bukuKia: boolean;
};

export type PengukuranRingkas = {
    id: number;
    periodeId: string;
    tanggalUkur: string;
    bbKg: number | null;
    tinggiCm: number | null;
    jenisUkur: "PB" | "TB" | null;
    lilaCm: number | null;
    likaCm: number | null;
    statusKehadiran: string;
    sumber: string;
    catatan: string | null;
    catatanKhusus: string | null;
    catatanKms: string | null;
    ntob: string | null;
    penilaian: Record<
        string,
        { z: number; kategori: string | null; tidakWajar: boolean }
    >;
};

export type AnakLapangan = {
    nik: string;
    nama: string;
    tglLahir: string;
    jk: "L" | "P";
    namaOrtu: string;
    rt: string;
};

export type PengukuranLapangan = {
    idPengukuran: string;
    anakId: number | null;
    nik: string | null;
    tanggalUkur: string;
    bbKg: number | null;
    tinggiCm: number | null;
    jenisUkur: "PB" | "TB";
    lilaCm: number | null;
    likaCm: number | null;
    ntob: string | null;
    statusKehadiran: "hadir" | "tidak_hadir" | "pindah" | "tidak_dapat_diukur";
    /** Catatan/pengamatan khusus dari meja pencatatan; undefined = tidak diubah. */
    catatanKhusus?: string | null;
};

type Halaman = { halaman: number; ukuran: number };

const KOLOM_RINGKAS = `
    a.id,
    a.id_publik AS "idPublik",
    o.id_keluarga AS "keluargaId",
    a.nik,
    a.nama,
    to_char(a.tgl_lahir, 'YYYY-MM-DD') AS "tglLahir",
    a.jk,
    w.rt,
    o.nama AS "namaOrtu",
    a.status,
    to_char(p.tanggal_ukur, 'YYYY-MM-DD') AS "pengukuranTerakhir",
    p.bb_kg::float8 AS "bbKg",
    p.tinggi_cm::float8 AS "tinggiCm",
    gizi_bb_tb.kategori AS "kategoriGizi",
    (gizi_pemicu.indeks IS NOT NULL) AS "perluPerhatian",
    CASE
        WHEN a.bb_lahir_kg < 2.5 AND NOT a.buku_kia THEN 'BBLR · belum punya Buku KIA'
        WHEN a.bb_lahir_kg < 2.5 THEN 'Riwayat BBLR'
        WHEN NOT a.buku_kia THEN 'Belum punya Buku KIA'
        ELSE NULL
    END AS "risikoLahir",
    gizi_pemicu.indeks AS "indeksPemicu",
    gizi_pemicu.kategori AS "kategoriPemicu"
`;

function batasRt(pengguna: PenggunaAktif): string | null {
    return rtYangBolehDilihat(pengguna);
}

export async function daftar(
    pool: Pool,
    pengguna: PenggunaAktif,
    cari: string,
    { halaman, ukuran }: Halaman,
    periode?: string,
): Promise<{ items: AnakRingkas[]; total: number }> {
    const rt = batasRt(pengguna);
    const pola = `%${cari.toLocaleLowerCase("id-ID")}%`;
    const dasar = `
        FROM anak a
        LEFT JOIN orang_tua o ON o.id = a.orang_tua_id
        LEFT JOIN wilayah_rt w ON w.id = a.wilayah_rt_id
        LEFT JOIN LATERAL (
            SELECT coalesce(pe.tanggal_kegiatan,
                       (SELECT max(pm.tanggal_ukur) FROM pengukuran pm WHERE pm.periode_id=pe.id),
                       (make_date(pe.tahun,pe.bulan,1)+interval '1 month - 1 day')::date) AS tanggal,
                   pe.id
              FROM periode pe
             WHERE to_char(make_date(pe.tahun,pe.bulan,1),'YYYY-MM')=$8
               AND pe.posyandu_id=w.posyandu_id
             ORDER BY pe.id DESC LIMIT 1
        ) periode_pilih ON true
        LEFT JOIN LATERAL (
            SELECT p.id, p.tanggal_ukur, p.bb_kg, p.tinggi_cm
              FROM pengukuran p
             WHERE p.anak_id = a.id
               AND p.status_kehadiran = 'hadir'
               AND ($8::text IS NULL OR p.tanggal_ukur <= coalesce(periode_pilih.tanggal, (($8 || '-01')::date + interval '1 month - 1 day')::date))
             ORDER BY p.tanggal_ukur DESC, p.id DESC
             LIMIT 1
        ) p ON true
        LEFT JOIN LATERAL (
            SELECT pg.kategori
              FROM penilaian_gizi pg
             WHERE pg.pengukuran_id = p.id AND pg.indeks = 'BB_TB'
               AND NOT pg.tidak_wajar
             ORDER BY pg.dihitung_pada DESC, pg.id DESC
             LIMIT 1
        ) gizi_bb_tb ON true
        LEFT JOIN LATERAL (
            SELECT pg.indeks, pg.kategori
              FROM penilaian_gizi pg
             WHERE pg.pengukuran_id = p.id
               AND NOT pg.tidak_wajar
               AND pg.kategori IS NOT NULL
               AND pg.kategori NOT IN ('Normal', 'Gizi baik', 'Berat badan normal')
             ORDER BY CASE pg.indeks
                          WHEN 'BB_TB' THEN 1 WHEN 'BB_U' THEN 2
                          WHEN 'TB_U' THEN 3 WHEN 'IMT_U' THEN 4
                          WHEN 'LILA_U' THEN 5 ELSE 6
                      END,
                      pg.dihitung_pada DESC, pg.id DESC
             LIMIT 1
        ) gizi_pemicu ON true
        LEFT JOIN LATERAL (
            -- Hanya rekam bulan yang dipilih: catatan bulan lalu tidak dibawa.
            SELECT nullif(trim(cp.catatan_khusus), '') AS pendaftaran,
                   nullif(trim(cp.catatan_kms), '') AS kms
              FROM pengukuran cp
             WHERE cp.anak_id = a.id AND cp.periode_id = periode_pilih.id
             ORDER BY cp.tanggal_ukur DESC, cp.id DESC
             LIMIT 1
        ) catatan_periode ON true
        WHERE a.deleted_at IS NULL
          AND ($1::text IS NULL OR w.rt = $1)
          AND ($2 = '' OR a.nama_baku LIKE $3 OR a.nik LIKE $2)
          AND ($6::boolean OR w.posyandu_id=ANY($7::bigint[]))
    `;
    const offset = (halaman - 1) * ukuran;

    const [data, hitung] = await Promise.all([
        pool.query<AnakRingkas>(
            `SELECT ${KOLOM_RINGKAS},
                to_char(coalesce(periode_pilih.tanggal, (($8 || '-01')::date + interval '1 month - 1 day')::date, CURRENT_DATE), 'YYYY-MM-DD') AS "tanggalAcuan",
                catatan_periode.pendaftaran AS "catatanPendaftaran",
                catatan_periode.kms AS "catatanKms",
                CASE WHEN $8::text IS NULL THEN a.status='aktif' ELSE
                    a.tgl_lahir <= periode_pilih.tanggal
                    AND (
                        (
                            EXISTS (SELECT 1 FROM ikut_laporan_periode ilp WHERE ilp.anak_id=a.id AND ilp.periode_id=periode_pilih.id)
                            AND NOT EXISTS (SELECT 1 FROM sasaran sb WHERE sb.anak_id=a.id AND sb.periode_id=periode_pilih.id AND sb.status IN ('batal','pindah'))
                        )
                        OR (
                            a.tgl_lahir + interval '60 months' > periode_pilih.tanggal
                            AND (
                                EXISTS (SELECT 1 FROM sasaran s WHERE s.anak_id=a.id AND s.periode_id=periode_pilih.id AND s.status<>'batal')
                                OR EXISTS (SELECT 1 FROM pengukuran baru WHERE baru.anak_id=a.id AND baru.periode_id=periode_pilih.id AND upper(trim(baru.ntob_raw)) IN ('B','BARU'))
                                OR (to_char(a.created_at AT TIME ZONE 'Asia/Jakarta','YYYY-MM')=$8 AND a.status='aktif'
                                    AND NOT EXISTS (SELECT 1 FROM pengukuran lama JOIN periode pl ON pl.id=lama.periode_id WHERE lama.anak_id=a.id AND make_date(pl.tahun,pl.bulan,1)<($8 || '-01')::date)
                                    AND NOT EXISTS (SELECT 1 FROM sasaran lama JOIN periode pl ON pl.id=lama.periode_id WHERE lama.anak_id=a.id AND make_date(pl.tahun,pl.bulan,1)<($8 || '-01')::date))
                            )
                        )
                    )
                    AND NOT EXISTS (
                        SELECT 1 FROM sasaran pindah JOIN periode pp ON pp.id=pindah.periode_id
                         WHERE pindah.anak_id=a.id AND pindah.status='pindah'
                           AND make_date(pp.tahun,pp.bulan,1) < ($8 || '-01')::date
                           AND NOT EXISTS (SELECT 1 FROM pengukuran kembali JOIN periode pk ON pk.id=kembali.periode_id
                               WHERE kembali.anak_id=a.id AND kembali.status_kehadiran='hadir'
                                 AND make_date(pk.tahun,pk.bulan,1) > make_date(pp.tahun,pp.bulan,1)
                                 AND make_date(pk.tahun,pk.bulan,1) <= ($8 || '-01')::date)
                    )
                    AND NOT EXISTS (
                        SELECT 1 FROM pengukuran pindah JOIN periode pp ON pp.id=pindah.periode_id
                         WHERE pindah.anak_id=a.id AND pindah.status_kehadiran='pindah'
                           AND make_date(pp.tahun,pp.bulan,1) < ($8 || '-01')::date
                           AND NOT EXISTS (SELECT 1 FROM pengukuran kembali JOIN periode pk ON pk.id=kembali.periode_id
                               WHERE kembali.anak_id=a.id AND kembali.status_kehadiran='hadir'
                                 AND make_date(pk.tahun,pk.bulan,1) > make_date(pp.tahun,pp.bulan,1)
                                 AND make_date(pk.tahun,pk.bulan,1) <= ($8 || '-01')::date)
                    )
                END AS "aktifPeriode" ${dasar}
             ORDER BY a.nama_baku, a.id
             LIMIT $4 OFFSET $5`,
            [rt, cari, pola, ukuran, offset, pengguna.superAdmin ?? false, pengguna.posyanduIds ?? [], periode ?? null],
        ),
        pool.query<{ total: number }>(
            `SELECT count(*)::int AS total
             FROM anak a
             LEFT JOIN wilayah_rt w ON w.id = a.wilayah_rt_id
             WHERE a.deleted_at IS NULL
               AND ($1::text IS NULL OR w.rt = $1)
               AND ($2 = '' OR a.nama_baku LIKE $3 OR a.nik LIKE $2)
               AND ($4::boolean OR w.posyandu_id=ANY($5::bigint[]))`,
            [rt, cari, pola, pengguna.superAdmin ?? false, pengguna.posyanduIds ?? []],
        ),
    ]);

    return { items: data.rows, total: hitung.rows[0]?.total ?? 0 };
}

export async function ambil(
    pool: Pool,
    pengguna: PenggunaAktif,
    id: number,
    periode?: string,
): Promise<AnakDetail | null> {
    const rt = batasRt(pengguna);
    const { rows } = await pool.query<AnakDetail>(
        `SELECT a.id, a.id_publik AS "idPublik", o.id_keluarga AS "keluargaId",
                a.nik, a.nama,
                to_char(a.tgl_lahir, 'YYYY-MM-DD') AS "tglLahir",
                a.jk, w.rt, a.status,
                max(p.updated_at) AS "pengukuranTerakhir",
                o.nama AS "namaOrtu", o.nik AS "nikOrtu", o.no_wa AS "noWa",
                a.anak_ke AS "anakKe",
                a.bb_lahir_kg::float8 AS "bbLahirKg", a.pb_lahir_cm::float8 AS "pbLahirCm",
                a.buku_kia AS "bukuKia", a.imd, o.kb_ibu AS "kbIbu", o.jenis_kb AS "jenisKb",
                (SELECT sf.gng FROM sumber_f1 sf WHERE sf.anak_id=a.id
                    AND ($5::text IS NULL OR sf.periode<=$5)
                    AND (sf.desil IS NOT NULL OR sf.gng IS NOT NULL OR sf.sumber LIKE 'Profil Anak%')
                    ORDER BY sf.periode DESC LIMIT 1) AS gng,
                (SELECT sf.desil_kelompok FROM sumber_f1 sf WHERE sf.anak_id=a.id
                    AND ($5::text IS NULL OR sf.periode<=$5)
                    AND (sf.desil IS NOT NULL OR sf.gng IS NOT NULL OR sf.sumber LIKE 'Profil Anak%')
                    ORDER BY sf.periode DESC LIMIT 1) AS "desilKelompok",
                (SELECT sf.desil FROM sumber_f1 sf WHERE sf.anak_id=a.id
                    AND ($5::text IS NULL OR sf.periode<=$5)
                    AND (sf.desil IS NOT NULL OR sf.gng IS NOT NULL OR sf.sumber LIKE 'Profil Anak%')
                    ORDER BY sf.periode DESC LIMIT 1) AS desil
           FROM anak a
           LEFT JOIN orang_tua o ON o.id = a.orang_tua_id
           LEFT JOIN wilayah_rt w ON w.id = a.wilayah_rt_id
           LEFT JOIN pengukuran p ON p.anak_id = a.id
          WHERE a.id = $1
            AND a.deleted_at IS NULL
            AND ($3::boolean OR w.posyandu_id=ANY($4::bigint[]))
            AND (
                $2::text IS NULL
                OR w.rt = $2
                OR EXISTS (
                    SELECT 1
                      FROM sasaran s
                     WHERE s.anak_id=a.id
                       AND s.periode_id=(
                            SELECT p.id
                              FROM periode p
                             WHERE EXISTS (
                                SELECT 1 FROM sasaran aktif
                                 WHERE aktif.periode_id=p.id
                             )
                             ORDER BY p.tahun DESC,p.bulan DESC
                             LIMIT 1
                       )
                )
            )
          GROUP BY a.id, w.rt, o.id`,
        [id, rt, pengguna.superAdmin ?? false, pengguna.posyanduIds ?? [], periode ?? null],
    );

    return rows[0] ?? null;
}

/** Kunci identitas lama sebelum koreksi dan hitung ulang dalam transaksi yang sama. */
export async function kunciDasarPenilaian(db: PoolClient, pengguna: PenggunaAktif, anakId: number) {
    const { rows } = await db.query<{jk: 'L' | 'P'; tglLahir: string}>(
        `SELECT a.jk, to_char(a.tgl_lahir, 'YYYY-MM-DD') AS "tglLahir"
           FROM anak a LEFT JOIN wilayah_rt w ON w.id=a.wilayah_rt_id
          WHERE a.id=$1 AND a.deleted_at IS NULL
            AND ($2::text IS NULL OR w.rt=$2)
            AND ($3::boolean OR w.posyandu_id=ANY($4::bigint[]))
          FOR UPDATE OF a`,
        [anakId, rtYangBolehDilihat(pengguna), pengguna.superAdmin ?? false, pengguna.posyanduIds ?? []],
    );
    return rows[0] ?? null;
}

/** Memperbarui identitas profil; layanan pemanggil menghitung ulang penilaian bila diperlukan. */
export async function ubahProfilAnak(
    db: PoolClient,
    pengguna: PenggunaAktif,
    anakId: number,
    data: PerubahanProfilAnak,
): Promise<"berhasil" | "tidak_ada" | "nik_dipakai" | "rt_tidak_ada"> {
    const rtSaatIni = rtYangBolehDilihat(pengguna);
    const anak = await db.query<{
        orangTuaId: number | null;
        rt: string | null;
        posyanduId: number | null;
    }>(
        `SELECT a.orang_tua_id AS "orangTuaId", w.rt, w.posyandu_id AS "posyanduId"
           FROM anak a LEFT JOIN wilayah_rt w ON w.id=a.wilayah_rt_id
          WHERE a.id=$1 AND a.deleted_at IS NULL
            AND ($2::text IS NULL OR w.rt=$2)
            AND ($3::boolean OR w.posyandu_id=ANY($4::bigint[]))
          FOR UPDATE OF a`,
        [anakId, rtSaatIni, pengguna.superAdmin ?? false, pengguna.posyanduIds ?? []],
    );
    const lama = anak.rows[0];
    if (lama === undefined) return "tidak_ada";

    const wilayah = await db.query<{ id: number }>(
        `SELECT id FROM wilayah_rt
          WHERE posyandu_id=$1 AND ltrim(rt,'0')=ltrim($2,'0')
          ORDER BY id LIMIT 1`,
        [lama.posyanduId, data.rt],
    );
    if (wilayah.rows[0] === undefined) return "rt_tidak_ada";

    if (data.nik !== null) {
        const bentrok = await db.query<{ ada: boolean }>(
            `SELECT EXISTS(SELECT 1 FROM anak WHERE nik=$1 AND id<>$2
                           AND deleted_at IS NULL) AS ada`,
            [data.nik, anakId],
        );
        if (bentrok.rows[0]?.ada) return "nik_dipakai";
    }

    let orangTuaId: number | null = lama.orangTuaId;
    if (data.namaOrtu !== "") {
        if (orangTuaId === null) {
            const orangTua = await db.query<{ id: number }>(
                `INSERT INTO orang_tua(nama,no_wa,kb_ibu,jenis_kb) VALUES($1,$2,$3,$4) RETURNING id`,
                [data.namaOrtu, data.noWa, data.kbIbu ?? null, data.jenisKb ?? null],
            );
            orangTuaId = orangTua.rows[0].id;
        } else {
            await db.query(
                `UPDATE orang_tua SET nama=$2,no_wa=$3,kb_ibu=CASE WHEN $5::boolean THEN $4::boolean ELSE kb_ibu END,
                    jenis_kb=CASE WHEN $7::boolean THEN $6::varchar ELSE jenis_kb END,updated_at=now() WHERE id=$1`,
                [orangTuaId, data.namaOrtu, data.noWa, data.kbIbu ?? null, data.kbIbu !== undefined, data.jenisKb ?? null, data.jenisKb !== undefined],
            );
        }
    } else {
        orangTuaId = null;
    }

    await db.query(
        `UPDATE anak SET nik=$2,orang_tua_id=$3,wilayah_rt_id=$4,nama=$5,
                nama_baku=$6,tgl_lahir=$7,jk=$8,anak_ke=$9,bb_lahir_kg=$10,
                buku_kia=$11,updated_at=now()
          WHERE id=$1`,
        [
            anakId,
            data.nik,
            orangTuaId,
            wilayah.rows[0].id,
            data.nama,
            data.nama.trim().replace(/\s+/g, " ").toLocaleLowerCase("id-ID"),
            data.tglLahir,
            data.jk,
            data.anakKe,
            data.bbLahirKg,
            data.bukuKia,
        ],
    );
    if (data.desil !== undefined || data.desilKelompok !== undefined || data.gng !== undefined) {
        await db.query(`INSERT INTO sumber_f1(anak_id,periode,desil,gng,desil_kelompok,sumber)
            VALUES($1,$2,$3,$4,$5,'Profil Anak / Kelompok Desil')
            ON CONFLICT(anak_id,periode) DO UPDATE SET desil=EXCLUDED.desil,gng=EXCLUDED.gng,
                desil_kelompok=EXCLUDED.desil_kelompok,sumber=EXCLUDED.sumber,updated_at=now()`,
            [anakId,data.periodeId,data.desil ?? null,data.desilKelompok === '6-10' ? 'NG' : data.desil == null ? data.gng ?? null : data.desil <= 4 ? 'G' : 'NG',data.desilKelompok ?? null]);
    }
    return "berhasil";
}

export async function daftarPengukuran(
    pool: Pool,
    pengguna: PenggunaAktif,
    anakId: number,
): Promise<PengukuranRingkas[] | null> {
    // Cek sumber daya lebih dulu dengan penyaring yang sama. Nilai null sengaja
    // menyatukan "tidak ada" dan "bukan RT Anda" menjadi 404.
    const anak = await ambil(pool, pengguna, anakId);
    if (anak === null) {
        return null;
    }

    const { rows } = await pool.query<PengukuranRingkas>(
        `SELECT p.id,
                to_char(make_date(pe.tahun, pe.bulan, 1), 'YYYY-MM') AS "periodeId",
                to_char(p.tanggal_ukur, 'YYYY-MM-DD') AS "tanggalUkur",
                p.bb_kg::float8 AS "bbKg", p.tinggi_cm::float8 AS "tinggiCm",
                p.jenis_ukur AS "jenisUkur", p.lila_cm::float8 AS "lilaCm",
                p.lika_cm::float8 AS "likaCm", p.status_kehadiran AS "statusKehadiran",
                p.sumber, p.catatan, p.catatan_khusus AS "catatanKhusus",
                p.catatan_kms AS "catatanKms", p.ntob_raw AS ntob,
                coalesce((
                    SELECT jsonb_object_agg(pg.indeks, jsonb_build_object(
                        'z', pg.z_score, 'kategori', pg.kategori,
                        'tidakWajar', pg.tidak_wajar
                    ))
                    FROM penilaian_gizi pg
                    WHERE pg.pengukuran_id = p.id
                      AND pg.standar_versi = 'WHO-2006'
                      AND pg.z_score IS NOT NULL
                ), '{}'::jsonb) AS penilaian
           FROM pengukuran p
           JOIN periode pe ON pe.id = p.periode_id
          WHERE p.anak_id = $1
          ORDER BY p.tanggal_ukur DESC, p.id DESC`,
        [anakId],
    );

    return ntRiwayat(anakId, (tanggal) => umurBulanPada(anak.tglLahir, tanggal), rows);
}

/** Garis WHO BB/U untuk pita KMS; parameter berasal dari database live. */
export async function garisSdBbU(pool: Pool): Promise<
    {
        jk: "L" | "P";
        umurBulan: number;
        l: number;
        m: number;
        s: number;
    }[]
> {
    const { rows } = await pool.query<{
        jk: "L" | "P";
        umurBulan: number;
        l: number;
        m: number;
        s: number;
    }>(
        `SELECT jk, kunci::int AS "umurBulan", l::float8 AS l,
                m::float8 AS m, s::float8 AS s
           FROM standar_lms
          WHERE versi = 'WHO-2006' AND indeks = 'BB_U'
            AND kunci BETWEEN 0 AND 60
          ORDER BY jk, kunci`,
    );
    return rows;
}

export async function upsertAnak(
    db: PoolClient,
    pengguna: PenggunaAktif,
    data: AnakLapangan,
): Promise<{ id: number; nik: string }> {
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [data.nik]);

    const wilayah = await db.query<{ id: number }>(
        `SELECT id FROM wilayah_rt
          WHERE rt=$1 AND ($2::boolean OR posyandu_id=ANY($3::bigint[]))
          ORDER BY posyandu_id,id LIMIT 1`,
        [data.rt, pengguna.superAdmin ?? false, pengguna.posyanduIds ?? []],
    );
    if (wilayah.rows[0] === undefined) {
        throw new Error(`RT ${data.rt} belum tersedia.`);
    }

    const lama = await db.query<{ id: number; orang_tua_id: number | null }>(
        `SELECT a.id, a.orang_tua_id FROM anak a
          LEFT JOIN wilayah_rt w ON w.id=a.wilayah_rt_id
          WHERE a.nik=$1 AND a.deleted_at IS NULL
            AND ($2::boolean OR w.posyandu_id=ANY($3::bigint[]))
          FOR UPDATE OF a`,
        [data.nik, pengguna.superAdmin ?? false, pengguna.posyanduIds ?? []],
    );
    let orangTuaId = lama.rows[0]?.orang_tua_id ?? null;

    if (orangTuaId === null) {
        const orangTua = await db.query<{ id: number }>(
            "INSERT INTO orang_tua (nama) VALUES ($1) RETURNING id",
            [data.namaOrtu],
        );
        orangTuaId = orangTua.rows[0].id;
    } else {
        await db.query("UPDATE orang_tua SET nama = $2 WHERE id = $1", [
            orangTuaId,
            data.namaOrtu,
        ]);
    }

    const namaBaku = data.nama
        .trim()
        .replace(/\s+/g, " ")
        .toLocaleLowerCase("id-ID");
    if (lama.rows[0] === undefined) {
        const baru = await db.query<{ id: number }>(
            `INSERT INTO anak
                 (nik, orang_tua_id, wilayah_rt_id, nama, nama_baku, tgl_lahir, jk)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             RETURNING id`,
            [
                data.nik,
                orangTuaId,
                wilayah.rows[0].id,
                data.nama,
                namaBaku,
                data.tglLahir,
                data.jk,
            ],
        );

        return { id: baru.rows[0].id, nik: data.nik };
    }

    await db.query(
        `UPDATE anak
            SET orang_tua_id = $2, wilayah_rt_id = $3, nama = $4,
                nama_baku = $5, tgl_lahir = $6, jk = $7
          WHERE id = $1`,
        [
            lama.rows[0].id,
            orangTuaId,
            wilayah.rows[0].id,
            data.nama,
            namaBaku,
            data.tglLahir,
            data.jk,
        ],
    );

    return { id: lama.rows[0].id, nik: data.nik };
}

export async function upsertPengukuran(
    db: PoolClient,
    pengguna: PenggunaAktif,
    data: PengukuranLapangan,
    hariIni: string = tanggalJakarta.format(new Date()),
): Promise<{ id: number; susulan: boolean; berubah: boolean } | null> {
    const rt = batasRt(pengguna);
    const anak = await db.query<{ id: number; posyandu_id: number }>(
        `SELECT a.id, w.posyandu_id
           FROM anak a
           JOIN wilayah_rt w ON w.id = a.wilayah_rt_id
          WHERE (($1::bigint IS NOT NULL AND a.id = $1)
                 OR ($2::text IS NOT NULL AND a.nik = $2)
                 OR ($1::bigint >= 1000000000000 AND (a.id % 1000000) = ($1::bigint % 1000000))
                 OR ($2::text ~ '^0099[0-9]{12}$' AND substring(a.nik from 11) = substring($2 from 11)))
            AND a.deleted_at IS NULL
            AND (
                $3::text IS NULL
                OR w.rt = $3
                OR EXISTS (
                    SELECT 1
                      FROM periode target_periode
                      JOIN sasaran target ON target.periode_id=target_periode.id
                     WHERE target.anak_id=a.id
                       AND target_periode.posyandu_id=w.posyandu_id
                       AND target_periode.bulan=extract(month FROM $4::date)
                       AND target_periode.tahun=extract(year FROM $4::date)
                )
            )
            AND ($5::boolean OR w.posyandu_id=ANY($6::bigint[]))
          ORDER BY (a.id = $1) DESC, (a.nik = $2) DESC
          LIMIT 1`,
        [data.anakId, data.nik, rt, data.tanggalUkur, pengguna.superAdmin ?? false, pengguna.posyanduIds ?? []],
    );
    if (anak.rows[0] === undefined) {
        return null;
    }

    const tanggal = new Date(`${data.tanggalUkur}T00:00:00Z`);
    const bulan = tanggal.getUTCMonth() + 1;
    const tahun = tanggal.getUTCFullYear();
    let periode = await db.query<{ id: number }>(
        'SELECT id FROM periode WHERE posyandu_id=$1 AND bulan=$2 AND tahun=$3',
        [anak.rows[0].posyandu_id, bulan, tahun],
    );
    if (periode.rows[0] === undefined) {
        periode = await db.query<{ id: number }>(
            `INSERT INTO periode (posyandu_id, bulan, tahun, tanggal_kegiatan)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (posyandu_id, bulan, tahun) DO NOTHING
             RETURNING id`,
            [anak.rows[0].posyandu_id, bulan, tahun, data.tanggalUkur],
        );
        // Transaksi anak lain bisa lebih dahulu membuat periode yang sama.
        if (periode.rows[0] === undefined) {
            periode = await db.query<{ id: number }>(
                'SELECT id FROM periode WHERE posyandu_id=$1 AND bulan=$2 AND tahun=$3',
                [anak.rows[0].posyandu_id, bulan, tahun],
            );
        }
    }

    if (data.statusKehadiran === "hadir") {
        // Pendaftaran dan pengukuran memakai pengunci nomor antrean yang sama.
        const kunciUkur = Number(data.tanggalUkur.replaceAll("-", ""));
        const kunciHariIni = Number(hariIni.replaceAll("-", ""));
        const kunciAntrean =
            kunciUkur === kunciHariIni
                ? [kunciUkur]
                : [Math.min(kunciUkur, kunciHariIni), Math.max(kunciUkur, kunciHariIni)];
        for (const tanggalKunci of kunciAntrean) {
            await db.query("SELECT pg_advisory_xact_lock($1::integer, $2::integer)", [
                periode.rows[0].id,
                tanggalKunci,
            ]);
        }
    }
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `${anak.rows[0].id}:${data.tanggalUkur.slice(0, 7)}`,
    ]);

    const sasaranSebelum = await db.query<{
        status: string;
        catatan: string | null;
        sesiDitutupPada: Date | string | null;
    }>(
        `SELECT s.status, s.catatan, p.sesi_ditutup_pada AS "sesiDitutupPada"
           FROM sasaran s
           JOIN periode p ON p.id=s.periode_id
          WHERE s.periode_id=$1 AND s.anak_id=$2
          FOR UPDATE OF s`,
        [periode.rows[0].id, anak.rows[0].id],
    );

    const lama = await db.query<{ id: number; anak_id: number; periode_id: number; identik: boolean }>(
        `SELECT id, anak_id, periode_id,
                ROW(tanggal_ukur, bb_kg, tinggi_cm, jenis_ukur, lila_cm, lika_cm, ntob_raw, status_kehadiran)
                IS NOT DISTINCT FROM
                ROW($4::date, $5::numeric(5,2), $6::numeric(5,1), $7::varchar,
                    $8::numeric(4,1), $9::numeric(4,1), $10::varchar, $11::text)
                AND ($12::boolean OR catatan_khusus IS NOT DISTINCT FROM $13::text) AS identik
           FROM pengukuran
          WHERE id_sumber = $1 OR (anak_id = $2 AND periode_id = $3)
          ORDER BY (id_sumber = $1) DESC LIMIT 1 FOR UPDATE`,
        [data.idPengukuran, anak.rows[0].id, periode.rows[0].id, data.tanggalUkur,
            data.bbKg, data.tinggiCm, data.jenisUkur, data.lilaCm, data.likaCm, data.ntob, data.statusKehadiran,
            data.catatanKhusus === undefined, data.catatanKhusus ?? null],
    );
    if (lama.rows[0] && (lama.rows[0].anak_id !== anak.rows[0].id || lama.rows[0].periode_id !== periode.rows[0].id)) {
        throw new RangeError('ID pengukuran sudah digunakan untuk anak atau periode lain.');
    }
    const catatanSebelumnya = sasaranSebelum.rows[0]?.catatan ?? "";
    const sudahDitandaiSusulan = catatanSebelumnya.includes(
        "Pendataan susulan setelah sesi ditutup.",
    );
    const susulan =
        sudahDitandaiSusulan ||
        (sasaranSebelum.rows[0]?.status === "tidak_hadir" &&
            sasaranSebelum.rows[0]?.sesiDitutupPada !== null &&
            sasaranSebelum.rows[0]?.sesiDitutupPada !== undefined &&
            lama.rows[0] === undefined);
    if (lama.rows[0]?.identik) {
        return { id: lama.rows[0].id, susulan, berubah: false };
    }
    await db.query(
        'UPDATE periode SET tanggal_kegiatan=$2 WHERE id=$1 AND tanggal_kegiatan IS NULL',
        [periode.rows[0].id, data.tanggalUkur],
    );
    const nilai = [
        periode.rows[0].id,
        pengguna.id,
        data.tanggalUkur,
        data.bbKg,
        data.tinggiCm,
        data.jenisUkur,
        data.lilaCm,
        data.likaCm,
        data.ntob,
        data.statusKehadiran,
        data.idPengukuran,
    ];

    let pengukuranId: number;
    if (lama.rows[0] === undefined) {
        const baru = await db.query<{ id: number }>(
            `INSERT INTO pengukuran
                 (anak_id, periode_id, dicatat_oleh, tanggal_ukur, bb_kg, tinggi_cm,
                  jenis_ukur, lila_cm, lika_cm, ntob_raw, status_kehadiran, sumber, id_sumber)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'tablet', $12)
             RETURNING id`,
            [anak.rows[0].id, ...nilai],
        );
        pengukuranId = baru.rows[0].id;
    } else {
        await db.query(
            `UPDATE pengukuran SET periode_id=$2, dicatat_oleh=$3, tanggal_ukur=$4,
                    bb_kg=$5, tinggi_cm=$6, jenis_ukur=$7, lila_cm=$8, lika_cm=$9,
                    ntob_raw=$10, status_kehadiran=$11, sumber='tablet', id_sumber=$12
              WHERE id=$1`,
            [lama.rows[0].id, ...nilai],
        );
        pengukuranId = lama.rows[0].id;
    }
    if (data.catatanKhusus !== undefined) {
        await db.query(
            "UPDATE pengukuran SET catatan_khusus=$2 WHERE id=$1",
            [pengukuranId, data.catatanKhusus],
        );
    }

    await db.query(
        `UPDATE sasaran
            SET status = CASE WHEN $5::boolean THEN 'tidak_hadir'
                    WHEN $4 = 'tidak_hadir' THEN 'tidak_hadir'
                    WHEN $4 = 'pindah' THEN 'pindah'
                    ELSE 'selesai'
                END,
                diselesaikan_pada=now(), diselesaikan_oleh=$3,
                catatan=CASE WHEN $5::boolean AND position('Pendataan susulan setelah sesi ditutup.' in coalesce(catatan,''))=0
                    THEN concat_ws(chr(10), nullif(catatan,''), 'Pendataan susulan setelah sesi ditutup.')
                    ELSE catatan END
          WHERE periode_id=$1 AND anak_id=$2`,
        [
            periode.rows[0].id,
            anak.rows[0].id,
            pengguna.id,
            data.statusKehadiran,
            susulan,
        ],
    );

    // Otomatis sinkronkan status antrean agar anak langsung muncul di Web KMS
    if (data.statusKehadiran === "hadir") {
        const sasaranRow = await db.query<{ id: number }>(
            `SELECT id FROM sasaran WHERE periode_id=$1 AND anak_id=$2 LIMIT 1`,
            [periode.rows[0].id, anak.rows[0].id],
        );
        if (sasaranRow.rows[0]) {
            const sid = Number(sasaranRow.rows[0].id);
            const sesiTerbuka = sasaranSebelum.rows[0]?.sesiDitutupPada == null;
            const lintasBulan = data.tanggalUkur.slice(0, 7) < hariIni.slice(0, 7);
            const tanggalAntrean = sesiTerbuka && lintasBulan ? hariIni : data.tanggalUkur;
            const antreanAda = await db.query<{ id: string; status: string; tanggal?: string }>(
                `SELECT id, status, to_char(tanggal, 'YYYY-MM-DD') AS tanggal
                   FROM antrean_layanan
                  WHERE periode_id=$1 AND sasaran_id=$2
                    AND (tanggal=$3::date OR ($4::boolean AND tanggal=$5::date))
                  ORDER BY (status <> 'cancelled') DESC, (tanggal = $5::date) DESC, (tanggal = $3::date) DESC
                  LIMIT 1`,
                [periode.rows[0].id, sid, data.tanggalUkur, sesiTerbuka, hariIni],
            );
            const tglBaris = antreanAda.rows[0]?.tanggal ?? tanggalAntrean;
            if (antreanAda.rows[0]?.status === "cancelled") {
                // Nomor antrean yang dibatalkan sudah dapat dipakai anak lain;
                // aktifkan kembali dengan nomor kosong terkecil agar tidak bentrok.
                const nomor = await nomorAntreanKosong(db, Number(periode.rows[0].id), tglBaris);
                await db.query(
                    `UPDATE antrean_layanan
                        SET status='kms_review', nomor=$3,
                            urutan=(SELECT coalesce(max(urutan),0)+1 FROM antrean_layanan
                                     WHERE periode_id=$4 AND tanggal=$5::date),
                            called_at=now(), completed_at=NULL,
                            updated_by=$2, updated_at=now()
                      WHERE id=$1`,
                    [antreanAda.rows[0].id, pengguna.id, nomor, periode.rows[0].id, tglBaris],
                );
            } else if (antreanAda.rows[0]) {
                if (antreanAda.rows[0].status !== "done") {
                    await db.query(
                        `UPDATE antrean_layanan
                            SET status='kms_review',
                                called_at=CASE WHEN meja_kms IS NULL THEN coalesce(called_at, now()) ELSE called_at END,
                                updated_by=$2, updated_at=now()
                          WHERE id=$1`,
                        [antreanAda.rows[0].id, pengguna.id],
                    );
                }
            } else {
                const idAntrean = `antrean_${tanggalAntrean.replaceAll("-", "")}_${sid}`;
                const urut = await db.query<{ urutan: number }>(
                    `SELECT coalesce(max(urutan),0)::int AS urutan
                       FROM antrean_layanan WHERE periode_id=$1 AND tanggal=$2::date`,
                    [periode.rows[0].id, tanggalAntrean],
                );
                // Sama dengan check-in: nomor kosong terkecil, bukan nomor terbesar + 1.
                const nomor = await nomorAntreanKosong(db, Number(periode.rows[0].id), tanggalAntrean);
                await db.query(
                    `INSERT INTO antrean_layanan
                        (id, periode_id, sasaran_id, tanggal, nomor, urutan, status, called_at, created_by, updated_by)
                     VALUES ($1,$2,$3,$4::date,$5,$6,'kms_review',now(),$7,$7)
                     ON CONFLICT (id) DO UPDATE SET status='kms_review', updated_at=now()`,
                    [
                        idAntrean,
                        periode.rows[0].id,
                        sid,
                        tanggalAntrean,
                        nomor,
                        urut.rows[0].urutan + 1,
                        pengguna.id,
                    ],
                );
            }
        }
    }
    return { id: pengukuranId, susulan, berubah: true };
}

/** Bentuk kompatibel dengan cache offline tablet versi 1.8. */
export async function paketSinkronisasi(pool: Pool, pengguna: PenggunaAktif) {
    const periode = await pool.query<{
        id: number;
        kode: string;
        label: string;
        sesiDitutupPada: string | null;
    }>(
        `SELECT p.id,
                p.tahun || '-' || lpad(p.bulan::text, 2, '0') AS kode,
                to_char(make_date(p.tahun, p.bulan, 1), 'TMMonth YYYY') AS label,
                p.sesi_ditutup_pada AS "sesiDitutupPada"
           FROM periode p
          WHERE EXISTS (SELECT 1 FROM sasaran s WHERE s.periode_id=p.id)
            AND ($1::boolean OR p.posyandu_id=ANY($2::bigint[]))
          ORDER BY p.tahun DESC, p.bulan DESC
        LIMIT 1`,
        [pengguna.superAdmin ?? false, pengguna.posyanduIds ?? []],
    );
    const aktif = periode.rows[0] ?? null;
    if (aktif === null) {
        return {
            anak: [],
            masterAnak: [],
            pengukuran: [],
            sasaran: null,
            waktuServer: new Date().toISOString(),
        };
    }
    const anak = await pool.query(
        `SELECT a.id AS id_anak, a.id_publik AS id_anak_public,
                o.id_keluarga AS id_keluarga, a.nik,
                s.id AS id_sasaran, s.status AS status_sasaran,
                s.catatan AS catatan_sasaran,
                coalesce(
                    to_jsonb(a)->>'kode_kartu',
                    'SPT-' || lpad(a.id::text, GREATEST(8, length(a.id::text)), '0')
                ) AS kode_kartu,
                a.nama AS nama_anak, to_char(a.tgl_lahir, 'YYYY-MM-DD') AS tgl_lahir,
                a.jk, o.nama AS nama_ortu, o.nik AS nik_ortu, w.rt,
                a.anak_ke, a.bb_lahir_kg::text AS bb_lahir,
                a.pb_lahir_cm::text AS pb_lahir, a.buku_kia, a.imd,
                EXISTS (SELECT 1 FROM layanan l WHERE l.anak_id=a.id AND l.jenis='imunisasi') AS imunisasi_lengkap
           FROM anak a
           LEFT JOIN sasaran s ON s.anak_id=a.id AND s.periode_id=$1
           LEFT JOIN orang_tua o ON o.id=a.orang_tua_id
           LEFT JOIN wilayah_rt w ON w.id=a.wilayah_rt_id
          WHERE w.posyandu_id=(SELECT posyandu_id FROM periode WHERE id=$1)
            AND (s.status IS NULL OR s.status <> 'batal') AND a.deleted_at IS NULL
          ORDER BY a.nama_baku, a.id`,
        [aktif.id],
    );
    const pengukuran = await pool.query(
        `SELECT coalesce(p.id_sumber, 'ukur_db_' || p.id::text) AS id_pengukuran,
                a.id AS id_anak, a.nik,
                to_char(p.tanggal_ukur, 'YYYY-MM-DD') AS tanggal_ukur,
                p.bb_kg::text, p.tinggi_cm::text AS panjang_tinggi_cm,
                CASE p.jenis_ukur WHEN 'TB' THEN 'Berdiri' ELSE 'Terlentang' END AS jenis_ukur,
                p.lila_cm::text AS lila, p.lika_cm::text AS lika, p.ntob_raw AS ntob,
                p.catatan_khusus, p.catatan_kms,
                CASE p.status_kehadiran WHEN 'hadir' THEN 'Hadir'
                     WHEN 'tidak_hadir' THEN 'Tidak Hadir' WHEN 'pindah' THEN 'Pindah'
                     ELSE 'Tidak Dapat Diukur' END AS status_kehadiran
           FROM pengukuran p
           JOIN anak a ON a.id=p.anak_id
          WHERE a.deleted_at IS NULL
            AND EXISTS (
                SELECT 1 FROM wilayah_rt w WHERE w.id=a.wilayah_rt_id
                  AND w.posyandu_id=(SELECT posyandu_id FROM periode WHERE id=$1)
            )
          ORDER BY p.tanggal_ukur, p.id`,
        [aktif.id],
    );
    const ringkasan = {
        total: anak.rows.filter(baris => baris.id_sasaran != null).length,
        menunggu: anak.rows.filter(
            (baris) => baris.status_sasaran === "menunggu",
        ).length,
        selesai: anak.rows.filter((baris) => baris.status_sasaran === "selesai")
            .length,
        tidakHadir: anak.rows.filter(
            (baris) => baris.status_sasaran === "tidak_hadir",
        ).length,
        pindah: anak.rows.filter((baris) => baris.status_sasaran === "pindah")
            .length,
    };

    return {
        anak: anak.rows.filter(baris => baris.id_sasaran != null),
        masterAnak: anak.rows,
        pengukuran: pengukuran.rows,
        sasaran: {
            periodeId: aktif.id,
            periode: aktif.kode,
            label: aktif.label,
            sesiDitutupPada: aktif.sesiDitutupPada,
            ringkasan,
        },
        waktuServer: new Date().toISOString(),
    };
}
