import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import express from "express";
import type { Pool } from "pg";
import type { Peran } from "../src/auth/peran.ts";
import { ruteLaporan } from "../src/http/laporan-controller.ts";
import type { BarisAntrean } from "../src/repositories/antrean-repository.ts";
import { susunRekapMeja } from "../src/services/laporan-meja-kms.ts";

const baris = (id: string, ubah: Partial<BarisAntrean>) =>
    ({
        id, anakId: 1, nomor: 1, nama: id, rt: "01", status: "done", mejaKms: 1, tibaKms: true,
        kmsPetugasNama: "Petugas", kmsDipanggilPada: "2026-12-10T01:00:00Z", completedAt: "2026-12-10T01:10:00Z",
        ...ubah,
    }) as BarisAntrean;

test("rekap meja: hanya yang ditangani, urut per meja lalu jam panggil", () => {
    const hasil = susunRekapMeja([
        baris("tanpa-meja", { mejaKms: null, tibaKms: false, kmsDipanggilPada: "2026-12-10T01:10:00Z" }),
        baris("meja-2", { mejaKms: 2 }),
        baris("meja-1-akhir", { kmsDipanggilPada: "2026-12-10T02:00:00Z" }),
        baris("meja-1-awal", {}),
        baris("masih-diperiksa", { status: "kms_review", completedAt: "2026-12-10T00:00:00Z", kmsDipanggilPada: "2026-12-10T03:00:00Z" }),
        baris("baru-dipanggil", { status: "kms_review", tibaKms: false }),
        baris("menunggu", { status: "waiting", mejaKms: null, tibaKms: false }),
        baris("batal", { status: "cancelled" }),
    ]);
    assert.deepEqual(hasil.map((b) => b.antreanId),
        ["meja-1-awal", "meja-1-akhir", "masih-diperiksa", "meja-2", "tanpa-meja"]);
    const cari = (id: string) => hasil.find((b) => b.antreanId === id)!;
    assert.equal(cari("masih-diperiksa").selesai, false);
    assert.equal(cari("masih-diperiksa").selesaiPada, null);
    // Jam konfirmasi tidak boleh tampil sebagai jam panggil.
    assert.equal(cari("tanpa-meja").dipanggilPada, null);
    assert.ok(cari("tanpa-meja").selesaiPada);
});

test("petugas KMS hanya boleh membuka rekap meja, bukan laporan lain", async () => {
    let peran: Peran = "kms";
    const pool = { query: async () => ({ rows: [] }) } as unknown as Pool;
    const app = express();
    app.use((req, _res, next) => {
        req.pengguna = { id: 1, peran, aktif: true, rt: null, posyanduIds: [1] };
        next();
    });
    app.use("/api/v1", ruteLaporan(pool));
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const { port } = server.address() as { port: number };
    const status = async (jalur: string) =>
        (await fetch(`http://127.0.0.1:${port}/api/v1/laporan${jalur}?periode=2026-12`)).status;
    try {
        assert.equal(await status("/meja-kms"), 200);
        for (const lain of ["", "/tumbuh-kembang", "/unduh", "/f1/unduh", "/sasaran/unduh"]) {
            assert.equal(await status(lain), 403, `KMS membuka /laporan${lain}`);
        }
        for (const [p, harapan] of [["bidan", 200], ["admin", 200], ["kader", 403]] as const) {
            peran = p;
            assert.equal(await status("/meja-kms"), harapan, p);
        }
    } finally {
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
    }
});
