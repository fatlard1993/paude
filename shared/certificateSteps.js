// What to do once paude's root certificate has downloaded, on each kind of device: each system hides the install in its
// own settings, and a page can't install it for them
export const CERTIFICATE_STEPS = {
	apple: {
		name: 'iPhone or iPad',
		steps: [
			'Allow the download.',
			'In Settings, tap Profile Downloaded, then Install.',
			'Settings → General → About → Certificate Trust Settings: switch on Caddy Local Authority.',
			'Open paude, then Share → Add to Home Screen, with Open as Web App on.',
		],
	},
	android: {
		name: 'Android',
		steps: [
			'In Settings, search for "CA certificate" (Security → Encryption & credentials → Install a certificate, on most phones).',
			'Install anyway, and pick paude-root.crt from Downloads.',
			'Close the browser fully and open paude again: its menu offers Install app.',
		],
	},
	computer: {
		name: 'A computer',
		steps: ["Add paude-root.crt to this computer's trusted root certificates, then reload."],
	},
};

// Which of them this is. An iPad asks for the desktop site, so it says Macintosh: only its touch screen gives it away,
// which a server never sees
export const deviceOf = ({ userAgent = '', maxTouchPoints = 0 } = {}) => {
	if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'apple';
	if (/Android/.test(userAgent)) return 'android';

	return 'computer';
};

export const certificateSteps = (device = navigator) => CERTIFICATE_STEPS[deviceOf(device)].steps;
