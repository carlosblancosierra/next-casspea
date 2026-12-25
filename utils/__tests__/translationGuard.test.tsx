import React from 'react';
import { render } from '@testing-library/react';
import { installTranslationGuard, translationTags } from '@/utils/translationGuard';

/**
 * What Chrome's translate does to a page: every text node is taken out and a
 * <font> with the translation is put in its place. React still points at the
 * text nodes it created, which now have no parent.
 */
function translate(container: HTMLElement) {
	const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
	const textNodes: Text[] = [];
	while (walker.nextNode()) textNodes.push(walker.currentNode as Text);
	for (const text of textNodes) {
		const font = document.createElement('font');
		font.textContent = `[zh] ${text.data}`;
		text.parentNode!.replaceChild(font, text);
	}
}

// A line of text that disappears (removeChild) and a badge that appears in
// front of a text node (insertBefore), like the cart does while it updates.
function Basket({ updating, badge }: { updating: boolean; badge: boolean }) {
	return (
		<p>
			{updating && 'Updating your basket'}
			{badge && <b>New</b>}
			{'2 boxes'}
		</p>
	);
}

// The guard patches Node.prototype for the whole page, so the cases without
// it run first.
describe('a translated page', () => {
	let consoleError: jest.SpyInstance;
	beforeEach(() => {
		// React logs the errors it rethrows; keep the output readable.
		consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
	});
	afterEach(() => consoleError.mockRestore());

	describe('without the guard', () => {
		it('crashes React when a translated text node is removed', () => {
			const { container, rerender } = render(<Basket updating badge={false} />);
			translate(container);
			expect(() => rerender(<Basket updating={false} badge={false} />)).toThrow(expect.objectContaining({ name: 'NotFoundError' }));
		});

		it('crashes React when something is inserted before a translated text node', () => {
			const { container, rerender } = render(<Basket updating={false} badge={false} />);
			translate(container);
			expect(() => rerender(<Basket updating={false} badge />)).toThrow(expect.objectContaining({ name: 'NotFoundError' }));
		});
	});

	describe('with the guard', () => {
		beforeAll(() => installTranslationGuard());

		it('keeps rendering when a translated text node is removed', () => {
			const { container, rerender } = render(<Basket updating badge={false} />);
			translate(container);
			expect(() => rerender(<Basket updating={false} badge={false} />)).not.toThrow();
			expect(container.textContent).toContain('2 boxes');
		});

		it('keeps rendering when something is inserted before a translated text node', () => {
			const { container, rerender } = render(<Basket updating={false} badge={false} />);
			translate(container);
			expect(() => rerender(<Basket updating={false} badge />)).not.toThrow();
		});

		it('changes nothing on a page that is not translated', () => {
			const { container, rerender } = render(<Basket updating badge={false} />);
			rerender(<Basket updating={false} badge />);
			expect(container.innerHTML).toBe('<p><b>New</b>2 boxes</p>');
			rerender(<Basket updating badge={false} />);
			expect(container.innerHTML).toBe('<p>Updating your basket2 boxes</p>');
		});

		it('is installed only once', () => {
			const { removeChild, insertBefore } = Node.prototype;
			installTranslationGuard();
			expect(Node.prototype.removeChild).toBe(removeChild);
			expect(Node.prototype.insertBefore).toBe(insertBefore);
		});
	});
});

describe('translationTags', () => {
	function page(lang: string, className = '') {
		const doc = document.implementation.createHTMLDocument('');
		doc.documentElement.lang = lang;
		doc.documentElement.className = className;
		return doc;
	}

	it('reports our own English page as not translated', () => {
		expect(translationTags(page('en'))).toEqual({ page_lang: 'en', page_translated: 'no' });
		expect(translationTags(page('en-GB'))).toEqual({ page_lang: 'en-GB', page_translated: 'no' });
	});

	it('reports a page that a translator rewrote', () => {
		expect(translationTags(page('zh-CN', 'translated-ltr'))).toEqual({
			page_lang: 'zh-CN',
			page_translated: 'yes',
		});
		expect(translationTags(page('ar', 'translated-rtl'))).toEqual({ page_lang: 'ar', page_translated: 'yes' });
		expect(translationTags(page('es'))).toEqual({ page_lang: 'es', page_translated: 'yes' });
	});

	it('does not guess when the page has no language', () => {
		expect(translationTags(page(''))).toEqual({ page_lang: 'unknown', page_translated: 'no' });
	});
});
