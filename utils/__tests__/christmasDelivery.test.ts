import {
    DISPATCH_RESUMES,
    getChristmasDeliveryNote,
    getChristmasPhase,
    getChristmasService,
    getPhaseDeadline,
    getTimeLeft,
    isHeldForJanuary,
    LAST_COLLECTION,
    ORDERS_REOPEN,
    parseXmasNow,
    PICKUP_ORDER_CUTOFF,
    SPECIAL_DELIVERY_CUTOFF,
    TRACKED_24_CUTOFF,
    TRACKED_48_CUTOFF,
} from '@/utils/christmasDelivery';
import { getEarliestDispatch, getNextShippingDays, isShippingDay } from '@/utils/shippingDays';

const at = (iso: string) => new Date(iso);

describe('Christmas last order times', () => {
    it('match the times set on the backend, in London time', () => {
        // December and January in London are GMT, so London time is UTC.
        expect(TRACKED_48_CUTOFF.toISOString()).toBe('2026-12-18T13:00:00.000Z');
        expect(TRACKED_24_CUTOFF.toISOString()).toBe('2026-12-21T13:00:00.000Z');
        expect(SPECIAL_DELIVERY_CUTOFF.toISOString()).toBe('2026-12-22T13:00:00.000Z');
        expect(LAST_COLLECTION.toISOString()).toBe('2026-12-23T14:00:00.000Z');
        expect(PICKUP_ORDER_CUTOFF.toISOString()).toBe('2026-12-23T12:00:00.000Z');
        expect(ORDERS_REOPEN.toISOString()).toBe('2027-01-11T00:00:00.000Z');
        expect(DISPATCH_RESUMES.toISOString()).toBe('2027-01-11T00:00:00.000Z');
    });

    it.each([
        ['2026-12-17T16:00:00Z', 'shipping'],
        ['2026-12-21T13:00:00Z', 'shipping'],
        ['2026-12-22T12:59:59Z', 'shipping'],
        ['2026-12-22T13:00:00Z', 'pickup'],
        ['2026-12-23T11:59:59Z', 'pickup'],
        ['2026-12-23T12:00:00Z', 'closed'],
        ['2026-12-28T10:00:00Z', 'closed'],
        ['2027-01-10T23:59:59Z', 'closed'],
        ['2027-01-11T00:00:00Z', null],
    ])('with the shop opened again, at %s the phase is %s', (iso, phase) => {
        expect(getChristmasPhase(at(iso), false)).toBe(phase);
    });

    it('stays closed after 11 January while the shop is closed until further notice', () => {
        expect(getChristmasPhase(at('2026-12-23T12:00:00Z'), true)).toBe('closed');
        expect(getChristmasPhase(at('2027-01-20T10:00:00Z'), true)).toBe('closed');
        // Before collection ends, the switch changes nothing.
        expect(getChristmasPhase(at('2026-12-22T13:00:00Z'), true)).toBe('pickup');
    });

    it('counts down to the end of shipping, then to the store closing, then to nothing', () => {
        expect(getPhaseDeadline('shipping')).toBe(SPECIAL_DELIVERY_CUTOFF);
        expect(getPhaseDeadline('pickup')).toBe(PICKUP_ORDER_CUTOFF);
        expect(getPhaseDeadline('closed')).toBeNull();
        expect(getPhaseDeadline('reopened')).toBeNull();
        expect(getTimeLeft(SPECIAL_DELIVERY_CUTOFF, at('2026-12-18T10:00:00Z'))).toEqual({
            days: 4, hours: 3, minutes: 0, seconds: 0,
        });
        expect(getTimeLeft(TRACKED_48_CUTOFF, TRACKED_48_CUTOFF)).toBeNull();
    });

    it('only takes a full date and time as an override', () => {
        expect(parseXmasNow('2026-12-19T10:00:00Z')?.toISOString()).toBe('2026-12-19T10:00:00.000Z');
        expect(parseXmasNow('off')).toBeNull();
        expect(parseXmasNow('2026-12-19')).toBeNull();
        expect(parseXmasNow(null)).toBeNull();
    });

    it('never holds orders for January: we reopen on the day posting starts', () => {
        expect(isHeldForJanuary(at('2026-12-28T10:00:00Z'))).toBe(false);
        expect(isHeldForJanuary(at('2027-01-11T10:00:00Z'))).toBe(false);
    });
});

describe('Christmas notes on delivery options', () => {
    const tracked48 = { name: 'Tracked 48®' };
    const tracked24 = { name: 'Tracked 24®' };
    const special = { name: 'Special Delivery' };

    it('recognises the services by name and leaves collection alone', () => {
        expect(getChristmasService(tracked48)).toBe('tracked48');
        expect(getChristmasService(tracked24)).toBe('tracked24');
        expect(getChristmasService(special)).toBe('special');
        expect(getChristmasService({ name: 'Pick up' })).toBeNull();
    });

    it('gives each service its own last order time while it is ahead', () => {
        const now = at('2026-12-17T16:00:00Z');
        expect(getChristmasDeliveryNote(tracked48, now)).toBe('Order by Fri 18 Dec, 1pm for Christmas delivery.');
        expect(getChristmasDeliveryNote(tracked24, now)).toBe('Order by Mon 21 Dec, 1pm for Christmas delivery.');
        expect(getChristmasDeliveryNote(special, now)).toBe('Order by Tue 22 Dec, 1pm for Christmas delivery.');
    });

    it('says nothing once it has passed: the backend sends the option disabled with the reason', () => {
        const now = at('2026-12-21T14:00:00Z');
        expect(getChristmasDeliveryNote(tracked48, now)).toBeNull();
        expect(getChristmasDeliveryNote(tracked24, now)).toBeNull();
        expect(getChristmasDeliveryNote(special, now)).toBe('Order by Tue 22 Dec, 1pm for Christmas delivery.');
        expect(getChristmasDeliveryNote(special, at('2027-01-13T10:00:00Z'))).toBeNull();
    });
});

describe('Christmas break in posting days', () => {
    it('posts and collects nothing from 24 Dec to 10 Jan', () => {
        expect(isShippingDay(new Date(2026, 11, 23))).toBe(true);
        expect(isShippingDay(new Date(2026, 11, 24))).toBe(false);
        expect(isShippingDay(new Date(2026, 11, 29))).toBe(false);
        expect(isShippingDay(new Date(2027, 0, 10))).toBe(false);
        expect(isShippingDay(new Date(2027, 0, 11))).toBe(true);
    });

    it('posts nothing before Mon 11 Jan', () => {
        expect(getEarliestDispatch(at('2026-12-28T09:00:00Z'))).toEqual(new Date(2027, 0, 11));
    });

    it('offers 23 Dec and then 11 Jan to collect', () => {
        const days = getNextShippingDays(new Date(2026, 11, 22), 3);
        expect(days).toEqual([new Date(2026, 11, 22), new Date(2026, 11, 23), new Date(2027, 0, 11)]);
    });
});
