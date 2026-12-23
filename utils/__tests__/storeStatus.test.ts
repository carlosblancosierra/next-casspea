import { isStoreOpen, STORE_CLOSED, STORE_CLOSED_REOPEN_LABEL } from '@/utils/storeStatus';

describe('closed until further notice', () => {
    it('is closed now, back on Monday 11 January', () => {
        expect(STORE_CLOSED).toBe(true);
        expect(STORE_CLOSED_REOPEN_LABEL).toBe('on Monday 11 January');
    });

    it('takes no orders whatever the date, until the switch is turned off', () => {
        expect(isStoreOpen(null, new Date('2026-12-23T13:00:00Z'))).toBe(false);
        expect(isStoreOpen(null, new Date('2027-01-20T10:00:00Z'))).toBe(false);
    });
});
