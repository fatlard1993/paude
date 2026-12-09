import { Notify } from '@vanilla-bean/components';

import { attachFile } from '../api';

// Files saved on the server for the session and their paths handed to `paste`, for Claude's prompt (`base` for another
// paude's session, through this one, else the route the session is known by); an image's path becomes an attached image
export const attachFiles = async (files, sessionId, paste, base) => {
	const paths = [];

	for (const file of files) {
		const { response, body } = await attachFile(sessionId, file, base);

		if (response.ok) paths.push(body.path);
		else new Notify({ intent: 'warning', content: `${file.name || 'The file'} wasn't attached: ${body}` });
	}
	if (paths.length) paste(`${paths.join(' ')} `);
};

// The device's own picker, for a phone that can neither drop nor paste a file: its photos, camera and files
export const pickFiles = onFiles => {
	const input = document.createElement('input');

	input.type = 'file';
	input.multiple = true;

	input.addEventListener('change', () => input.files.length && onFiles([...input.files]));
	input.click();
};

// Files dropped or pasted onto a terminal's screen are attached; a text paste still goes through as typing
export const acceptFiles = (screen, sessionId, paste, base) => {
	const carriesFiles = event => event.dataTransfer?.types.includes('Files');
	const attach = files => attachFiles(files, sessionId, paste, base);

	screen.addEventListener('dragover', event => {
		if (!carriesFiles(event)) return;
		event.preventDefault();
		screen.classList.add('dropping');
	});
	screen.addEventListener('dragleave', () => screen.classList.remove('dropping'));
	screen.addEventListener('drop', event => {
		screen.classList.remove('dropping');
		if (!carriesFiles(event)) return;
		event.preventDefault();
		attach([...event.dataTransfer.files]);
	});
	screen.addEventListener(
		'paste',
		event => {
			const { files = [], items = [] } = event.clipboardData ?? {};
			// An image copied from a screenshot can come as an item only, with no file listed for it
			const pasted = files.length
				? [...files]
				: [...items]
						.filter(item => item.kind === 'file')
						.map(item => item.getAsFile())
						.filter(Boolean);

			if (!pasted.length) return;
			event.preventDefault();
			event.stopPropagation();
			attach(pasted);
		},
		true,
	);
};
