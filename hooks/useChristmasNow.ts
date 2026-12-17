import { useEffect, useState } from 'react';
import {
    getChristmasPhase,
    parseXmasNow,
    XMAS_NOW_PARAM,
    type ChristmasPhase,
} from '@/utils/christmasDelivery';

const STORAGE_KEY = 'casspea:xmasNow';

type Anchor = { at: number; setAt: number };

/**
 * The `?xmasNow=` override, kept for the rest of the tab's session so the
 * whole journey (product → cart → checkout) can be checked in one phase.
 *
 * It is anchored to when it was read and then runs in real time, so every
 * countdown on the page agrees and the seconds still tick. `?xmasNow=off`
 * (or any value that is not a date and time) clears it.
 *
 * Read from window.location rather than useSearchParams: the announcement bar
 * sits in the root layout, where useSearchParams would need a Suspense
 * boundary around every statically built page.
 */
function readAnchor(): Anchor | null {
    if (typeof window === 'undefined') return null;
    try {
        const raw = window.sessionStorage.getItem(STORAGE_KEY);
        const parsed = raw ? (JSON.parse(raw) as Anchor) : null;
        const stored = parsed && Number.isFinite(parsed.at) && Number.isFinite(parsed.setAt) ? parsed : null;

        const params = new URLSearchParams(window.location.search);
        if (!params.has(XMAS_NOW_PARAM)) return stored;

        const at = parseXmasNow(params.get(XMAS_NOW_PARAM));
        if (!at) {
            window.sessionStorage.removeItem(STORAGE_KEY);
            return null;
        }
        // Same time as the one already running: keep its anchor, so a
        // countdown that mounts later on the page does not restart the clock.
        if (stored && stored.at === at.getTime()) return stored;
        const anchor = { at: at.getTime(), setAt: Date.now() };
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(anchor));
        return anchor;
    } catch {
        // Private mode or a blocked storage: no override, the real clock.
        return null;
    }
}

const nowFrom = (anchor: Anchor | null) =>
    anchor ? new Date(anchor.at + (Date.now() - anchor.setAt)) : new Date();

/**
 * The time the Christmas countdown should use: null during the server render
 * and hydration, then the visitor's clock (or the override), every `tickMs`.
 *
 * Null first on purpose. The time left changes every second and the server's
 * clock is not the visitor's, so rendering it before hydration would never
 * match the HTML (React errors #418 / #425).
 */
export function useChristmasNow(tickMs = 1000): Date | null {
    const [now, setNow] = useState<Date | null>(null);

    useEffect(() => {
        const anchor = readAnchor();
        setNow(nowFrom(anchor));
        const timer = setInterval(() => setNow(nowFrom(anchor)), tickMs);
        return () => clearInterval(timer);
    }, [tickMs]);

    return now;
}

/**
 * Only the phase, for components that swap what they show but don't tick.
 *
 * `initial` is what the first render (server and hydration) uses: the root
 * layout passes the phase it saw, so the bar is right in the HTML and the
 * switch only happens if the visitor's time says otherwise. Checked every
 * second, but React skips the re-render while the phase stays the same.
 */
export function useChristmasPhase(initial: ChristmasPhase | null = null): ChristmasPhase | null {
    const [phase, setPhase] = useState<ChristmasPhase | null>(initial);

    useEffect(() => {
        const anchor = readAnchor();
        const update = () => setPhase(getChristmasPhase(nowFrom(anchor)));
        update();
        const timer = setInterval(update, 1000);
        return () => clearInterval(timer);
    }, []);

    return phase;
}
