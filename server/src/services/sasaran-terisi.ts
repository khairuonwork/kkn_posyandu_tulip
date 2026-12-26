import { once } from "node:events";
import { Worker } from "node:worker_threads";
import ExcelJS from "exceljs";
import type { Pool } from "pg";
import type { PenggunaAktif } from "../auth/peran.ts";
import { ambilBerkasSasaran } from "../repositories/berkas-sasaran-repository.ts";
import { nilaiUkurRekap } from "./laporan-export.ts";
import type { BarisBertanda } from "./laporan-perhitungan.ts";
import { laporan } from "./laporan-service.ts";
import { bacaBaris, cariHeader, indeksKolom, type BarisSasaranExcel } from "./sasaran-excel.ts";

const KOLOM_UKUR = ["bb", "tinggi", "lila", "lika", "ntob"] as const;
const SHEET_SISA = "Tidak ada di daftar";

const baku = (nama: string) => nama.trim().replace(/\s+/g, " ").toLocaleLowerCase("id-ID");

/** NIK saja tidak cukup: salah ketik NIK bisa menunjuk anak lain. */
function anakSama(baris: BarisSasaranExcel, anak: BarisBertanda): boolean {
    const nama = baku(baris.nama) === baku(anak.nama);
    const lahir = baris.tglLahir === anak.tglLahir;
    return (nama && lahir && baris.jk === anak.jk) || (baris.nik !== null && baris.nik === anak.nik && (nama || lahir));
}

function isiTanggal(sel: ExcelJS.Cell, tanggal: string): void {
    sel.value = new Date(tanggal + "T00:00:00Z");
    if (!sel.numFmt || sel.numFmt === "General") sel.numFmt = "yyyy-mm-dd";
}

/** Balita di Rekap Z Score yang barisnya tidak ditemukan; tanpa sheet ini hasil ukurnya hilang diam-diam. */
function tambahSisa(workbook: ExcelJS.Workbook, sisa: BarisBertanda[]): void {
    const sheet = workbook.addWorksheet(SHEET_SISA);
    sheet.addRow(["Balita berikut ada di Rekap Z Score, tetapi barisnya tidak ditemukan atau tercatat ganda di Data Sasaran."]);
    sheet.addRow([]);
    sheet.addRow(["NO", "NIK", "NAMA LENGKAP", "TGL LAHIR", "JK", "NAMA ORTU", "RT", "TANGGAL UKUR", "BB", "TB", "LILA", "LIKA", "NTOB"]);
    sheet.getRow(1).font = sheet.getRow(3).font = { bold: true };
    sisa.forEach((anak, i) => {
        const baris = sheet.addRow([i + 1, anak.nik, anak.nama, null, anak.jk, anak.namaOrtu, anak.rt, null, ...nilaiUkurRekap(anak)]);
        isiTanggal(baris.getCell(4), anak.tglLahir);
        isiTanggal(baris.getCell(8), anak.tanggalUkur);
    });
    [5, 19, 34, 12, 5, 28, 5, 14, 8, 8, 8, 8, 8].forEach((lebar, i) => { sheet.getColumn(i + 1).width = lebar; });
}

/** Mengisi kolom ukur pada berkas asli; kolom, sheet, dan format lain dibiarkan. */
export async function isiBerkasSasaran(isi: Buffer, namaSheet: string, rekap: BarisBertanda[]): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(isi.buffer.slice(isi.byteOffset, isi.byteOffset + isi.byteLength) as ArrayBuffer);
    const sheet = workbook.getWorksheet(namaSheet);
    const header = sheet && cariHeader(sheet);
    if (!sheet || !header) throw new RangeError("Berkas Data Sasaran periode ini tidak dapat dibaca. Unggah kembali berkasnya di menu Sasaran & Impor.");
    const kolom = KOLOM_UKUR.map((nama) => indeksKolom(header.header, nama));
    if (kolom[0] === null || kolom[1] === null) throw new RangeError("Kolom BB atau TB tidak ditemukan di berkas Data Sasaran periode ini.");
    const kolomTanggal = indeksKolom(header.header, "tanggalUkur");

    const pasangan: { nomor: number; anak: BarisBertanda }[] = [];
    for (let nomor = header.nomor + 1; nomor <= sheet.rowCount; nomor++) {
        // Rumus isi-ke-bawah yang induknya ditimpa membuat ExcelJS gagal menulis berkas.
        for (const k of [...kolom, kolomTanggal]) {
            const sel = k === null ? null : sheet.getCell(nomor, k);
            if (sel?.type === ExcelJS.ValueType.Formula) sel.value = (sel.result ?? null) as ExcelJS.CellValue;
        }
        const baris = bacaBaris(sheet.getRow(nomor), header.header);
        const cocok = baris === null ? [] : rekap.filter((anak) => anakSama(baris, anak));
        if (cocok.length === 1) pasangan.push({ nomor, anak: cocok[0] });
    }

    const terisi = new Set<number>();
    for (const { nomor, anak } of pasangan) {
        if (pasangan.filter((p) => p.anak.anakId === anak.anakId).length > 1) continue;
        nilaiUkurRekap(anak).forEach((nilai, i) => {
            const k = kolom[i];
            if (k !== null) sheet.getCell(nomor, k).value = nilai;
        });
        if (kolomTanggal !== null) isiTanggal(sheet.getCell(nomor, kolomTanggal), anak.tanggalUkur);
        terisi.add(anak.anakId);
    }
    const sisa = rekap.filter((anak) => !terisi.has(anak.anakId));
    if (sisa.length > 0) tambahSisa(workbook, sisa);

    // ExcelJS membuang tautan ke berkas lain, tetapi nama yang menunjuk ke sana
    // tersisa dan membuat Excel menolak membuka hasilnya.
    workbook.definedNames.model = workbook.definedNames.model.filter((nama) => !nama.ranges.some((r) => r.includes("[")));
    // Umur di berkas adalah rumus dari tanggal ukur.
    workbook.calcProperties.fullCalcOnLoad = true;
    return Buffer.from(await workbook.xlsx.writeBuffer());
}

export async function unduhDataSasaran(pool: Pool, pengguna: PenggunaAktif, periode: string): Promise<Buffer> {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periode)) throw new RangeError("Periode harus berformat YYYY-MM.");
    const berkas = await ambilBerkasSasaran(pool, pengguna, periode);
    if (berkas === null) {
        const bulan = new Date(periode + "-01T00:00:00Z").toLocaleDateString("id-ID", { month: "long", year: "numeric", timeZone: "UTC" });
        throw new RangeError(`Berkas Data Sasaran ${bulan} belum tersimpan karena diunggah sebelum fitur ini ada. Hubungi pengelola aplikasi untuk menyimpannya.`);
    }
    // Super admin melihat semua Posyandu; berkas ini milik satu Posyandu saja.
    const { bulanan } = await laporan(pool, { ...pengguna, superAdmin: false, posyanduIds: [berkas.posyanduId] }, periode);
    // Berkas setahun butuh beberapa detik; di thread utama itu menahan layar KMS dan tablet.
    const worker = new Worker(new URL("./sasaran-terisi-worker.ts", import.meta.url), {
        workerData: { isi: berkas.isi, sheet: berkas.sheet, rekap: bulanan },
    });
    const [hasil] = await once(worker, "message");
    return Buffer.from(hasil);
}
