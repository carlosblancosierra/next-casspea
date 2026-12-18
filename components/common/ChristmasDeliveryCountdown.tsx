'use client';

import { GiftIcon } from '@heroicons/react/20/solid';
import { useChristmasNow } from '@/hooks/useChristmasNow';
import {
    DISPATCH_RESUMES_LABEL,
    getChristmasPhase,
    getPhaseDeadline,
    getTimeLeft,
    LAST_COLLECTION_LABEL,
    LAST_SHIPPING_LABEL,
    ORDERS_REOPEN_LABEL,
    PICKUP_ORDER_LABEL,
    TRACKED_24_CUTOFF,
    TRACKED_24_LABEL,
    type ChristmasPhase,
    type TimeLeft,
} from '@/utils/christmasDelivery';

type Variant = 'bar' | 'inline';

interface ChristmasDeliveryCountdownProps {
    /**
     * 'bar' is the announcement bar's content: light text, meant to sit on
     * the bar's `bg-primary`, which AnnouncementBar draws (with its close
     * button). 'inline' is a self-contained box for under a buy button.
     */
    variant?: Variant;
    className?: string;
    /**
     * The phase for the first render, before the visitor's clock is known.
     * Leave it out and nothing renders until then, which is what you want
     * anywhere but the bar: the bar would otherwise flash its usual copy.
     */
    initialPhase?: ChristmasPhase | null;
}

type Copy = { title: string; body?: string; extra?: string; timerLabel?: string };

// Titles of the phases with a timer end in "in": the time follows them.
const BAR_COPY: Record<ChristmasPhase, Copy> = {
    shipping: {
        title: 'Christmas shipping ends in',
        extra: `Then collect in store until ${LAST_COLLECTION_LABEL}`,
    },
    pickup: {
        title: 'Store closing for Christmas in',
        extra: `Collect in store: order by 12pm on Wed 23 Dec, collect by 2pm`,
    },
    closed: {
        title: 'We are closed for Christmas.',
        body: `You can order again from ${ORDERS_REOPEN_LABEL}. We post those orders from ${DISPATCH_RESUMES_LABEL}.`,
    },
    reopened: {
        title: 'Christmas break:',
        body: `orders placed now are posted on ${DISPATCH_RESUMES_LABEL}.`,
    },
};

/** The box under Add to Cart and in the cart. Tracked 24 is named while it is still open. */
function inlineCopy(phase: ChristmasPhase, now: Date | null): Copy {
    switch (phase) {
        case 'shipping': {
            const tracked24Open = !now || now.getTime() < TRACKED_24_CUTOFF.getTime();
            const delivery = tracked24Open
                ? `Tracked 24 until ${TRACKED_24_LABEL}. Special Delivery until ${LAST_SHIPPING_LABEL}.`
                : `Special Delivery until ${LAST_SHIPPING_LABEL}.`;
            return {
                title: 'Order now for Christmas',
                body: `${delivery} Then collect in store until ${LAST_COLLECTION_LABEL}.`,
                timerLabel: 'Christmas shipping ends in',
            };
        }
        case 'pickup':
            return {
                title: 'Collect in store before Christmas',
                body: `Shipping has ended. Order by ${PICKUP_ORDER_LABEL} and collect from our shop by 2pm.`,
                timerLabel: 'Store closing for Christmas in',
            };
        case 'closed':
            return {
                title: 'We are closed for Christmas',
                body: `You can order again from ${ORDERS_REOPEN_LABEL}. We post those orders from ${DISPATCH_RESUMES_LABEL}.`,
            };
        case 'reopened':
            return {
                title: `Posted on ${DISPATCH_RESUMES_LABEL}`,
                body: `We are on our Christmas break. Orders placed now are posted, or ready to collect, from ${DISPATCH_RESUMES_LABEL}.`,
            };
    }
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "1d 20h 05m 09s"; dashes until the visitor's clock is known. */
function formatCompact(timeLeft: TimeLeft | null): string {
    if (!timeLeft) return '--h --m --s';
    const hms = `${pad(timeLeft.hours)}h ${pad(timeLeft.minutes)}m ${pad(timeLeft.seconds)}s`;
    return timeLeft.days > 0 ? `${timeLeft.days}d ${hms}` : hms;
}

/**
 * Christmas countdown, by phase: shipping ends in… → store closing in…
 * (collection only) → closed → posted on 12 Jan, then nothing. The dates
 * live in utils/christmasDelivery.ts.
 *
 * Returns null once the period is over, so it can stay in the code. The time
 * left is only drawn after hydration (see useChristmasNow), so the server
 * HTML never disagrees with the first client render.
 */
export default function ChristmasDeliveryCountdown({
    variant = 'inline',
    className = '',
    initialPhase = null,
}: ChristmasDeliveryCountdownProps) {
    const now = useChristmasNow();
    const phase = now ? getChristmasPhase(now) : initialPhase;
    if (!phase) return null;

    const deadline = getPhaseDeadline(phase);
    const timeLeft = now && deadline ? getTimeLeft(deadline, now) : null;

    if (variant === 'bar') {
        const copy = BAR_COPY[phase];
        // Phones get the title and the timer only (side by side when they
        // fit); the line with the date shows from md up.
        return (
            <div
                className={`flex flex-1 flex-wrap items-center justify-center gap-x-2 gap-y-1 px-6 text-center text-sm leading-6 text-primary-text-light md:gap-x-3 md:px-0 ${className}`}
            >
                <p className="m-0">
                    <GiftIcon aria-hidden="true" className="mr-1.5 inline h-4 w-4 -translate-y-px" />
                    <strong className="font-semibold">{copy.title}</strong>{copy.body ? ` ${copy.body}` : ''}
                </p>
                {deadline && (
                    <span
                        role="timer"
                        className="rounded-full bg-accent px-3 py-0.5 font-semibold tabular-nums text-accent-text"
                    >
                        {formatCompact(timeLeft)}
                    </span>
                )}
                {copy.extra && <p className="m-0 hidden opacity-90 md:block">{copy.extra}</p>}
            </div>
        );
    }

    const copy = inlineCopy(phase, now);
    const units: [number | null, string][] = [
        [timeLeft?.days ?? null, 'days'],
        [timeLeft?.hours ?? null, 'hrs'],
        [timeLeft?.minutes ?? null, 'min'],
        [timeLeft?.seconds ?? null, 'sec'],
    ];

    return (
        <div
            className={`rounded-lg border border-primary/30 bg-primary/5 p-3 dark:border-primary-light/40 dark:bg-primary-2/10 ${className}`}
        >
            <div className="flex items-start gap-2">
                <GiftIcon aria-hidden="true" className="mt-0.5 h-5 w-5 flex-shrink-0 text-primary dark:text-primary-light" />
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-primary-text dark:text-primary-text-light">
                        {copy.title}
                    </p>
                    <p className="text-sm text-primary-text dark:text-primary-text-light">{copy.body}</p>

                    {deadline && (
                        <div className="mt-2">
                            <p className="text-xs text-primary-text/70 dark:text-primary-text-light/70">
                                {copy.timerLabel}
                            </p>
                            <div role="timer" className="mt-1 flex gap-2">
                                {units.map(([value, label]) => (
                                    <div
                                        key={label}
                                        className="flex min-w-[2.75rem] flex-col items-center rounded-md bg-primary px-2 py-1 text-primary-button-text"
                                    >
                                        <span className="font-mono text-base font-bold leading-none tabular-nums">
                                            {value === null ? '--' : label === 'days' ? value : pad(value)}
                                        </span>
                                        <span className="text-[10px] uppercase tracking-wide opacity-80">{label}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
