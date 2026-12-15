# Card payments (Paddle)

Cards are the main checkout on the website, in the cart and in the subscribe window. CliQ, arranged on WhatsApp and approved by hand in Studio → Payments, is offered next to them while a WhatsApp number is set there; each works without the other. Card payments are one-time payments in US dollars (Paddle has no JOD): dinar prices are converted at the peg, 0.709 JD to the dollar, in `src/commerce/cardPrice.js`. Nothing renews. The Android app never shows them: it sells through Google Play.

Prices come from the site, not from Paddle's catalog, so there are no Paddle price IDs in the code.

The server settings decide which Paddle account is used: `PADDLE_ENV` is `live` or `sandbox`, and the key and token must belong to the same one. Without all four settings, cards are off. **The sandbox never runs while `NODE_ENV=production`**: its test cards are public, so it would give courses away.

## How it works

1. `POST /api/paddle/checkout` prices the cart or plan and opens a Paddle transaction. The row in `paddle_payments` is `open`; nothing is unlocked.
2. Paddle's window takes the payment.
3. Paddle calls `POST /api/paddle/webhook`. The live site first checks that the request comes from one of Paddle's addresses (read from `https://api.paddle.com/ips`, refreshed hourly, `server/lib/paddleIps.js`). After checking the signature, `transaction.completed` creates a paid order (courses) or starts the plan.
4. An approved refund or a chargeback takes the access back. Refunding one whole course of an order takes back that course. A partial refund keeps the access until the refunds add up to the full price.

A payment marked "Needs a look" in Studio → Payments was paid but did not match (a different amount, or a deleted account): check it in Paddle and refund it or grant access by hand. A chargeback that is later reversed is not restored by itself either.

## Set up the sandbox (sandbox-vendors.paddle.com)

1. **Checkout → Checkout settings → Default payment link**: set `https://localhost:5173` (the API accepts only https). The site opens checkout in its own window and never uses this link, but without it Paddle refuses every checkout.
2. **Developer tools → Authentication**: create an API key with *Transactions: write*, and a client-side token.
3. **Developer tools → Notifications**: add a webhook destination `https://YOUR-TUNNEL/api/paddle/webhook` with the events `transaction.completed`, `adjustment.created` and `adjustment.updated`. Paddle cannot reach localhost, so run a tunnel to port 3001, for example `cloudflared tunnel --url http://localhost:3001`. Copy the destination's secret key. The tunnel must answer within 5 seconds, and its address changes each time: update the destination when it does, or paid test orders will not unlock.
4. Put the four `PADDLE_*` settings from `.env.example` in `.env` and restart the server.

Test card: 4242 4242 4242 4242, any future date, CVC 100. Refund from the transaction's page in Paddle; the sandbox approves refunds every ten minutes.

## Go live

Until the settings in step 5 are on Azure, the site sells by CliQ only.

1. In vendors.paddle.com: finish verification, and get `chessarenas.games` approved under **My account → Settings → Website approval**.
2. **Checkout → Checkout settings → Default payment link**: an address on the approved domain, for example `https://chessarenas.games/pricing`.
3. Create a live API key (*Transactions: write*) and a live client-side token (`live_...`).
4. Add the webhook destination `https://chessarenas.games/api/paddle/webhook` with the events `transaction.completed`, `adjustment.created` and `adjustment.updated`, and copy its secret.
5. In Azure → Web App → Environment variables, set `PADDLE_ENV=live`, `PADDLE_API_KEY`, `PADDLE_CLIENT_TOKEN` and `PADDLE_WEBHOOK_SECRET`. `TRUST_PROXY` must be `true`, or every webhook is refused because Azure's own address is seen. To turn cards off, remove `PADDLE_ENV`.
6. Buy something with a real card, check that it unlocks, then refund it and check that the access ends.

Paddle Retain gets the buyer's Paddle customer ID (`pwCustomer`) from their second checkout on. It recovers failed renewals, so it has nothing to do while nothing renews.
