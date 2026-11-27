# Stripe Embedded Checkout Integration — TODO & Reference

This file is the single source of truth for completing and maintaining the **Stripe Embedded Form (`ui_mode: "form"`)** integration for **Mental Altitude Consulting LLC**.

---

## Values to Replace

The following value is a placeholder and must be updated before the embedded form activates in the browser. *(Until it is replaced, the Checkout modal automatically falls back to your live hosted Stripe Payment Links so payments continue working without interruption.)*

**Files containing placeholders:**
- [suite.js](suite.js)

| Field | Current Value | What to Set |
|-------|---------------|-------------|
| `STRIPE_PUBLISHABLE_KEY` | `pk_live_REPLACE_WITH_YOUR_PUBLISHABLE_KEY` | Your live Stripe Publishable Key (`pk_live_...`) from [Stripe Dashboard → Developers → API keys](https://dashboard.stripe.com/apikeys) (or `pk_test_...` while testing in Test Mode). |

> **Important API Key Permission Check (`STRIPE_SECRET_KEY` on Cloudflare):**
> Your Cloudflare Worker (`mental-altitude-licenses`) already has `STRIPE_SECRET_KEY` configured. If you created a **Restricted Key (`rk_live_...`)** with only *Read* access to Checkout Sessions, update it (or create a new restricted key) with **Write** access to **Checkout Sessions** so `POST /api/create-checkout-session` can create embedded Checkout Sessions.

---

## Configured Parameters

These parameters were configured in Stripe Checkout Studio (`fixed_by_ui`) and are already set on `POST /api/create-checkout-session`, alongside your live Stripe Price IDs and `mode` mappings.

**Files containing these parameters:**
- [stripe-license-worker/src/index.js](stripe-license-worker/src/index.js)
- [index.html](index.html)
- [suite.js](suite.js)

| Parameter | Value | Notes |
|-----------|-------|-------|
| Stripe API Version | `2026-03-25.dahlia` | Sent via `Stripe-Version` header on Worker Stripe API calls |
| `ui_mode` | `"form"` | Embedded Checkout Form (Dahlia SDK: `https://js.stripe.com/dahlia/stripe.js`) |
| `billing_address_collection` | `"auto"` | Configured via Checkout Studio |
| `phone_number_collection` | `{ "enabled": false }` | Configured via Checkout Studio |
| `automatic_tax` | `{ "enabled": false }` | Configured via Checkout Studio *(change to `true` in `stripe-license-worker/src/index.js` if you want Texas sales tax collected on the embedded form as well)* |
| `payment_method_collection` | `"always"` | Sent **only** when `mode === "subscription"` |
| `submit_type` | `"auto"` | Configured via Checkout Studio |
| `integration_identifier` | `"custom_embedded_web_0001"` | Configured via Checkout Studio |
| `mode` & `line_items[].price` (`pro_monthly`) | `"subscription"` / `price_1UgVScRsuS46H5rgf9ec5G9K` | Altitude Pro Monthly ($29/mo) |
| `mode` & `line_items[].price` (`pro_annual`) | `"subscription"` / `price_1UgVSiRsuS46H5rg5AsZwkJu` | Altitude Pro Annual ($276/yr) |
| `mode` & `line_items[].price` (`command_monthly`) | `"subscription"` / `price_1UgVSpRsuS46H5rgqTXalrBb` | Command Center Monthly ($199/mo) |
| `mode` & `line_items[].price` (`command_annual`) | `"subscription"` / `price_1UgVSvRsuS46H5rgRFotCJJG` | Command Center Annual ($1,908/yr) |
| `mode` & `line_items[].price` (`consult_60min`) | `"payment"` / `price_1UgWc6RsuS46H5rgxzD4e39e` | 60-Minute Executive Performance Consultation ($350) |

---

## Setup and Next Steps

### 1. Environment Variables & API Keys
* **Client (`suite.js`):** Replace `STRIPE_PUBLISHABLE_KEY` with your real `pk_live_...` key (publishable keys are safe in client-side JS; never put `sk_live_...` or `rk_live_...` in frontend files).
* **Server (`mental-altitude-licenses` Cloudflare Worker Secrets):**
  * `STRIPE_SECRET_KEY` — Already saved; confirm it has **Checkout Sessions: Write** permission.
  * `STRIPE_WEBHOOK_SECRET` — Already saved (`we_1UgVbIRsuS46H5rgWenGiIEM`).
  * `RESEND_API_KEY` *(optional)* — Add from [resend.com](https://resend.com/) to automatically email license keys from `drlagerberg@mentalaltitudeconsulting.com`.
* **Dependencies:** Zero npm build step required. Stripe.js is loaded directly from `https://js.stripe.com/dahlia/stripe.js` in `index.html` per PCI requirements, and the Cloudflare Worker uses native `fetch` with `Stripe-Version: 2026-03-25.dahlia`.

### 2. Project Structure
* [index.html](index.html) — Loads `https://js.stripe.com/dahlia/stripe.js` in `<head>` and provides the `<div id="checkout-form"></div>` mount point inside `#modal-checkout`.
* [suite.js](suite.js) — Initializes `Stripe(STRIPE_PUBLISHABLE_KEY)`, fetches `client_secret` from `POST /api/create-checkout-session`, mounts the Dahlia embedded form with your Checkout Studio appearance theme, handles `form.on('confirm', ...)`, and falls back gracefully to hosted Payment Links if the publishable key is not yet set.
* [stripe-license-worker/src/index.js](stripe-license-worker/src/index.js) — Cloudflare Worker handling `POST /api/create-checkout-session`, `GET /claim`, `POST /validate`, and `POST /webhook`.
* [STRIPE_INTEGRATION_TODO.md](STRIPE_INTEGRATION_TODO.md) — This setup & maintenance guide.

### 3. How the Integration Works
1. A visitor clicks **Subscribe to Altitude Pro** or **Subscribe to Command Center**.
2. `suite.js` opens `#modal-checkout` and sends `POST https://mental-altitude-licenses.stephenlagerberg.workers.dev/api/create-checkout-session` with `{ planKey }`.
3. The Cloudflare Worker creates a Stripe Checkout Session (`ui_mode: "form"`, API version `2026-03-25.dahlia`) and returns `{ client_secret }`.
4. `suite.js` calls `stripe.initCheckoutFormSdk({ clientSecret, appearance })`, mounts the embedded form inside `#checkout-form`, and confirms payment via `loadActionsResult.actions.confirm({ formConfirmEvent })`.
5. On completion, Stripe redirects to `return_url` (`https://mentalaltitudeconsulting.com/?checkout_session_id={CHECKOUT_SESSION_ID}#workspace`), which calls `GET /claim` to issue and store the `MA-PRO-...` / `MA-CMD-...` license key in Cloudflare KV and unlock the workspace immediately.
6. Stripe sends `checkout.session.completed`, `customer.subscription.updated`, and `customer.subscription.deleted` events to `POST /webhook` to keep KV license status synced.

### 4. Testing Credit Card Numbers & Test Mode
When testing in **Stripe Test Mode / Sandbox** (using `pk_test_...` and `sk_test_...` with Test Mode Price IDs):
* **Successful payment:** `4242 4242 4242 4242` (any future expiry, any 3-digit CVC, any 5-digit ZIP)
* **3D Secure authentication required:** `4000 0027 6000 3184`
* **Generic decline:** `4000 0000 0000 0002`
* **Insufficient funds:** `4000 0000 0000 9995`

Never use test card numbers in Live Mode. To test Live Mode for $0, use a single-use 100%-off Stripe Promotion Code.

### 5. Next Steps
* Replace `STRIPE_PUBLISHABLE_KEY` in [suite.js](suite.js) and push to `main`.
* Confirm `STRIPE_SECRET_KEY` on the `mental-altitude-licenses` Cloudflare Worker has **Checkout Sessions: Write** permission.
* Update products or pricing in `PLAN_CATALOG` inside [stripe-license-worker/src/index.js](stripe-license-worker/src/index.js) if you add new tiers or consultations.
* Monitor subscriptions, invoices, and payouts in the Stripe Dashboard, and track active license records in the `MENTAL_ALTITUDE_LICENSES` Cloudflare KV namespace.

### Resources
* Stripe Support: https://support.stripe.com
* Stripe MCP & Developer Docs: https://docs.stripe.com/mcp
