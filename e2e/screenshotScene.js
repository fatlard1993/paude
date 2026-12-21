// What the docs' screenshots show: made-up projects with a history, a conversation drawn as Claude Code draws one, and
// what people said about it. None of it is anyone's real work.

export const OWNER = 'Alex';
export const GUEST = 'Sam';

const KM = 'export const KM_PER_MILE = 1.609344;\n';

const FORMAT_MILES = `export const formatDistance = miles => \`\${miles.toFixed(1)} mi\`;

export const formatClimb = metres => \`\${Math.round(metres)} m\`;
`;

const FORMAT_METRIC = `import { KM_PER_MILE } from './units.js';

export const formatDistance = (miles, { metric = false } = {}) =>
	metric ? \`\${(miles * KM_PER_MILE).toFixed(1)} km\` : \`\${miles.toFixed(1)} mi\`;

export const formatClimb = metres => \`\${Math.round(metres)} m\`;
`;

const FORMAT_TESTS = `import { expect, test } from 'bun:test';

import { formatClimb, formatDistance } from './format.js';

test('miles to one place', () => expect(formatDistance(5.27)).toBe('5.3 mi'));
test('climb in whole metres', () => expect(formatClimb(412.6)).toBe('413 m'));
`;

const FORMAT_TESTS_METRIC = `${FORMAT_TESTS}test('kilometres behind metric', () => expect(formatDistance(5.27, { metric: true })).toBe('8.5 km'));
test('miles stay the default', () => expect(formatDistance(5)).toBe('5.0 mi'));
`;

const CLI = `#!/usr/bin/env bun
import { formatDistance } from '../src/format.js';
import { loadHikes } from '../src/storage.js';

const metric = process.argv.includes('--metric');

for (const hike of await loadHikes()) console.log(hike.name.padEnd(24), formatDistance(hike.miles, { metric }));
`;

const STORAGE = `import { readFile, writeFile } from 'fs/promises';

const FILE = new URL('../hikes.json', import.meta.url);

export const loadHikes = async () => JSON.parse(await readFile(FILE, 'utf8').catch(() => '[]'));

export const saveHike = async hike => writeFile(FILE, JSON.stringify([...(await loadHikes()), hike], null, '\\t'));
`;

// Each project's commits, oldest first; the last `unpushed` of them not yet on its origin, then what's changed since
export const PROJECTS = {
	'trail-notes': {
		commits: [
			{
				message: 'trail-notes: log hikes and print them',
				files: {
					'README.md': '# trail-notes\n\nHikes, logged and printed: `bun bin/trail.js`.\n',
					'package.json': JSON.stringify(
						{ name: 'trail-notes', type: 'module', bin: { trail: 'bin/trail.js' } },
						null,
						'\t',
					),
					'src/storage.js': STORAGE,
					'src/format.js': FORMAT_MILES,
					'src/format.test.js': FORMAT_TESTS,
					'bin/trail.js': CLI.replace("const metric = process.argv.includes('--metric');\n\n", '').replace(
						', { metric }',
						'',
					),
				},
			},
			{ message: 'units: miles to kilometres', files: { 'src/units.js': KM } },
			{
				message: 'readme: the test runner, and units',
				files: {
					'README.md':
						'# trail-notes\n\nHikes, logged and printed: `bun bin/trail.js`.\n\n`bun test` runs the tests. Distances are kept in miles; `src/units.js` converts.\n',
				},
			},
		],
		unpushed: 1,
		changes: { 'src/format.js': FORMAT_METRIC, 'src/format.test.js': FORMAT_TESTS_METRIC, 'bin/trail.js': CLI },
	},
	shop: {
		commits: [
			{
				message: 'shop: a cart and its total',
				files: {
					'README.md': '# shop\n\nA small storefront.\n',
					'server/cart.js': 'export const total = items => items.reduce((sum, item) => sum + item.price, 0);\n',
				},
			},
		],
		unpushed: 0,
		changes: {
			'server/cart.js': 'export const total = items => items.reduce((sum, { price }) => sum + price, 0);\n',
		},
	},
	'field-guide': {
		commits: [
			{ message: 'field-guide: the valley birds', files: { 'README.md': '# field-guide\n\nBirds of the valley.\n' } },
		],
		unpushed: 0,
		changes: {},
	},
};

// Claude Code's look, in the colors it draws with
const green = text => `\x1b[32m${text}\x1b[0m`;
const dim = text => `\x1b[2m${text}\x1b[0m`;
const bold = text => `\x1b[1m${text}\x1b[0m`;
const added = text => `\x1b[48;2;24;64;34m${text}\x1b[0m`;
const removed = text => `\x1b[48;2;80;30;30m${text}\x1b[0m`;
const tool = (name, argument) => `${green('●')} ${bold(name)}(${argument})`;

// The kilometres session, partway: what it changed, tested and said
export const KILOMETRES_SCREEN = [
	`${dim('❯')} Show distances in kilometres too, behind a --metric flag`,
	'',
	tool('Read', 'src/format.js'),
	`  ${dim('⎿')}  Read 4 lines`,
	'',
	tool('Update', 'src/format.js'),
	`  ${dim('⎿')}  Updated ${bold('src/format.js')} with 4 additions and 1 removal`,
	removed('       1 -export const formatDistance = miles => `${miles.toFixed(1)} mi`;'),
	added("       1 +import { KM_PER_MILE } from './units.js';"),
	added('       2 +'),
	added('       3 +export const formatDistance = (miles, { metric = false } = {}) =>'),
	added('       4 +  metric ? `${(miles * KM_PER_MILE).toFixed(1)} km` : `${miles.toFixed(1)} mi`;'),
	'',
	tool('Update', 'bin/trail.js'),
	`  ${dim('⎿')}  Updated ${bold('bin/trail.js')} with 3 additions and 1 removal`,
	'',
	tool('Bash', 'bun test src/format.test.js'),
	`  ${dim('⎿')}  4 pass`,
	'     0 fail',
	'',
	`● formatDistance(miles, { metric }) in src/format.js gives kilometres when metric is set, from KM_PER_MILE`,
	'  in src/units.js, so 5.27 miles reads 8.5 km. bin/trail.js passes --metric through, and miles stay the',
	'  default.',
	'',
	'  Two new tests in src/format.test.js cover both units; all four pass.',
	'',
	`${dim('✻ Worked for 41s · done 11:10 AM')}`,
	'',
	`${dim('❯')} Sam's asking: should the summary line drop the .0 on whole numbers?`,
	'',
	"● It would read better: 5 mi rather than 5.0 mi. That's formatDistance's toFixed(1); I'd trim a trailing",
	'  .0 there so the table and the summary agree. Want me to?',
	'',
	`${dim('✻ Worked for 6s · done 11:14 AM')}`,
	'',
	dim('─'.repeat(110)),
	'❯ ',
	dim('─'.repeat(110)),
	`  ${dim('Opus 5.5 · ')}${green('98% context left')}`,
].join('\n');

// What Sam and Alex said about it, as paude keeps a session's notes
export const kilometresNotes = now => ({
	chat: [
		{ id: 'chat-1', author: GUEST, text: 'Pulling it up on my phone, the table looks right.', at: now - 16 * 60_000 },
		{ id: 'chat-2', author: OWNER, text: 'Good. Kilometres only behind the flag for now.', at: now - 14 * 60_000 },
	],
	comments: [
		{
			id: 'comment-1',
			author: GUEST,
			text: 'toFixed(1) shows a whole 5 as 5.0 km. Fine in the table, but the summary line reads oddly; trim the .0 there?',
			at: now - 5 * 60_000,
			quote: '  metric ? `${(miles * KM_PER_MILE).toFixed(1)} km` : `${miles.toFixed(1)} mi`;',
			anchor: { path: 'src/format.js', from: 4, to: 4 },
			replies: [],
			resolved: false,
		},
		{
			id: 'comment-2',
			author: GUEST,
			text: 'Should --metric be remembered? Typing it every time will get old.',
			at: now - 12 * 60_000,
			quote: 'bin/trail.js passes --metric through, and miles stay the default.',
			replies: [
				{
					id: 'reply-1',
					author: OWNER,
					text: 'Later, in a settings file. One flag for now.',
					at: now - 11 * 60_000,
				},
			],
			resolved: false,
		},
	],
});

// The kilometres session's transcript, as Claude Code writes it: two turns, the tools each used, what they said
const use = (id, name, input) => ({ type: 'tool_use', id, name, input });
const result = (id, content) => ({
	type: 'user',
	message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] },
});
// Each request named, as Claude Code names them: paude counts a request's usage once by it
let requests = 0;
const says = (...content) => ({
	type: 'assistant',
	message: {
		id: `msg_${(requests += 1)}`,
		role: 'assistant',
		model: 'claude-opus-5-5',
		content,
		usage: { input_tokens: 9, cache_read_input_tokens: 31_200, cache_creation_input_tokens: 2400, output_tokens: 610 },
	},
});
const asked = text => ({ type: 'user', message: { role: 'user', content: text } });

export const kilometresTranscript = scratch => [
	asked('Show distances in kilometres too, behind a --metric flag'),
	says(use('read', 'Read', { file_path: 'src/format.js' })),
	result('read', FORMAT_MILES),
	says(
		{ type: 'text', text: 'Bun runs the tests (https://bun.sh/docs/cli/test); the conversion is in src/units.js.' },
		use('edit-format', 'Edit', {
			file_path: 'src/format.js',
			old_string: 'miles =>',
			new_string: '(miles, { metric })',
		}),
	),
	result('edit-format', 'The file src/format.js has been updated.'),
	says(
		use('edit-cli', 'Edit', {
			file_path: 'bin/trail.js',
			old_string: 'hike.miles',
			new_string: 'hike.miles, { metric }',
		}),
	),
	result('edit-cli', 'The file bin/trail.js has been updated.'),
	says(use('test', 'Bash', { command: 'bun test src/format.test.js', description: 'Run the format tests' })),
	result('test', '4 pass\n0 fail'),
	says({
		type: 'text',
		text: 'formatDistance(miles, { metric }) in src/format.js gives kilometres when metric is set, so 5.27 miles reads 8.5 km. The factor is the international mile, https://en.wikipedia.org/wiki/Mile#International_mile. bin/trail.js passes --metric through, and miles stay the default.',
	}),
	asked("Sam's asking: should the summary line drop the .0 on whole numbers?"),
	says({
		type: 'text',
		text: "It would read better: 5 mi rather than 5.0 mi. That's formatDistance's toFixed(1); I'd trim a trailing .0 there so the table and the summary agree. Want me to? The issue it closes is https://github.com/example/trail-notes/issues/12.",
	}),
	asked('Outside the repo, chart a year of made-up hikes in km per month, so I can eyeball it'),
	says(use('write-gen', 'Write', { file_path: `${scratch}/gen.js`, content: CHART_SCRIPT })),
	result('write-gen', `File created successfully at: ${scratch}/gen.js`),
	says(use('run-gen', 'Bash', { command: `cd ${scratch} && bun gen.js`, description: 'Draw the chart' })),
	result('run-gen', `wrote ${scratch}/chart.svg\nwrote ${scratch}/preview.html`),
	says({
		type: 'text',
		text: `The chart is at ${scratch}/chart.svg, and ${scratch}/preview.html shows it above the table. June is the longest month, at 61 km.`,
	}),
];

// A year of made-up hikes, in kilometres a month, and what drew them
const KM_BY_MONTH = [12, 9, 18, 26, 41, 61, 55, 48, 33, 22, 14, 8];
const MONTHS = 'JFMAMJJASOND';

export const CHART_SCRIPT = `// Draws km per month from sample hikes into chart.svg, and a page to view it
import { writeFileSync } from 'fs';
`;

export const CHART = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 260" font-family="monospace">
<rect width="480" height="260" fill="#14202a"/>
<text x="20" y="28" fill="#e8eef2" font-size="16">km per month</text>
${KM_BY_MONTH.map(
	(km, month) =>
		`<rect x="${30 + month * 37}" y="${230 - km * 3}" width="26" height="${km * 3}" fill="#5fb3a1"/><text x="${37 + month * 37}" y="248" fill="#8aa0ad" font-size="12">${MONTHS[month]}</text>`,
).join('\n')}
</svg>
`;

export const PREVIEW = `<!doctype html><meta charset="utf-8"><title>Hikes</title>
<body style="background:#0e161c;color:#e8eef2;font-family:monospace">${CHART}
<table>${KM_BY_MONTH.map((km, month) => `<tr><td>${MONTHS[month]}</td><td>${km} km</td></tr>`).join('')}</table></body>
`;

// What each link that came up is, as Haiku describes it
export const LINKS = {
	'https://bun.sh/docs/cli/test': "Bun's test runner: running one file, filtering by name",
	'https://en.wikipedia.org/wiki/Mile#International_mile':
		'The international mile, 1.609344 km, where KM_PER_MILE comes from',
	'https://github.com/example/trail-notes/issues/12': 'The issue asking for kilometres in the hike table',
};

// Where home's prompt goes: on in the kilometres conversation, or else a new session in trail-notes
export const HOME_PROMPT = 'Carry on with kilometres: trim a trailing .0 so 5 km reads 5 km';
export const ROUTE = {
	matches: [
		{
			titled: 'Kilometres',
			why: 'The kilometres conversation built formatDistance(miles, { metric }) and its tests, and Sam asked for exactly this trim there.',
		},
	],
	fresh: {
		project: 'trail-notes',
		lifetime: 'ordinary',
		why: "Only if that conversation can't be carried on; the change is in trail-notes.",
	},
};

// The walk-through of src/format.js, as Haiku gives one
export const FORMAT_TOUR = {
	overview: 'Two formatters for a hike: its distance, in miles or kilometres, and its climb in metres.',
	stops: [
		{
			file: 'src/format.js',
			side: 'new',
			from: 3,
			to: 4,
			text: 'formatDistance takes miles and an options object. Leaving metric out keeps every caller from before working, printing miles as it always did.',
		},
		{
			file: 'src/format.js',
			side: 'new',
			from: 4,
			to: 4,
			text: 'With metric set it converts through KM_PER_MILE from units.js. Both branches keep one decimal place, so a whole 5 reads 5.0: the line Sam commented on.',
		},
		{
			file: 'src/format.js',
			side: 'new',
			from: 6,
			to: 6,
			text: 'formatClimb rounds to whole metres; climb is never shown in feet, so it takes no options.',
		},
	],
};

// What the race session asks, as Claude Code's AskUserQuestion puts it
export const RACE_QUESTION = {
	header: 'Fix',
	question: 'How should I fix the concurrent saveHike race?',
	multiSelect: false,
	options: [
		{
			label: 'Write queue',
			description:
				'Chain saves through a promise in storage.js. Simple, no files on disk, but only protects saves within one process.',
		},
		{
			label: 'Lock file',
			description:
				'Take a lock file around the read-modify-write. Also covers multiple processes, but needs cleanup for stale locks.',
		},
	],
};

// The race session, asking it as Claude Code's dialog draws it
export const RACE_SCREEN = [
	`${dim('❯')} Fix the race when two saves of one hike overlap`,
	'',
	tool('Read', 'src/storage.js'),
	`  ${dim('⎿')}  Read 7 lines`,
	'',
	'● saveHike reads hikes.json, adds one and writes it back, so two saves at once lose one. Two ways to fix it:',
	'',
	dim('─'.repeat(110)),
	`☐ ${RACE_QUESTION.header}`,
	'',
	RACE_QUESTION.question,
	...RACE_QUESTION.options.flatMap((option, index) => [
		`${index === 0 ? '❯' : ' '} ${index + 1}. ${option.label}`,
		`     ${option.description}`,
	]),
	'  3. Type something.',
	'Enter to confirm · Esc to cancel',
].join('\n');

// A game in the arcade: its page served by the script, as its dev task would
export const FROG_HOP = `<!doctype html><html><head><meta charset="utf-8"></head>
<body style="margin:0;background:#123f55;overflow:hidden"><canvas id="pond"></canvas><script>
const canvas = document.getElementById('pond'), pen = canvas.getContext('2d');
canvas.width = innerWidth; canvas.height = innerHeight;
const unit = innerWidth / 34;
const block = (x, y, w, h, color) => { pen.fillStyle = color; pen.fillRect(x * unit, y * unit, w * unit, h * unit); };
for (let row = 4; row < 40; row += 3) block(((row * 7) % 31) - 1, row, 4, 0.3, '#1d5a73');
const pad = (x, y) => { block(x - 2.5, y, 6, 2, '#2f8f4e'); block(x - 1.5, y - 0.6, 4, 0.6, '#2f8f4e'); block(x + 1, y + 0.6, 1, 0.8, '#123f55'); };
[[6, 25], [15, 19], [26, 24], [28, 13], [8, 13]].forEach(([x, y]) => pad(x, y));
const frog = (x, y) => { block(x, y, 3, 2, '#7ed957'); block(x - 0.5, y + 1.5, 4, 0.8, '#5fb83c'); block(x, y - 0.8, 1, 1, '#7ed957'); block(x + 2, y - 0.8, 1, 1, '#7ed957'); block(x + 0.25, y - 0.55, 0.5, 0.5, '#111'); block(x + 2.25, y - 0.55, 0.5, 0.5, '#111'); };
frog(14, 16.8);
const star = (x, y) => ['..#..', '..#..', '#####', '.###.', '.#.#.'].forEach((line, row) => [...line].forEach((cell, column) => cell === '#' && block(x + column * 0.5, y + row * 0.5, 0.5, 0.5, '#ffd23f')));
star(28, 8); star(7, 8);
pen.fillStyle = '#fff'; pen.font = 'bold ' + unit * 1.3 + 'px monospace'; pen.fillText('FROG HOP', unit, unit * 2.2);
pen.fillStyle = '#ffd23f'; pen.fillText('★ 3', unit * 26, unit * 2.2);
</script></body></html>`;
