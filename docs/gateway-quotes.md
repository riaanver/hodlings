# Live quote learning prototype

Discovery cards link to `/practice?symbol=…&assetId=…`. The exact listing is retained because one company can have multiple tokens and venues. The fees goal offers live quotes and an explicitly selected simulated example.

## Quote contract

- `GET /api/quotes` returns `{ source: "live", assets: [{ id, symbol, name, venue, chain, currency }] }` from the current Gateway stock spot catalog. Inactive, unavailable and leveraged listings are excluded. DeFi quotes settle in USDC. Exchange listings use the quote symbol from `cefi_instrument`. Listings with unknown settlement currency are omitted.
- `POST /api/quotes` accepts `{ assetId: string, amount: string }`. Amount is an example asset cost before fees, from 1 to 1,000 in the listing's settlement currency, with at most two decimal places. The server validates the listing against the live catalog and calls `POST /v1/gateway/quotes` with `asset_id`, `qty`, `qty_unit: "quote"`, and `side: "buy"`.
- Success returns `{ source: "live", asset, amount, quantity, price, notional, fee, total, retrievedAt, reviewUntil }`. Numeric amounts remain decimal strings. Total debit is the exact sum of asset cost and fee. Display values are rounded with original values available in the quote details.
- `400` indicates invalid input, `403` an origin or provider access restriction, `422` an unavailable listing/amount, `429` provider rate limiting, and `503` an unavailable catalog, configuration or provider. Errors expose neither tokens nor upstream bodies. Live quotes never silently substitute bundled examples.

`reviewUntil` is an application review window of 60 seconds, not a provider guarantee. Recording a simulated buy requires a correct comprehension answer and a recent preview. Its receipt assumes an exact fill at the preview values and is labeled simulated. The quote API calls no order or execute endpoints and reads no signer key. The separate, disabled-by-default live trading adapter is documented in `trade-journey.md`. Geographic eligibility is not established by obtaining a preview.

## Local configuration

Set `TM_KEY_FILE` to the organization key JSON outside the repository, and `TM_USER_ID` to the local development user in `.env.local`. Run `node --experimental-strip-types scripts/check-gateway.mjs` to verify authentication. `scripts/setup-gateway-user.mjs` creates or reuses the development user and persists its signer outside the repository.

## Vercel configuration

Use the existing Next.js Vercel project. Set `TM_ORG_KEY_JSON` to the complete organization key JSON in a sensitive server environment variable and set `TM_USER_ID` to the configured development user. Leave `TM_KEY_FILE` unset on Vercel because the local Windows file is unavailable there. The quote prototype needs no signer file or signer private key on Vercel. Retain the existing AI, speech and Gmail variables as needed, then redeploy. Never prefix credentials with `NEXT_PUBLIC_` or commit `.env.local`.

An owner must configure these sensitive variables in Vercel. Adding local code does not update a deployed build. This repository currently has no linked Vercel project metadata. The preview endpoint is intended for a bounded learning demo. Add deployment-level rate limits and monitoring before sharing broadly because its provider quota belongs to the organization. Real customer trading also requires authenticated per-user identity and account mapping.

## Learning progression

Successful comprehension checks earn ownership, fees or exit skills in browser storage. The next suggestion selects an unfinished skill. A chosen goal starts the next mission, followed by the other unfinished skills. Completed goals remain available for review. This is rule-based personalization within the current browser, with no cross-device account synchronization. The simulated sale receipt remains an independent lesson example.

## Verification

Run `node --experimental-strip-types --test tests/*.test.mjs`, `npx tsc --noEmit`, and `npm run build`. In the browser, discover a company, follow its practice link, select the fees goal, request a quote, answer the question, and record the simulated buy. Refreshing the page should retain learned skills and change the suggested next goal. Confirm errors remain visible and the simulated example is explicitly selected when the provider is unavailable.

Official references are [Gateway trading and quotes](https://docs.truemarkets.co/api/gateway/trading-rest/), [authentication and signing](https://docs.truemarkets.co/gateway/requests-and-signing/) and [user accounts](https://docs.truemarkets.co/gateway/create-a-user/).
