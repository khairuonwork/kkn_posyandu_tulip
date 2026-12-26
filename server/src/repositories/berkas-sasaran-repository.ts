import type { Pool, PoolClient } from "pg";
import type { PenggunaAktif } from "../auth/peran.ts";

export type BerkasSasaran = { posyanduId: number; sheet: string; isi: Buffer };

/** Unggahan terakhir menggantikan berkas periode yang sama. */
export async function simpanBerkasSasaran(
    db: Pool | PoolClient,
    data: { periodeId: number; namaFile: string; sheet: string; isi: Buffer; penggunaId: number | null },
): Promise<void> {
    await db.query(
        `INSERT INTO berkas_sasaran (periode_id, nama_file, sheet, isi, diunggah_oleh)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (periode_id) DO UPDATE
            SET nama_file=EXCLUDED.nama_file, sheet=EXCLUDED.sheet, isi=EXCLUDED.isi,
                diunggah_oleh=EXCLUDED.diunggah_oleh, diunggah_pada=now()`,
        [data.periodeId, data.namaFile, data.sheet, data.isi, data.penggunaId],
    );
}

export async function ambilBerkasSasaran(
    pool: Pool,
    pengguna: PenggunaAktif,
    periode: string,
): Promise<BerkasSasaran | null> {
    const [tahun, bulan] = periode.split("-").map(Number);
    const { rows } = await pool.query<BerkasSasaran>(
        `SELECT p.posyandu_id AS "posyanduId", b.sheet, b.isi
           FROM berkas_sasaran b
           JOIN periode p ON p.id=b.periode_id
           JOIN posyandu y ON y.id=p.posyandu_id
          WHERE p.tahun=$1 AND p.bulan=$2
            AND ($3::boolean OR p.posyandu_id=ANY($4::bigint[]))
          ORDER BY (y.slug='posyandu-tulip') DESC, y.id
          LIMIT 1`,
        [tahun, bulan, pengguna.superAdmin ?? false, pengguna.posyanduIds ?? []],
    );
    return rows[0] ?? null;
}
