# Card payments (Polar)

Cards are the main checkout on the website, in the cart and in the subscribe window. CliQ, arranged on WhatsApp and approved by hand in Studio → Payments, is offered next to them while a WhatsApp number is set there; each works without the other. Card payments are one-time payments in US dollars: dinar prices are converted at the peg, 0.709 JD to the dollar, in `src/commerce/cardPrice.js`. Nothing renews. The Android app never shows them: it sells through Google Play.

Polar is the merchant of record: it takes the card, handles the taxes and pays the site. Everything is sold as one of two "pay what you want" products (courses, and Pro/Premium), and the server sets the price of each checkout, so the site's prices are the only price list. Discount codes are off on Polar's page; the site's own promo codes are applied before the checkout opens.

Without all five settings in `.env.example`, cards are off. **The sandbox never runs while `NODE_ENV=production`**: its test card is public, so it would give courses away.

## How it works

1. `POST /api/card/checkout` prices the cart or plan and opens a Polar checkout. The row in `card_payments` is `open`; nothing is unlocked.
2. The buyer pays on Polar's page and returns to `/cart` or `/pricing`, which waits for step 3.
3. Polar calls `POST /api/card/webhook`. After checking the signature (Standard Webhooks), `order.paid` creates a paid order (courses) or starts the plan. The order is matched to our row by its checkout id, and its price before tax must reach what was quoted; otherwise the row is marked "Needs a look".
4. A full refund (`order.refunded`), or a dispute that is lost (`dispute.updated` with status `lost`), takes the access back. A partial refund keeps it.

A payment marked "Needs a look" in Studio → Payments was paid but did not match (a different amount, or a deleted account): check it in Polar and refund it or grant access by hand.

## Set up

1. In Polar, install the CLI (`npm i -g @polar-sh/cli`), run `polar auth login`, then `polar auth token --scope checkouts:write --scope products:write --scope webhooks:write --scope orders:read --scope organizations:read` (add `--help` if the names differ). Keep the token to yourself.
2. Run `node scripts/polar-setup.mjs`. It asks for the token without showing it, creates the two products and the webhook (`order.paid`, `order.refunded`, `dispute.updated`), and saves the settings: to `.env` for the sandbox, to Azure for production.
3. In Polar → Settings → Payments, check "Default tax behavior". The site compares the price before tax, so either choice works.
4. Sandbox test card: 4242 4242 4242 4242, any future expiry, any CVC, with an email on a real domain.

For a sandbox test on your own computer Polar needs a public address for the webhook, so run a tunnel to port 3001, for example `cloudflared tunnel --url http://localhost:3001`, and give the script that address.

## Go live

Until the production settings are on Azure, the site sells by CliQ only.

1. Finish Polar's organization review.
2. Run `node scripts/polar-setup.mjs` with a production token, and answer `yes` when it asks to turn cards on.
3. Buy something with a real card, check that it unlocks, then refund it in Polar and check that the access ends.

To turn cards off, remove `POLAR_ENVIRONMENT` in Azure → Web App → Environment variables.
