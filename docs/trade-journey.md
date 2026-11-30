# Guided trade journey

The `/trade` page connects discovery to a complete learning exercise. The practice wallet starts with 100 virtual USDC, supports one position at a time, and walks through a buy, holding, full-position sale, proceeds and an execution debrief. A live Gateway preview or an explicitly selected fictional example provides the starting amounts. Fills, virtual balances and receipts remain simulated.

The learner can select an unchanged fill or a teaching scenario with 1% less output. The debrief explains what changed. Milestones include choosing to wait. A browser-local journal retains the latest 20 simulated receipts and can be downloaded as JSON. These milestones have no monetary rewards.

Lessons retain answer history separately from earlier completed-skill storage. A wrong answer flags that skill for another example, and a correct answer clears the review flag. Ownership and exit lessons have alternate questions. Fee review uses a changed amount or a newly requested live quote. Existing completed skills remain readable.

## Real-money adapter

`/api/trade/[action]` implements device authentication, account provisioning, wallet/balance reads, signed order review, explicit execution, status reconciliation and receipts. It is disabled by default. No live order was placed during implementation. Unit tests exercise the adapter against mocked Gateway and Redis responses, including an execute timeout.

The device creates a non-extractable P-256 signer in IndexedDB. The private signer never goes to the server. A signed random challenge establishes an encrypted HttpOnly session. The public key determines a stable Gateway external reference, and reconnecting the same browser key recovers that user. Every account, order and balance request uses this authenticated user's ID, never the shared quote-preview development user. The signed-in identity is the device, without an email account or cross-device recovery.

Before any funded release, decide on a recoverable signer architecture with True Markets. Clearing browser storage, a changed site origin, a lost device, or browser data loss can destroy this prototype's signing access. Checking a recovery acknowledgement does not implement recovery. Keep the funded demo private until that decision and a security review are complete. Next.js and its ESLint configuration were updated to 16.4.6 to address the reported framework advisories. The production dependency audit reports zero vulnerabilities.

Live order preparation supports DeFi spot stock listings on Solana and Base settled in USDC, with funds already available on the selected chain. It forces the DeFi venue because some CeFi create-order calls can submit immediately. No transfers, funding bridges, limit orders, leverage, withdrawal or cash-out are implemented. The UI displays the destination wallet and exact selected funding network.

Order preparation checks current restriction rules, balance and the owner's buy notional cap, default 5 USDC. Sells are limited by the user's available holding and can exit a position whose value grew above that cap. It requires complete provider quote terms, checks payload digests and rejects a prepared quote with more than 1% less output than its preview. The user sees the updated signing terms and approves signing and submission separately. This review check is not a guarantee about the final fill.

Country restrictions are read from Gateway. Vercel deployments use its trusted edge country header. Local tests require an owner-configured actual country in `TM_LOCAL_COUNTRY`. Unknown countries fail closed. A deployed server's location is not used as the user's location, and provider-side restrictions still apply.

Redis stores each intent and a per-user active order. Atomic reservations serialize order preparation. Durable submission markers prevent repeat execute calls, including after a timeout. An uncertain execute is reconciled by reading the same provider order instead of executing again. Markers and records do not auto-expire, so pending operations cannot be accidentally forgotten. Unsigned orders can be discarded. The execution debrief uses provider-reported status, quantity, average price, fees and transaction hash, with no claim that unreported data is known.

If a process dies during creation, the stored `creating` record remains visible. Since this path forces unsigned DeFi orders, the user can discard it without submitting it. Redis must use durable persistence and a no-eviction policy. Losing order records or modifying claims can break retry protections. Operational recovery and monitoring still need a funded private test before release.

## Owner setup

1. Create a durable Upstash Redis database. Set `TM_REDIS_REST_URL` and `TM_REDIS_REST_TOKEN` as sensitive server variables. The implementation uses its documented HTTP command interface. No database or paid service was created automatically.
2. Configure `TM_SESSION_KEY` with a persistent 32-byte hex secret. A local value has been generated in the ignored `.env.local`. Configure a server value on Vercel and keep it backed up. Preserve the organization key configuration from `gateway-quotes.md`.
3. Set `TM_APP_ORIGIN` to the exact app origin. Local configuration uses `http://localhost:3001`. Changing the deployed origin creates a separate browser signer store. Plan migration before funding a new domain.
4. Review country eligibility, signer recovery and the live trading implementation. Set `TM_DEVICE_RECOVERY_REVIEWED=true` only after that review, and enable `TM_ENABLE_LIVE_TRADING=true` only for an eligible private demo. The default buy notional cap is 5 USDC. This is not a cumulative daily spending limit.
5. Connect a device to create its own user, then manually fund its wallet with a small amount of USDC on the selected network. The existing script-created development wallet is separate. Funding and real trade confirmation are owner/user actions.
6. Perform one small eligible buy and a sell, verify the provider's transaction record, and test status recovery. No live execution is verified until this funded test succeeds. Redeploy the existing Vercel project to publish the new code and server variables.

## Routes

All responses use `Cache-Control: no-store`. Mutation requests require an exact configured Origin. New account enrollment, quotes, preparation and execution require live readiness. Existing authenticated users can still read status, discard unsigned trades or disconnect when the live switch is off. User sessions last one hour. Quotes do not imply country eligibility.

| Route | Purpose |
| --- | --- |
| `GET /api/trade/status` | Public readiness reasons, without secrets |
| `GET /api/trade/challenge` | Short-lived device login challenge |
| `POST /api/trade/connect` | Verify proof of device-key possession and provision/recover user |
| `GET /api/trade/account` | Session-scoped wallets, balances and active intent |
| `POST /api/trade/quote` | Quote scoped to the connected device user |
| `POST /api/trade/prepare` | Reserve intent and obtain unsigned transactions after real-trade review |
| `POST /api/trade/execute` | Verify matching device stamps, claim one submission and execute after explicit confirmation |
| `GET /api/trade/order?id=…` | Read provider status and actual execution data for a stored user-owned intent |
| `POST /api/trade/abandon` | Discard an unsigned intent, serialized against submission |
| `POST /api/trade/disconnect` | Clear the current device session |

The public demo quote endpoint `/api/quotes` also supports a sell preview with `{ assetId, amount, side: "sell" }`, where `amount` is a token quantity. Its `total` field is net proceeds after fees. Existing buy callers keep their original contract.

Official references are [Gateway wallet control](https://docs.truemarkets.co/gateway/wallet-control/), [requests and signing](https://docs.truemarkets.co/gateway/requests-and-signing/), [order flow](https://docs.truemarkets.co/gateway/place-orders/), [launch checks](https://docs.truemarkets.co/gateway/go-live/), and [Upstash REST](https://upstash.com/docs/redis/features/restapi).
