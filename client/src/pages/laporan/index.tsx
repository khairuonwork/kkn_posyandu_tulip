/** Pemilih layar laporan; state dan komponen tiap tab berada di modul terpisah. */
import { useAlamat } from '@/lib/nav';
import LaporanDataLive from './laporan-live';
import TabMejaKms from './tab-meja-kms';
import TabSkdn from './tab-skdn';
import TabTumbuhKembang from './tab-tumbuh-kembang';
import type { PropsLaporan } from './tipe';
export type { BarisRekapRt, TabPeriode } from './tipe';
export default function Laporan(props: PropsLaporan) {
    const alamat = useAlamat();

    const tab = new URLSearchParams(alamat.split('?')[1]).get('tab');

    const modeLive = !props.demo && props.laporanLive !== undefined;
    const onSesiBerakhir = props.laporanLive?.onSesiBerakhir;

    if (props.hanyaMejaKms || tab === 'meja-kms') {
        return (
            <TabMejaKms
                periode={props.periode}
                modeLive={modeLive}
                onSesiBerakhir={onSesiBerakhir}
                tanpaTab={props.hanyaMejaKms}
            />
        );
    }

    if (tab === 'tumbuh-kembang') {
        return (
            <TabTumbuhKembang
                periode={props.periode}
                modeLive={modeLive}
                onSesiBerakhir={onSesiBerakhir}
            />
        );
    }

    if (props.laporanLive !== undefined) {
        return (
            <LaporanDataLive
                periode={props.periode}
                laporan={props.laporanLive}
                bolehUnduh={props.bolehUnduh ?? false}
                alamat={alamat}
                demo={props.demo ?? false}
            />
        );
    }

    return <TabSkdn {...props} />;
}
