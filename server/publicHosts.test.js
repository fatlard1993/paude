import { expect, test } from 'bun:test';

import { serve } from '@vanilla-bean/components/app';

import { publicHostOf } from './publicHosts';

test('the public name is the host publicUrl is at, without its port', () => {
	expect(publicHostOf({ publicUrl: 'https://workbook.tail1234.ts.net' })).toBe('workbook.tail1234.ts.net');
	expect(publicHostOf({ publicUrl: 'https://paude.example.com:8443' })).toBe('paude.example.com');
	expect(publicHostOf({ publicUrl: 'http://workbook.local' })).toBeNull();
	expect(publicHostOf({})).toBeNull();
});

// publicHosts is kept current in place, which works only while serve checks the array it was given on each request
test('a name put into the hosts serve was given, after it started, is answered to', async () => {
	const hosts = [];
	const server = await serve({ router: () => new Response('ok'), hostname: '127.0.0.1', port: 0, hosts });
	const status = async host =>
		(await fetch(`http://127.0.0.1:${server.port}/`, { headers: { host } })).status;

	try {
		expect(await status('workbook.tail1234.ts.net')).toBe(421);
		hosts.push('workbook.tail1234.ts.net');
		expect(await status('workbook.tail1234.ts.net')).toBe(200);
		expect(await status('evil.example.com')).toBe(421);
	} finally {
		server.stop(true);
	}
});
