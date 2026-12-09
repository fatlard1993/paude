import { expect, mock, test } from 'bun:test';

const bases = [];

mock.module('@vanilla-bean/components', () => ({ Notify: class {} }));
mock.module('../api', () => ({
	attachFile: async (sessionId, file, ...base) => {
		bases.push(base);

		return { response: { ok: true }, body: { path: `/attached/${file.name}` } };
	},
}));

const { attachFiles } = await import('./fileDrop');

test("files attached from a session's own page go by the route the session is known by, another paude's through its relay", async () => {
	const pasted = [];

	await attachFiles([{ name: 'shot.png' }], 'id', text => pasted.push(text));
	await attachFiles([{ name: 'shot.png' }], 'id', text => pasted.push(text), '/api/remotes/at/there');

	// No route given is none passed on, so the request finds the session's own rather than this paude's
	expect(bases).toEqual([[undefined], ['/api/remotes/at/there']]);
	expect(pasted).toEqual(['/attached/shot.png ', '/attached/shot.png ']);
});
