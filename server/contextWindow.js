import os from 'os';
import path from 'path';

import readJsonFile from '../shared/readJsonFile';
import { claudeHome } from './sessions/transcript';

// A model's context window, in tokens: as chosen in Claude's settings ("opus[1m]" for the million), since the
// transcript names the model alone ("claude-opus-5-5") whichever window it runs with
export const WINDOWS = { usual: 200_000, million: 1_000_000 };

// The model a session started in `cwd` runs, as Claude picks it: from the environment, else the project's local
// settings, its shared settings, then the user's
export const modelFor = async (cwd, env = process.env) => {
	if (env.ANTHROPIC_MODEL) return env.ANTHROPIC_MODEL;

	for (const file of [
		...(cwd ? [path.join(cwd, '.claude', 'settings.local.json'), path.join(cwd, '.claude', 'settings.json')] : []),
		path.join(claudeHome(), 'settings.json'),
	]) {
		const { model } = (await readJsonFile(file, {})) ?? {};

		if (typeof model === 'string' && model) return model;
	}

	return null;
};

// Claude Code holds a session to less than its model's whole window: each model's cap is a flag from Anthropic's
// servers, kept among the flags it caches in its .claude.json, which its own status line doesn't report (it says the
// whole window). Undocumented, so a model it names no cap for, or a file without them, falls back to the window alone.
export const capsFor = async (home = process.env.CLAUDE_CONFIG_DIR ?? os.homedir()) =>
	(await readJsonFile(path.join(home, '.claude.json'), {}))?.cachedFeatureFlags?.tengu_glimmering_blanket?.windows ??
	{};

// A model's cap, by its id as the transcript names it, with or without a window chosen ("[1m]") or a dated suffix
export const capOf = (caps, model) => {
	if (!model) return null;

	const bare = model.replace(/\[.*\]\s*$/, '');

	return caps[model] ?? caps[bare] ?? caps[bare.replace(/-\d{8}$/, '')] ?? null;
};

// The window a session's context of `tokens` fills: its model's cap while it holds no more than that; else the
// million when its model is chosen with it, or when it holds more than the usual window could; the usual one otherwise
export const windowFor = (model, tokens, cap = null) => {
	if (cap && tokens <= cap) return cap;

	return /\[1m\]\s*$/i.test(model ?? '') || tokens > WINDOWS.usual ? WINDOWS.million : WINDOWS.usual;
};
