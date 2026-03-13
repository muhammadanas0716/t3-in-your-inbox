# t3-in-your-inbox

Astro frontend with a Convex backend that:

- stores subscriber emails (with confirmation flow),
- sends a confirmation email on signup; clicking the link confirms and delivers the latest digest,
- watches Theo Browne's YouTube channel,
- grabs a transcript for new uploads,
- summarizes it with GPT-5 mini,
- calls out the sponsor and sponsor link,
- adds a `Theo's jokes` section when there are jokes,
- ends every email with `Cya nerds.`,
- sends the digest through Resend.

## Stack

- Astro
- Convex
- OpenAI `gpt-5-mini`
- Resend
- `youtube-transcript`

## Environment

Copy `.env.example` to `.env.local` and fill in:

- `PUBLIC_CONVEX_URL`
- `CONVEX_URL` (local Convex writes this automatically)
- `CONVEX_DEPLOYMENT`
- `OPENAI_API_KEY`
- `RESEND_API_KEY`
- `RESEND_FROM_EMAIL` (defaults to `hello@payping.space` in code right now)
- `THEO_CHANNEL_ID` (optional, defaults to Theo's current channel id)
- `SITE_ORIGIN` (Convex dashboard: site URL for redirect after confirm, e.g. `https://yoursite.vercel.app`)
- In Convex dashboard, also set `RESEND_API_KEY` and `RESEND_FROM_EMAIL` for the confirm flow

## Local setup

```bash
npm install
npx convex dev
npm run dev
```

In another shell, seed the five sample transcript files that already exist one directory up:

```bash
npm run seed:samples
```

The seed script reads `../transcripts/*.txt`, runs them through the same Convex workflow, and stores the results as sample digests.

## Convex workflow

- `convex/subscribers.ts` stores signups and confirmation tokens.
- `convex/confirm.ts` sends the latest digest when a subscriber confirms.
- `convex/http.ts` exposes `/confirm` for the confirmation link.
- `convex/theoWorkflow.ts` polls Theo's channel, fetches transcripts, summarizes them, and sends email.
- `convex/crons.ts` runs the poll every hour.
- `convex/digests.ts` stores digests and delivery history so emails are not resent.
