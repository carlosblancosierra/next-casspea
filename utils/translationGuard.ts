/**
 * Keeps React working when the browser translates the page.
 *
 * Chrome's translate (and Google Translate, Edge, Safari) swap our text nodes
 * for their own <font> elements. React still holds the old nodes, so the next
 * update that removes or moves one calls removeChild()/insertBefore() on a
 * parent that no longer owns it, and the DOM throws NotFoundError ("The object
 * can not be found here." in WebKit). React gives up on that render and the
 * page breaks: on 9 Dec 2026 a customer with Chrome on iOS set to Chinese hit
 * it on the cart and every checkout step (CASSPEA-WEB-7 and WEB-8, then
 * "Rendered more hooks" and a broken router in WEB-9 and WEB-A).
 *
 * The fix is the one suggested in React's own issue
 * (facebook/react#11538): when the node is no longer where React thinks it
 * is, skip the operation instead of throwing. The translated text may then go
 * stale until the next full render, but the page keeps working and the
 * customer can still check out. Without translation React never asks for
 * either case, so nothing changes for everyone else.
 */

let installed = false;

export function installTranslationGuard(): void {
	if (installed || typeof Node !== 'function' || !Node.prototype) return;
	installed = true;

	const originalRemoveChild = Node.prototype.removeChild;
	Node.prototype.removeChild = function removeChild<T extends Node>(this: Node, child: T): T {
		if (child.parentNode !== this) return child;
		return originalRemoveChild.call(this, child) as T;
	};

	const originalInsertBefore = Node.prototype.insertBefore;
	Node.prototype.insertBefore = function insertBefore<T extends Node>(
		this: Node,
		newNode: T,
		referenceNode: Node | null,
	): T {
		if (referenceNode && referenceNode.parentNode !== this) return newNode;
		return originalInsertBefore.call(this, newNode, referenceNode) as T;
	};
}

/**
 * Tags for Sentry: the language the page is showing in and whether a
 * translator has rewritten it. Google's translate marks <html> with
 * translated-ltr/translated-rtl and sets lang to the target language; our
 * pages are served with lang="en".
 */
export function translationTags(doc: Document | undefined = typeof document === 'undefined' ? undefined : document): Record<string, string> {
	const html = doc?.documentElement;
	if (!html) return {};
	const lang = html.lang;
	const translated = /\btranslated-(ltr|rtl)\b/.test(html.className) || (!!lang && !/^en\b/i.test(lang));
	return { page_lang: lang || 'unknown', page_translated: translated ? 'yes' : 'no' };
}
