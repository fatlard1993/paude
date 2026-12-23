import { expect, test } from 'bun:test';

import {
	checkPips,
	doing,
	flyoutOf,
	latestSaid,
	fuelGauges,
	machineLight,
	madeOf,
	screenOf,
	shipReadouts,
	signalOf,
	warmthGauge,
	handoffsOf,
	launchOf,
	statusLight,
	tankGauges,
} from './flyout';

test("a session's card says how much of its context is left, as Claude's status line counts it", () => {
	const session = {
		key: 'here/a',
		id: 'a',
		status: 'ready',
		project: 'paude',
		engine: { name: 'dellbook' },
		context: { tokens: 385_176, window: 1_000_000, fill: 0.385176 },
	};
	const ship = { checkoutOf: () => null, walkers: new Map(), projectHues: new Map() };
	const { instruments } = flyoutOf({ kind: 'worker', worker: { session } }, ship);
	const gauge = instruments.find(part => part && part.key === 'context');

	expect(gauge.words).toBe('61% left of 1M');
	expect(gauge.fill).toBe(1 - 0.385176);
	expect(gauge.tone).toBe('');
});

test("a session's context gauge turns to a warning at the line where its grey's skull swells, which it marks", () => {
	const ship = { checkoutOf: () => null, walkers: new Map(), projectHues: new Map() };
	const gaugeAt = fill => {
		const session = {
			status: 'ready',
			project: 'paude',
			engine: { name: 'dellbook' },
			context: { tokens: fill * 200_000, window: 200_000, fill },
		};

		return flyoutOf({ kind: 'worker', worker: { session } }, ship).instruments.find(part => part?.key === 'context');
	};

	expect(gaugeAt(0.74).tone).toBe('');
	expect(gaugeAt(0.8).tone).toBe('warn');
	expect(gaugeAt(0.8).line).toBe(0.25);
	expect(gaugeAt(0.8).words).toEndWith(', getting full');
});

test("a session's card counts down how long its context stays cached, as its grey dozes, and says when it went cold", () => {
	const ship = { checkoutOf: () => null, walkers: new Map(), projectHues: new Map(), time: 100 };
	const cacheOf = (cache, worker = {}) => {
		const session = {
			key: 'here/a',
			id: 'a',
			status: 'ready',
			project: 'paude',
			engine: { name: 'dellbook' },
			context: { tokens: 150_000, window: 1_000_000, fill: 0.15, warm: cache.left > 0, cache },
		};
		const { instruments } = flyoutOf({ kind: 'worker', worker: { session, ...worker } }, ship);

		return instruments.find(part => part?.key === 'cache');
	};
	const HOUR = 3_600_000;

	// Read 60 seconds ago with 24 minutes left: 23 now
	const warm = cacheOf({ left: 24 * 60_000, life: HOUR, ago: 0 }, { cacheAt: 40 });

	expect(warm.words).toBe('warm: 23m of 1h left');
	// Drained from where it is now, through what's left of its hour
	expect(warm.drain).toEqual({ life: HOUR, spent: 37 * 60_000 });
	expect(warm.fill).toBeCloseTo(23 / 60);
	expect(cacheOf({ left: 30_000, life: HOUR, ago: 0 }, { cacheAt: 100 }).words).toBe('warm: under 1m of 1h left');

	const cold = cacheOf({ left: 0, life: 5 * 60_000, ago: 9 * 60_000 }, { cacheAt: 40 });

	expect(cold.words).toBe('cold 10m: next turn re-caches 150k');
	expect([cold.fill, cold.tone, cold.drain]).toEqual([0, 'cold', undefined]);
	expect(cacheOf({}).words).toBe('gone cold: its next turn costs more');
});

test("a session's todos are a pip each: done, the one under way, and those still to do", () => {
	const ship = { checkoutOf: () => null, walkers: new Map(), projectHues: new Map() };
	const session = {
		status: 'working',
		project: 'paude',
		engine: { name: 'dellbook' },
		todos: [
			{ status: 'completed', text: 'Read it' },
			{ status: 'in_progress', text: 'Build it' },
			{ status: 'pending', text: 'Test it' },
		],
	};
	const todos = flyoutOf({ kind: 'worker', worker: { session } }, ship).instruments.find(part => part?.key === 'todos');

	expect(todos.pips).toEqual(['done', 'now', '']);
	expect(todos.words).toBe('1 of 3 done · now Build it');
});

test("a session's light: at work, asking, held by a limit, ready, or stopped", () => {
	expect(statusLight({ status: 'working', limit: {} })).toBe('working');
	expect(statusLight({ status: 'waiting' })).toBe('needs');
	expect(statusLight({ status: 'ready', limit: { resetAt: 1 } })).toBe('limit');
	expect(statusLight({ status: 'ready' })).toBe('ready');
	expect(statusLight({ status: 'stopped', limit: {} })).toBe('stopped');
});

test("a project's rack lists what each of its sessions runs under its name, or just the one's when it's alone", () => {
	const ship = { checkoutOf: () => null, walkers: new Map(), projectHues: new Map() };
	const worker = (title, processes) => ({ session: { title, project: 'paude', processes, services: [] } });
	const one = flyoutOf({ kind: 'processes', worker: worker('Build', [{ command: 'vite', cpuSeconds: 3 }]) }, ship);
	const many = flyoutOf(
		{
			kind: 'processes',
			workers: [worker('Build', [{ command: 'vite', cpuSeconds: 3 }]), worker('Tests', [{ command: 'bun test' }])],
		},
		ship,
	);

	expect(one.title).toBe('Build: processes');
	expect(one.rows.filter(Boolean).map(([key]) => key)).toEqual(['vite']);
	expect(many.title).toBe('paude: processes');
	expect(many.rows.filter(Boolean).map(([key, value]) => (key === 'session' ? value : key))).toEqual([
		'Build',
		'vite',
		'Tests',
		'bun test',
	]);
	expect(many.hint).toContain('pick a session');
});

test('a session that ended its turn with work left in the background is waiting on it, not ready', () => {
	expect(doing({ status: 'ready' })).toBe(doing({ status: 'ready', background: [] }));
	expect(doing({ status: 'ready', background: [{ what: 'Run the tests' }] })).toBe(
		'waiting on one thing in the background',
	);
	expect(doing({ status: 'ready', background: [{}, {}] })).toBe('waiting on 2 things in the background');
});

test("a tank's gauges are its account's limits, each lit by what's left of it, warning when low and alarmed when spent", () => {
	const engines = [{ name: 'dellbook' }];
	const usage = {
		ago: 60_000,
		session: { percent: 85, resetsAt: '2026-12-20T15:00:00Z' },
		week: { percent: 30, resetsAt: '2026-12-24T15:00:00Z' },
		models: [{ name: 'Opus', percent: 10 }],
	};
	const [session, week, opus] = tankGauges({ engines, usage, empty: false });

	expect(session.key).toBe('5 hours');
	expect(session.fill).toBeCloseTo(0.15);
	expect(session.tone).toBe('warn');
	expect(session.words).toStartWith('85% used, 15% left, resets ');
	expect([week.fill, week.tone]).toEqual([0.7, '']);
	expect([opus.key, opus.words]).toEqual(['Opus week', '10% used, 90% left']);
	expect(tankGauges({ engines, usage, empty: true }).every(({ tone }) => tone === 'alarm')).toBe(true);
});

test("a tank without the account's limits is gauged by its estimate, or striped as not known", () => {
	const engines = [{ name: 'dellbook' }];
	const [estimated] = tankGauges({ engines, level: 0.6, capacityAgo: 3_600_000 });
	const [unmeasured] = tankGauges({ engines, level: null });
	const [older] = tankGauges({ engines, unknown: true });

	expect([estimated.fill, estimated.tone]).toEqual([0.6, '']);
	expect(estimated.words).toBe('about 60% left, against the tank measured 1h 0m ago');
	expect(unmeasured.tone).toBe('unknown');
	expect(older.tone).toBe('unknown');
	expect(older.words).toContain('dellbook');
});

test("with more than one tank, each gauge names its tank's plan", () => {
	const tank = plan => ({ plan, engines: [], level: 0.5, capacityAgo: 0 });

	expect(fuelGauges([tank('Max')]).map(({ key }) => key)).toEqual(['fuel']);
	expect(fuelGauges([tank('Max'), tank('Pro')]).map(({ key }) => key)).toEqual(['fuel (Max)', 'fuel (Pro)']);
});

test("the bridge's readouts count what's at work, what needs you and the commits to push", () => {
	const ship = {
		sessions: [
			{ key: 'a', status: 'working' },
			{ key: 'b', status: 'working' },
			{ key: 'c', status: 'stopped' },
		],
		read: new Map(),
		cargo: [{ unpushed: 2 }, { unpushed: 0 }, { unpushed: 3 }],
	};
	const readouts = Object.fromEntries(shipReadouts(ship).map(({ key, value, tone }) => [key, [value, tone]]));

	expect(readouts).toEqual({
		working: [2, 'busy'],
		'needs you': [0, ''],
		'to push': [5, 'busy'],
	});
});

test("a pull request's checks are a pip each, failing first, then running, then passing", () => {
	expect(checkPips({ passing: 2, failing: 1, pending: 1 })).toEqual(['fail', 'now', 'done', 'done']);
	expect(checkPips({ passing: 40, failing: 0, pending: 0 })).toHaveLength(24);
});

test("a connection's signal: four bars for a quick answer, fewer the slower it is, none for no answer", () => {
	expect([10, 80, 200, 500, 2000, null].map(signalOf)).toEqual([4, 3, 2, 1, 1, 0]);
});

test("a system's card draws its uses minute by minute when its paude counts them, and says them in words when not", () => {
	const ship = { looking: 'all' };
	const system = { key: 'reactor', about: 'shell commands', users: [], uses: 3, failures: 1, engines: [] };
	const counted = flyoutOf(
		{ kind: 'system', room: { name: 'reactor' }, system: { ...system, minutes: [0, 1, 2] } },
		ship,
	);
	const older = flyoutOf({ kind: 'system', room: { name: 'reactor' }, system: { ...system, minutes: null } }, ship);
	const keys = card => card.rows.filter(Boolean).map(([key]) => key);

	expect(counted.instruments[0]).toEqual({
		key: 'lately',
		spark: [0, 1, 2],
		tone: 'warn',
		words: '3 uses in the last ten minutes, 1 failed',
	});
	expect(keys(counted)).not.toContain('lately');
	expect(older.instruments.filter(Boolean)).toEqual([]);
	expect(keys(older)).toEqual(['now', 'lately', 'failed']);
});

test('a system nobody has used lately says so once, not as a count of nothing each way', () => {
	const system = { key: 'reactor', about: 'shell commands', users: [], uses: 0, failures: 0, minutes: [0, 0, 0] };
	const engines = [
		{ name: 'here', uses: 0 },
		{ name: 'there', uses: 0 },
	];
	const card = flyoutOf(
		{ kind: 'system', room: { name: 'reactor' }, system: { ...system, engines } },
		{ looking: 'all' },
	);

	expect(card.rows).toEqual([['now', 'not used in the last ten minutes']]);
	expect(card.instruments).toBeUndefined();
});

test("a room's card says what pressing it does until something has been pressed for its card, then leaves it unsaid", () => {
	const hintOf = ship => flyoutOf({ kind: 'system', room: { name: 'reactor' } }, ship).hint;

	expect(hintOf({ looking: 'all' })).toBe('Press for its card');
	expect(hintOf({ looking: 'reactor' })).toBe("Press again for the ship's card");
	expect(hintOf({ looking: 'all', pressTaught: true })).toBeUndefined();
	expect(
		flyoutOf({ kind: 'bay', bay: { name: 'p', sessions: [], engines: [] } }, { looking: 'all', pressTaught: true })
			.hint,
	).toBe('Right-click or hold for orders');
});

test("a project's card counts its sessions, files changed and commits to push across its checkouts", () => {
	const bay = {
		name: 'shop',
		sessions: ['here/a', 'here/b'],
		engines: [{ key: 'here', name: 'dellbook' }],
		character: { language: 'js', files: 120 },
	};
	// Its project's checkouts among the ship's, not another project's
	const cargo = [
		{ project: 'shop', changed: 3, unpushed: 1 },
		{ project: 'shop', changed: 1, unpushed: 0 },
		{ project: 'demo', changed: 9, unpushed: 9 },
	];
	const card = flyoutOf({ kind: 'bay', bay }, { looking: 'all', cargo });

	expect(card.readouts.map(({ key, value }) => [key, value])).toEqual([
		['sessions', 2],
		['changed', 4],
		['to push', 1],
	]);
	expect(card.subtitle).toBe('written in JavaScript · 120 files');
});

test("a machine's card links its greys and its pods, and its engines only when there's more than one", () => {
	const session = { key: 'here/a', title: 'Fix it', project: 'shop', status: 'working', engine: { key: 'here' } };
	const bay = { name: 'shop', sessions: ['here/a'], engines: [{ key: 'here', name: 'dellbook' }] };
	const cargo = [{ key: 'here:/w/shop', project: 'shop', branch: 'main', changed: 1, unpushed: 0 }];
	const ship = { looking: 'all', cargo, workers: new Map([['here/a', { session }]]) };
	const keys = card => card.links.map(({ key }) => key);

	expect(keys(flyoutOf({ kind: 'bay', bay }, { ...ship, engines: [{ key: 'here' }] }))).toEqual([
		'worker:here/a',
		'cargo:here:/w/shop',
	]);
	const card = flyoutOf({ kind: 'bay', bay }, { ...ship, engines: [{ key: 'here' }, { key: 'there' }] });

	expect(keys(card)).toEqual(['worker:here/a', 'cargo:here:/w/shop', 'engine:here']);
	expect(card.links[1].about).toStartWith('The main pod: ');
});

test("an engine's card links the machines of the projects it runs sessions for", () => {
	const ship = {
		looking: 'all',
		sessions: [],
		bays: [
			{ name: 'shop', sessions: ['here/a'] },
			{ name: 'demo', sessions: ['there/b'] },
		],
	};

	expect(flyoutOf({ kind: 'engine', engine: { key: 'here', name: 'dellbook' } }, ship).links).toMatchObject([
		{ key: 'bay:shop', glyph: 'machine', label: 'shop' },
	]);
});

test("a project's machine runs by its sessions: at work, asking, waiting, or nobody at it", () => {
	expect(machineLight([{ status: 'ready' }, { status: 'working' }, { status: 'waiting' }])).toBe('working');
	expect(machineLight([{ status: 'ready' }, { status: 'waiting' }])).toBe('needs');
	expect(machineLight([{ status: 'stopped' }, { status: 'ready' }])).toBe('ready');
	expect(machineLight([{ status: 'stopped' }])).toBe('idle');
	expect(machineLight([])).toBe('idle');
});

test("what a project's made of: a segment per folder as wide as its share of the files, in its language's color", () => {
	const made = madeOf([
		{ name: 'client', files: 60, language: 'js' },
		{ name: 'server', files: 20, language: 'js' },
		{ name: 'docs', files: 10, language: 'docs' },
		{ name: 'scripts', files: 5, language: 'shell' },
		{ name: '', files: 5, language: 'data' },
	]);

	expect(made.stack.map(({ share }) => share)).toEqual([0.6, 0.2, 0.1, 0.05, 0.05]);
	expect(made.stack[0].color).toBe(made.stack[1].color);
	expect(made.stack[0].color).not.toBe(made.stack[2].color);
	expect(made.stack[4].label).toBe('the rest: 5 files, data');
	expect(made.words).toBe('client 60% · server 20% · docs 10% and 1 more');
});

test("a terminal's card shows the prompt it answered, the end of its reply without markdown's marks, and what it's at", () => {
	const reply = {
		prompt: 'Add a --metric flag',
		at: 1,
		text: '## Done\n\nOne\n\n- **two**\n- `three`\nfour\nfive\nsix',
		cut: false,
	};
	const shown = screenOf({ status: 'working', tool: null, reply });

	expect(shown.lines).toEqual(['- two', '- three', 'four', 'five', 'six']);
	expect(shown.earlier).toBe(true);
	expect(shown.prompt).toBe('Add a --metric flag');
	expect(shown.now).toBe('thinking');
	expect(screenOf({ status: 'ready', reply: { ...reply, text: 'Short' } })).toMatchObject({
		lines: ['Short'],
		earlier: false,
		now: null,
	});
	expect(screenOf({ status: 'ready', reply: null })).toBe(null);
});

test("a terminal's card shows its latest prompt, and the last reply only when that answers it", () => {
	const reply = { prompt: 'Add a --metric flag', at: 100, text: 'Added.' };
	const asked = { text: 'Now document it', at: 200 };
	const working = screenOf({ status: 'working', tool: null, reply, prompt: asked });

	expect(working).toMatchObject({ prompt: 'Now document it', lines: [], at: null, now: 'thinking' });

	const answered = screenOf({ status: 'ready', reply: { ...reply, at: 300 }, prompt: asked });

	expect(answered).toMatchObject({ prompt: 'Now document it', lines: ['Added.'], at: 300 });
	// Since paude restarted, only the reply's own prompt is known
	expect(screenOf({ status: 'ready', reply })).toMatchObject({ prompt: 'Add a --metric flag', lines: ['Added.'] });
	expect(screenOf({ status: 'ready', prompt: asked })).toMatchObject({ prompt: 'Now document it', lines: [] });
});

test("a QA bench's card has a pip for each session's verdict, and counts them in words", () => {
	const sessions = [
		{ title: 'A', tested: { state: 'failing', said: 'failed' } },
		{ title: 'B', tested: { state: 'stale', said: 'changed since' } },
		{ title: 'C', tested: { state: 'current', said: 'tested' } },
		{ title: 'D' },
	];
	const [verdicts] = flyoutOf({ kind: 'inspection', bay: { name: 'shop' }, sessions }, {}).instruments;

	expect(verdicts.pips).toEqual(['fail', 'stale', 'done', '']);
	expect(verdicts.words).toBe('1 failing · 1 changed since tested · 1 tested');
	expect(flyoutOf({ kind: 'inspection', bay: { name: 'shop' }, sessions: [] }, {}).instruments[0]).toBeFalsy();
});

test("a machine's card lights by its sessions, red while a usage limit holds them, and counts those running", () => {
	const ship = {
		looking: 'all',
		sessions: [
			{ key: 'here/a', status: 'working' },
			{ key: 'here/b', status: 'ready' },
			{ key: 'here/d', status: 'stopped' },
			{ key: 'there/c', status: 'working' },
		],
	};
	const engine = { key: 'here', name: 'dellbook', detail: '2 running' };
	const card = flyoutOf({ kind: 'engine', engine }, ship);

	expect(card.light).toBe('working');
	expect(card.readouts.map(({ key, value }) => [key, value])).toEqual([
		['running', 2],
		['working', 1],
	]);
	// Its count is the readout's, so it isn't said again over it unless it can't be counted
	expect(card.subtitle).toBeUndefined();
	expect(flyoutOf({ kind: 'engine', engine: { ...engine, quiet: true, detail: 'out of reach' } }, ship).subtitle).toBe(
		'out of reach',
	);
	expect(flyoutOf({ kind: 'engine', engine: { ...engine, limit: { sessions: 2 } } }, ship).light).toBe('limit');
});

test('someone aboard is drawn in their suit in their own color, a subagent as its small grey, a monitor as itself', () => {
	const person = flyoutOf({ kind: 'person', person: { name: 'Sam', role: 'guest', sessions: ['a'], hue: 120 } }, {});
	const session = { title: 'Build', hue: 40, status: 'waiting' };

	expect(person.sprite.name).toBe('suit');
	expect(person.subtitle).toBe('guest');
	expect(flyoutOf({ kind: 'subagent', session, task: 'Find callers' }, {}).sprite.name).toBe('smallGreyWork');
	expect(flyoutOf({ kind: 'watcher', session }, {})).toMatchObject({ sprite: { name: 'watcher' }, light: 'needs' });
});

test('the resting sessions in the lounge stand in its crew, each lit as it is', () => {
	const workers = new Map([
		['here/a', { session: { key: 'here/a', status: 'stopped' } }],
		['here/b', { session: { key: 'here/b', status: 'ready' } }],
	]);
	const card = flyoutOf({ kind: 'lounge', room: { sessions: ['here/a', 'here/b', 'here/gone'] } }, { workers });

	expect(card.crew.map(({ session, light }) => [session.key, light])).toEqual([
		['here/a', 'stopped'],
		['here/b', 'ready'],
	]);
	expect(card.readouts[0].value).toBe(3);

	const empty = flyoutOf({ kind: 'lounge', room: { sessions: [] } }, { workers });

	expect(empty.readouts).toEqual([]);
	expect(empty.rows).toEqual([['now', 'nobody resting']]);
});

test("the chat's card names each line's writer in their color, Claude's set apart, and counts the open comments", () => {
	const ship = { people: new Map([['sam', { name: 'sam', hue: 200, sessions: [] }]]) };
	const session = {
		id: 's',
		title: 'trail-notes',
		talk: {
			open: 2,
			lately: [
				{ author: 'sam', text: 'can it say km?', toClaude: true, ago: 60_000 },
				{ author: 'Claude', text: 'It can now.', fromClaude: true, ago: 30_000 },
			],
		},
	};

	const card = flyoutOf({ kind: 'talk', session }, ship);

	expect(card.subtitle).toBe('2 open comments');
	expect(card.chat).toEqual([
		{ who: 'sam', text: 'can it say km?', fromClaude: false, toClaude: true, hue: 200 },
		{ who: 'Claude', text: 'It can now.', fromClaude: true, toClaude: false, hue: null },
	]);
});

test("a card about a project's thing wears the project's color and icon, and says which project it is", () => {
	const ship = {
		projectHues: new Map([['trail-notes', 200]]),
		bays: [{ name: 'trail-notes', icon: '/api/projects/trail-notes/icon' }],
	};
	const session = { key: 's', project: 'trail-notes', title: 'Kilometres', status: 'working' };
	const card = flyoutOf({ kind: 'subagent', session, task: { description: 'Find callers' } }, ship);

	expect(card).toMatchObject({ project: 'trail-notes', hue: 200, projectIcon: '/api/projects/trail-notes/icon' });
	expect(flyoutOf({ kind: 'crew', crew: { busy: [], lately: {} } }, ship).project).toBeUndefined();
});

test("someone aboard's card has the sessions they're in as a crew, and the last thing they said, in whichever", () => {
	const quiet = { key: 'a', project: 'shop', title: 'Cart total', status: 'working' };
	const talked = {
		key: 'b',
		project: 'trail-notes',
		title: 'Kilometres',
		status: 'ready',
		talk: {
			lately: [
				{ author: 'Sam', text: 'older', ago: 90_000 },
				{ author: 'Claude', text: 'not theirs', ago: 10_000, fromClaude: true },
				{ author: 'Sam', text: 'Can the summary drop the .0?', ago: 20_000, toClaude: true },
			],
		},
	};
	const ship = {
		workers: new Map([
			['a', { session: quiet }],
			['b', { session: talked }],
		]),
		projectHues: new Map([['shop', 30]]),
	};
	const card = flyoutOf(
		{ kind: 'person', person: { name: 'Sam', role: 'comment', sessions: ['a', 'b'], hue: 200 } },
		ship,
	);

	expect(card.crew.map(({ session, hue }) => [session.key, hue])).toEqual([
		['a', 30],
		['b', null],
	]);
	expect(card.chat).toEqual([
		{ who: 'Sam', text: 'Can the summary drop the .0?', hue: 200, toClaude: true, fromClaude: false },
	]);
	expect(card.hint).toBe('Press for the chat they spoke in last');
	expect(latestSaid([quiet, talked], 'Sam').session).toBe(talked);
	expect(latestSaid([quiet], 'Sam')).toBe(null);
});

test('a prompt nothing has answered yet says on the glass where its session stands, rather than leaving it blank', () => {
	const prompt = { text: 'Fix the saveHike race', at: 1000 };

	expect(screenOf({ status: 'waiting', prompt })).toMatchObject({
		prompt: 'Fix the saveHike race',
		now: 'waiting for you',
	});
	expect(screenOf({ status: 'ready', prompt })).toMatchObject({ now: 'ready for a prompt' });
	// Answered, the answer is what's there
	expect(screenOf({ status: 'ready', prompt, reply: { text: 'Fixed.', at: 2000 } })).toMatchObject({
		lines: ['Fixed.'],
		now: null,
	});
});

test("a session kept warm has a gauge of what's left of its hours, run down since they were read, low in amber", () => {
	const ship = { time: 100 };
	const worker = {
		warmAt: 40,
		session: { keeping: 'going', warmth: { life: 12 * 3_600_000, left: 3 * 3_600_000 + 60_000 } },
	};
	const gauge = warmthGauge(worker, ship);

	expect(gauge).toMatchObject({ key: 'keeps going', tone: 'cool', words: '3h of 12h left, from the last prompt' });
	expect(gauge.fill).toBeCloseTo(0.25, 3);
	expect(gauge.drain).toEqual({ life: 12 * 3_600_000, spent: 9 * 3_600_000 });
	expect(
		warmthGauge({ ...worker, session: { ...worker.session, warmth: { life: 10, left: 1 } } }, { time: 40 }).tone,
	).toBe('warn');
	expect(warmthGauge({ session: {} }, ship)).toBe(null);
});

test("a kept-going session whose reply its keeper is reading says so, not that it's waiting", () => {
	expect(doing({ status: 'ready', reading: { kind: 'going', ago: 2000 } })).toBe(
		'paude reading its reply to send it on',
	);
	expect(doing({ status: 'waiting', reading: { kind: 'fabled', ago: 2000 } })).toBe('its monitor reading its reply');
	expect(doing({ status: 'working', tool: null, reading: { kind: 'going', ago: 0 } })).toBe('thinking');
});

test('a room says what it holds now, with what it is for under its name', () => {
	const ship = {
		looking: 'all',
		cargo: [
			{ project: 'a', changed: 2, unpushed: 1 },
			{ project: 'b', changed: 0, unpushed: 3 },
		],
		haulers: [{ gone: false }, { gone: true }],
		deliveries: [{ project: 'a', pullRequest: { number: 7 } }],
	};
	const hold = flyoutOf({ kind: 'hold', room: { name: 'hold' } }, ship);
	const hangar = flyoutOf({ kind: 'hangar', room: { name: 'shipping' } }, ship);

	expect(hold.subtitle).toBe('a pod for each repository with work not pushed');
	expect(hold.readouts.map(({ key, value }) => [key, value])).toEqual([
		['repos', 2],
		['changed', 2],
		['to push', 4],
	]);
	expect(hangar.rows).toEqual([
		['now', 'a push leaving'],
		['for review', 'a #7'],
	]);
});

test("a session's card names its machine only on a ship with more than one", () => {
	const session = { title: 'T', project: 'app', engine: { name: 'laptop' }, status: 'ready' };
	const card = engines =>
		flyoutOf(
			{ kind: 'worker', worker: { session } },
			{ engines, checkoutOf: () => null, walkers: new Map(), projectHues: new Map(), time: 0 },
		);

	expect(card([{}]).subtitle).toBe('app');
	expect(card([{}, {}]).subtitle).toBe('app on laptop');
});

test("an unmeasured tank says what's been burned and how fast, and why it isn't known as a hover", () => {
	const [gauge] = tankGauges({ level: null, burned: 1_200_000, rate: 4000, engines: [] });

	expect(gauge.tone).toBe('unknown');
	expect(gauge.words).toBe('1.2M burned in 5h · 4k a minute');
	expect(gauge.about).toMatch(/measured the first time a usage limit is hit/);
});

test("a tank's card says its burn once: on the gauge while its size isn't known, in rows once it is", () => {
	const rows = tank =>
		flyoutOf({ kind: 'fuel', tank: { burned: 1_200_000, rate: 4000, engines: [], ...tank } }, {})
			.rows.filter(Boolean)
			.map(([key]) => key);

	expect(rows({ level: null })).toEqual([]);
	expect(rows({ level: 0.5, capacityAgo: 0 })).toEqual(['burned', 'burning']);
});

test("a project's card names the machines it's on only when there's more than one", () => {
	const on = engines =>
		flyoutOf({ kind: 'bay', bay: { name: 'p', sessions: [], engines } }, { looking: 'all' }).rows.find(
			row => row && row[0] === 'on',
		);

	expect(on([{ key: 'here', name: 'workbench' }])).toBeUndefined();
	expect(
		on([
			{ key: 'here', name: 'workbench' },
			{ key: 'there', name: 'laptop' },
		])[1],
	).toBe('workbench (0), laptop (0)');
});

test("a project's age is told in days once it's past two of them", () => {
	const bay = since =>
		flyoutOf(
			{ kind: 'bay', bay: { name: 'p', sessions: [], engines: [], character: { since, commits: 3 } } },
			{
				cargo: [],
				workers: new Map(),
			},
		);

	expect(bay(Date.now() - 10 * 86_400_000).subtitle).toBe('3 commits in 10 days');
	expect(bay(Date.now() - 3 * 3_600_000).subtitle).toBe('3 commits in 3h 0m');
});

test("a session's card says which others are changing the files it's changing, as a glance does", () => {
	const other = { key: 'here/b', title: 'Fix tests', engine: { key: 'here' } };
	const session = {
		key: 'here/a',
		status: 'working',
		project: 'paude',
		engine: { key: 'here', name: 'dellbook' },
		clashes: [{ with: 'b', files: ['src/a.js', 'src/b.js', 'src/c.js'] }],
	};
	const ship = {
		checkoutOf: () => null,
		walkers: new Map(),
		projectHues: new Map(),
		workers: new Map([['here/b', { session: other }]]),
	};
	const card = flyoutOf({ kind: 'worker', worker: { session } }, ship);

	expect(card.rows.find(row => row && row[0] === 'glaring at')[1]).toBe('Fix tests, both changing src/a.js and 2 more');
	expect(card.glance).toContain('glaring at');
	// Told of each other a while ago: working it out
	const talking = flyoutOf(
		{
			kind: 'worker',
			worker: { session: { ...session, clashes: [{ ...session.clashes[0], toldAt: Date.now() - 60_000 }] } },
		},
		ship,
	);

	expect(talking.rows.find(row => row && row[0] === 'working it out with')[1]).toBe(
		'Fix tests, both changing src/a.js and 2 more',
	);
	expect(talking.glance).toContain('working it out with');
});

test('the spark between two glaring greys says what it is: the two sessions, and the files both are changing', () => {
	const one = { key: 'here/a', title: 'Cart total', status: 'working', engine: { key: 'here' } };
	const other = { key: 'here/b', title: 'Spring sightings', status: 'ready', engine: { key: 'here' } };
	const card = flyoutOf(
		{ kind: 'clash', one: { session: one }, other: { session: other }, files: ['src/format.js'], state: 'glaring' },
		{ projectHues: new Map() },
	);

	expect(card.title).toBe('Glaring over src/format.js');
	expect(card.subtitle).toBe('Cart total and Spring sightings are both changing it');
	expect(card.crew.map(({ session }) => session.key)).toEqual(['here/a', 'here/b']);
	expect(card.hint).toContain('commits');
	// More than one file: each named
	const two = flyoutOf(
		{ kind: 'clash', one: { session: one }, other: { session: other }, files: ['a.js', 'b.js'], state: 'glaring' },
		{ projectHues: new Map() },
	);

	expect(two.title).toBe('Glaring over 2 files');
	expect(two.rows).toContainEqual(['files', 'a.js, b.js']);
	// Told: working it out; then, lasting or asking, stuck and yours to settle
	const as = state =>
		flyoutOf(
			{ kind: 'clash', one: { session: one }, other: { session: other }, files: ['a.js'], state },
			{ projectHues: new Map() },
		);

	expect(as('talking').title).toBe('Working it out over a.js');
	expect(as('talking').light).toBe('working');
	expect(as('stuck').title).toBe('Stuck over a.js');
	expect(as('stuck').light).toBe('alarm');
	expect(as('stuck').hint).toContain('yours to settle');
});

test("a pod's card says its branch and how long its oldest work has waited to ship", () => {
	const checkout = {
		project: 'p',
		branch: 'main',
		root: '/w/p',
		changed: 1,
		unpushed: 0,
		since: Date.now() - 3 * 86_400_000,
	};
	const card = flyoutOf({ kind: 'cargo', checkout }, { projectHues: new Map() });

	expect(card.subtitle).toBe('main · waiting 3 days');
});

test("a pod's card shows the sessions working in its checkout, whose work it carries", () => {
	const session = (id, checkout) => ({ key: `here/${id}`, status: 'ready', checkout, engine: { key: 'here' } });
	const workers = new Map([session('a', '/w/p'), session('b', '/w/q')].map(each => [each.key, { session: each }]));
	const checkout = {
		key: 'here:/w/p',
		project: 'p',
		root: '/w/p',
		engine: 'here',
		engineName: 'dellbook',
		changed: 1,
		unpushed: 0,
	};
	const ship = { projectHues: new Map([['p', 120]]), workers, engines: [{ key: 'here', name: 'dellbook', hue: 30 }] };
	const card = flyoutOf({ kind: 'cargo', checkout }, ship);

	// Its greys drawn, then the machine of its project and the engine it's on, each to go to
	expect(card.links.map(({ key }) => key)).toEqual(['worker:here/a', 'bay:p', 'engine:here']);
	expect(card.links[0].portrait.key).toBe('here/a');
	expect(card.links[1]).toMatchObject({ glyph: 'machine', hue: 120, label: 'p' });
	expect(card.links[2]).toMatchObject({ glyph: 'engine', hue: 30, label: 'dellbook' });
});

test("a session's card links its pod, drawn, and its project's machine and its engine", () => {
	const session = {
		key: 'here/a',
		title: 'Fix it',
		status: 'working',
		project: 'p',
		checkout: '/w/p',
		engine: { key: 'here', name: 'dellbook' },
	};
	const pod = { key: 'here:/w/p', project: 'p', root: '/w/p', changed: 2, unpushed: 1, trunk: true };
	const ship = {
		checkoutOf: () => pod,
		podOf: () => pod,
		drawPod: () => {},
		walkers: new Map(),
		projectHues: new Map([['p', 120]]),
		workers: new Map([[session.key, { session }]]),
		engines: [{ key: 'here', name: 'dellbook', hue: 30 }],
	};
	const card = flyoutOf({ kind: 'worker', worker: { session } }, ship);

	expect(card.links.map(({ key }) => key)).toEqual(['cargo:here:/w/p', 'bay:p', 'engine:here']);
	expect(card.links[0].picture.paint).toBeFunction();
	// Shipped, no pod: the machine and the engine still
	const shipped = flyoutOf({ kind: 'worker', worker: { session } }, { ...ship, podOf: () => undefined });

	expect(shipped.links.map(({ key }) => key)).toEqual(['bay:p', 'engine:here']);
});

test("a pod's launch is a lamp for each step between it and leaving, and the words say the next one", () => {
	const launch = (checkout, sessions = []) => launchOf({ changed: 0, unpushed: 0, ...checkout }, sessions);
	const tested = state => [{ tested: { state } }];
	const lamps = ({ steps }) => steps.map(({ label, state }) => `${label}:${state}`);

	// Loose files on the trunk, never tested
	expect(lamps(launch({ changed: 3, trunk: true }))).toEqual(['commit:todo', 'test:wait', 'push:wait']);
	expect(launch({ changed: 3, trunk: true })).toMatchObject({ words: '3 steps to go: commit 3 files', next: 'commit' });
	expect(launch({ trunk: true }, tested('current'))).toMatchObject({ words: 'clear to launch', next: null });
	// Committed, tests failing
	expect(launch({ unpushed: 2, trunk: true }, tested('failing'))).toMatchObject({
		words: '2 steps to go: fix the failing tests',
		tone: 'alarm',
	});
	// Committed and tested, off the trunk with no pull request yet
	expect(lamps(launch({ unpushed: 2 }, tested('current')))).toEqual([
		'commit:done',
		'test:done',
		'push:todo',
		'review:wait',
	]);
	expect(launch({ unpushed: 2 }, tested('current')).words).toBe('2 steps to go: push 2 commits');
	// Its pull request's checks running
	const open = { pullRequest: { checks: { passing: 1, failing: 0, pending: 2 } } };

	expect(launch({ unpushed: 1, ...open }, tested('current')).steps.at(-1).state).toBe('now');
});

test("a pod's card weighs what it would ship in lines, and lists its crates and sheets", () => {
	const checkout = {
		key: 'here:/w/p',
		project: 'p',
		root: '/w/p',
		changed: 3,
		unpushed: 1,
		weight: { added: 120, removed: 40 },
		commits: [{ short: 'abc1234', subject: 'Add the thing' }],
		files: [
			{ path: 'src/a.js', status: 'modified', added: 10, removed: 2 },
			{ path: 'src/b.js', status: 'untracked' },
		],
	};
	const card = flyoutOf({ kind: 'cargo', checkout }, { projectHues: new Map() });

	expect(card.instruments.find(part => part?.key === 'weight').words).toBe('+120 −40 lines');
	expect(card.manifest).toEqual([
		{ kind: 'crate', text: 'Add the thing', detail: 'abc1234' },
		{ kind: 'sheet', text: 'src/a.js', detail: '+10 −2', tone: '' },
		{ kind: 'sheet', text: 'src/b.js', detail: 'new', tone: '' },
		{ kind: 'sheet', text: 'and 1 more', detail: '' },
	]);
});

test('a pod no session works in can be handed to a new one: to review and push it, finish it, or revert it, the job written out for it', () => {
	const jobs = checkout => handoffsOf({ branch: 'fix-login', changed: 0, unpushed: 0, ...checkout });
	const keys = checkout => jobs(checkout).map(({ key }) => key);

	// Loose files: all three
	expect(keys({ changed: 3 })).toEqual(['review', 'finish', 'revert']);
	// Only commits waiting: nothing loose to finish
	expect(keys({ unpushed: 2 })).toEqual(['review', 'revert']);

	const [review, finish, revert] = jobs({ changed: 3, unpushed: 1 });

	expect(review.prompt).toContain('3 changed files not committed and 1 commit not pushed on fix-login');
	expect(review.prompt).toContain('push');
	expect(finish.prompt).toContain('finish');
	// Undoing work is the one that waits for a yes
	expect(revert.danger).toBe(true);
	expect(revert.prompt).toContain('wait for my yes');
});

test("a session's card shows its pod's launch lamps, so what it has left to ship is read from either", () => {
	const session = {
		key: 'here/a',
		status: 'working',
		project: 'p',
		checkout: '/w/p',
		engine: { key: 'here', name: 'here' },
	};
	const pod = { key: 'here:/w/p', project: 'p', root: '/w/p', changed: 2, unpushed: 0, trunk: true };
	const ship = {
		checkoutOf: () => pod,
		podOf: () => pod,
		walkers: new Map(),
		projectHues: new Map(),
		workers: new Map([[session.key, { session }]]),
	};
	const card = flyoutOf({ kind: 'worker', worker: { session } }, ship);
	const lamps = card.instruments.find(part => part?.key === 'its pod');

	expect(lamps.steps.map(({ label }) => label)).toEqual(['commit', 'test', 'push']);
	expect(lamps.words).toBe('3 steps to go: commit 2 files');
	// Said once: by the lamps, not again in a row of changes
	expect(card.rows.find(row => row && row[0] === 'changes')).toBeFalsy();
	// Nothing waiting to ship: no pod, no lamps
	const shipped = flyoutOf({ kind: 'worker', worker: { session } }, { ...ship, podOf: () => undefined });

	expect(shipped.instruments.find(part => part?.key === 'its pod')).toBeFalsy();
	expect(shipped.rows.find(row => row && row[0] === 'changes')).toBeTruthy();
});

test("a session's card links the session that started it and those it started", () => {
	const session = (id, startedFrom) => ({ key: `here/${id}`, id, title: id, startedFrom, engine: { key: 'here' } });
	const [a, b, c] = [session('a'), session('b', 'a'), session('c', 'b')];
	const ship = {
		looking: 'all',
		walkers: new Map(),
		checkoutOf: () => null,
		workers: new Map([a, b, c].map(each => [each.key, { session: each }])),
	};
	const card = flyoutOf({ kind: 'worker', worker: { session: b } }, ship);

	expect(card.links.filter(({ key }) => key.startsWith('worker:')).map(({ key, about }) => [key, about])).toEqual([
		['worker:here/a', 'a, which started it'],
		['worker:here/c', 'c, which it started'],
	]);
});

test("a started session's card names the one that started it, and says when that one isn't aboard or is deleted", () => {
	const session = (id, more = {}) => ({ key: `here/${id}`, id, title: id, engine: { key: 'here' }, ...more });
	const lead = session('lead');
	const ship = aboard => ({
		looking: 'all',
		walkers: new Map(),
		checkoutOf: () => null,
		workers: new Map(aboard.map(each => [each.key, { session: each }])),
	});
	const startedBy = (child, on) =>
		flyoutOf({ kind: 'worker', worker: { session: child } }, on).rows.find(row => row?.[0] === 'started by')?.[1];
	const child = session('child', { startedFrom: 'lead', startedFromTitle: 'Lead as it was' });

	expect(startedBy(child, ship([lead, child]))).toBe('lead');
	expect(startedBy(child, ship([child]))).toBe('Lead as it was · not aboard');
	expect(startedBy({ ...child, startedFromGone: true }, ship([child]))).toBe('Lead as it was · since deleted');
	expect(startedBy(lead, ship([lead]))).toBeUndefined();
	// Its terminal, where its antenna is, says the same
	expect(flyoutOf({ kind: 'monitor', worker: { session: child } }, ship([child])).rows[0]).toEqual([
		'started by',
		'Lead as it was · not aboard',
	]);
});
