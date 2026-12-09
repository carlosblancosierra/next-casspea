import * as Sentry from '@sentry/nextjs';
import { sentryOptions } from '@/config/sentry';
import { installChunkReload } from '@/utils/chunkReload';
import { isFromDeno, isFromInjectedScript } from '@/utils/sentryFilters';
import { installSentryReplay, replaysOnErrorSampleRate, replaysSessionSampleRate } from '@/utils/sentryReplay';
import { installTranslationGuard, translationTags } from '@/utils/translationGuard';

// A tab left open across a deploy asks for chunks that no longer exist; reload
// it once instead of leaving the click dead. See utils/chunkReload.ts.
installChunkReload();

// Chrome's translate rewrites the page's text under React, and React then
// crashed on the next update (CASSPEA-WEB-7). See utils/translationGuard.ts.
installTranslationGuard();

// Browser side: uncaught errors, unhandled promise rejections and anything
// passed to captureError() in utils/analytics.ts.
Sentry.init({
	...sentryOptions,
	ignoreErrors: [
		// Browser extensions and flaky mobile connections, not our bugs.
		'ResizeObserver loop limit exceeded',
		'ResizeObserver loop completed with undelivered notifications',
		'Non-Error promise rejection captured',
		// Android Google app / in-app WebView bridge, not our code. It was 373
		// of the 452 people with a JS error in PostHog over 30 days.
		'Java object is gone',
	],
	denyUrls: [/^chrome-extension:\/\//, /^moz-extension:\/\//, /^safari-web-extension:\/\//],
	// Scrapers that run our pages on Deno behind a Chrome user agent. Their
	// fetch() gives no response body, so React's prefetch throws on it
	// (CASSPEA-WEB-1). See utils/sentryFilters.ts.
	// Scripts injected by browsers and in-app browsers (Chrome's translate,
	// Facebook's webview) fail inside the page but are not our code; see
	// isFromInjectedScript. What is left is tagged with the page's language,
	// so a translated page shows up as such.
	beforeSend: event => {
		if (isFromDeno(event) || isFromInjectedScript(event)) return null;
		event.tags = { ...event.tags, ...translationTags() };
		return event;
	},
	// Recorded only after statistics consent; see utils/sentryReplay.ts.
	replaysSessionSampleRate,
	replaysOnErrorSampleRate,
	// No sentry-trace or baggage headers on requests to the API. Its CORS
	// preflight refuses headers it does not list, so sending them made every
	// API call fail: the cart could not be updated (29 Nov 2026). Send them
	// only once casspea-v2 allows them in CORS_ALLOW_HEADERS and that is live.
	tracePropagationTargets: [],
});

installSentryReplay();

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
