// Minimal PNG codec (8-bit RGB or RGBA, non-interlaced: what Chromium screenshots are).
import { deflateSync, inflateSync } from 'node:zlib';
import * as zlib from 'node:zlib';

export function decodePng(buf) {
	let p = 8;
	let w = 0;
	let h = 0;
	let type = 6;
	const idat = [];
	while (p < buf.length) {
		const len = buf.readUInt32BE(p);
		const name = buf.toString('latin1', p + 4, p + 8);
		const data = buf.subarray(p + 8, p + 8 + len);
		if (name === 'IHDR') {
			w = data.readUInt32BE(0);
			h = data.readUInt32BE(4);
			type = data[9];
			if (data[8] !== 8 || (type !== 2 && type !== 6) || data[12] !== 0) throw new Error('format PNG non géré');
		} else if (name === 'IDAT') idat.push(data);
		else if (name === 'IEND') break;
		p += 12 + len;
	}
	const ch = type === 6 ? 4 : 3;
	const raw = inflateSync(Buffer.concat(idat));
	const stride = w * ch;
	const out = Buffer.from(new ArrayBuffer(h * stride));
	// Rows filtered "up" (all of them, in Chromium's screenshots) are added four bytes at a time: the row
	// is copied to an aligned buffer, and the masks keep each byte's carry from spilling into the next.
	const wide = stride % 4 === 0;
	const out32 = wide ? new Uint32Array(out.buffer) : null;
	const row = wide ? new Uint8Array(stride) : null;
	const row32 = wide ? new Uint32Array(row.buffer) : null;
	// One loop per filter type: the byte arrays wrap at 256 by themselves.
	for (let y = 0; y < h; y++) {
		const f = raw[y * (stride + 1)];
		const r = y * (stride + 1) + 1;
		const o = y * stride;
		const u = o - stride; // the row above
		if (f === 0) raw.copy(out, o, r, r + stride);
		else if (f === 1) {
			for (let x = 0; x < ch; x++) out[o + x] = raw[r + x];
			for (let x = ch; x < stride; x++) out[o + x] = raw[r + x] + out[o + x - ch];
		} else if (f === 2 && y && wide) {
			row.set(raw.subarray(r, r + stride));
			const o4 = o >> 2;
			const u4 = u >> 2;
			for (let i = 0; i < row32.length; i++) {
				const a = row32[i];
				const b = out32[u4 + i];
				out32[o4 + i] = ((a & 0x7f7f7f7f) + (b & 0x7f7f7f7f)) ^ ((a ^ b) & 0x80808080);
			}
		} else if (f === 2) {
			if (y) for (let x = 0; x < stride; x++) out[o + x] = raw[r + x] + out[u + x];
			else raw.copy(out, o, r, r + stride);
		} else if (f === 3) {
			for (let x = 0; x < stride; x++) out[o + x] = raw[r + x] + (((x >= ch ? out[o + x - ch] : 0) + (y ? out[u + x] : 0)) >> 1);
		} else if (f === 4) {
			for (let x = 0; x < stride; x++) {
				const a = x >= ch ? out[o + x - ch] : 0;
				const b = y ? out[u + x] : 0;
				const c = x >= ch && y ? out[u + x - ch] : 0;
				const pa = Math.abs(b - c);
				const pb = Math.abs(a - c);
				const pc = Math.abs(a + b - 2 * c);
				out[o + x] = raw[r + x] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
			}
		} else throw new Error(`filtre PNG inconnu : ${f}`);
	}
	return { w, h, ch, data: out };
}

// zlib.crc32 exists from Node 22.2; the table below covers Node 20.
let table;
function crc32(buf) {
	if (zlib.crc32) return zlib.crc32(buf);
	if (!table) {
		table = new Int32Array(256);
		for (let n = 0; n < 256; n++) {
			let c = n;
			for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
			table[n] = c;
		}
	}
	let c = -1;
	for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 255] ^ (c >>> 8);
	return (c ^ -1) >>> 0;
}
function chunk(name, data) {
	const head = Buffer.alloc(8);
	head.writeUInt32BE(data.length, 0);
	head.write(name, 4, 'latin1');
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
	return [head, data, crc];
}

// Image → PNG. Fast rather than small (no filter, light compression): it is only piped to ffmpeg.
export function encodePng({ w, h, ch, data }) {
	const stride = w * ch;
	const raw = Buffer.alloc(h * (stride + 1));
	for (let y = 0; y < h; y++) data.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
	const ihdr = Buffer.alloc(13);
	ihdr.writeUInt32BE(w, 0);
	ihdr.writeUInt32BE(h, 4);
	ihdr.set([8, ch === 4 ? 6 : 2, 0, 0, 0], 8);
	return Buffer.concat([
		Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
		...chunk('IHDR', ihdr),
		...chunk('IDAT', deflateSync(raw, { level: 1 })),
		...chunk('IEND', Buffer.alloc(0))
	]);
}
