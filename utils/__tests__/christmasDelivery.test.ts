import {
    COUNTDOWN_END,
    getChristmasDeliveryNote,
    getChristmasPhase,
    getChristmasService,
    getPhaseDeadline,
    getTimeLeft,
    parseXmasNow,
    TRACKED_24_CUTOFF,
    TRACKED_48_CUTOFF,
} from '@/utils/christmasDelivery';

const at = (iso: string) => new Date(iso);

describe('Christmas delivery schedule', () => {
    it('closes Tracked 48 on Friday 18 Dec and Tracked 24 on Monday 21 Dec, both at 1pm London', () => {
        // December in London is GMT, so 13:00 London is 13:00 UTC.
        expect(TRACKED_48_CUTOFF.toISOString()).toBe('2026-12-18T13:00:00.000Z');
        expect(TRACKED_24_CUTOFF.toISOString()).toBe('2026-12-21T13:00:00.000Z');
        expect(COUNTDOWN_END.toISOString()).toBe('2026-12-28T00:00:00.000Z');
    });

    it.each([
        ['2026-12-17T16:00:00Z', 'tracked48'],
        ['2026-12-18T12:59:59Z', 'tracked48'],
        ['2026-12-18T13:00:00Z', 'tracked24'],
        ['2026-12-19T10:00:00Z', 'tracked24'],
        ['2026-12-21T13:00:00Z', 'closed'],
        ['2026-12-22T10:00:00Z', 'closed'],
        ['2026-12-27T23:59:59Z', 'closed'],
        ['2026-12-28T00:00:00Z', null],
        ['2026-12-28T10:00:00Z', null],
    ])('at %s the phase is %s', (iso, phase) => {
        expect(getChristmasPhase(at(iso))).toBe(phase);
    });

    it('counts down to the phase deadline, and to nothing once closed', () => {
        expect(getPhaseDeadline('tracked48')).toBe(TRACKED_48_CUTOFF);
        expect(getPhaseDeadline('tracked24')).toBe(TRACKED_24_CUTOFF);
        expect(getPhaseDeadline('closed')).toBeNull();
        expect(getTimeLeft(TRACKED_48_CUTOFF, at('2026-12-17T16:00:00Z'))).toEqual({
            days: 0, hours: 21, minutes: 0, seconds: 0,
        });
        expect(getTimeLeft(TRACKED_48_CUTOFF, TRACKED_48_CUTOFF)).toBeNull();
    });

    it('only takes a full date and time as an override', () => {
        expect(parseXmasNow('2026-12-19T10:00:00Z')?.toISOString()).toBe('2026-12-19T10:00:00.000Z');
        expect(parseXmasNow('off')).toBeNull();
        expect(parseXmasNow('2026-12-19')).toBeNull();
        expect(parseXmasNow(null)).toBeNull();
    });
});

describe('Christmas notes on delivery options', () => {
    const tracked48 = { name: 'Tracked 48®' };
    const tracked24 = { name: 'Tracked 24®' };

    it('recognises the services by name and leaves the others alone', () => {
        expect(getChristmasService(tracked48)).toBe('tracked48');
        expect(getChristmasService(tracked24)).toBe('tracked24');
        expect(getChristmasService({ name: 'Special Delivery' })).toBeNull();
        expect(getChristmasService({ name: 'Pick up' })).toBeNull();
        expect(getChristmasDeliveryNote({ name: 'Special Delivery' }, at('2026-12-22T10:00:00Z'))).toBeNull();
    });

    it('before Friday 1pm both services make Christmas', () => {
        const now = at('2026-12-17T16:00:00Z');
        expect(getChristmasDeliveryNote(tracked48, now)).toEqual({
            tone: 'onTime', text: 'Order by Fri 18 Dec, 1pm for Christmas delivery.',
        });
        expect(getChristmasDeliveryNote(tracked24, now)).toEqual({
            tone: 'onTime', text: 'Order by Mon 21 Dec, 1pm for Christmas delivery.',
        });
    });

    it('after Friday 1pm Tracked 48 is still offered but marked late, and points at Tracked 24', () => {
        const now = at('2026-12-19T10:00:00Z');
        const note = getChristmasDeliveryNote(tracked48, now);
        expect(note?.tone).toBe('late');
        expect(note?.text).toContain('Not expected to arrive before Christmas');
        expect(note?.text).toContain('Choose Tracked 24 by Mon 21 Dec, 1pm');
        expect(getChristmasDeliveryNote(tracked24, now)?.tone).toBe('onTime');
    });

    it('after Monday 1pm both are marked late, and nothing is said after 27 December', () => {
        const now = at('2026-12-22T10:00:00Z');
        expect(getChristmasDeliveryNote(tracked48, now)?.tone).toBe('late');
        expect(getChristmasDeliveryNote(tracked48, now)?.text).not.toContain('Choose Tracked 24');
        expect(getChristmasDeliveryNote(tracked24, now)).toEqual({
            tone: 'late',
            text: 'Not expected to arrive before Christmas: the last order time for Tracked 24 was Mon 21 Dec, 1pm.',
        });
        expect(getChristmasDeliveryNote(tracked24, at('2026-12-28T10:00:00Z'))).toBeNull();
    });
});
