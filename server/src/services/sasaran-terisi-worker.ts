import { parentPort, workerData } from "node:worker_threads";
import { isiBerkasSasaran } from "./sasaran-terisi.ts";

const { isi, sheet, rekap } = workerData;
parentPort!.postMessage(await isiBerkasSasaran(Buffer.from(isi), sheet, rekap));
