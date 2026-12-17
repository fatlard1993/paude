// What to do once paude's root certificate has downloaded, on the device in hand: each system hides the install in its own
// settings, and a page can't install it for them
export const certificateSteps = ({ userAgent, maxTouchPoints = 0 } = navigator) => {
	// An iPad asks for the desktop site, so it says Macintosh; only its touch screen gives it away
	if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1))
		return [
			'Allow the download.',
			'In Settings, tap Profile Downloaded, then Install.',
			'Settings → General → About → Certificate Trust Settings: switch on Caddy Local Authority.',
			'Back here, Share → Add to Home Screen, with Open as Web App on.',
		];

	if (/Android/.test(userAgent))
		return [
			'In Settings, search for "CA certificate" (Security → Encryption & credentials → Install a certificate, on most phones).',
			'Install anyway, and pick paude-root.crt from Downloads.',
			'Close the browser fully and open paude again: its menu offers Install app.',
		];

	return ["Add paude-root.crt to this computer's trusted root certificates, then reload."];
};

// Opened from its home screen icon, the app is installed, so the certificate it needed is already trusted
export const installedAsApp = () =>
	window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
