import { allServers, api } from './servers';

const POLL_MS = 3000;
const LONGEST_MS = 15 * 60_000;

// What a server can be asked for by: its login's alias, its address or host, or the name its paude goes by
const callsOf = ({ url, alias, label, name }) =>
	[alias, label, name, url, new URL(url).host, new URL(url).hostname].filter(Boolean).map(call => call.toLowerCase());

// The servers `asked` names, each by any of its calls, or all of them when none is named; and the names nothing has
export const chosen = (servers, asked) => {
	if (!asked.length) return { servers, unknown: [] };

	const wanted = asked.map(call => call.toLowerCase().replace(/\/$/, ''));

	return {
		servers: servers.filter(server => callsOf(server).some(call => wanted.includes(call))),
		unknown: asked.filter((_, at) => !servers.some(server => callsOf(server).includes(wanted[at]))),
	};
};

// Asked again until its run has ended; unanswered while the run restarts it, which isn't the end
const finished = async server => {
	for (const until = Date.now() + LONGEST_MS; Date.now() < until;) {
		await Bun.sleep(POLL_MS);

		const state = await api(server, '/api/machine/update').catch(() => null);

		if (state && !state.running && state.last?.exit !== null && state.last?.exit !== undefined) return state;
	}

	return null;
};

// One server brought up to what it would pull: a line for how it went, and the run's output when it failed
const updateOne = async server => {
	const state = await api(server, '/api/machine/update?fresh=1');

	if (state.kind === 'development') return 'runs from a checkout, which updates as it is saved; pull it there';
	if (state.kind !== 'installed') return 'was started by hand, not by the installer; run scripts/install.sh there';
	if (state.running) return 'is already updating';
	if (state.fetchFailed) {
		process.exitCode = 1;

		return `couldn't ask its remote what's new (${state.fetchFailed}), at ${state.head}`;
	}
	if (!state.behind) return `is up to date (${state.head})`;

	await api(server, '/api/machine/update', { method: 'POST' });
	console.log(`${server.label}: updating, ${state.behind} commit${state.behind === 1 ? '' : 's'} behind`);

	const after = await finished(server);

	if (!after) return 'has not said how its update ended; paude web shows its log';
	if (after.last.exit !== 0) {
		process.exitCode = 1;

		return `failed (exit ${after.last.exit}):\n${after.last.log.replace(/^/gm, '  ')}`;
	}

	return `updated, ${state.head} → ${after.head}`;
};

// paude update [server...]: this machine's paude and every server logged into, or those named, all at once
const update = async asked => {
	const everyone = await Promise.all(
		(await allServers()).map(async server => {
			const name = await api(server, '/api/auth').then(
				answer => answer.name,
				() => null,
			);

			// Shown by the name its paude goes by when no alias was given it, rather than by its address
			return { ...server, name, label: server.local || server.alias ? server.label : (name ?? server.label) };
		}),
	);
	const { servers, unknown } = chosen(everyone, asked);

	for (const call of unknown) console.error(`Not logged in to anything called ${call}.`);
	if (unknown.length) process.exitCode = 1;

	await Promise.all(
		servers.map(async server => {
			const said = await updateOne(server).catch(error => {
				process.exitCode = 1;

				return `couldn't be updated: ${error.message}`;
			});

			console.log(`${server.label}: ${said}`);
		}),
	);
};

export default update;
