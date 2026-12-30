import path from 'path';
import Log from '@vanilla-bean/log';

import readJsonFile from '../shared/readJsonFile';
import writeJsonFile from '../shared/writeJsonFile';
import { forgetTold } from './clashTalk';

const log = new Log({ tag: 'clashes' });

// A clash settled by the person: one session has the file, and the other leaves it until that one's change is
// committed or gone; or they're split, one of them moving to a worktree of its own.
const CHECK_EVERY_MS = 30 * 1000;

let file;
// [{ file, keeper, keeperTitle, leaver, at }]: each file (absolute) a session left to another
let left = [];

const save = () => file && writeJsonFile(file, () => left);

// Whether one of the two left this file to the other, so it's no clash of theirs while it lasts
export const leftBetween = (one, other, where) =>
	left.some(
		entry =>
			entry.file === where &&
			((entry.keeper === one && entry.leaver === other) || (entry.keeper === other && entry.leaver === one)),
	);

const named = title => `"${title || 'Untitled'}"`;
const listed = files => files.join(', ');

// Said to a session as it edits a file it left to another, its tool having gone through already
export const leftNotice = (id, cwd, files) => {
	const own = left.filter(entry => entry.leaver === id && files.includes(entry.file));

	return own.length
		? `paude: the person gave ${listed(own.map(entry => path.relative(cwd, entry.file)))} to ${named(own[0].keeperTitle)} until its change there is done, and you just edited it. Unless that was taking your own change back out, undo it; paude tells you when the file is yours to edit again.`
		: null;
};

export const leavePrompt = ({ keeper, files }) =>
	[
		`paude, on the person's word: you and ${named(keeper.title)} are both changing ${listed(files)} in this checkout, and ${named(keeper.title)} is to have it. Leave it alone until paude tells you its change is done.`,
		`If you have uncommitted edits of your own there, keep a copy of them outside the checkout (a patch of your part of git diff), then take just those back out, leaving every edit that isn't yours exactly as it is. If you can't tell whose an edit is, leave it and say so.`,
		"Go on with whatever of your work doesn't need it. If all of it does, say what you'll do once it's free, and stop there.",
	].join('\n\n');

export const keepPrompt = ({ leaver, files }) =>
	`paude, on the person's word: ${named(leaver.title)} was changing ${listed(files)} too, and leaves it to you. It takes its own edits back out, so read the file again before your next edit there. Finish your change; paude tells ${named(leaver.title)} it can go on there once yours is committed or gone. If yours was finished already, there's nothing more to do now.`;

export const freePrompt = ({ keeperTitle, files, ended }) =>
	`paude: ${listed(files)} is yours to edit again. ${named(keeperTitle)}${ended ? ' has ended, and may have left its change there uncommitted: look at git diff before you build on it.' : "'s change there is committed or gone."} Read it as it is now, then make the change you were holding, on top of it.`;

export const splitPrompt = ({ other, files, from, worktree, branch }) =>
	[
		`paude, on the person's word: you and ${named(other.title)} are both changing ${listed(files)} in this checkout (${from}), so you're being split, and you're the one who moves. paude made you a worktree: ${worktree}${branch ? `, on branch ${branch}` : ''}. Move your uncommitted work there, in this order:`,
		[
			`1. Write your own uncommitted changes in ${from}, in every file you changed, new files too, to a patch outside the checkout. Leave out whatever isn't yours; if you can't tell whose a change is, stop and ask.`,
			`2. Apply it in the worktree (git -C ${worktree} apply --3way <patch>) and check it's all there.`,
			`3. Only then take those same changes back out of ${from}, leaving every other edit there as it is. Do it before the next step: once you've moved you can't.`,
			`4. Move into the worktree with the EnterWorktree tool, its path ${worktree}. The person asked for this worktree; paude answers its permission prompt.`,
		].join('\n'),
		"Then go on with your work there. It has no installed dependencies or ignored files of this checkout's unless you set them up.",
	].join('\n\n');

export const splitFromPrompt = ({ mover, files }) =>
	`paude, on the person's word: ${named(mover.title)} was changing ${listed(files)} too, and moves to a worktree of its own. It takes its own edits back out of this checkout, so read the file again before your next edit there, and go on as you were.`;

const relativeTo = (session, files) => files.map(each => path.relative(session.cwd, each));

// `keeper` has the files (absolute), and `leaver` leaves them; each is { id, title, cwd }
export const letOneHaveIt = async ({ keeper, leaver, files, ask, now = Date.now() }) => {
	left = [
		...left.filter(entry => !(files.includes(entry.file) && leftBetween(keeper.id, leaver.id, entry.file))),
		...files.map(each => ({
			file: each,
			keeper: keeper.id,
			keeperTitle: keeper.title,
			leaver: leaver.id,
			at: now,
		})),
	];
	await save();
	await ask(leaver.id, { prompt: leavePrompt({ keeper, files: relativeTo(leaver, files) }) });
	await ask(keeper.id, { prompt: keepPrompt({ leaver, files: relativeTo(keeper, files) }) });
};

// { [session]: { worktree, at } }: where a session is moving to, null while the worktree is made. Its permission prompt
// is answered from here: the person's press was the yes.
const moving = new Map();
// A move not made by then can be asked for again
const MOVE_WITHIN_MS = 10 * 60 * 1000;

export const isMoving = (id, now = Date.now()) => moving.has(id) && now - moving.get(id).at < MOVE_WITHIN_MS;

export const mayEnter = (id, worktree) =>
	typeof worktree === 'string' && path.resolve(worktree) === moving.get(id)?.worktree;

export const entered = id => moving.delete(id);

// `mover` to the worktree `make` makes ({ path, branch }), and `stayer` told it's going
export const split = async ({ mover, stayer, files, make, ask, now = Date.now() }) => {
	moving.set(mover.id, { worktree: null, at: now });

	const { path: worktree, branch } = await make().catch(error => {
		moving.delete(mover.id);
		throw error;
	});

	moving.set(mover.id, { worktree, at: Date.now() });
	await ask(mover.id, {
		prompt: splitPrompt({ other: stayer, files: relativeTo(mover, files), from: mover.cwd, worktree, branch }),
	});
	await ask(stayer.id, { prompt: splitFromPrompt({ mover, files: relativeTo(stayer, files) }) });

	return { worktree, branch };
};

// Each file whose keeper is done with it told to the one that left it, all of a pair's at once. `isChanging(id, file)`
// is null when it can't be told, and the file waits; so does one whose leaver isn't running, until it is. A leaver
// that's deleted is told nothing.
export const freeWhatIsDone = async ({ isRunning, exists, isChanging, ask }) => {
	const done = [];

	for (const entry of [...left]) {
		if (!isRunning(entry.leaver)) {
			if (!(await exists(entry.leaver))) left = left.filter(each => each !== entry);
			continue;
		}

		const ended = !isRunning(entry.keeper);

		if (ended || (await isChanging(entry.keeper, entry.file)) === false) done.push({ ...entry, ended, entry });
	}

	const still = done.filter(({ entry }) => left.includes(entry));

	left = left.filter(entry => !still.some(each => each.entry === entry));
	await save();

	for (const each of still) forgetTold(each.keeper, each.leaver, each.file);
	for (const [, pair] of Map.groupBy(still, ({ keeper, leaver }) => `${keeper}\n${leaver}`)) {
		const [{ leaver, keeperTitle, ended }] = pair;

		await ask(leaver, { prompt: freePrompt({ keeperTitle, ended, files: pair.map(entry => entry.file) }) });
	}
};

export const initClashSettle = async (dataDir, how) => {
	file = path.join(dataDir, 'clash-left.json');
	left = await readJsonFile(file, []);

	const checking = setInterval(() => {
		if (left.length)
			freeWhatIsDone(how).catch(error => log.error('Freeing a file left to another session failed:', error));
	}, CHECK_EVERY_MS);

	return () => clearInterval(checking);
};
