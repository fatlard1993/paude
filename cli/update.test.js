import { describe, expect, test } from 'bun:test';

import { chosen } from './update';

const servers = [
	{ url: 'http://127.0.0.1:8044', label: 'This machine', name: 'dellbook' },
	{ url: 'https://40.160.139.189', label: '40.160.139.189', name: 'vps' },
	{ url: 'https://Chases-MacBook-Pro.local:9443', label: 'chases-macbook-pro.local:9443', name: 'workbook' },
	{ url: 'https://arcade.home', alias: 'htpc', label: 'htpc', name: null },
];
const urls = asked => chosen(servers, asked).servers.map(({ url }) => url);

describe('chosen', () => {
	test('every server when none is named', () => {
		expect(urls([])).toEqual(servers.map(({ url }) => url));
	});

	test('by the name its paude goes by, its alias, its host or its address, any case', () => {
		expect(urls(['VPS', 'htpc'])).toEqual(['https://40.160.139.189', 'https://arcade.home']);
		expect(urls(['chases-macbook-pro.local'])).toEqual(['https://Chases-MacBook-Pro.local:9443']);
		expect(urls(['https://arcade.home/'])).toEqual(['https://arcade.home']);
	});

	test('names nothing has are given back', () => {
		expect(chosen(servers, ['vps', 'toaster']).unknown).toEqual(['toaster']);
	});
});
