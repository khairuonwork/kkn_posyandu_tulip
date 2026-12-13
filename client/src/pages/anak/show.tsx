/**
 * Detail anak — docs/10-prd-demo-frontend.md bagian 6.5.
 *
 * Layar yang paling sering membuat client mengangguk: riwayat pertumbuhan satu
 * anak sebagai satu garis.
 *
 * Urutannya sengaja vonis dulu, identitas belakangan. Kader membuka layar ini
 * untuk tahu kondisi anaknya, bukan untuk membaca ulang NIK yang barusan ia
 * klik namanya.
 */

import { Check, Clock, CreditCard, Info, Pencil } from 'lucide-react';
import { useState } from 'react';
import DialogKirimWa from '@/components/dialog-kirim-wa';
import Halaman from '@/components/halaman';
import IkonWhatsApp from '@/components/ikon-whatsapp';
import {
    labelIndeks,
    namaTampil,
    satuan,
    tanggalPanjang,
    umurBulanPada,
    umurPanjang,
} from '@/lib/format';
import { tandaGizi, tentukanKesimpulan } from '@/lib/kesimpulan-gizi';
import { buatTautanLembar } from '@/lib/lembar';
import { penilaianLayak, terbaruUntuk } from '@/lib/penilaian-utama';
import { kalimatKesimpulan, nomorBaku, susunPesan } from '@/lib/pesan-wa';
import type { DiskusiKiaWa } from '@/lib/pesan-wa';
import type { Pengukuran } from '@/types/posyandu';
import { DialogCetak } from './detail/dialog-cetak';
import { DialogUbah } from './detail/dialog-ubah';
import { StatusNaik } from './detail/status-naik';
import { TabGrafik } from './detail/tab-grafik';
import { TabKurva } from './detail/tab-kurva';
import { TabProfil } from './detail/tab-profil';
import { TabRiwayat } from './detail/tab-riwayat';
import { TabStatus } from './detail/tab-status';
import { TAB_DETAIL } from './detail/tipe';
import type { AmbangDetail, DetailAnakProps, TabDetail } from './detail/tipe';

export type { AmbangDetail };
export { StatusNaik };

/** Nomor uji WhatsApp dari client/.env.local; null di lingkungan sebenarnya. */
const NOMOR_UJI = nomorBaku(import.meta.env.VITE_WA_NOMOR_UJI);

function akhirBulan(periodeId: string): string {
    const [tahun, bulan] = periodeId.split('-').map(Number);

    return new Date(Date.UTC(tahun, bulan, 0)).toISOString().slice(0, 10);
}

export default function DetailAnak({
    anak,
    pengukuran,
    standarLms,
    peran,
    periode,
    ambang,
    wilayahRt,
    noWa,
    lembaga,
    onSimpan,
    sumberLive = false,
    waTerkirim = null,
    onKonfirmasiWa,
    ikutLaporan = null,
    onUbahIkutLaporan,
    kembaliKe = { href: '/balita', label: 'Data Balita' },
}: DetailAnakProps) {
    const [umurDisorot, setUmurDisorot] = useState<number | null>(null);
    const [tabAktif, setTabAktif] = useState<TabDetail>(
        peran === 'kms' ? 'kurva' : 'profil',
    );
    const [arahTab, setArahTab] = useState<'maju' | 'mundur'>('maju');
    const [dialog, setDialog] = useState<'ubah' | 'cetak' | 'wa' | null>(null);
    const [infoKiaWa, setInfoKiaWa] = useState<DiskusiKiaWa | null>(null);
    const [menyimpanWa, setMenyimpanWa] = useState(false);
    const [tersimpanWa, setTersimpanWa] = useState(false);
    const [galatWa, setGalatWa] = useState('');
    const [menyimpanIkut, setMenyimpanIkut] = useState(false);
    const [tersimpanIkut, setTersimpanIkut] = useState(false);
    const [galatIkut, setGalatIkut] = useState('');
    // Kader hanya melihat di web; perubahan data lewat bidan atau admin.
    const bolehUbah =
        peran !== 'kms' && peran !== 'kader' && onSimpan !== undefined;
    const bolehCetak = peran !== 'kader' && peran !== 'kms';
    // Kader di web hanya melihat; kader KMS, bidan, dan admin dapat mengirim WhatsApp.
    const bolehWa = peran !== 'kader';
    const terbaru = terbaruUntuk(pengukuran, periode);
    const bolehKonfirmasiWa =
        bolehWa &&
        onKonfirmasiWa !== undefined &&
        waTerkirim !== null &&
        terbaru !== null &&
        !(NOMOR_UJI !== null && sumberLive);
    const nama = namaTampil(anak.nama);
    const inisial = nama
        .split(' ')
        .filter((bagian) => bagian.length > 0)
        .map((bagian) => bagian[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();

    // Umur dihitung terhadap periode yang dilihat, bukan diambil dari
    // pengukuran terakhir. Untuk anak yang dua bulan tidak hadir, umur lama itu
    // salah — dan ia juga yang memilih label PB/U atau TB/U serta kalimat cara
    // ukur, sehingga seluruh halaman bisa memakai protokol yang keliru.
    const umur = umurBulanPada(anak.tglLahir, periode.tanggalKegiatan);
    const tanggalAcuanLaporan =
        terbaru?.tanggalUkur ??
        periode.tanggalKegiatan ??
        akhirBulan(periode.id);
    const umurLaporan = umurBulanPada(anak.tglLahir, tanggalAcuanLaporan);
    const usiaLanjut = umurLaporan !== null && umurLaporan >= 60;

    const hasilTerakhir = pengukuran.find(
        (p) => p.statusKehadiran === 'hadir' && p.tanggalUkur !== null,
    );
    const indeksTidakWajar =
        terbaru === null
            ? []
            : (['BB_TB', 'BB_U', 'TB_U'] as const).filter(
                  (namaIndeks) => terbaru.penilaian[namaIndeks]?.tidakWajar,
              );

    // Urutan tetap seperti Kartu Bantu: BB/U, PB/U atau TB/U, lalu BB/PB atau BB/TB.
    const indeks =
        terbaru === null
            ? []
            : [
                  {
                      label: 'BB/U',
                      nilai: penilaianLayak(terbaru.penilaian.BB_U),
                  },
                  {
                      label: labelIndeks('TB_U', umur),
                      nilai: penilaianLayak(terbaru.penilaian.TB_U),
                  },
                  {
                      label: labelIndeks('BB_TB', umur),
                      nilai: penilaianLayak(terbaru.penilaian.BB_TB),
                  },
              ];

    // Aturan yang sama dipakai pesan WhatsApp dan Lembar Hasil.
    const penilaianUtama = terbaru?.penilaian ?? {};
    const { perluRujukan, perluWaspada, perluTindakLanjut } = tandaGizi(
        penilaianUtama,
        ambang,
    );
    const kesimpulanWa = tentukanKesimpulan(penilaianUtama, ambang);
    // Anjuran yang sama dikirim lewat WhatsApp (lib/pesan-wa.ts).
    const edukasiKms =
        indeksTidakWajar.length > 0 ||
        indeks.every((i) => i.nilai === undefined)
            ? 'Data pengukuran ini perlu diperiksa atau diukur ulang bersama kader atau petugas kesehatan sebelum status gizi disimpulkan.'
            : kalimatKesimpulan(kesimpulanWa, nama).anjuran;

    // Nomor uji (client/.env.local) menggantikan nomor orang tua, sehingga
    // pengujian tidak pernah menyentuh nomor yang sebenarnya.
    const nomorTujuan = NOMOR_UJI ?? nomorBaku(noWa);

    const umurTerbaru = terbaru?.umurBulan ?? null;
    const duaBulanLalu =
        umurTerbaru === null
            ? undefined
            : pengukuran.find(
                  (p) =>
                      p.statusKehadiran === 'hadir' &&
                      p.umurBulan === umurTerbaru - 2,
              );

    const alasanTanpaDataWa =
        terbaru === null
            ? `Belum ada hasil pengukuran pada ${periode.label}, sehingga tidak ada yang dapat dikirim.${
                  hasilTerakhir === undefined
                      ? ''
                      : ` Pengukuran terakhir tercatat ${tanggalPanjang(hasilTerakhir.tanggalUkur)}; lihat tab Riwayat Ukur, lalu pilih periode bulan itu di kiri atas.`
              }`
            : indeksTidakWajar.length > 0
              ? 'Hasil periode ini ditandai tidak wajar. Verifikasi ulang sebelum dikirim ke orang tua.'
              : null;

    // Tombol kirim tidak dirender bila tak ada yang dapat dikirim; sebabnya
    // ditulis sebagai satu baris di bawah judul (docs/prd/feedback/F03).
    const alasanTanpaWa =
        alasanTanpaDataWa ??
        (nomorTujuan !== null
            ? null
            : (noWa ?? '').trim() === ''
              ? bolehUbah
                  ? 'Nomor WhatsApp orang tua belum diisi. Isi lewat Ubah data.'
                  : 'Nomor WhatsApp orang tua belum diisi. Minta bidan atau admin melengkapinya pada data balita.'
              : bolehUbah
                ? 'Nomor WhatsApp orang tua tidak sah. Periksa lewat Ubah data.'
                : 'Nomor WhatsApp orang tua tidak sah. Minta bidan atau admin memeriksanya pada data balita.');

    // Titik kurva hanya dari pengukuran yang punya umur dan berat sekaligus.
    const riwayatKurva = pengukuran
        .filter(
            (p): p is Pengukuran & { umurBulan: number; bbKg: number } =>
                p.umurBulan !== null &&
                p.umurBulan >= 0 &&
                p.umurBulan <= 60 &&
                p.bbKg !== null &&
                p.bbKg > 0 &&
                !p.penilaian.BB_U?.tidakWajar,
        )
        .map((p) => [p.umurBulan, p.bbKg] as [number, number])
        .sort((a, b) => a[0] - b[0]);

    const titikPerluVerifikasi = pengukuran.filter(
        (p) => p.bbKg !== null && p.penilaian.BB_U?.tidakWajar,
    ).length;

    /**
     * Selisih yang tidak masuk akal secara biologis terhadap bulan sebelumnya.
     */
    const janggal = (urutan: number): string | null => {
        const kini = pengukuran[urutan];
        const lalu = pengukuran[urutan + 1];

        if (lalu === undefined) {
            return null;
        }

        if (
            kini.tinggiCm !== null &&
            lalu.tinggiCm !== null &&
            lalu.tinggiCm - kini.tinggiCm > ambang.tinggiBerkurangMax
        ) {
            return `Tinggi berkurang ${satuan(lalu.tinggiCm - kini.tinggiCm, 'cm')} dari bulan sebelumnya`;
        }

        if (kini.bbKg !== null && lalu.bbKg !== null) {
            const selisih = kini.bbKg - lalu.bbKg;

            if (selisih > ambang.naikMax) {
                return `Berat naik ${satuan(selisih, 'kg', 2)} dalam sebulan`;
            }

            if (-selisih > ambang.turunMax) {
                return `Berat turun ${satuan(-selisih, 'kg', 2)} dalam sebulan`;
            }
        }

        return null;
    };

    return (
        <Halaman
            judul={nama}
            sop={kembaliKe.href === '/kms' ? 'kms' : 'admin'}
            kembali={kembaliKe}
            subjudul={`${umur !== null ? `${umurPanjang(umur)}, ` : ''}${
                anak.rt === null
                    ? 'RT belum tercatat'
                    : `RT ${anak.rt.padStart(2, '0')}`
            }. ${sumberLive ? 'Database live' : 'Data contoh'}.`}
            aksi={
                <>
                    {bolehCetak && (
                        <button
                            type="button"
                            onClick={() => setDialog('cetak')}
                            className="tombol-kedua"
                        >
                            <CreditCard
                                className="size-5"
                                strokeWidth={2.5}
                                aria-hidden="true"
                            />
                            Cetak kartu
                        </button>
                    )}
                    {bolehUbah && (
                        <button
                            type="button"
                            onClick={() => setDialog('ubah')}
                            className="tombol-kedua"
                        >
                            <Pencil
                                className="size-5"
                                strokeWidth={2.5}
                                aria-hidden="true"
                            />
                            Ubah data
                        </button>
                    )}
                    {bolehWa && alasanTanpaWa === null && (
                        <button
                            type="button"
                            onClick={() => setDialog('wa')}
                            className="tombol-utama"
                        >
                            <IkonWhatsApp className="size-5" />
                            Kirim ke WhatsApp
                        </button>
                    )}
                </>
            }
        >
            <div
                className="mb-5 rounded-lg border border-border-strong bg-card px-4 py-3"
                aria-live="polite"
            >
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-foreground">
                        WhatsApp · {periode.label}
                    </p>
                    {waTerkirim === null ? (
                        <span className="inline-flex items-center rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-bold text-muted-foreground">
                            Status belum tersedia
                        </span>
                    ) : waTerkirim ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-tone-green-bg px-2.5 py-0.5 text-xs font-bold text-tone-green">
                            <Check
                                className="size-3.5 shrink-0"
                                strokeWidth={2.8}
                                aria-hidden="true"
                            />
                            Sudah dikirim, dikonfirmasi kader
                        </span>
                    ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-tone-amber-bg px-2.5 py-0.5 text-xs font-bold text-tone-amber">
                            <Clock
                                className="size-3.5 shrink-0"
                                strokeWidth={2.5}
                                aria-hidden="true"
                            />
                            Belum dikonfirmasi
                        </span>
                    )}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                    Status ini dicatat oleh kader setelah mengirim pesan di
                    WhatsApp.
                </p>
                {waTerkirim === null && (
                    <p className="text-sm text-muted-foreground">
                        Jika status tidak muncul, muat ulang halaman untuk
                        mencoba lagi.
                    </p>
                )}
                {bolehWa && NOMOR_UJI !== null && sumberLive && (
                    <p className="text-sm text-muted-foreground">
                        Mode nomor uji aktif; konfirmasi pengiriman ke orang tua
                        dinonaktifkan.
                    </p>
                )}
                {bolehKonfirmasiWa && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
                        <button
                            type="button"
                            className="tombol-kedua"
                            disabled={menyimpanWa}
                            onClick={async () => {
                                setMenyimpanWa(true);
                                setTersimpanWa(false);
                                setGalatWa('');

                                try {
                                    await onKonfirmasiWa(!waTerkirim);
                                    setTersimpanWa(true);
                                } catch {
                                    setGalatWa(
                                        'Status belum tersimpan. Coba lagi.',
                                    );
                                } finally {
                                    setMenyimpanWa(false);
                                }
                            }}
                        >
                            {waTerkirim
                                ? 'Batalkan konfirmasi'
                                : 'Tandai sudah dikirim'}
                        </button>
                        {tersimpanWa && !menyimpanWa && !galatWa && (
                            <span className="inline-flex items-center rounded-full bg-tone-green-bg px-2.5 py-0.5 text-xs font-bold text-tone-green">
                                Tersimpan
                            </span>
                        )}
                    </div>
                )}
                {galatWa && (
                    <p role="alert" className="mt-2 text-sm text-tone-red">
                        {galatWa}
                    </p>
                )}
            </div>
            {bolehWa && alasanTanpaWa !== null && (
                <p
                    role="status"
                    className="mb-5 flex items-start gap-2.5 text-sm text-muted-foreground"
                >
                    <Info
                        className="mt-0.5 size-4 shrink-0"
                        strokeWidth={2.5}
                        aria-hidden="true"
                    />
                    {alasanTanpaWa}
                </p>
            )}

            {usiaLanjut && (
                <div className="mb-5 rounded-lg border border-border-strong bg-card px-4 py-3">
                    <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-foreground">
                                    Keikutsertaan laporan · {periode.label}
                                </span>
                                {tersimpanIkut &&
                                    !menyimpanIkut &&
                                    !galatIkut && (
                                        <span
                                            aria-live="polite"
                                            className="inline-flex items-center rounded-full bg-tone-green-bg px-2.5 py-0.5 text-xs font-bold text-tone-green"
                                        >
                                            Tersimpan
                                        </span>
                                    )}
                            </div>
                            <p className="mt-1 text-sm text-muted-foreground">
                                {ikutLaporan === null
                                    ? 'Status keikutsertaan periode ini belum tersedia. Muat ulang halaman untuk mencoba lagi.'
                                    : ikutLaporan
                                      ? 'Status saat ini: masuk laporan. Tetap dihitung di Beranda, Laporan Z-score, dan F1 (kolom 36-59) untuk periode ini, lalu otomatis nonaktif bulan berikutnya.'
                                      : 'Status saat ini: tidak masuk laporan (bawaan). Anak umur 5 tahun ke atas otomatis dikeluarkan dari laporan setiap awal bulan.'}
                            </p>
                            {galatIkut && (
                                <p
                                    role="alert"
                                    className="mt-1.5 text-sm font-medium text-tone-red"
                                >
                                    {galatIkut}
                                </p>
                            )}
                        </div>
                        {bolehUbah &&
                        onUbahIkutLaporan &&
                        ikutLaporan !== null ? (
                            <button
                                type="button"
                                role="switch"
                                aria-checked={ikutLaporan}
                                aria-label={`Masukkan ${nama} ke laporan ${periode.label}`}
                                disabled={menyimpanIkut}
                                onClick={async () => {
                                    setMenyimpanIkut(true);
                                    setTersimpanIkut(false);
                                    setGalatIkut('');

                                    try {
                                        await onUbahIkutLaporan(!ikutLaporan);
                                        setTersimpanIkut(true);
                                    } catch (err) {
                                        setGalatIkut(
                                            err instanceof Error
                                                ? err.message
                                                : 'Pilihan belum tersimpan. Coba lagi.',
                                        );
                                    } finally {
                                        setMenyimpanIkut(false);
                                    }
                                }}
                                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-lg p-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-wait disabled:opacity-60"
                            >
                                <span
                                    aria-hidden="true"
                                    className={`relative inline-flex h-[24px] w-[44px] shrink-0 items-center rounded-full border transition-colors duration-150 motion-reduce:transition-none ${
                                        ikutLaporan
                                            ? 'border-primary bg-primary'
                                            : 'border-border-strong bg-surface-alt'
                                    }`}
                                >
                                    <span
                                        className={`inline-block size-[18px] rounded-full bg-card shadow-xs transition-transform duration-150 motion-reduce:transition-none ${
                                            ikutLaporan
                                                ? 'translate-x-[22px]'
                                                : 'translate-x-[2px]'
                                        }`}
                                    />
                                </span>
                            </button>
                        ) : (
                            !bolehUbah &&
                            ikutLaporan !== null && (
                                <span
                                    className={`inline-flex min-h-[32px] shrink-0 items-center rounded-full px-3 py-1 text-xs font-bold ${
                                        ikutLaporan
                                            ? 'bg-tone-green-bg text-tone-green'
                                            : 'bg-tone-amber-bg text-tone-amber'
                                    }`}
                                >
                                    {ikutLaporan
                                        ? 'Masuk laporan'
                                        : 'Di luar laporan'}
                                </span>
                            )
                        )}
                    </div>
                </div>
            )}

            <div
                className="bilah-tab mb-7"
                role="tablist"
                aria-label="Kategori detail anak"
            >
                <div className="flex flex-wrap gap-1.5">
                    {TAB_DETAIL.map((tab, indeksTab) => {
                        const aktif = tabAktif === tab.nilai;

                        return (
                            <button
                                key={tab.nilai}
                                id={`tab-${tab.nilai}`}
                                type="button"
                                role="tab"
                                aria-selected={aktif}
                                aria-controls={`panel-${tab.nilai}`}
                                tabIndex={aktif ? 0 : -1}
                                onClick={() => {
                                    if (tab.nilai === tabAktif) {
                                        return;
                                    }

                                    const indeksAktif = TAB_DETAIL.findIndex(
                                        (item) => item.nilai === tabAktif,
                                    );
                                    setArahTab(
                                        indeksTab > indeksAktif
                                            ? 'maju'
                                            : 'mundur',
                                    );
                                    setTabAktif(tab.nilai);
                                }}
                                onKeyDown={(event) => {
                                    const jumlah = TAB_DETAIL.length;
                                    let berikut: number;

                                    switch (event.key) {
                                        case 'ArrowRight':
                                            berikut = (indeksTab + 1) % jumlah;
                                            break;
                                        case 'ArrowLeft':
                                            berikut =
                                                (indeksTab + jumlah - 1) %
                                                jumlah;
                                            break;
                                        case 'Home':
                                            berikut = 0;
                                            break;
                                        case 'End':
                                            berikut = jumlah - 1;
                                            break;
                                        default:
                                            return;
                                    }

                                    event.preventDefault();
                                    const tujuan =
                                        event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(
                                            `#tab-${TAB_DETAIL[berikut].nilai}`,
                                        );
                                    tujuan?.focus();
                                    tujuan?.click();
                                }}
                                className="tab aria-selected:bg-primary aria-selected:text-primary-foreground"
                            >
                                {tab.label}
                            </button>
                        );
                    })}
                </div>
            </div>

            <div
                className={
                    kembaliKe.href === '/kms'
                        ? 'detail-panel dari-kms'
                        : 'detail-panel'
                }
                data-arah={arahTab}
            >
                <TabProfil
                    anak={anak}
                    nama={nama}
                    inisial={inisial}
                    umur={umur}
                    tersembunyi={tabAktif !== 'profil'}
                />

                <TabStatus
                    anak={anak}
                    terbaru={terbaru}
                    hasilTerakhir={hasilTerakhir}
                    periode={periode}
                    peran={peran}
                    terurut={indeks}
                    indeks={indeks}
                    indeksTidakWajar={indeksTidakWajar}
                    perluRujukan={perluRujukan}
                    perluWaspada={perluWaspada}
                    perluTindakLanjut={perluTindakLanjut}
                    edukasiKms={edukasiKms}
                    ambang={ambang}
                    umur={umur}
                    sumberLive={sumberLive}
                    alasanTanpaWa={alasanTanpaWa}
                    tersembunyi={tabAktif !== 'status'}
                    onInfoKiaChange={setInfoKiaWa}
                    onBukaWa={(info) => {
                        setInfoKiaWa(info);
                        setDialog('wa');
                    }}
                />

                <TabKurva
                    anak={anak}
                    nama={nama}
                    umur={umur}
                    periode={periode}
                    terbaru={terbaru}
                    pengukuran={pengukuran}
                    standarLms={standarLms}
                    umurDisorot={umurDisorot}
                    riwayatKurva={riwayatKurva}
                    titikPerluVerifikasi={titikPerluVerifikasi}
                    tanggalUkurTerakhir={hasilTerakhir?.tanggalUkur}
                    onLihatRiwayat={() => {
                        setArahTab('maju');
                        setTabAktif('riwayat');
                        document.getElementById('tab-riwayat')?.focus();
                    }}
                    tersembunyi={tabAktif !== 'kurva'}
                />

                <TabGrafik
                    anak={anak}
                    nama={nama}
                    umur={umur}
                    periode={periode}
                    terbaru={terbaru}
                    pengukuran={pengukuran}
                    standarLms={standarLms}
                    tersembunyi={tabAktif !== 'grafik'}
                />

                <TabRiwayat
                    pengukuran={pengukuran}
                    umur={umur}
                    umurDisorot={umurDisorot}
                    setUmurDisorot={setUmurDisorot}
                    janggal={janggal}
                    tersembunyi={tabAktif !== 'riwayat'}
                />
            </div>

            {dialog === 'ubah' && (
                <DialogUbah
                    anak={anak}
                    periodeId={periode.id}
                    noWa={noWa}
                    wilayahRt={wilayahRt}
                    onTutup={() => setDialog(null)}
                    onSimpan={async (patch) => {
                        await onSimpan?.(patch);
                        setDialog(null);
                    }}
                />
            )}
            {dialog === 'wa' && terbaru !== null && nomorTujuan !== null && (
                <DialogKirimWa
                    animasiDetail
                    nama={nama}
                    nomor={nomorTujuan}
                    modeUji={NOMOR_UJI !== null}
                    periodeLabel={periode.label}
                    waTerkirim={waTerkirim}
                    bolehKonfirmasi={bolehKonfirmasiWa}
                    onKonfirmasiWa={onKonfirmasiWa}
                    onSelesaiKonfirmasi={() => setTersimpanWa(true)}
                    susun={(tautan) =>
                        susunPesan({
                            nama,
                            umurBulan: umur,
                            terbaru,
                            duaBulanLalu,
                            kesimpulan: kesimpulanWa,
                            diskusiKia: infoKiaWa,
                            tautan,
                            lembaga,
                        })
                    }
                    buatTautan={
                        sumberLive
                            ? () => buatTautanLembar(anak.id, periode.id)
                            : async () =>
                                  `${window.location.href.split('#')[0]}#/hasil-demo/${anak.id}/${periode.id}`
                    }
                    onTutup={() => setDialog(null)}
                />
            )}
            {dialog === 'cetak' && (
                <DialogCetak
                    anak={anak}
                    lembaga={lembaga}
                    onTutup={() => setDialog(null)}
                />
            )}
        </Halaman>
    );
}
