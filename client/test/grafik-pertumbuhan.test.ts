import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const sumberLms = JSON.parse(
    readFileSync(
        join(
            import.meta.dirname,
            '..',
            '..',
            'server',
            'db',
            'data',
            'who-lms.json',
        ),
        'utf8',
    ),
) as { baris: unknown[] };

test('dua periode pada umur yang sama tetap punya identitas dan label masing-masing', async () => {
    const vite = await createServer({
        root: fileURLToPath(new URL('../', import.meta.url)),
        server: { middlewareMode: true, hmr: false },
    });

    try {
        const {
            default: Grafik,
            susunTitik,
            posisiUmurGrafik,
            SPEK,
        } = await vite.ssrLoadModule('/src/components/grafik-pertumbuhan.tsx');
        const { umurBulanPada } =
            await vite.ssrLoadModule('/src/lib/format.ts');
        const pengukuran = [
            {
                periodeId: '2026-08',
                tanggalUkur: '2026-08-08',
                bbKg: 15,
                z: 1.41,
            },
            {
                periodeId: '2026-07',
                tanggalUkur: '2026-07-11',
                bbKg: 14.7,
                z: 1.18,
            },
        ].map(({ z, ...p }) => ({
            ...p,
            anakId: 1,
            umurBulan: umurBulanPada('2024-02-09', p.tanggalUkur),
            tinggiCm: null,
            lilaCm: null,
            likaCm: null,
            ntob: null,
            statusKehadiran: 'hadir',
            catatanUkur: null,
            penilaian: { BB_U: { z, kategori: 'Normal', tidakWajar: false } },
        }));
        const titik = susunTitik(pengukuran, SPEK[0], '2024-02-09');
        assert.deepEqual(
            titik.map((t: { umur: number }) => t.umur),
            [29, 29],
        );
        assert.deepEqual(
            titik.map((t: { periodeId: string }) => t.periodeId),
            ['2026-07', '2026-08'],
        );
        assert.ok(
            titik[0].posisiUmur > 29 &&
                titik[0].posisiUmur < titik[1].posisiUmur,
        );
        assert.ok(titik[1].posisiUmur < 30 && titik[1].posisiUmur > 29.9);
        assert.equal(posisiUmurGrafik('2024-02-09', '2026-08-09', 30), 30);
        assert.equal(posisiUmurGrafik(null, '2026-08-08', 29), 29);
        assert.equal(posisiUmurGrafik('2024-02-09', null, 29), 29);
        assert.equal(posisiUmurGrafik('2024-01-31', '2024-02-29', 0), 0);
        assert.equal(posisiUmurGrafik('2024-02-09', '2029-03-01', 60), 60);

        const props = {
            kelamin: 'P',
            nama: 'Contoh',
            umurBalita: 32,
            tglLahir: '2024-02-09',
            keterangan: 'Data uji',
            pengukuran,
            standar: Array.from({ length: 13 }, (_, i) => ({
                indeks: 'BB_U',
                jk: 'P',
                kunci: 24 + i,
                l: 1,
                m: 13,
                s: 0.1,
            })),
        };
        const html = renderToStaticMarkup(createElement(Grafik, props));
        // Kedua label tetap terlihat, dengan sisi yang berbeda agar tidak bertumpuk.
        assert.match(
            html,
            /<text[^>]*text-anchor="end"[^>]*>\+1,18 SD<\/text>/,
        );
        assert.match(
            html,
            /<text[^>]*text-anchor="start"[^>]*>\+1,41 SD<\/text>/,
        );
        assert.equal((html.match(/role="button"/g) ?? []).length, 2);
        const posisi = [
            ...html.matchAll(/<circle[^>]*cx="([\d.]+)"[^>]*role="button"/g),
        ].map((m) => Number(m[1]));
        assert.equal(posisi.length, 2);
        assert.ok(posisi[0] < posisi[1]);

        const september = {
            ...pengukuran[0],
            periodeId: '2026-09',
            tanggalUkur: '2026-09-12',
            umurBulan: 31,
            bbKg: 15.1,
        };
        const garisBalita = (markup: string) =>
            markup.match(
                /<polyline[^>]*stroke="#16211C"[^>]*stroke-width="3\.2"[^>]*>/g,
            ) ?? [];
        const tersambung = renderToStaticMarkup(
            createElement(Grafik, {
                ...props,
                pengukuran: [...pengukuran, september],
            }),
        );
        // Agustus umur 29 dan September umur 31 tetap disambung karena periodenya berurutan.
        assert.equal(garisBalita(tersambung).length, 1);
        const terputus = renderToStaticMarkup(
            createElement(Grafik, {
                ...props,
                pengukuran: [pengukuran[1], { ...september, umurBulan: 30 }],
            }),
        );
        // Juli–September tetap dipisah walaupun umur genap hanya berbeda satu bulan.
        assert.equal(garisBalita(terputus).length, 2);

        const { susunTabel, hitungZ } = await vite.ssrLoadModule(
            '/src/lib/z-score.ts',
        );
        const tabel = susunTabel(sumberLms.baris);
        const spekLila = SPEK.find(
            (s: { indeks: string }) => s.indeks === 'LILA_U',
        );
        const ukurLila = [
            {
                anakId: 1,
                periodeId: '2026-10',
                tanggalUkur: '2026-10-14',
                umurBulan: umurBulanPada('2025-08-01', '2026-10-14'),
                bbKg: 9.5,
                tinggiCm: 76,
                lilaCm: 14,
                likaCm: null,
                ntob: null,
                statusKehadiran: 'hadir',
                catatanUkur: null,
                penilaian: {
                    LILA_U: {
                        z: hitungZ(
                            tabel,
                            'LILA_U',
                            'P',
                            posisiUmurGrafik('2025-08-01', '2026-10-14', 14),
                            14,
                            true,
                        ),
                        kategori: 'Normal',
                        tidakWajar: false,
                    },
                },
            },
            {
                anakId: 1,
                periodeId: '2026-11',
                tanggalUkur: '2026-11-14',
                umurBulan: umurBulanPada('2025-08-01', '2026-11-14'),
                bbKg: 9.7,
                tinggiCm: 77,
                lilaCm: null,
                likaCm: null,
                ntob: null,
                statusKehadiran: 'hadir',
                catatanUkur: null,
                penilaian: {},
            },
            {
                anakId: 1,
                periodeId: '2027-01',
                tanggalUkur: '2027-01-14',
                umurBulan: umurBulanPada('2025-08-01', '2027-01-14'),
                bbKg: 10.1,
                tinggiCm: 79,
                lilaCm: null,
                likaCm: null,
                ntob: null,
                statusKehadiran: 'hadir',
                catatanUkur: null,
                penilaian: {},
            },
        ];
        const titikLila = susunTitik(
            ukurLila,
            spekLila,
            '2025-08-01',
            tabel,
            'P',
        );
        assert.equal(titikLila.length, 2);
        assert.equal(titikLila[1].periodeId, '2026-11');
        assert.equal(titikLila[1].nilai, 14);
        assert.equal(titikLila[1].bawaan, '2026-10-14');
        assert.notEqual(titikLila[1].z, null);
        assert.notEqual(titikLila[1].z, titikLila[0].z);

        const ukurV6 = [
            {
                ...pengukuran[0],
                periodeId: '2026-08',
                tanggalUkur: '2026-08-08',
                bbKg: 11.2,
                penilaian: {
                    BB_U: {
                        z: -1.97,
                        kategori: 'Berat badan normal',
                        tidakWajar: false,
                    },
                    TB_U: {
                        z: -3.1,
                        kategori: 'Sangat pendek',
                        tidakWajar: false,
                    },
                },
            },
            {
                ...pengukuran[1],
                periodeId: '2026-07',
                tanggalUkur: '2026-07-11',
                bbKg: 12.1,
                penilaian: {
                    BB_U: {
                        z: -1.1,
                        kategori: 'Berat badan normal',
                        tidakWajar: false,
                    },
                },
            },
        ];
        const htmlV6 = renderToStaticMarkup(
            createElement(Grafik, { ...props, pengukuran: ukurV6 }),
        );
        assert.match(
            htmlV6,
            /<text[^>]*class="z-mendekati-svg"[^>]*fill="#A65B13"[^>]*>−1,97 SD<\/text>/,
        );
        assert.match(htmlV6, /<text[^>]*fill="#16211C"[^>]*>−1,10 SD<\/text>/);
        assert.match(
            htmlV6,
            /text-tone-red[^>]*>.*?<span>Sangat Pendek<\/span>/,
        );
        assert.match(
            htmlV6,
            /Berat badan menurut umur \(BB\/U\) · Deteksi Berat Kurang/,
        );
        assert.match(
            htmlV6,
            /aria-pressed="true"[^>]*>.*?−1,97.*?rounded-md bg-card px-2 py-0\.5 text-tone-green[^>]*>.*?<span>BB Normal<\/span>/,
        );
        assert.match(htmlV6, /Belum diukur/);
        assert.doesNotMatch(htmlV6, /Deteksi Stunting/);

        const propsLms = {
            ...props,
            tglLahir: '2025-08-01',
            umurBalita: 15,
            standar: sumberLms.baris,
            aktif: true,
        };
        const htmlLilaLangsung = renderToStaticMarkup(
            createElement(Grafik, {
                ...propsLms,
                pengukuran: [
                    {
                        anakId: 1,
                        periodeId: '2026-10',
                        tanggalUkur: '2026-10-14',
                        umurBulan: umurBulanPada('2025-08-01', '2026-10-14'),
                        bbKg: 9.5,
                        tinggiCm: 76,
                        lilaCm: 14,
                        likaCm: 45,
                        ntob: null,
                        statusKehadiran: 'hadir',
                        catatanUkur: null,
                        penilaian: {
                            LILA_U: {
                                z: 0.35,
                                kategori: null,
                                tidakWajar: false,
                            },
                            LIKA_U: {
                                z: -0.25,
                                kategori: 'Normal',
                                tidakWajar: false,
                            },
                        },
                    },
                ],
            }),
        );
        assert.match(
            htmlLilaLangsung,
            /LILA\/U<\/span><span[^>]*>\+0,35<\/span>.*?Lingkar Lengan.*?<span>Normal<\/span>/,
        );
        assert.match(
            htmlLilaLangsung,
            /LIKA\/U<\/span><span[^>]*>−0,25<\/span>.*?Lingkar Kepala.*?<span>Normal<\/span>/,
        );
        assert.doesNotMatch(htmlLilaLangsung, /Belum ada kategori/);

        const htmlLingkarTerusan = renderToStaticMarkup(
            createElement(Grafik, {
                ...propsLms,
                pengukuran: [
                    {
                        anakId: 1,
                        periodeId: '2026-10',
                        tanggalUkur: '2026-10-14',
                        umurBulan: umurBulanPada('2025-08-01', '2026-10-14'),
                        bbKg: 9.5,
                        tinggiCm: 76,
                        lilaCm: 14,
                        likaCm: 45,
                        ntob: null,
                        statusKehadiran: 'hadir',
                        catatanUkur: null,
                        penilaian: {
                            LILA_U: {
                                z: 0.35,
                                kategori: null,
                                tidakWajar: false,
                            },
                            LIKA_U: {
                                z: -0.25,
                                kategori: 'Normal',
                                tidakWajar: false,
                            },
                        },
                    },
                    {
                        anakId: 1,
                        periodeId: '2026-11',
                        tanggalUkur: '2026-11-14',
                        umurBulan: umurBulanPada('2025-08-01', '2026-11-14'),
                        bbKg: 9.7,
                        tinggiCm: 77,
                        lilaCm: null,
                        likaCm: null,
                        ntob: null,
                        statusKehadiran: 'hadir',
                        catatanUkur: null,
                        penilaian: {},
                    },
                ],
            }),
        );
        assert.match(
            htmlLingkarTerusan,
            /title="Nilai terusan dari pengukuran 14 Okt 2026"[^>]*>.*?LILA\/U.*?Lingkar Lengan.*?<span>Normal<\/span>/,
        );
        assert.match(
            htmlLingkarTerusan,
            /title="Nilai terusan dari pengukuran 14 Okt 2026"[^>]*>.*?LIKA\/U.*?Lingkar Kepala.*?<span>Normal<\/span>/,
        );

        const htmlLingkarLama = renderToStaticMarkup(
            createElement(Grafik, {
                ...propsLms,
                pengukuran: [
                    {
                        anakId: 1,
                        periodeId: '2026-11',
                        tanggalUkur: '2026-11-14',
                        umurBulan: umurBulanPada('2025-08-01', '2026-11-14'),
                        bbKg: 9.7,
                        tinggiCm: 77,
                        lilaCm: null,
                        likaCm: null,
                        ntob: null,
                        statusKehadiran: 'hadir',
                        catatanUkur: null,
                        penilaian: {},
                    },
                    {
                        anakId: 1,
                        periodeId: '2026-08',
                        tanggalUkur: '2026-08-14',
                        umurBulan: umurBulanPada('2025-08-01', '2026-08-14'),
                        bbKg: 9.1,
                        tinggiCm: 74,
                        lilaCm: 14,
                        likaCm: 44,
                        ntob: null,
                        statusKehadiran: 'hadir',
                        catatanUkur: null,
                        penilaian: {
                            LILA_U: {
                                z: 0.42,
                                kategori: null,
                                tidakWajar: false,
                            },
                            LIKA_U: {
                                z: -0.61,
                                kategori: 'Normal',
                                tidakWajar: false,
                            },
                        },
                    },
                ],
            }),
        );
        assert.match(
            htmlLingkarLama,
            /title="Terakhir diukur 14 Agu 2026; ukur ulang pada penimbangan berikutnya"[^>]*>.*?LILA\/U<\/span><span[^>]*>\+0,42<\/span>.*?Lingkar Lengan.*?<span>Perlu ukur ulang<\/span>/,
        );
        assert.match(
            htmlLingkarLama,
            /title="Terakhir diukur 14 Agu 2026; ukur ulang pada penimbangan berikutnya"[^>]*>.*?LIKA\/U<\/span><span[^>]*>−0,61<\/span>.*?Lingkar Kepala.*?<span>Perlu ukur ulang<\/span>/,
        );
    } finally {
        await vite.close();
    }
});
