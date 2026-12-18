import { mkdtempSync, readdirSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

/**
 * `searchPath` as it would be where gh isn't installed, every other program still found: a folder holding gh is
 * replaced by one linking everything else in it, since gh often shares /usr/bin with git.
 */
const stands = new Map();

const standFor = (folder, names) => {
	if (!stands.has(folder)) {
		const stand = mkdtempSync(join(tmpdir(), 'paude-no-gh-'));

		for (const name of names) if (name !== 'gh') symlinkSync(join(folder, name), join(stand, name));
		stands.set(folder, stand);
	}

	return stands.get(folder);
};

/**
 * `searchPath` as it would be where gh isn't installed, every other program still found: a folder holding gh is
 * replaced by one linking everything else in it, since gh often shares /usr/bin with git.
 */

const pathWithoutGh = searchPath =>
	searchPath
		.split(delimiter)
		.map(folder => {
			let names;

			try {
				names = readdirSync(folder);
			} catch {
				return folder;
			}

			return names.includes('gh') ? standFor(folder, names) : folder;
		})
		.join(delimiter);

export default pathWithoutGh;
