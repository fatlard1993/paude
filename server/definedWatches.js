import { readdir } from 'fs/promises';
import os from 'os';
import path from 'path';
import Log from '@vanilla-bean/log';

import readJsonFile from '../shared/readJsonFile';
import writeJsonFile from '../shared/writeJsonFile';
import { recordChange, setWatching } from './activity';
import { parseCron } from './cron';
import { readRule, ruleWords } from './followRule';
import { typeWhenIdle } from './keepWarm';
import { addChat } from './notes';
import { configFile } from './serverSettings';
import { BUILT_IN, WATCH_WORDS, setWatchSession } from './watchSessions';
import { sessionEnvironment } from './sessions/PtySession';
import { sessionRecord } from './sessions/record';
import { claudeCommand, openSession, runningSession, startFailureOf, stopSession } from './sessions/running';

const log = new Log({ tag: 'watch' });

// Watches defined outside paude, one folder each in ~/.config/paude/watches/<name>, its watch.json naming its rules,
// its brief, what its Claude may and may not do, a command that reaches the person when something is urgent, and its
// checks. A check is a prompt run on a schedule by a Claude of its own, apart from the watch's session, that answers
// with the items it sees, each under a key that stays the same while the item lasts. paude keeps what each check last
// saw and compares: only an item new or changed since reaches the session, typed in for its Claude to look into with
// the person or said in its chat, and one that turns urgent reaches the person once through the notify command. A run
// that finds nothing new reaches no one. paude tells each run when the last one that worked began, and what it left
// open, so a check keeps no files of its own. A check can follow sessions instead of a schedule (followedSessions.js): a
// run then looks at one of them, and what it left open is kept apart for each.

const CHECK_TIMEOUT_MS = 10 * 60 * 1000;
const NOTIFY_TIMEOUT_MS = 20 * 1000;
const DELIVER_EVERY_MS = 30 * 1000;
const TICK_MS = 60 * 1000;
const PAUDE = { author: 'paude', authorId: 'paude' };
export const MARK = 'watch from paude, not the person:';
// How far back the first run of a check looks
export const FIRST_LOOK_MS = 35 * 60 * 1000;
export const DEFAULT_MODEL = 'sonnet';
// A check on sessions runs as often as they end a turn
export const FOLLOW_MODEL = 'haiku';
const RECENT = 100;
const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;

export const definitionsFolder = () => configFile('watches');

let dataDir;
// { [name]: state }, a state each: { on, session, vars, follows: [session followed by hand], checks: { [check]: { since,
// run, items } }, waiting, recent }; a check that follows sessions keeps { run, sessions: { [id]: { title, since, items } } }
const states = new Map();
const running = new Set();
let timers = [];

const EMPTY = () => ({
	on: false,
	session: null,
	vars: {},
	follows: [],
	checks: {},
	waiting: [],
	recent: [],
	error: null,
});
const stateFile = name => path.join(dataDir, 'defined-watches', `${name}.json`);
const stateOf = name => {
	if (!states.has(name)) states.set(name, EMPTY());

	return states.get(name);
};
const save = name => dataDir && writeJsonFile(stateFile(name), () => stateOf(name));

export const isOn = name => stateOf(name).on;
export const anyOn = () => [...states.values()].some(({ on }) => on);
export const followsOf = name => stateOf(name).follows;

// {{NAME}} filled from the watch's values, and {{WATCH_DIR}} with its folder; a name with no value is left as it is,
// for `unfilled` to find
export const fill = (text, vars) =>
	String(text ?? '').replace(/\{\{([A-Z0-9_]+)\}\}/g, (whole, key) => (key in vars ? String(vars[key]) : whole));

export const unfilled = text => [...new Set([...String(text).matchAll(/\{\{([A-Z0-9_]+)\}\}/g)].map(([, key]) => key))];

// A definition as its folder has it, its files read: { name, folder, title, rules, brief, allow, deny, settingSources,
// notify, checks: { [check]: { cron, schedule, prompt, model } } }, or { name, error }; a check that follows sessions has
// `sessions` (followRule's) in place of cron and schedule
export const readDefinition = async (name, folder = path.join(definitionsFolder(), name)) => {
	try {
		if (!NAME.test(name)) throw new Error('a watch is named in lower case letters, digits and dashes');
		if (BUILT_IN.includes(name))
			throw new Error('paude has a watch of its own by that name, so its folder needs another');
		if (WATCH_WORDS.includes(name))
			throw new Error(`"paude watch ${name}" is a command, so its folder needs another name`);

		const spec = await readJsonFile(path.join(folder, 'watch.json'), null);

		if (!spec) throw new Error(`there's no ${path.join(folder, 'watch.json')}`);

		const text = file => (file ? Bun.file(path.join(folder, file)).text() : '');
		const checks = {};

		for (const [check, { cron, sessions, prompt, model }] of Object.entries(spec.checks ?? {})) {
			if (!NAME.test(check)) throw new Error(`check "${check}": named in lower case letters, digits and dashes`);
			if (cron !== undefined && sessions !== undefined)
				throw new Error(`check "${check}": it runs on a schedule (cron) or follows sessions, not both`);
			checks[check] =
				sessions === undefined
					? { cron, schedule: parseCron(cron), prompt: await text(prompt), model: model ?? DEFAULT_MODEL }
					: { sessions: readRule(sessions), prompt: await text(prompt), model: model ?? FOLLOW_MODEL };
		}

		return {
			name,
			folder,
			title: spec.title ?? name,
			rules: await text(spec.rules),
			brief: await text(spec.brief),
			allow: spec.allow ?? [],
			deny: spec.deny ?? [],
			settingSources: spec.settingSources ?? '',
			notify: spec.notify ? path.join(folder, spec.notify) : null,
			checks,
		};
	} catch (error) {
		return { name, error: `The ${name} watch's definition: ${error.message}` };
	}
};

export const listDefinitions = async () => {
	const names = await readdir(definitionsFolder()).catch(() => []);

	return Promise.all(names.filter(name => NAME.test(name)).map(name => readDefinition(name)));
};

// No one sits at a check or the watch to answer a permission prompt: one that would appear is turned back, with word
const TURNED_BACK = JSON.stringify({
	hookSpecificOutput: {
		hookEventName: 'PermissionRequest',
		decision: {
			behavior: 'deny',
			message:
				"Nobody watches this session to answer permission prompts, so this was turned back without asking. Say what you'd do and leave it for the person.",
		},
	},
});

// The watch session's settings: what the definition allows and denies, plus paude's own commands for setting the
// watch's values and handing work on, which ask the person first
export const sessionSettings = (definition, vars = {}) => ({
	permissions: {
		allow: [
			...definition.allow.map(rule => fill(rule, vars)),
			'Bash(paude watch set *)',
			'Bash(paude ask *)',
			'Bash(paude answer *)',
			'Bash(paude start *)',
		],
		deny: ['Edit', 'Write', 'NotebookEdit', ...definition.deny.map(rule => fill(rule, vars))],
	},
	hooks: {
		PermissionRequest: [
			{
				matcher: '^(?!AskUserQuestion$|ExitPlanMode$).*',
				hooks: [{ type: 'command', command: `printf '%s' '${TURNED_BACK}'` }],
			},
		],
	},
});

export const setupOf = (definition, vars) => ({
	settings: sessionSettings(definition, vars),
	systemPrompt: fill(
		[
			definition.rules,
			`paude runs this watch's checks on their schedules, each by a Claude of its own, and tells you here only what is new or changed: typed in, marked as paude's and not the person's, for you to look into with the person, or said in this session's chat. Its checks' prompts and these rules are filled in from the watch's values: set one with \`paude watch set NAME value\`, which takes effect on each check's next run and on these rules when the watch is next turned on.`,
		]
			.filter(Boolean)
			.join('\n\n'),
		vars,
	),
});

// What a check's Claude is told around the check's own prompt: since when to look, what its last run left open, and
// the answer paude reads
export const checkPrompt = (definition, check, { since, open, vars, followed, now = new Date() }) =>
	[
		fill(definition.checks[check].prompt, vars),
		...(followed ? [followed.words(since)] : []),
		`It is ${now.toString()}. Look at what happened since ${new Date(since).toISOString()} (${new Date(since).toString()}): the last run of this check that worked began then.`,
		open.length
			? `Still open from the last run, each under its key, with when it was first seen (check each again; one still open keeps its key):\n${open.map(item => `- ${item.key} (since ${item.firstSeen}): ${item.line}`).join('\n')}`
			: 'Nothing was open after the last run.',
		'Answer with only a JSON object, no other words: {"items": [{"key": "a short id that stays the same while this item lasts", "line": "one line saying what it is now", "detail": "what you found, where (links), and what you would do", "look": true if the watch\'s session should look into it with the person, "urgent": true if it should reach the person at once, "push": for an urgent one, the line for the person\'s phone, which goes through a public service: generic, with no names, links or anything secret}]}. Leave out what is settled or needs nothing. Nothing at all: {"items": []}. If you could not look (a tool refused or missing, a search that failed), answer {"error": "what failed"} instead, so it is not taken for quiet.',
	].join('\n\n');

// The items in a check's answer, or an Error saying why there are none to read
export const itemsOf = answer => {
	const text = String(answer ?? '');
	const start = text.indexOf('{');
	const end = text.lastIndexOf('}');

	if (start === -1 || end < start) throw new Error('it answered without the JSON object');

	const { items, error } = JSON.parse(text.slice(start, end + 1));

	if (error) throw new Error(`it could not look: ${error}`);
	if (!Array.isArray(items)) throw new Error('its answer has no list of items');

	return items
		.filter(item => item && typeof item.key === 'string' && item.key.trim())
		.map(({ key, line, detail, look, urgent, push }) => ({
			key: key.trim(),
			line: String(line ?? key).trim(),
			detail: String(detail ?? '').trim(),
			look: Boolean(look),
			urgent: Boolean(urgent),
			...(urgent && push && { push: String(push).trim() }),
		}));
};

// What changed between what a check saw before and now: items new, changed (its line), turned urgent, and settled
// (gone from the answer). Urgent reaches the person once an item: it stays notified while the item lasts.
export const compareItems = (before, found, now = new Date().toISOString()) => {
	const was = new Map(Object.entries(before ?? {}));
	const items = {};
	const events = [];

	for (const item of found) {
		const prior = was.get(item.key);
		const kept = { ...item, firstSeen: prior?.firstSeen ?? now, notified: prior?.notified ?? null };

		if (!prior) events.push({ kind: 'new', item: kept });
		else if (prior.line !== item.line) events.push({ kind: 'changed', item: kept });
		if (item.urgent && !prior?.notified) {
			kept.notified = now;
			events.push({ kind: 'urgent', item: kept });
		}
		items[item.key] = kept;
	}
	for (const [key, prior] of was) if (!(key in items)) events.push({ kind: 'settled', item: prior });

	return { items, events };
};

// One check, run now by a Claude of its own: `run` is given the command and gives { exitCode, out, err }
export const runCheckCommand = (definition, check, prompt, vars = {}) => [
	claudeCommand(),
	'-p',
	'--model',
	definition.checks[check].model,
	'--output-format',
	'json',
	'--setting-sources',
	definition.settingSources,
	'--allowedTools',
	...definition.allow.map(rule => fill(rule, vars)),
	...(definition.deny.length ? ['--disallowedTools', ...definition.deny.map(rule => fill(rule, vars))] : []),
	'--append-system-prompt',
	`You are one check of the ${definition.title} watch, run by paude on a schedule. Nobody is here to answer you or a permission prompt: read, look, and answer as asked. Change nothing and message no one.`,
	'--',
	prompt,
];

const spawnRun = async (command, cwd) => {
	const child = Bun.spawn(command, {
		cwd,
		env: sessionEnvironment(),
		stdin: 'ignore',
		stdout: 'pipe',
		stderr: 'pipe',
		timeout: CHECK_TIMEOUT_MS,
	});
	const [out, err] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);

	// Bun sets `killed` on any child given a timeout, however it ended: the timeout's own signal is the word
	return { exitCode: await child.exited, out, err, killed: child.signalCode === 'SIGTERM' };
};

// What the run answered, from Claude Code's envelope, or an Error saying why not
export const answerOf = ({ exitCode, out, err, killed }) => {
	if (killed) throw new Error(`it ran past ${CHECK_TIMEOUT_MS / 60000} minutes and was stopped`);
	if (exitCode !== 0)
		throw new Error(
			String(err || out || `claude exited ${exitCode}`)
				.trim()
				.split('\n')[0],
		);

	const result = JSON.parse(out);

	if (result.is_error) throw new Error(result.subtype ?? 'claude said it failed');

	return { answer: String(result.result ?? ''), cost: result.total_cost_usd ?? 0, turns: result.num_turns ?? 0 };
};

const say = async (name, text) => {
	const { session } = stateOf(name);

	if (!session) return;

	const update = await addChat(session, PAUDE.author, text, { authorId: PAUDE.authorId }).catch(() => null);

	if (!update) return;
	runningSession(session)?.broadcast(update);
	await recordChange(session);
};

// The notify command, given the item's line: what it printed when it failed, or null
const notifyRun = async (command, line) => {
	try {
		const child = Bun.spawn([command, line], { stdout: 'pipe', stderr: 'pipe', timeout: NOTIFY_TIMEOUT_MS });
		const [out, err] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
		const code = await child.exited;

		return code === 0 ? null : (err || out || `it exited ${code}`).trim();
	} catch (error) {
		return error.message;
	}
};

const lineOf = (check, { kind, item }) =>
	({
		new: `${check}: ${item.line}${item.detail ? `\n${item.detail}` : ''}`,
		changed: `${check}, changed: ${item.line}${item.detail ? `\n${item.detail}` : ''}`,
		settled: `${check}, settled: ${item.line}`,
	})[kind];

// What goes to the notify command: only what the check wrote for it, since it leaves for a public service; else just
// which watch and check want the person
export const pushOf = (definition, check, item) => item.push || `${definition.title}: the ${check} check needs you`;

const newCheck = () => ({ since: null, run: null, items: {} });

// Where a check keeps what it last saw: the check's own, or apart for each session it follows
const seenBy = (state, check, followed) => {
	const checkState = (state.checks[check] ??= newCheck());

	if (!followed) return checkState;

	const seen = ((checkState.sessions ??= {})[followed.id] ??= { since: null, items: {} });

	seen.title = followed.title;

	return seen;
};

// What a run found, compared with the last: each change said, typed in, or sent to the notify command
// `followed`: the session it looked at, when it follows sessions
export const applyRun = async (definition, check, found, { at, notify = notifyRun, followed } = {}) => {
	const { name } = definition;
	const state = stateOf(name);
	const seen = seenBy(state, check, followed);
	const { items, events } = compareItems(seen.items, found, at);
	const from = followed ? `${check}, "${followed.title}" (${followed.id})` : check;

	seen.items = items;
	for (const event of events) {
		const { item } = event;

		if (event.kind === 'urgent') {
			const failed = definition.notify ? await notify(definition.notify, pushOf(definition, check, item)) : null;

			if (failed)
				await say(
					name,
					`paude could not reach you through ${path.basename(definition.notify)} for "${item.line}": ${failed}`,
				);
			continue;
		}
		if (event.kind === 'settled' && !item.look && !item.urgent) continue;
		if (event.kind !== 'settled' && item.look)
			state.waiting.push({ check: from, ...event, at, ...(followed && { followed: followed.id }) });
		else await say(name, lineOf(from, event));
		state.recent = [
			...state.recent,
			{ check: from, kind: event.kind, key: item.key, line: item.line, at, look: item.look, urgent: item.urgent },
		].slice(-RECENT);
	}

	return events;
};

// A check run now: told since when and what's open, its answer compared and acted on; `since` moves on only when it
// worked, and a failure is said once, as is its recovery
export const runCheck = async (
	name,
	check,
	{ run = spawnRun, notify, definitionOf = readDefinition, now = new Date(), followed } = {},
) => {
	const key = [name, check, followed?.id].filter(Boolean).join('/');

	if (running.has(key)) return { busy: true };
	running.add(key);
	try {
		const definition = await definitionOf(name);

		if (definition.error) throw new Error(definition.error);
		if (!definition.checks[check]) throw new Error(`The ${name} watch has no check called ${check}`);

		const state = stateOf(name);
		const checkState = (state.checks[check] ??= newCheck());
		const seen = seenBy(state, check, followed);
		const vars = { ...state.vars, WATCH_DIR: definition.folder };
		const since = seen.since ?? new Date(now.getTime() - FIRST_LOOK_MS).toISOString();
		const prompt = checkPrompt(definition, check, {
			since,
			open: Object.values(seen.items),
			vars,
			now,
			followed,
		});
		// Not the whole prompt: a followed session's words may hold a {{NAME}} of their own
		const missing = unfilled(
			[definition.checks[check].prompt, ...definition.allow, ...definition.deny]
				.map(text => fill(text, vars))
				.join('\n'),
		);
		const at = now.toISOString();

		try {
			if (missing.length)
				throw new Error(`its values aren't set: ${missing.join(', ')} (paude watch ${name} set <NAME> <value>)`);

			const { answer, cost, turns } = answerOf(
				await run(runCheckCommand(definition, check, prompt, vars), os.homedir()),
			);
			const events = await applyRun(definition, check, itemsOf(answer), { at, notify, followed });

			if (checkState.run?.error) await say(name, `paude's ${check} check of the ${name} watch works again.`);
			seen.since = at;
			checkState.run = {
				at,
				error: null,
				found: openOf(checkState).length,
				changes: events.length,
				cost,
				turns,
			};
		} catch (error) {
			const why = `paude's ${check} check of the ${name} watch failed: ${error.message}`;

			if (checkState.run?.error !== why) {
				log.error(why);
				await say(name, why);
			}
			checkState.run = { at, error: why };
		}
		await save(name);

		return checkState.run;
	} finally {
		running.delete(key);
	}
};

const lookPrompt = changes =>
	[
		`${MARK} these are new or changed since its checks last ran. Look into each with what you know and say briefly what you found and what you'd do; the detail is the check's own.`,
		...changes.map(
			({ check, kind, item }) =>
				`- [${check}${kind === 'changed' ? ', changed' : ''}] ${item.key}: ${item.line}${item.detail ? `\n  ${item.detail.replace(/\n/g, '\n  ')}` : ''}`,
		),
	].join('\n');

export const deliver = async (name, { open = openSession, type = typeWhenIdle } = {}) => {
	const state = stateOf(name);

	if (!state.waiting.length || !state.session) return;

	const session = runningSession(state.session) ?? (await open(state.session));

	if (!session || !type(state.session, session, lookPrompt(state.waiting))) return;
	state.waiting = [];
	await save(name);
};

// What a check left open, in each session it follows when it does: a session's items with the session they're of
const openOf = checkState => [
	...Object.values(checkState?.items ?? {}),
	...Object.entries(checkState?.sessions ?? {}).flatMap(([id, { title, items }]) =>
		Object.values(items).map(item => ({ ...item, session: { id, title } })),
	),
];

// The checks due this minute, on every watch that's on
export const dueChecks = (definitions, at, isOn = name => stateOf(name).on) =>
	definitions
		.filter(definition => !definition.error && isOn(definition.name))
		.flatMap(definition =>
			Object.entries(definition.checks)
				.filter(([, { schedule }]) => schedule?.matches(at))
				.map(([check]) => ({ name: definition.name, check })),
		);

const tick = async () => {
	const at = new Date();

	for (const { name, check } of dueChecks(await listDefinitions(), at))
		runCheck(name, check, { now: at }).catch(error => log.error(`${name}/${check} failed:`, error));
};

export const initDefinedWatches = async data => {
	dataDir = data;

	for (const file of await readdir(path.join(data, 'defined-watches')).catch(() => []))
		if (file.endsWith('.json'))
			states.set(file.slice(0, -5), {
				...EMPTY(),
				...(await readJsonFile(path.join(data, 'defined-watches', file), {})),
			});
	for (const [name, { session }] of states) setWatchSession(name, session);

	// On each minute's turn, so a schedule's minute is met once
	const align = setTimeout(
		() => {
			tick();
			timers.push(setInterval(tick, TICK_MS));
		},
		TICK_MS - (Date.now() % TICK_MS) + 1000,
	);

	timers = [
		align,
		setInterval(() => {
			for (const name of states.keys()) deliver(name).catch(error => log.error(`Delivering ${name} failed:`, error));
		}, DELIVER_EVERY_MS),
	];

	return () => timers.forEach(timer => clearTimeout(timer) || clearInterval(timer));
};

// The watch's settings and rules for a session paude takes back up, when it's a defined watch's
export const definedSetupOf = async id => {
	for (const [name, state] of states)
		if (state.session === id) {
			const definition = await readDefinition(name);

			return definition.error ? null : setupOf(definition, state.vars);
		}

	return null;
};

export const definedState = async name => {
	const definition = await readDefinition(name);
	const state = stateOf(name);

	return {
		name,
		title: definition.title ?? name,
		error: definition.error ?? null,
		on: state.on,
		session: state.session,
		vars: state.vars,
		follows: await Promise.all(state.follows.map(async id => ({ id, title: (await sessionRecord(id))?.title || id }))),
		missing: definition.error
			? []
			: unfilled(
					[definition.rules, definition.brief, ...Object.values(definition.checks).map(({ prompt }) => prompt)].join(
						'\n',
					),
				).filter(key => !(key in state.vars) && key !== 'NAME' && key !== 'WATCH_DIR'),
		waiting: state.waiting.length,
		checks: Object.fromEntries(
			Object.entries(definition.checks ?? {}).map(([check, { cron, sessions, model }]) => [
				check,
				{
					cron,
					...(sessions && { sessions, follows: ruleWords(sessions) }),
					model,
					since: state.checks[check]?.since ?? null,
					run: state.checks[check]?.run ?? null,
					open: openOf(state.checks[check]),
				},
			]),
		),
		recent: state.recent,
	};
};

// The watch a session is, by its id: its name, or null
export const watchOfSession = id => [...states].find(([, state]) => state.session === id)?.[0] ?? null;

export const setValue = async (name, key, value) => {
	if (!/^[A-Z][A-Z0-9_]*$/.test(key))
		throw new Error('A value is named in capitals, digits and underscores, as {{NAME}}');
	stateOf(name).vars[key] = value;
	await save(name);

	return definedState(name);
};

const forgetSeen = (state, id) => {
	for (const { sessions } of Object.values(state.checks)) delete sessions?.[id];
	state.waiting = state.waiting.filter(({ followed }) => followed !== id);
};

// A session followed by hand, or no longer, by every check of the watch that follows sessions
export const setFollowing = async (name, id, following) => {
	const definition = await readDefinition(name);

	if (definition.error) throw new Error(definition.error);
	if (!Object.values(definition.checks).some(({ sessions }) => sessions))
		throw new Error(`The ${name} watch has no check that follows sessions ("sessions" in its watch.json)`);

	const state = stateOf(name);

	state.follows = [...state.follows.filter(each => each !== id), ...(following ? [id] : [])];
	if (!following) forgetSeen(state, id);
	await save(name);

	return definedState(name);
};

// Deleted, a session is followed by none, and what was left open in it goes with it
export const unfollowDeleted = async id => {
	for (const [name, state] of states) {
		if (!state.follows.includes(id) && !Object.values(state.checks).some(({ sessions }) => sessions?.[id])) continue;
		state.follows = state.follows.filter(each => each !== id);
		forgetSeen(state, id);
		await save(name);
	}
};

// On: a session of the machine's own, told the watch's rules and started on its brief, or the one it had started again
// under the rules as they are now; `start` starts one with its brief and setup and gives its id
export const definedOn = async (
	identity,
	name,
	{ start, open = openSession, stop = stopSession, whyNot = startFailureOf } = {},
) => {
	const definition = await readDefinition(name);

	if (definition.error) throw new Error(definition.error);

	const state = stateOf(name);
	const earlier = state.session;

	if (earlier) await stop(earlier);
	state.vars.WATCH_DIR = definition.folder;

	const reusable = earlier && (await open(earlier));
	const session = reusable
		? earlier
		: await start(
				fill(definition.brief || `The ${definition.title} watch starts.`, state.vars),
				setupOf(definition, state.vars),
			);

	state.on = true;
	state.session = session;
	setWatchSession(name, session);
	await save(name);
	await setWatching(identity, session, true);

	return {
		...(await definedState(name)),
		...(earlier && !reusable && { replaced: { session: earlier, why: whyNot(earlier) ?? 'it would not start again' } }),
	};
};

export const definedOff = async name => {
	stateOf(name).on = false;
	await save(name);

	return definedState(name);
};
