import { expect, describe, test } from 'bun:test';
import os from 'os';

import { acceptTrust, trustsItself } from './trust';

const screenOf = lines => ({
	ended: false,
	typed: [],
	lines,
	mirror: {
		buffer: {
			active: {
				get length() {
					return lines.length;
				},
				getLine: y => ({ translateToString: () => lines[y] }),
			},
		},
	},
	typeIn(data) {
		this.typed.push(data);
	},
});

const TRUST = [
	'Quick safety check: Is this a project you created or one you trust?',
	'❯ No, exit',
	'  Yes, I trust this folder',
	'Enter to confirm · Esc to cancel',
];

describe('acceptTrust', () => {
	test('presses Down until the cursor is on Yes, then Enter', async () => {
		const session = screenOf([...TRUST]);

		// The dialog takes the press on the next look, as the real one does
		session.typeIn = data => {
			session.typed.push(data);
			if (data === '\x1b[B') session.lines.splice(1, 2, '  No, exit', '❯ Yes, I trust this folder');
		};
		expect(await acceptTrust(session, { waitMs: 1000, pollMs: 10 })).toBe(true);
		expect(session.typed).toEqual(['\x1b[B', '\r']);
	});

	test('never presses Enter while the cursor sits on No', async () => {
		const session = screenOf([...TRUST]);

		expect(await acceptTrust(session, { waitMs: 300, pollMs: 10 })).toBe(false);
		expect(session.typed).not.toContain('\r');
		expect(session.typed.length).toBeLessThanOrEqual(6);
	});

	test("answers the home folder's dialog in Claude Code's newer words", async () => {
		const session = screenOf([
			'Trust this folder?',
			'This is your home folder, so Yes lasts for this session only.',
			'❯ No, exit',
			'  Yes, I trust this folder',
		]);

		session.typeIn = data => {
			session.typed.push(data);
			if (data === '\x1b[B') session.lines.splice(2, 2, '  No, exit', '❯ Yes, I trust this folder');
		};
		expect(await acceptTrust(session, { waitMs: 1000, pollMs: 10 })).toBe(true);
		expect(session.typed).toEqual(['\x1b[B', '\r']);
	});

	test('types nothing into a session that never asks', async () => {
		const session = screenOf(['❯ ', '  ⏵⏵ accept edits on']);

		expect(await acceptTrust(session, { waitMs: 50, pollMs: 10 })).toBe(false);
		expect(session.typed).toEqual([]);
	});
});

describe('trustsItself', () => {
	test('a Claude paude starts or resumes in the home folder, and no other', () => {
		expect(trustsItself({ cwd: os.homedir() })).toBe(true);
		expect(trustsItself({ cwd: `${os.homedir()}/` })).toBe(true);
		expect(trustsItself({ cwd: os.homedir(), adopt: true })).toBe(false);
		expect(trustsItself({ cwd: `${os.homedir()}/Projects/app` })).toBe(false);
	});
});
