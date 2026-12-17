'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import {
    useGetSessionQuery,
    useUpdateSessionMutation,
    useCreateStripeCheckoutSessionMutation,
    useUpdateShippingOptionMutation
} from '@/redux/features/checkout/checkoutApiSlice';
import CheckoutDetails from './CheckoutDetails';
import CheckoutShippingOptions from './CheckoutShippingOptions';
import { toast } from 'react-toastify';
import { useGetShippingOptionsQuery } from '@/redux/features/shipping/shippingApiSlice';
import Spinner from '@/components/common/Spinner';
import CartItem from '@/components/cart/CartItem';
import { useGetCartQuery, useUpdateCartMutation } from '@/redux/features/carts/cartApiSlice';
import ReadOnlyCartItem from '@/components/cart/ReadOnlyCartItem';
import { useStoreStatus } from '@/hooks/useStoreStatus';
import { useRequireCheckoutSession } from '@/hooks/useRequireCheckoutSession';
import { formatCurrency } from '@/utils/currency';
import { isStorePickup } from './constants';
import { track, rememberPendingPurchase, toAnalyticsItem, toAmount, CURRENCY } from '@/utils/analytics';
import { buttonClasses } from '@/components/common/Button';
import { DISPATCH_RESUMES_LABEL, isHeldForJanuary } from '@/utils/christmasDelivery';
import { useChristmasNow } from '@/hooks/useChristmasNow';

const CheckoutConfirm = () => {
    const [isProcessing, setIsProcessing] = useState(false);
    const { isClosed: storeClosed, reopenLabel } = useStoreStatus();
    const [selectedShippingOption, setSelectedShippingOption] = useState<number | undefined>(undefined);
    const [storePickup, setStorePickup] = useState<{ date: Date; slot: { start: string; end: string; value: string } } | null>(null);
    // yyyy-mm-dd to hold the order back, or null to post as soon as we can.
    const [dispatchDate, setDispatchDate] = useState<string | null>(null);

    const router = useRouter();

    const { data: session, isLoading: sessionLoading, isFetching: sessionFetching, error: sessionError, refetch: refetchSession } = useGetSessionQuery(undefined, {
        refetchOnMountOrArgChange: true
    });
    const { data: cart, isLoading: cartLoading, isFetching: cartFetching, error: cartError, refetch: refetchCart } = useGetCartQuery();
    // An empty basket has nothing to pay for. It is also what a customer who
    // has just paid comes back to: the payment closes their cart and the API
    // hands them a new, empty one.
    const cartIsEmpty = !cartFetching && cart !== undefined && cart.items.length === 0;
    // A guest without an email has no saved session, so nothing here could
    // be paid for: back to the cart. Not for an empty basket, which has its
    // own message below; asking for an email would be wrong there.
    const needsEmail = useRequireCheckoutSession(cartIsEmpty ? undefined : session, sessionFetching);
    const { data: shippingCompanies, isLoading: isShippingLoading } = useGetShippingOptionsQuery(undefined, {
        // Shipping prices depend on the live cart total (discount), so always
        // refetch when landing on checkout rather than serving a stale cache.
        refetchOnMountOrArgChange: true,
    });

    const [createStripeSession] = useCreateStripeCheckoutSessionMutation();
    const [updateShippingOption] = useUpdateShippingOptionMutation();
    const [updateCart] = useUpdateCartMutation();
    // Said again next to the pay button: during the Christmas break an order
    // paid for now waits until posting starts again.
    const christmasNow = useChristmasNow(60_000);

    // Leaving for Stripe is a full navigation, so coming back through the
    // browser's back/forward cache restores this component with isProcessing
    // still true and the button stuck on "Processing...". pageshow fires on
    // that restore (persisted === true), which is the only signal we get.
    // The restore also keeps the session and cart from before Stripe in
    // memory. If the customer paid meanwhile, both are gone on the server and
    // pressing pay again failed with "Failed to process payment" (Sentry
    // CASSPEA-API-2/3), right after a payment that went through. Read both
    // again so the page shows what is true now.
    useEffect(() => {
        const handlePageShow = (event: PageTransitionEvent) => {
            if (!event.persisted) return;
            setIsProcessing(false);
            refetchSession();
            refetchCart();
        };
        window.addEventListener('pageshow', handlePageShow);
        return () => window.removeEventListener('pageshow', handlePageShow);
    }, [refetchSession, refetchCart]);

    useEffect(() => {
        if (!cartIsEmpty) return;
        toast.info('Your basket is empty. If you have just paid, your order is placed and the confirmation is on its way by email.');
        router.replace('/cart');
    }, [cartIsEmpty, router]);


    const handleProceedToPayment = async () => {
        if (isProcessing) return;
        if (storeClosed) {
            toast.error(`Our shop is closed for Summer Break. We'll be back ${reopenLabel}.`);
            return;
        }
        if (!cart?.items.length) {
            toast.info('Your basket is empty. If you have just paid, your order is placed and the confirmation is on its way by email.');
            router.replace('/cart');
            return;
        }
        if (!selectedShippingOption) {
            toast.error('Please select a shipping method');
            return;
        }

        const chosenOption = shippingCompanies
            ?.flatMap(company => company.shipping_options)
            .find(option => option.id === selectedShippingOption);
        const isPickup = isStorePickup(chosenOption);

        // Validate store pickup selection
        if (isPickup && !storePickup) {
            toast.error('Please select a pickup date and time slot');
            return;
        }

        try {
            setIsProcessing(true);

            // Prepare payload
            const payload: { shipping_option_id: number, pickup_date?: string, pickup_time?: string } = {
                shipping_option_id: selectedShippingOption
            };
            if (isPickup && storePickup) {
                // The picker's day is a local midnight. toISOString() would turn it
                // into UTC, which during British Summer Time is the day before
                // (BUG-06), so format the calendar date as the customer saw it.
                payload.pickup_date = format(storePickup.date, 'yyyy-MM-dd');
                payload.pickup_time = storePickup.slot.start + ' - ' + storePickup.slot.end;
            }

            // Saved here rather than on every change: updateCart invalidates
            // ShippingOptions, so persisting as the customer picks dates would
            // refetch the whole options list underneath them. Sent even when
            // null so switching to collection clears a date saved earlier.
            if ((cart?.shipping_date ?? null) !== dispatchDate) {
                await updateCart({ shipping_date: dispatchDate }).unwrap();
            }

            await updateShippingOption({
                checkoutSessionId: session?.id || 0,
                data: payload
            }).unwrap();

            // Then create the Stripe session
            const response = await createStripeSession().unwrap();
            if (response?.url) {
                const items = cart?.items.map(toAnalyticsItem) ?? [];
                const value = toAmount(totalWithShipping);
                const coupon = cart?.discount?.code || undefined;
                track('begin_checkout', { currency: CURRENCY, value, items, coupon, shipping_option_id: selectedShippingOption });
                rememberPendingPurchase({ currency: CURRENCY, value, items, coupon });
                await new Promise(resolve => setTimeout(resolve, 500));
                window.location.href = response.url;
            }

            // router.push('/checkout/embedded');
        
        } catch (err) {
            // The API says what is wrong (empty basket, missing email, closed
            // shop...). Show that rather than a message that explains nothing.
            const apiError = (err as { data?: { error?: unknown } })?.data?.error;
            toast.error(typeof apiError === 'string' && apiError ? apiError : 'Failed to process payment');
            console.error('Payment processing failed:', err);
            setIsProcessing(false);
        }
    };

    if (sessionLoading || cartLoading || needsEmail || cartIsEmpty) {
        return (
            <div className=" dark:bg-main-bg-dark min-h-screen">
                <div className="max-w-7xl mx-auto px-0 h-[calc(80vh)] flex items-center justify-center">
                    <div className="flex items-center justify-center min-h-screen">
                        <Spinner md />
                    </div>
                </div>
            </div>
        );
    }

    if (sessionError || cartError) {
        return (
            <div className=" dark:bg-main-bg-dark min-h-screen">
                <div className="max-w-7xl mx-auto px-0">
                    <div className="text-primary-text dark:text-primary-text-light">Error loading checkout details</div>
                </div>
            </div>
        );
    }

    const isHolidayPeriod = new Date() < new Date('2026-05-26T00:00:00+01:00');

    // Mirrors CheckoutSession.total_with_shipping on the backend:
    // cart.discounted_total + the shipping option's (already discounted) price.
    // The session is not refetched between picking an option and continuing, so
    // its own total is stale — this is the only way to show a live figure.
    const selectedOption = shippingCompanies
        ?.flatMap(company => company.shipping_options)
        .find(option => option.id === selectedShippingOption);
    const heldForJanuary = Boolean(selectedOption && christmasNow && isHeldForJanuary(christmasNow));
    const totalWithShipping = cart && selectedOption
        ? parseFloat(cart.discounted_total) + parseFloat(selectedOption.price)
        : undefined;

    return (
        <div className=" dark:bg-main-bg-dark min-h-screen">
            <div className="max-w-7xl mx-auto px-0">
                <div className="space-y-6">
                    {isHolidayPeriod && (
                        <div className="rounded-md border border-amber-200 dark:border-amber-700 p-4 bg-amber-50 dark:bg-amber-900/20 flex items-start gap-3">
                            <svg className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                            </svg>
                            <div>
                                <p className="text-sm font-semibold text-amber-800 dark:text-amber-200">Shipping Delay Notice</p>
                                <p className="text-sm text-amber-700 dark:text-amber-300 mt-0.5">
                                    Due to the Spring Bank Holiday &amp; high temperatures, all orders placed before 26 May will ship on <strong>Tuesday 26 May</strong>.
                                </p>
                            </div>
                        </div>
                    )}

                    <CheckoutDetails session={session} />
                    <CheckoutShippingOptions
                        shippingCompanies={shippingCompanies}
                        selectedOptionId={selectedShippingOption}
                        onShippingOptionChange={async (optionId: number | null) => {
                            setSelectedShippingOption(optionId ?? undefined);
                        }}
                        onChangeStorePickup={setStorePickup}
                        onDispatchDateChange={setDispatchDate}
                    />
                    {storeClosed && (
                        <div className="rounded-md border border-amber-200 dark:border-amber-700 p-4 bg-amber-50 dark:bg-amber-900/20 flex items-start gap-3">
                            <svg className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                            </svg>
                            <p className="text-sm text-amber-800 dark:text-amber-200">
                                We're closed for Summer Break and not taking new orders right now. We'll be back <strong>{reopenLabel}</strong>.
                            </p>
                        </div>
                    )}
                    {/* Shipping is chosen on this page and changes what gets
                        charged, so it is the one figure worth showing here. The
                        itemised cart is not repeated — Stripe shows that next. */}
                    {totalWithShipping !== undefined && (
                        <dl className="flex items-center justify-between gap-4 border-t border-gray-200 dark:border-gray-700 pt-4">
                            <dt className="text-base font-bold text-primary-text dark:text-primary-text-light">
                                Total incl. delivery
                            </dt>
                            <dd className="text-base font-bold text-primary-text dark:text-primary-text-light">
                                {formatCurrency(totalWithShipping)}
                            </dd>
                        </dl>
                    )}

                    {heldForJanuary && selectedOption && (
                        <div className="rounded-md border border-amber-200 dark:border-amber-700 p-4 bg-amber-50 dark:bg-amber-900/20">
                            <p className="text-sm text-amber-800 dark:text-amber-200">
                                {isStorePickup(selectedOption)
                                    ? <>We are on our Christmas break. Collections start again on <strong>{DISPATCH_RESUMES_LABEL}</strong>.</>
                                    : <>We are on our Christmas break. We post your order on <strong>{DISPATCH_RESUMES_LABEL}</strong>.</>}
                            </p>
                        </div>
                    )}

                    {/* Not pinned. A sticky bar covers content on small screens
                        and pushes people to pay before they have read the
                        delivery choice it sits on top of. */}
                    <div className="pt-2">
                        <button
                            onClick={handleProceedToPayment}
                            /* Only disabled while a payment is in flight — that is
                               double-submit protection, not validation. A button
                               disabled for missing input explains nothing, is
                               skipped by screen readers, and leaves the customer
                               guessing; clicking it says what is missing instead. */
                            disabled={isProcessing}
                            className={buttonClasses({ size: 'lg', fullWidth: true })}
                        >
                            {isProcessing ? 'Processing...' : 'Continue to secure payment'}
                        </button>
                        {!selectedShippingOption && !isProcessing && (
                            <p className="mt-2 text-sm text-center text-primary-text dark:text-primary-text-light">
                                Choose a delivery option to continue.
                            </p>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default CheckoutConfirm;
