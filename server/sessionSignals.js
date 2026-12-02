import { appendFile } from 'fs/promises';
import os from 'os';
import path from 'path';

import { spentOf } from './cacheMeter';
import { transcriptLines } from './sessions/transcript';

// What a session reached for, kept when its transcript is deleted: counts and sizes, never what was said, one JSON
// line per session in session-signals.jsonl. Enough to ask later which tools, skills, agents and commands earn their
// place, where hooks push back, and what the context at start weighs, after the sessions themselves are gone.

let file;
let tidiesFile;

export const initSessionSignals = dataDir => {
	file = path.join(dataDir, 'session-signals.jsonl');
	tidiesFile = path.join(dataDir, 'tidy-runs.jsonl');
};

export const signalsFiles = () => ({ signals: file, tidies: tidiesFile });

const add = (counts, key, by = 1) => {
	if (key) counts[key] = (counts[key] ?? 0) + by;
};

const HEREDOC_BODY = /<<-?\s*['"]?(\w+)['"]?([^\n]*)\n[\s\S]*?\n\s*\1(?=\n|$)/g;
const QUOTED = /'[^']*'|"(?:\\.|[^"\\])*"/g;
// The shell's words that come before a command (`command git` runs git; `command -v git` runs nothing), and those that
// stand where one would but aren't one: its syntax and its builtins, which run no program
const BEFORE_COMMAND = new Set(['do', 'then', 'else', 'elif', 'if', 'while', 'until', '!', '{', 'command']);
const NOT_COMMANDS = new Set([
	...['cd', 'for', 'case', 'done', 'fi', 'esac', '}'],
	...['export', 'source', '.', 'set', 'unset', 'local', 'declare', 'typeset', 'readonly', 'eval', 'alias', 'unalias'],
	...['break', 'continue', 'return', 'exit', 'shift', 'read', 'trap', 'umask', 'ulimit', 'shopt', 'setopt', 'let'],
]);

// Programs that run another named after them, which is counted too: `timeout 5 bun test` runs bun
const WRAPPERS = new Set(['timeout', 'time', 'sudo', 'nice', 'env', 'nohup', 'exec']);
// A wrapper's own arguments: its flags, a duration or count, a VAR=value
const WRAPPER_ARGUMENT = /^(-|\d+[smhd]?$|\w+=)/;
const PROGRAM = /^[\w.~/][\w./~-]*$/;

// The commands of one piece: its first word past any VAR=value and the shell's own words, and the program a wrapper runs
const commandsOf = piece => {
	const words = piece.trim().split(/\s+/).filter(Boolean);
	const at = words.findIndex(word => !/^\w+=/.test(word) && !BEFORE_COMMAND.has(word));
	const first = words[at];

	if (!first || NOT_COMMANDS.has(first) || !PROGRAM.test(first)) return [];
	if (!WRAPPERS.has(path.basename(first))) return [first];

	const wrapped = words.slice(at + 1).find(word => !WRAPPER_ARGUMENT.test(word));

	return [first, ...(wrapped && PROGRAM.test(wrapped) ? [wrapped] : [])];
};

// The programs a shell command runs: the commands of each piece between pipes, &&, || and ;, and of each $(...) and
// `...` inside one, not inside a heredoc's body or a quoted script (bun -e "..."), a line continued with \ read as one
export const programsOf = command =>
	command
		.replace(/\\\n/g, ' ')
		.replace(HEREDOC_BODY, '$2')
		.replace(QUOTED, "''")
		.split(/\|\||&&|\$\(|[|;\n`()]/)
		.flatMap(commandsOf)
		.map(word => path.basename(word));

const textOf = content =>
	typeof content === 'string'
		? content
		: (content ?? [])
				.filter(block => block.type === 'text')
				.map(block => block.text)
				.join('\n');

const isToolResult = content => Array.isArray(content) && content.some(block => block.type === 'tool_result');

const resultText = content => (typeof content === 'string' ? content : textOf(content));

// Claude Code's own words for a stop and a refusal, in the transcript. A refused tool call also leaves "[Request
// interrupted by user for tool use]", counted as the refusal it is, not as a stop besides.
const MARKER = /^\[Request interrupted/;
const INTERRUPTED = /^\[Request interrupted by user\]/;
const DECLINED = /tool use was rejected|doesn't want to proceed/i;
const ACTIVE_GAP_MS = 5 * 60 * 1000;

// One request's cost; a cache write without the 5m/1h split counted at the hour's rate, the TTL paude sessions use
const spentOn = usage => {
	const write5m = usage.cache_creation?.ephemeral_5m_input_tokens ?? 0;
	const write1h = usage.cache_creation?.ephemeral_1h_input_tokens ?? 0;
	const lumped = write5m || write1h ? 0 : (usage.cache_creation_input_tokens ?? 0);

	return Math.round(
		spentOf({
			input: usage.input_tokens ?? 0,
			read: usage.cache_read_input_tokens ?? 0,
			write5m,
			write1h: write1h + lumped,
			output: usage.output_tokens ?? 0,
		}),
	);
};

export const signalsOf = (lines, { id, cwd, at = new Date().toISOString(), host = os.hostname() } = {}) => {
	const signals = {
		id,
		at,
		host,
		cwd,
		title: null,
		started: null,
		ended: null,
		prompts: 0,
		models: {},
		tools: {},
		programs: {},
		skills: {},
		agents: {},
		commands: {},
		hookBlocks: {},
		permissionDenials: 0,
		compactions: 0,
		startContextChars: 0,
		tokens: { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 },
		// In base-input-token equivalents at the API's rates, as the session's meter counts it
		spent: 0,
		// Times the person stopped Claude mid-turn, and tool calls they turned down
		interruptions: 0,
		declined: 0,
		// Time with something happening: the gaps between lines, each counted up to ACTIVE_GAP_MS
		activeMs: 0,
	};
	let lastAt = null;
	// A reply streams in as several lines carrying the same message and the same usage: counted once
	const counted = new Set();

	for (const line of lines) {
		if (line.isSidechain) continue;
		if (line.timestamp) {
			const at = Date.parse(line.timestamp);

			if (lastAt !== null && at > lastAt) signals.activeMs += Math.min(at - lastAt, ACTIVE_GAP_MS);
			if (!Number.isNaN(at)) lastAt = at;
			signals.started ??= line.timestamp;
			signals.ended = line.timestamp;
		}
		if (line.type === 'ai-title' && line.aiTitle) signals.title = line.aiTitle;

		const { attachment, message } = line;

		if (line.type === 'system' && line.subtype === 'compact_boundary') signals.compactions += 1;
		if (attachment?.type === 'hook_success' && attachment.hookEvent === 'SessionStart')
			signals.startContextChars += attachment.content?.length ?? 0;
		if (attachment?.type === 'hook_blocking_error') add(signals.hookBlocks, attachment.hookName);
		if (attachment?.type === 'hook_permission_decision' && attachment.decision === 'deny')
			signals.permissionDenials += 1;

		if (line.type === 'user' && isToolResult(message?.content))
			signals.declined += message.content.filter(
				block => block.type === 'tool_result' && block.is_error && DECLINED.test(resultText(block.content)),
			).length;

		if (line.type === 'user' && message && !line.isMeta && !line.isCompactSummary && !isToolResult(message.content)) {
			const text = textOf(message.content);

			if (MARKER.test(text)) {
				if (INTERRUPTED.test(text)) signals.interruptions += 1;
				continue;
			}
			const command = /<command-name>\/?([^<\s]+)<\/command-name>/.exec(text)?.[1];

			if (command) add(signals.commands, command);
			else if (text.trim()) signals.prompts += 1;
		}

		if (line.type !== 'assistant' || !message) continue;

		// A <synthetic> reply is Claude Code's own (an error, an interruption), not a model's
		if (message.usage && !message.model?.startsWith('<') && !counted.has(message.id)) {
			counted.add(message.id);
			add(signals.models, message.model);
			signals.tokens.input += message.usage.input_tokens ?? 0;
			signals.tokens.cacheWrite += message.usage.cache_creation_input_tokens ?? 0;
			signals.tokens.cacheRead += message.usage.cache_read_input_tokens ?? 0;
			signals.tokens.output += message.usage.output_tokens ?? 0;
			signals.spent += spentOn(message.usage);
		}

		for (const block of Array.isArray(message.content) ? message.content : []) {
			if (block.type !== 'tool_use') continue;

			const input = block.input ?? {};

			add(signals.tools, block.name);
			if (block.name === 'Bash') for (const program of programsOf(input.command ?? '')) add(signals.programs, program);
			if (block.name === 'Skill') add(signals.skills, input.skill);
			if (block.name === 'Agent' || block.name === 'Task')
				add(signals.agents, input.subagent_type ?? 'general-purpose');
		}
	}

	return signals;
};

// Kept before the transcript goes, with how it ended (`outcome`: who deleted it, what it left open, where it came
// from); a session that never got a prompt has nothing worth keeping
export const keepSignals = async (id, cwd, outcome = {}) => {
	if (!file) return;

	const lines = await transcriptLines(id, cwd);

	if (!lines.length) return;

	await appendFile(file, `${JSON.stringify({ ...signalsOf(lines, { id, cwd }), ...outcome })}\n`);
};

// A tidy-up started: what it was handed, so what it deleted (each deleted session's `by`) can be read against it
export const noteTidy = async run => {
	if (!tidiesFile) return;
	await appendFile(tidiesFile, `${JSON.stringify({ at: new Date().toISOString(), ...run })}\n`);
};
