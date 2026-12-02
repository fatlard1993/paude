import { readdir, stat } from 'fs/promises';
import path from 'path';

import readJsonFile from '../shared/readJsonFile';
import writeJsonFile from '../shared/writeJsonFile';
import { statusOf } from './activity';
import { changedFiles, fileInto, filedSince, openConcerns, targetFor } from './backfill';
import { claudeWrites } from './commitMessage';
import { designStamp, fileDesign } from './designFiling';
import { markInterruptions, steeringOf } from './catchUp';
import describer from './describer';
import { headCommit, repoRoot } from './git';
import askHaiku, { jsonIn } from './haiku';
import { isNudge } from './keepWarm';
import { allRunning, runningSession } from './sessions/running';
import { claudeHome } from './sessions/transcript';
import { editedFiles, sessionTurns } from './timeline';
import { linkedCommits, turnNote } from './turnCommits';
import gitEnvironment from './utils/gitEnvironment';

// What a session decided that was never written down. The code holds what was decided and a commit can hold why; this
// finds the rest: Haiku reads each finished turn once for its decisions (chosen, rejected, why), the directions the
// person gave, the work put off and what was found out, then looks for each in the places they'd be written down (the commits since, the
// instruction files, the design documents). What's found nowhere is filed into the open commit it shaped, once the
// session is idle (backfill.js); what has no open commit, or needs the person to settle it, is what the panel leads
// with.
const KINDS = new Set(['decision', 'direction', 'deferred', 'finding']);
const TURNS_AT_ONCE = 4;
const JUDGED_AT_ONCE = 15;
const ANSWERS = 600;
// What the person said next, read with a turn
const REPLY = 1000;
// How much of each kind of place Haiku reads, at most, and of any one file
const PLACE_CHARACTERS = 30_000;
// What looking for a place asks, by version: changing what it asks looks again for every one found nowhere, as the
// places changing does. 2: whether one overrules a design document's claim, or belongs in one. 3: the design documents
// shown by what it says, not only by where its turn changed files. 4: whether a later one replaced it, a design document
// saying it only of its own code, and the design documents of libraries checked out beside the project.
const PLACES_ASKED = 4;
const FILE_CHARACTERS = 8000;
// A look for a decision's place that came back with nothing waits this long before it's tried again
const RETRY_MS = 10 * 60 * 1000;
// A question left unanswered this long lapses: no longer shown, and what it was about is left out of the commit
const QUESTION_MS = 7 * 24 * 60 * 60 * 1000;
const KEEP_WARM_PING = /^keep-?warm ping/i;
// How often, and how long, a session is followed after a prompt or a turn's end
const FOLLOW_MS = 5000;
const FOLLOW_ROUNDS = 120;
const SETTLING_ROUNDS = 3;
const PUSH_POLL_MS = 1000;

// A turn as Haiku reads it: what was asked, how the person steered, what they answered and turned down, what changed,
// what Claude ended with
export const turnText = (turn, index) =>
	[
		`Turn ${index + 1}`,
		turn.summary
			? "  (Claude went on from a summary of the conversation before it: nothing here is the person's words.)"
			: `  Asked: ${turn.asked ?? turn.prompt}`,
		...(turn.added ?? []).map(added => `  The person added while Claude worked: ${added}`),
		steeringOf(turn).length && `  The person ${steeringOf(turn).join(', ')}.`,
		...turn.steps
			.filter(step => step.declined)
			.map(step => `  Turned down: ${step.tool} ${step.summary ?? ''}`.trimEnd()),
		...turn.steps
			.filter(step => step.tool === 'AskUserQuestion' && step.output)
			.map(step => `  Answered: ${step.output.replace(/\s+/g, ' ').slice(0, ANSWERS)}`),
		turn.steps.some(step => step.edits) && `  Changed: ${[...new Set(turn.steps.flatMap(editedFiles))].join(', ')}`,
		turn.said && `  Claude ended with: ${turn.said}`,
		turn.reply && `  Then the person said: ${turn.reply}`,
	]
		.filter(Boolean)
		.join('\n');

export const findPrompt = turns =>
	[
		'Below are turns of a conversation between a person and Claude, a coding assistant. Find what each turn settled that someone working on this later would need to know. Four kinds:',
		'- decision: a choice about what the work is or how it is built, one someone later could get wrong without knowing it: what it should do, which way was taken, what was turned down',
		'- direction: an instruction from the person about how the work is done from now on, a convention or a limit that outlasts the turn',
		'- deferred: work agreed to but put off for later',
		"- finding: something found out about how things are that the work now rests on: a cause found, a limit or constraint discovered, how something actually behaves. Not what was done, and only what was shown (by a run, a read, a measurement), not guessed, even in a turn that only fixed something. Only what this conversation's own work found, about what it works on: not what Claude quotes or reports from elsewhere (an example, another run's output, another project), nor how Claude's own tools behaved (a permission refused, a command blocked)",
		'The person\'s own words settle the most, so read each turn\'s Asked first: when it says how the work should behave, that is a decision of its own, settled by asking, whatever else the turn settled and even put as a fix: "X should do Y" settles that X does Y. Where they steered (stopped Claude, redirected it, turned something down, answered a question), look there next. What Claude proposed, offered or asked is settled only when the person agreed to it: read what they said next, and when they turned it down, it is what was rejected. What they said next is their following turn, shown here only for that: what it asks for belongs to that turn, not this one.',
		'Questions, routine edits, and fixes that restore what was plainly meant (a typo, a crash) settle nothing. Nor does carrying the work out: committing, pushing, running the tests, opening a pull request are how work happens, never a direction. Leave a turn that settled nothing empty.',
		'Keep only what will still be true and worth knowing in a month, to someone who never saw this conversation. Not the state of the moment, however it was checked: tests passing, a clean or dirty tree, what is uncommitted, pushed, published or deployed, a host answering, what another session is doing, counts read off a screen, a check that came back fine. Not a one-off action or the order of the work: pushing, publishing, deleting a copy, creating a repository, running a command, what to do first, fixing everything a review found. Not plans for things outside the work (a house, a purchase, a schedule), unless the work is about them. One item per thing settled: never the same thing again in other words.',
		'Each as {"kind", "chose", "rejected", "because"}: chose is the decision, the direction, the work put off or what was found, in one plain sentence; rejected is what was turned down (for a finding, what it was taken for before), "" when nothing was; because is why (for a finding, what showed it: the run, the read, the measurement), in one sentence, "" when no reason was given. A finding with nothing that showed it is a guess, not a finding: leave it out. Never invent a reason. Call them "the person", never "the user".',
		'Reply with only a JSON object from each turn number to its list, every number given one: {"1": [], "2": [{"kind": "decision", "chose": "…", "rejected": "…", "because": "…"}]}.',
		turns.map(turnText).join('\n\n'),
	].join('\n\n');

const plain = value => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

// Haiku's reply as { [number]: [{ kind, chose, rejected, because }] }: what isn't one of those, left out
export const parseFound = reply =>
	Object.fromEntries(
		Object.entries(jsonIn(reply) ?? {})
			.filter(([, found]) => Array.isArray(found))
			.map(([number, found]) => [
				number,
				found
					.filter(item => KINDS.has(item?.kind) && plain(item.chose))
					// A finding rests on what showed it; one with nothing to show for it is a guess, however it was written up
					.filter(item => item.kind !== 'finding' || plain(item.because))
					.map(item => ({
						kind: item.kind,
						chose: plain(item.chose),
						rejected: plain(item.rejected),
						because: plain(item.because),
					})),
			]),
	);

// A turn going on from a summary is read under a key of its own: read as the person's words, it once found the whole
// summary's decisions over again
const keyOf = turn => (turn.summary ? `${turn.id}:summary` : turn.id);

const found = describer({
	fileName: 'decisions.json',
	keyOf,
	promptFor: findPrompt,
	// The latest first: what the panel shows at the top
	sooner: (a, b) => String(b.at).localeCompare(String(a.at)),
	batchSize: TURNS_AT_ONCE,
	parse: parseFound,
	keep: list => list,
});

const gitOut = async (args, cwd) => {
	const child = Bun.spawn(['git', ...args], { cwd, env: gitEnvironment(), stdout: 'pipe', stderr: 'ignore' });
	const out = await new Response(child.stdout).text();

	return (await child.exited) === 0 ? out : '';
};

const readCapped = async file =>
	Bun.file(file)
		.slice(0, FILE_CHARACTERS)
		.text()
		.catch(() => '');

// The files of one kind, each under its path, to PLACE_CHARACTERS in all
const filesText = async (files, root) => {
	let text = '';

	for (const file of files) {
		const contents = await readCapped(path.isAbsolute(file) ? file : path.join(root, file));

		if (!contents.trim()) continue;
		text += `== ${file}\n${contents.trim()}\n\n`;
		if (text.length > PLACE_CHARACTERS) break;
	}

	return text.slice(0, PLACE_CHARACTERS);
};

// The person's own skills and commands: where a standing direction is often written down
const skillFiles = async () => {
	const files = [];

	for (const [folder, pattern] of [
		[path.join(claudeHome(), 'skills'), '*/SKILL.md'],
		[path.join(claudeHome(), 'commands'), '*.md'],
	])
		try {
			for await (const file of new Bun.Glob(pattern).scan({ cwd: folder, followSymlinks: true }))
				files.push(path.join(folder, file));
		} catch {
			// No such folder
		}

	return files.sort();
};

// How many folders down a file and a document share
const sharedDepth = (file, document) => {
	const [a, b] = [path.dirname(file), path.dirname(document)].map(folder => (folder === '.' ? [] : folder.split('/')));
	let depth = 0;

	while (depth < a.length && a[depth] === b[depth]) depth += 1;

	return depth;
};

// The words a text is about: identifiers and words of four letters or more, a call kept as one
const termsOf = text => [...new Set(text.toLowerCase().match(/[a-z_][a-z0-9_]{3,}(?:\(\))?/g) ?? [])];

// Documents by how much they share with what the decisions say (`about`), each word counting by how few documents
// have it, then by the most folders shared with any of the files `near`; otherwise as they were. A decision about a
// base class is in a document nowhere near the files its turn changed. `texts`: each document's text.
export const rankedDocuments = (documents, { texts = {}, near = [], about = '' } = {}) => {
	const lower = Object.fromEntries(documents.map(document => [document, (texts[document] ?? '').toLowerCase()]));
	const weights = termsOf(about)
		.map(term => [term, documents.filter(document => lower[document].includes(term)).length])
		.filter(([, having]) => having)
		.map(([term, having]) => [term, Math.log(documents.length / having)]);
	const score = document =>
		weights.reduce((sum, [term, weight]) => sum + (lower[document].includes(term) ? weight : 0), 0) +
		Math.max(0, ...near.map(file => sharedDepth(file, document)));
	const scores = new Map(documents.map(document => [document, score(document)]));

	return documents.toSorted((a, b) => scores.get(b) - scores.get(a));
};

const textsOf = async files =>
	Object.fromEntries(await Promise.all(files.map(async file => [file, await readCapped(file)])));

// The design documents of the libraries the project depends on that are checked out beside it, each by its full path:
// a library's own repository in the same folder as the project, named in its package.json as the project's
// dependency. The copy installed in node_modules is no place to file anything.
export const librariesBeside = async root => {
	const project = await Bun.file(path.join(root, 'package.json'))
		.json()
		.catch(() => ({}));
	const depends = new Set(
		['dependencies', 'devDependencies', 'peerDependencies'].flatMap(field => Object.keys(project[field] ?? {})),
	);

	if (!depends.size) return [];

	const parent = path.dirname(root);
	const folders = await readdir(parent).catch(() => []);
	const documents = await Promise.all(
		folders.map(async folder => {
			const library = path.join(parent, folder);

			if (library === root) return [];

			const { name } = await Bun.file(path.join(library, 'package.json'))
				.json()
				.catch(() => ({}));

			if (!depends.has(name) || (await repoRoot(library)) !== library) return [];

			return (await gitOut(['ls-files', '-z', '--', '*.lld.md'], library))
				.split('\0')
				.filter(Boolean)
				.map(file => path.join(library, file));
		}),
	);

	return documents.flat();
};

// The places a decision would be written down, as Haiku reads them, with the names it may answer with and a
// fingerprint that changes when any of them does: the commits since `since`, the instruction files (the project's, and
// the person's own CLAUDE.md and skills), the design documents. The commits oldest first: what records a decision is
// usually made soon after it, and a session looked back on weeks later has more since than Haiku reads. The design
// documents most about what the decisions say (`about`) and nearest the files `near` (those their turns changed)
// first, as a project's whole set doesn't fit.
export const placesFor = async (cwd, since, { near = [], about = '' } = {}) => {
	const root = await repoRoot(cwd);
	const userInstructions = path.join(claudeHome(), 'CLAUDE.md');
	const listed = async patterns =>
		root ? (await gitOut(['ls-files', '-z', '--', ...patterns], root)).split('\0').filter(Boolean) : [];
	const [head, log, instructions, designs, libraryDesigns] = await Promise.all([
		root ? gitOut(['rev-parse', 'HEAD'], root) : '',
		root && since ? gitOut(['log', '--reverse', `--since=${since}`, '--format=commit %h%n%B%x00'], root) : '',
		listed(['CLAUDE.md', '*/CLAUDE.md', 'AGENTS.md', '*/AGENTS.md']),
		listed(['*.lld.md']).then(async files => {
			const texts = Object.fromEntries(
				await Promise.all(files.map(async file => [file, await readCapped(path.join(root, file))])),
			);

			return rankedDocuments(files, { texts, near, about });
		}),
		// Ranked only when they're read: for the fingerprint alone, their names do
		root
			? librariesBeside(root).then(async files =>
					since ? rankedDocuments(files, { texts: await textsOf(files), about }) : files,
				)
			: [],
	]);
	const instructionFiles = [...instructions, userInstructions, ...(await skillFiles())];
	const stamps = await Promise.all(
		[...instructionFiles, ...designs, ...libraryDesigns].map(async file => {
			const info = await stat(path.isAbsolute(file) ? file : path.join(root, file)).catch(() => null);

			return info ? `${file}:${info.size}:${info.mtimeMs}` : '';
		}),
	);
	const commits = [];
	let length = 0;

	for (const entry of log.split('\0').map(text => text.trim())) {
		if (!entry) continue;
		if (length + entry.length > PLACE_CHARACTERS) break;
		commits.push(entry);
		length += entry.length + 2;
	}

	return {
		fingerprint: [`asked ${PLACES_ASKED}`, head.trim(), ...stamps].join('|'),
		names: new Set([
			...commits.map(commit => commit.split('\n')[0].replace('commit ', '')),
			...instructionFiles,
			...designs,
			...libraryDesigns,
		]),
		text: [
			commits.length && `Commits since:\n${commits.join('\n\n')}`,
			`Instruction files:\n${await filesText(instructionFiles, root)}`,
			designs.length && `Design documents:\n${await filesText(designs, root)}`,
			libraryDesigns.length &&
				`Design documents of libraries this project uses:\n${await filesText(libraryDesigns, root)}`,
		]
			.filter(Boolean)
			.join('\n\n'),
	};
};

const itemText = (label, decision) =>
	[
		`${label}. ${decision.chose}`,
		decision.rejected && `   Rejected: ${decision.rejected}`,
		decision.because && `   Because: ${decision.because}`,
	]
		.filter(Boolean)
		.join('\n');

// `later`: what the same conversation settled after the earliest of `decisions`, oldest first, numbered L1 on
export const placePrompt = (decisions, placesText, later = []) =>
	[
		'Each item below was settled in a conversation about a codebase. After them are the places its people write things down: commit messages, instruction files, design documents.',
		later.length &&
			'Before looking for an item, read what the same conversation settled later (numbered L1 on). Where a later one reverses it, settles the same thing again, or, for something found out, changed the code so it no longer holds, answer {"superseded": that later one, like "L2"}, and nothing else for it.',
		"For each item, say where it is written down: a commit by its short sha, or a file by its path, as given below. Written down means that place says the same thing, not that it touches the topic. A design document says it only when one of its claims states it about the document's own code: a fact about a project that uses that code is not written down there. When no place says it, null.",
		'Where a design document still claims what an item overrules (it states the opposite, or what the item rejected), answer that instead, as {"overrules": its path, "claim": the claim, quoted from it}. Only a claim the item cannot hold beside: a claim on a nearby topic is not overruled.',
		'Where no place says an item, but it is design intent for what a design document describes (the kind of thing that document claims, about the code it covers), answer {"belongs": its path}. Not a standing direction, a process or a preference: those belong elsewhere.',
		'A design document of a library this project uses (listed apart, by full path) takes an item only as a rule of the library itself: answer {"belongs": its path, "rule": the rule} only when the item shows something the library should do for anyone who uses it, with the rule said that way, about the library and naming no project that uses it. How this project uses the library, or anything true only of this project, never belongs there.',
		'Reply with only a JSON object from each number to its answer, like {"1": "382a290", "2": null, "3": {"overrules": "auth/auth.lld.md", "claim": "Failed attempts are tracked per session."}, "4": {"belongs": "auth/auth.lld.md"}, "5": {"superseded": "L1"}}.',
		decisions.map((decision, index) => itemText(index + 1, decision)).join('\n'),
		later.length &&
			`Settled later in the same conversation:\n${later.map((decision, index) => itemText(`L${index + 1}`, decision)).join('\n')}`,
		placesText,
	]
		.filter(Boolean)
		.join('\n\n');

// A design document named as one of those given
const designDocument = (file, names) => typeof file === 'string' && file.endsWith('.lld.md') && names.has(file);

// A design document's claim an item overrules, when Haiku's answer names one of those given and quotes it
const overruled = (answer, names) =>
	designDocument(answer?.overrules, names) && typeof answer.claim === 'string' && answer.claim.trim()
		? { file: answer.overrules, claim: answer.claim.trim() }
		: null;

// A library's design document is named by its full path; a project's own, from the top of the project
const libraryDocument = file => path.isAbsolute(file);

// Haiku's reply as { [number]: place | { overrules: { file, claim } } | { belongs: file, rule? } | { superseded: index
// into later } | null }, a place only when it is one of those given, and a library's document only for a rule of the
// library; null for no reply at all
export const parsePlaces = (reply, names, laterCount = 0) => {
	const json = jsonIn(reply);

	if (!json) return null;

	return Object.fromEntries(
		Object.entries(json).map(([number, answer]) => {
			const later = /^L(\d+)$/i.exec(String(answer?.superseded ?? ''))?.[1];

			if (later && Number(later) >= 1 && Number(later) <= laterCount)
				return [number, { superseded: Number(later) - 1 }];

			const overrules = overruled(answer, names);

			if (overrules && !libraryDocument(overrules.file)) return [number, { overrules }];
			if (designDocument(answer?.belongs, names)) {
				const rule = plain(answer.rule);

				if (!libraryDocument(answer.belongs)) return [number, { belongs: answer.belongs }];
				if (rule) return [number, { belongs: answer.belongs, rule }];

				return [number, null];
			}

			return [number, typeof answer === 'string' && names.has(answer) && !libraryDocument(answer) ? answer : null];
		}),
	);
};

let placesFile;
// { [decision id]: { place, overrules, belongs, refuted, unchecked, fingerprint } }: a place found is kept; nowhere is
// looked into again when the places change, as is a design document's claim it overrules (by then, perhaps changed to
// agree) and one it belongs in, with whether the code was found not to hold it (refuted) or couldn't be checked
let placed = {};
let marksFile;
// { [session id]: [decision id] }: the ones set aside as not worth writing down
let dismissed = {};
const looking = new Set();
const failedAt = new Map();
let filingFile;
// { [decision id]: { into, question, answer, waiting, answered } }: the concern it was offered to, and what the person
// was asked about it and answered. It isn't offered to that concern again unless an answer came since.
let filing = {};
// Repositories a filing runs in, one at a time each, and the decisions it's filing
const filingIn = new Set();
const filingNow = new Set();

// One written down, wherever that happened (its design document, a commit found or filed into), has nothing left to ask
const withoutStaleQuestions = async () => {
	const stale = Object.keys(filing).filter(id => placed[id]?.place);

	if (!stale.length) return;
	filing = Object.fromEntries(Object.entries(filing).filter(([id]) => !stale.includes(id)));
	await writeJsonFile(filingFile, () => filing);
};

// A question still put to the person: asked, unanswered, and not yet lapsed
const asking = offered => Boolean(offered?.waiting) && Date.now() - (offered.askedAt ?? 0) < QUESTION_MS;

export const initDecisions = async dataDir => {
	await found.init(dataDir);
	placesFile = path.join(dataDir, 'decision-places.json');
	marksFile = path.join(dataDir, 'decision-marks.json');
	filingFile = path.join(dataDir, 'decision-filing.json');
	[placed, dismissed, filing] = await Promise.all([
		readJsonFile(placesFile, {}),
		readJsonFile(marksFile, {}),
		readJsonFile(filingFile, {}),
	]);
	// Those asked before questions lapsed lapse a week from now
	const notStamped = Object.entries(filing).filter(([, offered]) => offered.waiting && !offered.askedAt);

	if (notStamped.length) {
		for (const [id, offered] of notStamped) filing[id] = { ...offered, askedAt: Date.now() };
		await writeJsonFile(filingFile, () => filing);
	}
	await withoutStaleQuestions();
};

// What the conversation settled after a decision: those of later turns, and those after it in its own turn
const settledAfter = (decision, all) => {
	const [turn, index] = [decision.id.slice(0, decision.id.lastIndexOf(':')), Number(decision.id.split(':').at(-1))];

	return all.filter(other => {
		const [otherTurn, otherIndex] = [other.id.slice(0, other.id.lastIndexOf(':')), Number(other.id.split(':').at(-1))];

		return otherTurn === turn ? otherIndex > index : String(other.at) > String(decision.at);
	});
};

// Those still to look for: never looked for, or found nowhere since the places last changed or the conversation
// settled more after it (`all`: everything it settled, which a later one may replace). One a later one replaced stays
// replaced.
const toLookFor = (decisions, fingerprint, all = []) =>
	decisions.filter(decision => {
		const was = placed[decision.id];

		return (
			!looking.has(decision.id) &&
			Date.now() - (failedAt.get(decision.id) ?? 0) > RETRY_MS &&
			(!was ||
				(was.place === null &&
					!was.superseded &&
					(was.fingerprint !== fingerprint || (was.later ?? 0) !== settledAfter(decision, all).length)))
		);
	});

// Each batch against the places since its earliest: `placesSince(since, batch)` gives them. `all`: everything the
// conversation settled, so one a later one replaced is known for that.
const lookFor = async (decisions, placesSince, ask = text => askHaiku(text, 'filing decisions'), all = []) => {
	const sorted = decisions.toSorted((a, b) => String(a.at).localeCompare(String(b.at)));

	for (const decision of decisions) looking.add(decision.id);
	try {
		for (let at = 0; at < sorted.length; at += JUDGED_AT_ONCE) {
			const batch = sorted.slice(at, at + JUDGED_AT_ONCE);
			const later = all
				.filter(other => batch.some(decision => settledAfter(decision, [other]).length))
				.toSorted((a, b) => String(a.at).localeCompare(String(b.at)));
			const places = await placesSince(batch[0].at, batch);
			const answer = parsePlaces(await ask(placePrompt(batch, places.text, later)), places.names, later.length);

			if (!answer) {
				for (const decision of sorted.slice(at)) failedAt.set(decision.id, Date.now());
				break;
			}
			batch.forEach((decision, index) => {
				const answered = answer[String(index + 1)] ?? null;
				const replacing = answered?.superseded === undefined ? null : later[answered.superseded];
				// Only by one settled after it: Haiku may name the item itself, or one before it
				const superseded = replacing && settledAfter(decision, [replacing]).length ? replacing : null;
				const was = placed[decision.id];
				// A look that found it nowhere leaves a design document it was to go into as it was: the look is
				// Haiku's again each time the places change, and an empty answer once lost what checking it had found
				const kept = answered === null && (was?.belongs || was?.overrules) ? designOf(was) : answered;
				const said = kept?.superseded === undefined ? kept : null;
				// What was found out is how the code is, not intent: never a design document's claim
				const design = decision.kind !== 'finding' && said;
				const target = design?.overrules?.file ?? design?.belongs;

				placed[decision.id] = {
					place: typeof said === 'string' ? said : null,
					...(superseded && { superseded: superseded.chose }),
					later: settledAfter(decision, all).length,
					...(design?.overrules && { overrules: design.overrules }),
					...(design?.belongs && { belongs: design.belongs }),
					...(design?.rule && { rule: design.rule }),
					// Checked against the same document: kept, until it or its code changes
					...(target &&
						target === (was?.overrules?.file ?? was?.belongs) && {
							refuted: was.refuted,
							unchecked: was.unchecked,
							checked: was.checked,
						}),
					fingerprint: places.fingerprint,
				};
			});
			await Promise.all([writeJsonFile(placesFile, () => placed), withoutStaleQuestions()]);
		}
	} finally {
		for (const decision of decisions) looking.delete(decision.id);
	}
};

// Those recorded nowhere, grouped by where each is filed: [[{ concern } or { commit }, decisions]]. Not work put off (no
// commit's why), not one being looked for again, not one waiting on the person, not one already offered there and left
// out. One about a pushed commit goes to the open concern changing its files, and waits while there is none.
export const toFile = async (decisions, turns, { concerns, links = {}, sessionId, cwd, root }) => {
	const groups = new Map();

	for (const decision of decisions) {
		if (
			decision.kind === 'deferred' ||
			looking.has(decision.id) ||
			placed[decision.id]?.place !== null ||
			placed[decision.id]?.superseded ||
			failedAt.has(`file:${decision.id}`)
		)
			continue;

		const at = turns.findIndex(turn => turn.id === decision.turnId);
		const linked = [...new Set(turns.slice(at, at + 2).flatMap(turn => links[turnNote(sessionId, turn.id)] ?? []))];
		const target = await targetFor(root, {
			files: changedFiles(turns, decision.turnId, { cwd, root }),
			linked: at === -1 ? [] : linked,
			concerns,
			at: decision.at,
		});
		const into = target?.concern?.hash;
		const offered = filing[decision.id];

		// Answered, but there's nowhere left to file it
		if (!into && offered?.answered) filing[decision.id] = { ...offered, answered: false };
		if (!into || (offered?.into === into && !offered.answered)) continue;
		groups.set(into, [target, [...(groups.get(into)?.[1] ?? []), { ...decision, ...offered }]]);
	}

	return [...groups.values()];
};

const fileAll = async (root, groups, options) => {
	const all = groups.flatMap(([, decisions]) => decisions);

	filingIn.add(root);
	for (const decision of all) filingNow.add(decision.id);
	try {
		for (const [target, decisions] of groups) {
			let outcomes;

			try {
				outcomes = await fileInto(root, target.concern, decisions, options);
			} catch {
				// No answer, or the stack moved under it: tried again later, against the stack as it is then
				for (const decision of all) failedAt.set(`file:${decision.id}`, Date.now());
				break;
			}
			decisions.forEach((decision, index) => {
				const { into, place, question } = outcomes[index];

				if (place) placed[decision.id] = { ...designOf(placed[decision.id]), place, filed: true };
				filing[decision.id] = question
					? { into, question, waiting: true, askedAt: Date.now() }
					: { into, question: decision.question, answer: decision.answer };
			});
			await Promise.all([writeJsonFile(placesFile, () => placed), writeJsonFile(filingFile, () => filing)]);
		}
	} finally {
		filingIn.delete(root);
		for (const decision of all) filingNow.delete(decision.id);
	}
};

// Where a decision goes in a design document, and what checking it there found: kept when it's filed into a commit
function designOf(found = {}) {
	const { belongs, overrules, rule, refuted, unchecked, checked } = found;

	return belongs || overrules ? { belongs, overrules, rule, refuted, unchecked, checked } : {};
}

// The repository a design document is filed in, and its path there: a library's (named by its full path) in the
// library's own checkout
const documentIn = async (root, file) => {
	if (!libraryDocument(file)) return [root, file];

	const library = (await repoRoot(path.dirname(file))) ?? path.dirname(file);

	return [library, path.relative(library, file)];
};

// Those with a design document to go into, each filed there once the code is shown to hold it (designFiling.js). One
// the code didn't hold, or that couldn't be checked, is tried again once the document or its code changes, though
// filed into a commit meanwhile.
const designsToFile = async (root, decisions) => {
	const ready = decisions.filter(decision => {
		const found = placed[decision.id];

		return (
			decision.kind !== 'deferred' &&
			!looking.has(decision.id) &&
			(found?.belongs || found?.overrules) &&
			!failedAt.has(`design:${decision.id}`)
		);
	});
	const changed = await Promise.all(
		ready.map(async decision => {
			const found = placed[decision.id];

			return (
				!(found.refuted || found.unchecked) ||
				found.checked !== (await designStamp(...(await documentIn(root, found.overrules?.file ?? found.belongs))))
			);
		}),
	);

	return ready.filter((decision, index) => changed[index]);
};

const fileDesigns = async (root, decisions, { ask = claudeWrites, run, file } = {}) => {
	filingIn.add(root);
	for (const decision of decisions) filingNow.add(decision.id);
	try {
		for (const decision of decisions) {
			const { refuted, unchecked, ...found } = placed[decision.id];
			const [documentRoot, document] = await documentIn(root, found.overrules?.file ?? found.belongs);
			const checked = await designStamp(documentRoot, document);
			// A library's document is filed in the library's checkout, as one of its own
			const inDocument = {
				...found,
				...(found.overrules && { overrules: { ...found.overrules, file: document } }),
				...(found.belongs && { belongs: document }),
			};
			let outcome;

			filingIn.add(documentRoot);
			try {
				outcome = await fileDesign(documentRoot, { ...decision, ...inDocument }, { ask, run, file });
			} catch {
				// No answer, the document being changed, or HEAD moving under it: tried again later
				failedAt.set(`design:${decision.id}`, Date.now());
				continue;
			} finally {
				if (documentRoot !== root) filingIn.delete(documentRoot);
			}
			placed[decision.id] = outcome?.place
				? { place: found.overrules?.file ?? found.belongs, filed: true }
				: { ...found, ...(outcome?.refuted ? { refuted: true } : { unchecked: true }), checked };
			await Promise.all([writeJsonFile(placesFile, () => placed), withoutStaleQuestions()]);
		}
	} finally {
		filingIn.delete(root);
		for (const decision of decisions) filingNow.delete(decision.id);
	}
};

// { [session id]: the follow under way }
const following = new Map();
// Sessions whose Claude waits on its push, in the order they came: { [session id]: its place }. Its own filing may run
// mid-turn, as nothing it does can race it; anyone else's waits, as the push may go to their repository.
const pushing = new Map();
let pushesWaited = 0;
// The pushes running now, any session's, by the call running each: { [call id]: session id }. Filing waits them out,
// since where one goes (git -C "$repo" push, in a loop) can't be told from its command, and a commit filed meanwhile
// would leave with it unsettled.
const pushesUnderWay = new Map();

export const pushStarted = (sessionId, callId) => pushesUnderWay.set(callId ?? sessionId, sessionId);
// Its call done, or the session's turn over: a push it ran then is over too
export const pushEnded = (sessionId, callId) => {
	if (callId) pushesUnderWay.delete(callId);
	else for (const [call, session] of pushesUnderWay) if (session === sessionId) pushesUnderWay.delete(call);
};

// Without anyone opening the panel: what the session settled is read, looked for and filed as it goes, from when the
// person's next prompt settles the turn before it until nothing is under way. Filing still waits for the turn to end.
// A few rounds whatever happens, as a prompt reaches the transcript a moment after its hook.
export const followDecisions = (id, cwd, { every = FOLLOW_MS, settling = SETTLING_ROUNDS } = {}) => {
	if (!placesFile) return Promise.resolve();
	if (following.has(id)) return following.get(id);

	// Whether it settled: nothing left reading, looking or filing
	const follow = (async () => {
		for (let round = 0; round < FOLLOW_ROUNDS; round += 1) {
			const { reading, held, decisions } = await sessionDecisions(id, cwd);

			if (round >= settling && !reading && !held && !decisions.some(decision => decision.looking || decision.filing))
				return true;
			await Bun.sleep(every);
		}

		return false;
	})().finally(() => following.delete(id));

	following.set(id, follow);

	return follow;
};

// The session's Claude waiting on its push for as long as wait runs
export const waitingToPush = async (id, wait) => {
	pushing.set(id, (pushesWaited += 1));
	try {
		return await wait();
	} finally {
		pushing.delete(id);
	}
};

// Before Claude pushes from the session's folder: what the session settled is filed first, with Claude waiting on
// it, so a push never leaves without it. What was filed, as filedSince gives it ([] for nothing): then the stack holds
// amend! commits to read and settle before the push, which would otherwise carry them unfolded.
export const fileBeforePush = async (id, cwd) => {
	const root = await repoRoot(cwd);

	if (!root || !placesFile) return false;

	const before = await headCommit(root);

	await waitingToPush(id, async () => {
		// One under way since the prompt ran without filing; this one files
		await following.get(id);
		await followDecisions(id, cwd, { every: PUSH_POLL_MS, settling: 0 });
	});

	return (await headCommit(root)) === before ? [] : filedSince(root, before);
};

// The person's answer to what filing one asked them: it's offered to its concern again, with the answer
export const answerDecision = async (decisionId, answer) => {
	if (!asking(filing[decisionId])) return false;
	filing = { ...filing, [decisionId]: { ...filing[decisionId], answer, waiting: false, answered: true } };
	await writeJsonFile(filingFile, () => filing);

	return true;
};

// Another session working in the repository: its commits would race a filing, unless it's this one's Claude waiting
// on its push. Any push under way, wherever it goes, or waiting before this session's own: one waiting since after
// waits on this one instead, so two pushing at once don't hold each other.
export const othersWorkIn = (root, sessionId) =>
	pushesUnderWay.size > 0 ||
	[...pushing].some(([other, place]) => other !== sessionId && place < (pushing.get(sessionId) ?? Infinity)) ||
	(!pushing.has(sessionId) &&
		[...allRunning()].some(
			session =>
				session.id !== sessionId &&
				(session.cwd === root || session.cwd?.startsWith(`${root}${path.sep}`)) &&
				statusOf(session.id) === 'working',
		));

// Whether it was held back for another session at work, to file once that one stops
const backfill = async (sessionId, decisions, turns, cwd, root) => {
	const unsettled = decision =>
		!placed[decision.id]?.superseded &&
		(placed[decision.id]?.place === null || placed[decision.id]?.belongs || placed[decision.id]?.overrules);

	if (!decisions.some(decision => decision.kind !== 'deferred' && unsettled(decision))) return false;
	if (filingIn.has(root)) return false;
	if (othersWorkIn(root, sessionId)) return true;
	for (const [key, at] of failedAt) if (/^(file|design):/.test(key) && Date.now() - at > RETRY_MS) failedAt.delete(key);

	const designs = await designsToFile(root, decisions);

	// Into their documents first: one filed there has its place, and isn't filed into a commit as well
	if (designs.length) {
		fileDesigns(root, designs).catch(() => {});

		return false;
	}

	const [concerns, links] = await Promise.all([openConcerns(root), linkedCommits(root)]);
	const groups = await toFile(decisions, turns, { concerns, links, sessionId, cwd, root });

	// Started, not waited on: those being filed say so from now on, and the panel keeps reading until they're done
	if (groups.length && !filingIn.has(root)) fileAll(root, groups).catch(() => {});

	return false;
};

// Each folder's repository, as found within the last minute: a session is read every few seconds while followed
const folderRoots = new Map();
const ROOT_MS = 60 * 1000;
const rootOf = folder => {
	const known = folderRoots.get(folder);

	if (known && Date.now() - known.at < ROOT_MS) return known.root;

	const root = repoRoot(folder).catch(() => null);

	folderRoots.set(folder, { at: Date.now(), root });

	return root;
};

// The repository each turn's work was in: { [turn id]: root }. The one most of its changed files are in; for a turn
// that changed none, the last one before it that did, and before any, the session's own. A session started in one
// repository often works in another, and what it settles there is that one's to record.
export const repositoriesOf = async (turns, cwd) => {
	const repositories = new Map();
	let last = await rootOf(cwd);

	for (const turn of turns) {
		const files = [...new Set(turn.steps.flatMap(editedFiles))].map(file => path.resolve(cwd, file));
		const counted = new Map();

		for (const file of files) {
			const root = await rootOf(path.dirname(file));

			if (root) counted.set(root, (counted.get(root) ?? 0) + 1);
		}

		const [most] = [...counted].toSorted((a, b) => b[1] - a[1]);

		if (most) [last] = most;
		repositories.set(turn.id, last);
	}

	return repositories;
};

// The session's turns worth reading, each with what the person said next (which settles what Claude proposed): not a
// cut-short marker or a keep-warm ping, and the latest only once the session has stopped, when nothing more will
// answer it. A keep-going nudge is paude's, not the person's: it settles nothing about the turn before it, and the
// turn it starts is not read either, since its Asked is not the person's words and what Claude says in it (a guess
// in a review, the nudge's own claim repeated) was found by nobody.
export const turnsToRead = (turns, { running }) => {
	const told = markInterruptions(turns).filter(turn => !turn.interrupted && !KEEP_WARM_PING.test(turn.prompt));
	const read = told.map((turn, index) => ({
		...turn,
		reply:
			told[index + 1]?.summary || isNudge(told[index + 1]?.prompt)
				? undefined
				: told[index + 1]?.asked?.slice(0, REPLY),
	}));
	const settled = running ? read.slice(0, -1) : read;

	return settled.filter(turn => !isNudge(turn.prompt));
};

// The session's turns not read yet, read now, the latest first, waited on until they are or `within` runs out: as Claude
// Code compacts, so what they settled goes into the notes for the summary rather than being missed, and before the
// sweep judges an old session, so it's held for what it left open rather than for turns no one read. The latest turn
// too, which turnsToRead keeps back for the person's answer: as Claude Code compacts the summary comes next, and a turn
// going on from one is read with no answer, so read now it is read as it would be later.
export const readTurnsNow = async (
	id,
	cwd,
	{ within, every = 250, turnsOf = sessionTurns, reader = found },
) => {
	const until = Date.now() + within;
	const turns = turnsToRead(await turnsOf(id, cwd), { running: false });

	reader.describe(turns);
	while (turns.some(turn => reader.describingOf(keyOf(turn))) && Date.now() < until) await Bun.sleep(every);
};

// What the session settled, newest first: [{ id, turnId, at, asked, kind, chose, rejected, because, place, looking,
// dismissed }], whether Haiku is still reading turns or looking for places, how many it hasn't read, and whether filing
// waits on another session.
// Only read starts nothing: no turn read, no place looked for, nothing filed.
export const sessionDecisions = async (id, cwd, { withDismissed = false, onlyRead = false } = {}) => {
	const turns = turnsToRead(await sessionTurns(id, cwd), {
		running: Boolean(runningSession(id)) || statusOf(id) === 'working',
	});

	if (placesFile && !onlyRead) found.describe(turns);

	const decisions = turns.flatMap(turn =>
		(found.descriptionOf(keyOf(turn)) ?? []).map((decision, index) => ({
			id: `${keyOf(turn)}:${index}`,
			turnId: turn.id,
			at: turn.at,
			asked: turn.prompt,
			...decision,
		})),
	);
	const set = new Set(dismissed[id] ?? []);
	const open = decisions.filter(decision => !set.has(decision.id));
	let held = false;

	const repositories = await repositoriesOf(turns, cwd);
	const repositoryOf = decision => repositories.get(decision.turnId) ?? null;

	if (open.length && placesFile && !onlyRead) {
		const byRepository = Map.groupBy(open, repositoryOf);
		const toLook = [];

		for (const [root, inIt] of byRepository) {
			// Without a since, no commits: only the fingerprint is wanted here
			const { fingerprint } = await placesFor(root ?? cwd);
			const unplaced = toLookFor(inIt, fingerprint, open);

			if (unplaced.length) toLook.push([root, unplaced]);
		}
		for (const [root, unplaced] of toLook)
			lookFor(
				unplaced,
				async (since, batch) => {
					const near = root ? batch.flatMap(decision => changedFiles(turns, decision.turnId, { cwd, root })) : [];
					const about = batch
						.map(decision => [decision.chose, decision.rejected, decision.because].filter(Boolean).join(' '))
						.join('\n');

					return placesFor(root ?? cwd, since, { near, about });
				},
				undefined,
				open,
			);
		// Not mid-turn: Claude's own commits move HEAD, and a filing would race them. Nothing is filed while any is
		// still being looked for, as one may yet turn out replaced by another.
		if (!toLook.length && (pushing.has(id) || !['working', 'waiting'].includes(statusOf(id))))
			for (const [root, inIt] of byRepository)
				if (root) held = (await backfill(id, inIt, turns, cwd, root).catch(() => false)) || held;
	}

	return {
		reading: turns.some(turn => found.describingOf(keyOf(turn))),
		// Turns Haiku hasn't read yet: what they settled isn't known, not known to be nothing
		unread: turns.filter(turn => !found.descriptionOf(keyOf(turn))).length,
		held,
		decisions: decisions
			.map(decision => ({
				...decision,
				repository: repositoryOf(decision),
				place: placed[decision.id]?.place ?? null,
				superseded: placed[decision.id]?.superseded ?? null,
				overrules: placed[decision.id]?.overrules ?? null,
				belongs: placed[decision.id]?.belongs ?? null,
				refuted: Boolean(placed[decision.id]?.refuted),
				looking: looking.has(decision.id),
				filed: Boolean(placed[decision.id]?.filed),
				// Being filed, or answered and about to be
				filing: filingNow.has(decision.id) || Boolean(filing[decision.id]?.answered),
				question: asking(filing[decision.id]) ? filing[decision.id].question : null,
				dismissed: set.has(decision.id),
			}))
			// One a later one replaced is that one's history, shown only with those set aside
			.filter(decision => withDismissed || !(decision.dismissed || decision.superseded))
			.reverse(),
	};
};

export const dismissDecision = async (sessionId, decisionId, dismiss = true) => {
	const now = new Set(dismissed[sessionId] ?? []);

	if (dismiss) now.add(decisionId);
	else now.delete(decisionId);
	dismissed = { ...dismissed, [sessionId]: [...now] };
	await writeJsonFile(marksFile, () => dismissed);
};

// What the session's Claude is asked, to write one down where it belongs
export const writeDownPrompt = decision =>
	[
		decision.overrules &&
			`This was settled earlier in the session, and it overrules a claim the design document ${decision.overrules.file} still makes: "${decision.overrules.claim}". Change that claim (and its perspectives) to what was settled, and commit the document with why the design moved. If the claim should hold after all, leave it and say why.`,
		decision.belongs &&
			`This was settled earlier in the session, and it is design intent for what the design document ${decision.belongs} describes, which doesn't claim it yet. Add it there as a claim in the document's own style, with a perspective that checks it and what was rejected where a naive implementer would choose that, and commit the document with why. If it isn't design intent after all, write it into the message of the commit it shaped instead, and say so.`,
		!decision.overrules &&
			!decision.belongs &&
			"This was settled earlier in the session and is not written down anywhere yet. Write it down where it belongs, then say where: in the message of the commit it shaped (folded in with amend! while that commit is unpushed), in CLAUDE.md if it is a standing direction, in the slice's .lld.md if it is design intent, or nowhere if it no longer holds (say why).",
		`${{ decision: 'Decided', direction: 'Direction', deferred: 'Put off', finding: 'Found' }[decision.kind]}: ${decision.chose}`,
		decision.rejected && `Rejected: ${decision.rejected}`,
		decision.because && `Because: ${decision.because}`,
	]
		.filter(Boolean)
		.join('\n');

export { designsToFile, fileAll, fileDesigns, lookFor as lookForPlaces, toLookFor };

// A session being deleted: what was read of its turns, where each thing it settled was looked for, what filing asked
// about them, and what was set aside. Read from its transcript, so before that goes.
export const forgetDecisionsOf = async (id, cwd) => {
	const keys = (await sessionTurns(id, cwd)).map(keyOf);
	const ofSession = decisionId => keys.some(key => decisionId.startsWith(`${key}:`));

	await found.forget(keys);
	if (!placesFile) return;
	placed = Object.fromEntries(Object.entries(placed).filter(([decisionId]) => !ofSession(decisionId)));
	filing = Object.fromEntries(Object.entries(filing).filter(([decisionId]) => !ofSession(decisionId)));
	dismissed = Object.fromEntries(Object.entries(dismissed).filter(([sessionId]) => sessionId !== id));
	await Promise.all([
		writeJsonFile(placesFile, () => placed),
		writeJsonFile(filingFile, () => filing),
		writeJsonFile(marksFile, () => dismissed),
	]);
};
