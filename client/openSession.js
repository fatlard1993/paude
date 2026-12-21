import { Notify } from '@vanilla-bean/components';

import { openRemote } from './api';

// A session's own page, on this paude or, already logged in, on another: { name, url } with no url for this one
export const openSessionOn = async (id, { name, url } = {}) => {
	if (!url) return void (window.location.hash = `#/sessions/${id}`);

	const { body, response } = await openRemote(url, { sessionId: id });

	if (response?.ok) window.location.href = body.link;
	else new Notify({ intent: 'danger', content: `Could not reach ${name}.` });
};
