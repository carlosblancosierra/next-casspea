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
	// Send sentry-trace and baggage to our API, so an error in casspea-api
	// joins this visitor's trace and replay. The API must allow both headers
	// in CORS first (casspea-v2 erp/settings.py CORS_ALLOW_HEADERS), or every
	// call to it fails its preflight. A string matches anywhere in the URL.
	tracePropagationTargets: process.env.NEXT_PUBLIC_HOST ? [process.env.NEXT_PUBLIC_HOST] : [],
});

installSentryReplay();

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
