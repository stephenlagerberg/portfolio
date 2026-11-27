# Mental Altitude Suite — Stripe License Worker

Lightweight Cloudflare Worker (runs on Cloudflare's free tier) that verifies live Stripe Checkout sessions, issues unique license keys (`MA-PRO-XXXX-XXXX` / `MA-CMD-XXXX-XXXX`), validates keys for `mentalaltitudeconsulting.com`, and revokes keys automatically when a Stripe subscription is canceled.

## Current Live Configuration

* **Worker URL:** `https://mental-altitude-licenses.stephenlagerberg.workers.dev`
* **KV Namespace (`LICENSES`):** `MENTAL_ALTITUDE_LICENSES` (`bb0a352c40f44205957251a7217a58fb`)
* **Stripe Webhook Endpoint:** `we_1UgVbIRsuS46H5rgWenGiIEM` (`STRIPE_WEBHOOK_SECRET` already stored in Worker secrets)

## Final Step: Add `STRIPE_SECRET_KEY`

1. In Stripe Dashboard -> **Developers -> API keys**, create a **Restricted key** (recommended) with **Read** access to **Checkout Sessions** (or copy your live Secret key `sk_live_...`).
2. In Cloudflare Dashboard -> **Workers & Pages -> `mental-altitude-licenses` -> Settings -> Variables and Secrets**, click **Add** -> choose **Secret**:
   * **Variable name:** `STRIPE_SECRET_KEY`
   * **Value:** your Stripe key (`rk_live_...` or `sk_live_...`)
3. Click **Deploy / Save**. Paid Stripe Checkout sessions will now automatically issue and validate `MA-PRO-XXXX-XXXX` / `MA-CMD-XXXX-XXXX` keys.
