# Mental Altitude Suite — Stripe License Worker

Lightweight Cloudflare Worker (runs on Cloudflare's free tier) that verifies live Stripe Checkout sessions, issues unique license keys (`MA-PRO-XXXX-XXXX` / `MA-CMD-XXXX-XXXX`), validates keys for `mentalaltitudeconsulting.com`, and revokes keys automatically when a Stripe subscription is canceled.

## 4-Step Deployment

1. **Create the KV namespace** (inside `stripe-license-worker/`):
   ```bash
   npx wrangler kv namespace create LICENSES
   ```
   Copy the returned `id` into `wrangler.toml` (replacing `REPLACE_WITH_YOUR_KV_NAMESPACE_ID`).

2. **Add your Stripe secrets**:
   ```bash
   npx wrangler secret put STRIPE_SECRET_KEY
   npx wrangler secret put STRIPE_WEBHOOK_SECRET
   ```
   * `STRIPE_SECRET_KEY`: Your Stripe live secret key (`sk_live_...` from Stripe Dashboard -> Developers -> API keys).
   * `STRIPE_WEBHOOK_SECRET`: Create a webhook endpoint in Stripe Dashboard -> Developers -> Webhooks pointing to:
     `https://mental-altitude-licenses.stephenlagerberg.workers.dev/webhook`
     Subscribe to events:
     * `checkout.session.completed`
     * `customer.subscription.updated`
     * `customer.subscription.deleted`
     Then paste its Signing Secret (`whsec_...`).

3. **Deploy the Worker**:
   ```bash
   npx wrangler deploy
   ```

4. **Confirm the Worker URL**:
   If your deployed workers.dev URL differs from `https://mental-altitude-licenses.stephenlagerberg.workers.dev`, update `LICENSE_API_URL` at the top of `../suite.js`.
