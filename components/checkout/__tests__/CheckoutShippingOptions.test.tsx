import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CheckoutShippingOptions from '@/components/checkout/CheckoutShippingOptions';
import { useGetCartQuery } from '@/redux/features/carts/cartApiSlice';
import { makeCart } from '@/test-utils/makeCart';
import type { ShippingCompany } from '@/types/shipping';

jest.mock('@/redux/features/carts/cartApiSlice', () => ({
    useGetCartQuery: jest.fn(),
}));

jest.mock('@/components/checkout/CheckoutStorePickUp', () => ({
    __esModule: true,
    default: () => null,
}));

const mockUseGetCartQuery = useGetCartQuery as jest.Mock;

const companies = [
    {
        id: 1,
        name: 'Royal Mail',
        code: 'rm',
        shipping_options: [
            {
                id: 2,
                name: 'Tracked 48',
                delivery_speed: 'STANDARD',
                price: '3.99',
                original_price: '3.99',
                discount_amount: '0.00',
                estimated_days_min: 2,
                estimated_days_max: 3,
                guaranteed: false,
            },
            {
                id: 34,
                name: 'Store pickup',
                delivery_speed: 'PICKUP',
                price: '0.00',
                original_price: '0.00',
                discount_amount: '0.00',
                estimated_days_min: 0,
                estimated_days_max: 0,
            },
            {
                id: 3,
                name: 'Tracked 24',
                delivery_speed: 'PRIORITY',
                price: '5.99',
                original_price: '5.99',
                discount_amount: '0.00',
                estimated_days_min: 1,
                estimated_days_max: 2,
                guaranteed: false,
            },
            {
                id: 5,
                name: 'Special Delivery',
                delivery_speed: 'PRIORITY',
                price: '11.99',
                original_price: '11.99',
                discount_amount: '0.00',
                estimated_days_min: 1,
                estimated_days_max: 1,
                guaranteed: true,
            },
        ],
    },
] as unknown as ShippingCompany[];

// userEvent waits on real timers by default, which deadlocks under fake ones.
const setupUser = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

/** Open the posting-date calendar and click a day in it. */
const pickDate = async (
    user: ReturnType<typeof setupUser>,
    fieldLabel: string,
    dayLabel: RegExp
) => {
    await user.click(screen.getByLabelText(fieldLabel));
    await user.click(screen.getByRole('gridcell', { name: dayLabel }));
};

// The arrival lines bold their dates, and getByText's default matcher only
// reads an element's own text nodes — so <strong> hides half the sentence.
// These read the whole textContent of a single <p>.
const paragraph = (re: RegExp) =>
    screen.getByText((_, el) => el?.tagName === 'P' && re.test(el.textContent ?? ''));
const paragraphs = (re: RegExp) =>
    screen.queryAllByText((_, el) => el?.tagName === 'P' && re.test(el.textContent ?? ''));

const answerAsap = async (user: ReturnType<typeof setupUser>) =>
    user.click(screen.getByRole('radio', { name: 'As soon as possible' }));

const renderOptions = (props: Partial<React.ComponentProps<typeof CheckoutShippingOptions>> = {}) =>
    render(
        <CheckoutShippingOptions
            shippingCompanies={companies}
            onShippingOptionChange={jest.fn().mockResolvedValue(undefined)}
            {...props}
        />
    );

describe('CheckoutShippingOptions', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockUseGetCartQuery.mockReturnValue({ data: makeCart(), isLoading: false, error: undefined });
    });

    it("does not select a shipping option on the customer's behalf", () => {
        const onShippingOptionChange = jest.fn();

        renderOptions({ onShippingOptionChange });

        // Auto-selecting meant the parent's "did you pick shipping?" guard saw a
        // value it had set itself, so the customer could reach payment — and be
        // charged for a delivery method — without ever choosing one.
        expect(onShippingOptionChange).not.toHaveBeenCalled();
    });

    it('reports the option the customer actually picks', async () => {
        const onShippingOptionChange = jest.fn().mockResolvedValue(undefined);

        const user = setupUser();
        renderOptions({ onShippingOptionChange });
        await answerAsap(user);

        const radios = await screen.findAllByRole('radio');
        const trackedTwentyFour = radios.find(
            r => (r as HTMLInputElement).value === '3'
        ) as HTMLInputElement;
        await userEvent.click(trackedTwentyFour);

        expect(onShippingOptionChange).toHaveBeenCalledWith(3);
    });

    it('choosing Collect in store picks the pickup option without a second click', async () => {
        const onShippingOptionChange = jest.fn().mockResolvedValue(undefined);

        renderOptions({ onShippingOptionChange });

        await userEvent.click(screen.getByRole('radio', { name: 'Collect in store' }));

        // Choosing the mode is choosing the option — there is only one.
        expect(onShippingOptionChange).toHaveBeenCalledWith(34);
        // And no leftover one-item radio list to tick — the address and the
        // FREE price are shown as plain text instead.
        expect(screen.queryByRole('radio', { name: /Royal Mail/ })).not.toBeInTheDocument();
        expect(screen.getByText(/104 Bedford Hill/)).toBeInTheDocument();
        expect(screen.getByText('FREE')).toBeInTheDocument();
    });

    it('switching delivery mode clears the pick so a stale option cannot be paid for', async () => {
        const onShippingOptionChange = jest.fn().mockResolvedValue(undefined);

        const user = setupUser();
        renderOptions({ onShippingOptionChange });
        await answerAsap(user);

        const radios = await screen.findAllByRole('radio');
        const option = radios.find(r => (r as HTMLInputElement).value === '3') as HTMLInputElement;
        await user.click(option);
        expect(option.checked).toBe(true);

        await userEvent.click(screen.getByRole('radio', { name: 'Collect in store' }));
        await userEvent.click(screen.getByRole('radio', { name: 'Ship to me' }));

        const afterSwitch = screen.getAllByRole('radio')
            .filter(r => (r as HTMLInputElement).type === 'radio' && (r as HTMLInputElement).name === 'shipping');
        expect(afterSwitch.every(r => !(r as HTMLInputElement).checked)).toBe(true);
    });

    describe('posting date', () => {
        // Wednesday 9 September 2026, 09:00 London — before the 10:00 cutoff,
        // so the earliest posting day is that same Wednesday.
        beforeEach(() => {
            jest.useFakeTimers().setSystemTime(new Date('2026-09-09T08:00:00Z'));
        });
        afterEach(() => {
            jest.useRealTimers();
        });

        it('asks when you need it before showing any option', () => {
            renderOptions();

            // Every posting day and arrival date below is derived from this
            // answer, so showing the options first means showing numbers that
            // are about to move under the customer.
            expect(screen.getByRole('radio', { name: 'As soon as possible' })).toBeInTheDocument();
            expect(screen.queryByText(/We'll post your order on/)).not.toBeInTheDocument();
            const options = screen.queryAllByRole('radio')
                .filter(r => (r as HTMLInputElement).name === 'shipping');
            expect(options).toHaveLength(0);
        });

        it('shows the options, and no date form, once you say as soon as possible', async () => {
            const user = setupUser();
            renderOptions();

            await answerAsap(user);

            expect(screen.getByText(/We'll post your order on/)).toBeInTheDocument();
            expect(screen.getByText('Wed 9 Sep')).toBeInTheDocument();
            expect(screen.queryByLabelText('Post my order on')).not.toBeInTheDocument();
        });

        it('measures every estimate from the day the customer chose, not from today', async () => {
            const user = setupUser();
            renderOptions();
            await answerAsap(user);

            // Tracked 48 is 2-3 working days from Wednesday the 9th.
            expect(paragraph(/Arrives between Fri 11 Sep and Mon 14 Sep/)).toBeInTheDocument();

            await user.click(screen.getByRole('button', { name: /choose a different day/i }));
            await pickDate(user, 'Post my order on', /September 21st/);

            // The bug: the estimate used to stay pinned to today, so a customer
            // holding the order to the 21st was still told it ships this week.
            expect(screen.getByText(/Holding your order to post on/)).toBeInTheDocument();
            expect(paragraph(/Arrives between Wed 23 Sep and Thu 24 Sep/)).toBeInTheDocument();
            expect(paragraphs(/Arrives between Fri 11 Sep and Mon 14 Sep/)).toHaveLength(0);
        });

        it('can go back to posting as soon as possible', async () => {
            const user = setupUser();
            renderOptions();
            await answerAsap(user);

            await user.click(screen.getByRole('button', { name: /choose a different day/i }));
            await pickDate(user, 'Post my order on', /September 21st/);
            await user.click(screen.getByRole('button', { name: /post as soon as possible/i }));

            expect(screen.getByText(/We'll post your order on/)).toBeInTheDocument();
            expect(paragraph(/Arrives between Fri 11 Sep and Mon 14 Sep/)).toBeInTheDocument();
        });

        it('reports the posting date up as yyyy-mm-dd, and clears it for collection', async () => {
            const user = setupUser();
            const onDispatchDateChange = jest.fn();
            renderOptions({ onDispatchDateChange });
            await answerAsap(user);

            await user.click(screen.getByRole('button', { name: /choose a different day/i }));
            await pickDate(user, 'Post my order on', /September 21st/);
            expect(onDispatchDateChange).toHaveBeenLastCalledWith('2026-09-21');

            await user.click(screen.getByRole('radio', { name: 'Collect in store' }));

            // Collection has its own date and time; a posting date on a pickup
            // order is wrong data in the admin as well as a pointless question.
            expect(onDispatchDateChange).toHaveBeenLastCalledWith(null);
            expect(screen.queryByText(/We'll post your order on/)).not.toBeInTheDocument();
        });
    });

    describe('guaranteed versus estimated', () => {
        beforeEach(() => {
            jest.useFakeTimers().setSystemTime(new Date('2026-09-09T08:00:00Z'));
        });
        afterEach(() => {
            jest.useRealTimers();
        });

        it('only calls a service guaranteed when the carrier actually guarantees it', async () => {
            const user = setupUser();
            renderOptions();
            await answerAsap(user);

            expect(paragraph(/^Arrives Thu 10 Sep$/)).toBeInTheDocument();
            expect(screen.getByText('Guaranteed by Royal Mail')).toBeInTheDocument();

            // The tracked services are estimates and must read as estimates —
            // most of these orders are birthday gifts, so the difference is the
            // whole reason the customer is reading this list.
            expect(paragraph(/Arrives between Fri 11 Sep and Mon 14 Sep/)).toBeInTheDocument();
            expect(screen.getByText(/Special Delivery is the exception/)).toBeInTheDocument();
        });

        it('never shows a range for a guaranteed service, even if the data holds one', async () => {
            const user = setupUser();
            // Exactly what shipping migration 0007 left in the database: it
            // widened every row where guaranteed=False, and 0009 — which sets
            // the flag — ran two migrations later, so Special Delivery was
            // widened too and then flagged.
            const widened = [{
                ...companies[0],
                shipping_options: companies[0].shipping_options.map(option =>
                    option.id === 5 ? { ...option, estimated_days_max: 2 } : option
                ),
            }] as unknown as ShippingCompany[];

            renderOptions({ shippingCompanies: widened });
            await answerAsap(user);

            // "Arrives between Thu and Fri" directly above "Royal Mail
            // guarantees Fri" promises and hedges in the same breath. The data
            // is fixed by migration 0010; the wording must not depend on that.
            const guaranteed = screen.getAllByRole('radio')
                .find(r => (r as HTMLInputElement).value === '5')!
                .closest('label')!;
            expect(guaranteed.textContent).not.toMatch(/between/);
            expect(guaranteed.textContent).toMatch(/Arrives Fri 11 Sep/);
            expect(guaranteed.textContent).toMatch(/Royal Mail guarantees Fri 11 Sep/);
        });

        it('treats an option with no guaranteed flag as an estimate', async () => {
            const user = setupUser();
            const noFlag = [{
                ...companies[0],
                shipping_options: [{ ...companies[0].shipping_options[0], guaranteed: undefined }],
            }] as unknown as ShippingCompany[];

            renderOptions({ shippingCompanies: noFlag });
            await answerAsap(user);

            // The field is optional so an older API degrades to honest wording
            // rather than silently promising a date.
            expect(paragraph(/Arrives between Fri 11 Sep and Mon 14 Sep/)).toBeInTheDocument();
            expect(screen.queryByText('Guaranteed by Royal Mail')).not.toBeInTheDocument();
        });
    });

    describe('"I need it for a particular day"', () => {
        beforeEach(() => {
            jest.useFakeTimers().setSystemTime(new Date('2026-09-09T08:00:00Z'));
        });
        afterEach(() => {
            jest.useRealTimers();
        });

        const needItBy = async (user: ReturnType<typeof setupUser>, dayLabel: RegExp) => {
            await user.click(screen.getByRole('radio', { name: 'For a particular day' }));
            await pickDate(user, 'I need it by', dayLabel);
        };

        it('works backwards so the day they asked for is the last day of the range', async () => {
            const user = setupUser();
            renderOptions();

            await needItBy(user, /September 28th/);

            // Tracked 48 is 2-3 working days, so it leaves on the 23rd to land
            // by the 28th — not tomorrow, which would have it sitting around
            // for a fortnight.
            expect(screen.getByText(/Posting Wed 23 Sep/)).toBeInTheDocument();
            // Their date is the last day of the range, and it is still shown
            // as a range — Royal Mail does not promise the day. Both tracked
            // services land on the same window precisely because each one is
            // timed backwards from the 28th.
            expect(paragraphs(/Arrives between Fri 25 Sep and Mon 28 Sep/)).toHaveLength(2);
        });

        it('never claims more than the posting day for an estimated service', async () => {
            const user = setupUser();
            renderOptions();

            await needItBy(user, /September 28th/);

            expect(paragraphs(/Royal Mail gives this as a range, not a promise/)).toHaveLength(2);
            expect(paragraphs(/What we guarantee is that it is posted on/)).toHaveLength(2);
        });

        it('singles out the one service that does guarantee the day', async () => {
            const user = setupUser();
            renderOptions();

            await needItBy(user, /September 28th/);

            expect(screen.getByText('The only service guaranteed for a set day')).toBeInTheDocument();
            // And it carries no "we can only confirm the posting day" caveat,
            // because for this one we can confirm more than that.
            const guaranteed = screen.getByText('The only service guaranteed for a set day')
                .closest('label') as HTMLElement;
            expect(guaranteed.textContent).not.toMatch(/only confirm that we post/);
        });

        it('never describes the guaranteed service in estimate language', async () => {
            const user = setupUser();
            renderOptions();

            await needItBy(user, /September 9th/);

            // Same-day is impossible for everything, so this is the path where
            // the "can't make it" wording shows for every option at once.
            const guaranteed = screen.getAllByRole('radio')
                .find(r => (r as HTMLInputElement).value === '5')!
                .closest('label') as HTMLElement;

            expect(guaranteed.textContent).toMatch(/the guaranteed date is/);
            expect(guaranteed.textContent).not.toMatch(/estimated/);
            expect(guaranteed.textContent).not.toMatch(/between/);
        });

        it('says plainly when a service cannot make the day', async () => {
            const user = setupUser();
            renderOptions();

            await needItBy(user, /September 10th/);

            // Tracked 48 posted at the earliest still lands after the 10th.
            expect(paragraphs(/Not expected to make Thu 10 Sep/).length).toBeGreaterThan(0);
        });

        it('points at collection when nothing we post can get there in time', async () => {
            const user = setupUser();
            renderOptions();

            await needItBy(user, /September 9th/);

            expect(screen.getByText(/don't expect any of these to reach you by/)).toBeInTheDocument();
        });

        it('fixes the posting day to the service the customer picks', async () => {
            const user = setupUser();
            const onDispatchDateChange = jest.fn();
            renderOptions({ onDispatchDateChange });

            await needItBy(user, /September 28th/);
            const trackedFortyEight = screen.getAllByRole('radio')
                .find(r => (r as HTMLInputElement).value === '2') as HTMLInputElement;
            await user.click(trackedFortyEight);

            // A slower service has to leave earlier, so the posting day is not
            // decided until they choose one.
            expect(onDispatchDateChange).toHaveBeenLastCalledWith('2026-09-23');
        });

        it('gives the guaranteed service its own, later posting day', async () => {
            const user = setupUser();
            const onDispatchDateChange = jest.fn();
            renderOptions({ onDispatchDateChange });

            await needItBy(user, /September 28th/);
            const specialDelivery = screen.getAllByRole('radio')
                .find(r => (r as HTMLInputElement).value === '5') as HTMLInputElement;
            await user.click(specialDelivery);

            // Next-day, so it leaves the working day before.
            expect(onDispatchDateChange).toHaveBeenLastCalledWith('2026-09-25');
        });

        it('goes back to posting as soon as possible when the mode is switched off', async () => {
            const user = setupUser();
            const onDispatchDateChange = jest.fn();
            renderOptions({ onDispatchDateChange });

            await needItBy(user, /September 28th/);
            const option = screen.getAllByRole('radio')
                .find(r => (r as HTMLInputElement).value === '2') as HTMLInputElement;
            await user.click(option);

            await user.click(screen.getByRole('radio', { name: 'As soon as possible' }));

            expect(onDispatchDateChange).toHaveBeenLastCalledWith(null);
            expect(screen.getByText(/We'll post your order on/)).toBeInTheDocument();
        });
    });
});

describe('a product posted on a fixed day', () => {
    const calendar = {
        id: 1,
        quantity: 1,
        product: { id: 500, name: 'Advent Calendar', fixed_dispatch_date: '2026-11-24' } as any,
        base_price: '49.99',
        discounted_price: '49.99',
        savings: '0.00',
    } as any;

    beforeEach(() => {
        jest.useFakeTimers().setSystemTime(new Date('2026-10-01T08:00:00Z'));
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    it('does not offer collection, and says why', () => {
        mockUseGetCartQuery.mockReturnValue({
            data: makeCart({ items: [calendar] }),
            isLoading: false,
            error: undefined,
        });

        renderOptions();

        expect(screen.queryByRole('radio', { name: 'Collect in store' })).not.toBeInTheDocument();
        expect(paragraph(/Advent Calendar is posted on Tue 24 Nov/)).toBeInTheDocument();
        expect(paragraph(/collection isn.t available/)).toBeInTheDocument();
    });

    it('does not ask when to post it', () => {
        mockUseGetCartQuery.mockReturnValue({
            data: makeCart({ items: [calendar] }),
            isLoading: false,
            error: undefined,
        });

        renderOptions();

        expect(screen.queryByText('When do you need it?')).not.toBeInTheDocument();
        expect(screen.queryByRole('radio', { name: 'For a particular day' })).not.toBeInTheDocument();
    });

    it('still lets them choose a service, with arrival dates from the fixed day', () => {
        // The service is still a real choice; only the posting day is decided.
        mockUseGetCartQuery.mockReturnValue({
            data: makeCart({ items: [calendar] }),
            isLoading: false,
            error: undefined,
        });

        renderOptions();

        // Posted Tue 24 Nov: Special Delivery (1 day) arrives Wed 25 Nov.
        expect(paragraph(/^Arrives Wed 25 Nov$/)).toBeInTheDocument();
        expect(paragraphs(/Posting Tue 24 Nov/).length).toBeGreaterThan(0);
    });

    it('reports the fixed day, so it is what gets saved on the cart', () => {
        mockUseGetCartQuery.mockReturnValue({
            data: makeCart({ items: [calendar] }),
            isLoading: false,
            error: undefined,
        });
        const onDispatchDateChange = jest.fn();

        renderOptions({ onDispatchDateChange });

        expect(onDispatchDateChange).toHaveBeenLastCalledWith('2026-11-24');
    });

    it('says when other items are travelling with it', () => {
        mockUseGetCartQuery.mockReturnValue({
            data: makeCart({ items: [calendar, ...makeCart().items] }),
            isLoading: false,
            error: undefined,
        });

        renderOptions();

        expect(paragraph(/Everything in your order is posted together/)).toBeInTheDocument();
    });

    it('clears a collection chosen earlier', () => {
        mockUseGetCartQuery.mockReturnValue({
            data: makeCart({ items: [calendar] }),
            isLoading: false,
            error: undefined,
        });
        const onShippingOptionChange = jest.fn().mockResolvedValue(undefined);

        renderOptions({ onShippingOptionChange, selectedOptionId: 34 });

        expect(onShippingOptionChange).toHaveBeenCalledWith(null);
    });

    it('behaves exactly as before once the date has gone by', () => {
        // The regression that matters most: a stale setting must not take the
        // choice away from anyone.
        mockUseGetCartQuery.mockReturnValue({
            data: makeCart({
                items: [{ ...calendar, product: { ...calendar.product, fixed_dispatch_date: '2025-11-24' } }],
            }),
            isLoading: false,
            error: undefined,
        });

        renderOptions();

        expect(screen.getByRole('radio', { name: 'Collect in store' })).toBeInTheDocument();
        expect(screen.getByText('When do you need it?')).toBeInTheDocument();
    });
});

describe('CheckoutShippingOptions at Christmas', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        window.sessionStorage.clear();
        mockUseGetCartQuery.mockReturnValue({ data: makeCart(), isLoading: false, error: undefined });
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    const showOptions = async (now: string) => {
        jest.useFakeTimers().setSystemTime(new Date(now));
        const user = setupUser();
        renderOptions();
        await answerAsap(user);
    };

    it('before Friday 1pm, gives each service its last order time', async () => {
        await showOptions('2026-12-17T16:00:00Z');
        expect(paragraph(/^Order by Fri 18 Dec, 1pm for Christmas delivery\.$/)).toBeInTheDocument();
        expect(paragraph(/^Order by Mon 21 Dec, 1pm for Christmas delivery\.$/)).toBeInTheDocument();
        expect(paragraph(/^Order by Tue 22 Dec, 1pm for Christmas delivery\.$/)).toBeInTheDocument();
    });

    it('shows a closed option as the API sends it: disabled, with the reason', async () => {
        const reason = 'Not available now. The last order time was Fri 18 Dec, 1pm. You can order it again from Sun 27 Dec.';
        const closed = companies.map(company => ({
            ...company,
            shipping_options: company.shipping_options.map(option => option.name === 'Tracked 48'
                ? { ...option, disabled: true, disabled_reason: reason }
                : option),
        }));
        jest.useFakeTimers().setSystemTime(new Date('2026-12-19T10:00:00Z'));
        const user = setupUser();
        renderOptions({ shippingCompanies: closed });
        await answerAsap(user);
        expect(screen.getByRole('radio', { name: /Tracked 48/ })).toBeDisabled();
        expect(paragraph(/^Not available now\. The last order time was Fri 18 Dec, 1pm/)).toBeInTheDocument();
        expect(paragraphs(/^Order by Fri 18 Dec/)).toHaveLength(0);
        expect(paragraph(/^Order by Mon 21 Dec, 1pm for Christmas delivery\.$/)).toBeInTheDocument();
    });

    it('says why collection is closed instead of offering days to collect', async () => {
        const reason = 'Not available now. The last collection was Wed 23 Dec, 2pm. You can order it again from Sun 27 Dec.';
        const closed = companies.map(company => ({
            ...company,
            shipping_options: company.shipping_options.map(option => option.delivery_speed === 'PICKUP'
                ? { ...option, disabled: true, disabled_reason: reason }
                : option),
        }));
        jest.useFakeTimers().setSystemTime(new Date('2026-12-24T10:00:00Z'));
        const user = setupUser();
        const onShippingOptionChange = jest.fn().mockResolvedValue(undefined);
        renderOptions({ shippingCompanies: closed, onShippingOptionChange });
        await user.click(screen.getByRole('radio', { name: 'Collect in store' }));
        expect(paragraph(/^Not available now\. The last collection was Wed 23 Dec, 2pm/)).toBeInTheDocument();
        expect(screen.queryByText('Pick a day')).not.toBeInTheDocument();
        expect(onShippingOptionChange).toHaveBeenLastCalledWith(null);
    });

    it('during the break, posts on Mon 11 Jan and estimates arrival from then', async () => {
        await showOptions('2026-12-28T10:00:00Z');
        expect(paragraphs(/^Posting Mon 11 Jan$/).length).toBeGreaterThan(0);
        expect(paragraphs(/Christmas delivery\.$/)).toHaveLength(0);
    });

    it('keeps saying we are closed after 11 January until the shop is opened again', async () => {
        // utils/storeStatus.ts: STORE_CLOSED. The note's own Christmas lines are gone by then.
        await showOptions('2027-01-13T10:00:00Z');
        expect(paragraphs(/Christmas delivery\.$/)).toHaveLength(0);
        expect(paragraphs(/^We are closed for Christmas$/)).toHaveLength(1);
    });
});
