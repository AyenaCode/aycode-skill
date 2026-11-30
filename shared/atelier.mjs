// The video atelier's conventions, shared by the skills that read each other's projects.
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

// The pub-video project of a refonte-youtube project's sequences: the one refonte.json names (motion.projet), else
// the folder beside it with the same name ending in -motion instead of -youtube or -refonte (publish-youtube's
// layout, the only link older projects have). null when there is none.
export function projetMotion(dossier, cfg) {
	if (cfg?.motion?.projet) return resolve(dossier, cfg.motion.projet);
	const sibling = dossier.replace(/-(youtube|refonte)$/, '-motion');
	if (sibling === dossier) return null;
	return existsSync(join(sibling, 'videos')) && existsSync(join(sibling, 'theme.css')) ? sibling : null;
}
