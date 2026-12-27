import { EVENTS, SILENCE_MINUTES } from './followRule';

// A watch made from a description: the opening prompt of a session that writes its folder with the person, tries a
// check, and leaves turning it on to them

// What a watch's folder holds, as readDefinition reads it
export const EXAMPLE = {
	'watch.json': JSON.stringify(
		{
			title: 'Release feed',
			rules: 'rules.md',
			brief: 'brief.md',
			allow: ['WebFetch(domain:example.com)', 'Bash(git -C {{REPO}} log *)'],
			deny: [],
			checks: { releases: { cron: '7 9-17 * * 1-5', prompt: 'releases.md', model: 'haiku' } },
		},
		null,
		'\t',
	),
	'rules.md': 'You are the release feed watch. For each release typed in, say what in {{REPO}} it affects.\n',
	'brief.md': 'The release feed watch starts. Say in a line what you are ready for, and wait.\n',
	'releases.md': 'Read https://example.com/releases. One item for each release, its version as the key.\n',
};

export const newWatchBrief = (description, { folder, taken }) =>
	[
		`Set up a new paude watch with me. What I want watched, in my words:\n\n${description
			.trim()
			.split('\n')
			.map(line => `> ${line}`)
			.join('\n')}`,
		`A watch is a folder, ${folder}/<name>, named in lower case letters, digits and dashes${taken.length ? ` (taken: ${taken.join(', ')})` : ''}. paude reads it as it is each time, so there's nothing to restart. For example:`,
		...Object.entries(EXAMPLE).map(([file, text]) => `${file}\n\`\`\`\n${text.trim()}\n\`\`\``),
		[
			'How it works:',
			"- Each check is a prompt run on its cron schedule, in this machine's local time, by a Claude of its own that nobody answers. It may use only what `allow` names, as Claude Code's permission rules have it: anything else is refused and the check fails. Give it what it needs to read and nothing that writes, posts or deletes.",
			"- Write a check's prompt as where to look and what counts. paude adds since when to look, what its last run left open, and the form of the answer: items, each under a key that stays the same while it lasts. Only what is new or changed reaches the watch's session.",
			'- Say in the prompt which items are worth the session looking into, and which, if any, are urgent. An urgent one also goes to `notify`, if there is one: a command in the folder given one line, for reaching me away from here.',
			"- `rules` is what the watch's session is told, and `brief` what it starts on. The session is read only too.",
			'- `model` is sonnet unless the check says; haiku does for a simple look. Run it no more often than it needs: each run is a Claude turn on my usage.',
			"- `{{NAME}}`, in capitals, is a value of this machine's, set with `paude watch <name> set NAME value`. `{{WATCH_DIR}}` is the watch's folder. Put no password or token in any of it.",
		].join('\n'),
		[
			"A check can follow this machine's Claude sessions in place of a schedule. In `checks`, give it `sessions` instead of `cron`:",
			'```\n"stuck": { "sessions": { "project": "app", "on": ["turn", "question"] }, "prompt": "stuck.md" }\n```',
			`- \`project\`, \`title\` and \`branch\` each take a name or a list, \`*\` standing for anything, and all that are given must match. With none of them (\`{}\`) it follows only the sessions I choose by hand, with \`paude watch <name> follow <session>\` or in the Watches list.`,
			`- \`on\` is any of ${EVENTS.join(', ')} (all of them unless it says), and \`silence\` how many minutes without a word from one at work or waiting count as one (${SILENCE_MINUTES} unless it says).`,
			"- Each run looks at one session, and paude gives it what came in that session since the check last looked, so the prompt says only what to look for. It's haiku unless `model` says. The watch reports; it sends the sessions nothing unless I say yes to a `paude ask` of its session's.",
		].join('\n'),
		[
			'Do this:',
			"1. Ask me only what you can't find out or sensibly choose: which channel, repository or address, or what counts as worth telling me. Check that the tools a check needs are here before relying on them.",
			'2. Write the folder. `paude watch <name>` then says anything wrong with it, and which values it needs.',
			'3. Try each check with `paude watch <name> run <check>`, which takes a minute or more, and fix what fails.',
			"4. Tell me what it watches, how often, what will reach me, and what the trial found. Leave it off: I turn it on from paude's Watches list or with `paude watch <name> on`, or ask you to.",
		].join('\n'),
	].join('\n\n');
