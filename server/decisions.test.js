import { mkdir, mkdtemp, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, expect, test } from 'bun:test';

import {
	designsToFile,
	fileDesigns,
	findPrompt,
	initDecisions,
	lookForPlaces,
	othersWorkIn,
	parseFound,
	librariesBeside,
	parsePlaces,
	placePrompt,
	placesFor,
	repositoriesOf,
	rankedDocuments,
	pushEnded,
	pushStarted,
	readBeforeCompacting,
	toLookFor,
	turnsToRead,
	turnText,
	waitingToPush,
	writeDownPrompt,
} from './decisions';
import { nudgeWith } from './keepWarm';

let dir;
let claudeConfig;
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
const git = (...args) =>
	Bun.spawnSync(['git', ...args], { cwd: dir, env })
		.stdout.toString()
		.trim();

beforeEach(async () => {
	dir = await mkdtemp(path.join(os.tmpdir(), 'paude-decisions-'));
	// The person's own CLAUDE.md and skills, here rather than whoever runs the tests
	claudeConfig = process.env.CLAUDE_CONFIG_DIR;
	process.env.CLAUDE_CONFIG_DIR = path.join(dir, '.claude-home');
	await mkdir(path.join(dir, '.claude-home', 'skills', 'commits'), { recursive: true });
	await writeFile(path.join(dir, '.claude-home', 'skills', 'commits', 'SKILL.md'), 'Every commit says why.\n');
	await mkdir(path.join(dir, '.claude-home', 'commands'), { recursive: true });
	await writeFile(path.join(dir, '.claude-home', 'commands', 'review.md'), 'Detect the language first.\n');
	git('init', '-q', '-b', 'main');
	git('config', 'user.name', 'Ana');
	git('config', 'user.email', 'ana@example.com');
	git('config', 'commit.gpgsign', 'false');
});

afterEach(async () => {
	if (claudeConfig === undefined) delete process.env.CLAUDE_CONFIG_DIR;
	else process.env.CLAUDE_CONFIG_DIR = claudeConfig;
	await rm(dir, { recursive: true, force: true });
});

test('a turn reads with how the person steered, what they answered and turned down, and what changed', () => {
	const text = turnText(
		{
			asked: 'lock accounts after failed logins',
			stopped: true,
			steps: [
				{ tool: 'AskUserQuestion', output: 'User has answered: per user, not per session' },
				{ tool: 'Bash', summary: 'drop the sessions table', declined: true },
				{ tool: 'Edit', edits: true, file: 'auth.js' },
			],
			said: 'Locked per user after five tries.',
		},
		0,
	);

	expect(text).toContain('Asked: lock accounts after failed logins');
	expect(text).toContain('The person stopped partway');
	expect(text).toContain('Answered: User has answered: per user, not per session');
	expect(text).toContain('Turned down: Bash drop the sessions table');
	expect(text).toContain('Changed: auth.js');
	expect(turnText({ asked: 'lock', added: ['per user'], steps: [] }, 0)).toContain(
		'The person added while Claude worked: per user',
	);
	expect(findPrompt([])).toContain('"X should do Y" settles that X does Y');
	expect(findPrompt([])).toContain('how work happens, never a direction');
});

test("a turn going on from a summary isn't read as the person's words, nor answers the turn before it", () => {
	const turns = turnsToRead(
		[
			{ id: 't1', prompt: 'lock accounts', asked: 'lock accounts', steps: [] },
			{ id: 't2', prompt: 'This session is being continued', asked: 'Earlier, we chose X', summary: true, steps: [] },
		],
		{ running: false },
	);

	expect(turns[0].reply).toBeUndefined();
	expect(turnText(turns[1], 1)).not.toContain('chose X');
	expect(turnText(turns[1], 1)).toContain("nothing here is the person's words");
});

test("a keep-going nudge isn't the person agreeing to what the turn before it proposed, and the turn it starts isn't read at all", () => {
	const turns = turnsToRead(
		[
			{ id: 't1', prompt: 'lock accounts', asked: 'lock accounts', steps: [] },
			{ id: 't2', prompt: nudgeWith('Do item 6.').slice(0, 200), asked: nudgeWith('Do item 6.'), steps: [] },
			{ id: 't3', prompt: 'and log each try', asked: 'and log each try', steps: [] },
		],
		{ running: false },
	);

	expect(turns.map(turn => turn.id)).toEqual(['t1', 't3']);
	expect(turns[0].reply).toBeUndefined();
	// The latest turn is still the one left unread while the session runs, nudge or not
	expect(
		turnsToRead(
			[
				{ id: 't1', prompt: 'lock accounts', asked: 'lock accounts', steps: [] },
				{ id: 't2', prompt: nudgeWith('Do item 6.').slice(0, 200), asked: nudgeWith('Do item 6.'), steps: [] },
			],
			{ running: true },
		).map(turn => turn.id),
	).toEqual(['t1']);
});

test('what Haiku found keeps only the four kinds, each with what was chosen or found', () => {
	expect(
		parseFound(
			'Here: {"1": [], "2": [{"kind": "decision", "chose": " per user ", "rejected": "per session", "because": "a new session would reset it"}, {"kind": "musing", "chose": "x"}, {"kind": "direction", "chose": ""}, {"kind": "finding", "chose": "Jest workers leak memory", "rejected": "", "because": "RSS grew per worker"}, {"kind": "finding", "chose": "the title is cached for 30 seconds", "rejected": "", "because": ""}], "3": "none"}',
		),
	).toEqual({
		1: [],
		2: [
			{ kind: 'decision', chose: 'per user', rejected: 'per session', because: 'a new session would reset it' },
			{ kind: 'finding', chose: 'Jest workers leak memory', rejected: '', because: 'RSS grew per worker' },
		],
	});
	// A finding with nothing that showed it is a guess, left out however it was written up
	expect(findPrompt([])).toContain('A finding with nothing that showed it is a guess');
	expect(findPrompt([])).toContain('- finding: something found out about how things are');
	expect(findPrompt([])).toContain('not what Claude quotes or reports from elsewhere');
	expect(findPrompt([])).toContain("nor how Claude's own tools behaved");
	// The state of the moment and one-off actions are left out, as is the same thing said twice
	expect(findPrompt([])).toContain('Not the state of the moment, however it was checked: tests passing');
	expect(findPrompt([])).toContain('Not a one-off action or the order of the work');
	expect(findPrompt([])).toContain('Not plans for things outside the work');
	expect(findPrompt([])).toContain('never the same thing again in other words');
});

test('the design documents most about what the decisions say come first, then those nearest what they changed', () => {
	const texts = {
		'api/api.lld.md': 'Requests retry twice.',
		'components/Button/Button.lld.md': 'A press is the release.',
		'components/Tooltip/Tooltip.lld.md': 'An unknown position throws.',
		'lld/component.lld.md': 'build() runs in the constructor, before the options are set.',
	};
	const documents = Object.keys(texts);

	// A base class's decision, though its turn changed a Tooltip
	expect(
		rankedDocuments(documents, {
			texts,
			near: ['components/Tooltip/Tooltip.js'],
			about: 'Leave build() in the base constructor, before subclass fields exist',
		})[0],
	).toBe('lld/component.lld.md');
	expect(rankedDocuments(documents, { texts, near: ['components/Tooltip/Tooltip.js', 'components/index.js'] })).toEqual(
		['components/Tooltip/Tooltip.lld.md', 'components/Button/Button.lld.md', 'api/api.lld.md', 'lld/component.lld.md'],
	);
	expect(rankedDocuments(documents)).toEqual(documents);
});

test('a place is only one of those given', () => {
	const names = new Set(['382a290', 'CLAUDE.md']);

	expect(parsePlaces('{"1": "382a290", "2": "somewhere.md", "3": null}', names)).toEqual({
		1: '382a290',
		2: null,
		3: null,
	});
	expect(parsePlaces('no idea', names)).toBeNull();
});

test("a design document's claim is overruled, or one belongs in it, only when it's one of those given", () => {
	const names = new Set(['382a290', 'CLAUDE.md', 'auth/auth.lld.md']);
	const reply = JSON.stringify({
		1: { overrules: 'auth/auth.lld.md', claim: ' Failed attempts are tracked per session. ' },
		2: { overrules: 'other.lld.md', claim: 'Tokens never expire.' },
		3: { overrules: 'CLAUDE.md', claim: 'Commit often.' },
		4: { overrules: 'auth/auth.lld.md', claim: '' },
		5: { belongs: 'auth/auth.lld.md' },
		6: { belongs: 'CLAUDE.md' },
	});

	expect(parsePlaces(reply, names)).toEqual({
		1: { overrules: { file: 'auth/auth.lld.md', claim: 'Failed attempts are tracked per session.' } },
		2: null,
		3: null,
		4: null,
		5: { belongs: 'auth/auth.lld.md' },
		6: null,
	});
});

test('an overruled claim is kept with the decision, and looked at again once the documents change', async () => {
	await initDecisions(dir);

	const decisions = [{ id: 't3:0', chose: 'per user', rejected: 'per session' }];
	const places = {
		fingerprint: 'a',
		names: new Set(['auth/auth.lld.md']),
		text: 'Failed attempts are tracked per session.',
	};
	const ask = async () =>
		'{"1": {"overrules": "auth/auth.lld.md", "claim": "Failed attempts are tracked per session."}}';

	await lookForPlaces(decisions, async () => places, ask);
	expect(toLookFor(decisions, 'a')).toEqual([]);
	expect(toLookFor(decisions, 'b').map(decision => decision.id)).toEqual(['t3:0']);

	const prompt = writeDownPrompt({
		kind: 'decision',
		chose: 'per user',
		overrules: { file: 'auth/auth.lld.md', claim: 'Failed attempts are tracked per session.' },
	});

	expect(prompt).toContain('overrules a claim the design document auth/auth.lld.md still makes: "Failed attempts');
	expect(prompt).not.toContain('is not written down anywhere yet');

	const adding = writeDownPrompt({ kind: 'decision', chose: 'per user', belongs: 'auth/auth.lld.md' });

	expect(adding).toContain('design intent for what the design document auth/auth.lld.md describes');
	expect(adding).toContain('with a perspective that checks it');
	expect(adding).not.toContain('is not written down anywhere yet');
});

test('the places are the commits since, the instruction files and the design documents', async () => {
	await writeFile(path.join(dir, 'old.txt'), 'old\n');
	git('add', '-A');
	git('commit', '-q', '-m', 'before', '--date', '2020-01-01T00:00:00Z');
	Bun.spawnSync(['git', 'commit', '-q', '--amend', '--no-edit', '--reset-author'], {
		cwd: dir,
		env: { ...env, GIT_COMMITTER_DATE: '2020-01-01T00:00:00Z' },
	});
	await writeFile(path.join(dir, 'CLAUDE.md'), 'Commits carry their reasoning.\n');
	await writeFile(path.join(dir, 'auth.lld.md'), '# Auth\n- locks per user\n');
	git('add', '-A');
	git('commit', '-q', '-m', 'lock per user', '-m', 'Chose per user over per session.');

	const places = await placesFor(dir, '2024-01-01T00:00:00Z');
	const lockCommit = git('rev-parse', '--short', 'HEAD');

	expect(places.names.has(lockCommit)).toBe(true);
	expect(places.names.has('CLAUDE.md')).toBe(true);
	expect(places.names.has('auth.lld.md')).toBe(true);
	expect(places.text).toContain('Chose per user over per session.');
	expect(places.text).not.toContain('before');
	expect(places.text).toContain('== CLAUDE.md\nCommits carry their reasoning.');
	expect(places.text).toContain('- locks per user');
	expect(places.text).toContain('Every commit says why.');
	expect(places.names.has(path.join(dir, '.claude-home', 'skills', 'commits', 'SKILL.md'))).toBe(true);
	// The person's commands too: a standing direction is as often written there
	expect(places.text).toContain('Detect the language first.');

	git('commit', '-q', '--allow-empty', '-m', 'later');
	// Oldest first: what records a decision is usually made soon after it
	expect((await placesFor(dir, '2024-01-01T00:00:00Z')).text).toMatch(/per session\.[\s\S]*later/);

	const before = places.fingerprint;

	await writeFile(path.join(dir, 'CLAUDE.md'), 'Commits carry their reasoning. And more.\n');
	expect((await placesFor(dir, '2024-01-01T00:00:00Z')).fingerprint).not.toBe(before);
});

test('a place found stays found; nowhere is looked into again once the places change', async () => {
	await initDecisions(dir);

	const decisions = [
		{ id: 't1:0', chose: 'per user' },
		{ id: 't2:0', chose: 'five tries' },
	];
	const places = { fingerprint: 'a', names: new Set(['382a290']), text: 'commit 382a290\nper user' };
	const asked = [];

	await lookForPlaces(
		decisions,
		async () => places,
		async prompt => {
			asked.push(prompt);

			return '{"1": "382a290", "2": null}';
		},
	);
	expect(asked[0]).toContain('1. per user');
	expect(toLookFor(decisions, 'a')).toEqual([]);
	expect(toLookFor(decisions, 'b').map(decision => decision.id)).toEqual(['t2:0']);
});

test('each batch is looked for in the places since its earliest', async () => {
	await initDecisions(dir);

	const asked = [];

	await lookForPlaces(
		[
			{ id: 't2:0', at: '2026-10-02T00:00:00.000Z', chose: 'five tries' },
			{ id: 't1:0', at: '2026-10-01T00:00:00.000Z', chose: 'per user' },
		],
		async since => {
			asked.push(since);

			return { fingerprint: 'a', names: new Set(), text: '' };
		},
		async () => '{"1": null, "2": null}',
	);
	expect(asked).toEqual(['2026-10-01T00:00:00.000Z']);
});

test('writing one down asks for its place, and says what was rejected and why', () => {
	const prompt = writeDownPrompt({ kind: 'decision', chose: 'per user', rejected: 'per session', because: 'resets' });

	expect(prompt).toContain('Decided: per user\nRejected: per session\nBecause: resets');
	expect(prompt).toContain('amend!');
});

test("filing waits out any session's push, wherever it goes, until its call or turn is over", () => {
	expect(othersWorkIn('/repo', 'filing')).toBe(false);

	pushStarted('elsewhere', 'call');
	expect(othersWorkIn('/repo', 'filing')).toBe(true);
	pushEnded('elsewhere', 'another call');
	expect(othersWorkIn('/repo', 'filing')).toBe(true);
	pushEnded('elsewhere', 'call');
	expect(othersWorkIn('/repo', 'filing')).toBe(false);

	pushStarted('elsewhere', 'call');
	pushEnded('elsewhere');
	expect(othersWorkIn('/repo', 'filing')).toBe(false);
});

test("filing waits out another session's push waiting to go, and the first to wait isn't held by one after", async () => {
	const { promise: firstGoes, resolve: firstPushes } = Promise.withResolvers();
	const { promise: secondGoes, resolve: secondPushes } = Promise.withResolvers();
	const first = waitingToPush('first', async () => {
		expect(othersWorkIn('/repo', 'filing')).toBe(true);
		expect(othersWorkIn('/repo', 'first')).toBe(false);
		await firstGoes;
	});
	const second = waitingToPush('second', async () => {
		expect(othersWorkIn('/repo', 'first')).toBe(false);
		expect(othersWorkIn('/repo', 'second')).toBe(true);
		await secondGoes;
	});

	firstPushes();
	await first;
	expect(othersWorkIn('/repo', 'second')).toBe(false);
	expect(othersWorkIn('/repo', 'filing')).toBe(true);
	secondPushes();
	await second;
	expect(othersWorkIn('/repo', 'filing')).toBe(false);
});

test('one belonging in a design document is filed there once the code holds it; one it does not is refuted', async () => {
	await initDecisions(dir);
	await writeFile(path.join(dir, 'a.lld.md'), '# A\n- one\n');

	const decisions = [
		{ id: 't4:0', kind: 'decision', chose: 'two' },
		{ id: 't5:0', kind: 'decision', chose: 'three' },
	];
	const places = { fingerprint: 'a', names: new Set(['a.lld.md']), text: '# A\n- one' };

	await lookForPlaces(
		decisions,
		async () => places,
		async () => '{"1": {"belongs": "a.lld.md"}, "2": {"belongs": "a.lld.md"}}',
	);
	expect((await designsToFile(dir, decisions)).map(decision => decision.id)).toEqual(['t4:0', 't5:0']);

	const asked = [];
	const ask = async prompt => {
		const chose = prompt.includes('Settled: two') ? 'two' : 'three';

		asked.push(chose);

		return JSON.stringify({ document: `# A\n- one\n- ${chose}\n`, message: `a: ${chose}` });
	};
	const outcome = passed => ({ passed, failed: 0, pending: 0, indirect: 0, shallow: 0 });
	const run = async (root, file, [, drafted]) => [outcome(1), outcome(drafted.includes('two') ? 2 : 1)];
	const filed = [];

	await fileDesigns(dir, await designsToFile(dir, decisions), {
		ask,
		run,
		file: async (...args) => filed.push(args[3]),
	});
	expect(asked).toEqual(['two', 'three']);
	expect(filed).toEqual(['a: two']);
	// Neither is tried again: one is in its document, the other is what the code doesn't do
	expect(await designsToFile(dir, decisions)).toEqual([]);
	expect(toLookFor(decisions, 'a')).toEqual([]);
});

test('one the code does not hold is tried again once the document or its code changes, not whenever HEAD moves', async () => {
	await initDecisions(dir);
	await writeFile(path.join(dir, 'a.lld.md'), '# A\n> ./a.js\n- one\n');
	await writeFile(path.join(dir, 'a.js'), 'export default 1;\n');

	const decisions = [{ id: 't7:0', kind: 'decision', chose: 'two' }];
	const places = fingerprint => async () => ({ fingerprint, names: new Set(['a.lld.md']), text: '# A' });
	const belongs = async () => '{"1": {"belongs": "a.lld.md"}}';
	const outcome = passed => ({ passed, failed: 0, pending: 0, indirect: 0, shallow: 0 });
	const tried = async () => {
		let asked = false;

		await fileDesigns(dir, await designsToFile(dir, decisions), {
			ask: async () => {
				asked = true;

				return '{"document": "# A\\n> ./a.js\\n- one\\n- two\\n", "message": "a: two"}';
			},
			run: async () => [outcome(1), { ...outcome(1), failed: 1 }],
		});

		return asked;
	};

	await lookForPlaces(decisions, places('a'), belongs);
	expect(await tried()).toBe(true);
	await lookForPlaces(decisions, places('b'), belongs);
	expect(await tried()).toBe(false);
	await writeFile(path.join(dir, 'a.js'), 'export default 2;\n');
	expect(await tried()).toBe(true);
});

test('what was found out never goes into a design document, whatever looking answers', async () => {
	await initDecisions(dir);

	const decisions = [
		{ id: 't8:0', kind: 'finding', chose: 'Unknown positions are dropped silently' },
		{ id: 't8:1', kind: 'decision', chose: 'An unknown position falls back to top' },
	];

	await lookForPlaces(
		decisions,
		async () => ({ fingerprint: 'a', names: new Set(['a.lld.md']), text: '# A' }),
		async () => '{"1": {"belongs": "a.lld.md"}, "2": {"belongs": "a.lld.md"}}',
	);
	expect((await designsToFile(dir, decisions)).map(decision => decision.id)).toEqual(['t8:1']);
});

test("one being looked for again isn't filed until the look settles where it goes", async () => {
	await initDecisions(dir);

	const decisions = [{ id: 't6:0', kind: 'decision', chose: 'two' }];
	const places = fingerprint => async () => ({ fingerprint, names: new Set(['a.lld.md']), text: '# A' });
	const { promise: answered, resolve: answer } = Promise.withResolvers();

	await lookForPlaces(decisions, places('a'), async () => '{"1": {"belongs": "a.lld.md"}}');
	expect(await designsToFile(dir, decisions)).toHaveLength(1);

	const lookingAgain = lookForPlaces(decisions, places('b'), () => answered);

	expect(await designsToFile(dir, decisions)).toEqual([]);
	answer('{"1": {"belongs": "a.lld.md"}}');
	await lookingAgain;
	expect(await designsToFile(dir, decisions)).toHaveLength(1);
});

test('a later item replaces one only when it is in range and settled after it', () => {
	const names = new Set(['382a290']);

	expect(
		parsePlaces('{"1": {"superseded": "L2"}, "2": {"superseded": "L9"}, "3": {"superseded": 1}}', names, 2),
	).toEqual({ 1: { superseded: 1 }, 2: null, 3: null });
	expect(placePrompt([{ chose: 'per session' }], '', [{ chose: 'per user' }])).toContain(
		'Settled later in the same conversation:\nL1. per user',
	);
	expect(placePrompt([{ chose: 'per session' }], '')).not.toContain('Settled later');
});

test("a library's design document takes only a rule of the library, never a project's fact or a found place", () => {
	const library = '/projects/lib/components/Button/Button.lld.md';
	const names = new Set(['382a290', library]);
	const reply = JSON.stringify({
		1: { belongs: library, rule: ' A success-green button is its success intent. ' },
		2: { belongs: library },
		3: library,
		4: { overrules: library, claim: 'Buttons carry a background.' },
	});

	expect(parsePlaces(reply, names)).toEqual({
		1: { belongs: library, rule: 'A success-green button is its success intent.' },
		2: null,
		3: null,
		4: null,
	});
});

test('one a later item replaced is never looked for again nor filed; a later item settled before it replaces nothing', async () => {
	await initDecisions(dir);

	const all = [
		{ id: 't1:0', at: '2026-10-01T00:00:00.000Z', kind: 'decision', chose: 'lines go to the reactor' },
		{ id: 't2:0', at: '2026-10-02T00:00:00.000Z', kind: 'decision', chose: 'lines tap the conduit' },
	];
	const places = { fingerprint: 'a', names: new Set(), text: '' };
	const asked = [];

	await lookForPlaces(
		all,
		async () => places,
		async prompt => {
			asked.push(prompt);

			// Haiku names t2 as replaced by itself: ignored
			return '{"1": {"superseded": "L1"}, "2": {"superseded": "L1"}}';
		},
		all,
	);
	expect(asked[0]).toContain('L1. lines tap the conduit');
	expect(toLookFor(all, 'b', all).map(decision => decision.id)).toEqual(['t2:0']);
	expect(await designsToFile(dir, all)).toEqual([]);
});

test('one found nowhere is looked for again once the conversation settles more after it', async () => {
	await initDecisions(dir);

	const first = { id: 't1:0', at: '2026-10-01T00:00:00.000Z', kind: 'decision', chose: 'per session' };
	const later = { id: 't2:0', at: '2026-10-02T00:00:00.000Z', kind: 'decision', chose: 'per user' };

	await lookForPlaces(
		[first],
		async () => ({ fingerprint: 'a', names: new Set(), text: '' }),
		async () => '{"1": null}',
		[first],
	);
	expect(toLookFor([first], 'a', [first])).toEqual([]);
	expect(toLookFor([first], 'a', [first, later]).map(decision => decision.id)).toEqual(['t1:0']);
});

test('a design document one belongs in survives a look that comes back empty', async () => {
	await initDecisions(dir);
	await writeFile(path.join(dir, 'a.lld.md'), '# A\n- one\n');

	const decisions = [{ id: 't9:0', kind: 'decision', chose: 'two' }];
	const places = fingerprint => async () => ({ fingerprint, names: new Set(['a.lld.md']), text: '# A' });

	await lookForPlaces(decisions, places('a'), async () => '{"1": {"belongs": "a.lld.md"}}');
	await lookForPlaces(decisions, places('b'), async () => '{"1": null}');
	expect((await designsToFile(dir, decisions)).map(decision => decision.id)).toEqual(['t9:0']);
});

test("each turn's work is in the repository most of its changed files are in, else the last one before it", async () => {
	const other = path.join(dir, 'other');

	await mkdir(other);
	Bun.spawnSync(['git', 'init', '-q', other], { env });

	const turn = (id, ...files) => ({ id, steps: files.map(file => ({ tool: 'Edit', edits: true, file })) });
	const repositories = await repositoriesOf(
		[
			turn('t1'),
			turn('t2', path.join(other, 'a.js'), path.join(other, 'b.js'), 'here.js'),
			turn('t3'),
			turn('t4', 'here.js'),
		],
		dir,
	);
	const real = async folder => (await Bun.$`realpath ${folder}`.text()).trim();

	expect(repositories.get('t1')).toBe(await real(dir));
	expect(repositories.get('t2')).toBe(await real(other));
	expect(repositories.get('t3')).toBe(await real(other));
	expect(repositories.get('t4')).toBe(await real(dir));
});

test("a library checked out beside the project offers its design documents; its installed copy doesn't", async () => {
	const app = path.join(dir, 'app');
	const library = path.join(dir, 'lib');
	const unrelated = path.join(dir, 'unrelated');

	for (const [folder, pkg] of [
		[app, { name: 'app', dependencies: { '@x/lib': '1' } }],
		[library, { name: '@x/lib' }],
		[unrelated, { name: 'unrelated' }],
	]) {
		await mkdir(folder);
		Bun.spawnSync(['git', 'init', '-q', folder], { env });
		await writeFile(path.join(folder, 'package.json'), JSON.stringify(pkg));
		await writeFile(path.join(folder, 'thing.lld.md'), '# Thing\n');
		Bun.spawnSync(['git', 'add', '-A'], { cwd: folder, env });
	}
	await mkdir(path.join(app, 'node_modules', '@x', 'lib'), { recursive: true });
	await writeFile(path.join(app, 'node_modules', '@x', 'lib', 'thing.lld.md'), '# Installed\n');

	expect(await librariesBeside(app)).toEqual([path.join(library, 'thing.lld.md')]);
});

test("a rule for a library's design document is filed in the library's own checkout", async () => {
	await initDecisions(dir);

	const library = path.join(dir, 'lib');

	await mkdir(library);
	Bun.spawnSync(['git', 'init', '-q', library], { env });
	await writeFile(path.join(library, 'button.lld.md'), '# Button\n- one\n');

	const document = path.join(library, 'button.lld.md');
	const decisions = [{ id: 't10:0', kind: 'decision', chose: "land-ledger's green buttons use intent success" }];

	await lookForPlaces(
		decisions,
		async () => ({ fingerprint: 'a', names: new Set([document]), text: '' }),
		async () => JSON.stringify({ 1: { belongs: document, rule: 'A success-green button is its success intent.' } }),
	);

	const asked = [];
	const ran = [];
	const filed = [];
	const outcome = passed => ({ passed, failed: 0, pending: 0, indirect: 0, shallow: 0 });

	await fileDesigns(dir, await designsToFile(dir, decisions), {
		ask: async prompt => {
			asked.push(prompt);

			return JSON.stringify({ document: '# Button\n- one\n- success intent\n', message: 'button: success' });
		},
		run: async (root, file) => {
			ran.push([root, file]);

			return [outcome(1), outcome(2)];
		},
		file: async (root, file) => filed.push([root, file]),
	});
	expect(asked[0]).toContain('Settled: A success-green button is its success intent.');
	expect(asked[0]).toContain(
		"Shown in a project that uses this code, whose name stays out of the claim: land-ledger's",
	);
	const realLibrary = (await Bun.$`realpath ${library}`.text()).trim();

	expect(ran).toEqual([[realLibrary, 'button.lld.md']]);
	expect(filed).toEqual([[realLibrary, 'button.lld.md']]);
	expect(await designsToFile(dir, decisions)).toEqual([]);
});

test('as Claude compacts, the turns not read yet are read, the latest too, and waited on only as long as there is', async () => {
	const turns = [
		{ id: 't1', prompt: 'fix the build', asked: 'fix the build', at: '1' },
		{ id: 't2', prompt: 'use per-user counts', asked: 'use per-user counts', at: '2' },
	];
	const reading = new Set();
	const asked = [];
	const reader = {
		describe: items => {
			asked.push(...items.map(turn => turn.id));
			items.forEach(turn => reading.add(turn.id));
			setTimeout(() => reading.clear(), 30);
		},
		describingOf: key => reading.has(key),
	};
	const start = Date.now();

	await readBeforeCompacting('s', '/work', { within: 5000, every: 5, turnsOf: async () => turns, reader });
	// The latest turn, which a running session's reading keeps back for the person's answer, is read too
	expect(asked).toEqual(['t1', 't2']);
	expect(Date.now() - start).toBeLessThan(1000);

	const stuck = { describe: () => {}, describingOf: () => true };
	const stuckStart = Date.now();

	await readBeforeCompacting('s', '/work', { within: 60, every: 5, turnsOf: async () => turns, reader: stuck });
	expect(Date.now() - stuckStart).toBeGreaterThanOrEqual(60);
	expect(Date.now() - stuckStart).toBeLessThan(1000);
});
