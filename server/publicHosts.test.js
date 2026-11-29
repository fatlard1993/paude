import { mkdir, mkdtemp, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { expect, test } from 'bun:test';

import { serve } from '@vanilla-bean/components/app';

import { publicHostOf, publicHosts, refreshPublicHosts } from './publicHosts';

test('the public name is the host publicUrl is at, without its port', () => {
	expect(publicHostOf({ publicUrl: 'https://workbook.tail1234.ts.net' })).toBe('workbook.tail1234.ts.net');
	expect(publicHostOf({ publicUrl: 'https://paude.example.com:8443' })).toBe('paude.example.com');
	expect(publicHostOf({ publicUrl: 'http://workbook.local' })).toBeNull();
	expect(publicHostOf({})).toBeNull();
});

test('a publicUrl written after paude started is answered to by its name', async () => {
	const config = await mkdtemp(path.join(os.tmpdir(), 'paude-public-hosts-'));
	const before = process.env.XDG_CONFIG_HOME;

	process.env.XDG_CONFIG_HOME = config;
	await mkdir(path.join(config, 'paude'));
	await refreshPublicHosts();

	const server = await serve({ router: () => new Response('ok'), hostname: '127.0.0.1', port: 0, hosts: publicHosts });
	const status = async host => (await fetch(`http://127.0.0.1:${server.port}/`, { headers: { host } })).status;

	try {
		expect(await status('workbook.tail1234.ts.net')).toBe(421);
		await writeFile(
			path.join(config, 'paude', 'server.json'),
			JSON.stringify({ publicUrl: 'https://workbook.tail1234.ts.net' }),
		);
		await refreshPublicHosts();
		expect(await status('workbook.tail1234.ts.net')).toBe(200);
		expect(await status('evil.example.com')).toBe(421);
	} finally {
		server.stop(true);
		if (before === undefined) delete process.env.XDG_CONFIG_HOME;
		else process.env.XDG_CONFIG_HOME = before;
		await rm(config, { recursive: true, force: true });
	}
});
