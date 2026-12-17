/**
 * Christmas 2026 delivery deadlines, in one place.
 *
 * The countdown (announcement bar, product page, cart) and the notes on the
 * checkout's delivery options all read from here, so they cannot disagree.
 *
 * These are the last order times for delivery BEFORE Christmas, not the end
 * of the services: Tracked 48 and Tracked 24 stay on sale after their cutoff,
 * and the checkout says plainly that they are no longer expected to arrive in
 * time. Nothing here hides or blocks an option.
 *
 * London is on GMT (UTC+0) in December, so the "Z" times below are London
 * times.
 *
 * Phases:
 *   before TRACKED_48_CUTOFF            → 'tracked48' (both services in time)
 *   TRACKED_48_CUTOFF – TRACKED_24_CUTOFF → 'tracked24' (only Tracked 24)
 *   TRACKED_24_CUTOFF – COUNTDOWN_END     → 'closed'
 *   from COUNTDOWN_END (28 Dec 00:00)     → null: nothing is shown, and the
 *                                           announcement bar goes back to its
 *                                           usual copy.
 */

/** Last order for Christmas delivery with Tracked 48: Friday 18 Dec, 13:00 London. */
export const TRACKED_48_CUTOFF = new Date('2026-12-18T13:00:00Z');
export const TRACKED_48_LABEL = 'Fri 18 Dec, 1pm';

/** Last order for Christmas delivery with Tracked 24: Monday 21 Dec, 13:00 London. */
export const TRACKED_24_CUTOFF = new Date('2026-12-21T13:00:00Z');
export const TRACKED_24_LABEL = 'Mon 21 Dec, 1pm';

/** The countdown is shown up to the end of 27 December, then disappears. */
export const COUNTDOWN_END = new Date('2026-12-28T00:00:00Z');

export type ChristmasPhase = 'tracked48' | 'tracked24' | 'closed';

/** The phase at `now`, or null once the Christmas period is over. */
export function getChristmasPhase(now: Date): ChristmasPhase | null {
    const t = now.getTime();
    if (Number.isNaN(t)) return null;
    if (t < TRACKED_48_CUTOFF.getTime()) return 'tracked48';
    if (t < TRACKED_24_CUTOFF.getTime()) return 'tracked24';
    if (t < COUNTDOWN_END.getTime()) return 'closed';
    return null;
}

/** What the countdown counts down to in each phase; nothing once it is closed. */
export function getPhaseDeadline(phase: ChristmasPhase): Date | null {
    if (phase === 'tracked48') return TRACKED_48_CUTOFF;
    if (phase === 'tracked24') return TRACKED_24_CUTOFF;
    return null;
}

export type TimeLeft = { days: number; hours: number; minutes: number; seconds: number };

export function getTimeLeft(deadline: Date, now: Date): TimeLeft | null {
    const diff = deadline.getTime() - now.getTime();
    if (!(diff > 0)) return null;
    return {
        days: Math.floor(diff / 86_400_000),
        hours: Math.floor((diff % 86_400_000) / 3_600_000),
        minutes: Math.floor((diff % 3_600_000) / 60_000),
        seconds: Math.floor((diff % 60_000) / 1000),
    };
}

/**
 * `?xmasNow=2026-12-19T10:00:00Z` pretends it is that time, to check each
 * phase before it happens. Only the display changes: prices, options and
 * what the API accepts are untouched.
 */
export const XMAS_NOW_PARAM = 'xmasNow';

/** A full date and time only; anything else (`?xmasNow=off`) clears the override. */
export function parseXmasNow(value: string | null | undefined): Date | null {
    if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

export type ChristmasService = 'tracked48' | 'tracked24';

/**
 * Which Christmas deadline a shipping option falls under, by its name.
 *
 * Matched on the name ("Tracked 48®", "Tracked 24®") because nothing else
 * tells the two apart: Tracked 24 and Special Delivery share the same
 * delivery_speed, and row ids differ between environments. Special Delivery
 * and collection get no Christmas note.
 */
export function getChristmasService(option: { name?: string | null }): ChristmasService | null {
    const name = option.name ?? '';
    if (/tracked\s*48/i.test(name)) return 'tracked48';
    if (/tracked\s*24/i.test(name)) return 'tracked24';
    return null;
}

export type ChristmasNote = {
    /** 'onTime': ordering now still makes Christmas. 'late': it does not. */
    tone: 'onTime' | 'late';
    text: string;
};

/** What the checkout says about one delivery option at `now`, or null. */
export function getChristmasDeliveryNote(
    option: { name?: string | null },
    now: Date,
): ChristmasNote | null {
    const service = getChristmasService(option);
    const phase = getChristmasPhase(now);
    if (!service || !phase) return null;

    const cutoff = service === 'tracked48' ? TRACKED_48_CUTOFF : TRACKED_24_CUTOFF;
    const label = service === 'tracked48' ? TRACKED_48_LABEL : TRACKED_24_LABEL;
    const serviceName = service === 'tracked48' ? 'Tracked 48' : 'Tracked 24';

    if (now.getTime() < cutoff.getTime()) {
        return { tone: 'onTime', text: `Order by ${label} for Christmas delivery.` };
    }

    // Tracked 48 has missed it but Tracked 24 has not: point at the one
    // that still works rather than only saying no.
    if (service === 'tracked48' && phase === 'tracked24') {
        return {
            tone: 'late',
            text: `Not expected to arrive before Christmas: the last order time for ${serviceName} was ${label}. Choose Tracked 24 by ${TRACKED_24_LABEL} for Christmas delivery.`,
        };
    }

    return {
        tone: 'late',
        text: `Not expected to arrive before Christmas: the last order time for ${serviceName} was ${label}.`,
    };
}
