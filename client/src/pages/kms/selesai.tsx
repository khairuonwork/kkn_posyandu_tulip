import { ArrowLeft, CircleCheck } from 'lucide-react';

import { useEffect, useState } from 'react';

import Halaman from '@/components/halaman';

import StateHalaman from '@/components/state-halaman';

import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';

import type { AntreanKms } from '@/lib/antrean-kms';

import { ambilAntreanHariIni } from '@/lib/antrean-kms';

import { Link } from '@/lib/nav';

import {
    CONTOH_ANTREAN_KMS,
    formatTanggalIso,
    namaBulan,
    tanggalIsoHariIni,
} from '@/pages/kms';

function bacaSelesai(): AntreanKms[] {
    try {
        const tersimpan = localStorage.getItem('simulasi-kms-items');

        const items = tersimpan
            ? (JSON.parse(tersimpan) as AntreanKms[])
            : CONTOH_ANTREAN_KMS;

        return items.filter((item) => item.status === 'done');
    } catch {
        return CONTOH_ANTREAN_KMS.filter((item) => item.status === 'done');
    }
}

export default function KmsSelesai({
    demo = false,
    onSesiBerakhir,
    periodeId,
    periodeLabel = null,
}: {
    demo?: boolean;
    onSesiBerakhir: () => void;
    periodeId?: string;
    periodeLabel?: string | null;
}) {
    const [selesai, setSelesai] = useState<AntreanKms[]>(() =>
        demo ? bacaSelesai() : [],
    );

    const [status, setStatus] = useState<'memuat' | 'siap' | 'galat'>(
        demo ? 'siap' : 'memuat',
    );
    const [metaPeriode, setMetaPeriode] = useState<{
        untuk?: string;
        periode: string | null;
        tanggal: string | null;
    }>({ untuk: periodeId, periode: null, tanggal: null });

    const [versi, setVersi] = useState(0);

    useEffect(() => {
        if (!demo) {
            const controller = new AbortController();

            const ambil = () =>
                void ambilAntreanHariIni(
                    controller.signal,
                    onSesiBerakhir,
                    periodeId,
                )
                    .then(({ items, periode, tanggal }) => {
                        setSelesai(
                            items.filter((item) => item.status === 'done'),
                        );
                        setMetaPeriode({
                            untuk: periodeId,
                            periode: periode ?? null,
                            tanggal: tanggal ?? null,
                        });
                        setStatus('siap');
                    })

                    .catch(() => {
                        if (!controller.signal.aborted) {
                            setStatus('galat');
                        }
                    });

            // Tab yang tidak dilihat tidak memuat ulang.
            const segarkan = () => {
                if (!document.hidden) {
                    ambil();
                }
            };

            ambil();

            const timer = window.setInterval(segarkan, 3000);
            document.addEventListener('visibilitychange', segarkan);

            return () => {
                controller.abort();
                window.clearInterval(timer);
                document.removeEventListener('visibilitychange', segarkan);
            };
        }

        const perbarui = (event: StorageEvent) => {
            if (event.key === 'simulasi-kms-items' || event.key === null) {
                setSelesai(bacaSelesai());
            }
        };

        window.addEventListener('storage', perbarui);

        return () => window.removeEventListener('storage', perbarui);
    }, [demo, onSesiBerakhir, versi, periodeId]);

    const periodeAktif =
        metaPeriode.untuk === periodeId ? metaPeriode.periode : null;
    const tanggalAktif =
        metaPeriode.untuk === periodeId ? metaPeriode.tanggal : null;
    const labelPeriode = periodeAktif
        ? namaBulan(periodeAktif)
        : (periodeLabel ?? (periodeId ? namaBulan(periodeId) : null));
    const subjudulBagian = ['Pemeriksaan KMS'];

    if (labelPeriode) {
        subjudulBagian.push(`Periode ${labelPeriode}`);
    }

    if (demo) {
        subjudulBagian.push('Data simulasi');
    }

    const judulTanggal =
        !demo && tanggalAktif && tanggalAktif !== tanggalIsoHariIni()
            ? `Antrean ${formatTanggalIso(tanggalAktif)}`
            : 'Hari ini';

    return (
        <Halaman
            judul="Pemeriksaan selesai"
            subjudul={subjudulBagian.join(' · ')}
            ikon={CircleCheck}

            aksi={
                <Link href="/kms" className="tombol-kedua">
                    <ArrowLeft className="size-4" aria-hidden="true" />
                    Kembali ke Pemeriksaan KMS
                </Link>
            }
        >
            <section
                aria-labelledby="judul-selesai-lengkap"
                className="w-full min-w-0"
            >
                <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                    <h2
                        id="judul-selesai-lengkap"
                        className="text-lg font-bold"
                    >
                        {judulTanggal}
                    </h2>

                    <p className="text-sm text-muted-foreground">
                        {selesai.length} pemeriksaan dikonfirmasi selesai
                    </p>
                </div>

                {status !== 'siap' ? (
                    <StateHalaman
                        jenis={status}
                        judul={
                            status === 'memuat'
                                ? 'Memuat pemeriksaan…'
                                : 'Pemeriksaan belum dapat dimuat'
                        }
                    >
                        {status === 'galat' && (
                            <button
                                className="tombol-kedua"
                                type="button"
                                onClick={() => {
                                    setStatus('memuat');
                                    setVersi((v) => v + 1);
                                }}
                            >
                                Coba lagi
                            </button>
                        )}
                    </StateHalaman>
                ) : selesai.length === 0 ? (
                    <div
                        className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground"
                        role="status"
                    >
                        Belum ada pemeriksaan yang selesai hari ini.
                    </div>
                ) : (
                    <div className="overflow-hidden rounded-xl border border-border bg-card">
                        <Table
                            aria-label="Pemeriksaan yang selesai hari ini"
                            className="min-w-[540px]"
                        >
                            <TableHeader>
                                <TableRow>
                                    <TableHead scope="col">
                                        No. antrean
                                    </TableHead>

                                    <TableHead scope="col">
                                        Nama balita
                                    </TableHead>

                                    <TableHead scope="col">RT</TableHead>

                                    <TableHead scope="col">Orang tua</TableHead>

                                    <TableHead scope="col">Tindakan</TableHead>
                                </TableRow>
                            </TableHeader>

                            <TableBody>
                                {selesai.map((item) => (
                                    <TableRow key={item.id}>
                                        <TableCell className="font-semibold tabular-nums">
                                            A
                                            {String(item.nomor).padStart(
                                                2,
                                                '0',
                                            )}
                                        </TableCell>

                                        <TableCell className="font-bold">
                                            {item.nama}
                                        </TableCell>

                                        <TableCell>
                                            {item.rt || 'Belum tercatat'}
                                        </TableCell>

                                        <TableCell>
                                            {item.namaOrtu || 'Belum tercatat'}
                                        </TableCell>

                                        <TableCell>
                                            {item.anakId > 0 && (
                                                <Link
                                                    href={`/balita/${item.anakId}?asal=kms`}
                                                    className="inline-flex min-h-[44px] items-center font-bold text-primary underline underline-offset-2"
                                                >
                                                    Buka kartu
                                                </Link>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                )}
            </section>
        </Halaman>
    );
}
