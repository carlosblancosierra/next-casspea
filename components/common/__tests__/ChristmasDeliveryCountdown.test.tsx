import { TextEncoder } from 'util';
import { act, render, screen } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import ChristmasDeliveryCountdown from '@/components/common/ChristmasDeliveryCountdown';
import AnnouncementBar from '@/components/common/AnnouncementBar';
import { getChristmasPhase } from '@/utils/christmasDelivery';

jest.mock('next/navigation', () => ({ usePathname: () => '/' }));

// react-dom/server needs TextEncoder, which jsdom does not provide. Required
// after the polyfill, because imports are hoisted above it.
Object.assign(global, { TextEncoder });
const { renderToString } = require('react-dom/server') as typeof import('react-dom/server');

const setUrl = (search: string) => window.history.replaceState(null, '', `/${search}`);

beforeEach(() => {
    window.sessionStorage.clear();
    setUrl('');
});

afterEach(() => {
    jest.useRealTimers();
});

describe('ChristmasDeliveryCountdown', () => {
    // Frozen clock: the override then reads exactly the time it was given.
    beforeEach(() => {
        jest.useFakeTimers();
    });

    it('counts down to Tracked 48 before Friday 1pm', () => {
        setUrl('?xmasNow=2026-12-17T16:00:00Z');
        render(<ChristmasDeliveryCountdown variant="inline" />);
        expect(screen.getByText('Order now for Christmas delivery')).toBeInTheDocument();
        expect(screen.getByText(/Tracked 48: order by Fri 18 Dec, 1pm/)).toBeInTheDocument();
        expect(screen.getByRole('timer')).toHaveTextContent('21hrs');
    });

    it('moves to Tracked 24 after Friday 1pm', () => {
        setUrl('?xmasNow=2026-12-19T10:00:00Z');
        render(<ChristmasDeliveryCountdown variant="bar" />);
        expect(screen.getByText('Christmas delivery:')).toBeInTheDocument();
        expect(screen.getByText(/order by Mon 21 Dec, 1pm with Tracked 24/)).toBeInTheDocument();
        expect(screen.getByRole('timer')).toHaveTextContent('2d 03h 00m');
    });

    it('moves to Special Delivery after Monday 1pm', () => {
        setUrl('?xmasNow=2026-12-22T10:00:00Z');
        render(<ChristmasDeliveryCountdown variant="bar" />);
        expect(screen.getByText('Last chance for Christmas delivery:')).toBeInTheDocument();
        expect(screen.getByText(/order by Tue 22 Dec, 1pm with Special Delivery/)).toBeInTheDocument();
        expect(screen.getByText('Or collect in store until Wed 23 Dec, 2pm')).toBeInTheDocument();
        expect(screen.getByRole('timer')).toHaveTextContent('03h 00m 00s');
    });

    it('offers collection only after Tuesday 1pm, until noon on the 23rd', () => {
        setUrl('?xmasNow=2026-12-22T15:00:00Z');
        render(<ChristmasDeliveryCountdown variant="inline" />);
        expect(screen.getByText('Collect in store before Christmas')).toBeInTheDocument();
        expect(screen.getByText(/Order by Wed 23 Dec, 12pm and collect from our shop by 2pm/)).toBeInTheDocument();
        expect(screen.getByRole('timer')).toHaveTextContent('21hrs');
    });

    it('says we are closed until 27 December, without a timer', () => {
        setUrl('?xmasNow=2026-12-24T10:00:00Z');
        render(<ChristmasDeliveryCountdown variant="inline" />);
        expect(screen.getByText('We are closed for Christmas')).toBeInTheDocument();
        expect(screen.getByText(/You can order again from Sun 27 Dec\. We post those orders from Tue 12 Jan\./)).toBeInTheDocument();
        expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    });

    it('after reopening, says orders are posted on 12 January', () => {
        setUrl('?xmasNow=2026-12-28T10:00:00Z');
        render(<ChristmasDeliveryCountdown variant="bar" />);
        expect(screen.getByText('Christmas break:')).toBeInTheDocument();
        expect(screen.getByText(/orders placed now are posted on Tue 12 Jan/)).toBeInTheDocument();
        expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    });

    it('renders nothing once posting starts again on 12 January', () => {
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

        jest.setSystemTime(new Date('2027-01-13T10:00:00Z'));
        setUrl('?xmasNow=off');
        const { container } = render(<ChristmasDeliveryCountdown variant="inline" />);
        expect(container).toBeEmptyDOMElement();
    });
});

describe('AnnouncementBar during Christmas', () => {
    it('shows the countdown instead of the free delivery copy', () => {
        jest.useFakeTimers().setSystemTime(new Date('2026-12-19T10:00:00Z'));
        render(<AnnouncementBar christmasPhase="tracked24" />);
        expect(screen.getByText('Christmas delivery:')).toBeInTheDocument();
        expect(screen.queryByText('Free delivery on orders over £56')).not.toBeInTheDocument();
    });

    it('goes back to the usual bar once posting starts again on 12 January', () => {
        jest.useFakeTimers().setSystemTime(new Date('2027-01-12T10:00:00Z'));
        render(<AnnouncementBar christmasPhase={null} />);
        expect(screen.getByText('Free delivery on orders over £56')).toBeInTheDocument();
        expect(screen.getByText(/Subscribe for 10% off/)).toBeInTheDocument();
    });

    it('drops the countdown when the visitor’s time is past the period, even if the server HTML had it', () => {
        setUrl('?xmasNow=2027-01-12T10:00:00Z');
        render(<AnnouncementBar christmasPhase="reopened" />);
        expect(screen.getByText('Free delivery on orders over £56')).toBeInTheDocument();
    });

    it.each([
        '?xmasNow=2026-12-17T16:00:00Z',
        '?xmasNow=2026-12-19T10:00:00Z',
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
