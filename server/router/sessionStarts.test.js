import { expect, test } from 'bun:test';

import { howOf } from './sessionStarts';

test('a new worktree can start on a pull request or a branch, and --from needs the worktree it puts there', () => {
	// A forwarded start's `from` is the session that asked, not where a worktree starts
	expect(howOf({ from: { id: 'asker' } })).toEqual({});
	expect(howOf({ worktree: 'review-12', worktreeFrom: ' #12 ' })).toEqual({ worktree: 'review-12', worktreeFrom: '#12' });
	expect(howOf({ worktree: 'review-12', worktreeFrom: 'https://github.com/me/app/pull/12' })).toEqual({
		worktree: 'review-12',
		worktreeFrom: 'https://github.com/me/app/pull/12',
	});
	expect(howOf({ worktree: 'theirs', worktreeFrom: 'ana/lock' })).toEqual({ worktree: 'theirs', worktreeFrom: 'ana/lock' });
	expect(howOf({ worktreeFrom: '#12' }).refused).toContain('--worktree');
	expect(howOf({ worktree: 'x', worktreeFrom: 'a b' }).refused).toContain('pull request');
	expect(howOf({ worktree: 'x', model: 'nope' }).refused).toContain('model');
});
