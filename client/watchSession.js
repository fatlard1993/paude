import { Notify } from '@vanilla-bean/components';

import { getWatch, setWatch } from './api';

// The pull request watch's session, to open on its Watch panel: started first when the watch has none, which reads
// GitHub before it starts. Its id, or null when it couldn't be had, said.
export const watchSession = async () => {
	const { body, response } = await getWatch();

	if (response?.ok && body.session && !body.sessionGone) return body.session;
	if (!response?.ok) {
		new Notify({ intent: 'danger', content: `Could not read the watch: the server answered ${response?.status}.` });

		return null;
	}
	new Notify({
		intent: 'info',
		content: `${body.sessionGone ? "The watch's session was deleted, so a new one starts" : 'The watch starts'}: reading your pull requests from GitHub first, several seconds.`,
	});

	const started = await setWatch(true);

	if (started.response?.ok) return started.body.session;
	new Notify({
		intent: 'danger',
		content: `The watch could not be started: ${(typeof started.body === 'string' && started.body) || `the server answered ${started.response?.status}`}.`,
	});

	return null;
};
