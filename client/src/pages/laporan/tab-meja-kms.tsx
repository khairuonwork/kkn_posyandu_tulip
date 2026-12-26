import { Clock, FileText, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import Halaman from '@/components/halaman';
import Pilih from '@/components/pilih';
import StateHalaman from '@/components/state-halaman';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { jam, kelompokMeja, useLaporanMejaKms } from '@/lib/laporan-meja-kms';
import { Link } from '@/lib/nav';
import { formatTanggalIso } from '@/pages/kms';
import type { Periode } from '@/types/posyandu';
import TabLaporan from './tab-laporan';

function TidakTercatat() {
    return <span className="text-muted-foreground">Tidak tercatat</span>;
}

export default function TabMejaKms({
    periode,
    modeLive,
    onSesiBerakhir,
    tanpaTab = false,
}: {
    periode: Periode;
    modeLive: boolean;
    onSesiBerakhir?: () => void;
    tanpaTab?: boolean;
}) {
    const laporan = useLaporanMejaKms(periode.id, modeLive, onSesiBerakhir);
    const [mejaPilihan, setMejaPilihan] = useState<string | null>(null);
    const semua = kelompokMeja(laporan.data?.balita ?? []).map((k) => ({
        ...k,
        nilai: k.meja === null ? 'tanpa' : String(k.meja),
        judul: k.meja === null ? 'Tanpa nomor meja' : `Meja KMS ${k.meja}`,
    }));
    // Petugas KMS mulai dari mejanya sendiri sampai memilih yang lain. Meja
    // yang tidak menangani balita pada tanggal ini jatuh ke Semua.
    const dicari = mejaPilihan ?? String(laporan.data?.mejaSaya ?? 'semua');
    const meja = semua.some((k) => k.nilai === dicari) ? dicari : 'semua';
    const tampil = semua.filter((k) => meja === 'semua' || k.nilai === meja);

    return (
        <Halaman
            ikon={FileText}
            judul="Rekap Meja KMS"
            subjudul="Balita yang ditangani setiap meja KMS pada hari pelayanan."
            aksi={
                <>
                    {(laporan.data?.daftarTanggal.length ?? 0) > 0 && (
                        <label
                            htmlFor="rekap-meja-tanggal"
                            className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-base font-semibold"
                        >
                            Tanggal pelayanan
                            <Pilih
                                id="rekap-meja-tanggal"
                                value={laporan.tanggal}
                                onChange={laporan.pilihTanggal}
                                className="font-semibold"
                            >
                                {laporan.data?.daftarTanggal.map((t) => (
                                    <option key={t} value={t}>
                                        {formatTanggalIso(t)}
                                    </option>
                                ))}
                            </Pilih>
                        </label>
                    )}
                    <button
                        type="button"
                        className="tombol-kedua"
                        onClick={laporan.muatUlang}
                    >
                        <RefreshCw className="size-4" aria-hidden="true" />{' '}
                        Perbarui data
                    </button>
                </>
            }
        >
            <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
                {!tanpaTab && (
                    <nav
                        aria-label="Jenis laporan"
                        className="border-b border-border bg-surface-subtle/60 px-5 py-4 sm:px-6"
                    >
                        <TabLaporan aktif="meja-kms" />
                    </nav>
                )}
                {laporan.status !== 'siap' ? (
                    <StateHalaman
                        jenis={laporan.status}
                        judul={
                            laporan.status === 'galat'
                                ? 'Rekap meja KMS belum dapat dimuat'
                                : 'Memuat rekap meja KMS…'
                        }
                        pesan={laporan.pesanGalat ?? undefined}
                    >
                        {laporan.status === 'galat' && (
                            <button
                                type="button"
                                className="tombol-utama"
                                onClick={laporan.muatUlang}
                            >
                                Coba lagi
                            </button>
                        )}
                    </StateHalaman>
                ) : semua.length === 0 ? (
                    <StateHalaman
                        jenis="kosong"
                        judul="Belum ada balita yang ditangani"
                        pesan={`Daftar terisi setelah balita tiba di meja KMS pada ${periode.label}.`}
                    />
                ) : (
                    <>
                        <div className="px-5 py-4 sm:px-6">
                            {!modeLive && (
                                <p
                                    role="status"
                                    className="mb-3 text-base font-semibold"
                                >
                                    Data rekap berikut adalah simulasi demo.
                                </p>
                            )}
                            <label
                                htmlFor="rekap-meja-pilih"
                                className="flex w-fit max-w-full flex-wrap items-center gap-x-3 gap-y-1.5 text-base font-semibold"
                            >
                                Pilih meja
                                <Pilih
                                    id="rekap-meja-pilih"
                                    value={meja}
                                    onChange={setMejaPilihan}
                                    className="font-semibold tabular-nums"
                                >
                                    <option value="semua">
                                        Semua meja (
                                        {laporan.data?.balita.length ?? 0})
                                    </option>
                                    {semua.map((k) => (
                                        <option key={k.nilai} value={k.nilai}>
                                            {k.judul} ({k.balita.length})
                                        </option>
                                    ))}
                                </Pilih>
                            </label>
                        </div>
                        <Table
                            aria-label="Rekap balita per meja KMS"
                            className="min-w-[640px]"
                            containerClassName="max-h-[520px] overflow-auto border-t border-border"
                        >
                            <TableHeader>
                                <TableRow>
                                    {[
                                        'Antrean',
                                        'Nama balita',
                                        'RT',
                                        'Petugas KMS',
                                        'Dipanggil',
                                        'Selesai',
                                    ].map((kolom) => (
                                        <TableHead
                                            key={kolom}
                                            scope="col"
                                            className="sticky top-0 z-2"
                                        >
                                            {kolom}
                                        </TableHead>
                                    ))}
                                </TableRow>
                            </TableHeader>
                            {tampil.map((k) => (
                                <TableBody
                                    key={k.nilai}
                                    // Garis baris terakhir tetap ada: di bawahnya kelompok berikutnya.
                                    className="[&_tr:last-child]:border-b"
                                >
                                    <TableRow>
                                        <th
                                            scope="rowgroup"
                                            colSpan={6}
                                            className="sticky top-13 z-1 bg-accent px-5.5 py-2.5 text-left font-normal"
                                        >
                                            <span className="flex flex-wrap items-baseline gap-x-4">
                                                <span className="text-lg font-extrabold text-[#0b4f31]">
                                                    {k.judul}
                                                </span>{' '}
                                                <span className="font-semibold tabular-nums">
                                                    {k.balita.length} balita
                                                </span>{' '}
                                                {k.meja === null && (
                                                    <span className="text-sm">
                                                        Diselesaikan tanpa
                                                        dipanggil ke meja.
                                                    </span>
                                                )}
                                            </span>
                                        </th>
                                    </TableRow>
                                    {k.balita.map((b) => (
                                        <TableRow
                                            key={b.antreanId}
                                            // Setinggi baris Rekap Z-score.
                                            className="h-17"
                                        >
                                            <TableCell className="font-semibold tabular-nums">
                                                A
                                                {String(b.nomor).padStart(
                                                    2,
                                                    '0',
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <Link
                                                    href={`/balita/${b.anakId}`}
                                                    className="font-bold text-primary underline underline-offset-2"
                                                >
                                                    {b.nama}
                                                </Link>
                                            </TableCell>
                                            <TableCell className="tabular-nums">
                                                {b.rt?.padStart(2, '0') ?? (
                                                    <TidakTercatat />
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                {b.petugas ?? <TidakTercatat />}
                                            </TableCell>
                                            <TableCell className="tabular-nums">
                                                {b.dipanggilPada ? (
                                                    jam(b.dipanggilPada)
                                                ) : (
                                                    <TidakTercatat />
                                                )}
                                            </TableCell>
                                            <TableCell className="tabular-nums">
                                                {!b.selesai ? (
                                                    <span className="inline-flex items-center gap-1.5 font-semibold text-tone-blue">
                                                        <Clock
                                                            className="size-4 shrink-0"
                                                            strokeWidth={2.5}
                                                            aria-hidden="true"
                                                        />
                                                        Masih diperiksa
                                                    </span>
                                                ) : b.selesaiPada ? (
                                                    jam(b.selesaiPada)
                                                ) : (
                                                    <TidakTercatat />
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            ))}
                        </Table>
                    </>
                )}
            </section>
        </Halaman>
    );
}
