import { readFile } from 'fs/promises';

import { lastSweep } from './sweep';
import { signalsFiles } from './sessionSignals';

// What the signals deleted sessions left say, read together: what the setup costs and what earns its place, how
// sessions end (who deleted them, and what they still had open when they went), what each tidy-up was handed and what
// it deleted, and what the last sweep held back. Counts only, as the signals are.

const TOP = 15;

const linesOf = async file =>
	file
		? (await readFile(file, 'utf8').catch(() => ''))
				.split('\n')
				.filter(Boolean)
				.flatMap(line => {
					try {
						return [JSON.parse(line)];
					} catch {
						return [];
					}
				})
		: [];

// { name: { uses, sessions } }, the most used first, TOP of them
const tally = (records, field) => {
	const counts = {};

	for (const record of records)
		for (const [name, uses] of Object.entries(record[field] ?? {})) {
			counts[name] ??= { name, uses: 0, sessions: 0 };
			counts[name].uses += uses;
			counts[name].sessions += 1;
		}

	return Object.values(counts)
		.toSorted((a, b) => b.uses - a.uses)
		.slice(0, TOP);
};

const sum = (records, of) => records.reduce((total, record) => total + (of(record) ?? 0), 0);

// Who deleted it, by kind: a person, a tidy-up's (or any session's) Claude, the sweep, a short life running out; older
// records, from before who deleted was kept, as unknown
export const deletedBy = by => {
	if (!by) return 'unknown';

	return by.startsWith('session ') ? 'session' : by;
};

// What a deleted session still had open when it went, by kind (unread turns are unknown rather than open, so left out)
const leftOpen = record => {
	const open = record.open ?? {};

	return {
		questions: open.questions ?? 0,
		deferred: open.deferred ?? 0,
		unrecorded: open.unrecorded ?? 0,
		unpushed: open.git?.unpushed ?? 0,
		uncommitted: open.git?.uncommitted ?? 0,
	};
};

const hadOpen = record => Object.values(leftOpen(record)).some(Boolean);

const OPEN_KINDS = ['questions', 'deferred', 'unrecorded', 'unpushed', 'uncommitted'];

const openTotals = records =>
	Object.fromEntries(OPEN_KINDS.map(kind => [kind, sum(records, record => leftOpen(record)[kind])]));

export const summarize = ({ signals, tidies, sweep }) => {
	const byWho = {};

	for (const record of signals) byWho[deletedBy(record.by)] = (byWho[deletedBy(record.by)] ?? 0) + 1;

	// A tidy-up's deletion is the person going over what was still open and letting it go: punted, not lost
	const tidyDeleters = new Set(tidies.map(run => `session ${run.id}`));
	const withOpen = signals.filter(hadOpen);
	const punted = withOpen.filter(record => tidyDeleters.has(record.by));
	const lost = withOpen.filter(record => !tidyDeleters.has(record.by));
	const heldReasons = {};

	for (const reasons of Object.values(sweep?.held ?? {}))
		for (const reason of reasons) {
			const kind = reason.replace(/^\d+ /, '');

			heldReasons[kind] = (heldReasons[kind] ?? 0) + 1;
		}

	// Older records, from before these were kept, are left out of them rather than counted as none
	const measured = signals.filter(record => 'spent' in record);
	const openRead = signals.filter(record => record.open);

	return {
		sessions: signals.length,
		measured: measured.length,
		openRead: openRead.length,
		since: signals[0]?.at ?? null,
		spent: sum(measured, record => record.spent),
		activeMs: sum(measured, record => record.activeMs),
		prompts: sum(signals, record => record.prompts),
		interruptions: sum(measured, record => record.interruptions),
		declined: sum(measured, record => record.declined),
		permissionDenials: sum(signals, record => record.permissionDenials),
		compactions: sum(signals, record => record.compactions),
		startContextChars: signals.length
			? Math.round(sum(signals, record => record.startContextChars) / signals.length)
			: 0,
		models: tally(signals, 'models'),
		tools: tally(signals, 'tools'),
		programs: tally(signals, 'programs'),
		skills: tally(signals, 'skills'),
		agents: tally(signals, 'agents'),
		commands: tally(signals, 'commands'),
		hookBlocks: tally(signals, 'hookBlocks'),
		deletedBy: byWho,
		// Deleted with something still open and no tidy-up to let it go: what was lost with them, as counts
		lostWithOpen: { sessions: lost.length, ...openTotals(lost) },
		puntedWithOpen: { sessions: punted.length, ...openTotals(punted) },
		tidies: tidies.map(run => {
			const deleted = signals.filter(record => record.by === `session ${run.id}`);

			return {
				...run,
				deleted: deleted.length,
				punted: deleted.filter(hadOpen).length,
			};
		}),
		sweep: sweep && {
			at: sweep.at,
			deleted: sweep.deleted.length,
			held: Object.keys(sweep.held).length,
			heldFor: Object.entries(heldReasons)
				.map(([reason, sessions]) => ({ reason, sessions }))
				.toSorted((a, b) => b.sessions - a.sessions),
		},
	};
};

export const signalsSummary = async () => {
	const { signals, tidies } = signalsFiles();

	return summarize({ signals: await linesOf(signals), tidies: await linesOf(tidies), sweep: lastSweep() });
};

const counted = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

// What past deletions outside a tidy-up took while it was still open, and what the sweep is holding, as the lines a
// tidy brief opens with; none when there's nothing to say
export const tidyLookBack = summary => {
	const { lostWithOpen: lost, sweep } = summary;
	const kinds = [
		lost.questions && counted(lost.questions, 'question'),
		lost.deferred && `${lost.deferred} put off`,
		lost.unrecorded && `${lost.unrecorded} written down nowhere`,
		lost.unpushed && counted(lost.unpushed, 'unpushed commit'),
		lost.uncommitted && counted(lost.uncommitted, 'uncommitted change'),
	].filter(Boolean);

	return [
		lost.sessions &&
			`Before now, ${counted(lost.sessions, 'session')} went with something still open (${kinds.join(', ')}). Look hardest for those kinds here.`,
		sweep?.held &&
			`paude's daily sweep is holding ${counted(sweep.held, 'old session')} for what ${sweep.held === 1 ? 'it' : 'they'} left open (${sweep.heldFor
				.slice(0, 4)
				.map(({ reason, sessions }) => `${sessions} for ${reason}`)
				.join(', ')}): a tidy-up is how they get settled.`,
	].filter(Boolean);
};
