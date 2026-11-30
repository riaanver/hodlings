# Project origins and contributions

Hodlings originated as a collaborative hackathon project in [evu725/holdings](https://github.com/evu725/holdings). The shared foundation includes the initial application structure, frontend, brand discovery, voice integration, Gmail personalization and saved discoveries, developed across the team's contributions.

The repository history credits Emily Vu, Shivam Singh, R. Verma and the contributor alias riaanver. These are the author names recorded in Git. The preserved commit history provides the source record for individual changes.

## Guided investing continuation

This branch records the continuation developed by the submitter with Codex assistance. Its additions include goal-based lessons, progress and mistake-based exercise suggestions, authenticated Gateway quote previews, a virtual-wallet buy-and-sell journey, preview-versus-fill teaching scenarios, a downloadable learning journal and a disabled-by-default device-signed trading adapter.

The continuation uses the shared baseline at commit `3dfcd8f`. Emily Vu's later upstream work includes a historical-price practice portfolio, charts, Wikidata lookups and further frontend changes. Those changes remain in the original repository and are separate from the work currently presented on this branch.

The submitter should describe this submission as a continuation of a team-built prototype and identify the specific additions demonstrated. Team reuse agreements and competition eligibility remain matters to confirm with the contributors and organizers.

## Tools and services

Codex assisted with implementation, explanations, testing and documentation. The application uses Next.js, React, TypeScript and Tailwind CSS, alongside True Markets Gateway, ElevenLabs, xAI and optional Google Gmail integration. Applicable dependency licenses and service terms govern their use. The live trading adapter supports durable order storage through Upstash Redis once configured.

## Demonstrated status

The continuation is deployed at [hodlings.vercel.app](https://hodlings.vercel.app). Discovery, live quote previews and a complete simulated buy-and-sell journey have been verified on that deployment. Adaptive exercises have been verified locally, and the owner reported successful Google Gmail authorization on the deployment. Real-money execution remains gated and requires a funded end-to-end test. xAI matching and ElevenLabs spoken summaries are optional, and were not used in the verified public walkthrough.
