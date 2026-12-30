const FOOTER = /^enter to confirm · esc to cancel$/i;
const OPENS = /^This session is /;
const AGE_THEN_COST = /^(This session is .+? tokens\.)\s*(.+)$/;
const OPTION = /^\s*(❯)?\s*(\d+)\.\s+(.+)$/;
const LOOK_BACK_ROWS = 40;
// What another session may choose here. The rest is the person's: "Don't ask again" is a setting that lasts.
const FOR_A_SESSION = /^Resume (from (a )?summary|full session)\b/;

// Claude Code's question as it resumes an old, large conversation, from a screen (an xterm buffer): in the shape
// readDialog gives, with `resume`, and `on`, the key of the option its cursor is on. Claude Code reports it to no hook.
// Only while it is the last thing on the screen: the same words quoted in a conversation have the prompt box under them.
//
//  This session is 10h 26m old and 366k tokens.
//  Resuming the full session uses a lot of your usage limits. Resuming from a summary uses less.
//  ❯ 1. Resume from summary
//    2. Resume full session as-is
//    3. Don't ask again
//  enter to confirm · esc to cancel
export const readResumeQuestion = buffer => {
	const textOf = y => buffer.getLine(y)?.translateToString(true).trimEnd() ?? '';
	let footer = buffer.length - 1;

	while (footer > 0 && !textOf(footer).trim()) footer -= 1;
	if (!FOOTER.test(textOf(footer).trim())) return null;

	let first = footer - 1;
	const furthest = Math.max(0, footer - LOOK_BACK_ROWS);

	while (first >= furthest && !OPENS.test(textOf(first).trim())) first -= 1;
	if (first < furthest) return null;

	const said = [];
	const options = [];
	let on = null;

	for (let y = first; y < footer; y++) {
		const text = textOf(y);
		const option = OPTION.exec(text);

		if (option) {
			options.push({ key: option[2], label: option[3].trim(), detail: '' });
			if (option[1]) on = option[2];
		} else if (!text.trim()) continue;
		else if (options.length) options.at(-1).label += ` ${text.trim()}`;
		else said.push(text.trim());
	}

	const words = AGE_THEN_COST.exec(said.join(' '));

	if (!words || options.length < 2) return null;

	return { resume: true, title: 'Resuming this session', details: [words[1]], question: words[2], options, on };
};

export const mayChoose = ({ label }) => FOR_A_SESSION.test(label);
