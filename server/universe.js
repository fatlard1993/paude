import { existsSync, realpathSync } from 'fs';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';

import { getSessionInfo } from '@anthropic-ai/claude-agent-sdk';

import { facilityOf } from '../shared/facilities';
import { sessionHue } from '../shared/hues';
import { roleAllows } from '../shared/roles';
import readJsonFile from '../shared/readJsonFile';
import writeJsonFile from '../shared/writeJsonFile';
import { isArcadeSession } from './arcade';
import { watchOfSession } from './watchSessions';
import { allCabinets, guestCabinets } from './cabinets';

import { activitySummary, identityKey, watchedBy, watchesAnyProject, watchesProject } from './activity';
import { isArchived } from './archive';
import { ownerName } from './serverSettings';
import { sessionArtifacts } from './artifacts';
import { backgroundOf } from './backgroundWork';
import { meterOf } from './cacheMeter';
import { capOf, capsFor, modelFor, windowFor } from './contextWindow';
import { boostOf, isNudge, keptOf, readingOf, spentOf, toGoOf, warmthOf } from './keepWarm';
import { lifetimeOf } from './lifetime';
import { crewOf } from './crew';
import { fuelOf } from './fuel';
import { getNotes } from './notes';
import { pullRequest } from './pullRequests';
import { sharesOf } from './shares';
import { processesOf } from './tasks';
import { combinedHistory, foldersOf, languageOf } from './character';
import {
	defaultBase,
	gitLog,
	gitStatus,
	lineCounts,
	linkedWorktree,
	openBase,
	repoHistory,
	repoRoot,
	trackedFiles,
} from './git';
import { pinnedName } from './names';
import { runningSession } from './sessions/running';
import { startedFrom, startedHere, startedHereFrom } from './sessionStarts';
import { reposWithin } from './repos';
import { brandFields } from './brand';
import { listProjects, projectOf, projectPath } from './projects';
import { isMarkup } from './sessions/history';
import { leftBetween } from './clashSettle';
import { toldAt } from './clashTalk';
import { bornOf } from './sessions/transcript';
import { serverName } from './serverSettings';
import { sessionRecord } from './sessions/record';
import { allRunning } from './sessions/running';
import { listAllSessions } from './sessions/stored';
import { limitOf } from './usageLimit';
import { verification } from './verification';

const REPLY_LIMIT = 6000;
const PROMPT_PREVIEW = 200;
// A prompt kept with the reply that answers it, read whole above it
const PROMPT_LIMIT = 2000;
// A stopped session's name and folder change rarely; looked up again after this long
const RECORD_MS = 60_000;
// How long a checkout's cargo, a session's context, what it has made and whether it's tested are cached
const CARGO_MS = 8000;
// How long the repositories found within a project are trusted before they're looked for again
const REPOS_MS = 5 * 60_000;
// Which branch a checkout's work is compared with, and whether it's a worktree, change far less often than its cargo
const PLACE_MS = 60_000;
const CONTEXT_MS = 5000;
const ASSETS_MS = 30_000;
const TESTED_MS = 20_000;
const PROCESSES_MS = 10_000;
const PULL_REQUEST_MS = 2 * 60_000;
// The most of a session's processes named, and of its chat; chat older than this isn't what's being said now
const MOST_PROCESSES = 6;
const MOST_TALK = 3;
const TALK_MS = 15 * 60_000;
const CHARACTER_MS = 10 * 60_000;
// When a stopped session's cache went, which doesn't change until it's resumed (when it's no longer stopped)
const COLD_MS = 60 * 60_000;
const UNPUSHED_LIMIT = 50;
// The changed files and commits not pushed a checkout's cargo names, as many as the hold shows
const CARGO_SHOWN = { files: 8, commits: 6 };
// The lounge's: sessions stopped within a day, newest first, as many as it seats. Listing every saved session reads
// each one's transcript, so it's looked at again only every half minute, or once one is archived or deleted.

// Every tool Claude has used on this machine, persisted: what it can reach here, its MCP servers among them. Each
// running session's last tool, null once a prompt starts a turn with none used yet; and each session's last finished
// turn's reply, with the prompt it answered, persisted by id so it outlives the session's process.
let toolsFile;
let tools = new Set();
const lastTools = new WeakMap();
const prompts = new Map();
const replies = new Map();
const records = new Map();
const memo = new Map();
// What each running session's hooks have said lately, for the ship's instruments: how many tools failed this turn and
// when the last did, its todo list as last written, the subagents it has out now, its permission mode, and when its
// turn began. By the session's id and kept where a hot reload of the server leaves it; and the subagents out are
// written down as they come and go (`signalsFile`), so a paude restarted while some are out still shows them: a
// restart is nothing the session's hooks say anything about
const signals = (globalThis[Symbol.for('paude/universe/signals')] ??= new Map());
let signalsFile;
const AGENT_TOOLS = new Set(['Task', 'Agent']);
const MOST_TODOS = 12;
// Each tool used on this machine lately, and whether it failed, for how hard each of its facilities is working, and
// what it was used on, for each facility's log of its latest
const USAGE_MS = 10 * 60_000;
const LOG_LENGTH = 12;
const DETAIL_LENGTH = 80;
let uses = [];
// Past this many, the old ones are let go as the next is noted
const USES_KEPT = 2000;

// A file by the shortest name that still says where it is: inside the session's folder from there, else from home
// (~/...), else whole
const fileName = (file, cwd) => {
	const inside = cwd ? path.relative(cwd, file) : '';

	if (inside && !inside.startsWith('..') && !path.isAbsolute(inside)) return inside;

	const fromHome = path.relative(os.homedir(), file);

	return fromHome && !fromHome.startsWith('..') && !path.isAbsolute(fromHome) ? `~/${fromHome}` : file;
};

// A tool's use in a few words: its file, a command's first line, the address, the pattern or query, a subagent's task
const detailOf = (input, cwd) => {
	if (!input || typeof input !== 'object') return null;

	const file = input.file_path ?? input.notebook_path ?? input.path;
	const text = file
		? fileName(String(file), cwd)
		: (input.command ?? input.url ?? input.pattern ?? input.query ?? input.description ?? input.prompt);

	return typeof text === 'string' && text ? text.split('\n')[0].slice(0, DETAIL_LENGTH) : null;
};

// What `work` answers for `key`, worked out again only once it's older than `ms`; failing, it answers null. Asked
// again while it's being worked out, the answer on its way is shared.
const cached = async (key, ms, work) => {
	const known = memo.get(key);

	if (known && Date.now() - known.at < ms) return known.value;
	if (known?.coming) return known.coming;

	const coming = work()
		.catch(() => null)
		.then(value => {
			memo.set(key, { at: Date.now(), value });

			return value;
		});

	memo.set(key, { ...known, coming });

	return coming;
};

export const initUniverse = async dataDir => {
	toolsFile = path.join(dataDir, 'tools.json');
	tools = new Set(await readJsonFile(toolsFile, []));
	signalsFile = path.join(dataDir, 'subagents.json');
	// What was out when paude last stopped, for the sessions it hasn't heard from since
	for (const [id, agents] of Object.entries(await readJsonFile(signalsFile, {})))
		if (Array.isArray(agents) && !signals.get(id)?.agents.size) signalsOf({ id }).agents = new Map(agents);
};

export const noteTool = async (session, name, failed = false, input = undefined) => {
	lastTools.set(session, name ?? null);
	if (uses.length > USES_KEPT) uses = uses.filter(({ at }) => Date.now() - at < USAGE_MS);
	if (name)
		uses.push({
			at: Date.now(),
			facility: facilityOf(name),
			failed,
			tool: name,
			session: session?.id,
			detail: detailOf(input, session?.cwd),
		});
	if (!name || tools.has(name)) return;

	tools.add(name);
	if (toolsFile) await writeJsonFile(toolsFile, () => [...tools]);
};

// Each facility's uses in the last ten minutes, how many of them failed, and how many each minute, oldest first:
// { [facility]: { uses, failures, minutes } }
export const usageOf = (now = Date.now()) => {
	uses = uses.filter(({ at }) => now - at < USAGE_MS);

	const usage = {};
	const minutes = USAGE_MS / 60_000;

	for (const { at, facility, failed } of uses) {
		usage[facility] ??= { uses: 0, failures: 0, minutes: Array(minutes).fill(0) };
		usage[facility].uses += 1;
		usage[facility].minutes[minutes - 1 - Math.floor((now - at) / 60_000)] += 1;
		if (failed) usage[facility].failures += 1;
	}

	return usage;
};

// Each facility's latest uses, newest first, kept to the last ten minutes: { [facility]: [{ ago, tool, session,
// detail, failed }] }
export const logOf = (now = Date.now()) => {
	const log = {};

	for (const { at, facility, failed, tool, session, detail } of uses.filter(use => now - use.at < USAGE_MS).reverse()) {
		log[facility] ??= [];
		if (log[facility].length < LOG_LENGTH) log[facility].push({ ago: now - at, tool, session, detail, failed });
	}

	return log;
};

// Only the person's own count as its latest prompt: not Claude Code's markup (a background task's notice, a slash
// command) nor paude's nudge to keep going
export const notePrompt = (session, prompt) => {
	lastTools.set(session, null);
	if (typeof prompt === 'string' && !isMarkup(prompt) && !isNudge(prompt))
		prompts.set(session.id, { text: prompt.slice(0, PROMPT_LIMIT), at: Date.now() });
};

// A session's latest prompt, and when it was given: { text, at }, its text as far as a preview shows, or null when none
// has come since paude started
export const promptOf = id => {
	const prompt = prompts.get(id);

	return prompt ? { ...prompt, text: prompt.text.slice(0, PROMPT_PREVIEW) } : null;
};

// Claude Code hands the turn's last message to the Stop hook; a turn that ended without writing one keeps none
export const noteTurnDone = (session, reply) => {
	replies.set(session.id, {
		turn: (replies.get(session.id)?.turn ?? 0) + 1,
		at: Date.now(),
		prompt: prompts.get(session.id)?.text ?? null,
		text: typeof reply === 'string' ? reply.slice(0, REPLY_LIMIT) : null,
		cut: typeof reply === 'string' && reply.length > REPLY_LIMIT,
	});
};

export const replyOf = id => replies.get(id) ?? null;

const signalsOf = session => {
	const id = session?.id;

	if (!signals.has(id))
		signals.set(id, { faults: 0, faultAt: null, todos: null, agents: new Map(), mode: null, turnAt: null });

	return signals.get(id);
};

// The subagents each session has out, as they're kept on disk: { [session id]: [[tool use id, what it's doing]] }
const agentsOut = () =>
	Object.fromEntries(
		[...signals].filter(([id, { agents }]) => id && agents.size).map(([id, { agents }]) => [id, [...agents]]),
	);

const keepAgents = () => signalsFile && writeJsonFile(signalsFile, agentsOut).catch(() => {});

// A subagent is out from its tool's start to its end, with what it was sent to do; a turn that ends or is cut short
// calls them all back
export const noteHook = (session, payload) => {
	const known = signalsOf(session);
	const event = payload.hook_event_name;
	const out = [...known.agents.keys()].join();

	if (typeof payload.permission_mode === 'string') known.mode = payload.permission_mode;
	if (event === 'UserPromptSubmit') Object.assign(known, { faults: 0, turnAt: Date.now() });
	if (['UserPromptSubmit', 'Stop', 'StopFailure'].includes(event)) known.agents.clear();
	if (['Stop', 'StopFailure'].includes(event)) known.turnAt = null;
	if (event === 'PreToolUse' && AGENT_TOOLS.has(payload.tool_name))
		known.agents.set(
			payload.tool_use_id,
			String(payload.tool_input?.description || payload.tool_input?.subagent_type || '').slice(0, PROMPT_PREVIEW),
		);
	if (['PostToolUse', 'PostToolUseFailure'].includes(event)) known.agents.delete(payload.tool_use_id);
	if (event === 'PostToolUseFailure') Object.assign(known, { faults: known.faults + 1, faultAt: Date.now() });
	if (event === 'PostToolUse' && payload.tool_name === 'TodoWrite' && Array.isArray(payload.tool_input?.todos))
		known.todos = payload.tool_input.todos.slice(0, MOST_TODOS).map(({ status, content, activeForm }) => ({
			status,
			text: String(activeForm || content || '').slice(0, PROMPT_PREVIEW),
		}));
	if ([...known.agents.keys()].join() !== out) keepAgents();
};

// Times as how long ago, so a machine's clock never has to agree with the browser's
export const instrumentsOf = session => {
	const { faults, faultAt, todos, agents, mode, turnAt } = signalsOf(session);
	const now = Date.now();

	return {
		faults,
		faultAgo: faultAt === null ? undefined : now - faultAt,
		todos: todos ?? undefined,
		agents: agents.size,
		subagents: agents.size ? [...agents.values()] : undefined,
		mode: mode ?? undefined,
		turnAge: turnAt === null ? undefined : now - turnAt,
	};
};

// The owner on two devices is one person; so is a guest watching from two
// The mark a person is told apart by: who they are (the owner, or which invite) with the name they go by, hashed so an
// invite never leaves the server
const markOf = (identity, name) => Bun.hash(`${identityKey(identity)}\n${name}`).toString(36);

export const peopleOf = sessions => {
	const people = new Map();

	for (const session of sessions)
		for (const client of [...session.clients, ...session.readers.values()]) {
			const identity = client.identity ?? client.socket?.data.identity;
			const key = `${identityKey(identity)}\n${client.name}`;
			const person = people.get(key) ?? {
				key: markOf(identity, client.name),
				name: client.name,
				role: client.role,
				sessions: [],
			};

			if (!person.sessions.includes(session.id)) person.sessions.push(session.id);
			people.set(key, person);
		}

	return [...people.values()];
};

// Whoever is looking at the universe is aboard while they keep looking (the ship asks every couple of seconds),
// attached to a session or not, and everyone else aboard sees them there: the owner by all, a guest by the owner and by
// whoever shares their session. Keyed as the people in sessions are, so the same person attached somewhere is one.
const VIEWER_MS = 8000;
const viewers = new Map();

export const withViewer = async (people, identity, now = Date.now()) => {
	const name = identity?.owner ? await ownerName() : identity?.name;

	if (!name) return people;

	const key = markOf(identity, name);

	viewers.set(key, {
		key,
		name,
		role: identity.owner ? 'owner' : identity.role,
		session: identity.owner ? null : identity.sessionId,
		at: now,
	});
	for (const [theirs, viewer] of viewers) if (now - viewer.at > VIEWER_MS) viewers.delete(theirs);

	const scope = scopeOf(identity);
	const aboard = [...viewers.values()].filter(
		viewer =>
			(!scope || viewer.role === 'owner' || scope.has(viewer.session)) &&
			!people.some(person => person.key === viewer.key),
	);

	return [
		...people,
		...aboard.map(({ key: theirs, name: called, role }) => ({ key: theirs, name: called, role, sessions: [] })),
	];
};

const recordOf = async id => {
	const known = records.get(id);

	if (known && Date.now() - known.at < RECORD_MS) return known.record;

	const record = await sessionRecord(id);

	records.set(id, { at: Date.now(), record });

	return record;
};

// Where a session came from and what it started, on this paude: the session that started it, by its name now or as it
// was when it did, and whether it's since been deleted; and whether it has started any
const lineageOf = async id => {
	const parent = startedHereFrom(id);
	const gone =
		parent &&
		!runningSession(parent) &&
		!(await cached(`lineage:${parent}`, RECORD_MS, async () => Boolean(await getSessionInfo(parent))));

	return {
		startedFrom: parent,
		startedFromTitle: parent && (pinnedName(parent) || (await recordOf(parent))?.title || startedFrom(id).fromTitle),
		startedFromGone: gone || undefined,
		startedOthers: startedHere(id) || undefined,
	};
};

const placeOf = root =>
	cached(`place:${root}`, PLACE_MS, async () => {
		const [base, worktree] = await Promise.all([defaultBase(root), linkedWorktree(root)]);

		return { base, worktree };
	});

// A checkout's cargo: files changed and not committed, and commits not pushed (ahead of its upstream, or of where it
// left the default branch when it has none, less those on any remote branch); and where it is: its branch, whether that's the one work is compared
// with (the trunk), and whether it's a worktree beside the repository's first checkout. The files and commits it names
// are only as many as the hold shows.
const cargoOf = root =>
	cached(`cargo:${root}`, CARGO_MS, async () => {
		const status = await gitStatus(root);
		const entries = [...status.conflicted, ...status.staged, ...status.unstaged, ...status.untracked];
		const changed = new Set(entries.map(entry => entry.path));
		const ahead = status.upstream ? '@{upstream}' : await openBase(root);
		// With an upstream, git already counted them, and only those named are asked for
		const commits =
			ahead && (!status.upstream || status.ahead)
				? await gitLog(root, {
						ref: `${ahead}..HEAD`,
						// All of them, for when the oldest was made
						limit: UNPUSHED_LIMIT,
						// With no upstream, a commit any remote branch has is pushed all the same
						leaveOutPushed: !status.upstream,
					})
				: [];
		const { base, worktree } = (await placeOf(root)) ?? {};
		// Its loose changes a file at a time, and all it would ship (pushed and committed or not) in lines
		const loose = changed.size ? await lineCounts(root) : null;
		const weight = ahead && commits.length ? await lineCounts(root, ahead) : loose;
		const files = [...changed].slice(0, CARGO_SHOWN.files).map(file => ({
			path: file,
			status: entries.find(entry => entry.path === file).status ?? 'conflicted',
			...loose?.files[file],
		}));

		const unpushed = status.upstream ? status.ahead : commits.length;

		return {
			since: await unshippedSince(root, [...changed], commits),
			changed: changed.size,
			unpushed,
			files,
			commits: commits.slice(0, CARGO_SHOWN.commits).map(({ short, subject }) => ({ short, subject })),
			weight: weight ? { added: weight.added, removed: weight.removed } : undefined,
			branch: status.branch,
			trunk: Boolean(base) && status.branch === base.replace(/^[^/]+\//, ''),
			worktree,
		};
	});

// When the oldest work not yet shipped was done: the oldest unpushed commit, or the file changed longest ago and not
// committed (one deleted has no time); null with nothing waiting
export const unshippedSince = async (root, changed, commits) => {
	const times = [
		...commits.map(({ date }) => Date.parse(date)),
		...(await Promise.all(
			changed.slice(0, UNPUSHED_LIMIT).map(file =>
				fs.stat(path.join(root, file)).then(
					({ mtimeMs }) => mtimeMs,
					() => NaN,
				),
			),
		)),
	].filter(Number.isFinite);

	return times.length ? Math.min(...times) : null;
};

// How many repositories' cargo is asked of git at once while the manifest is looked over
const CARGO_AT_ONCE = 6;

// `work` done for each of `items`, `limit` of them at a time, the answers in their order
const inTurns = async (items, limit, work) => {
	const answers = [];
	let next = 0;
	const worker = async () => {
		while (next < items.length) {
			const at = next++;

			answers[at] = await work(items[at]);
		}
	};

	await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));

	return answers;
};

// What's not yet shipped in the projects `identity` watches: each repository within each of them (nested, and its
// worktrees) with files changed or commits not pushed, as { project, path (from the project's folder; '' for the
// project itself), root, branch, changed, unpushed }
const unshippedFor = async identity => {
	const watched = (await listProjects()).filter(name => watchesProject(identity, name));
	const each = await Promise.all(
		watched.map(async project => {
			const folder = projectPath(project);
			const repos = (await cached(`repos:${folder}`, REPOS_MS, () => reposWithin(folder))) ?? [];

			return inTurns(repos, CARGO_AT_ONCE, async root => {
				const cargo = await cargoOf(root);

				return (
					(cargo?.changed || cargo?.unpushed) && {
						project,
						path: path.relative(folder, root).split(path.sep).join('/'),
						root,
						branch: cargo.branch,
						changed: cargo.changed,
						unpushed: cargo.unpushed,
						since: cargo.since,
					}
				);
			});
		}),
	);

	return each.flat().filter(Boolean);
};

// How often the manifest is looked over again
const UNSHIPPED_MS = 20_000;
const manifests = new Map();

// The manifest as last looked over, never waited for: looking over every watched project's repositories takes seconds,
// so it's looked over again behind the answer once it's this old, the answer carrying the last one meanwhile; null
// until it's first been looked over, so nothing reads as shipped that just hasn't been looked at yet
const unshippedNow = identity => {
	const key = identityKey(identity);
	const known = manifests.get(key) ?? { at: 0, value: [] };

	if (!known.coming && Date.now() - known.at > UNSHIPPED_MS) {
		known.coming = unshippedFor(identity)
			.catch(() => known.value)
			.then(value => manifests.set(key, { at: Date.now(), value }));
		manifests.set(key, known);
	}

	return known.at ? known.value : null;
};

// Whether what a session changed has been tested since: { state, said }, state 'current', 'stale', 'failing' or
// 'untested'; null with neither changes nor runs. Reading its turns is slow.
const testedOf = session =>
	cached(`tested:${session.id}`, TESTED_MS, async () => {
		const verdict = await verification(session.id, session.cwd);

		return (
			verdict && {
				state: verdict.state,
				said: verdict.said,
				failingSince: verdict.failingSince,
				touching: verdict.touching.map(file => path.join(session.cwd, file)),
			}
		);
	});

// The other running sessions that have edited `file` (absolute) and not committed it: who `id` has just collided with
export const othersChanging = async (id, file) => {
	const others = [...allRunning()].filter(
		session => session.id !== id && session.cwd && file.startsWith(`${session.cwd}${path.sep}`),
	);
	const changing = await Promise.all(
		others.map(async session =>
			(await testedOf(session).catch(() => null))?.touching.includes(file) ? session : null,
		),
	);

	return changing.filter(Boolean).map(briefOf);
};

// Whether a running session still has an uncommitted change of its own in `file` (absolute); null when it can't be told
export const isChanging = async (id, file) => {
	const session = runningSession(id);

	if (!session) return false;

	const tested = await testedOf(session).catch(() => null);

	return tested ? tested.touching.includes(file) : null;
};

// The files (absolute) two running sessions are both changing, less any one of them left to the other
export const clashingFiles = async (one, other) => {
	const [first, second] = await Promise.all(
		[one, other].map(async id => {
			const session = runningSession(id);

			return (session && (await testedOf(session).catch(() => null))?.touching) ?? [];
		}),
	);

	return first.filter(file => second.includes(file) && !leftBetween(one, other, file));
};

// Who a running session is, as another session is told of it: { id, title, project, cwd }
export const briefOf = session => ({
	id: session.id,
	title: pinnedName(session.id) || session.title,
	project: projectOf(session.cwd),
	cwd: session.cwd,
});

// For each session, the others editing a file it has edited that's still changed, each with those files: where two
// sessions' work would collide. `sessions`: [{ id, cwd, touching }], `touching` absolute paths
export const clashesOf = sessions => {
	const editors = new Map();

	for (const { id, touching = [] } of sessions)
		for (const file of touching) editors.set(file, [...(editors.get(file) ?? []), id]);

	return new Map(
		sessions.map(({ id, cwd, touching = [] }) => {
			const others = new Map();

			for (const file of touching)
				for (const other of editors.get(file))
					if (other !== id && !leftBetween(id, other, file))
						others.set(other, [...(others.get(other) ?? []), fileName(file, cwd)]);

			return [id, [...others].map(([other, files]) => ({ with: other, files }))];
		}),
	);
};

// What a session runs beside Claude (its dev servers, test runs, watchers), each with its CPU and memory, and what it
// shares out: each port another can reach at its name
const busyOf = async session =>
	(await cached(`busy:${session.id}`, PROCESSES_MS, async () => ({
		processes: (await processesOf(session.id))
			.slice(0, MOST_PROCESSES)
			.map(({ command, cpuSeconds, memoryBytes }) => ({ command, cpuSeconds, memoryBytes })),
		services: sharesOf(session.id)
			.filter(({ kind }) => kind === 'port')
			.map(({ name, port }) => ({ name, port })),
	}))) ?? {};

// What the people in a session have said lately (the chat's last few lines in the last quarter hour, each with who and
// whether it went to Claude or came from it), and how many comments are still open
const talkOf = async session => {
	const { chat = [], comments = [] } = await getNotes(session.id);
	const now = Date.now();

	return {
		lately: chat
			.filter(({ at }) => now - at < TALK_MS)
			.slice(-MOST_TALK)
			.map(({ author, text, at, toClaude, fromClaude }) => ({
				author,
				text: text.slice(0, PROMPT_PREVIEW),
				ago: now - at,
				toClaude: toClaude || undefined,
				fromClaude: fromClaude || undefined,
			})),
		open: comments.filter(({ resolved }) => !resolved).length,
	};
};

// The pull request for a checkout's branch off the trunk, as GitHub's gh says: its number, title, state, and its checks
// counted by how they stand. Asking gh is slow.
const pullRequestOf = (root, trunk) =>
	trunk
		? null
		: cached(`pr:${root}`, PULL_REQUEST_MS, async () => {
				const found = await pullRequest(root);

				if (!found || found.unavailable) return null;

				const checks = { passing: 0, failing: 0, pending: 0 };

				for (const { state } of found.checks)
					if (['success', 'neutral', 'skipped'].includes(state)) checks.passing += 1;
					else if (['failure', 'error', 'cancelled', 'timed_out', 'action_required'].includes(state))
						checks.failing += 1;
					else checks.pending += 1;

				return { number: found.number, title: found.title, state: found.state, draft: found.isDraft, checks };
			});

// How full a session's context is, against the window it fits; whether Claude's prompt cache still holds it; and the
// model that last answered
const contextOf = session =>
	cached(`context:${session.id}`, CONTEXT_MS, async () => {
		const meter = await meterOf(session.id, session.cwd);

		if (!meter) return null;

		const chosen = await modelFor(session.cwd);
		const caps = await cached('context:caps', CONTEXT_MS, () => capsFor());
		const window = windowFor(chosen, meter.context, capOf(caps, meter.model ?? chosen));

		return {
			tokens: meter.context,
			window,
			fill: meter.context / window,
			warm: meter.warm,
			// How long its cache has left of the life it was written with, so a waiting grey can doze off as it goes
			// and, gone, how long ago, for its empties in the lounge it goes to
			cache: {
				left: Math.max(0, meter.warmUntil - Date.now()),
				life: meter.life,
				ago: Math.max(0, Date.now() - meter.warmUntil),
			},
			model: meter.model,
		};
	});

// A project's character, for its machine: the language most of its files are in, how many it tracks, the top-level
// folders it's built from, when its first commit was made and how many it has had, and how busy it's been lately;
// null outside git
const characterOf = name =>
	cached(`character:${name}`, CHARACTER_MS, async () => {
		const folder = projectPath(name);
		const root = await repoRoot(folder);

		if (root) {
			const [files, history] = await Promise.all([trackedFiles(root), repoHistory(root)]);

			return { language: languageOf(files), files: files.length, folders: foldersOf(files), ...history };
		}

		// Not a repository itself but a folder of them (a suite of mods, say): one project built from them all, each a
		// folder of it, their histories as one
		const repos = await reposIn(folder);

		if (!repos.length) return null;

		const files = [];
		const histories = [];

		// A few at a time, a folder of dozens being a few hundred git calls
		for (let start = 0; start < repos.length; start += 6)
			for (const [name, tracked, history] of await Promise.all(
				repos.slice(start, start + 6).map(async repo => {
					const at = path.join(folder, repo);

					return [repo, await trackedFiles(at), await repoHistory(at)];
				}),
			)) {
				files.push(...tracked.map(file => `${name}/${file}`));
				histories.push(history);
			}

		return {
			language: languageOf(files),
			files: files.length,
			folders: foldersOf(files),
			...combinedHistory(histories),
		};
	});

// The repositories directly inside a folder that isn't one itself
const reposIn = async folder => {
	try {
		const entries = await fs.readdir(folder, { withFileTypes: true });

		return entries
			.filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
			.map(entry => entry.name)
			.filter(name => existsSync(path.join(folder, name, '.git')));
	} catch {
		return [];
	}
};

// How many artifacts a session has made
const assetsOf = session =>
	cached(`assets:${session.id}`, ASSETS_MS, async () => (await sessionArtifacts(session.id, session.cwd)).length);

// When a stopped session's prompt cache went cold, by its last answer and the cache's lifetime; null before any answer.
// Cached per stop (`since`), so one resumed and stopped again isn't given its earlier stop's.
export const coldAt = (id, cwd, since) =>
	cached(`cold:${id}:${since}`, COLD_MS, async () => (await meterOf(id, cwd))?.warmUntil ?? null);

// A stopped session, as the lounge shows it, with how long since it was last at work and since its cache went cold
const stoppedOf = async (identity, id) => {
	const record = await recordOf(id);

	if (!record) return null;

	const project = projectOf(record.cwd);

	return {
		id,
		title: pinnedName(id) || record.title,
		project,
		hue: sessionHue(id),
		...(await lineageOf(id)),
		...activitySummary(identity, id, { running: false, project }),
		tool: null,
		reply: replyOf(id),
		arcade: (await isArcadeSession(id, record.cwd)) || undefined,
		watch: (identity?.owner && watchOfSession(id)) || undefined,
		born: (await bornOf(id, record.cwd)) ?? record.stored?.lastModified ?? undefined,
		stoppedAgo: record.stored?.lastModified ? Date.now() - record.stored.lastModified : undefined,
		coldAgo: await coldAt(id, record.cwd, record.stored?.lastModified).then(at =>
			at ? Math.max(0, Date.now() - at) : undefined,
		),
	};
};

// The stopped sessions this person sees: those they watch, by hand or through a watched project, and no others;
// unwatched, one leaves the ship. Archived ones are put away, watched or not.
const stoppedFor = async (identity, running) => {
	const byProject = watchesAnyProject(identity)
		? (await listAllSessions(identity)).filter(session => session.watching).map(({ id }) => id)
		: [];
	const ids = [...new Set([...watchedBy(identity), ...byProject])].filter(id => !running.has(id) && !isArchived(id));

	return (await Promise.all(ids.map(id => stoppedOf(identity, id)))).filter(Boolean);
};

// Cached answers and records nothing asks for any more, let go (the longest cached is a stop's going cold, an hour)
const forgetStale = (now = Date.now()) => {
	for (const [key, { at, coming }] of memo) if (!coming && now - at > COLD_MS) memo.delete(key);
	for (const [id, { at }] of records) if (now - at > COLD_MS) records.delete(id);
};

// This machine as the universe view draws it, for this person: what its Claude can reach, its projects, the sessions
// running on it (each with how full its context is, how long it's run, how much it has made, any usage limit it's
// waiting out, what its hooks said lately, and its screen) and the stopped ones they watch,
// the cargo of each checkout they work in, and who's here to see
// The folder this paude runs from, as its real path, to tell which project is its own
const OWN_FOLDER = (() => {
	const root = path.resolve(import.meta.dir, '..');

	try {
		return realpathSync(root);
	} catch {
		return root;
	}
})();

export const isOwnProject = folder => {
	if (!folder) return false;
	try {
		return realpathSync(folder) === OWN_FOLDER;
	} catch {
		return false;
	}
};

// A guest's ship is their session and its project alone: nothing else aboard, and none of the ship's figures (fuel,
// usage, the log, the crew, the tools), which are the machine's, not the session's. The owner sees all.
const scopeOf = identity =>
	identity.owner ? null : new Set(identity.maker ? identity.sessionIds : [identity.sessionId]);

export const universe = async identity => {
	forgetStale();
	const scope = scopeOf(identity);
	const running = [...allRunning()].filter(session => !session.ended && (!scope || scope.has(session.id)));
	const roots = new Map(
		await Promise.all(
			running.map(async session => [
				session,
				await cached(`root:${session.cwd}`, RECORD_MS, () => repoRoot(session.cwd)),
			]),
		),
	);
	const checkouts = await Promise.all(
		[...new Set(roots.values())].filter(Boolean).map(async root => {
			const cargo = await cargoOf(root);

			return { root, ...cargo, pullRequest: (await pullRequestOf(root, cargo?.trunk)) ?? undefined };
		}),
	);
	const live = await Promise.all(
		running.map(async session => {
			const project = projectOf(session.cwd);
			const [context, assets, tested, busy, talk] = await Promise.all([
				contextOf(session),
				assetsOf(session),
				testedOf(session),
				busyOf(session),
				talkOf(session),
			]);

			return {
				id: session.id,
				title: pinnedName(session.id) || session.title,
				project,
				hue: sessionHue(session.id),
				...(await lineageOf(session.id)),
				...activitySummary(identity, session.id, { running: true, busy: session.busy, project }),
				tool: lastTools.get(session) ?? null,
				reply: replyOf(session.id),
				prompt: promptOf(session.id) ?? undefined,
				// A session in the arcade: its dock offers the arcade's panels
				arcade: (await isArcadeSession(session.id, session.cwd)) || undefined,
				// A watch's session: its dock offers the watch's panel
				watch: (identity?.owner && watchOfSession(session.id)) || undefined,
				asking: session.asking() ?? undefined,
				checkout: roots.get(session) ?? undefined,
				context: context ?? undefined,
				untilCompact: session.untilCompact?.() ?? undefined,
				assets: assets ?? 0,
				tested: tested ? { state: tested.state, said: tested.said, failingSince: tested.failingSince } : undefined,
				touching: tested?.touching ?? [],
				...busy,
				talk,
				age: Date.now() - session.startedAt,
				// When it was born, for its place among its project's seats: unchanged by stops and wakings
				born: (await bornOf(session.id, session.cwd)) ?? session.startedAt,
				limit: limitOf(session.id) ?? undefined,
				// 'warm', 'going', 'fabled' or none
				keeping: keptOf(session.id) ?? undefined,
				// Kept until its time ran out, and not since: what it was kept as ('warm', 'going' or 'fabled')
				spent: spentOf(session.id) ?? undefined,
				// Kept warm to go (Claude's own, short keeping), now or until that ran out: its drink is a paper cup
				toGo: toGoOf(session.id) || undefined,
				lifetime: lifetimeOf(session.id),
				// How long it's kept warm for and how much is left, as its cache's countdown is
				warmth: warmthOf(session.id) ?? undefined,
				boost: boostOf(session.id) ?? undefined,
				// Its keeper reading its reply, before it's nudged on or left to wait
				reading: readingOf(session.id) ?? undefined,
				...instrumentsOf(session),
				// What it has running in the background that Claude will be woken by, each with what it was launched to do
				background: (await backgroundOf(session).catch(() => [])).map(({ what, kind }) => ({ what, kind })),
				// Its size, for a terminal opened from the universe to take
				screen: { cols: session.cols, rows: session.rows },
			};
		}),
	);

	const clashes = clashesOf(
		live.map(({ id, touching }) => ({ id, touching, cwd: running.find(each => each.id === id)?.cwd })),
	);

	for (const session of live) {
		delete session.touching;
		if (clashes.get(session.id).length)
			session.clashes = clashes
				.get(session.id)
				.map(clash => ({ ...clash, toldAt: toldAt(session.id, clash.with) ?? undefined }));
	}

	const stopped = (await stoppedFor(identity, new Set(live.map(({ id }) => id)))).filter(
		({ id }) => !scope || scope.has(id),
	);
	const sessions = [...live, ...stopped];
	const theirs = scope && new Set(sessions.map(({ project }) => project));

	return {
		name: await serverName(),
		tools: scope ? [] : [...tools],
		usage: scope ? undefined : usageOf(),
		log: scope ? undefined : logOf(),
		fuel: scope ? null : await fuelOf(),
		crew: scope ? undefined : crewOf(),
		// The mother hub's games as arcade cabinets in the lounge, each saying whether it's watched: all of them for the
		// owner; a guest sees the watched ones, without where they're reached
		cabinets: scope ? await guestCabinets() : await allCabinets(),
		projects: await Promise.all(
			(await listProjects())
				.filter(name => !theirs || theirs.has(name))
				.map(async name => {
					const watching = watchesProject(identity, name);

					return {
						name,
						...(await brandFields(name)),
						watching,
						// The project this paude runs from: the ship's own works, as it flies
						...(isOwnProject(projectPath(name)) && { own: true }),
						// Every project is a machine aboard, at work or not, so every one is looked into
						character: (await characterOf(name)) || undefined,
					};
				}),
		),
		sessions,
		// A checkout's changes are the files panel's to show, so a guest sees them only with that much of a role
		checkouts:
			scope && !roleAllows(identity.role, 'files') ? [] : checkouts.filter(({ changed }) => changed !== undefined),
		// The shipping bay's manifest: the owner's alone, as it reaches past the sessions into whole projects
		unshipped: scope ? [] : unshippedNow(identity),
		people: await withViewer(peopleOf(running), identity),
	};
};
