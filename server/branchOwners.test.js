import { expect, test } from 'bun:test';

import { ownersOf, slugOf } from './branchOwners';

test("a GitHub origin's owner/name, lowercased; another host's is none", () => {
	expect(slugOf('github.com/Me/App')).toBe('me/app');
	expect(slugOf('gitlab.com/me/app')).toBeNull();
	expect(slugOf('')).toBeNull();
});

test("the sessions on the pull request's branch in a project that is its repository, running first, then the latest", () => {
	const session = (id, more) => ({ id, title: id, gitBranch: 'lock', project: 'app', live: false, lastModified: 1, ...more });
	const repos = { app: 'me/app', 'app-fork': 'ana/app', other: 'me/other' };
	const sessions = [
		session('old'),
		session('new', { lastModified: 5 }),
		session('running', { live: true, status: 'ready' }),
		session('elsewhere', { project: 'app-fork' }),
		session('another-branch', { gitBranch: 'main' }),
	];

	expect(ownersOf({ repo: 'Me/App', branch: 'lock' }, sessions, repos)).toEqual({
		sessions: [
			expect.objectContaining({ id: 'running', live: true }),
			expect.objectContaining({ id: 'new' }),
			expect.objectContaining({ id: 'old' }),
		],
		projects: ['app'],
	});
	expect(ownersOf({ repo: 'me/app', branch: 'gone' }, sessions, repos)).toEqual({ sessions: [], projects: ['app'] });
	expect(ownersOf({ repo: 'me/nowhere', branch: 'lock' }, sessions, repos)).toEqual({ sessions: [], projects: [] });
});
