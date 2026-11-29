import * as Sentry from '@sentry/nextjs';
import type { FetchBaseQueryError } from '@reduxjs/toolkit/query';
import { isReportableApiError, reportFailedApiCall } from '@/utils/apiErrors';

jest.mock('@sentry/nextjs', () => ({ captureException: jest.fn() }));
const captureException = Sentry.captureException as jest.Mock;

// What fetchBaseQuery returns when the browser blocks a request on CORS, as
// every API call did on 29 Nov 2026.
const corsBlocked: FetchBaseQueryError = { status: 'FETCH_ERROR', error: 'TypeError: Failed to fetch' };

beforeEach(() => {
	captureException.mockClear();
	Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
});

describe('isReportableApiError', () => {
	it('reports blocked requests, timeouts and 5xx answers', () => {
		expect(isReportableApiError(corsBlocked)).toBe(true);
		expect(isReportableApiError({ status: 'TIMEOUT_ERROR', error: 'timeout' })).toBe(true);
		expect(isReportableApiError({ status: 500, data: {} })).toBe(true);
		expect(isReportableApiError({ status: 503, data: {} })).toBe(true);
		expect(isReportableApiError({ status: 'PARSING_ERROR', originalStatus: 502, data: '<html>', error: 'x' })).toBe(true);
	});

	it('leaves out 4xx answers, cancelled requests and offline devices', () => {
		expect(isReportableApiError({ status: 400, data: { email: ['required'] } })).toBe(false);
		expect(isReportableApiError({ status: 401, data: {} })).toBe(false);
		expect(isReportableApiError({ status: 404, data: {} })).toBe(false);
		expect(isReportableApiError({ status: 'PARSING_ERROR', originalStatus: 200, data: '', error: 'x' })).toBe(false);
		expect(isReportableApiError({ status: 'FETCH_ERROR', error: 'AbortError: The user aborted a request.' })).toBe(false);
		Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
		expect(isReportableApiError(corsBlocked)).toBe(false);
	});
});

describe('reportFailedApiCall', () => {
	it('sends the cart outage to Sentry as one issue per endpoint and failure', () => {
		reportFailedApiCall({ url: '/carts/items/?code=SECRET', method: 'post' }, 'addCartItem', corsBlocked);

		expect(captureException).toHaveBeenCalledTimes(1);
		const [error, context] = captureException.mock.calls[0];
		expect(error.message).toBe('API call failed: POST /carts/items/ (FETCH_ERROR)');
		expect(context.fingerprint).toEqual(['api-call-failed', 'addCartItem', 'FETCH_ERROR']);
		expect(context.tags).toMatchObject({ 'api.endpoint': 'addCartItem', 'api.status': 'FETCH_ERROR' });
		expect(JSON.stringify(context)).not.toContain('SECRET');
	});

	it('sends nothing for a 4xx', () => {
		reportFailedApiCall('/carts/', 'getCart', { status: 404, data: {} });
		expect(captureException).not.toHaveBeenCalled();
	});
});
