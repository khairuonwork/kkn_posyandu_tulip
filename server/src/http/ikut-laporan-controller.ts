import { Router } from "express";
import type { Pool } from "pg";
import { rtYangBolehDilihat } from "../auth/peran.ts";
import { tolakKaderWeb, wajibBoleh, wajibLihatDataWeb } from "./middleware.ts";

export function ruteIkutLaporan(pool: Pool): Router {
    const rute = Router();

    rute.get(
        "/ikut-laporan",
        wajibBoleh("lihat-anak"),
        wajibLihatDataWeb,
        async (req, res, next) => {
            const periode = req.query.periode;
            if (
                typeof periode !== "string" ||
                !/^\d{4}-(0[1-9]|1[0-2])$/.test(periode)
            ) {
                res.status(400).json({
                    galat: "Periode harus berformat YYYY-MM.",
                });
                return;
            }
            try {
                const pengguna = req.pengguna!;
                const { rows } = await pool.query<{ anakId: number }>(
                    `SELECT ilp.anak_id AS "anakId"
                       FROM ikut_laporan_periode ilp
                       JOIN anak a ON a.id = ilp.anak_id AND a.deleted_at IS NULL
                       JOIN wilayah_rt w ON w.id = a.wilayah_rt_id
                       JOIN periode p ON p.id = ilp.periode_id AND p.posyandu_id = w.posyandu_id
                      WHERE to_char(make_date(p.tahun, p.bulan, 1), 'YYYY-MM') = $1
                        AND ($2::boolean OR w.posyandu_id = ANY($3::bigint[]))
                        AND ($4::text IS NULL OR w.rt = $4)`,
                    [
                        periode,
                        pengguna.superAdmin ?? false,
                        pengguna.posyanduIds ?? [],
                        rtYangBolehDilihat(pengguna),
                    ],
                );
                res.set("Cache-Control", "no-store").json({
                    anakIds: rows.map((r) => Number(r.anakId)),
                });
            } catch (error) {
                next(error);
            }
        },
    );

    rute.post(
        "/anak/:id/ikut-laporan",
        wajibBoleh("ubah-anak"),
        tolakKaderWeb,
        async (req, res, next) => {
            const id = Number(req.params.id);
            const { periode, ikut } = req.body ?? {};
            if (
                !Number.isSafeInteger(id) ||
                id < 1 ||
                typeof periode !== "string" ||
                !/^\d{4}-(0[1-9]|1[0-2])$/.test(periode) ||
                typeof ikut !== "boolean"
            ) {
                res.status(400).json({ galat: "Data keikutsertaan tidak valid." });
                return;
            }
            try {
                const pengguna = req.pengguna!;
                const { rows } = await pool.query<{ periodeId: number; usiaLanjut: boolean }>(
                    `SELECT p.id AS "periodeId",
                            (a.tgl_lahir + interval '60 months' <= coalesce(
                                (SELECT u.tanggal_ukur FROM pengukuran u WHERE u.anak_id = a.id AND u.periode_id = p.id ORDER BY u.tanggal_ukur DESC, u.id DESC LIMIT 1),
                                p.tanggal_kegiatan,
                                (make_date(p.tahun, p.bulan, 1) + interval '1 month - 1 day')::date
                            )) AS "usiaLanjut"
                       FROM anak a
                       JOIN wilayah_rt w ON w.id = a.wilayah_rt_id
                       JOIN periode p ON p.posyandu_id = w.posyandu_id
                      WHERE a.id = $1
                        AND a.deleted_at IS NULL
                        AND to_char(make_date(p.tahun, p.bulan, 1), 'YYYY-MM') = $2
                        AND ($3::boolean OR w.posyandu_id = ANY($4::bigint[]))
                        AND ($5::text IS NULL OR w.rt = $5)
                      LIMIT 1`,
                    [
                        id,
                        periode,
                        pengguna.superAdmin ?? false,
                        pengguna.posyanduIds ?? [],
                        rtYangBolehDilihat(pengguna),
                    ],
                );
                if (!rows[0]) {
                    res.status(404).json({
                        galat: "Data balita atau periode tidak ditemukan.",
                    });
                    return;
                }
                if (ikut && !rows[0].usiaLanjut) {
                    res.status(400).json({
                        galat: "Opsi ini hanya berlaku untuk anak umur 5 tahun ke atas pada periode ini.",
                    });
                    return;
                }
                if (ikut) {
                    await pool.query(
                        `INSERT INTO ikut_laporan_periode (anak_id, periode_id, ditetapkan_oleh)
                         VALUES ($1, $2, $3)
                         ON CONFLICT (anak_id, periode_id) DO UPDATE
                         SET ditetapkan_oleh = EXCLUDED.ditetapkan_oleh, ditetapkan_pada = now()`,
                        [id, rows[0].periodeId, pengguna.id],
                    );
                } else {
                    await pool.query(
                        "DELETE FROM ikut_laporan_periode WHERE anak_id = $1 AND periode_id = $2",
                        [id, rows[0].periodeId],
                    );
                }
                res.json({ ikut });
            } catch (error) {
                next(error);
            }
        },
    );

    return rute;
}
