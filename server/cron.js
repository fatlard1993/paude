// A five-field schedule as cron writes it (minute hour day-of-month month day-of-week), in this machine's local time:
// each field *, a number, a range a-b, a step */n or a-b/n, or a list of those. Day of week runs 0 (Sunday) to 6, 7
// also Sunday. As cron does, when both day fields are restricted a day matching either is matched.

const FIELDS = [
	{ min: 0, max: 59 },
	{ min: 0, max: 23 },
	{ min: 1, max: 31 },
	{ min: 1, max: 12 },
	{ min: 0, max: 7 },
];

// A field part's first and last value: all of them for *, a-b as written, and a lone a to the end when it steps
const boundsOf = (range, stepped, { min, max }) => {
	if (range === '*') return [min, max];
	if (range.includes('-')) return range.split('-').map(Number);

	return [Number(range), stepped ? max : Number(range)];
};

const valuesOf = (text, { min, max }) => {
	const values = new Set();

	for (const part of text.split(',')) {
		const [range, stepText] = part.split('/');
		const step = stepText === undefined ? 1 : Number(stepText);
		const [from, to] = boundsOf(range, stepText !== undefined, { min, max });

		if (![from, to, step].every(Number.isInteger) || step < 1 || from < min || to > max || from > to)
			throw new Error(`"${part}" isn't a schedule field between ${min} and ${max}`);
		for (let value = from; value <= to; value += step) values.add(value);
	}

	return values;
};

// { matches(date) } for a schedule, or an Error saying what in it isn't one
export const parseCron = text => {
	const fields = String(text ?? '')
		.trim()
		.split(/\s+/);

	if (fields.length !== 5)
		throw new Error(`"${text}" isn't a schedule: it has five fields, minute hour day month weekday`);

	const [minutes, hours, days, months, weekdays] = fields.map((field, at) => valuesOf(field, FIELDS[at]));

	if (weekdays.has(7)) weekdays.add(0);

	const anyDay = fields[2] === '*';
	const anyWeekday = fields[4] === '*';

	return {
		matches: date => {
			const day = days.has(date.getDate());
			const weekday = weekdays.has(date.getDay());

			return (
				minutes.has(date.getMinutes()) &&
				hours.has(date.getHours()) &&
				months.has(date.getMonth() + 1) &&
				(anyDay || anyWeekday ? day && weekday : day || weekday)
			);
		},
	};
};
