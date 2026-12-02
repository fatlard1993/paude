import { ensureLocalServer } from './servers';

// What `paude signals` prints of the summary: how sessions ended and what they left open, what tidy-ups and the sweep
// did, then what the setup costs and what gets reached for

const hours = ms => `${(ms / 3_600_000).toFixed(1)}h`;
const millions = tokens => `${(tokens / 1_000_000).toFixed(1)}M`;
const listed = (title, rows) =>
	rows.length ? [`${title}:`, ...rows.map(({ name, uses, sessions }) => `  ${name}  ${uses} (in ${sessions})`)] : [];

export const formatSignals = summary => {
	if (!summary.sessions && !summary.tidies.length && !summary.sweep)
		return 'No session has been deleted since paude began keeping signals, and no tidy-up or sweep has run.';

	const lost = summary.lostWithOpen;
	const punted = summary.puntedWithOpen;
	const who = Object.entries(summary.deletedBy)
		.map(([by, count]) => `${count} by ${by}`)
		.join(', ');

	return [
		`${summary.sessions} sessions deleted since ${summary.since?.slice(0, 10) ?? 'never'}${who ? ` (${who})` : ''}.`,
		`Deleted with something still open, outside a tidy-up: ${lost.sessions} of the ${summary.openRead} whose open work was read (questions ${lost.questions}, put off ${lost.deferred}, written down nowhere ${lost.unrecorded}, unpushed commits ${lost.unpushed}, uncommitted changes ${lost.uncommitted}).`,
		`Let go by a tidy-up with something still open: ${punted.sessions}.`,
		'',
		...(summary.tidies.length
			? [
					'Tidy-ups:',
					...summary.tidies.map(
						run =>
							`  ${run.at?.slice(0, 16).replace('T', ' ')}  ${run.projects.join(', ')}: handed ${run.sessions}, ${run.withOpen} with open work; deleted ${run.deleted}, ${run.punted} of them let go with something open`,
					),
					'',
				]
			: []),
		...(summary.sweep
			? [
					`Last sweep ${summary.sweep.at.slice(0, 16).replace('T', ' ')}: ${summary.sweep.deleted} deleted, ${summary.sweep.held} held${summary.sweep.heldFor.length ? ` (${summary.sweep.heldFor.map(({ reason, sessions }) => `${sessions} for ${reason}`).join(', ')})` : ''}.`,
					'',
				]
			: []),
		...(summary.measured
			? [
					`Of the ${summary.measured} measured: spent ${millions(summary.spent)} base-input-token equivalents over ${hours(summary.activeMs)} active; stopped mid-turn ${summary.interruptions} times; ${summary.declined} steps turned down.`,
				]
			: []),
		`${summary.prompts} prompts; ${summary.permissionDenials} denied by permission hooks; ${summary.compactions} compactions; ${summary.startContextChars} characters of context at start, on average.`,
		'',
		...listed('Tools', summary.tools),
		...listed('Programs', summary.programs),
		...listed('Skills', summary.skills),
		...listed('Agents', summary.agents),
		...listed('Commands', summary.commands),
		...listed('Hooks that pushed back', summary.hookBlocks),
	]
		.join('\n')
		.trimEnd();
};

// This machine's paude's signals, as text or, with --json, as the summary itself for a script or a Claude to read
export const showSignals = async args => {
	const server = await ensureLocalServer();
	const response = await fetch(`${server.url}/api/signals`, { headers: { authorization: `Bearer ${server.token}` } });

	if (!response.ok) throw new Error(`This machine's paude answered ${response.status}.`);

	const summary = await response.json();

	console.log(args.includes('--json') ? JSON.stringify(summary, null, 2) : formatSignals(summary));
};
