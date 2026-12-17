'use client';

import { GiftIcon } from '@heroicons/react/20/solid';
import { useChristmasNow } from '@/hooks/useChristmasNow';
import {
    DISPATCH_RESUMES_LABEL,
    getChristmasPhase,
    getPhaseDeadline,
    getTimeLeft,
    LAST_COLLECTION_LABEL,
    ORDERS_REOPEN_LABEL,
    PICKUP_ORDER_LABEL,
    SPECIAL_DELIVERY_LABEL,
    TRACKED_24_LABEL,
    TRACKED_48_LABEL,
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

type Copy = { title: string; body: string; extra?: string; timerLabel?: string };

const BAR_COPY: Record<ChristmasPhase, Copy> = {
    tracked48: {
        title: 'Christmas delivery:',
        body: `order by ${TRACKED_48_LABEL} with Tracked 48`,
        extra: `Tracked 24 until ${TRACKED_24_LABEL}`,
    },
    tracked24: {
        title: 'Christmas delivery:',
        body: `order by ${TRACKED_24_LABEL} with Tracked 24`,
        extra: `Special Delivery until ${SPECIAL_DELIVERY_LABEL}`,
    },
    special: {
        title: 'Last chance for Christmas delivery:',
        body: `order by ${SPECIAL_DELIVERY_LABEL} with Special Delivery`,
        extra: `Or collect in store until ${LAST_COLLECTION_LABEL}`,
    },
    pickup: {
        title: 'Collect in store before Christmas:',
        body: `order by ${PICKUP_ORDER_LABEL}, collect by 2pm`,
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

const INLINE_COPY: Record<ChristmasPhase, Copy> = {
    tracked48: {
        title: 'Order now for Christmas delivery',
        body: `Tracked 48: order by ${TRACKED_48_LABEL}. Tracked 24: by ${TRACKED_24_LABEL}. Special Delivery: by ${SPECIAL_DELIVERY_LABEL}.`,
        timerLabel: 'Tracked 48 closes in',
    },
    tracked24: {
        title: 'Order now for Christmas delivery',
        body: `Tracked 24: order by ${TRACKED_24_LABEL}. Special Delivery: by ${SPECIAL_DELIVERY_LABEL}.`,
        timerLabel: 'Tracked 24 closes in',
    },
    special: {
        title: 'Last chance for Christmas delivery',
        body: `Order by ${SPECIAL_DELIVERY_LABEL} with Special Delivery. Or collect from our shop until ${LAST_COLLECTION_LABEL}.`,
        timerLabel: 'Special Delivery closes in',
    },
    pickup: {
        title: 'Collect in store before Christmas',
        body: `Delivery before Christmas has closed. Order by ${PICKUP_ORDER_LABEL} and collect from our shop by 2pm.`,
        timerLabel: 'Collection orders close in',
    },
    closed: {
        title: 'We are closed for Christmas',
        body: `You can order again from ${ORDERS_REOPEN_LABEL}. We post those orders from ${DISPATCH_RESUMES_LABEL}.`,
    },
    reopened: {
        title: `Posted on ${DISPATCH_RESUMES_LABEL}`,
        body: `We are on our Christmas break. Orders placed now are posted, or ready to collect, from ${DISPATCH_RESUMES_LABEL}.`,
    },
};

const pad = (n: number) => String(n).padStart(2, '0');

/** "1d 20h 05m 09s"; dashes until the visitor's clock is known. */
function formatCompact(timeLeft: TimeLeft | null): string {
    if (!timeLeft) return '--h --m --s';
    const hms = `${pad(timeLeft.hours)}h ${pad(timeLeft.minutes)}m ${pad(timeLeft.seconds)}s`;
    return timeLeft.days > 0 ? `${timeLeft.days}d ${hms}` : hms;
}

/**
 * Christmas last order times with a live countdown, by phase: Tracked 48 →
 * Tracked 24 → Special Delivery → collection only → closed → posted on
 * 12 Jan, then nothing. The dates live in utils/christmasDelivery.ts.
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
        return (
            <div
                className={`flex flex-1 flex-col items-center justify-center gap-y-1.5 px-6 text-center text-sm leading-6 text-primary-text-light md:flex-row md:flex-wrap md:gap-x-3 md:px-0 ${className}`}
            >
                <p className="m-0">
                    <GiftIcon aria-hidden="true" className="mr-1.5 inline h-4 w-4 -translate-y-px" />
                    <strong className="font-semibold">{copy.title}</strong> {copy.body}
                </p>
                {deadline && (
                    <span
                        role="timer"
                        className="rounded-full bg-accent px-3 py-0.5 font-semibold tabular-nums text-accent-text"
                    >
                        {formatCompact(timeLeft)} left
                    </span>
                )}
                {copy.extra && <p className="m-0 opacity-90">{copy.extra}</p>}
            </div>
        );
    }

    const copy = INLINE_COPY[phase];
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
