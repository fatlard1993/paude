import { createHmac } from 'crypto';
import path from 'path';

import writeJsonFile from '../shared/writeJsonFile';
import readJsonFile from '../shared/readJsonFile';
import { holdWaiting, releaseWaiting } from './activity';

// A session starting another: Claude in one session asks (`paude start`, at the address in its environment), the
// people in that session are asked as Claude's own questions are, and on a yes paude starts the new one as the
// owner's. Sending a prompt to one that already is (`paude ask`) is asked the same way. Which session started which is kept, so each can find the other afterwards and the new one is told where
// it came from.

// A session's own token for asking: only paude, holding the secret, can make it, and it names that one session
export const startToken = (secret, sessionId) =>
	createHmac('sha256', secret).update(`start\n${sessionId}`).digest('base64url').slice(0, 32);

let file;
// { [new session]: { from, fromTitle, fromProject, by, at, fromServer } }, fromServer ({ id, name, page }) for one
// started from a session on another paude
let lineage = {};
let elsewhereFile;
// { [session]: [{ id, server, name, at }] }: the sessions it started on other paudes, at the address this machine
// reaches each by (server) and the name it went by then. Kept apart from lineage: those ids belong to the other paude.
let elsewhere = {};

export const initSessionStarts = async dataDir => {
	file = path.join(dataDir, 'session-starts.json');
	elsewhereFile = path.join(dataDir, 'session-starts-elsewhere.json');
	lineage = await readJsonFile(file, {});
	elsewhere = await readJsonFile(elsewhereFile, {});
};

export const startedFrom = id => lineage[id] ?? null;

// The session on this paude that started this one; one started from another paude's has none here
export const startedHereFrom = id => (lineage[id] && !lineage[id].fromServer && lineage[id].from) || undefined;

// Whether a session on this paude was started from this one
export const startedHere = id => Object.values(lineage).some(({ from, fromServer }) => !fromServer && from === id);

export const startedBy = id =>
	Object.entries(lineage)
		.filter(([, started]) => started.from === id)
		.map(([started, { at }]) => ({ id: started, at }));

// Whether one of the two started the other, here: a prompt between them goes without asking anyone
export const inLineage = (one, other) =>
	[lineage[one], lineage[other]].some(
		(started, index) => started && !started.fromServer && started.from === (index ? one : other),
	);

export const recordStart = async (id, { from, fromTitle, fromProject, by, fromServer }) => {
	lineage[id] = { from, fromTitle, fromProject, by, ...(fromServer && { fromServer }), at: new Date().toISOString() };
	await writeJsonFile(file, () => lineage);
};

export const startedElsewhere = id => elsewhere[id] ?? [];

export const recordStartElsewhere = async (from, { id, server, name }) => {
	(elsewhere[from] ??= []).push({ id, server, name, at: new Date().toISOString() });
	await writeJsonFile(elsewhereFile, () => elsewhere);
};

// Deleted, a session is no one's to find: its own line goes, and the lines of those it started keep its id, which
// then finds nothing
export const forgetStart = async id => {
	if (elsewhere[id]) {
		delete elsewhere[id];
		await writeJsonFile(elsewhereFile, () => elsewhere);
	}
	if (!lineage[id]) return;
	delete lineage[id];
	await writeJsonFile(file, () => lineage);
};

// A page on another paude as this one can follow it: none when it's at that machine's own localhost, which leads
// nowhere from here
export const pageFromElsewhere = page => {
	try {
		return /^(localhost|127(?:\.\d+){3}|\[::1\])$/.test(new URL(page).hostname) ? null : page;
	} catch {
		return null;
	}
};

// What a session started by another is told, every time Claude starts in it
export const originPrompt = id => {
	const started = lineage[id];

	if (!started) return '';

	const there = started.fromServer ? ` on the paude ${started.fromServer.name}` : '';

	return [
		`This session was started from another paude session, at that session's request: "${started.fromTitle || 'untitled'}" (${started.from}, in ${started.fromProject}${there}), on ${started.by}'s yes there.`,
		'`paude lineage` shows that session and any this one starts: their status, their transcripts to read, and their pages. What the other needs to know goes in the work itself (a commit, a file, the reply here), where it can be read; `paude screen <id>` shows what one has on its screen now; `paude ask <id>` sends one a prompt, without asking anyone when it is that session or one this one started, and otherwise on a yes from the people here.',
	].join(' ');
};

// What a session sent another is typed into it as, saying where it came from; with no `by`, one of the two started the
// other, and nobody was asked
export const sentPrompt = ({ fromTitle, from, fromServer, by, prompt }) =>
	`From the paude session "${fromTitle || 'untitled'}" (${from}${fromServer ? `, on the paude ${fromServer}` : ''}), ${by ? `sent on ${by}'s yes there` : 'which started this one or was started from it'}:\n\n${prompt}`;

export const ANSWERS = { yes: '1', no: '2' };

// One request at a time per session: { asking, request, settle }
const pending = new Map();

const askingOf = request => {
	if (request.answer) return askingToChoose(request);

	return request.ask ? askingToSend(request) : askingToStart(request);
};

// Choosing at Claude Code's question as another session resumes: what it asks there, and what this one would choose
const askingToChoose = ({ answer, title, label, asking, remote }) => ({
	paude: 'answer',
	title: 'paude',
	details: [
		`"${title || 'untitled'}" (${answer})${remote ? ` on ${remote.name}` : ''} asks, as it resumes:`,
		...asking.details,
		asking.question,
	],
	question: `Choose "${label}" for "${title || 'untitled'}"${remote ? ` on ${remote.name}` : ''}, as this session asks?`,
	options: [
		{ key: ANSWERS.yes, label: 'Yes, choose it', detail: '' },
		{ key: ANSWERS.no, label: "No, don't", detail: '' },
	],
});

// Sending a prompt to a session that already is: its words shown, and which session they go to
const askingToSend = ({ ask, title, prompt, remote }) => ({
	paude: 'ask',
	title: 'paude',
	details: [
		`To "${title || 'untitled'}" (${ask})${remote ? ` on ${remote.name}` : ''}:`,
		...prompt.split('\n').slice(0, 12),
	],
	question: `Send this to "${title || 'untitled'}"${remote ? ` on ${remote.name}` : ''}, as this session asks?`,
	options: [
		{ key: ANSWERS.yes, label: 'Yes, send it', detail: '' },
		{ key: ANSWERS.no, label: "No, don't", detail: '' },
	],
});

const askingToStart = ({ project, prompt, worktree, worktreeFrom, model, remote }) => ({
	paude: 'start',
	title: 'paude',
	details: [
		`In ${project}${remote ? ` on ${remote.name}` : ''}${worktree ? `, in a new worktree, ${worktree}${worktreeFrom ? `, on ${worktreeFrom}` : ''}` : ''}${model ? `, on ${model}` : ''}:`,
		...prompt.split('\n').slice(0, 12),
	],
	question: `Start a new session in ${project}${remote ? ` on ${remote.name}` : ''}, as this session asks?`,
	options: [
		{ key: ANSWERS.yes, label: 'Yes, start it', detail: '' },
		{ key: ANSWERS.no, label: "No, don't", detail: '' },
	],
});

// The question asked in the session while a request waits; null when none does
export const startAsking = id => pending.get(id)?.asking ?? null;

// Resolves to { by } on a yes, { declined: true, by } on a no, or { withdrawn: true } when the asker goes. A second
// request while one waits is refused rather than queued: the first is still being looked at.
export const askToStart = (id, request) => {
	if (pending.has(id)) return Promise.resolve({ busy: true });

	return new Promise(resolve => {
		pending.set(id, { asking: askingOf(request), request, settle: resolve });
		holdWaiting(id);
	});
};

const settle = (id, outcome) => {
	const waiting = pending.get(id);

	if (!waiting) return false;
	pending.delete(id);
	// Claude's command is still running, now with its answer, unless it was left to run in the background
	releaseWaiting(id);
	waiting.settle(outcome);

	return true;
};

// An answer from someone in the session, named as they're shown there; false when that isn't what's asked now
export const answerStart = (id, question, key, by) => {
	const waiting = pending.get(id);

	if (!waiting || waiting.asking.question !== question || !Object.values(ANSWERS).includes(key)) return false;

	return settle(id, key === ANSWERS.yes ? { by } : { declined: true, by });
};

export const withdrawStart = id => settle(id, { withdrawn: true });
