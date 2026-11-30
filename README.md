# Hodlings guided investing continuation

Hodlings began as a team-built hackathon prototype for discovering investments through familiar brands. This branch extends that foundation with goal-based lessons, live True Markets Gateway quote previews, a complete simulated buy-and-sell journey, execution debriefs and a browser-local learning journal.

The shared foundation and contributors are credited in [Project origins and contributions](docs/credits.md). The original team repository is [evu725/holdings](https://github.com/evu725/holdings).

Live quote previews work with configured Gateway access. Real-money trading is gated pending durable storage, eligibility and recovery setup, followed by a funded end-to-end test. See [the quote integration guide](docs/gateway-quotes.md) and [the trade journey guide](docs/trade-journey.md).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
