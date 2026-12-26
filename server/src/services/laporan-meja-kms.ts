import type { Pool } from "pg";
import type { PenggunaAktif } from "../auth/peran.ts";
import { daftar, type BarisAntrean } from "../repositories/antrean-repository.ts";
import { sesiKms, tanggalRekapMeja } from "../repositories/panggilan-kms-repository.ts";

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

const waktu = (nilai: string | null) => (nilai === null ? 0 : new Date(nilai).getTime());

/**
 * Balita yang ditangani KMS: sudah tiba di meja, atau sudah selesai.
 * Yang baru dipanggil belum dihitung, karena masih dapat dikembalikan.
 */
export function susunRekapMeja(rows: BarisAntrean[]): BalitaMejaKms[] {
    return rows
        .filter((r) => r.status === "done" || (r.tibaKms && r.status !== "cancelled"))
        .map((r) => ({
            antreanId: r.id,
            anakId: Number(r.anakId),
            nomor: r.nomor,
            nama: r.nama,
            rt: r.rt,
            meja: r.mejaKms,
            petugas: r.kmsPetugasNama,
            // Tanpa meja, konfirmasi mengisi kolom ini dengan jam selesai.
            dipanggilPada: r.mejaKms === null ? null : r.kmsDipanggilPada,
            selesai: r.status === "done",
            selesaiPada: r.status === "done" ? r.completedAt : null,
        }))
        // Nomor meja 1-99; yang tanpa meja di urutan terakhir.
        .sort((a, b) =>
            (a.meja ?? 100) - (b.meja ?? 100) ||
            waktu(a.dipanggilPada ?? a.selesaiPada) - waktu(b.dipanggilPada ?? b.selesaiPada) ||
            a.nomor - b.nomor);
}

/**
 * Tanggal yang tidak ada di daftar jatuh ke tanggal terbaru, jadi pemanggil
 * selalu membaca `tanggal` dari jawaban, bukan dari yang diminta.
 *
 * ponytail: superadmin melihat satu Posyandu per periode, sama dengan halaman
 * Pemeriksaan KMS (`sesiKms`); beri pilihan Posyandu bila cluster bertambah.
 */
export async function laporanMejaKms(pool: Pool, pengguna: PenggunaAktif, periode: string, tanggal?: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periode))
        throw new RangeError("Periode harus berformat YYYY-MM.");
    const sesi = await sesiKms(pool, pengguna, periode, undefined, true);
    const daftarTanggal = sesi ? await tanggalRekapMeja(pool, sesi.id) : [];
    const dipilih = daftarTanggal.find((t) => t === tanggal) ?? daftarTanggal[0] ?? null;
    const balita = sesi && dipilih
        ? susunRekapMeja(await daftar(pool, pengguna, sesi.id, dipilih))
        : [];
    // Hanya akun KMS yang punya nomor meja; akun lain null.
    return { periode, tanggal: dipilih, daftarTanggal, mejaSaya: sesi?.mejaKms ?? null, balita };
}
