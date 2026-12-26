/**
 * Aplikasi sungguhan.
 *
 * Perbedaannya dari demo hanya di berkas ini: masuk lewat `POST /api/masuk`,
 * peran datang dari akun di basis data, daftar akun di Pengaturan dibaca dan
 * disimpan lewat `/api/pengguna`, dan tidak ada pemilih peran. Cangkang,
 * router, kelima layar, dan seluruh komponennya sama persis — sehingga apa
 * yang dipresentasikan tidak bisa berbeda dari apa yang dipakai.
 */

import { HeartPulse, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import { bacaRute, boleh, Cangkang, KartuAkun } from '@/app-shell';
import { PENGATURAN_BAWAAN, STANDARISASI_BAWAAN } from '@/data/contoh/store';
import { Layar } from '@/layar';
import {
    simpanProfilAnak,
    useAnakServer,
    useDetailAnakServer,
} from '@/lib/anak';
import { useBerandaServer } from '@/lib/beranda';
import { useLaporanServer } from '@/lib/laporan';
import { navigate, useAlamat } from '@/lib/nav';
import { usePenggunaServer } from '@/lib/pengguna';
import { mulaiHeartbeatWeb } from '@/lib/perangkat';
import { useSesi } from '@/lib/sesi';
import type { AnakBaru, PatchAnak } from '@/pages/anak/index';
import Login from '@/pages/auth/login';
import Bantuan from '@/pages/bantuan';
import LembarHasil from '@/pages/hasil/lembar';
import RuangTungguKms from '@/pages/kms/ruang-tunggu';
import KmsSelesai from '@/pages/kms/selesai';
import type { TabPeriode } from '@/pages/laporan/index';
import Pelatihan, { PenandaPelatihan } from '@/pages/pelatihan';
import type {
    Ambang,
    StandarisasiAntropometri,
} from '@/pages/pengaturan/index';
import type { Peran } from '@/types/posyandu';

const NAMA_PERAN: Record<Peran, string> = {
    kader: 'Kader',
    bidan: 'Bidan',
    admin: 'Admin Posyandu',
    kms: 'Petugas KMS',
};

export default function App() {
    const alamat = useAlamat();
    const hasil = /^\/hasil\/([\w.-]{10,400})$/.exec(alamat);

    // Tautan hasil untuk orang tua: dibuka tanpa masuk, jadi sebelum sesi
    // diperiksa dan tanpa cangkang portal.
    if (hasil !== null) {
        return <LembarHasil token={hasil[1]} />;
    }

    return <AplikasiPetugas />;
}

function AplikasiPetugas() {
    const sesi = useSesi();

    if (sesi.status === 'memeriksa') {
        return <Memeriksa />;
    }

    if (sesi.status === 'keluar') {
        return <Login onMasuk={sesi.masuk} sesiBerakhir={sesi.berakhir} />;
    }

    return (
        <Portal
            key={sesi.pengguna.id}
            nama={sesi.pengguna.nama}
            peran={sesi.pengguna.peran}
            superAdmin={sesi.pengguna.superAdmin}
            lihatData={sesi.pengguna.bolehLihatData === true}
            posyanduNama={sesi.pengguna.posyanduNama}
            rw={sesi.pengguna.rw}
            // Alamat baru diganti setelah server menjawab. Menggantinya lebih
            // dulu membuat permintaan keluar berlomba dengan perpindahan
            // halaman — dan permintaan yang batal berarti sesinya tetap hidup
            // di basis data meski penggunanya merasa sudah keluar.
            onKeluar={() => {
                void sesi.keluar().then(() => navigate('/'));
            }}
            // Sesi yang dicabut server berakhir di tempat: alamatnya tetap,
            // sehingga setelah masuk kembali pengguna berada di layar yang sama.
            onSesiBerakhir={sesi.akhiriSesi}
        />
    );
}

/**
 * Layar antara saat cookie sedang diperiksa.
 *
 * Sengaja hampir kosong: ia hanya muncul sepersekian detik, dan apa pun yang
 * lebih ramai akan terbaca sebagai kedipan.
 */
function Memeriksa() {
    return (
        <div
            role="status"
            aria-live="polite"
            className="flex min-h-screen flex-col items-center justify-center bg-surface-subtle p-6 text-center"
        >
            <div className="flex max-w-sm flex-col items-center rounded-3xl border border-border bg-card p-8 shadow-sm">
                <div
                    className="mb-4 flex size-16 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary shadow-xs"
                    aria-hidden="true"
                >
                    <HeartPulse className="size-8 animate-pulse text-primary" />
                </div>
                <h2 className="text-xl font-extrabold tracking-tight text-foreground">
                    SIMPATIK Posyandu
                </h2>
                <p className="mt-1 text-xs font-semibold text-muted-foreground">
                    Sistem Pemantauan Status Gizi &amp; Tumbuh Kembang Balita
                </p>

                <div className="mt-6 flex items-center justify-center gap-2.5 rounded-full border border-border bg-surface-subtle px-4 py-2 text-xs font-bold text-foreground">
                    <Loader2
                        className="size-4 animate-spin text-primary motion-reduce:[animation-duration:3s]"
                        strokeWidth={2.5}
                        aria-hidden="true"
                    />
                    <span>Memeriksa sesi &amp; hak akses kader…</span>
                </div>

                <div className="mt-5 text-[11px] font-semibold text-muted-foreground">
                    Posyandu Tulip · RW 18
                </div>
            </div>
        </div>
    );
}

function Portal({
    nama,
    peran,
    superAdmin,
    lihatData,
    posyanduNama,
    rw,
    onKeluar,
    onSesiBerakhir,
}: {
    nama: string;
    peran: Peran;
    superAdmin: boolean;
    lihatData: boolean;
    posyanduNama: string | null;
    rw: string | null;
    onKeluar: () => void;
    onSesiBerakhir: () => void;
}) {
    useEffect(() => mulaiHeartbeatWeb(), []);
    const [periodePilihan, setPeriodePilihan] = useState('');
    const [tabLaporan, setTabLaporan] = useState<TabPeriode>('bulanan');
    /*
        ponytail: keempat state di bawah hanya hidup di memori, sama seperti
        di demo — belum ada endpoint yang menerimanya. Saat endpoint data
        datang, keempatnya berganti menjadi panggilan API seperti akun.
    */
    const [revisiProfil, setRevisiProfil] = useState(0);
    const [koreksi, setKoreksi] = useState<Record<number, PatchAnak>>({});
    const [tambahan, setTambahan] = useState<AnakBaru[]>([]);
    const [ambang, setAmbang] = useState<Ambang>(PENGATURAN_BAWAAN);
    const [standarisasi, setStandarisasi] =
        useState<StandarisasiAntropometri>(STANDARISASI_BAWAAN);

    const alamat = useAlamat();
    const rute = bacaRute(alamat);
    const berandaServer = useBerandaServer(
        periodePilihan,
        rute.nama === 'beranda' || rute.nama === 'kms',
        onSesiBerakhir,
    );
    const periodeId = berandaServer.periodeAktif;
    const ruteKms =
        rute.nama === 'kms' ||
        rute.nama === 'kms-selesai' ||
        rute.nama === 'ruang-tunggu-kms' ||
        (rute.nama === 'detail' && rute.dariKms === true);
    const periodeKms =
        periodePilihan || berandaServer.periode.at(-1)?.id || periodeId;
    const periodeAktif = ruteKms ? periodeKms : periodeId;
    const labelPeriodeKms =
        berandaServer.periode.find((p) => p.id === periodeAktif)?.label ?? null;
    const akun = usePenggunaServer(
        peran === 'admin' && rute.nama === 'pengaturan',
        onSesiBerakhir,
    );
    const anakServer = useAnakServer(
        onSesiBerakhir,
        rute.nama === 'balita' || rute.nama === 'kartu-sasaran',
        rute.nama === 'balita' ? periodeId : '',
    );
    const detailServer = useDetailAnakServer(
        rute.nama === 'detail' || rute.nama === 'riwayat' ? rute.id : null,
        onSesiBerakhir,
        periodeAktif,
        revisiProfil,
    );
    const laporanServer = useLaporanServer(
        periodeId,
        // Rekap Meja KMS, satu-satunya laporan petugas KMS, memuat datanya sendiri.
        rute.nama === 'laporan' &&
            peran !== 'kms' &&
            !alamat.includes('tab=meja-kms'),
        onSesiBerakhir,
    );

    // Akun KMS mulai dari antrean pemeriksaan; peran lain dari Beranda. Ini
    // kenyamanan; penolakan yang mengikat ada di server.
    useEffect(() => {
        if (!boleh(rute, peran, superAdmin, lihatData)) {
            navigate(
                peran === 'kms'
                    ? '/kms'
                    : boleh({ nama: 'beranda' }, peran, superAdmin, lihatData)
                      ? '/beranda'
                      : '/bantuan',
            );
        }
    }, [peran, rute, superAdmin, lihatData]);

    if (!boleh(rute, peran, superAdmin, lihatData)) {
        return <Memeriksa />;
    }

    if (rute.nama === 'ruang-tunggu-kms') {
        const periodeRuangTunggu =
            new URLSearchParams(alamat.split('?')[1] ?? '').get('periode') ??
            (periodeKms || undefined);

        return (
            <RuangTungguKms
                onSesiBerakhir={onSesiBerakhir}
                periodeId={periodeRuangTunggu}
            />
        );
    }

    return (
        <Cangkang
            superAdmin={superAdmin}
            lihatData={lihatData}
            peran={peran}
            cakupanPosyandu={
                superAdmin
                    ? 'Superadmin · seluruh Posyandu'
                    : `${posyanduNama ?? 'Posyandu'} · RW ${rw ?? '—'}`
            }
            periodeId={periodeAktif}
            periode={berandaServer.periode}
            onPindahPeriode={setPeriodePilihan}
            kakiSidebar={
                <KartuAkun
                    nama={nama}
                    peran={superAdmin ? 'Superadmin' : NAMA_PERAN[peran]}
                    onKeluar={onKeluar}
                />
            }
        >
            <PenandaPelatihan superAdmin={superAdmin} />
            {rute.nama === 'kms-selesai' ? (
                <KmsSelesai
                    onSesiBerakhir={onSesiBerakhir}
                    periodeId={periodeAktif}
                    periodeLabel={labelPeriodeKms}
                />
            ) : rute.nama === 'bantuan' ? (
                <Bantuan onSesiBerakhir={onSesiBerakhir} />
            ) : rute.nama === 'pelatihan' ? (
                superAdmin ? (
                    <Pelatihan />
                ) : (
                    <p className="p-6">
                        Sesi Pelatihan hanya untuk superadmin.
                    </p>
                )
            ) : (
                <Layar
                    rute={rute}
                    peran={peran}
                    onSesiBerakhir={onSesiBerakhir}
                    periodeId={periodeAktif}
                    onPindahPeriode={setPeriodePilihan}
                    tabLaporan={tabLaporan}
                    onGantiTabLaporan={setTabLaporan}
                    koreksi={koreksi}
                    tambahan={tambahan}
                    onCobaKirim={() => undefined}
                    onSimpanAnak={async (anakId, patch) => {
                        await simpanProfilAnak(anakId, patch, onSesiBerakhir);
                        setRevisiProfil((nilai) => nilai + 1);
                        setKoreksi((k) => ({
                            ...k,
                            // Dialog Ubah data dan editor baris mengisi kolom
                            // yang berbeda; keduanya ditumpuk, bukan saling ganti.
                            [anakId]: { ...k[anakId], ...patch },
                        }));
                        anakServer.muatUlang();
                    }}
                    onTambahAnak={(baru) => setTambahan((t) => [...t, baru])}
                    ambang={ambang}
                    onSimpanAmbang={setAmbang}
                    standarisasi={standarisasi}
                    onSimpanStandarisasi={setStandarisasi}
                    pengguna={akun.daftar}
                    onSimpanPengguna={akun.simpan}
                    modeDataLive
                    statusAnakServer={anakServer.status}
                    pesanGalatAnakServer={anakServer.pesanGalat}
                    onMuatUlangAnakServer={anakServer.muatUlang}
                    anakServer={anakServer.baris}
                    kartuServer={anakServer.kartu}
                    detailServer={detailServer}
                    periodeServer={berandaServer.periode}
                    berandaServer={berandaServer}
                    laporanServer={laporanServer}
                />
            )}
        </Cangkang>
    );
}
