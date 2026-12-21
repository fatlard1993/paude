import { expect, test } from 'bun:test';

import withoutSuspendKey from './suspendKey';

test('Ctrl+Z never reaches Claude, however the terminal sends it', () => {
	for (const key of [
		'\x1a',
		'\x1b[122;5u',
		'\x1b[122;5:1u',
		'\x1b[122;5:3u',
		'\x1b[122:90;5u',
		'\x1b[122;69u',
		'\x1b[122;5;122u',
		'\x1b[27;5;122~',
	]) {
		expect(withoutSuspendKey(key)).toBe('');
	}
});

test('Ctrl+Z is taken out of the keys around it, which go on', () => {
	expect(withoutSuspendKey('ab\x1acd\x1b[122;5uef')).toBe('abcdef');
});

test('z with other modifiers, and other Ctrl keys, go through', () => {
	for (const keys of [
		'z',
		'\x1b[122u',
		'\x1b[122;6u',
		'\x1b[122;3u',
		'\x1b[27;6;122~',
		'\x1b[121;5u',
		'\x03',
		'\x1b[1;5D',
	]) {
		expect(withoutSuspendKey(keys)).toBe(keys);
	}
});
