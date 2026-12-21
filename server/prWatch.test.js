import { expect, test } from 'bun:test';

import { compare, itemOf, layerOf } from './prWatch';

const person = login => ({ __typename: 'User', login });
const bot = login => ({ __typename: 'Bot', login });
const said = (author, createdAt) => ({ author, createdAt, url: `https://github.com/me/app/pull/1#${createdAt}` });

const node = (more = {}) => ({
	number: 1,
	title: 'Lock per user',
	url: 'https://github.com/me/app/pull/1',
	isDraft: false,
	headRefName: 'lock',
	headRefOid: 'aaa',
	mergeable: 'MERGEABLE',
	reviewDecision: null,
	repository: { nameWithOwner: 'me/app' },
	author: person('me'),
	commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS', contexts: { nodes: [] } } } }] },
	reviewThreads: { nodes: [] },
	latestReviews: { nodes: [] },
	comments: { nodes: [] },
	...more,
});

const failingOn = (...names) => ({
	commits: {
		nodes: [
			{
				commit: {
					statusCheckRollup: {
						state: 'FAILURE',
						contexts: { nodes: [...names.map(name => ({ name, conclusion: 'FAILURE' })), { name: 'lint', conclusion: 'SUCCESS' }] },
					},
				},
			},
		],
	},
});

const read = (...items) => ({ items, truncated: [] });
const mine = more => itemOf(node(more), 'mine', 'me');
const kinds = (before, after) => compare(before, after).changes.map(change => change.kind);

test("a pull request of the person's as the states worth hearing a change in", () => {
	expect(mine(failingOn('test', 'build'))).toMatchObject({
		key: 'me/app#1',
		ci: 'failing',
		failing: ['build', 'test'],
		merge: 'clean',
		review: 'none',
		heard: null,
		unresolved: 0,
	});
	expect(
		mine({
			commits: {
				nodes: [{ commit: { statusCheckRollup: { state: 'ERROR', contexts: { nodes: [{ context: 'ci/deploy', state: 'ERROR' }] } } } }],
			},
		}).failing,
	).toEqual(['ci/deploy']);
	expect(mine({ commits: { nodes: [{ commit: { statusCheckRollup: null } }] } }).ci).toBe('none');
	expect(mine({ mergeable: 'UNKNOWN', reviewDecision: 'CHANGES_REQUESTED' })).toMatchObject({ merge: 'unknown', review: 'changes' });
});

test("what was heard is the latest from a person who isn't the author, a bot, or an account named as one", () => {
	const talk = node({
		comments: { nodes: [said(person('ana'), '2026-12-01'), said(bot('github-actions'), '2026-12-09'), said(person('me'), '2026-12-08')] },
		latestReviews: { nodes: [{ author: person('bo'), submittedAt: '2026-12-03', url: 'review' }] },
		reviewThreads: {
			nodes: [
				{ isResolved: false, comments: { nodes: [said(person('buildbot'), '2026-12-07')] } },
				{ isResolved: true, comments: { nodes: [said(person('cy'), '2026-12-05')] } },
			],
		},
	});

	expect(itemOf(talk, 'mine', 'me', ['buildbot'])).toMatchObject({ heard: { at: '2026-12-05', from: 'cy' }, unresolved: 1 });
	expect(itemOf(talk, 'mine', 'me', ['BuildBot']).heard.from).toBe('cy');
	expect(itemOf(talk, 'mine', 'me').heard).toMatchObject({ at: '2026-12-07', from: 'buildbot' });
});

test('the first read is where changes count from, so it reports none', () => {
	expect(compare(null, read(mine(failingOn('test')))).changes).toEqual([]);
});

test('checks that start failing are said once, and again only for a check newly failing', () => {
	const green = read(mine());
	const red = read(mine(failingOn('test')));

	expect(compare(green, red).changes).toEqual([
		expect.objectContaining({ kind: 'failing', key: 'me/app#1', checks: ['test'] }),
	]);
	expect(kinds(red, red)).toEqual([]);
	expect(compare(red, read(mine(failingOn('test', 'build')))).changes[0]).toMatchObject({ kind: 'failing', checks: ['build'] });
	expect(kinds(red, green)).toEqual(['passing']);
});

test("a conflict, and its clearing; unknown mergeability keeps the last known, so it doesn't flap", () => {
	const clean = read(mine());
	const conflict = read(mine({ mergeable: 'CONFLICTING' }));
	const unknown = read(mine({ mergeable: 'UNKNOWN' }));

	expect(kinds(clean, conflict)).toEqual(['conflict']);
	expect(compare(conflict, unknown).kept.items[0].merge).toBe('conflict');
	expect(kinds(conflict, unknown)).toEqual([]);
	expect(kinds(compare(conflict, unknown).kept, clean)).toEqual(['mergeable']);
});

test('reviews: changes requested, approved, and ready to merge in place of approved when nothing else stands', () => {
	const none = read(mine());

	expect(kinds(none, read(mine({ reviewDecision: 'CHANGES_REQUESTED' })))).toEqual(['changes-requested']);
	expect(kinds(none, read(mine({ reviewDecision: 'APPROVED' })))).toEqual(['ready']);
	expect(kinds(none, read(mine({ reviewDecision: 'APPROVED', mergeable: 'CONFLICTING' })))).toEqual(['conflict', 'approved']);
	expect(kinds(none, read(mine({ reviewDecision: 'APPROVED', isDraft: true })))).toEqual(['approved']);
});

test('feedback is something new from a person since the last read', () => {
	const once = read(mine({ comments: { nodes: [said(person('ana'), '2026-12-01')] } }));
	const twice = read(mine({ comments: { nodes: [said(person('ana'), '2026-12-01'), said(person('bo'), '2026-12-02')] } }));

	expect(kinds(read(mine()), once)).toEqual(['feedback']);
	expect(kinds(once, once)).toEqual([]);
	expect(compare(once, twice).changes).toEqual([expect.objectContaining({ kind: 'feedback', from: 'bo', at: '2026-12-02' })]);
});

test("a pull request of the person's first seen with something to say says it", () => {
	expect(kinds(read(), read(mine(failingOn('test'))))).toEqual(['failing']);
	expect(kinds(read(), read(mine()))).toEqual([]);
});

test('one gone from the search is closed, unless the search found more than it read', () => {
	expect(kinds(read(mine()), read())).toEqual(['closed']);
	expect(kinds(read(mine()), { items: [], truncated: ['mine'] })).toEqual([]);
});

test('a review asked of the person: when it is asked, and when its author pushes more while it waits', () => {
	const asked = more => itemOf(node({ author: person('ana'), ...more }), 'asked', 'me');

	expect(asked()).not.toHaveProperty('ci');
	expect(compare(read(), read(asked())).changes).toEqual([
		expect.objectContaining({ kind: 'requested', key: 'me/app#1', author: 'ana' }),
	]);
	expect(kinds(read(asked()), read(asked()))).toEqual([]);
	expect(kinds(read(asked()), read(asked({ headRefOid: 'bbb' })))).toEqual(['pushed']);
	expect(kinds(read(asked()), read())).toEqual([]);
});

test('what needs looking into goes to the watch, the rest paude says itself', () => {
	expect(['failing', 'conflict', 'changes-requested', 'feedback', 'requested'].map(kind => layerOf({ kind }))).toEqual(
		Array(5).fill('look'),
	);
	expect(['passing', 'mergeable', 'approved', 'ready', 'closed', 'pushed'].map(kind => layerOf({ kind }))).toEqual(
		Array(6).fill('say'),
	);
});
