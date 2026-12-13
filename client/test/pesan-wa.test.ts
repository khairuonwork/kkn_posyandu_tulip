/**
 * Pesan hasil penimbangan untuk orang tua: nomor baku, tautan wa.me, dan isi
 * pesan. Baris tanpa nilai harus hilang, dan NIK tidak disertakan.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { tentukanKesimpulan } from '../src/lib/kesimpulan-gizi.ts';
import {
    kalimatKesimpulan,
    namaDepan,
    namaLengkap,
    nomorBaku,
    nomorTampil,
    susunPesan,
    tautanWa,
    tautanWaWeb,
} from '../src/lib/pesan-wa.ts';
import type { Pengukuran } from '../src/types/posyandu.ts';

const ukur = (isi: Partial<Pengukuran>): Pengukuran => ({
    anakId: 1,
    periodeId: '2026-09',
    tanggalUkur: '2026-09-17',
    umurBulan: 30,
    bbKg: 10.9,
    tinggiCm: 88.7,
    lilaCm: null,
    likaCm: null,
    ntob: null,
    statusKehadiran: 'hadir',
    catatanUkur: null,
    penilaian: {
        BB_U: { z: -1.4, kategori: 'Berat badan normal', tidakWajar: false },
        TB_U: { z: -0.8, kategori: 'Normal', tidakWajar: false },
        BB_TB: { z: -0.5, kategori: 'Gizi baik', tidakWajar: false },
    },
    ...isi,
});

const bahan = (isi: Partial<Parameters<typeof susunPesan>[0]> = {}) => ({
    nama: 'Nayla Putri Ramadhani',
    umurBulan: 30,
    terbaru: ukur({}),
    duaBulanLalu: ukur({ umurBulan: 28, bbKg: 10.6 }),
    kesimpulan: 'sesuai' as const,
    lembaga: 'Posyandu Tulip RW 18',
    ...isi,
});

describe('nomor WhatsApp', () => {
    test('semua bentuk penulisan menjadi 62…', () => {
        for (const mentah of [
            '0831-8444-7563',
            '+62 831-8444-7563',
            '62831 8444 7563',
            '831 8444 7563',
        ]) {
            assert.equal(nomorBaku(mentah), '6283184447563');
        }
    });

    test('bukan nomor seluler Indonesia menghasilkan null', () => {
        assert.equal(nomorBaku(null), null);
        assert.equal(nomorBaku(''), null);
        assert.equal(nomorBaku('12345'), null);
        assert.equal(nomorBaku('021 5551 234'), null);
    });

    test('tampilan dan tautan', () => {
        assert.equal(nomorTampil('6283184447563'), '+62 831-8444-7563');
        assert.equal(
            tautanWa('6283184447563', 'Halo\nIbu'),
            'https://wa.me/6283184447563?text=Halo%0AIbu',
        );
        assert.equal(
            tautanWaWeb('6283184447563', 'Halo\nIbu & #1'),
            'https://web.whatsapp.com/send?phone=6283184447563&text=Halo%0AIbu%20%26%20%231',
        );
    });
});

describe('susunPesan', () => {
    test('kategori gizi lebih tidak menghasilkan kesimpulan pertumbuhan baik', () => {
        for (const kategori of [
            'Berisiko gizi lebih',
            'Gizi lebih',
            'Risiko Gizi Lebih',
            'Gizi Lebih',
        ]) {
            const terbaru = ukur({
                penilaian: {
                    BB_U: {
                        z: 0.4,
                        kategori: 'Berat badan normal',
                        tidakWajar: false,
                    },
                    TB_U: { z: 0.1, kategori: 'Normal', tidakWajar: false },
                    BB_TB: { z: 1.7, kategori, tidakWajar: false },
                },
            });
            const kesimpulan = tentukanKesimpulan(terbaru.penilaian, {
                ambangWaspada: -1,
                ambangRujukan: -2,
            });
            assert.equal(kesimpulan, 'dipantau');
            const pesan = susunPesan(bahan({ terbaru, kesimpulan }));
            assert.match(
                pesan,
                /Pertumbuhan Nayla Putri Ramadhani perlu diperhatikan/,
            );
            assert.doesNotMatch(
                pesan,
                /Pertumbuhan Nayla Putri Ramadhani baik/,
            );
        }
    });

    test('kesimpulan tetap mengikuti ambang rendah dan mengabaikan indeks tidak wajar', () => {
        const ambang = { ambangWaspada: -1, ambangRujukan: -2 };
        assert.equal(
            tentukanKesimpulan(ukur({}).penilaian, ambang),
            'dipantau',
        );
        assert.equal(
            tentukanKesimpulan(
                {
                    BB_U: {
                        z: -2,
                        kategori: 'Berat badan normal',
                        tidakWajar: false,
                    },
                },
                ambang,
            ),
            'dipantau',
        );
        assert.equal(
            tentukanKesimpulan(
                {
                    BB_U: {
                        z: -1.97,
                        kategori: 'Berat badan normal',
                        tidakWajar: false,
                    },
                },
                ambang,
            ),
            'dipantau',
        );
        assert.equal(
            tentukanKesimpulan(
                {
                    BB_U: {
                        z: -2.01,
                        kategori: 'Berat badan kurang',
                        tidakWajar: false,
                    },
                },
                ambang,
            ),
            'diperiksa',
        );
        assert.equal(
            tentukanKesimpulan(
                { TB_U: { z: -2.2, kategori: 'Pendek', tidakWajar: false } },
                ambang,
            ),
            'diperiksa',
        );
        assert.equal(
            tentukanKesimpulan(
                {
                    BB_TB: { z: 8, kategori: 'Gizi lebih', tidakWajar: true },
                    TB_U: { z: 0, kategori: 'Normal', tidakWajar: false },
                },
                ambang,
            ),
            'sesuai',
        );
    });

    test('nama depan: huruf kapital semua dari arsip menjadi Judul', () => {
        assert.equal(namaDepan('ADITAMA ABQARY SYAHREZA'), 'Aditama');
        assert.equal(namaDepan('Nayla Putri'), 'Nayla');
        assert.equal(namaDepan('  rafa '), 'rafa');
        assert.match(
            susunPesan(bahan({ nama: 'ADITAMA ABQARY' })),
            /dari Aditama Abqary,/,
        );
    });

    test('memakai nama lengkap, tanpa NIK, dan menutup dengan lembaga', () => {
        const pesan = susunPesan(bahan());

        assert.match(pesan, /^Yth\. Ibu\/Bapak dari Nayla Putri Ramadhani,\n/);
        assert.doesNotMatch(pesan, /NIK/);
        assert.match(pesan, /Posyandu Tulip RW 18$/);
    });

    test('nama lengkap dan spasi berlebih ditangani di semua kesimpulan', () => {
        for (const [nama, singkat] of [
            ['  rafa  ', 'rafa'],
            ['  ADITAMA   ABQARY  ', 'Aditama Abqary'],
            ['  NAYLA   PUTRI RAMADHANI  ', 'Nayla Putri Ramadhani'],
        ]) {
            for (const kesimpulan of [
                'sesuai',
                'dipantau',
                'diperiksa',
            ] as const) {
                const pesan = susunPesan(bahan({ nama, kesimpulan }));
                assert.ok(
                    pesan.startsWith(`Yth. Ibu/Bapak dari ${singkat},\n`),
                );
                assert.ok(
                    pesan.includes(
                        `*${kesimpulan === 'diperiksa' ? `Sebaiknya ${singkat} diperiksa ke puskesmas.` : `Pertumbuhan ${singkat} ${kesimpulan === 'sesuai' ? 'baik' : 'perlu diperhatikan'}.`}*`,
                    ),
                );

                if (kesimpulan === 'diperiksa') {
                    assert.ok(
                        pesan.includes(`Mohon bawa ${singkat} ke puskesmas`),
                    );
                }
            }
        }
    });

    test('memuat angka, kategori yang mudah dipahami, dan selisih 2 bulan', () => {
        const pesan = susunPesan(bahan());

        assert.match(pesan, /• Berat badan 10,9 kg: normal/);
        assert.match(pesan, /• Tinggi badan 88,7 cm: normal/);
        assert.match(pesan, /• Status gizi: gizi baik/);
        assert.doesNotMatch(pesan, /BB\/U|TB\/U|SD/);
        assert.match(pesan, /• Berat badan naik 0,3 kg dibanding 2 bulan lalu/);
    });

    test('baris tanpa nilai hilang, bukan tercetak sebagai tanda pisah', () => {
        const pesan = susunPesan(
            bahan({
                duaBulanLalu: undefined,
                terbaru: ukur({ tinggiCm: null }),
            }),
        );

        assert.doesNotMatch(pesan, /Lingkar|Tinggi|dibanding|—/);
    });

    test('di bawah 24 bulan memakai panjang badan', () => {
        const pesan = susunPesan(bahan({ umurBulan: 10 }));

        assert.match(pesan, /• Panjang badan 88,7 cm: normal/);
    });

    test('tiga kesimpulan menyebut nama lengkap dan tidak memakai kata sehat', () => {
        const judul = (kesimpulan: 'sesuai' | 'dipantau' | 'diperiksa') =>
            susunPesan(bahan({ kesimpulan })).match(/\n\*(.+)\*\n/)?.[1];

        assert.equal(
            judul('sesuai'),
            'Pertumbuhan Nayla Putri Ramadhani baik.',
        );
        assert.equal(
            judul('dipantau'),
            'Pertumbuhan Nayla Putri Ramadhani perlu diperhatikan.',
        );
        assert.equal(
            judul('diperiksa'),
            'Sebaiknya Nayla Putri Ramadhani diperiksa ke puskesmas.',
        );

        for (const k of ['sesuai', 'dipantau', 'diperiksa'] as const) {
            assert.doesNotMatch(susunPesan(bahan({ kesimpulan: k })), /sehat/i);
        }
    });

    test('anjuran di pesan sama dengan anjuran di layar', () => {
        for (const k of ['sesuai', 'dipantau', 'diperiksa'] as const) {
            const { anjuran } = kalimatKesimpulan(k, 'Nayla Putri Ramadhani');

            assert.ok(susunPesan(bahan({ kesimpulan: k })).includes(anjuran));
        }

        assert.match(
            kalimatKesimpulan('diperiksa', 'Nayla Putri').anjuran,
            /bawa Nayla Putri ke puskesmas/,
        );
    });

    test('nama berinisial tetap utuh pada namaLengkap dan kalimatKesimpulan', () => {
        assert.equal(namaLengkap('M. KHALID ALTAIR'), 'M. Khalid Altair');
        assert.equal(namaLengkap('M. Khalid Altair'), 'M. Khalid Altair');
        assert.equal(namaLengkap('M Khalid Altair'), 'M Khalid Altair');
        assert.equal(
            kalimatKesimpulan('sesuai', 'M. KHALID ALTAIR').judul,
            'Pertumbuhan M. Khalid Altair baik.',
        );
        assert.match(
            kalimatKesimpulan('diperiksa', 'M. Khalid Altair').anjuran,
            /Mohon bawa M\. Khalid Altair ke puskesmas/,
        );
    });

    test('LILA dan LIKA muncul bila ada, LILA tanpa kategori', () => {
        const pesan = susunPesan(
            bahan({
                terbaru: ukur({
                    lilaCm: 15.2,
                    likaCm: 49,
                    penilaian: {
                        LILA_U: { z: 0.5, kategori: null, tidakWajar: false },
                        LIKA_U: {
                            z: -0.3,
                            kategori: 'Normal',
                            tidakWajar: false,
                        },
                    },
                }),
            }),
        );

        assert.match(pesan, /• Lingkar lengan atas 15,2 cm/);
        assert.match(pesan, /• Lingkar kepala 49,0 cm: normal/);
    });

    test('menyertakan hasil diskusi tumbuh kembang, rekomendasi rumah, dan tautan PDF bila tersedia', () => {
        const pesan = susunPesan(
            bahan({
                tautan: 'http://localhost:5173/#/hasil/token-uji',
                diskusiKia: {
                    kelompokLabel: '24–35 bulan (2–3 tahun)',
                    ya: 7,
                    tidak: 1,
                    belum: 0,
                    total: 8,
                    arahan: 'Segera konsultasikan ke Puskesmas untuk pemeriksaan perkembangan.',
                    catatan: 'Anak aktif bermain bola bersama kakak.',
                    tindakLanjut: 'Kunjungan ulang minggu depan.',
                    makan: ['Makan makanan keluarga 3 kali sehari.'],
                    stimulasi: ['Ajak anak bercerita dan menyebut nama benda.'],
                },
            }),
        );

        assert.match(
            pesan,
            /\*Hasil Diskusi Tumbuh Kembang \(24–35 bulan \(2–3 tahun\)\)\*/,
        );
        assert.match(
            pesan,
            /• Pemantauan: 7 sesuai \(Ya\), 1 perlu perhatian \(Tidak\) dari 8 butir/,
        );
        assert.match(
            pesan,
            /• Catatan pengamatan: Anak aktif bermain bola bersama kakak\./,
        );
        assert.match(
            pesan,
            /• Tindak lanjut disepakati: Kunjungan ulang minggu depan\./,
        );
        assert.match(pesan, /\*Rekomendasi perawatan & stimulasi di rumah:\*/);
        assert.match(pesan, /• Makan makanan keluarga 3 kali sehari\./);
        assert.match(
            pesan,
            /Ringkasan lengkap, panduan perawatan, dan grafik pertumbuhan \(PDF\): http:\/\/localhost:5173\/#\/hasil\/token-uji/,
        );
    });
});
