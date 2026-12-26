import type { LaporanLive } from '@/lib/laporan';
import type { Periode } from '@/types/posyandu';
import type { TabRekap } from './tipe';
export default function RingkasanLaporan({
    tab,
    data,
    periode,
    totalT,
    jumlahDuaT,
    jumlahSatuT,
}: {
    tab: TabRekap;
    data: LaporanLive | null;
    periode: Periode;
    totalT: number;
    jumlahDuaT: number;
    jumlahSatuT: number;
}) {
    return (
        <div
            className={`grid gap-4 ${tab === 'zscore' ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}
        >
            {tab === 'zscore' ? (
                <>
                    <article className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-sm">
                        <div>
                            <div className="flex items-center justify-between">
                                <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
                                    Balita Diukur
                                </p>
                            </div>
                            <p className="mt-2 text-3xl font-extrabold text-foreground tabular-nums">
                                {data?.ringkasan.anakDiukur ?? 0}
                            </p>
                        </div>
                        <p className="mt-2 text-xs font-medium text-muted-foreground">
                            Balita hadir dan tercatat pengukurannya di periode{' '}
                            {periode.label}.
                        </p>
                    </article>

                    <article className="rounded-2xl border border-border bg-card p-5 shadow-sm">
                        <p className="text-sm font-bold text-foreground">
                            Berat badan tidak naik
                            {totalT > 0 && `: ${totalT} balita`}
                        </p>
                        {totalT > 0 ? (
                            <dl className="mt-3 grid grid-cols-2 gap-3">
                                <div className="flex flex-col rounded-lg bg-tone-red px-4 py-3 text-white">
                                    <dt className="text-sm font-bold">
                                        2T ke atas
                                        <span className="block text-xs font-medium">
                                            2 bulan atau lebih
                                        </span>
                                    </dt>
                                    <dd className="order-first text-3xl font-extrabold tabular-nums">
                                        {jumlahDuaT}
                                    </dd>
                                </div>
                                <div className="flex flex-col rounded-lg bg-amber-100 px-4 py-3 text-amber-950">
                                    <dt className="text-sm font-bold">
                                        1T
                                        <span className="block text-xs font-medium">
                                            Baru bulan ini
                                        </span>
                                    </dt>
                                    <dd className="order-first text-3xl font-extrabold tabular-nums">
                                        {jumlahSatuT}
                                    </dd>
                                </div>
                            </dl>
                        ) : (
                            <p className="mt-2 text-sm text-muted-foreground">
                                Seluruh balita yang diukur mengalami kenaikan
                                berat badan.
                            </p>
                        )}
                    </article>
                </>
            ) : (
                <>
                    <article className="rounded-2xl border border-border bg-card p-5 text-foreground shadow-sm">
                        <p className="text-sm font-bold">Total tidak naik</p>
                        <p className="mt-2 text-3xl font-extrabold tabular-nums">
                            {totalT}
                        </p>
                        <p className="mt-2 text-xs font-medium text-muted-foreground">
                            dari {data?.ringkasan.anakDiukur ?? 0} balita yang
                            ditimbang pada {periode.label}
                        </p>
                    </article>

                    <article className="rounded-2xl border border-tone-red bg-tone-red p-5 text-white shadow-sm">
                        <p className="text-sm font-bold">2T ke atas</p>
                        <p className="mt-2 text-3xl font-extrabold tabular-nums">
                            {jumlahDuaT}
                        </p>
                        <p className="mt-2 text-xs font-medium">
                            2 bulan atau lebih tidak naik. Wajib dirujuk.
                        </p>
                    </article>

                    <article className="rounded-2xl border border-amber-100 bg-amber-100 p-5 text-amber-950 shadow-sm">
                        <p className="text-sm font-bold">1T</p>
                        <p className="mt-2 text-3xl font-extrabold tabular-nums">
                            {jumlahSatuT}
                        </p>
                        <p className="mt-2 text-xs font-medium">
                            Baru bulan ini tidak naik. Perlu konseling makan dan
                            ASI eksklusif.
                        </p>
                    </article>
                </>
            )}
        </div>
    );
}
