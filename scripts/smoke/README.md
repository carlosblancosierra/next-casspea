# Add to cart checks

On 29 Nov 2026 nobody could add to the cart for several hours. The
storefront had started sending Sentry's `sentry-trace` and `baggage` headers
to the API (#98). The API's CORS preflight did not allow them, so the browser
blocked every API call. No error was thrown on either side, so Sentry stayed
quiet. Then the fix (#99) was merged but took a while to go live, and
nothing said it was not live yet.

These checks open the site in a real browser and add a product to the cart,
the way a customer does.

| When | What runs | Who hears about a failure |
|---|---|---|
| Every pull request | `add-to-cart.yml`: the branch's own build, against production's real CORS rules (through `production_cors_proxy.py`), plus the live site as it is now | The PR shows a red check |
| Every merge to `main` | `live-site.yml`: waits until Amplify has deployed that commit (`wait-for-release.mjs`), then adds to the cart on www.casspea.co.uk | GitHub emails whoever merged; Sentry emails |
| Every 30 minutes | `live-site.yml` on the live site | Sentry cron monitor `storefront-add-to-cart` emails after 2 failed or missing runs in a row |

A merge that is not live within 150 minutes fails the check, so a stuck or
failed Amplify build is reported too.

## Run it yourself

```bash
pnpm exec playwright install chromium   # once
node scripts/smoke/add-to-cart.mjs      # the live site
```

Against a local build, the way the pull request check runs:

```bash
python3 scripts/smoke/production_cors_proxy.py 3999 smoke-artifacts/api.log &
NEXT_PUBLIC_HOST=http://localhost:3999 NEXT_PUBLIC_SENTRY_DSN=https://public@sentry.invalid/1 pnpm build
pnpm start --port 3000 &
BASE_URL=http://localhost:3000 API_URL=http://localhost:3999 CLEAN_UP=0 node scripts/smoke/add-to-cart.mjs
```

## Things to know

- **Never use `page.route()` in these scripts.** Playwright's request
  interception makes Chromium skip CORS preflights, so a check written with it
  passes against a build that is broken for every customer. Hosts are blocked
  at DNS level instead (`browser.mjs`).
- The live check picks an in-stock product with a plain Add to Cart button
  from the API on each run, and removes it from the cart afterwards. Each run
  leaves one empty anonymous cart behind, as any visitor does. Analytics and
  the cookie banner are blocked, so runs do not count as visits.
- The pull request check never writes to production: the stand-in answers
  every write itself.
- GitHub pauses scheduled workflows in a public repository after 60 days
  without a commit. The Sentry monitor then reports the missing runs.
