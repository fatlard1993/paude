import { expect, test } from 'bun:test';

import { checkoutPlace, placed } from './place';

test("a pod's git is asked of its own repository, on its own paude: one nested in its project, a worktree, or another paude's", () => {
	const asked = checkout => {
		const [url, { urlParameters, searchParameters }] = placed(checkoutPlace(checkout), '/git/status');

		return [url, urlParameters.project, searchParameters?.checkout];
	};
	const route = '/api/projects/:project/git/status';

	expect(asked({ project: 'app', root: '/w/app', path: '' })).toEqual([route, 'app', undefined]);
	expect(asked({ project: 'mods', root: '/w/mods/lamp', path: 'lamp' })).toEqual([route, 'mods', '/w/mods/lamp']);
	// One a session works in comes without its path from the project
	expect(asked({ project: 'app', root: '/w/side' })).toEqual([route, 'app', '/w/side']);
	expect(asked({ project: 'mods', root: '/w/mods/lamp', path: 'lamp', remote: { url: 'https://vps' } })).toEqual([
		`/api/remotes/at/${encodeURIComponent('https://vps')}${route}`,
		'mods',
		'/w/mods/lamp',
	]);
});
