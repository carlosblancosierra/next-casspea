/**
 * Adds a product to the cart in a real browser, as a customer would, and
 * exits non-zero if that does not work.
 *
 * On 29 Nov 2026 the storefront started sending Sentry's trace headers to the
 * API. The API's CORS preflight did not allow them, so the browser blocked
 * every API call and nobody could add to the cart. Neither side logged an
 * error. Only a real browser doing the real thing could see it, so that is
 * what this does. See scripts/smoke/README.md for where it runs.
 *
 *   BASE_URL   storefront to test (default https://www.casspea.co.uk)
 *   API_URL    API that storefront calls (default https://api.casspea.co.uk)
 *   CLEAN_UP   "0" leaves the item in the cart; by default it is removed
 *   ARTIFACTS  folder for screenshots when it fails (default smoke-artifacts)
 */
import { mkdirSync } from 'node:fs';
import { launchBrowser, liveRelease, reportError } from './browser.mjs';

const BASE_URL = (process.env.BASE_URL || 'https://www.casspea.co.uk').replace(/\/$/, '');
const API_URL = (process.env.API_URL || 'https://api.casspea.co.uk').replace(/\/$/, '');
const CLEAN_UP = process.env.CLEAN_UP !== '0';
const ARTIFACTS = process.env.ARTIFACTS || 'smoke-artifacts';
const ATTEMPTS = 2;

// Signature boxes open the box builder; everything else has the plain
// Add to Cart button (components/product_detail/ProductDetail.tsx).
const BOX_CATEGORY_SLUGS = ['signature-boxes', 'summer-break-boxes'];
const PREFERRED_CATEGORIES = ['chocolate-barks', 'hot-chocolate'];

/** An in-stock product with a plain Add to Cart button and nothing to choose. */
async function pickProduct() {
	const url = `${API_URL}/api/products/?active=true`;
	const res = await fetch(url, { headers: { Accept: 'application/json' } });
	if (!res.ok) throw new Error(`Could not list products: ${url} answered ${res.status}`);
	const data = await res.json();
	const products = (Array.isArray(data) ? data : data.results || []).filter(
		p =>
			p.active &&
			!p.sold_out &&
			!p.preorder &&
			!p.is_preorder_active &&
			!p.pickup_only &&
			!(p.custom_options || []).length &&
			p.category?.id !== 1 &&
			!BOX_CATEGORY_SLUGS.includes(p.category?.slug),
	);
	const product =
		products.find(p => PREFERRED_CATEGORIES.includes(p.category?.slug)) || products[0];
	if (!product) throw new Error('No in-stock product with a plain Add to Cart button to test with');
	return product;
}

function shortUrl(url) {
	const { pathname } = new URL(url);
	return pathname;
}

async function addToCart(product, attempt) {
	const browser = await launchBrowser();
	const page = await browser.newPage();
	const problems = [];
	page.on('requestfailed', req => {
		if (req.url().startsWith(API_URL)) {
			problems.push(`${req.method()} ${shortUrl(req.url())} failed (${req.failure()?.errorText})`);
		}
	});
	page.on('response', res => {
		if (res.url().startsWith(API_URL) && res.status() >= 500) {
			problems.push(`${res.request().method()} ${shortUrl(res.url())} answered ${res.status()}`);
		}
	});
	page.on('console', msg => {
		// Chromium explains a refused preflight only in the console.
		if (/CORS policy/.test(msg.text())) problems.push(`Browser: ${msg.text().slice(0, 300)}`);
	});

	let addRequests = 0;
	page.on('request', req => {
		if (req.method() === 'POST' && req.url().startsWith(`${API_URL}/api/carts/items`)) addRequests++;
	});

	let outcome = 'timeout';
	let release = null;
	try {
		await page.goto(`${BASE_URL}/shop-now/${product.slug}`, { waitUntil: 'load', timeout: 60_000 });
		await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
		release = await liveRelease(page).catch(() => null);
		const button = page.getByRole('button', { name: 'Add to Cart', exact: true }).first();
		await button.waitFor({ timeout: 45_000 });
		await button.click();

		// The button is in the server-rendered HTML before React makes it
		// work. If the click sent nothing, it came too early: click again.
		await page.waitForTimeout(5_000);
		if (addRequests === 0 && (await button.isVisible().catch(() => false))) {
			await button.click().catch(() => {});
		}

		// Success sends the visitor to /cart; failure shows a toast.
		const deadline = Date.now() + 30_000;
		while (Date.now() < deadline) {
			if (/^\/cart\/?$/.test(new URL(page.url()).pathname)) {
				outcome = 'added';
				break;
			}
			if (await page.getByText(/Failed to add item to cart/i).count()) {
				outcome = 'failed';
				break;
			}
			await page.waitForTimeout(500);
		}

		if (outcome === 'added' && CLEAN_UP) {
			// Leave the cart as we found it: empty. Best effort, never a failure.
			try {
				await page.getByRole('button', { name: 'Remove item' }).first().click({ timeout: 15_000 });
				await page.getByRole('button', { name: 'Yes, remove' }).click({ timeout: 10_000 });
				await page.getByRole('button', { name: 'Remove item' }).first().waitFor({ state: 'detached', timeout: 15_000 });
			} catch {
				console.log('Note: could not remove the test item from the cart');
			}
		}
	} catch (error) {
		problems.push(`Page: ${error.message.split('\n')[0]}`);
	}

	if (outcome === 'timeout' && addRequests === 0) problems.push('Clicking Add to Cart sent no request to the API');
	const ok = outcome === 'added' && problems.length === 0;
	if (!ok) {
		mkdirSync(ARTIFACTS, { recursive: true });
		await page.screenshot({ path: `${ARTIFACTS}/add-to-cart-attempt-${attempt}.png`, fullPage: true }).catch(() => {});
	}
	await browser.close();
	return { ok, outcome, problems, release };
}

const product = await pickProduct();
console.log(`Testing ${BASE_URL}/shop-now/${product.slug} against ${API_URL}`);

let result;
for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
	result = await addToCart(product, attempt);
	if (result.release) console.log(`Build under test: ${result.release}`);
	if (result.ok) {
		console.log(`OK: "${product.name}" was added to the cart${CLEAN_UP ? ' and removed again' : ''}.`);
		process.exit(0);
	}
	console.log(`Attempt ${attempt} of ${ATTEMPTS} failed (${result.outcome}):\n  ${result.problems.join('\n  ') || 'no API error seen'}`);
}

const what = {
	failed: 'The page said "Failed to add item to cart".',
	timeout: 'The cart page never opened after clicking Add to Cart.',
	added: 'The item was added, but API calls on the page failed.',
}[result.outcome];
reportError('Add to cart is broken', `${BASE_URL}: ${what}\n${result.problems.slice(0, 6).join('\n')}`);
process.exit(1);
