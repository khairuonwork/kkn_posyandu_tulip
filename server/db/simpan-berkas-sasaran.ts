/**
 * Menyimpan berkas Data Sasaran untuk periode yang sudah diimpor sebelum
 * migrasi 042, tanpa impor ulang: profil balita, daftar sasaran, dan status
 * sesi tidak berubah. Tanpa --simpan hanya menampilkan pratinjau.
 *
 *     node --env-file=.env db/simpan-berkas-sasaran.ts FILE YYYY-MM ID_POSYANDU [--simpan]
 */
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { dapatkanPool, tutupPool } from '../src/db/pool.ts';
import { simpanBerkasSasaran } from '../src/repositories/berkas-sasaran-repository.ts';
import { bacaWorkbookSasaran } from '../src/services/sasaran-excel.ts';

const [file, periode, posyandu, mode] = process.argv.slice(2);
try {
    if (!file || !/^\d{4}-(0[1-9]|1[0-2])$/.test(periode ?? '') || !/^\d+$/.test(posyandu ?? '')) {
        throw new Error('Pemakaian: db/simpan-berkas-sasaran.ts FILE YYYY-MM ID_POSYANDU [--simpan]');
    }
    const isi = readFileSync(file);
    const cocok = (await bacaWorkbookSasaran(isi.toString('base64'))).filter((s) => s.periode === periode);
    if (cocok.length !== 1) throw new Error(`Harus ada tepat satu sheet ${periode}; ditemukan ${cocok.length}.`);
    const pool = dapatkanPool();
    const [tahun, bulan] = periode.split('-').map(Number);
    const { rows } = await pool.query<{ id: number }>(
        'SELECT id FROM periode WHERE posyandu_id=$1 AND tahun=$2 AND bulan=$3', [Number(posyandu), tahun, bulan]);
    if (!rows[0]) throw new Error(`Periode ${periode} belum ada di database.`);
    console.log(JSON.stringify({ periodeId: rows[0].id, sheet: cocok[0].sheet, baris: cocok[0].jumlahBaris, simpan: mode === '--simpan' }));
    if (mode === '--simpan') {
        await simpanBerkasSasaran(pool, { periodeId: rows[0].id, namaFile: basename(file), sheet: cocok[0].sheet, isi, penggunaId: null });
        console.log('Berkas tersimpan. Profil balita, sasaran, dan hasil ukur tidak diubah.');
    }
} finally { await tutupPool(); }
