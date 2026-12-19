import { expect, test } from 'bun:test';

import { setWatchSession, watchOfSession } from './watchSessions';

test("a session is known as its watch's, and no longer once the watch has another", () => {
	setWatchSession('oncall-test', 's1');
	expect(watchOfSession('s1')).toBe('oncall-test');
	setWatchSession('oncall-test', 's2');
	expect(watchOfSession('s1')).toBeNull();
	expect(watchOfSession('s2')).toBe('oncall-test');
	setWatchSession('oncall-test', null);
	expect(watchOfSession('s2')).toBeNull();
});
