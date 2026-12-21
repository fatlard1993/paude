// What paude types into a session's prompt box itself, rather than the person: the keep-warm ping and the keep-going
// nudge, with the phrases a nudge is built from. The server writes them and the terminal finds them again on Claude's
// screen, to fold them away, so both read them from here.
export const PING = 'keep-warm ping from paude: reply with only "·" and no tool calls';
export const NUDGE_MARK = 'keep-going nudge from paude, not the person:';
export const NUDGE_GOAL = 'carry on toward what the person asked for.';
export const DECIDED_LEAD =
	'Your monitor, which holds the vision of this work, found the question you left for them no real choice and decided it: ';
export const DECIDED_TAIL =
	" Go ahead with that; it's recorded for them to see, and they can turn it around when they're back.";
export const SUGGESTION_LEADS = {
	monitor:
		'A suggestion from a monitor that has followed this run and read the repository; weigh it against what you know before following it: ',
	reader:
		'A suggestion from a reader who saw only the end of your last reply, so check it against what you know before following it: ',
};
export const NUDGE_TAIL =
	"If the goal's next step is done or waits on them, do the most useful thing toward it that doesn't: check the work end to end, cover the edge cases, fix rough edges you noticed, look for the same fault elsewhere. Leave any question for them standing in your reply, not answered for them, and never push, deploy, release, post, delete, or run anything against other machines, services or people without them.";
