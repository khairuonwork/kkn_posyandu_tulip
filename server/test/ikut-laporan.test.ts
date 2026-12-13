import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pool } from 'pg';
import { lupakanTabelTersimpan } from '../src/repositories/standar-lms-repository.ts';
import { alasanDiLuarHitungan, beranda } from '../src/services/beranda-service.ts';
import { workbookF1 } from '../src/services/f1-export.ts';
import { susunF1 } from '../src/services/f1-service.ts';
import type { BarisBertanda } from '../src/services/laporan-perhitungan.ts';
import { laporan } from '../src/services/laporan-service.ts';

const PENGGUNA = {
    id: 1,
    peran: 'admin' as const,
    rt: null,
    aktif: true,
    superAdmin: false,
    posyanduIds: [1],
};

function lmsBbU() {
    return Array.from({ length: 61 }, (_, kunci) => ({
        indeks: 'BB_U',
        jk: 'L',
        kunci,
        l: 1,
        m: 10,
        s: 0.1,
    }));
}

function poolUntukLaporanDanBeranda(rows: Record<string, unknown>[], rtAda = true) {
    return {
        query: async (sql: string) => {
            if (sql.includes('FROM standar_lms')) return { rows: lmsBbU() };
            if (sql.includes('FROM riwayat_2t_arsip')) return { rows: [] };
            if (sql.includes('AS "ntobRaw"')) return { rows };
            if (sql.includes('LEFT JOIN cakupan_hari_h')) return { rows: [] };
            if (sql.includes('SELECT DISTINCT rt')) return { rows: [{ rt: '01' }] };
            if (sql.includes('AS "adaPengukuran"')) {
                return { rows: [{ id: '2026-09', tanggalKegiatan: '2026-09-12', adaPengukuran: true }] };
            }
            if (sql.includes('AS jumlah')) {
                return { rows: rtAda ? [{ periodeId: '2026-09', jumlah: 0 }] : [] };
            }
            return { rows: [] };
        },
    } as unknown as Pool;
}

const ukurUsiaLanjut = (ikutLaporan: boolean, statusSasaran: string | null = null) => ({
    anakId: 501,
    nama: 'ANAK LIMA TAHUN',
    nik: '3277000000000501',
    namaOrtu: 'IBU SITI',
    tglLahir: '2021-07-01', // Umur 62 bulan pada 2026-09-12
    jk: 'L',
    rt: '01',
    periodeId: '2026-09',
    tanggalUkur: '2026-09-12',
    umurHari: 1900,
    bbKg: 18.5,
    tinggiCm: 108,
    lilaCm: null,
    likaCm: null,
    ntobRaw: 'N',
    statusKehadiran: 'hadir',
    jenisUkur: 'TB',
    statusSasaran,
    ikutLaporan,
    penilaian: {},
});

test('alasanDiLuarHitungan dan Beranda memisahkan anak >= 60 bulan menurut opsi periode', async () => {
    const baris = (ikut: boolean, statusSasaran: string | null = null) =>
        ({ ...ukurUsiaLanjut(ikut, statusSasaran), umurLengkap: '5Thn2Bln11Hari', nt: null, kenaikanGram: null, kbmGram: null, duaT: false, jumlahTBerturut: 0 }) as unknown as BarisBertanda;

    assert.equal(alasanDiLuarHitungan(baris(false, null), true), 'Umur 5 tahun ke atas');
    assert.equal(alasanDiLuarHitungan(baris(true, null), true), null);
    assert.equal(alasanDiLuarHitungan(baris(true, 'pindah'), true), 'Tidak ada di daftar sasaran');

    lupakanTabelTersimpan();
    const tanpaOptIn = (await beranda(poolUntukLaporanDanBeranda([ukurUsiaLanjut(false, null)]), PENGGUNA, '2026-09', '01'))!;
    assert.equal(tanpaOptIn.ringkasan.ditimbang, 0);
    assert.deepEqual(tanpaOptIn.diLuarHitungan, [
        { anakId: 501, nama: 'ANAK LIMA TAHUN', rt: '01', alasan: 'Umur 5 tahun ke atas' },
    ]);

    lupakanTabelTersimpan();
    const denganOptIn = (await beranda(poolUntukLaporanDanBeranda([ukurUsiaLanjut(true, null)]), PENGGUNA, '2026-09', '01'))!;
    assert.equal(denganOptIn.ringkasan.ditimbang, 1);
    assert.deepEqual(denganOptIn.diLuarHitungan, []);
});

test('Laporan Z-score dan riwayat 2T mengecualikan anak >= 60 bulan kecuali diaktifkan pada periode tersebut', async () => {
    const riwayatT = (periodeId: string, bbKg: number, ikutLaporan: boolean) => ({
        ...ukurUsiaLanjut(ikutLaporan, 'selesai'),
        periodeId,
        tanggalUkur: `${periodeId}-12`,
        bbKg,
        ntobRaw: 'T',
    });

    lupakanTabelTersimpan();
    const nonaktif = await laporan(
        poolUntukLaporanDanBeranda([
            riwayatT('2026-07', 18.0, false),
            riwayatT('2026-08', 18.0, false),
            riwayatT('2026-09', 18.0, false),
        ]),
        PENGGUNA,
        '2026-09',
    );
    assert.equal(nonaktif.bulanan.length, 0);
    assert.equal(nonaktif.riwayat2T.length, 0);
    assert.equal(nonaktif.ringkasan.anakDiukur, 0);

    lupakanTabelTersimpan();
    const aktif = await laporan(
        poolUntukLaporanDanBeranda([
            riwayatT('2026-07', 18.0, true),
            riwayatT('2026-08', 18.0, true),
            riwayatT('2026-09', 18.0, true),
        ]),
        PENGGUNA,
        '2026-09',
    );
    assert.equal(aktif.bulanan.length, 1);
    assert.equal(aktif.bulanan[0].ikutLaporan, true);
    assert.equal(aktif.ringkasan.denganDuaT, 1);
    assert.equal(aktif.riwayat2T.length, 2);
});

test('F1 memasukkan anak >= 60 bulan yang diaktifkan ke kolom 36-59 tanpa "?" akibat BB/U WHO kosong', async () => {
    const dasarRow = (ikutLaporan: boolean) => ({
        posyanduId: 1,
        posyandu: 'Tulip',
        rw: '018',
        kelurahan: 'Citeureup',
        tanggalKegiatan: '2026-09-12',
        tanggalUkur: '2026-09-12',
        anakId: 501,
        nama: 'ANAK LIMA TAHUN',
        jk: 'L',
        rt: '01',
        tglLahir: '2021-07-01',
        bb: 18.5,
        ntobRaw: 'N',
        statusSasaran: null,
        diukur: true,
        gng: 'NG',
        desil: 6,
        desilKelompok: null,
        sumberEkonomi: 'Fixture',
        periodeEkonomi: '2026-09',
        asi: true,
        ikutLaporan,
    });

    const kosong = susunF1('2026-09', [dasarRow(false)], { bulanan: [], riwayat2T: [] } as never);
    assert.equal(kosong.kelompok.length, 0);

    const masuk = susunF1('2026-09', [dasarRow(true)], { bulanan: [], riwayat2T: [] } as never);
    assert.equal(masuk.kelompok.length, 1);
    assert.equal(masuk.kelompok[0].anak[0].umur, 62);
    assert.equal(masuk.kelompok[0].anak[0].kategori, null);

    const wb = await workbookF1(masuk);
    const f1 = wb.getWorksheet('F1_SEPTEMBER 2026')!;
    const raw = wb.getWorksheet('RAW DATA FOR F1_ALL')!;

    assert.equal(raw.getCell('C6').value, 62);
    // Kolom P adalah 36-59 Bulan (NG), baris ganjil untuk Laki-laki.
    assert.equal(f1.getCell('P15').result, 1);
    assert.equal(f1.getCell('P19').result, 1);
    assert.equal(f1.getCell('P27').result, 1);
    // BB/U WHO berhenti di 60 bulan, namun anak >= 60 tidak boleh memicu "?".
    assert.equal(f1.getCell('P35').result, 0);
    assert.equal(f1.getCell('P37').result, 0);
    assert.equal(f1.getCell('S35').result, 0);
    assert.equal(f1.getCell('S37').result, 0);
    assert.equal(f1.getCell('U3').value, 'SASARAN SEPTEMBER = 1');
    assert.match(String(f1.getCell('U13').value), /umur >= 60 bln/);
});
