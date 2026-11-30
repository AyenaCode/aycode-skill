// A test page: one scene over the whole video, a dot that moves until `until` (the whole video by default, so no
// frame is frozen by accident), and build(el, s, h) for what the page tests.
import { setup } from '/engine/engine.js';

export async function page(bars, build, { until } = {}) {
	const { scene, bar, h, done } = await setup({ format: '16:9', bars, music: null });
	scene('essai', 0, bar(bars), (el, s) => {
		const dot = h(el, 'abs', '', { left: '80px', top: '80px', width: '40px', height: '40px', borderRadius: '20px', background: '#888888' });
		s.fromTo(dot, { x: 0 }, { x: 1700, duration: until ?? bar(bars), ease: 'none' }, 0);
		build(el, s, h);
	});
	await done();
}
