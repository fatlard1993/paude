import { expect, test } from 'bun:test';

import { watchSettings } from './watchSettings';

const { allow, deny } = watchSettings.permissions;

test('reads GitHub and git, and hands work on through paude, without a permission prompt', () => {
	expect(allow).toEqual(
		expect.arrayContaining([
			'Read',
			'Bash(gh pr view *)',
			'Bash(gh run view *)',
			'Bash(gh api *)',
			'Bash(git log *)',
			'Bash(paude ask *)',
			'Bash(paude start *)',
		]),
	);
	expect(allow).not.toContainEqual(expect.stringMatching(/^(Edit|Write)$|^Bash\(\*|merge|push|comment/));
});

test('refuses what posts, merges, re-runs, pushes or edits, whatever the allow list says', () => {
	expect(deny).toEqual(
		expect.arrayContaining([
			'Edit',
			'Write',
			'Bash(gh pr merge *)',
			'Bash(gh pr comment *)',
			'Bash(gh pr review *)',
			'Bash(gh run rerun *)',
			'Bash(gh workflow run *)',
			'Bash(gh issue comment *)',
			'Bash(git push *)',
			'Bash(git -C * push *)',
			'Bash(git commit *)',
			'Bash(paude delete *)',
		]),
	);
});

test('gh api reads, and is refused a method, fields or a body', () => {
	for (const flag of ['-X', '--method', '-f', '-F', '--field', '--raw-field', '--input'])
		expect(deny).toContain(`Bash(gh api *${flag} *)`);
});

test('a permission prompt is turned back with word that the watch only reads, and questions to the person pass', () => {
	const [rule] = watchSettings.hooks.PermissionRequest;

	expect(new RegExp(rule.matcher).test('Bash')).toBe(true);
	expect(new RegExp(rule.matcher).test('AskUserQuestion')).toBe(false);
	expect(rule.hooks[0].command).toContain('The watch only reads');
});
