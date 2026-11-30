import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { launchSettings } from './arcadeSettings';
import { initArcadeMode, setArcadeMode } from './arcadeMode';
import {
	READING,
	adoptArcade,
	arcadeFor,
	arcadeLaunch,
	isArcadeSession,
	beginRepository,
	commitOwned,
	noteTurnEnd,
	acceptTrust,
	adoptedInstructions,
	arcadeInstructions,
	arcadeOf,
	claudeSettings,
	folderName,
	iconState,
	openingPrompt,
	refreshArcade,
	snapshotTurn,
	turnName,
	undoLastTurn,
	workingTitle,
} from './arcade';

describe('turnName', () => {
	test('is the last answer or prompt given, on one line, or "a change"', () => {
		expect(turnName([])).toBe('a change');
		expect(
			turnName([
				{ kind: 'prompt', text: 'make a frog' },
				{ kind: 'text', text: 'done' },
				{ kind: 'answer', text: ' 🐸 A frog\nthat jumps ' },
				{ kind: 'tool', name: 'Edit' },
			]),
		).toBe('🐸 A frog that jumps');
		expect(turnName([{ kind: 'answer', text: 'x'.repeat(100) }]).length).toBe(72);
	});
});

describe('refreshArcade', () => {
	let game;

	beforeEach(async () => {
		game = await mkdtemp(join(tmpdir(), 'refresh-'));
		await writeFile(
			join(game, '.paude-arcade.json'),
			JSON.stringify({ title: 'Moon Rocks', player: 'Ada', reading: 'listening', idea: 'rocks fall' }),
		);
	});
	afterEach(() => rm(game, { recursive: true, force: true }));

	test("writes Claude's rules and permissions from the marker, and a CLAUDE.local.md that imports the rules", async () => {
		expect(await refreshArcade(game)).toBe(true);

		const rules = await readFile(join(game, '.paude-arcade.md'), 'utf8');

		expect(rules).toContain('# Building Moon Rocks together');
		expect(rules).toContain('rocks fall');
		expect(JSON.parse(await readFile(join(game, '.claude', 'settings.json'), 'utf8'))).toEqual(claudeSettings);
		expect(await readFile(join(game, 'CLAUDE.local.md'), 'utf8')).toMatch(/^@\.\/\.paude-arcade\.md\n/);
	});

	test("brings a game from an older scaffold up to the framework's ways, its server starting over on each save, and leaves other dev scripts be", async () => {
		const scripts = async () => JSON.parse(await readFile(join(game, 'package.json'), 'utf8'));

		await writeFile(
			join(game, 'package.json'),
			JSON.stringify({ name: 'moon', scripts: { dev: 'NODE_ENV=development bun --hot server.js' } }),
		);
		await writeFile(join(game, 'CLAUDE.md'), '# Moon\n');
		// Shaped as the scaffold makes a game, which is what upgrade-game writes a webGame entry for
		await writeFile(join(game, 'server.js'), '');
		await refreshArcade(game);
		expect((await scripts()).scripts.dev).toBe('NODE_ENV=development bun --watch server.js');
		expect((await scripts()).webGame).toMatchObject({ title: 'moon', portVia: 'env' });
		expect(await readFile(join(game, 'CLAUDE.md'), 'utf8')).toContain('@vanilla-bean/web-game-framework/GAME_RULES.md');

		await writeFile(join(game, 'package.json'), JSON.stringify({ scripts: { dev: 'vite --port 5000' } }));
		await refreshArcade(game);
		expect((await scripts()).scripts.dev).toBe('vite --port 5000');
	});

	test("replaces a CLAUDE.local.md paude wrote whole, keeps a person's own words under the import, and leaves one that imports already", async () => {
		await writeFile(join(game, 'CLAUDE.local.md'), '# Building Old together\n\nold rules\n');
		await refreshArcade(game);
		expect(await readFile(join(game, 'CLAUDE.local.md'), 'utf8')).not.toContain('old rules');

		await writeFile(join(game, 'CLAUDE.local.md'), 'Ada likes purple.\n');
		await refreshArcade(game);
		expect(await readFile(join(game, 'CLAUDE.local.md'), 'utf8')).toBe('@./.paude-arcade.md\n\nAda likes purple.\n');

		await refreshArcade(game);
		expect(await readFile(join(game, 'CLAUDE.local.md'), 'utf8')).toBe('@./.paude-arcade.md\n\nAda likes purple.\n');
	});

	test('a game past its first commit, with no idea recorded, is told it is under way rather than to brainstorm', async () => {
		await writeFile(
			join(game, '.paude-arcade.json'),
			JSON.stringify({ title: 'Old', player: 'Ada', reading: 'reading' }),
		);
		await refreshArcade(game);
		expect(await readFile(join(game, '.paude-arcade.md'), 'utf8')).toContain('## Finding the idea first');

		const sh = command => Bun.spawnSync(['sh', '-c', command], { cwd: game });

		sh(
			'git init -q && git -c user.name=t -c user.email=t@x commit -q --allow-empty -m scaffold && git -c user.name=t -c user.email=t@x commit -q --allow-empty -m "turn: a frog"',
		);
		await refreshArcade(game);

		const rules = await readFile(join(game, '.paude-arcade.md'), 'utf8');

		expect(rules).toContain('## Already under way');
		expect(rules).not.toContain('Finding the idea first');
	});

	test('an ordinary folder is left alone', async () => {
		const plain = await mkdtemp(join(tmpdir(), 'plain-'));

		expect(await refreshArcade(plain)).toBe(false);
		await rm(plain, { recursive: true, force: true });
	});
});

describe('workingTitle', () => {
	test("is the name, or the idea's first words while there is none, or nothing much", () => {
		expect(workingTitle({ name: ' Moon Rocks ', idea: 'a frog jumps' })).toBe('Moon Rocks');
		expect(workingTitle({ name: '', idea: 'A frog that jumps over logs, and eats flies.' })).toBe('A frog that jumps');
		expect(workingTitle({ name: '', idea: 'Frogs!' })).toBe('Frogs');
		expect(workingTitle({})).toBe('New game');
	});
});

describe('folderName', () => {
	test('is the title as a folder and package name', () => {
		expect(folderName("Ada's Moon Rocks!")).toBe('adas-moon-rocks');
		expect(folderName('   ')).toBe('game');
		expect(folderName('x'.repeat(80)).length).toBeLessThanOrEqual(40);
	});
});

describe('arcadeInstructions', () => {
	test('keeps the idea they started with, and says how to name a game that has no name', () => {
		const text = arcadeInstructions({
			title: 'rocks fall',
			named: false,
			idea: 'rocks fall\nyou dodge',
			player: 'Ada',
			reading: 'reading',
		});

		expect(text).toContain('# Building a game together');
		expect(text).toContain('## The idea they started with\n\nrocks fall\nyou dodge\n');
		expect(text).toContain('harden it');
		expect(text).toContain('`IDEA.md`');
		expect(text).toContain('## It has no name yet');
		expect(text).toContain('.paude-arcade.json');

		const named = arcadeInstructions({ title: 'Moon Rocks', player: 'Ada', reading: 'reading' });

		expect(named).toContain('# Building Moon Rocks together');
		expect(named).not.toContain('idea they started with');
		expect(named).not.toContain('no name yet');
		// Without an idea, the brainstorm: what they love, what they want to do, three ideas, then a name, kept in the marker
		expect(named).toContain('## Finding the idea first');
		expect(named).toContain('"idea" in `.paude-arcade.json`');
		expect(text).not.toContain('Finding the idea first');
	});

	test('names who it is for and how they read, and says nothing of age', () => {
		const text = arcadeInstructions({ title: 'Moon Rocks', player: 'Ada', reading: 'listening' });

		expect(text).toContain('# Building Moon Rocks together');
		expect(text).toContain('with Ada.');
		expect(text).toContain('by ear');
		expect(text).toContain('AskUserQuestion');
		expect(text).toContain('Do not offer "show me"');
		expect(text).toContain('never ask anyone to restart anything');
		expect(text).toContain('find another way to do it within the project and carry on');
		for (const reading of Object.keys(READING))
			expect(arcadeInstructions({ title: 'X', player: '', reading })).not.toMatch(
				/\b(kid|child|grown-up|parent|young)/i,
			);
	});

	test('with a voice that performs, Claude acts through the cues it takes, in the one voice every game shares', () => {
		const plain = arcadeInstructions({ title: 'X', player: 'Ada', reading: 'reading' });
		const voiced = arcadeInstructions({ title: 'X', player: 'Ada', reading: 'reading', performs: true });

		expect(plain).not.toContain('## Your voice');
		expect(voiced).toContain('## Your voice');
		expect(voiced).toContain('[laughs]');
		expect(voiced).toContain('the same one in every game');
		expect(voiced).not.toContain('"character"');
	});

	test('says to look at the page before calling it working, leave the house copy be, and offer what they asked for', () => {
		const text = arcadeInstructions({ title: 'X', player: 'Ada', reading: 'reading' });

		expect(text).toContain('"$PAUDE_LOOK"');
		expect(text).toContain('4100');
		expect(text).toContain("don't run `bun run build`");
		expect(text).toContain("Drop a choice they've passed over twice");
		expect(text).toContain('Never take it for a glitch');
		expect(text).toContain('Every turn ends with that question');
		expect(text).toContain('`pkill -f`');
	});

	test('a project brought in is spoken of as a project, its voice without game noises, and an empty one is begun', () => {
		const text = adoptedInstructions({ title: 'B', player: 'Ada', reading: 'reading', performs: true, empty: true });

		expect(text).toContain('## A new project');
		expect(text).not.toContain('## An existing project');
		expect(text).not.toContain('[laser zap]');
		expect(text).not.toMatch(/changes in the game/);
		expect(text).toContain('"$PAUDE_LOOK"');
		expect(adoptedInstructions({ title: 'B', player: 'Ada', reading: 'reading' })).toContain('## An existing project');
	});

	test('with an ElevenLabs key, Claude can have paude make real sounds for the game', () => {
		const text = arcadeInstructions({ title: 'X', player: 'Ada', reading: 'reading', sounds: true });

		expect(text).toContain('## Sounds for the game');
		expect(text).toContain('"$PAUDE_SOUNDS"');
		expect(text).toContain("import coin from './sounds/coin.mp3'");
		expect(text).toContain('"music"');
		expect(text).toContain('sound.music(name)');
		expect(arcadeInstructions({ title: 'X', player: 'Ada', reading: 'reading' })).not.toContain('PAUDE_SOUNDS');
	});

	test("keeps the game's face, its README's opening and manifest, saying what the game is", () => {
		const text = arcadeInstructions({ title: 'Moon Rocks', player: 'Ada', reading: 'reading' });

		expect(text).toContain("## The game's face");
		expect(text).toContain('first paragraph of `README.md`');
		expect(text).toContain('"description" in `client/manifest.json`');
		expect(arcadeInstructions({ title: 'x', named: false, player: '', reading: 'reading' })).toContain(
			'bunx rename-game',
		);
	});

	test('has a voice for every reading level', () => {
		for (const reading of Object.keys(READING))
			expect(arcadeInstructions({ title: 'X', player: '', reading })).toContain('## How to write');
	});
});

describe('openingPrompt', () => {
	test('asks Claude to open the conversation about the named game', () => {
		expect(openingPrompt({ title: 'Moon Rocks', player: 'Ada' })).toBe(
			'Say hello to Ada. The game is called "Moon Rocks". There is no idea yet: find one together as your rules say, starting by asking what they love, with a few picture choices.',
		);
		expect(openingPrompt({ title: 'Moon Rocks' })).toContain('the person you are building with');
	});

	test('carries the idea in their words, to be hardened and built first, and asks for a name when the game has none', () => {
		const withIdea = openingPrompt({ title: 'Moon Rocks', player: 'Ada', idea: 'rocks fall\n\nyou dodge them' });

		expect(withIdea).toContain(
			'The game is called "Moon Rocks". Their idea, in their words:\n\nrocks fall\n\nyou dodge them\n\nThat is the brief: harden it',
		);
		expect(withIdea).toContain('build what it describes before asking');
		expect(withIdea).not.toContain('Offer a few names');

		const unnamed = openingPrompt({ title: 'rocks fall', named: false, player: 'Ada', idea: 'rocks fall' });

		expect(unnamed).toContain('The game has no name yet.');
		expect(unnamed).toContain('Offer a few names once what they described is built.');
		expect(openingPrompt({ title: 'New game', named: false })).toContain(
			'Find a name together once the idea is clear.',
		);
	});
});

const screenOf = lines => ({
	ended: false,
	typed: [],
	lines,
	mirror: {
		buffer: {
			active: {
				get length() {
					return lines.length;
				},
				getLine: y => ({ translateToString: () => lines[y] }),
			},
		},
	},
	typeIn(data) {
		this.typed.push(data);
	},
});

const TRUST = [
	'Quick safety check: Is this a project you created or one you trust?',
	'❯ No, exit',
	'  Yes, I trust this folder',
	'Enter to confirm · Esc to cancel',
];

describe('acceptTrust', () => {
	test('presses Down until the cursor is on Yes, then Enter', async () => {
		const session = screenOf([...TRUST]);

		// The dialog takes the press on the next look, as the real one does
		session.typeIn = data => {
			session.typed.push(data);
			if (data === '\x1b[B') session.lines.splice(1, 2, '  No, exit', '❯ Yes, I trust this folder');
		};
		expect(await acceptTrust(session, { waitMs: 1000, pollMs: 10 })).toBe(true);
		expect(session.typed).toEqual(['\x1b[B', '\r']);
	});

	test('never presses Enter while the cursor sits on No', async () => {
		const session = screenOf([...TRUST]);

		expect(await acceptTrust(session, { waitMs: 300, pollMs: 10 })).toBe(false);
		expect(session.typed).not.toContain('\r');
		expect(session.typed.length).toBeLessThanOrEqual(6);
	});

	test('types nothing into a session that never asks', async () => {
		const session = screenOf(['❯ ', '  ⏵⏵ accept edits on']);

		expect(await acceptTrust(session, { waitMs: 50, pollMs: 10 })).toBe(false);
		expect(session.typed).toEqual([]);
	});
});

describe('claudeSettings', () => {
	test('lets Claude work and check the game without asking, and refuses what reaches past it', () => {
		expect(claudeSettings.permissions.defaultMode).toBe('auto');
		expect(claudeSettings.permissions.allow).toEqual(
			expect.arrayContaining(['Read', 'Edit', 'Bash(bun *)', 'Bash(curl *)', 'WebFetch']),
		);
		expect(claudeSettings.permissions.allow).not.toContainEqual(expect.stringMatching(/^Bash\(\*|Bash\(rm|Bash\(sudo/));
		expect(claudeSettings.permissions.deny).toEqual(expect.arrayContaining(['Bash(git push*)', 'Bash(sudo *)']));
	});

	test("turns back any permission prompt at once, but lets Claude's questions to the person through", () => {
		const [{ matcher, hooks }] = claudeSettings.hooks.PermissionRequest;
		const answer = JSON.parse(Bun.spawnSync(['sh', '-c', hooks[0].command]).stdout.toString());

		expect(answer.hookSpecificOutput).toMatchObject({
			hookEventName: 'PermissionRequest',
			decision: { behavior: 'deny' },
		});
		for (const tool of ['Bash', 'Write', 'WebFetch', 'mcp__x__y']) expect(new RegExp(matcher).test(tool)).toBe(true);
		for (const tool of ['AskUserQuestion', 'ExitPlanMode']) expect(new RegExp(matcher).test(tool)).toBe(false);
	});
});

const sh = (cwd, command) => Bun.spawnSync(['sh', '-c', command], { cwd }).stdout.toString().trim();

describe('snapshotTurn and undoLastTurn', () => {
	let game;

	beforeEach(async () => {
		game = await mkdtemp(join(tmpdir(), 'arcade-game-'));
		await writeFile(
			join(game, '.paude-arcade.json'),
			JSON.stringify({ title: 'Moon', player: 'Ada', reading: 'learning' }),
		);
		await writeFile(join(game, 'Game.js'), 'export default 1;\n');
		sh(
			game,
			'git init -q && git -c user.name=t -c user.email=t@x commit -q --allow-empty -m start && git add -A && git -c user.name=t -c user.email=t@x commit -q -m scaffold',
		);
	});
	afterEach(() => rm(game, { recursive: true, force: true }));

	test('an ordinary folder is no arcade and gets no snapshot', async () => {
		const plain = await mkdtemp(join(tmpdir(), 'plain-'));

		expect(await arcadeOf(plain)).toBeNull();
		expect(await snapshotTurn('s1', plain)).toBeNull();
		await rm(plain, { recursive: true, force: true });
	});

	test("a turn's changes become one snapshot, and putting it back reverts it as a new commit", async () => {
		expect((await arcadeOf(game)).player).toBe('Ada');
		expect(await snapshotTurn('s1', game)).toBeNull();

		await writeFile(join(game, 'Game.js'), 'export default 2;\n');
		expect(await snapshotTurn('s1', game)).toBe('turn: a change');
		expect(sh(game, 'git log --format=%s -1')).toBe('turn: a change');
		expect(sh(game, 'git status --porcelain')).toBe('');

		expect(await undoLastTurn('s1', game)).toEqual({ undone: 'a change' });
		expect(sh(game, 'cat Game.js')).toBe('export default 1;');
		expect(sh(game, 'git log --format=%s -1')).toBe('Put back: a change');
	});

	test('a turn Claude committed itself is put back whole, all its commits in one', async () => {
		await noteTurnEnd('s2', game);
		await writeFile(join(game, 'Game.js'), 'export default 3;\n');
		sh(game, 'git -c user.name=c -c user.email=c@x commit -qam "game: three"');
		await writeFile(join(game, 'More.js'), 'export default 4;\n');
		sh(game, 'git add -A && git -c user.name=c -c user.email=c@x commit -qm "game: more"');
		expect(await snapshotTurn('s2', game)).toBeNull();
		await noteTurnEnd('s2', game);

		expect(await undoLastTurn('s2', game)).toEqual({ undone: 'game: three' });
		expect(sh(game, 'cat Game.js')).toBe('export default 1;');
		expect(sh(game, 'ls')).not.toContain('More.js');
		expect(sh(game, 'git log --format=%s -1')).toBe('Put back: game: three');
		await expect(undoLastTurn('s2', game)).rejects.toThrow('nothing');
	});

	test('nothing to put back when the newest commit is not a snapshot', async () => {
		await expect(undoLastTurn('s1', game)).rejects.toThrow('nothing');
	});
});

describe('adoptArcade', () => {
	let repo;

	beforeEach(async () => {
		repo = await mkdtemp(join(tmpdir(), 'adopt-'));
		sh(repo, 'git init -q && mkdir .claude');
		await writeFile(
			join(repo, 'package.json'),
			JSON.stringify({ name: 'void-driller', scripts: { dev: 'bun --watch x.js' } }),
		);
		await writeFile(join(repo, '.claude', 'settings.json'), '{"theirs":true}');
		await writeFile(join(repo, 'CLAUDE.local.md'), 'Our own notes.\n');
	});
	afterEach(() => rm(repo, { recursive: true, force: true }));

	test("brings a project in without touching what's its own, and keeps paude's files out of its git status", async () => {
		const marker = await adoptArcade(repo, { player: 'chase', reading: 'reading' });

		expect(marker).toMatchObject({ title: 'void-driller', player: 'chase', adopted: true });
		expect(await readFile(join(repo, '.claude', 'settings.json'), 'utf8')).toBe('{"theirs":true}');
		expect(await readFile(join(repo, 'CLAUDE.local.md'), 'utf8')).toBe('@./.paude-arcade.md\n\nOur own notes.\n');
		expect(await readFile(join(repo, '.git', 'info', 'exclude'), 'utf8')).toContain(
			'/.paude-arcade.json\n/.paude-arcade.md\n/CLAUDE.local.md\n',
		);
		expect(sh(repo, 'git status --porcelain')).not.toContain('paude');
		expect(sh(repo, 'git status --porcelain')).not.toContain('CLAUDE.local.md');

		const rules = await readFile(join(repo, '.paude-arcade.md'), 'utf8');

		expect(rules).toContain('# Working on void-driller together');
		expect(rules).toContain('## It is already running');
		expect(rules).not.toContain('Game.js');
		expect(rules).not.toContain("## The game's face");
	});

	test('a project already in the arcade is left as it is, and how Claude writes must be known', async () => {
		await adoptArcade(repo, { player: 'chase', reading: 'reading' });
		await adoptArcade(repo, { player: 'someone else', reading: 'listening' });

		expect(JSON.parse(await readFile(join(repo, '.paude-arcade.json'), 'utf8')).player).toBe('chase');
		await expect(adoptArcade(await mkdtemp(join(tmpdir(), 'adopt-')), { reading: 'nope' })).rejects.toThrow('Pick how');
	});

	test("its arcade permissions come with paude's launch of Claude, and only for an adopted project", async () => {
		expect(launchSettings(repo)).toBeNull();
		await adoptArcade(repo, { player: 'chase', reading: 'reading' });
		expect(launchSettings(repo)).toBe(claudeSettings);
	});
});

describe("paude's files in a game it made", () => {
	let game;

	beforeEach(async () => {
		game = await mkdtemp(join(tmpdir(), 'untrack-'));
		await writeFile(
			join(game, '.paude-arcade.json'),
			JSON.stringify({ title: 'Old', player: 'Ben', reading: 'reading' }),
		);
		await writeFile(join(game, '.gitignore'), 'node_modules\n');
		sh(game, 'git init -q && mkdir .claude && echo old > .claude/settings.json && echo old > CLAUDE.local.md');
		sh(game, 'git add -A && git -c user.name=t -c user.email=t@t commit -qm scaffold');
	});
	afterEach(() => rm(game, { recursive: true, force: true }));

	test('are taken out of the repository an older scaffold committed them to, in a commit of their own, and stay out', async () => {
		await refreshArcade(game);

		expect(sh(game, 'git ls-files')).not.toContain('.claude/settings.json');
		expect(sh(game, 'git ls-files')).not.toContain('CLAUDE.local.md');
		expect(sh(game, 'git ls-files')).toContain('.paude-arcade.json');
		expect(sh(game, 'git status --porcelain')).toBe('');
		expect(sh(game, 'git log -1 --format=%s')).toBe("paude's session files stay out of the repo");
		expect(await readFile(join(game, '.gitignore'), 'utf8')).toBe('node_modules\n');
		expect(await readFile(join(game, '.git/info/exclude'), 'utf8')).toContain(
			'/.claude/\n/CLAUDE.local.md\n/.paude-arcade.md\n/.paude-speech\n',
		);

		await refreshArcade(game);
		expect(sh(game, 'git rev-list --count HEAD')).toBe('2');
	});
});

describe('arcade as a way of using any session', () => {
	let project;

	beforeEach(async () => {
		project = await mkdtemp(join(tmpdir(), 'session-arcade-'));
		await initArcadeMode(project);
	});
	afterEach(() => rm(project, { recursive: true, force: true }));

	test('a session switched into the arcade in an ordinary project gets its rules and settings at launch', async () => {
		expect(await isArcadeSession('s1', project)).toBe(false);
		expect(await arcadeLaunch('s1', project)).toBeNull();

		await setArcadeMode('s1', { on: true, reading: 'learning' });

		expect(await isArcadeSession('s1', project)).toBe(true);
		expect(await arcadeFor('s1', project)).toMatchObject({ reading: 'learning', session: true });

		const launch = await arcadeLaunch('s1', project);

		expect(launch.settings).toBe(claudeSettings);
		expect(launch.systemPrompt).toContain('AskUserQuestion');
		expect(launch.systemPrompt).toContain('short, common words');
	});

	test("a project with the arcade's marker defaults its sessions to it, and one switched out is told the rules don't apply", async () => {
		await writeFile(
			join(project, '.paude-arcade.json'),
			JSON.stringify({ title: 'Moon', reading: 'reading', adopted: true }),
		);

		expect(await isArcadeSession('s2', project)).toBe(true);
		expect(await arcadeLaunch('s2', project)).toEqual({ settings: claudeSettings });

		await setArcadeMode('s2', { on: false });

		expect(await isArcadeSession('s2', project)).toBe(false);
		expect(await arcadeFor('s2', project)).toBeNull();
		expect((await arcadeLaunch('s2', project)).systemPrompt).toContain('not in the arcade');
		expect(await snapshotTurn('s2', project)).toBeNull();
	});
});

describe('icons', () => {
	let folder;

	beforeEach(async () => (folder = await mkdtemp(join(tmpdir(), 'paude-icon-'))));
	afterEach(() => rm(folder, { recursive: true, force: true }));

	test("a page linking an icon has one, a page without has none yet, and a project with no page isn't asked for one", async () => {
		expect(await iconState(folder)).toEqual({ icon: null });

		await Bun.write(join(folder, 'client/index.html'), '<head><title>Moon</title></head>');
		expect(await iconState(folder)).toEqual({ icon: false, page: 'client/index.html' });

		await Bun.write(
			join(folder, 'client/index.html'),
			'<head><link rel="icon" type="image/svg+xml" href="./favicon.svg" /></head>',
		);
		expect(await iconState(folder)).toEqual({ icon: true, page: 'client/index.html' });

		// The scaffold's stand-in, the game's letter on its color, isn't an icon yet
		await Bun.write(join(folder, 'client/favicon.svg'), '<svg><rect /><text>M</text></svg>');
		expect(await iconState(folder)).toEqual({ icon: false, page: 'client/index.html' });
	});

	test('a game with no icon is told to draw one, and how; one with an icon to keep it matching; no page, nothing', () => {
		const rules = icon => arcadeInstructions({ title: 'Moon', reading: 'reading', icon });

		expect(rules(false)).toContain('It has no icon yet');
		expect(rules(false)).toContain('16 by 16');
		expect(rules(true)).toContain('draw it again to match');
		expect(rules(null)).not.toContain('## Its icon');
	});
});

describe('beginRepository', () => {
	test('a folder in no repository becomes one, its files its first commit and its dependencies ignored; one in a repository is left be', async () => {
		const folder = await mkdtemp(join(tmpdir(), 'unrepo-'));

		await writeFile(join(folder, 'notes.md'), 'hi\n');
		expect(await beginRepository(folder)).toBe(true);
		expect(sh(folder, 'git log --format=%s')).toBe('As it was when it came into the arcade');
		expect(sh(folder, 'git ls-files')).toBe('.gitignore\nnotes.md');
		expect(await beginRepository(folder)).toBe(false);
		await rm(folder, { recursive: true, force: true });
	});
});

describe('who an arcade commit is by', () => {
	const IDENTITY = /^GIT_(AUTHOR|COMMITTER)_(NAME|EMAIL)$|^GIT_CONFIG_(GLOBAL|NOSYSTEM)$|^EMAIL$/;
	let saved;
	let dir;
	let game;

	const byWhom = cwd => sh(cwd, 'git log -1 --format="%an <%ae>, %cn <%ce>"');
	const globalConfig = async text => {
		await writeFile(join(dir, 'gitconfig'), text);
		process.env.GIT_CONFIG_GLOBAL = join(dir, 'gitconfig');
		process.env.GIT_CONFIG_NOSYSTEM = '1';
	};

	beforeEach(async () => {
		saved = Object.fromEntries(Object.entries(process.env).filter(([name]) => IDENTITY.test(name)));
		for (const name of Object.keys(saved)) delete process.env[name];
		dir = await mkdtemp(join(tmpdir(), 'arcade-identity-'));
		game = join(dir, 'game');
		await globalConfig('[user]\n\tname = Ana\n\temail = ana@example.com\n');
		sh(dir, 'mkdir game');
		await writeFile(join(game, '.paude-arcade.json'), JSON.stringify({ title: 'Moon', reading: 'learning' }));
		await writeFile(join(game, 'Game.js'), 'export default 1;\n');
		sh(game, 'git init -q && git add -A && git commit -q -m scaffold');
	});
	afterEach(async () => {
		for (const name of Object.keys(process.env)) if (IDENTITY.test(name)) delete process.env[name];
		Object.assign(process.env, saved);
		await rm(dir, { recursive: true, force: true });
	});

	test("a turn's snapshot and its putting back are the repo's own identity's, as a plain commit there would be", async () => {
		sh(game, 'git config user.name Ben && git config user.email ben@example.com');
		await writeFile(join(game, 'Game.js'), 'export default 2;\n');

		expect(await snapshotTurn('who-1', game)).toBe('turn: a change');
		expect(byWhom(game)).toBe('Ben <ben@example.com>, Ben <ben@example.com>');
		await undoLastTurn('who-1', game);
		expect(byWhom(game)).toBe('Ben <ben@example.com>, Ben <ben@example.com>');
	});

	test("the steward's commit and a folder's first are the person's own, from their git config", async () => {
		await writeFile(join(game, 'README.md'), '# Moon\n');
		expect(await commitOwned(game, ['README.md'], 'steward: a README')).toBe(true);
		expect(byWhom(game)).toBe('Ana <ana@example.com>, Ana <ana@example.com>');

		const folder = join(dir, 'unrepo');

		sh(dir, 'mkdir unrepo');
		expect(await beginRepository(folder)).toBe(true);
		expect(byWhom(folder)).toBe('Ana <ana@example.com>, Ana <ana@example.com>');
	});

	test("paude's name stands in only where git knows no one to commit as", async () => {
		await globalConfig('[user]\n\tuseConfigOnly = true\n');
		await writeFile(join(game, 'Game.js'), 'export default 2;\n');

		expect(await snapshotTurn('who-2', game)).toBe('turn: a change');
		expect(byWhom(game)).toBe('paude <paude@localhost>, paude <paude@localhost>');
	});
});
