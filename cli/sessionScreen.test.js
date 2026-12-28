import { expect, test } from 'bun:test';

import { parseScreen } from './sessionScreen';

test('paude screen takes one session, and --json on either side of it', () => {
	expect(parseScreen(['abc'])).toEqual({ id: 'abc', json: false });
	expect(parseScreen(['--json', 'vps:abc'])).toEqual({ id: 'vps:abc', json: true });
	expect(parseScreen(['abc', '--json'])).toEqual({ id: 'abc', json: true });
	expect(parseScreen([]).error).toBeDefined();
	expect(parseScreen(['abc', 'def']).error).toBeDefined();
	expect(parseScreen(['abc', '--follow'])).toEqual({ error: 'Not understood: --follow' });
});
