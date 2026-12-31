import { Notify } from '@vanilla-bean/components';

import byUrgency from '../shared/urgency';
import watchChanges, { lookedAt } from '../shared/watchChanges';
import { getRemotes, getWatching } from './api';
import { showNotification } from './notify';
import { updateTabTitle } from './tabTitle';
import { setServers } from './servers';
import { setWaitingSessions } from './waiting';

const CHECK_MS = 15_000;
// Other servers answer slower
const REMOTE_EVERY = 4;

const keyOf = session => (session.remote ? `${session.remote.url} ${session.id}` : session.id);

const alert = async (session, what) => {
	const where = [session.project, session.remote?.name].filter(Boolean).join(' · ');
	const url = session.remote ? '/#/' : `/#/sessions/${session.id}`;
	const shown = await showNotification({
		title: `${session.title || 'A session'}${what}`,
		// What Claude asks, when that's the news
		body: [what.trim() === 'needs you' && session.asking?.question, where].filter(Boolean).join('\n'),
		tag: `paude-watch-${keyOf(session)}`,
		url,
	});

	if (!shown && !document.hidden)
		new Notify({ intent: 'info', content: `${session.title || 'A session'}${what}`, timeout: 8000 });
};

export const startWatchAlerts = ({ remotes }) => {
	let previous = null;
	let checks = 0;
	let remoteWatched = [];

	const check = async () => {
		const here = (await getWatching()).body ?? [];

		if (remotes && checks % REMOTE_EVERY === 0) {
			const { body } = await getRemotes();

			// Failing, it answers with no list: the servers stay as last found
			if (Array.isArray(body)) {
				setServers(body);
				remoteWatched = body
					.filter(remote => !remote.error)
					.flatMap(remote => remote.watching.map(session => ({ ...session, remote })));
			}
		}
		checks += 1;

		const all = [...here, ...remoteWatched];
		// News from one waiting on its background work can wait with it
		const waiting = all
			.filter(session => session.status === 'waiting' || (session.unseen > 0 && !session.background))
			.sort(byUrgency);

		updateTabTitle({ waiting });
		setWaitingSessions(waiting, [...all].sort(byUrgency));

		const onScreen = session =>
			!session.remote && window.location.hash === `#/sessions/${session.id}` && !document.hidden;

		for (const { session, what } of watchChanges({ previous, sessions: all, keyOf, onScreen })) {
			await alert(session, what === 'needs you' ? ` ${what}` : `: ${what}`);
		}

		previous = lookedAt(previous, all, keyOf);
	};

	check();
	setInterval(check, CHECK_MS);
};
