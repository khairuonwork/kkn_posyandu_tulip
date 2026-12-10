import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PoolClient } from 'pg';
import { upsertPengukuran } from '../src/repositories/anak-repository.ts';
import type { PenggunaAktif } from '../src/auth/peran.ts';

type Query = { text: string; values: unknown[] };
const admin: PenggunaAktif = { id: 309, peran: 'admin', rt: null, aktif: true, superAdmin: true };

/** Klien tiruan: antrean anak ini sudah ada atau belum ada. */
function klien(
    statusAntrean: string | null,
    opsi?: { sesiDitutupPada?: string | null; id?: string; tanggal?: string },
) {
    const sesiDitutupPada = opsi && 'sesiDitutupPada' in opsi ? opsi.sesiDitutupPada : '2026-11-14T10:00:00Z';
    const log: Query[] = [];
    const db = {
        query: async (text: string, values: unknown[] = []) => {
            log.push({ text, values });
            if (text.includes('FROM anak a')) return { rows: [{ id: 199, posyandu_id: 1 }] };
            if (text.includes('SELECT id FROM periode WHERE posyandu_id')) return { rows: [{ id: 2 }] };
            if (text.includes('FROM sasaran s')) return { rows: [{ status: sesiDitutupPada ? 'tidak_hadir' : 'menunggu', catatan: '', sesiDitutupPada }] };
            if (text.includes('INSERT INTO pengukuran')) return { rows: [{ id: 900 }] };
            if (text.includes('SELECT id FROM sasaran WHERE periode_id')) return { rows: [{ id: 77 }] };
            if (text.includes('SELECT id, status') && text.includes('FROM antrean_layanan')) {
                return {
                    rows: statusAntrean
                        ? [{ id: opsi?.id ?? 'antrean_20261114_77', status: statusAntrean, tanggal: opsi?.tanggal ?? '2026-11-14' }]
                        : [],
                };
            }
            if (text.includes('generate_series')) return { rows: [{ nomor: 4 }] };
            if (text.includes('coalesce(max(urutan),0)::int AS urutan')) return { rows: [{ urutan: 70 }] };
            return { rows: [] };
        },
    };
    return { db: db as unknown as PoolClient, log };
}

const data = {
    idPengukuran: 'ukur_3277032512230001_202611', anakId: 199, nik: '3277032512230001',
    tanggalUkur: '2026-11-14', bbKg: 14, tinggiCm: 92, jenisUkur: 'TB' as const,
    lilaCm: 19, likaCm: 50, ntob: 'N', statusKehadiran: 'hadir' as const, catatanKhusus: null,
};

test('pengukuran mengaktifkan antrean batal dengan nomor kosong, bukan nomor lama yang bisa bentrok', async () => {
    const { db, log } = klien('cancelled');
    const hasil = await upsertPengukuran(db, admin, data);
    assert.equal(hasil?.susulan, true, 'anak tidak hadir setelah sesi ditutup dicatat sebagai susulan');
    const aktifkan = log.find(q => q.text.includes("SET status='kms_review', nomor=$3"));
    assert.ok(aktifkan, 'antrean batal harus mendapat nomor baru');
    assert.equal(aktifkan.values[2], 4);
    const kunci = log.findIndex(q => q.text.includes('pg_advisory_xact_lock($1::integer, $2::integer)'));
    const nomor = log.findIndex(q => q.text.includes('generate_series'));
    assert.ok(kunci >= 0 && kunci < nomor, 'nomor dihitung di bawah kunci hari yang sama dengan check-in');
});

test('pengukuran tanpa antrean membuat antrean dengan nomor kosong terkecil', async () => {
    const { db, log } = klien(null);
    await upsertPengukuran(db, admin, data);
    const insert = log.find(q => q.text.includes('INSERT INTO antrean_layanan'));
    assert.ok(insert);
    assert.deepEqual(insert.values.slice(4, 6), [4, 71]);
});

test('pengukuran lintas bulan pada sesi terbuka memperbarui antrean hari ini tanpa membuat baris duplikat', async () => {
    const { db, log } = klien('called', { sesiDitutupPada: null, id: 'antrean_20261210_77', tanggal: '2026-12-10' });
    await upsertPengukuran(db, admin, { ...data, tanggalUkur: '2026-11-30' }, '2026-12-10');
    assert.equal(log.some(q => q.text.includes('INSERT INTO antrean_layanan')), false);
    const update = log.find(q => q.text.includes("SET status='kms_review'") && q.text.includes('WHERE id=$1'));
    assert.ok(update);
    assert.equal(update.values[0], 'antrean_20261210_77');
});

test('pengukuran lintas bulan tanpa check-in menyisipkan antrean hari ini dan mengunci kedua tanggal secara berurutan', async () => {
    const { db, log } = klien(null, { sesiDitutupPada: null });
    await upsertPengukuran(db, admin, { ...data, tanggalUkur: '2026-11-30' }, '2026-12-10');
    const insert = log.find(q => q.text.includes('INSERT INTO antrean_layanan'));
    assert.ok(insert);
    assert.equal(insert.values[0], 'antrean_20261210_77');
    assert.equal(insert.values[3], '2026-12-10');
    const kunci = log
        .map((q, idx) => ({ q, idx }))
        .filter(x => x.q.text.includes('pg_advisory_xact_lock($1::integer, $2::integer)'));
    assert.deepEqual(kunci.map(x => x.q.values[1]), [20261130, 20261210]);
    const kunciSasaran = log.findIndex(q => q.text.includes('FOR UPDATE OF s'));
    assert.ok(kunci.every(x => x.idx < kunciSasaran));
});
