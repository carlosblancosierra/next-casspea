import type { Event } from '@sentry/nextjs';

/**
 * True for an error from JavaScript that ran on Deno rather than in a browser.
 *
 * CASSPEA-WEB-1 came from a scraper built on Deno's JavaScript engine. It
 * loads our pages with a Chrome user agent and runs their scripts, even the
 * `nomodule` polyfills that real Chrome skips, and its fetch() returns
 * responses without a body. So when a <Link> prefetches a page, React's RSC
 * client fails on `res.body.getReader()`. No visitor's browser can hit that:
 * every browser Next 14 supports gives fetch responses a body stream.
 *
 * Deno runs its event loop from ext:core/01_core.js, so that file sits at the
 * bottom of the stack. Code under ext: exists only in Deno; browsers name
 * scripts by their URL.
 */
/**
 * True for an uncaught error none of whose stack frames is in a script file.
 *
 * Every line of our code runs from a file under /_next/static/. Scripts that
 * browsers and in-app browsers inject into the page show up instead under the
 * page's own address (app:///cart, https://www.casspea.co.uk/shop-now) or a
 * made-up one (app://browser_declutter). On 9 Dec 2026 those were most of the
 * site's errors:
 * - "Maximum call stack size exceeded" in a script Chrome for iOS injected
 *   (most likely its translator: the phone was set to Chinese), on every
 *   checkout page of one customer (CASSPEA-WEB-B to WEB-H);
 * - "window.webkit.messageHandlers" from Facebook's iOS in-app browser
 *   (CASSPEA-WEB-4, WEB-5);
 * - "Invalid or unexpected token" from Facebook's Android one (CASSPEA-WEB-6).
 * We cannot fix any of them, and they buried the errors we can.
 *
 * Only errors caught by the global onerror handler are dropped: anything we
 * report ourselves, or that has a single frame of ours, still goes through.
 */
export function isFromInjectedScript(event: Event): boolean {
	const exceptions = event.exception?.values ?? [];
	if (exceptions.length === 0) return false;
	return exceptions.every(exception => {
		const frames = exception.stacktrace?.frames ?? [];
		return (
			exception.mechanism?.type === 'auto.browser.global_handlers.onerror' &&
			frames.length > 0 &&
			!frames.some(frame => isScriptFile(frame.filename))
		);
	});
}

function isScriptFile(filename: string | undefined): boolean {
	if (!filename) return false;
	const path = filename.split(/[?#]/)[0];
	return path.includes('/_next/') || /\.m?js$/i.test(path);
}

export function isFromDeno(event: Event): boolean {
	return (event.exception?.values ?? []).some(exception =>
		(exception.stacktrace?.frames ?? []).some(frame => frame.filename?.startsWith('ext:')),
	);
}
