import { CircleAlert } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import Dialog, { KakiDialog } from '@/components/dialog';
import { Link } from '@/lib/nav';

type BalitaCatatan = {
    anakId: number;
    nama: string | null;
    rt: string | null;
};

/**
 * Catatan satu baris di Beranda. Daftarnya dibuka di dialog, supaya jumlah
 * balita tidak mendorong angka di bawahnya turun.
 */
export default function CatatanBalita<T extends BalitaCatatan>({
    judul,
    judulDialog = judul,
    balita,
    alasan,
    petunjuk,
    perKelompok = false,
    aksi,
    konfirmasi,
    galat,
    onTutup,
}: {
    judul: string;
    judulDialog?: string;
    balita: T[];
    alasan: (item: T) => string;
    /** Apa yang perlu dilakukan; per alasan bila `perKelompok`. */
    petunjuk: (alasan: string) => string | undefined;
    /** Judul kelompok baru muncul bila alasannya lebih dari satu. */
    perKelompok?: boolean;
    aksi?: (item: T) => ReactNode;
    konfirmasi?: (item: T) => ReactNode;
    galat?: string;
    onTutup?: () => void;
}) {
    const [terbuka, setTerbuka] = useState(false);

    if (balita.length === 0) {
        return null;
    }

    const kelompok = new Map<string, T[]>();

    for (const item of balita) {
        const label = perKelompok ? alasan(item) : '';
        kelompok.set(label, [...(kelompok.get(label) ?? []), item]);
    }

    const berjudul = kelompok.size > 1;

    return (
        <div className="mb-6 flex items-center justify-between gap-4 rounded-2xl border border-border bg-card px-5 py-2.5">
            <p className="flex items-center gap-2.5 text-sm font-bold text-foreground">
                <CircleAlert
                    className="size-5 shrink-0 text-tone-amber"
                    aria-hidden="true"
                />
                {judul}
            </p>
            <button
                type="button"
                className="tombol-kedua shrink-0"
                aria-haspopup="dialog"
                aria-label={`Lihat daftar: ${judul}`}
                onClick={() => setTerbuka(true)}
            >
                Lihat daftar
            </button>
            {terbuka && (
                <Dialog
                    polos
                    judul={judulDialog}
                    keterangan={
                        berjudul ? undefined : petunjuk([...kelompok.keys()][0])
                    }
                    lebar="w-[640px]"
                    onTutup={() => {
                        setTerbuka(false);
                        onTutup?.();
                    }}
                >
                    <div className="min-h-0 divide-y divide-border overflow-y-auto text-sm">
                        {galat && (
                            <p
                                role="alert"
                                className="px-7 py-3 font-semibold text-tone-red"
                            >
                                {galat}
                            </p>
                        )}
                        {[...kelompok].map(([label, daftar]) => (
                            <section
                                key={label}
                                className="divide-y divide-border"
                            >
                                {berjudul && (
                                    <div className="px-7 pt-5 pb-3">
                                        <h3 className="font-bold">
                                            {label}: {daftar.length} balita
                                        </h3>
                                        <p className="text-muted-foreground">
                                            {petunjuk(label)}
                                        </p>
                                    </div>
                                )}
                                <ul className="divide-y divide-border">
                                    {daftar.map((a) => {
                                        const nama =
                                            a.nama ?? `Balita #${a.anakId}`;
                                        const rincian = [
                                            a.rt && `RT ${a.rt}`,
                                            !berjudul && alasan(a),
                                        ].filter(Boolean);

                                        return (
                                            <li
                                                key={a.anakId}
                                                className="px-7 py-4"
                                            >
                                                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                                                    <div className="min-w-0">
                                                        <p className="font-bold">
                                                            {nama}
                                                        </p>
                                                        <p className="text-muted-foreground">
                                                            {rincian.join(
                                                                ' · ',
                                                            )}
                                                        </p>
                                                    </div>
                                                    <div className="flex flex-wrap gap-2">
                                                        <Link
                                                            href={`/balita/${a.anakId}`}
                                                            className="tombol-utama"
                                                            aria-label={`Buka data ${nama}`}
                                                        >
                                                            Buka data
                                                        </Link>
                                                        {aksi?.(a)}
                                                    </div>
                                                </div>
                                                {konfirmasi?.(a)}
                                            </li>
                                        );
                                    })}
                                </ul>
                            </section>
                        ))}
                    </div>
                    <KakiDialog>
                        <button
                            type="button"
                            className="tombol-kedua"
                            data-tutup-dialog=""
                        >
                            Tutup
                        </button>
                    </KakiDialog>
                </Dialog>
            )}
        </div>
    );
}
