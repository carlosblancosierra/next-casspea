/**
 * Waits until the live storefront runs a given commit, or a later one, and
 * fails if it does not happen in time.
 *
 * After a merge, Amplify takes 40 to 80 minutes to build and deploy main.
 * On 29 Nov 2026 a fix was merged and the cart stayed broken after that,
 * because it was not live yet, and nothing said so. This makes "merged but
 * not deployed" a failure you hear about, and makes sure the live check that
 * follows tests the merge, not the build before it.
 *
 *   BASE_URL      storefront (default https://www.casspea.co.uk)
 *   EXPECTED_SHA  the commit that should go live (required)
 *   WAIT_MINUTES  give up after this long (default 150)
 */
import { execFileSync } from 'node:child_process';
import { launchBrowser, liveRelease, reportError } from './browser.mjs';

const BASE_URL = (process.env.BASE_URL || 'https://www.casspea.co.uk').replace(/\/$/, '');
const EXPECTED = process.env.EXPECTED_SHA;
const WAIT_MINUTES = Number(process.env.WAIT_MINUTES || 150);
const POLL_SECONDS = 120;

if (!EXPECTED) {
	console.error('EXPECTED_SHA is required');
	process.exit(2);
}

/** True when `live` is a later commit on main that already contains EXPECTED. */
function isNewerThanExpected(live) {
	try {
		execFileSync('git', ['fetch', '--quiet', 'origin', 'main'], { stdio: 'ignore' });
		execFileSync('git', ['merge-base', '--is-ancestor', EXPECTED, live], { stdio: 'ignore' });
		return true;
	} catch {
		return false;
	}
}

const browser = await launchBrowser();
const page = await browser.newPage();
const deadline = Date.now() + WAIT_MINUTES * 60_000;
let live = null;

while (true) {
	try {
		await page.goto(`${BASE_URL}/?deploy-check=${Date.now()}`, { waitUntil: 'load', timeout: 60_000 });
		live = await liveRelease(page);
	} catch (error) {
		console.log(`Could not load ${BASE_URL}: ${error.message.split('\n')[0]}`);
	}
	if (live === EXPECTED || (live && isNewerThanExpected(live))) {
		console.log(`Live: ${live}${live === EXPECTED ? '' : ` (later than ${EXPECTED})`}`);
		await browser.close();
		process.exit(0);
	}
	if (Date.now() >= deadline) break;
	console.log(`${new Date().toISOString()} live build is ${live ?? 'unknown'}, waiting for ${EXPECTED}`);
	await new Promise(resolve => setTimeout(resolve, POLL_SECONDS * 1000));
}

await browser.close();
reportError(
	'Not deployed',
	`Commit ${EXPECTED} was not live on ${BASE_URL} after ${WAIT_MINUTES} minutes; the site still runs ${live ?? 'an unknown build'}. Check the Amplify build for main.`,
);
process.exit(1);
