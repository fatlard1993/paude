import { DECIDED_LEAD, DECIDED_TAIL, NUDGE_MARK, NUDGE_TAIL, PING, SUGGESTION_LEADS } from '../../shared/paudePrompts';

// A prompt sent, as Claude Code shows it in the conversation: its first row after the prompt mark, the rest of it on
// rows of its own, indented under it
const PROMPT_ROW = /^\s*[❯>] (.*)$/;
const INDENTED = /^\s{2,}\S/;
// A row that starts something else: Claude's answer, a tool's result, a box, another prompt
const OWN_ROW = /^\s*[⏺●⎿│╭╰─❯>]/;
// Claude's answer to a keep-warm ping, which goes with it
const PING_ANSWER = /^\s*[⏺●]\s*·\s*$/;
// How many blank rows Claude leaves between a prompt and its answer, at most
const GAP_ROWS = 2;
// How far above the rows on screen a prompt is looked for, its start scrolled off with its end still showing
export const LOOK_BACK = 40;

const words = text => text.replace(/\s+/g, ' ').trim();

// What a nudge says that isn't the same every time: the suggestion it passes on and what a monitor decided, each cut
// out from between the phrases every nudge is built from
const nudgeNews = text => {
	const between = (lead, ...ends) => {
		const from = text.indexOf(words(lead));

		if (from < 0) return null;

		const start = from + words(lead).length;
		const stop = Math.min(...ends.map(end => text.indexOf(words(end), start)).filter(at => at >= 0), text.length);

		return text.slice(start, stop).trim() || null;
	};

	return {
		suggestion: between(SUGGESTION_LEADS.monitor, NUDGE_TAIL) ?? between(SUGGESTION_LEADS.reader, NUDGE_TAIL) ?? null,
		decided: between(DECIDED_LEAD, DECIDED_TAIL, SUGGESTION_LEADS.monitor, NUDGE_TAIL),
	};
};

// paude's own prompts among `rows` of the screen's text: each a keep-going nudge or a keep-warm ping, from the row its
// prompt starts on to its last (a ping's through Claude's "·" answering it), with a nudge's suggestion and decision
export const paudeBlocks = rows => {
	const blocks = [];

	for (let start = 0; start < rows.length; start++) {
		const first = PROMPT_ROW.exec(rows[start]);

		if (!first) continue;

		let end = start;

		while (end + 1 < rows.length && INDENTED.test(rows[end + 1]) && !OWN_ROW.test(rows[end + 1])) end++;

		const text = words([first[1], ...rows.slice(start + 1, end + 1)].join(' '));
		const kind = (text.startsWith(words(NUDGE_MARK)) && 'nudge') || (text.startsWith(words(PING)) && 'ping');

		if (!kind) continue;
		if (kind === 'ping')
			for (let ahead = end + 1; ahead < rows.length && ahead <= end + 1 + GAP_ROWS; ahead++) {
				if (PING_ANSWER.test(rows[ahead])) {
					end = ahead;
					break;
				}
				if (rows[ahead].trim()) break;
			}
		blocks.push({ start, end, kind, ...(kind === 'nudge' ? nudgeNews(text) : {}) });
		start = end;
	}

	return blocks;
};
