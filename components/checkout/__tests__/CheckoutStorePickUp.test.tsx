import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CheckoutStorePickUp from '@/components/checkout/CheckoutStorePickUp';

/** Fix "now" so Today/Tomorrow and the same-day rule are deterministic. */
const useFakeNow = (iso: string) => {
    beforeEach(() => {
        jest.useFakeTimers().setSystemTime(new Date(iso));
    });
    afterEach(() => {
        jest.useRealTimers();
    });
};

// userEvent waits on real timers by default, which deadlocks under fake ones.
const setupUser = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

describe('CheckoutStorePickUp', () => {
    describe('on a weekday morning, before the same-day cutoff', () => {
        // Tuesday 8 September 2026, 09:00 London.
        useFakeNow('2026-09-08T08:00:00Z');

        it('labels the first days Today and Tomorrow', () => {
            render(<CheckoutStorePickUp />);

            expect(screen.getByRole('button', { name: /Today/ })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /Tomorrow/ })).toBeInTheDocument();
        });

        it('shows the slots the hour has closed rather than hiding them', async () => {
            const user = setupUser();
            render(<CheckoutStorePickUp />);

            await user.click(screen.getByRole('button', { name: /Today/ }));

            // Filtering them out left today showing one lone slot with no
            // explanation, which reads as a bug rather than a rule.
            expect(screen.getByRole('button', { name: '15:00' })).toBeEnabled();
            expect(screen.getByRole('button', { name: '10:00' })).toBeDisabled();
        });

        it('will not let a closed slot be chosen', async () => {
            const user = setupUser();
            const onChange = jest.fn();
            render(<CheckoutStorePickUp onChange={onChange} />);

            await user.click(screen.getByRole('button', { name: /Today/ }));
            await user.click(screen.getByRole('button', { name: '10:00' }));

            expect(onChange).toHaveBeenLastCalledWith(null);
        });

        it('reports the chosen day and slot to the parent', async () => {
            const user = setupUser();
            const onChange = jest.fn();
            render(<CheckoutStorePickUp onChange={onChange} />);

            await user.click(screen.getByRole('button', { name: /Tomorrow/ }));
            await user.click(screen.getByRole('button', { name: '11:00' }));

            expect(onChange).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    slot: expect.objectContaining({ start: '11:00', end: '12:00' }),
                })
            );
        });

        it('clears the time when the day changes, so a stale slot is never sent', async () => {
            const user = setupUser();
            const onChange = jest.fn();
            render(<CheckoutStorePickUp onChange={onChange} />);

            await user.click(screen.getByRole('button', { name: /Tomorrow/ }));
            await user.click(screen.getByRole('button', { name: '11:00' }));
            expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ slot: expect.anything() }));

            await user.click(screen.getByRole('button', { name: /Today/ }));

            expect(onChange).toHaveBeenLastCalledWith(null);
        });

        it('keeps every day reachable instead of collapsing the choice', async () => {
            const user = setupUser();
            render(<CheckoutStorePickUp />);

            await user.click(screen.getByRole('button', { name: /Tomorrow/ }));

            // The old picker hid the other days behind a "Change date" button.
            expect(screen.getByRole('button', { name: /Today/ })).toBeInTheDocument();
            expect(screen.queryByText(/change date/i)).not.toBeInTheDocument();
        });
    });

    describe('after the same-day cutoff', () => {
        // Tuesday 8 September 2026, 14:00 London.
        useFakeNow('2026-09-08T13:00:00Z');

        it('drops today and offers the full slate of slots', async () => {
            const user = setupUser();
            render(<CheckoutStorePickUp />);

            expect(screen.queryByRole('button', { name: /Today/ })).not.toBeInTheDocument();

            await user.click(screen.getByRole('button', { name: /Tomorrow/ }));

            expect(screen.getByRole('button', { name: '10:00' })).toBeEnabled();
            expect(screen.getByRole('button', { name: '15:00' })).toBeInTheDocument();
        });
    });

    describe('at Christmas', () => {
        // Tuesday 22 December 2026, 15:00 London.
        useFakeNow('2026-12-22T15:00:00Z');

        it('ends the last day before the break at the 2pm last collection', async () => {
            const user = setupUser();
            const onChange = jest.fn();
            render(<CheckoutStorePickUp onChange={onChange} />);

            await user.click(screen.getByRole('button', { name: /Tomorrow/ }));

            expect(screen.getByRole('button', { name: '13:00' })).toBeEnabled();
            expect(screen.queryByRole('button', { name: '14:00' })).not.toBeInTheDocument();
            expect(screen.getByText('Last collection before Christmas: Wed 23 Dec, 2pm.')).toBeInTheDocument();

            await user.click(screen.getByRole('button', { name: '13:00' }));
            expect(onChange).toHaveBeenLastCalledWith({
                date: new Date(2026, 11, 23),
                slot: { start: '13:00', end: '14:00', value: '13:00-14:00' },
            });
        });

        it('skips the break and says why the dates jump to 11 January', () => {
            render(<CheckoutStorePickUp />);

            const days = screen.getAllByRole('button').map(button => button.textContent);
            expect(days.slice(0, 2)).toEqual(['Tomorrow23 Dec', 'Mon11 Jan']);
            expect(screen.getByText(/Closed for Christmas from 24 Dec to 10 Jan\./)).toBeInTheDocument();
        });

        it('follows the clock it is given, such as ?xmasNow', () => {
            render(<CheckoutStorePickUp now={new Date('2026-12-28T10:00:00Z')} />);

            const days = screen.getAllByRole('button').map(button => button.textContent);
            expect(days[0]).toBe('Mon11 Jan');
        });
    });
});
