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
export function isFromDeno(event: Event): boolean {
	return (event.exception?.values ?? []).some(exception =>
		(exception.stacktrace?.frames ?? []).some(frame => frame.filename?.startsWith('ext:')),
	);
}

/** The path of a script served by this site, or null for anything else. */
function sameOriginScriptPath(filename: string | undefined): string | null {
	if (!filename) return null;
	// @sentry/nextjs rewrites our own frames to app:///<path> before beforeSend.
	if (filename.startsWith('app:///')) return filename.slice('app://'.length);
	if (typeof window !== 'undefined' && filename.startsWith(`${window.location.origin}/`)) {
		return new URL(filename).pathname;
	}
	return null;
}

/**
 * True for an error thrown inside a script that looks like ours but is not.
 *
 * CASSPEA-WEB-2 was thrown in /device/inject.js, which our build does not
 * produce: something on the visitor's machine (security software, an
 * extension) injected it into the page from our origin. Everything we serve
 * as JavaScript lives under /_next/ (public/ holds no scripts), so an error
 * whose innermost frame is in any other same-origin .js file is not our bug.
 * Errors from inline scripts carry the page's URL, not a .js file, and are kept.
 */
export function isFromInjectedScript(event: Event): boolean {
	const values = event.exception?.values ?? [];
	const frames = values[values.length - 1]?.stacktrace?.frames ?? [];
	const path = sameOriginScriptPath(frames[frames.length - 1]?.filename);
	return !!path && path.split('?')[0].endsWith('.js') && !path.startsWith('/_next/');
}
