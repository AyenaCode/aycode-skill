// What a JavaScript module exports, read from its source without running it: export const / let / var / function /
// class, and export { a, b as c }. Each name comes with the // comment line right above it, when there is one.
export function exportsOf(src) {
	const lines = String(src).split('\n');
	const out = [];
	lines.forEach((line, i) => {
		const m = /^export\s+(?:async\s+)?(?:const|let|var|function\*?|class)\s+([\w$]+)/.exec(line);
		if (m) return out.push({ name: m[1], comment: /^\/\/\s?(.*)$/.exec(lines[i - 1] ?? '')?.[1].trim() ?? '' });
		const list = /^export\s*\{([^}]*)\}/.exec(line);
		if (list) for (const part of list[1].split(',')) if (part.trim()) out.push({ name: part.trim().split(/\s+as\s+/).pop(), comment: '' });
	});
	return out;
}
