import { expect, test } from 'bun:test';

import { pageFromElsewhere } from './sessionStarts';

test("another paude's page is shown only at an address that leads somewhere from here", () => {
	expect(pageFromElsewhere('https://40.160.139.189/#/sessions/a')).toBe('https://40.160.139.189/#/sessions/a');
	expect(pageFromElsewhere('https://dellbook.home/#/sessions/a')).toBe('https://dellbook.home/#/sessions/a');
	for (const page of ['http://127.0.0.1:8044/#/sessions/a', 'http://localhost:8044/#/sessions/a', 'http://[::1]:8044/'])
		expect(pageFromElsewhere(page)).toBeNull();
	expect(pageFromElsewhere('')).toBeNull();
});
