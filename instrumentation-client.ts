import * as Sentry from '@sentry/nextjs';
import { sentryOptions } from '@/config/sentry';
import { installChunkReload } from '@/utils/chunkReload';
import { isFromDeno } from '@/utils/sentryFilters';
import { installSentryReplay, replaysOnErrorSampleRate, replaysSessionSampleRate } from '@/utils/sentryReplay';

// A tab left open across a deploy asks for chunks that no longer exist; reload
// it once instead of leaving the click dead. See utils/chunkReload.ts.
installChunkReload();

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
	beforeSend: event => (isFromDeno(event) ? null : event),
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
