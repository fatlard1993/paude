// What the watch's Claude works under: it reads GitHub and the person's checkouts and changes neither, and hands work
// on to other sessions through paude, which asks the person first unless it's to one it started. Auto mode lets
// its classifier answer what the lists don't name; the allow list reads without asking; the deny list, which Claude Code
// holds over any allow, refuses whatever posts, merges, re-runs, pushes or edits. `gh api` reads unless it's given a
// method, fields or a body, so those are what's denied of it. Nobody sits at the watch to answer a permission prompt, so
// any that would still appear is turned back at once by a hook, and the turn carries on; Claude's own questions to the
// person aren't permission prompts and pass.
const PROMPTS_ANSWERED = '^(?!AskUserQuestion$|ExitPlanMode$).*';
const TURNED_BACK = JSON.stringify({
	hookSpecificOutput: {
		hookEventName: 'PermissionRequest',
		decision: {
			behavior: 'deny',
			message:
				"Nobody watches this session to answer permission prompts, so this was turned back without asking. The watch only reads: say what you'd do and leave it for the person.",
		},
	},
});

const reads = commands => commands.map(command => `Bash(${command} *)`);

const GH_WRITES = [
	...['merge', 'comment', 'review', 'close', 'reopen', 'edit', 'ready', 'create', 'checkout', 'lock', 'unlock'].map(
		verb => `gh pr ${verb}`,
	),
	...['rerun', 'cancel', 'delete'].map(verb => `gh run ${verb}`),
	...['run', 'enable', 'disable'].map(verb => `gh workflow ${verb}`),
	...['create', 'comment', 'close', 'reopen', 'edit', 'delete', 'transfer', 'lock', 'pin'].map(verb => `gh issue ${verb}`),
	'gh release',
	'gh repo',
	'gh secret',
	'gh variable',
	'gh label',
	'gh gist',
	'gh auth',
];
// gh api with any of these sends more than a GET
const API_WRITES = ['-X', '--method', '-f', '-F', '--field', '--raw-field', '--input'].map(flag => `gh api *${flag} *`);
const GIT_WRITES = [
	'push',
	'commit',
	'merge',
	'rebase',
	'reset',
	'checkout',
	'switch',
	'restore',
	'stash',
	'cherry-pick',
	'revert',
	'am',
	'apply',
	'rm',
	'mv',
	'clean',
	'branch',
	'tag',
	'worktree',
].flatMap(verb => [`git ${verb}`, `git -C * ${verb}`]);

export const watchSettings = {
	permissions: {
		defaultMode: 'auto',
		allow: [
			'Read',
			'Glob',
			'Grep',
			'WebFetch',
			...reads(['gh pr view', 'gh pr diff', 'gh pr checks', 'gh pr list', 'gh run view', 'gh run list', 'gh api']),
			...reads(['git log', 'git diff', 'git show', 'git status', 'git fetch', 'git -C']),
			...reads(['ls', 'cat', 'head', 'tail', 'wc', 'grep', 'rg', 'find', 'jq']),
			// Handing work on: paude asks the person first, save for a prompt to a session this one started
			...reads(['paude ask', 'paude answer', 'paude start']),
			'Bash(paude lineage)',
		],
		deny: [
			'Edit',
			'Write',
			'NotebookEdit',
			...reads([...GH_WRITES, ...GIT_WRITES]),
			...API_WRITES.map(pattern => `Bash(${pattern})`),
			'Bash(sudo *)',
			'Bash(rm *)',
			'Bash(paude delete *)',
		],
	},
	hooks: {
		PermissionRequest: [
			{ matcher: PROMPTS_ANSWERED, hooks: [{ type: 'command', command: `printf '%s' '${TURNED_BACK}'` }] },
		],
	},
};
