// Child processes, for every video skill: run a command, read its binary output, call ffmpeg, find a tool.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

// Run a command; resolves with { code, out, err }. `input` is written to stdin; `inherit` shows its output.
export function run(cmd, args, { input, inherit = false, cwd } = {}) {
	return new Promise((res) => {
		const p = spawn(cmd, args, { cwd, stdio: inherit ? 'inherit' : [input ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
		let out = '';
		let err = '';
		p.stdout?.on('data', (d) => (out += d));
		p.stderr?.on('data', (d) => (err += d));
		p.on('error', (e) => res({ code: 127, out, err: String(e.message) }));
		p.on('close', (code) => res({ code, out, err }));
		if (input) p.stdin.end(input);
	});
}
// Same, but binary stdout (for decoded audio).
export function runBuffer(cmd, args) {
	return new Promise((res, rej) => {
		const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
		const chunks = [];
		let err = '';
		p.stdout.on('data', (d) => chunks.push(d));
		p.stderr.on('data', (d) => (err += d));
		p.on('error', rej);
		p.on('close', (code) => (code ? rej(new Error(err.trim().split('\n').slice(-3).join('\n'))) : res(Buffer.concat(chunks))));
	});
}
// ffmpeg with the usual flags; throws with the end of its log when it fails.
export async function ffmpeg(args, { cwd, level = 'error', quiet = true } = {}) {
	const r = await run('ffmpeg', ['-hide_banner', '-nostdin', '-loglevel', quiet ? level : 'info', '-y', ...args], { cwd });
	if (r.code) throw new Error(`ffmpeg a échoué :\n${r.err.trim().split('\n').slice(-6).join('\n')}`);
	return r;
}
// Path of an installed tool, or null.
export async function which(cmd) {
	const r = await run('bash', ['-lc', `command -v ${cmd}`]);
	return r.code ? null : r.out.trim().split('\n').pop();
}
// The command of another video skill, as [program, ...args] to spawn: its script beside `skillDir` (the repository, or
// the same install) run with this Node, else the one in PATH.
export async function siblingCli(skillDir, skill, script) {
	const near = join(skillDir, '..', skill, 'cli', script);
	if (existsSync(near)) return [process.execPath, near];
	const found = await which(skill);
	if (!found) throw new Error(`${skill} introuvable : installe le plugin aycode complet.`);
	return [found];
}
