import path from 'path';

// When each pair of sessions was last told they're changing the same file, by the pair
const told = new Map();
// Each pair's files it has been told of, so a file is news to a pair once
const toldFiles = new Set();
// What a session is to hear at its next hook, by its id
const held = new Map();

const pairOf = (a, b) => [a, b].sort().join('\n');

const nameOf = ({ title, project }) => `"${title || 'Untitled'}" (another session${project ? ` in ${project}` : ''})`;

// When `a` and `b` were last told they're changing the same file, or null if never
export const toldAt = (a, b) => told.get(pairOf(a, b)) ?? null;

// The file is news to the two again: the last clash over it was settled
export const forgetTold = (a, b, file) => {
	toldFiles.delete(`${pairOf(a, b)}\n${file}`);
	told.delete(pairOf(a, b));
};

// `editor` has just edited `file` (absolute), which each of `others` has changed too and not committed; each is
// { id, title, project, cwd }. What the editor is to read now, or null when there's nothing new to tell; each of the
// others is held a note of its own for its next hook.
export const clashNotice = ({ editor, file, others, now = Date.now() }) => {
	const fresh = others.filter(other => !toldFiles.has(`${pairOf(editor.id, other.id)}\n${file}`));

	if (!fresh.length) return null;

	for (const other of fresh) {
		const pair = pairOf(editor.id, other.id);
		const where = path.relative(other.cwd, file);

		toldFiles.add(`${pair}\n${file}`);
		told.set(pair, now);
		held.set(other.id, [
			...(held.get(other.id) ?? []),
			`paude: ${nameOf(editor)} just edited ${where}, which you're also changing and haven't committed. Read its change (git diff -- ${where}) before you edit that file again, and keep yours clear of it; if you can't tell which change should stand, stop and ask the person.`,
		]);
	}

	const where = path.relative(editor.cwd, file);
	const names = fresh.map(nameOf).join(' and ');
	const are = fresh.length > 1 ? 'are' : 'is';
	const have = fresh.length > 1 ? 'have' : 'has';

	return `paude: ${names} ${are} also changing ${where} and ${have}n't committed it. Read that change (git diff -- ${where}) before going on there, and keep your edit clear of it; if you can't tell which change should stand, stop and ask the person.`;
};

// The notes held for a session since its last hook, taken
export const takeNotes = id => {
	const notes = held.get(id) ?? [];

	held.delete(id);

	return notes;
};
