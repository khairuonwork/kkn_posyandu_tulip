import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import express from 'express';
import type { Pool } from 'pg';
import { ruteAntrean } from '../src/http/antrean-controller.ts';
import type { PenggunaAktif } from '../src/auth/peran.ts';

test('konfirmasi KMS menolak peran lain pada seluruh jalur penyelesaian', async () => {
    let pengguna: PenggunaAktif = {id: 1, peran: 'admin', rt: null, aktif: true, superAdmin: false};
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.pengguna = pengguna; next(); });
    app.use(ruteAntrean({} as Pool));
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}`;
    try {
        for (const peran of ['kader', 'bidan', 'admin'] as const) {
            pengguna = {...pengguna, peran, superAdmin: false};
            for (const path of ['/antrean/salah/konfirmasi-kms', '/antrean/konfirmasi-semua-kms']) {
                const res = await fetch(base + path, {method:'POST',headers:{'content-type':'application/json'},body:'{}'});
                assert.equal(res.status, 403, `${peran} ${path}`);
            }
            const patch = await fetch(base + '/antrean/salah', {method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({status:'done'})});
            assert.equal(patch.status, 403, `${peran} PATCH done`);
        }
        for (const p of [{peran:'kms' as const,superAdmin:false},{peran:'admin' as const,superAdmin:true}]) {
            pengguna = {...pengguna,...p};
            const res = await fetch(base + '/antrean/salah/konfirmasi-kms', {method:'POST',headers:{'content-type':'application/json'},body:'{}'});
            assert.equal(res.status, 400, `${p.peran} melewati otorisasi`);
        }
    } finally {
        server.closeAllConnections();
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
});

test('KMS menerima periode portal dan mempertahankan ID tablet', async () => {
    const calls: unknown[][] = [];
    const pool = {
        async query(sql: string, values: unknown[]) {
            calls.push(values);
            if (sql.startsWith('SELECT id FROM periode')) {
                return { rows: values[1] === 10 ? [{ id: 28 }] : [] };
            }
            return { rows: [{ id: 'antrean_20261009_1', status: 'kms_review' }] };
        },
    } as unknown as Pool;
    const app = express();
    app.use((req, _res, next) => {
        req.pengguna = { id: 1, peran: 'kms', rt: null, aktif: true, posyanduIds: [7], superAdmin: false };
        next();
    });
    app.use(ruteAntrean(pool));
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const url = `http://127.0.0.1:${address.port}/antrean`;
    try {
        const portal = await fetch(`${url}?periodeId=2026-10&tanggal=2026-10-09`);
        assert.equal(portal.status, 200);
        const body = await portal.json() as { items: { status: string }[] };
        assert.equal(body.items[0].status, 'kms_review');
        // Query berikutnya menghitung prioritas KMS; periode dan daftar tetap dua query pertama.
        assert.deepEqual(calls.slice(0, 2), [[2026, 10, false, [7]], [28, '2026-10-09', false, [7]]]);
        calls.length = 0;
        assert.equal((await fetch(`${url}?periodeId=28&tanggal=2026-10-09`)).status, 200);
        assert.deepEqual(calls.slice(0, 1), [[28, '2026-10-09', false, [7]]]);
        assert.equal((await fetch(`${url}?periodeId=2026-13&tanggal=2026-10-09`)).status, 400);
        assert.equal((await fetch(`${url}?periodeId=2026-11&tanggal=2026-10-09`)).status, 404);
    } finally {
        server.closeAllConnections();
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
});

test('meja akun KMS tetap terlihat saat periode bulan ini belum tersedia', async () => {
    const pool = {
        async query(sql: string) {
            if (sql.includes('FROM periode p')) return { rows: [] };
            if (sql.includes('FROM pengguna_posyandu')) return { rows: [{ mejaKms: 3 }] };
            throw new Error('Query tidak diharapkan');
        },
    } as unknown as Pool;
    const app = express();
    app.use((req, _res, next) => {
        req.pengguna = { id: 1, peran: 'kms', rt: null, aktif: true, posyanduIds: [7] };
        next();
    });
    app.use(ruteAntrean(pool));
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    try {
        const res = await fetch(`http://127.0.0.1:${address.port}/antrean-kms`);
        assert.equal(res.status, 200);
        const body = await res.json() as { items: unknown[]; mejaKms: number; periode: string | null; tanggal: string };
        assert.deepEqual(body.items, []);
        assert.equal(body.mejaKms, 3);
        assert.equal(body.periode, null);
        assert.match(body.tanggal, /^\d{4}-\d{2}-\d{2}$/);
    } finally {
        server.closeAllConnections();
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
});

test('GET /antrean-kms meneruskan tanggal hari ini ke sesiKms dan mengembalikan antrean dari periode aktif', async () => {
    const calls: Array<{ sql: string; values: unknown[] }> = [];
    const pool = {
        async query(sql: string, values: unknown[] = []) {
            calls.push({ sql, values });
            if (sql.includes('AS "tanggalAntrean"')) return { rows: [{ id: 322, mejaKms: 1 }] };
            if (sql.includes('JOIN sasaran s ON s.id = q.sasaran_id')) {
                return {
                    rows: [{
                        id: 'antrean_20261210_88', anakId: 81, nomor: 1, urutan: 1,
                        nama: 'Balita Uji', namaOrtu: 'Ibu Uji', rt: '01', status: 'kms_review',
                        checkedInAt: '2026-12-10T03:06:49.432Z', mejaKms: null, tibaKms: false,
                        sudahDiukur: true, catatan: null, catatanKhusus: null, catatanKms: null,
                        masihMenyusui: null, asiEksklusif: null, ikutKb: null, jenisKb: null,
                        kmsPetugasId: null, kmsPetugasNama: null,
                    }],
                };
            }
            return { rows: [] };
        },
    } as unknown as Pool;
    const app = express();
    app.use((req, _res, next) => {
        req.pengguna = { id: 93, peran: 'kms', rt: null, aktif: true, posyanduIds: [1] };
        next();
    });
    app.use(ruteAntrean(pool));
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    try {
        const res = await fetch(`http://127.0.0.1:${address.port}/antrean-kms`);
        assert.equal(res.status, 200);
        const body = await res.json() as { items: Array<{ id: string; sudahDiukur: boolean }>; mejaKms: number };
        assert.equal(body.mejaKms, 1);
        assert.equal(body.items.length, 1);
        assert.equal(body.items[0].id, 'antrean_20261210_88');
        assert.equal(body.items[0].sudahDiukur, true);
        const sesiQuery = calls[0];
        assert.match(sesiQuery.sql, /EXISTS \(SELECT 1 FROM sasaran s/);
        assert.match(sesiQuery.sql, /EXISTS \(\s*SELECT 1 FROM antrean_layanan q/);
        assert.equal(sesiQuery.values.length, 5);
        assert.match(String(sesiQuery.values[2]), /^\d{4}-\d{2}$/);
        assert.match(String(sesiQuery.values[3]), /^\d{4}-\d{2}-\d{2}$/);
        assert.equal(sesiQuery.values[4], false);
        assert.equal(calls[1].values[0], 322);
        assert.equal(calls[1].values[1], sesiQuery.values[3]);
    } finally {
        server.closeAllConnections();
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
});

test('GET /antrean-kms?periode=2026-11 memakai periode eksplisit dan tanggal antrean fallback', async () => {
    const calls: Array<{ sql: string; values: unknown[] }> = [];
    const pool = {
        async query(sql: string, values: unknown[] = []) {
            calls.push({ sql, values });
            if (sql.includes('AS "tanggalAntrean"')) {
                return { rows: [{ id: 322, periode: '2026-11', mejaKms: 1, tanggalAntrean: '2026-12-10' }] };
            }
            if (sql.includes('JOIN sasaran s ON s.id = q.sasaran_id')) {
                return {
                    rows: [{
                        id: 'antrean_20261210_88', anakId: 81, nomor: 1, urutan: 1,
                        nama: 'Balita Uji', namaOrtu: 'Ibu Uji', rt: '01', status: 'kms_review',
                        checkedInAt: '2026-12-10T03:06:49.432Z', mejaKms: null, tibaKms: false,
                        sudahDiukur: true, catatan: null, catatanKhusus: null, catatanKms: null,
                        masihMenyusui: null, asiEksklusif: null, ikutKb: null, jenisKb: null,
                        kmsPetugasId: null, kmsPetugasNama: null,
                    }],
                };
            }
            return { rows: [] };
        },
    } as unknown as Pool;
    const app = express();
    app.use((req, _res, next) => {
        req.pengguna = { id: 93, peran: 'kms', rt: null, aktif: true, posyanduIds: [1] };
        next();
    });
    app.use(ruteAntrean(pool));
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    try {
        const res = await fetch(`http://127.0.0.1:${address.port}/antrean-kms?periode=2026-11`);
        assert.equal(res.status, 200);
        const body = await res.json() as { items: Array<{ id: string }>; periode: string; tanggal: string };
        assert.equal(body.periode, '2026-11');
        assert.equal(body.tanggal, '2026-12-10');
        assert.equal(body.items.length, 1);
        assert.equal(body.items[0].id, 'antrean_20261210_88');
        assert.equal(calls[0].values[2], '2026-11');
        assert.equal(calls[0].values[4], true);
        assert.equal(calls[1].values[0], 322);
        assert.equal(calls[1].values[1], '2026-12-10');

        const bad = await fetch(`http://127.0.0.1:${address.port}/antrean-kms?periode=salah`);
        assert.equal(bad.status, 400);
    } finally {
        server.closeAllConnections();
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
});

test('POST /antrean-kms/:id/panggilan memakai periode dan tanggal dari baris antrean', async () => {
    const calls: Array<{ sql: string; values: unknown[] }> = [];
    const klien = {
        async query(sql: string, values: unknown[] = []) {
            calls.push({ sql, values });
            if (sql.includes('FROM antrean_layanan q') && sql.includes('WHERE q.id=$1')) {
                return { rows: [{ periodeId: 322, tanggal: '2026-12-10' }] };
            }
            if (sql.includes('SELECT up.meja_kms AS meja')) return { rows: [{ meja: 1 }] };
            if (sql.includes('UPDATE antrean_layanan q SET')) return { rows: [{ nomor: 1 }] };
            return { rows: [] };
        },
        release: () => {},
    };
    const pool = { connect: async () => klien, query: klien.query } as unknown as Pool;
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
        req.pengguna = { id: 93, peran: 'kms', rt: null, aktif: true, posyanduIds: [1] };
        next();
    });
    app.use(ruteAntrean(pool));
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    try {
        const res = await fetch(`http://127.0.0.1:${address.port}/antrean-kms/antrean_20261210_88/panggilan`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ aksi: 'panggil', meja: 1 }),
        });
        assert.equal(res.status, 200);
        assert.deepEqual(await res.json(), { ok: true });
        const update = calls.find(c => c.sql.includes('UPDATE antrean_layanan q SET'));
        assert.ok(update);
        assert.equal(update.values[1], 322);
        assert.equal(update.values[2], '2026-12-10');
        assert.match(update.sql, /bb_kg > 0 AND ukur\.tinggi_cm > 0/);
    } finally {
        server.closeAllConnections();
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
});

test('GET /antrean-kms menyaring balita belum diukur kecuali yang sedang di meja atau sudah selesai', async () => {
    const calls: Array<{ sql: string; values: unknown[] }> = [];
    const baseItem = {
        urutan: 1, namaOrtu: 'Ibu Uji', rt: '01', checkedInAt: '2026-12-10T03:06:49.432Z',
        tibaKms: false, catatan: null, catatanKhusus: null, catatanKms: null,
        masihMenyusui: null, asiEksklusif: null, ikutKb: null, jenisKb: null,
        kmsPetugasId: null, kmsPetugasNama: null,
    };
    const pool = {
        async query(sql: string, values: unknown[] = []) {
            calls.push({ sql, values });
            if (sql.includes('AS "tanggalAntrean"')) {
                return { rows: [{ id: 322, periode: '2026-12', mejaKms: 1, tanggalAntrean: '2026-12-10' }] };
            }
            if (sql.includes('JOIN sasaran s ON s.id = q.sasaran_id')) {
                return {
                    rows: [
                        { ...baseItem, id: 'antrean_20261210_1', anakId: 11, nomor: 1, nama: 'Belum Diukur', status: 'waiting', mejaKms: null, sudahDiukur: false },
                        { ...baseItem, id: 'antrean_20261210_2', anakId: 12, nomor: 2, nama: 'Sudah Diukur', status: 'kms_review', mejaKms: null, sudahDiukur: true },
                        { ...baseItem, id: 'antrean_20261210_3', anakId: 13, nomor: 3, nama: 'Di Meja', status: 'waiting', mejaKms: 1, sudahDiukur: false },
                        { ...baseItem, id: 'antrean_20261210_4', anakId: 14, nomor: 4, nama: 'Sudah Selesai', status: 'done', mejaKms: 1, sudahDiukur: false },
                    ],
                };
            }
            return { rows: [] };
        },
    } as unknown as Pool;
    const app = express();
    app.use((req, _res, next) => {
        req.pengguna = { id: 93, peran: 'kms', rt: null, aktif: true, posyanduIds: [1] };
        next();
    });
    app.use(ruteAntrean(pool));
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    try {
        const res = await fetch(`http://127.0.0.1:${address.port}/antrean-kms`);
        assert.equal(res.status, 200);
        const body = await res.json() as { items: Array<{ id: string }> };
        assert.deepEqual(
            body.items.map(item => item.id),
            ['antrean_20261210_2', 'antrean_20261210_3', 'antrean_20261210_4'],
        );
    } finally {
        server.closeAllConnections();
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
});
