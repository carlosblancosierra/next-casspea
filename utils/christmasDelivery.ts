/**
 * Christmas 2026: last order times, the break, and what the shop says.
 *
 * The countdown (announcement bar, product page, cart) and the checkout's
 * notes all read from here, so they cannot disagree.
 *
 * Each service closes at its last order time. The backend does the closing:
 * from then on the option comes back from the API as disabled, with the
 * reason, and the API refuses it. These times are a copy for the countdown,
 * kept in step with casspea-v2's shipping/migrations/0013: change both.
 *
 * London is on GMT (UTC+0) in December and January, so the "Z" times below
 * are London times.
 *
 * Back on Monday 11 January, and closed until then: ORDERS_REOPEN and
 * DISPATCH_RESUMES are the same moment, so there is no 'reopened' phase. The
 * 'closed' phase also lasts for as long as STORE_CLOSED (utils/storeStatus.ts)
 * is on, so the bar keeps saying we are closed until the shop is opened again.
 *
 * Phases:
 *   before SPECIAL_DELIVERY_CUTOFF           → 'shipping' (last shipping of the year)
 *   SPECIAL_DELIVERY_CUTOFF – PICKUP_ORDER_CUTOFF → 'pickup' (collection only)
 *   PICKUP_ORDER_CUTOFF – ORDERS_REOPEN      → 'closed' (nothing can be ordered)
 *   ORDERS_REOPEN – DISPATCH_RESUMES         → 'reopened' (posted on 12 Jan)
 *   from DISPATCH_RESUMES                    → null: nothing is shown, and the
 *                                              announcement bar goes back to
 *                                              its usual copy.
 *
 * The countdown shows two dates only: when shipping ends (Special Delivery,
 * the last service to close) and then when the store closes (the last order
 * for collection). Each service's own time is shown at checkout.
 */

/** Tracked 48 closes: Friday 18 Dec, 13:00 London. */
export const TRACKED_48_CUTOFF = new Date('2026-12-18T13:00:00Z');
export const TRACKED_48_LABEL = 'Fri 18 Dec, 1pm';

/** Tracked 24 closes: Monday 21 Dec, 13:00 London. */
export const TRACKED_24_CUTOFF = new Date('2026-12-21T13:00:00Z');
export const TRACKED_24_LABEL = 'Mon 21 Dec, 1pm';

/** Special Delivery closes: Tuesday 22 Dec, 13:00 London. */
export const SPECIAL_DELIVERY_CUTOFF = new Date('2026-12-22T13:00:00Z');
export const SPECIAL_DELIVERY_LABEL = 'Tue 22 Dec, 1pm';

/** The last collection before Christmas: Wednesday 23 Dec, 14:00 London. */
export const LAST_COLLECTION = new Date('2026-12-23T14:00:00Z');
export const LAST_COLLECTION_LABEL = 'Wed 23 Dec, 2pm';

/**
 * The last order for collection on the 23rd. Same-day collection needs the
 * order before noon (CheckoutStorePickUp), so this is 12pm on the day.
 */
export const PICKUP_ORDER_CUTOFF = new Date('2026-12-23T12:00:00Z');
export const PICKUP_ORDER_LABEL = 'Wed 23 Dec, 12pm';

/** We are back: Monday 11 Jan, 00:00 London. */
export const ORDERS_REOPEN = new Date('2027-01-11T00:00:00Z');
export const ORDERS_REOPEN_LABEL = 'Mon 11 Jan';
/** The same day in full, for "We are back on …". */
export const BACK_ON_LABEL = 'Monday 11 January';

/**
 * Posting starts again: Monday 11 Jan. Orders taken from ORDERS_REOPEN are
 * posted, or ready to collect, from this day. The days in between are not
 * shipping days (utils/shippingDays.ts).
 */
export const DISPATCH_RESUMES = new Date('2027-01-11T00:00:00Z');
export const DISPATCH_RESUMES_LABEL = 'Mon 11 Jan';

import { STORE_CLOSED } from '@/utils/storeStatus';

export type ChristmasPhase = 'shipping' | 'pickup' | 'closed' | 'reopened';

/** The last order for shipping: Special Delivery is the last service to close. */
export const LAST_SHIPPING = SPECIAL_DELIVERY_CUTOFF;
export const LAST_SHIPPING_LABEL = SPECIAL_DELIVERY_LABEL;

const PHASE_ENDS: [ChristmasPhase, Date][] = [
    ['shipping', LAST_SHIPPING],
    ['pickup', PICKUP_ORDER_CUTOFF],
    ['closed', ORDERS_REOPEN],
    ['reopened', DISPATCH_RESUMES],
];

/**
 * The phase at `now`, or null once the Christmas period is over. While
 * `storeClosed` is on, the period never ends: it stays 'closed'.
 */
export function getChristmasPhase(now: Date, storeClosed: boolean = STORE_CLOSED): ChristmasPhase | null {
    const t = now.getTime();
    if (Number.isNaN(t)) return null;
    // Closed until further notice: once collection has ended, stay closed.
    if (storeClosed && t >= PICKUP_ORDER_CUTOFF.getTime()) return 'closed';
    const found = PHASE_ENDS.find(([, end]) => t < end.getTime());
    return found ? found[0] : null;
}

/** What the countdown counts down to in each phase; nothing while closed. */
export function getPhaseDeadline(phase: ChristmasPhase): Date | null {
    if (phase === 'shipping') return LAST_SHIPPING;
    if (phase === 'pickup') return PICKUP_ORDER_CUTOFF;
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
 * phase before it happens. Only the display changes: the countdown, the
 * checkout's notes, posting days and collection days. Prices, which options
 * are open and what the API accepts are the server's, on the real clock.
 */
export const XMAS_NOW_PARAM = 'xmasNow';

/** A full date and time only; anything else (`?xmasNow=off`) clears the override. */
export function parseXmasNow(value: string | null | undefined): Date | null {
    if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

export type ChristmasService = 'tracked48' | 'tracked24' | 'special';

/**
 * Which last order time a shipping option falls under, by its name.
 *
 * Matched on the name ("Tracked 48®", "Tracked 24®", "Special Delivery")
 * because nothing else tells them apart: Tracked 24 and Special Delivery
 * share a delivery_speed, and row ids differ between environments. The
 * backend's migration matches the same way.
 */
export function getChristmasService(option: { name?: string | null }): ChristmasService | null {
    const name = option.name ?? '';
    if (/tracked\s*48/i.test(name)) return 'tracked48';
    if (/tracked\s*24/i.test(name)) return 'tracked24';
    if (/special\s*delivery/i.test(name)) return 'special';
    return null;
}

const SERVICE_CUTOFF: Record<ChristmasService, [Date, string]> = {
    tracked48: [TRACKED_48_CUTOFF, TRACKED_48_LABEL],
    tracked24: [TRACKED_24_CUTOFF, TRACKED_24_LABEL],
    special: [SPECIAL_DELIVERY_CUTOFF, SPECIAL_DELIVERY_LABEL],
};

/**
 * The checkout's note on one delivery option at `now`: "Order by … for
 * Christmas delivery." while its last order time is still ahead, else null.
 * Once it has passed the option comes back disabled, with the backend's
 * reason, so there is nothing to add.
 */
export function getChristmasDeliveryNote(option: { name?: string | null }, now: Date): string | null {
    const service = getChristmasService(option);
    if (!service || !getChristmasPhase(now)) return null;
    const [cutoff, label] = SERVICE_CUTOFF[service];
    return now.getTime() < cutoff.getTime() ? `Order by ${label} for Christmas delivery.` : null;
}

/** True while orders are taken but held for posting on DISPATCH_RESUMES. */
export function isHeldForJanuary(now: Date): boolean {
    return getChristmasPhase(now) === 'reopened';
}
