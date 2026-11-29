import { chromium } from 'playwright';

// Analytics and the cookie banner are blocked at DNS level, so a check never
// counts as a visitor and no banner covers the page.
//
// Never with page.route(): Playwright's request interception makes Chromium
// skip CORS preflights, and a refused preflight is exactly what these checks
// exist to catch (29 Nov 2026). A check written with page.route() passed
// against the build that broke the cart.
const BLOCKED_HOSTS = [
	'*.cookiebot.com',
	'*.googletagmanager.com',
	'*.google-analytics.com',
	'*.posthog.com',
	'*.facebook.net',
	'*.doubleclick.net',
];

export function launchBrowser() {
	return chromium.launch({
		args: [`--host-resolver-rules=${BLOCKED_HOSTS.map(host => `MAP ${host} ~NOTFOUND`).join(', ')}`],
	});
}

/** The commit the page was built from, as the Sentry build plugin records it. */
export function liveRelease(page) {
	return page.evaluate(() => globalThis.SENTRY_RELEASE?.id ?? null);
}

/** Prints a GitHub Actions error annotation, or a plain line elsewhere. */
export function reportError(title, message) {
	if (process.env.GITHUB_ACTIONS) {
		console.log(`::error title=${title}::${message.replace(/\n/g, '%0A')}`);
	} else {
		console.error(`${title}: ${message}`);
	}
}
