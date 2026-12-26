import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import type { BarisBertanda } from "../src/services/laporan-perhitungan.ts";
import { nilaiUkurRekap } from "../src/services/laporan-export.ts";
import { isiBerkasSasaran } from "../src/services/sasaran-terisi.ts";

const SHEET = "DATA SASARAN DES 2026 ";
const HEADER = ["NO", "NIK", "NAMA LENGKAP", "tgl_lahir", "JK", "IBU", "RT", "TANGGAL UKUR", "BB", "TB", "NTOB", "LILA", "LKA", "USIA HARI", "DAPAT MBG"];
const anak = (anakId: number, nama: string, ubah: Partial<BarisBertanda> = {}) => ({
    anakId, nama, nik: `327700000000000${anakId}`, namaOrtu: "Ibu", tglLahir: "2025-01-01", jk: "L", rt: "01",
    tanggalUkur: "2026-12-14", bbKg: 9 + anakId / 10, tinggiCm: 75, lilaCm: 14.5, likaCm: 45, ntobRaw: null, nt: "N", ...ubah,
}) as BarisBertanda;

async function berkas(baris: [nik: string | null, nama: string][], ubah?: (s: ExcelJS.Worksheet, w: ExcelJS.Workbook) => void) {
    const w = new ExcelJS.Workbook();
    w.addWorksheet("DATA SASARAN NOP 2026").getCell("A1").value = "bulan lain";
    const s = w.addWorksheet(SHEET);
    s.getRow(6).values = HEADER;
    s.getRow(7).values = HEADER;
    baris.forEach(([nik, nama], i) => {
        const r = 8 + i;
        s.getRow(r).values = [i + 1, nik, nama, new Date("2025-01-01T00:00:00Z"), "L", "Ibu", 1];
        s.getCell(r, 14).value = { formula: `H${r}-D${r}`, result: 0 } as ExcelJS.CellFormulaValue;
        s.getCell(r, 15).value = "YA";
    });
    ubah?.(s, w);
    return Buffer.from(await w.xlsx.writeBuffer());
}
async function buka(isi: Buffer) {
    const w = new ExcelJS.Workbook();
    await w.xlsx.load(isi.buffer.slice(isi.byteOffset, isi.byteOffset + isi.byteLength) as ArrayBuffer);
    const s = w.getWorksheet(SHEET)!;
    return { w, s, ukur: (r: number) => [9, 10, 12, 13, 11].map((k) => s.getCell(r, k).value) };
}

test("kolom ukur berkas asli terisi nilai Rekap Z Score; kolom dan sheet lain tetap", async () => {
    const hadir = anak(1, "Anak Satu");
    const perluUlang = anak(3, "Anak Tiga", { lilaCm: null, perluUkurLingkar: ["lilaCm"], nt: null, ntobRaw: "B" });
    const hasil = await buka(await isiBerkasSasaran(
        await berkas([[hadir.nik, "ANAK  SATU"], ["3277000000000002", "Tidak Hadir"], [null, "Anak Tiga"]],
            (_s, w) => { w.definedNames.model = [{ name: "L", ranges: ["'[1]Z-Scor'!$E$3:$I$63"] }] as never; }),
        SHEET, [perluUlang, hadir]));
    assert.deepEqual(hasil.ukur(8), nilaiUkurRekap(hadir));
    assert.deepEqual(hasil.ukur(8), [9.1, 75, 14.5, 45, "N"]);
    assert.deepEqual(hasil.ukur(9), [null, null, null, null, null]);
    assert.deepEqual(hasil.ukur(10), [9.3, 75, "Perlu pengukuran ulang", 45, "B"]);
    assert.equal((hasil.s.getCell("H8").value as Date).toISOString().slice(0, 10), "2026-12-14");
    assert.equal(hasil.s.getCell("H9").value, null);
    assert.equal(hasil.s.getCell("N8").formula, "H8-D8");
    assert.equal(hasil.s.getCell("O10").value, "YA");
    assert.deepEqual(hasil.w.worksheets.map((s) => s.name), ["DATA SASARAN NOP 2026", SHEET]);
    // Nama yang menunjuk berkas luar membuat Excel menolak membuka hasil unduhan.
    assert.deepEqual(hasil.w.definedNames.model, []);
});

test("hasil ukur tidak masuk ke baris anak lain, dan yang tidak punya baris ditulis di sheet terpisah", async () => {
    const nikSalah = anak(1, "Anak Satu", { tglLahir: "2024-05-05" });
    const ganda = anak(2, "Anak Dua");
    const baru = anak(4, "Anak Baru");
    const hasil = await buka(await isiBerkasSasaran(
        await berkas([[nikSalah.nik, "Orang Lain"], [ganda.nik, "Anak Dua"], [ganda.nik, "Anak Dua"]]), SHEET, [nikSalah, ganda, baru]));
    for (const r of [8, 9, 10]) assert.deepEqual(hasil.ukur(r), [null, null, null, null, null]);
    const sisa = hasil.w.getWorksheet("Tidak ada di daftar")!;
    assert.deepEqual([4, 5, 6].map((r) => sisa.getCell(r, 3).value), ["Anak Satu", "Anak Dua", "Anak Baru"]);
    assert.deepEqual([9, 10, 11, 12, 13].map((k) => sisa.getCell(6, k).value), nilaiUkurRekap(baru));
});

test("tanggal ukur berupa rumus isi-ke-bawah tidak menggagalkan berkas", async () => {
    const satu = anak(1, "Anak Satu");
    const hasil = await buka(await isiBerkasSasaran(
        await berkas([[satu.nik, "Anak Satu"], [null, "Tidak Hadir"]], (s) => {
            s.getCell("H8").value = { formula: "D8", result: new Date("2026-12-12T00:00:00Z"), shareType: "shared", ref: "H8:H9" } as never;
            s.getCell("H9").value = { sharedFormula: "H8", result: new Date("2026-12-12T00:00:00Z") } as never;
        }), SHEET, [satu]));
    assert.equal((hasil.s.getCell("H8").value as Date).toISOString().slice(0, 10), "2026-12-14");
    assert.equal((hasil.s.getCell("H9").value as Date).toISOString().slice(0, 10), "2026-12-12");
});

test("berkas tanpa kolom BB atau sheet periode ditolak dengan pesan", async () => {
    const tanpaBb = await berkas([], (s) => { for (const r of [6, 7]) s.getCell(r, 9).value = "BERAT"; });
    await assert.rejects(isiBerkasSasaran(tanpaBb, SHEET, []), /Kolom BB atau TB/);
    await assert.rejects(isiBerkasSasaran(await berkas([]), "SHEET LAIN", []), RangeError);
});
