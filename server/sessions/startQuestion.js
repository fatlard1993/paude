const RULE = /^─{20,}$/;
const CHOOSE_ONE = /^enter to confirm · esc to (cancel|reject)$/i;
const TICK_SEVERAL = /^space to select · esc to reject all$/i;
const CURSOR = /^(\s*)❯\s/;
const LOOK_BACK_ROWS = 60;
// Columns Claude Code leaves at the right when it wraps
const RIGHT_MARGIN = 2;

// Whether a row carries on the one above: its first word would not have fitted there
const carriesOn = (above, row, cols) => `${above.trimEnd()} ${row.trim().split(' ')[0]}`.length > cols - RIGHT_MARGIN;

// An option too long for the screen is wrapped at its own indent, so its second row looks like another option. One that
// starts as an option does ("Yes") is one, however long the option above it.
const wraps = (above, row, cols) => carriesOn(above, row, cols) && !/^[A-Z][a-z]/.test(row.trim());

const optionsOf = (rows, cols) => {
	const options = [];
	let on = null;

	for (const [index, row] of rows.entries()) {
		const text = row.replace(CURSOR, '$1  ');

		if (index && text === row && wraps(rows[index - 1], row, cols)) {
			options.at(-1).label += ` ${row.trim()}`;
			continue;
		}

		const key = String(options.length + 1);

		options.push({ key, label: text.trim(), detail: '' });
		if (text !== row) on = key;
	}

	return { options, on };
};

// What the rows say, unwrapped; a folder too long for one, drawn with a bar down its side, is broken anywhere to fit
const unwrapped = (rows, cols) => {
	const said = [];
	let above = '';

	for (const row of rows) {
		const text = row.trim();

		if (above.trim() && text.startsWith('│')) said.push(said.pop() + text.slice(2));
		else if (above.trim() && text && carriesOn(above, row, cols)) said.push(`${said.pop()} ${text}`);
		else if (text) said.push(text.replace(/^│ /, ''));
		above = row;
	}

	return said;
};

// What Claude Code asks before it takes its first prompt, from a screen (an xterm buffer): in the shape readDialog
// gives, with `starting`, and `on`, the key of the option its cursor is on. It reports none of these to a hook, and
// their options have no numbers: the keys here are paude's own. Several MCP servers are ticked rather than chosen
// between, so they come with no options. Only while it is the last thing on the screen.
//
//  ─────────────────────────
//  Trust this folder?                ← question
//
//  /home/sam/Projects/shop           ← details
//
//  ❯ No, exit                        ← options
//    Yes, I trust this folder
//
//  enter to confirm · esc to cancel
export const readStartQuestion = (buffer, cols) => {
	const textOf = y => buffer.getLine(y)?.translateToString(true).trimEnd() ?? '';
	let footer = buffer.length - 1;

	while (footer > 0 && !textOf(footer).trim()) footer -= 1;

	const several = TICK_SEVERAL.test(textOf(footer).trim());

	if (!several && !CHOOSE_ONE.test(textOf(footer).trim())) return null;

	let rule = footer - 1;
	const furthest = Math.max(0, footer - LOOK_BACK_ROWS);

	while (rule >= furthest && !RULE.test(textOf(rule).trim())) rule -= 1;
	if (rule < furthest) return null;

	const rows = Array.from({ length: footer - rule - 1 }, (_, row) => textOf(rule + 1 + row));

	while (rows.length && !rows.at(-1).trim()) rows.pop();

	const said = rows.slice(0, rows.findLastIndex(row => !row.trim()) + 1);
	const { options, on } = optionsOf(rows.slice(said.length), cols);
	const [question, ...details] = unwrapped(said, cols);

	if (!question || on === null) return null;

	return { starting: true, title: 'Before it starts', question, details, options: several ? [] : options, on };
};
