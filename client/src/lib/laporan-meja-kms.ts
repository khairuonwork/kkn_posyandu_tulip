import { useCallback, useEffect, useState } from 'react';
import { laporanDemo } from '@/data/contoh/store';

export type BalitaMejaKms = {
    antreanId: string;
    anakId: number;
    nomor: number;
    nama: string;
    rt: string | null;
    /** null = diselesaikan tanpa dipanggil ke meja. */
    meja: number | null;
    petugas: string | null;
    dipanggilPada: string | null;
    selesai: boolean;
    selesaiPada: string | null;
};

export type LaporanMejaKms = {
    periode: string;
    tanggal: string | null;
    daftarTanggal: string[];
    /** Nomor meja akun yang masuk; null untuk selain petugas KMS. */
    mejaSaya: number | null;
    balita: BalitaMejaKms[];
};

export type KelompokMeja = { meja: number | null; balita: BalitaMejaKms[] };

/** Server sudah mengurutkan per meja; urutan itu dipertahankan. */
export function kelompokMeja(balita: BalitaMejaKms[]): KelompokMeja[] {
    const kelompok = new Map<number | null, BalitaMejaKms[]>();

    for (const b of balita) {
        const isi = kelompok.get(b.meja);

        if (isi) {
            isi.push(b);
        } else {
            kelompok.set(b.meja, [b]);
        }
    }

    return [...kelompok].map(([meja, isi]) => ({ meja, balita: isi }));
}

const jamJakarta = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
});

/** `08.12`, jam Jakarta. */
export const jam = (iso: string) => jamJakarta.format(new Date(iso));

function contoh(periode: string): LaporanMejaKms {
    const tanggal = `${periode}-10`;
    const pukul = (menit: number) =>
        new Date(
            Date.parse(`${tanggal}T08:10:00+07:00`) + menit * 60_000,
        ).toISOString();
    const balita = laporanDemo(periode)
        .bulanan.slice(0, 14)
        .map((anak, i): BalitaMejaKms => {
            const meja = i >= 12 ? null : (i % 3) + 1;
            const selesai = i !== 11;

            return {
                antreanId: `contoh-${i}`,
                anakId: anak.anakId,
                nomor: i + 1,
                nama: anak.nama,
                rt: anak.rt ?? null,
                meja,
                petugas: meja === null ? null : `Petugas contoh ${meja}`,
                dipanggilPada: meja === null ? null : pukul(i * 4),
                selesai,
                selesaiPada: selesai ? pukul(i * 4 + 9) : null,
            };
        })
        .sort((a, b) => (a.meja ?? 100) - (b.meja ?? 100));

    return {
        periode,
        tanggal: balita.length > 0 ? tanggal : null,
        daftarTanggal: balita.length > 0 ? [tanggal] : [],
        mejaSaya: null,
        balita,
    };
}

const sesiBerakhirKosong = () => {};

export function useLaporanMejaKms(
    periode: string,
    modeLive: boolean,
    onSesiBerakhir = sesiBerakhirKosong,
) {
    const [versi, setVersi] = useState(0);
    const [pilihan, setPilihan] = useState({ periode: '', tanggal: '' });
    const [hasil, setHasil] = useState<{
        kunci: string;
        data: LaporanMejaKms | null;
        pesan: string | null;
    } | null>(null);
    // Pilihan tanggal hanya berlaku pada periode saat ia dipilih.
    const tanggal = pilihan.periode === periode ? pilihan.tanggal : '';
    const kunci = `${periode}|${tanggal}|${versi}`;
    const muatUlang = useCallback(() => setVersi((v) => v + 1), []);
    const pilihTanggal = (nilai: string) =>
        setPilihan({ periode, tanggal: nilai });

    useEffect(() => {
        if (!modeLive) {
            return;
        }

        const controller = new AbortController();
        const query = new URLSearchParams({ periode });

        if (tanggal !== '') {
            query.set('tanggal', tanggal);
        }

        void fetch(`/api/v1/laporan/meja-kms?${query}`, {
            credentials: 'same-origin',
            cache: 'no-store',
            signal: controller.signal,
        })
            .then(async (res) => {
                if (res.status === 401) {
                    onSesiBerakhir();

                    throw new Error('Sesi telah berakhir.');
                }

                if (!res.ok) {
                    throw new Error(
                        `Rekap meja KMS tidak dapat dimuat (HTTP ${res.status}).`,
                    );
                }

                return (await res.json()) as LaporanMejaKms;
            })
            .then((data) => {
                if (!controller.signal.aborted) {
                    setHasil({ kunci, data, pesan: null });
                }
            })
            .catch((error: unknown) => {
                if (controller.signal.aborted) {
                    return;
                }

                setHasil((lama) => ({
                    kunci,
                    // Daftar tanggal tetap ada, supaya pilihannya tidak hilang.
                    data: lama?.data ?? null,
                    pesan:
                        error instanceof TypeError
                            ? 'Tidak dapat terhubung ke server. Periksa koneksi internet, lalu coba lagi.'
                            : error instanceof Error
                              ? error.message
                              : 'Rekap meja KMS tidak tersedia.',
                }));
            });

        return () => controller.abort();
    }, [periode, tanggal, modeLive, onSesiBerakhir, kunci]);

    const terkini = hasil?.kunci === kunci;
    const data = modeLive
        ? hasil?.data?.periode === periode
            ? hasil.data
            : null
        : contoh(periode);

    return {
        data,
        tanggal: tanggal || (data?.tanggal ?? ''),
        pilihTanggal,
        status: !modeLive
            ? ('siap' as const)
            : !terkini
              ? ('memuat' as const)
              : hasil.pesan !== null
                ? ('galat' as const)
                : ('siap' as const),
        pesanGalat: terkini ? hasil.pesan : null,
        muatUlang,
    };
}
