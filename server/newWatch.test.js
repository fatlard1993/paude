import { mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';

import { expect, test } from 'bun:test';

import { readDefinition, unfilled } from './definedWatches';
import { EXAMPLE, newWatchBrief } from './newWatch';

test("the example a new watch's session is shown is one paude reads", async () => {
	const folder = await mkdtemp(path.join(os.tmpdir(), 'new-watch-'));

	for (const [file, text] of Object.entries(EXAMPLE)) await Bun.write(path.join(folder, file), text);

	const definition = await readDefinition('release-feed', folder);

	expect(definition).toMatchObject({ title: 'Release feed', brief: EXAMPLE['brief.md'], rules: EXAMPLE['rules.md'] });
	expect(definition.error).toBeUndefined();
	expect(definition.checks.releases).toMatchObject({ model: 'haiku', prompt: EXAMPLE['releases.md'] });
	expect(unfilled(definition.rules)).toEqual(['REPO']);
	await rm(folder, { recursive: true });
});

test('its brief quotes the description whole, names what is taken, and leaves turning it on to the person', () => {
	const brief = newWatchBrief('The status page.\nTell me of outages.\n', {
		folder: '/w',
		taken: ['reviews', 'oncall'],
	});

	expect(brief).toContain('> The status page.\n> Tell me of outages.\n');
	expect(brief).toContain('/w/<name>');
	expect(brief).toContain('(taken: reviews, oncall)');
	expect(brief).toContain('Leave it off');
});
