import { mkdtemp, stat } from 'fs/promises';
import os from 'os';
import { join } from 'path';
import { expect, test } from 'bun:test';

import {
	HANDOVER_WAIT_SECONDS,
	HOOK_EVENTS,
	hookSecret,
	hookSettings,
	loadHookSecret,
	setHookAddress,
	soundsAddress,
} from './hookSettings';

// Recorded from Claude Code 2.1.291 (paths and ids dropped). Declining the permission prompt sent no hook at all,
// which is why typing into a waiting session clears it (PtySession.input).
const RECORDED = [
	{ hook_event_name: 'UserPromptSubmit' },
	{ hook_event_name: 'Notification', message: 'Claude needs your permission', notification_type: 'permission_prompt' },
	{ hook_event_name: 'Stop', stop_hook_active: false },
];

const statusOf = payload => HOOK_EVENTS[payload.hook_event_name]?.(payload) ?? null;

test("Claude Code's hook payloads map to working, needs you and ready", () => {
	expect(RECORDED.map(statusOf)).toEqual(['working', 'waiting', 'ready']);
	expect(statusOf({ hook_event_name: 'Notification', notification_type: 'idle_prompt' })).toBeNull();
	expect(statusOf({ hook_event_name: 'SessionStart' })).toBeNull();
});

test('the settings post every event to a per-session address, and never fail the hook', () => {
	setHookAddress({ host: '0.0.0.0', port: 8044 });

	const { hooks } = JSON.parse(hookSettings());

	expect(Object.keys(hooks).sort()).toEqual(
		[...Object.keys(HOOK_EVENTS), 'PermissionRequest', 'PreToolUse', 'PreCompact', 'SessionStart'].sort(),
	);
	// Before a tool runs, only the edits report, so the page can show what Claude proposes
	expect(hooks.PreToolUse[0].matcher).toBe('Edit|MultiEdit|Write');
	// And every command, whose answer may hold a push while the session's decisions are filed: its output is kept
	expect(hooks.PreToolUse[1].matcher).toBe('Bash');
	expect(hooks.PreToolUse[1].hooks[0].command).not.toMatch(/[^2]>\/dev\/null/);
	expect(hooks.PreToolUse[1].hooks[0].timeout).toBeGreaterThan(240);
	expect(hooks.PreToolUse[3].matcher).toBe('AskUserQuestion');
	// Only carrying on from a compaction asks, and its answer, the monitor's handover, is kept and waited for
	expect(hooks.SessionStart).toHaveLength(1);
	expect(hooks.SessionStart[0].matcher).toBe('compact');
	expect(hooks.SessionStart[0].hooks[0].command).not.toMatch(/[^2]>\/dev\/null/);
	expect(hooks.SessionStart[0].hooks[0].timeout).toBeGreaterThan(HANDOVER_WAIT_SECONDS);
	// Compacting keeps paude's answer too: Claude Code takes it as notes for the summary
	expect(hooks.PreCompact[0].hooks[0].command).not.toMatch(/[^2]>\/dev\/null/);
	expect(hooks.PreCompact[0].hooks[0].command).toEndWith('|| true');
	// paude is told how long the hook waits, so it knows how long it may read first
	expect(hooks.PreCompact[0].hooks[0].command).toContain('/$PAUDE_SESSION?waits=30"');

	const { command } = hooks.Stop[0].hooks[0];

	expect(command).toContain('http://127.0.0.1:8044/api/hooks/');
	expect(command).toContain('/$PAUDE_SESSION"');
	expect(command).toEndWith('|| true');
});

test('the secret is kept for the next server, so held sessions still report after a restart', async () => {
	const dataDir = await mkdtemp(join(os.tmpdir(), 'paude-hooks-'));
	const first = hookSecret;

	await loadHookSecret(dataDir);
	expect((await Bun.file(join(dataDir, 'hook-secret')).text()).trim()).toBe(first);
	expect((await stat(join(dataDir, 'hook-secret'))).mode & 0o777).toBe(0o600);

	await Bun.write(join(dataDir, 'hook-secret'), 'kept-from-before\n');
	await loadHookSecret(dataDir);
	setHookAddress({ host: '127.0.0.1', port: 8044 });
	expect(hookSettings()).toContain('/api/hooks/kept-from-before/$PAUDE_SESSION');
});

test("a session's own settings go in beside paude's hooks, and the sound address is the session's own", () => {
	setHookAddress({ host: '127.0.0.1', port: 8044 });

	const extra = {
		permissions: { defaultMode: 'auto', allow: ['Bash(bun *)'] },
		hooks: { PermissionRequest: [{ matcher: 'x', hooks: [] }] },
	};
	const settings = JSON.parse(hookSettings(extra));

	expect(settings.permissions).toEqual(extra.permissions);
	expect(settings.hooks.PermissionRequest).toEqual([
		...extra.hooks.PermissionRequest,
		expect.objectContaining({ matcher: 'EnterWorktree' }),
	]);
	expect(settings.hooks.Stop).toBeDefined();
	expect(JSON.parse(hookSettings()).permissions).toBeUndefined();
	expect(soundsAddress('s1')).toMatch(/^http:\/\/127\.0\.0\.1:8044\/api\/sounds\/s1\/[\w-]{32}$/);
	expect(soundsAddress('s1')).not.toBe(soundsAddress('s2'));
});
