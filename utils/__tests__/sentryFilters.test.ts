import * as Sentry from '@sentry/nextjs';
import type { ErrorEvent } from '@sentry/nextjs';
import { isFromDeno, isFromInjectedScript } from '@/utils/sentryFilters';

jest.mock('@sentry/nextjs', () => ({ ...jest.requireActual('@sentry/nextjs'), init: jest.fn() }));
jest.mock('@/utils/chunkReload', () => ({ installChunkReload: jest.fn() }));

// CASSPEA-WEB-1's stack as the scraper's engine printed it. Sentry stored
// exactly these six frames, so this is what beforeSend saw.
const denoStack = [
	"TypeError: Cannot read properties of undefined (reading 'getReader')",
	'    at I (<script>:2:17783)',
	'    at <script>:2:21228',
	'    at xm (<script>:1:98865)',
	'    at <script>:1:100633',
	'    at ext:core/01_core.js:294:9',
	'    at eventLoopTick (ext:core/01_core.js:178:7)',
].join('\n');

// The same error if a real browser ever hit it on the live site.
const browserStack = [
	"TypeError: Cannot read properties of undefined (reading 'getReader')",
	'    at I (https://www.casspea.co.uk/_next/static/chunks/1530-6f33fa429702d7ef.js:2:17783)',
	'    at https://www.casspea.co.uk/_next/static/chunks/1530-6f33fa429702d7ef.js:2:21228',
].join('\n');

/** The event Sentry's browser SDK builds from an error with this stack. */
function errorEvent(stack: string): ErrorEvent {
	return {
		type: undefined,
		exception: {
			values: [{
				type: 'TypeError',
				value: "Cannot read properties of undefined (reading 'getReader')",
				stacktrace: { frames: Sentry.defaultStackParser(stack) },
			}],
		},
	};
}

describe('isFromDeno', () => {
	it('recognises the scraper behind CASSPEA-WEB-1', () => {
		expect(isFromDeno(errorEvent(denoStack))).toBe(true);
	});

	it('keeps the same error from a real browser', () => {
		expect(isFromDeno(errorEvent(browserStack))).toBe(false);
	});

	it('keeps events without a stack trace', () => {
		expect(isFromDeno({ message: 'checkout failed' })).toBe(false);
		expect(isFromDeno({ exception: { values: [{ type: 'Error', value: 'boom' }] } })).toBe(false);
	});
});

/** An uncaught error with these frames, as Sentry stored it. */
function uncaught(type: string, value: string, filenames: string[]): ErrorEvent {
	return {
		type: undefined,
		exception: {
			values: [{
				type,
				value,
				mechanism: { type: 'auto.browser.global_handlers.onerror', handled: false },
				stacktrace: { frames: filenames.map(filename => ({ filename, lineno: 1, colno: 1, in_app: true })) },
			}],
		},
	};
}

// What Sentry stored for the errors of 9 Dec 2026: none has a frame in our files.
const chromeTranslate = uncaught('RangeError', 'Maximum call stack size exceeded.', [
	'app:///checkout/success', 'app:///checkout/success', 'app:///checkout/success',
]);
const facebookIos = uncaught('TypeError', "undefined is not an object (evaluating 'window.webkit.messageHandlers')", [
	'app:///shop-now', 'app:///shop-now', 'app:///shop-now',
]);
const facebookAndroid = uncaught('SyntaxError', 'Invalid or unexpected token', ['app://browser_declutter']);

describe('isFromInjectedScript', () => {
	it('recognises errors from scripts the browser put in the page', () => {
		expect(isFromInjectedScript(chromeTranslate)).toBe(true);
		expect(isFromInjectedScript(facebookIos)).toBe(true);
		expect(isFromInjectedScript(facebookAndroid)).toBe(true);
		// The same, before Sentry rewrites our domain to app://.
		expect(isFromInjectedScript(uncaught('TypeError', 'boom', ['https://www.casspea.co.uk/cart']))).toBe(true);
	});

	it('keeps an error with a single frame in our code', () => {
		expect(isFromInjectedScript(uncaught('TypeError', 'boom', [
			'app:///cart',
			'app:///_next/static/chunks/1983-8042d49d77997fc9.js',
		]))).toBe(false);
		expect(isFromInjectedScript(uncaught('TypeError', 'boom', [
			'https://www.casspea.co.uk/_next/static/chunks/app/cart/page-abc.js?dpl=1',
		]))).toBe(false);
	});

	it('keeps errors from other script files', () => {
		expect(isFromInjectedScript(uncaught('TypeError', 'boom', ['https://consent.cookiebot.com/uc.js']))).toBe(false);
	});

	it('keeps errors we report ourselves and errors without a stack', () => {
		const handled = uncaught('Error', 'checkout failed', ['app:///checkout/confirm']);
		handled.exception!.values![0].mechanism = { type: 'generic', handled: true };
		expect(isFromInjectedScript(handled)).toBe(false);
		expect(isFromInjectedScript(uncaught('Error', 'boom', []))).toBe(false);
		expect(isFromInjectedScript({ message: 'checkout failed' })).toBe(false);
		expect(isFromInjectedScript(errorEvent(browserStack))).toBe(false);
	});
});

describe('the browser Sentry config', () => {
	it('drops errors from Deno and sends the rest', async () => {
		await import('@/instrumentation-client');
		const { beforeSend } = (Sentry.init as jest.Mock).mock.calls[0][0];

		expect(beforeSend(errorEvent(denoStack), {})).toBeNull();
		const fromBrowser = errorEvent(browserStack);
		expect(beforeSend(fromBrowser, {})).toBe(fromBrowser);
	});

	it('drops errors from injected scripts', async () => {
		await import('@/instrumentation-client');
		const { beforeSend } = (Sentry.init as jest.Mock).mock.calls[0][0];

		expect(beforeSend(chromeTranslate, {})).toBeNull();
		expect(beforeSend(facebookIos, {})).toBeNull();
		expect(beforeSend(facebookAndroid, {})).toBeNull();
	});

	it("tags what it sends with the page's language", async () => {
		await import('@/instrumentation-client');
		const { beforeSend } = (Sentry.init as jest.Mock).mock.calls[0][0];

		document.documentElement.lang = 'zh-CN';
		document.documentElement.className = 'translated-ltr';
		const sent = beforeSend(errorEvent(browserStack), {});
		expect(sent.tags).toEqual({ page_lang: 'zh-CN', page_translated: 'yes' });
	});
});
