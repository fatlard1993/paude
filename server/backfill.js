import path from 'path';

import { claudeWrites } from './commitMessage';
import { commitAfter, commitOf, concernFiles, explainedHash, explainsLine, fileReasoning, gitStack } from './git';
import gitEnvironment from './utils/gitEnvironment';
import { jsonIn } from './haiku';
import { editedFiles } from './timeline';

const DIFF_CHARACTERS = 12_000;

// What a session settled that nothing wrote down, filed into the history of the commit it shaped: the history keeps
// the why for as long as the code is there, past the transcript and past this server's memory of it. A decision goes
// to the commit its turn made (as turnCommits.js links them), else to the one its files say. Still open, Claude rewrites
// that concern's whole message with what explains the change. Pushed, its message is final, and a commit changes code
// or isn't made: what explains it waits for an open concern changing the same files, and goes into that one's message
// where it explains that change too. What Claude can't settle from the conversation it asks the person instead of
// guessing.

// The files, as git names them from the top, that a turn and the one after it changed: what Claude proposes is
// settled by the person's reply and built in the turn after
export const changedFiles = (turns, turnId, { cwd, root }) => {
	const at = turns.findIndex(turn => turn.id === turnId);
	const changed = turns
		.slice(at, at === -1 ? 0 : at + 2)
		.flatMap(turn => turn.steps.flatMap(editedFiles))
		.map(file => path.relative(root, path.resolve(cwd, file)));

	return [...new Set(changed.filter(file => !file.startsWith('..')))];
};

// Where a decision is filed: { concern }, or null for nowhere yet. `linked` are the commits its turn and the next made;
// of those, the one sharing the most of its files. With none, the first commit after the turn to change its files: a
// session looked back on weeks later files into the commits of its day. When that commit is pushed, the open concern
// sharing the most of its files takes it instead, and with none it waits for one.
export const targetFor = async (root, { files, linked = [], concerns, at }) => {
	const inStack = hash => concerns.find(open => open.hash === hash || open.folds.some(fold => fold.hash === hash));
	const hash = linked.length ? await mostShared(root, linked, files, inStack) : await commitAfter(root, files, at);

	if (!hash) return null;
	if (inStack(hash)) return { concern: inStack(hash) };

	const sharing = openSharing(concerns, files);

	return sharing ? { concern: sharing } : null;
};

// Of the open concerns, the one changing the most of the files, the first on a tie; none when no file is shared
const openSharing = (concerns, files) => {
	const wanted = new Set(files);
	const [most] = concerns
		.map(open => ({ open, shared: open.files.filter(file => wanted.has(file)).length }))
		.filter(({ shared }) => shared > 0)
		.toSorted((a, b) => b.shared - a.shared);

	return most?.open;
};

// Of these commits, the one sharing the most of the files, the first on a tie
const mostShared = async (root, hashes, files, inStack) => {
	const wanted = new Set(files);
	const scored = await Promise.all(
		hashes.map(async hash => ({
			hash,
			shared: (inStack(hash)?.files ?? (await commitOf(root, hash)).files).filter(file => wanted.has(file)).length,
		})),
	);

	return scored.toSorted((a, b) => b.shared - a.shared)[0].hash;
};

const decisionText = (decision, index) =>
	[
		`${index + 1}. ${{ decision: 'Decided', direction: 'Direction', finding: 'Found' }[decision.kind] ?? 'Settled'}: ${decision.chose}`,
		decision.rejected && `   Rejected: ${decision.rejected}`,
		decision.because && `   Because: ${decision.because}`,
		decision.question && `   You asked the person: ${decision.question}`,
		decision.answer && `   They answered: ${decision.answer}`,
	]
		.filter(Boolean)
		.join('\n');

export const backfillPrompt = ({ message, files, diff = '', decisions }) =>
	[
		'Below is the message of a git commit not pushed yet, the files it changes, and what was settled in the conversation that made it. Write the whole message anew: keep what it says that still holds, and add what was settled that explains this change, as plain sentences of what was chosen, what was rejected, and why.',
		'Leave out what does not explain this change: a finding goes in only where this change rests on it, never as a fact about the code added beside a change that does not depend on it. Never guess: when one would explain it but the conversation leaves unclear which way was taken, whether it still holds, or why, ask the person one short question about it instead of writing it in. Write only what the conversation or the answer says: a reason only when one was given, never one of your own.',
		'Read the change itself before asking anything: what it shows (what changed, what was added, whether something is in it at all) is yours to answer from it, never a question. Ask the person only what neither the change nor the conversation can tell, which is mostly why.',
		'Keep the subject unless it is now wrong. The body is read later, from blame, by someone who was never in the conversation: say what the code does and why, not how the conversation went. No "you asked", no "then we tried", never "the user", no lists.',
		'Reply with only a JSON object: {"message": the whole new message, or "" when it stays as it is; "says": the numbers the message holds now, whether it held them already or you added them; "ask": {number: question} for those you need the person for}. Like {"message": "", "says": [1], "ask": {"2": "…"}}.',
		`The message now:\n${message}`,
		`The files it changes:\n${files.join('\n')}`,
		diff && `The change:\n${diff}`,
		`What was settled:\n${decisions.map(decisionText).join('\n')}`,
	]
		.filter(Boolean)
		.join('\n\n');

// Claude's reply as { message, says: Set of numbers, ask: { [number]: question } }; null for no reply at all
export const parseBackfill = reply => {
	const json = jsonIn(reply);

	if (!json) return null;

	return {
		message: typeof json.message === 'string' ? json.message.trim() : '',
		says: new Set((Array.isArray(json.says) ? json.says : []).map(String)),
		ask: Object.fromEntries(
			Object.entries(json.ask && typeof json.ask === 'object' ? json.ask : {}).filter(
				([, question]) => typeof question === 'string' && question.trim(),
			),
		),
	};
};

// The open stack with each concern's files: [{ hash, short, subject, body, folds, files }]
export const openConcerns = async root =>
	Promise.all(
		(await gitStack(root)).concerns.map(async concern => ({ ...concern, files: await concernFiles(root, concern) })),
	);

// What a concern changes: its commit's diff and each fold's, to DIFF_CHARACTERS. Each on its own, as another
// concern's commits may sit between them.
const concernDiff = async (root, concern) => {
	const hashes = [concern.hash, ...(concern.folds ?? []).map(fold => fold.hash)];
	const diff = await gitText(root, ['show', '--no-color', '--format=', ...hashes]);

	return diff.length > DIFF_CHARACTERS ? `${diff.slice(0, DIFF_CHARACTERS)}\n(cut short)` : diff;
};

// One concern's decisions filed into its message, each resolving to { into, place } (its message says it, or now
// does), { into, question } (the person is asked) or { into } (it doesn't explain this change)
export const fileInto = async (root, concern, decisions, { ask = claudeWrites, file = fileReasoning } = {}) => {
	const message = [concern.subject, concern.body].filter(Boolean).join('\n\n');
	const diff = await concernDiff(root, concern);
	const answer = parseBackfill(await ask(backfillPrompt({ message, files: concern.files, diff, decisions })));

	if (!answer) throw new Error('No answer from Claude');

	// A concern explaining a pushed commit keeps naming it, whatever Claude wrote
	const explains = explainedHash(concern.body);
	const rewritten =
		explains && answer.message && !explainedHash(answer.message)
			? `${answer.message}\n\n${explainsLine(explains)}`
			: answer.message;

	if (rewritten && rewritten !== message) await file(root, concern.hash, rewritten);

	return outcomes(decisions, answer, concern.hash, concern.short);
};

const outcomes = (decisions, answer, into, place) =>
	decisions.map((decision, index) => {
		const number = String(index + 1);

		if (answer.says.has(number)) return { into, place };
		if (answer.ask[number]) return { into, question: answer.ask[number].trim() };

		return { into };
	});

const gitText = async (root, args) => {
	const child = Bun.spawn(['git', ...args], { cwd: root, env: gitEnvironment(), stdout: 'pipe', stderr: 'ignore' });
	const out = await new Response(child.stdout).text();

	return (await child.exited) === 0 ? out : '';
};

const paragraphs = text =>
	String(text)
		.split(/\n\s*\n/)
		.map(paragraph => paragraph.replace(/\s+/g, ' ').trim())
		.filter(Boolean);

// What filing added to the open stack since `before` (a commit): for each concern an amend! was filed into, its
// subject and the paragraphs the amend's message has that the concern's own commit message did not. For whoever
// settles the stack to read before folding them in: a wrong sentence folded in reads as settled from blame.
export const filedSince = async (root, before) => {
	const since = new Set((await gitText(root, ['rev-list', `${before}..HEAD`])).split('\n').filter(Boolean));
	const { concerns } = await gitStack(root);
	const filed = [];

	for (const concern of concerns) {
		const folds = (concern.folds ?? []).filter(fold => since.has(fold.hash));

		if (!folds.length) continue;

		const had = new Set(paragraphs(await gitText(root, ['log', '-1', '--format=%B', concern.hash])));
		const added = [];

		for (const fold of folds)
			for (const paragraph of paragraphs(await gitText(root, ['log', '-1', '--format=%b', fold.hash])))
				if (!had.has(paragraph) && !added.includes(paragraph)) added.push(paragraph);
		if (added.length) filed.push({ subject: concern.subject, added });
	}

	return filed;
};
