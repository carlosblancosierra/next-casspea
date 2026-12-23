import { TextEncoder } from 'util';
import { act, render, screen } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import ChristmasDeliveryCountdown from '@/components/common/ChristmasDeliveryCountdown';
import AnnouncementBar from '@/components/common/AnnouncementBar';
import { getChristmasPhase } from '@/utils/christmasDelivery';

jest.mock('next/navigation', () => ({ usePathname: () => '/' }));

// The shop is closed until further notice (utils/storeStatus.ts). A test that
// checks what happens once it opens again turns this off.
let mockStoreClosed = true;
jest.mock('@/utils/storeStatus', () => {
    const actual = jest.requireActual('@/utils/storeStatus');
    return Object.defineProperty({ ...actual }, 'STORE_CLOSED', { get: () => mockStoreClosed });
});

// react-dom/server needs TextEncoder, which jsdom does not provide. Required
// after the polyfill, because imports are hoisted above it.
Object.assign(global, { TextEncoder });
const { renderToString } = require('react-dom/server') as typeof import('react-dom/server');

const setUrl = (search: string) => window.history.replaceState(null, '', `/${search}`);

beforeEach(() => {
    window.sessionStorage.clear();
    setUrl('');
    mockStoreClosed = true;
});

afterEach(() => {
    jest.useRealTimers();
});

describe('ChristmasDeliveryCountdown', () => {
    // Frozen clock: the override then reads exactly the time it was given.
    beforeEach(() => {
        jest.useFakeTimers();
    });

    it('counts down to the end of shipping and names Tracked 24 while it is open', () => {
        setUrl('?xmasNow=2026-12-18T10:00:00Z');
        render(<ChristmasDeliveryCountdown variant="inline" />);
        expect(screen.getByText('Order now for Christmas')).toBeInTheDocument();
        expect(screen.getByText(
            'Tracked 24 until Mon 21 Dec, 1pm. Special Delivery until Tue 22 Dec, 1pm. Then collect in store until Wed 23 Dec, 2pm.',
        )).toBeInTheDocument();
        expect(screen.getByText('Christmas shipping ends in')).toBeInTheDocument();
        expect(screen.getByRole('timer')).toHaveTextContent('4days03hrs');
    });

    it('drops Tracked 24 once it has closed', () => {
        setUrl('?xmasNow=2026-12-22T10:00:00Z');
        render(<ChristmasDeliveryCountdown variant="inline" />);
        expect(screen.getByText(
            'Special Delivery until Tue 22 Dec, 1pm. Then collect in store until Wed 23 Dec, 2pm.',
        )).toBeInTheDocument();
    });

    it('puts the time right after "Christmas shipping ends in" in the bar', () => {
        setUrl('?xmasNow=2026-12-19T10:00:00Z');
        render(<ChristmasDeliveryCountdown variant="bar" />);
        expect(screen.getByText('Christmas shipping ends in')).toBeInTheDocument();
        expect(screen.getByRole('timer')).toHaveTextContent(/^3d 03h 00m 00s$/);
        // Desktop only: on a phone the bar is the title and the timer.
        expect(screen.getByText('Then collect in store until Wed 23 Dec, 2pm')).toHaveClass('hidden', 'md:block');
    });

    it('counts down to the store closing once shipping has ended', () => {
        setUrl('?xmasNow=2026-12-22T15:00:00Z');
        render(<ChristmasDeliveryCountdown variant="bar" />);
        expect(screen.getByText('Store closing for Christmas in')).toBeInTheDocument();
        expect(screen.getByRole('timer')).toHaveTextContent(/^21h 00m 00s$/);
        expect(screen.getByText('Collect in store: order by 12pm on Wed 23 Dec, collect by 2pm')).toHaveClass('hidden', 'md:block');
    });

    it('offers collection only after shipping ends, until noon on the 23rd', () => {
        setUrl('?xmasNow=2026-12-22T15:00:00Z');
        render(<ChristmasDeliveryCountdown variant="inline" />);
        expect(screen.getByText('Collect in store before Christmas')).toBeInTheDocument();
        expect(screen.getByText(/Order by Wed 23 Dec, 12pm and collect from our shop by 2pm/)).toBeInTheDocument();
        expect(screen.getByText('Store closing for Christmas in')).toBeInTheDocument();
        expect(screen.getByRole('timer')).toHaveTextContent('21hrs');
    });

    it('says we are closed and back on 11 January, without a timer', () => {
        setUrl('?xmasNow=2026-12-24T10:00:00Z');
        render(<ChristmasDeliveryCountdown variant="inline" />);
        expect(screen.getByText('We are closed for Christmas')).toBeInTheDocument();
        expect(screen.getByText(/We are back on Monday 11 January\. Until then we are not taking new orders\./)).toBeInTheDocument();
        expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    });

    it('says the same in the bar', () => {
        setUrl('?xmasNow=2026-12-28T10:00:00Z');
        render(<ChristmasDeliveryCountdown variant="bar" />);
        expect(screen.getByText('We are closed for Christmas.')).toBeInTheDocument();
        expect(screen.getByText(/We are back on Monday 11 January\./)).toBeInTheDocument();
        expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    });

    it('stays closed after 11 January until the shop is opened again', () => {
        setUrl('?xmasNow=2027-01-12T10:00:00Z');
        render(<ChristmasDeliveryCountdown variant="inline" />);
        expect(screen.getByText('We are closed for Christmas')).toBeInTheDocument();
    });

    it('renders nothing once the shop is open again after 11 January', () => {
        mockStoreClosed = false;
        setUrl('?xmasNow=2027-01-12T10:00:00Z');
        const { container } = render(<ChristmasDeliveryCountdown variant="inline" />);
        expect(container).toBeEmptyDOMElement();
    });

    it('keeps the override for the rest of the session, and ?xmasNow=off clears it', () => {
        setUrl('?xmasNow=2026-12-24T10:00:00Z');
        const first = render(<ChristmasDeliveryCountdown variant="inline" />);
        first.unmount();

        setUrl('');
        const second = render(<ChristmasDeliveryCountdown variant="inline" />);
        expect(screen.getByText('We are closed for Christmas')).toBeInTheDocument();
        second.unmount();

        mockStoreClosed = false;
        jest.setSystemTime(new Date('2027-01-13T10:00:00Z'));
        setUrl('?xmasNow=off');
        const { container } = render(<ChristmasDeliveryCountdown variant="inline" />);
        expect(container).toBeEmptyDOMElement();
    });
});

describe('AnnouncementBar during Christmas', () => {
    it('shows the countdown instead of the free delivery copy', () => {
        jest.useFakeTimers().setSystemTime(new Date('2026-12-19T10:00:00Z'));
        render(<AnnouncementBar christmasPhase="shipping" />);
        expect(screen.getByText('Christmas shipping ends in')).toBeInTheDocument();
        expect(screen.queryByText('Free delivery on orders over £56')).not.toBeInTheDocument();
    });

    it('goes back to the usual bar once the shop is open again', () => {
        mockStoreClosed = false;
        jest.useFakeTimers().setSystemTime(new Date('2027-01-12T10:00:00Z'));
        render(<AnnouncementBar christmasPhase={null} />);
        expect(screen.getByText('Free delivery on orders over £56')).toBeInTheDocument();
        expect(screen.getByText(/Subscribe for 10% off/)).toBeInTheDocument();
    });

    it('drops the countdown when the visitor’s time is past the period, even if the server HTML had it', () => {
        mockStoreClosed = false;
        setUrl('?xmasNow=2027-01-12T10:00:00Z');
        render(<AnnouncementBar christmasPhase="closed" />);
        expect(screen.getByText('Free delivery on orders over £56')).toBeInTheDocument();
    });

    it.each([
        '?xmasNow=2026-12-18T10:00:00Z',
        '?xmasNow=2026-12-22T10:00:00Z',
        '?xmasNow=2026-12-22T15:00:00Z',
        '?xmasNow=2026-12-24T10:00:00Z',
        '?xmasNow=2026-12-28T10:00:00Z',
        '?xmasNow=2027-01-12T10:00:00Z',
        '',
    ])('hydrates the server HTML without a mismatch (%s)', async (search) => {
        // The server renders with its own clock and no override; the client
        // then reads ?xmasNow. The first client render must still match.
        const serverPhase = getChristmasPhase(new Date());
        const element = (
            <>
                <AnnouncementBar christmasPhase={serverPhase} />
                <ChristmasDeliveryCountdown variant="inline" />
            </>
        );
        const html = renderToString(element);

        setUrl(search);
        const container = document.createElement('div');
        container.innerHTML = html;
        document.body.appendChild(container);
        const errors = jest.spyOn(console, 'error').mockImplementation(() => {});

        await act(async () => {
            hydrateRoot(container, element);
        });

        expect(errors).not.toHaveBeenCalled();
        errors.mockRestore();
        container.remove();
    });
});
