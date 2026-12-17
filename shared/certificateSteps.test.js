import { expect, test } from 'bun:test';

import { certificateSteps } from './certificateSteps';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26.1 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36';

test('each device is told where its own settings install the certificate', () => {
	expect(certificateSteps({ userAgent: IPHONE }).join(' ')).toContain('Certificate Trust Settings');
	expect(certificateSteps({ userAgent: ANDROID }).join(' ')).toContain('CA certificate');
});

test('an iPad, saying Macintosh, is known by its touch screen; a Mac is not an iPad', () => {
	expect(certificateSteps({ userAgent: IPAD, maxTouchPoints: 5 }).join(' ')).toContain('Certificate Trust Settings');
	expect(certificateSteps({ userAgent: IPAD, maxTouchPoints: 0 }).join(' ')).toContain('this computer');
});
