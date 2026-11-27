# Mental Altitude Suite — Stripe License Worker

Lightweight Cloudflare Worker (Cloudflare free tier) that verifies live Stripe Checkout sessions, issues unique license keys (`MA-PRO-XXXX-XXXX` / `MA-CMD-XXXX-XXXX`), validates keys for `mentalaltitudeconsulting.com`, automatically emails keys via Resend (when `RESEND_API_KEY` is configured), and revokes keys automatically when a Stripe subscription is canceled.

## Current Live Configuration

* **Worker URL:** `https://mental-altitude-licenses.stephenlagerberg.workers.dev`
* **KV Namespace (`LICENSES`):** `MENTAL_ALTITUDE_LICENSES` (`bb0a352c40f44205957251a7217a58fb`)
* **Stripe Webhook Endpoint:** `we_1UgVbIRsuS46H5rgWenGiIEM`
* **Active Secrets:** `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`

## Optional: Enable Automated License Key Emails (Resend Free Tier — 3,000 emails/mo)

1. Sign up free at [resend.com](https://resend.com/) and verify `mentalaltitudeconsulting.com` under **Domains** (adds SPF/DKIM DNS records at your domain registrar).
2. Create an API key in Resend (**API Keys → Create API Key** with Sending access).
3. In **Cloudflare Dashboard → Workers & Pages → `mental-altitude-licenses` → Settings → Variables and Secrets**, add a **Secret**:
   * **Variable name:** `RESEND_API_KEY`
   * **Value:** your Resend key (`re_...`)
4. Save & Deploy. Every new subscriber will automatically receive a branded email from `drlagerberg@mentalaltitudeconsulting.com` with their license key and billing portal link.
