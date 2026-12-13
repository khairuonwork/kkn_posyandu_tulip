/**
 * Unit test murni bacaLembar: memastikan nama lengkap balita berinisial
 * tidak terpotong menjadi kata pertama dan data sensitif tidak bocor.
 */

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Pool } from "pg";

import { bacaLembar } from "../src/services/lembar-service.ts";
import { buatToken } from "../src/services/lembar-token.ts";

const RAHASIA = "r".repeat(40);

describe("bacaLembar", () => {
    test("mengembalikan nama lengkap balita tanpa memotong inisial dan tanpa data sensitif", async () => {
        const rahasiaSebelumnya = process.env.LEMBAR_RAHASIA;
        process.env.LEMBAR_RAHASIA = RAHASIA;

        const pool = {
            async query(sql: string) {
                if (sql.includes("FROM anak a")) {
                    return {
                        rows: [
                            {
                                id: 110,
                                idPublik: "pub-110",
                                keluargaId: "kel-1",
                                nik: "3204010101220001",
                                nama: "  M. KHALID ALTAIR  ",
                                tglLahir: "2022-09-01",
                                jk: "L",
                                rt: "01",
                                status: "aktif",
                                pengukuranTerakhir: null,
                                namaOrtu: "Orang Tua Uji",
                                nikOrtu: "3204010101900001",
                                noWa: "081234567890",
                                anakKe: 1,
                                bbLahirKg: 3.1,
                                pbLahirCm: 49,
                                bukuKia: true,
                                imd: true,
                                kbIbu: null,
                                jenisKb: null,
                                gng: null,
                                desilKelompok: null,
                                desil: null,
                            },
                        ],
                    };
                }

                if (sql.includes("FROM pengukuran p")) {
                    return { rows: [] };
                }

                if (sql.includes("FROM survei_perkembangan_kia s")) {
                    return { rows: [] };
                }

                throw new Error(`Query tidak dikenal: ${sql}`);
            },
        } as unknown as Pool;

        try {
            const token = buatToken(
                {
                    anakId: 110,
                    periodeId: "2026-12",
                    kedaluwarsa: Math.floor(Date.now() / 1000) + 3600,
                },
                RAHASIA,
            );

            const hasil = await bacaLembar(pool, token);

            assert.equal(hasil.anak.nama, "M. KHALID ALTAIR");
            assert.equal(hasil.anak.namaDepan, "M. KHALID ALTAIR");
            assert.equal(hasil.anak.jk, "L");
            assert.equal("nik" in hasil.anak, false);
            assert.equal("tglLahir" in hasil.anak, false);
        } finally {
            if (rahasiaSebelumnya === undefined) {
                delete process.env.LEMBAR_RAHASIA;
            } else {
                process.env.LEMBAR_RAHASIA = rahasiaSebelumnya;
            }
        }
    });
});
