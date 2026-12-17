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
        expect(screen.getByText('Last chance for Christmas delivery:')).toBeInTheDocument();
        expect(screen.getByRole('timer')).toHaveTextContent('2d 03h 00m');
    });

    it('says Christmas delivery has closed after Monday 1pm, without a timer', () => {
        setUrl('?xmasNow=2026-12-22T10:00:00Z');
        render(<ChristmasDeliveryCountdown variant="inline" />);
        expect(screen.getByText('Christmas delivery has closed')).toBeInTheDocument();
        expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    });

    it('renders nothing after 27 December', () => {
        setUrl('?xmasNow=2026-12-28T10:00:00Z');
        const { container } = render(<ChristmasDeliveryCountdown variant="inline" />);
        expect(container).toBeEmptyDOMElement();
    });

    it('keeps the override for the rest of the session, and ?xmasNow=off clears it', () => {
        setUrl('?xmasNow=2026-12-22T10:00:00Z');
        const first = render(<ChristmasDeliveryCountdown variant="inline" />);
        first.unmount();

        setUrl('');
        const second = render(<ChristmasDeliveryCountdown variant="inline" />);
        expect(screen.getByText('Christmas delivery has closed')).toBeInTheDocument();
        second.unmount();

        jest.setSystemTime(new Date('2026-12-28T10:00:00Z'));
        setUrl('?xmasNow=off');
        const { container } = render(<ChristmasDeliveryCountdown variant="inline" />);
        expect(container).toBeEmptyDOMElement();
    });
});

describe('AnnouncementBar during Christmas', () => {
    it('shows the countdown instead of the free delivery copy', () => {
        jest.useFakeTimers().setSystemTime(new Date('2026-12-19T10:00:00Z'));
        render(<AnnouncementBar christmasPhase="tracked24" />);
        expect(screen.getByText('Last chance for Christmas delivery:')).toBeInTheDocument();
        expect(screen.queryByText('Free delivery on orders over £56')).not.toBeInTheDocument();
    });

    it('goes back to the usual bar after 27 December', () => {
        jest.useFakeTimers().setSystemTime(new Date('2026-12-28T10:00:00Z'));
        render(<AnnouncementBar christmasPhase={null} />);
        expect(screen.getByText('Free delivery on orders over £56')).toBeInTheDocument();
        expect(screen.getByText(/Subscribe for 10% off/)).toBeInTheDocument();
    });

    it('drops the countdown when the visitor’s time is past the period, even if the server HTML had it', () => {
        setUrl('?xmasNow=2026-12-28T10:00:00Z');
        render(<AnnouncementBar christmasPhase="closed" />);
        expect(screen.getByText('Free delivery on orders over £56')).toBeInTheDocument();
    });

    it.each([
        '?xmasNow=2026-12-17T16:00:00Z',
        '?xmasNow=2026-12-19T10:00:00Z',
        '?xmasNow=2026-12-22T10:00:00Z',
        '?xmasNow=2026-12-28T10:00:00Z',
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
