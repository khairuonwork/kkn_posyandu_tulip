import type { Pool } from 'pg';
import type { PenggunaAktif } from '../auth/peran.ts';

export async function dasarF1(pool: Pool, user: PenggunaAktif, periode: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periode)) throw new RangeError('Periode harus berformat YYYY-MM.');
    const {rows} = await pool.query(`SELECT a.id AS "anakId",a.nama,a.jk,wr.rt,
        ps.id AS "posyanduId",ps.nama AS posyandu,ps.rw,ps.kelurahan,
        to_char(a.tgl_lahir,'YYYY-MM-DD') AS "tglLahir",
        to_char(pe.tanggal_kegiatan,'YYYY-MM-DD') AS "tanggalKegiatan",
        to_char(p.tanggal_ukur,'YYYY-MM-DD') AS "tanggalUkur",
        p.bb_kg::float8 AS bb,p.ntob_raw AS "ntobRaw",s.status AS "statusSasaran",
        (p.bb_kg IS NOT NULL AND p.status_kehadiran='hadir') AS diukur,
        EXISTS(SELECT 1 FROM pengukuran prev JOIN periode pp ON pp.id=prev.periode_id
            WHERE prev.anak_id=a.id AND prev.bb_kg IS NOT NULL AND prev.status_kehadiran='hadir'
            AND make_date(pp.tahun,pp.bulan,1)<($1||'-01')::date) AS "pernahDiukur",
        ekonomi.gng,ekonomi.desil,ekonomi.desil_kelompok AS "desilKelompok",ekonomi.sumber AS "sumberEkonomi",ekonomi.periode AS "periodeEkonomi",
        coalesce(daftar.asi_eksklusif,asi.asi_eksklusif) AS asi,
        (ilp.anak_id IS NOT NULL) AS "ikutLaporan"
        FROM periode pe
        JOIN posyandu ps ON ps.id=pe.posyandu_id
        JOIN wilayah_rt wr ON wr.posyandu_id=ps.id
        JOIN anak a ON a.wilayah_rt_id=wr.id
        LEFT JOIN sasaran s ON s.periode_id=pe.id AND s.anak_id=a.id
        LEFT JOIN ikut_laporan_periode ilp ON ilp.periode_id=pe.id AND ilp.anak_id=a.id
        LEFT JOIN pengukuran p ON p.anak_id=a.id AND p.periode_id=pe.id
        LEFT JOIN LATERAL (SELECT * FROM sumber_f1 sf WHERE sf.anak_id=a.id AND sf.periode<=$1
            AND (sf.gng IS NOT NULL OR sf.desil IS NOT NULL OR sf.sumber LIKE 'Profil Anak%') ORDER BY sf.periode DESC LIMIT 1) ekonomi ON true
        LEFT JOIN sumber_f1 asi ON asi.anak_id=a.id AND asi.periode=$1
        LEFT JOIN LATERAL (SELECT q.asi_eksklusif FROM antrean_layanan q WHERE s.id IS NOT NULL AND q.sasaran_id=s.id AND q.periode_id=pe.id
            AND q.status<>'cancelled' AND q.asi_eksklusif IS NOT NULL ORDER BY q.tanggal DESC,q.updated_at DESC LIMIT 1) daftar ON true
        WHERE a.deleted_at IS NULL
        AND make_date(pe.tahun,pe.bulan,1)=($1||'-01')::date
        AND ($2::boolean OR ps.id=ANY($3::bigint[]))
        AND (s.status IS NULL OR s.status NOT IN ('batal','pindah'))
        AND (
            ilp.anak_id IS NOT NULL
            OR (
                s.id IS NOT NULL
                AND a.tgl_lahir + interval '60 months' > coalesce(
                    p.tanggal_ukur,
                    pe.tanggal_kegiatan,
                    (make_date(pe.tahun,pe.bulan,1)+interval '1 month - 1 day')::date
                )
            )
        )
        ORDER BY ps.id,a.jk,a.tgl_lahir DESC,a.nama`,[periode,user.superAdmin??false,user.posyanduIds??[]]);
    return rows;
}
