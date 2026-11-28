// Motion blur off the main thread: one worker thread per browser averages the sub-frames of a frame
// (PNG in, PNG out) while its browser already draws the next frame.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { decodePng, encodePng } from './png.mjs';

if (!isMainThread) {
	parentPort.on('message', ({ id, pngs }) => {
		try {
			const imgs = pngs.map((p) => decodePng(Buffer.from(p.buffer, p.byteOffset, p.byteLength)));
			const { w, h, ch } = imgs[0];
			if (imgs.some((im) => im.w !== w || im.h !== h || im.ch !== ch)) throw new Error('sous-images de tailles différentes');
			const size = w * h * ch;
			const n = imgs.length;
			const acc = new Uint32Array(size);
			for (const { data } of imgs) for (let i = 0; i < size; i++) acc[i] += data[i];
			const out = Buffer.alloc(size);
			const half = n >> 1;
			for (let i = 0; i < size; i++) out[i] = ((acc[i] + half) / n) | 0;
			const png = encodePng({ w, h, ch, data: out });
			parentPort.postMessage({ id, png: new Uint8Array(png) });
		} catch (e) {
			parentPort.postMessage({ id, error: e.message });
		}
	});
}

export class Blender {
	#worker = new Worker(new URL(import.meta.url));
	#next = 0;
	#waiting = new Map();
	constructor() {
		this.#worker.on('message', ({ id, png, error }) => {
			const w = this.#waiting.get(id);
			this.#waiting.delete(id);
			if (error) w.reject(new Error(`flou de mouvement : ${error}`));
			else w.resolve(Buffer.from(png.buffer, png.byteOffset, png.byteLength));
		});
		this.#worker.on('error', (e) => {
			for (const w of this.#waiting.values()) w.reject(e);
			this.#waiting.clear();
		});
	}
	// PNG buffers of the sub-frames → PNG of their average.
	blend(pngs) {
		const id = this.#next++;
		return new Promise((resolve, reject) => {
			this.#waiting.set(id, { resolve, reject });
			this.#worker.postMessage({ id, pngs: pngs.map((b) => new Uint8Array(b)) });
		});
	}
	close() {
		return this.#worker.terminate();
	}
}
