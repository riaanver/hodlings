# Hodlings

Discover familiar brands. Understand the trade. Build investing confidence.

[Live demo](https://hodlings.vercel.app) · [Guided trade journey](https://hodlings.vercel.app/trade) · [Lessons](https://hodlings.vercel.app/practice) · [Project credits](docs/credits.md)

Hodlings helps beginner investors connect brands they recognize with tokenized stock listings, understand the costs, and practice the steps from buying to selling. True Markets Gateway supplies the live catalog and quote previews. Learning progress and mistakes shape suggested exercises.

## Walk through the demo

1. Type `I use Apple products and watch Netflix` on the homepage and explore the matched listings.
2. Open **Trade journey**, search for `AAPLC`, and select the Apple listing on Base.
3. Preview a practice buy. Review the quantity, fee and total debit from the live Gateway response.
4. Choose a teaching scenario, review the confirmation, and record a simulated buy using the virtual wallet.
5. Preview and confirm a simulated sale. Compare its preview and fill, then review the USDC proceeds and journal.
6. Open **Your lessons**, choose a goal, and answer its knowledge check. An incorrect answer flags the skill for a different example on the next visit.

The virtual wallet begins with 100 virtual USDC. The journal also recognizes a deliberate decision to wait. All fills, balances and receipts in practice mode are simulated, including when based on a live quote. Teaching scenarios illustrate possible differences between a preview and a fill.

## Gateway integration

The server fetches current listings from `GET /v1/gateway/assets` and obtains authenticated buy and sell previews through `POST /v1/gateway/quotes`. Quotes expose the amount, token quantity, price, fee and total debit or net proceeds. The application preserves decimal precision for calculations, displays rounded values and requests fresh previews before practice confirmation.

The prototype also contains device-specific Gateway user provisioning, balance reads, device signing, durable order submission claims, status reconciliation and provider execution debriefs. **Real-money execution is disabled in the public demo.** Enabling it requires storage, eligibility and recovery setup followed by a funded end-to-end test. The live adapter has been tested with mocked provider responses, including an uncertain execute response and duplicate-submission protection.

See [quote integration](docs/gateway-quotes.md) and [trade journey setup](docs/trade-journey.md) for implementation details and remaining requirements.

## Optional features

- Gmail connection lets users authorize receipt discovery and review brands before adding them to a search. Google authorization on the deployed app has been reported working by the owner. A Google OAuth app in testing is limited to its configured test users.
- Voice input uses browser speech recognition and depends on browser support and permission.
- xAI matching and ElevenLabs spoken summaries are optional integrations. The deployed walkthrough was verified using curated brand matching, and spoken summaries were unconfigured during verification.

## Run locally

Node.js 24 is recommended for the test runner used in this checkout. In PowerShell, start from a fresh clone.

```powershell
git clone https://github.com/riaanver/hodlings.git
cd hodlings
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Open [localhost:3000](http://localhost:3000). Configure the server variables in `.env.local` using `.env.example` and the integration guides. Keep private keys outside the repository. For Vercel, configure `TM_ORG_KEY_JSON` and `TM_USER_ID` as server environment variables and retain `TM_ENABLE_LIVE_TRADING=false` for the learning demo.

```powershell
node --experimental-strip-types --test tests/*.test.mjs
npx tsc --noEmit
npm run build
```

The implementation passed 35 automated tests and a production build. On this Windows workspace, using `$env:CIRCLE_NODE_TOTAL='2'` before the build limited page generation to one worker and avoided intermittent folder-creation errors. The production dependency audit reported zero vulnerabilities after upgrading Next.js to 16.4.6.

## Origins and contributions

Hodlings began as a team-built hackathon prototype in [evu725/holdings](https://github.com/evu725/holdings). This repository preserves that shared history and credits Emily Vu, Shivam Singh and the other recorded contributors. This continuation adds goal-based lessons, progress and mistake-based exercise suggestions, live Gateway quote explanations, the simulated trade journey, teaching debriefs and the gated trading adapter. Codex assisted with implementation, testing and documentation.

The shared baseline and scope of this continuation are documented in [Project origins and contributions](docs/credits.md). Upstream historical-price practice features are separate from this continuation.
