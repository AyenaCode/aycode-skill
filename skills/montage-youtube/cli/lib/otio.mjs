// The cut as an editable project for a video editor: an OpenTimelineIO file (.otio), which Kdenlive
// (25.04 and later) and DaVinci Resolve open, and other editors through OTIO's adapters. Each piece is
// a clip that points at the original file: the editor reads the rushes, nothing is re-encoded.
// Schema: https://opentimelineio.readthedocs.io/en/stable/tutorials/otio-serialized-schema-only-fields.html
import { writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';

const time = (value, rate) => ({ OTIO_SCHEMA: 'RationalTime.1', rate, value });
const range = (start, duration, rate) => ({ OTIO_SCHEMA: 'TimeRange.1', start_time: time(start, rate), duration: time(duration, rate) });
const base = (name) => ({ name, effects: [], markers: [], enabled: true, metadata: {} });

function item(it, rate) {
	if (it.gap !== undefined) return { OTIO_SCHEMA: 'Gap.1', ...base(''), source_range: range(0, it.gap, rate) };
	return {
		OTIO_SCHEMA: 'Clip.2',
		...base(it.name ?? basename(it.file)),
		source_range: range(it.start, it.len, rate),
		media_references: {
			DEFAULT_MEDIA: { OTIO_SCHEMA: 'ExternalReference.1', name: basename(it.file), target_url: pathToFileURL(it.file).href, available_range: null, available_image_bounds: null, metadata: {} }
		},
		active_media_reference_key: 'DEFAULT_MEDIA'
	};
}

// rate: frames per second (a number). tracks: [{ kind: 'Video' | 'Audio', name, items }], each item either
// { file (absolute path), start, len, name? } or { gap: len }, with start and len counted in frames.
// Items with no length are left out; neighbouring gaps are merged.
export function writeOtio(file, { name, rate, tracks }) {
	const children = tracks.map((t) => {
		const items = [];
		for (const it of t.items) {
			const len = it.gap ?? it.len;
			if (!(len > 0)) continue;
			const last = items.at(-1);
			if (it.gap !== undefined && last?.gap !== undefined) last.gap += it.gap;
			else items.push({ ...it });
		}
		return { OTIO_SCHEMA: 'Track.1', ...base(t.name), kind: t.kind, source_range: null, children: items.map((it) => item(it, rate)) };
	});
	const timeline = {
		OTIO_SCHEMA: 'Timeline.1',
		name,
		metadata: {},
		global_start_time: null,
		tracks: { OTIO_SCHEMA: 'Stack.1', ...base('tracks'), source_range: null, children }
	};
	writeFileSync(file, `${JSON.stringify(timeline, null, 2)}\n`);
	return file;
}
