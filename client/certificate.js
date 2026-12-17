// Opened from its home screen icon, the app is installed, so the certificate it needed is already trusted
export const installedAsApp = () =>
	window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
