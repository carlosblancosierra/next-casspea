import * as Sentry from '@sentry/nextjs';
import type { FetchArgs, FetchBaseQueryError } from '@reduxjs/toolkit/query';

/**
 * Reports an API call that failed on the API's side or never reached it.
 *
 * RTK Query does not throw: a request the browser blocks (CORS), a network
 * failure, a timeout or a 500 all come back as `result.error`, so Sentry saw
 * none of them. On 29 Nov 2026 the API refused the CORS preflight for every
 * call, nobody could add to the cart, and Sentry stayed silent. Now each
 * endpoint and failure kind becomes its own Sentry issue.
 *
 * Not reported: 4xx answers (validation, auth: the API working as designed),
 * requests the page cancelled itself, and failures while the device is
 * offline.
 */
export function isReportableApiError(error: FetchBaseQueryError): boolean {
	if (error.status === 'FETCH_ERROR') {
		if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
		return !/AbortError/i.test(String(error.error));
	}
	if (error.status === 'TIMEOUT_ERROR') return true;
	// A proxy's HTML error page in place of JSON.
	if (error.status === 'PARSING_ERROR') return error.originalStatus >= 500;
	return typeof error.status === 'number' && error.status >= 500;
}

function describe(args: string | FetchArgs): { method: string; path: string } {
	const url = typeof args === 'string' ? args : args.url;
	const method = (typeof args === 'string' ? 'GET' : args.method || 'GET').toUpperCase();
	// The query string can hold an email or a code; the path is enough.
	return { method, path: url.split('?')[0] };
}

export function reportFailedApiCall(args: string | FetchArgs, endpoint: string, error: FetchBaseQueryError): void {
	if (!isReportableApiError(error)) return;
	const { method, path } = describe(args);
	const status = String(error.status === 'PARSING_ERROR' ? error.originalStatus : error.status);
	try {
		Sentry.captureException(new Error(`API call failed: ${method} ${path} (${status})`), {
			// One issue per endpoint and failure kind, whatever ids are in the path.
			fingerprint: ['api-call-failed', endpoint, status],
			tags: { 'api.endpoint': endpoint, 'api.status': status, 'api.method': method },
			extra: { path, detail: 'error' in error ? String(error.error) : undefined },
		});
	} catch {
		// Reporting must never break the call it reports on.
	}
}
