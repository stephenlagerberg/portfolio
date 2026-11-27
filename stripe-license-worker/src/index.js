/**
 * Mental Altitude Suite — Stripe Checkout & License Key Worker
 * Endpoints:
 *   POST /api/create-checkout-session  -> Create Embedded Form Checkout Session (ui_mode: "form")
 *   GET  /claim?session_id=cs_...      -> Verify paid Checkout Session, issue license key & email buyer
 *   POST /validate { key }             -> Verify active license key from KV
 *   POST /webhook                      -> Handle Stripe checkout & subscription lifecycle events
 */

const ALLOWED_ORIGINS = new Set([
  'https://mentalaltitudeconsulting.com',
  'https://www.mentalaltitudeconsulting.com',
  'https://stephenlagerberg.github.io',
  'http://127.0.0.1:8765',
  'http://localhost:8765'
]);

const STRIPE_API_VERSION = '2026-03-25.dahlia';

const PLAN_CATALOG = {
  pro_monthly: {
    price: 'price_1UgVScRsuS46H5rgf9ec5G9K',
    mode: 'subscription',
    tier: 'pro',
    returnUrl: 'https://mentalaltitudeconsulting.com/?checkout_session_id={CHECKOUT_SESSION_ID}#workspace'
  },
  pro_annual: {
    price: 'price_1UgVSiRsuS46H5rg5AsZwkJu',
    mode: 'subscription',
    tier: 'pro',
    returnUrl: 'https://mentalaltitudeconsulting.com/?checkout_session_id={CHECKOUT_SESSION_ID}#workspace'
  },
  command_monthly: {
    price: 'price_1UgVSpRsuS46H5rgqTXalrBb',
    mode: 'subscription',
    tier: 'command',
    returnUrl: 'https://mentalaltitudeconsulting.com/?checkout_session_id={CHECKOUT_SESSION_ID}#workspace'
  },
  command_annual: {
    price: 'price_1UgVSvRsuS46H5rgRFotCJJG',
    mode: 'subscription',
    tier: 'command',
    returnUrl: 'https://mentalaltitudeconsulting.com/?checkout_session_id={CHECKOUT_SESSION_ID}#workspace'
  },
  consult_60min: {
    price: 'price_1UgWc6RsuS46H5rgxzD4e39e',
    mode: 'payment',
    tier: null,
    returnUrl: 'https://calendar.app.google/m8UoEP9JR7JeKnYy7'
  }
};

const PRICE_TO_TIER = {
  price_1UgVScRsuS46H5rgf9ec5G9K: 'pro',     // Altitude Pro Monthly
  price_1UgVSiRsuS46H5rg5AsZwkJu: 'pro',     // Altitude Pro Annual
  price_1UgVSpRsuS46H5rgqTXalrBb: 'command', // Command Center Monthly
  price_1UgVSvRsuS46H5rgRFotCJJG: 'command'  // Command Center Annual
};

const PORTAL_URL = 'https://billing.stripe.com/p/login/8x2eVfakdci6dvD4Qtc7u00';
const SUPPORT_EMAIL = 'drlagerberg@mentalaltitudeconsulting.com';

function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : 'https://mentalaltitudeconsulting.com';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin'
  };
}

function jsonResponse(data, status, request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(request)
    }
  });
}

function generateLicenseKey(tier) {
  const prefix = tier === 'command' ? 'MA-CMD' : 'MA-PRO';
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let raw = '';
  for (let i = 0; i < bytes.length; i++) {
    raw += alphabet[bytes[i] % alphabet.length];
  }
  return `${prefix}-${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
}

async function fetchStripe(path, secretKey, options) {
  const init = options || {};
  const headers = Object.assign(
    {
      Authorization: `Bearer ${secretKey}`,
      'Stripe-Version': STRIPE_API_VERSION
    },
    init.headers || {}
  );
  const res = await fetch(`https://api.stripe.com${path}`, {
    method: init.method || 'GET',
    headers,
    body: init.body
  });
  const body = await res.json();
  if (!res.ok) {
    throw new Error(body?.error?.message || `Stripe API error (${res.status})`);
  }
  return body;
}

function resolveTierFromSession(session) {
  if (session?.metadata?.suite_tier === 'command' || session?.metadata?.suite_tier === 'pro') {
    return session.metadata.suite_tier;
  }
  const items = session?.line_items?.data || [];
  for (const item of items) {
    const priceId = item?.price?.id;
    if (priceId && PRICE_TO_TIER[priceId]) {
      return PRICE_TO_TIER[priceId];
    }
  }
  return 'pro';
}

async function sendLicenseEmailIfConfigured(record, env) {
  if (!env.RESEND_API_KEY || !record.email || record.emailed) {
    return false;
  }
  const tierName = record.tier === 'command' ? 'Command Center (All 5 Apps)' : 'Altitude Pro (4 Individual Apps)';
  const fromAddress = env.LICENSE_FROM_EMAIL || `Mental Altitude Suite <${SUPPORT_EMAIL}>`;

  const html = `
    <div style="font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 560px; margin: 0 auto; background: #0B1120; color: #F1F5F9; padding: 32px; border-radius: 14px; border: 1px solid #1E293B;">
      <p style="font-size: 11px; letter-spacing: 1.5px; text-transform: uppercase; color: #38BDF8; font-weight: 700; margin: 0 0 8px;">Mental Altitude Consulting LLC</p>
      <h1 style="font-size: 22px; color: #FFFFFF; margin: 0 0 14px;">Your Mental Altitude Suite License Key</h1>
      <p style="font-size: 14px; color: #CBD5E1; line-height: 1.6; margin: 0 0 20px;">
        Thank you for subscribing to <strong>${tierName}</strong>. Save this license key so you can activate your suite on any browser or device:
      </p>
      <div style="background: #111827; border: 1px solid #38BDF8; border-radius: 10px; padding: 18px; text-align: center; margin-bottom: 22px;">
        <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #94A3B8; margin-bottom: 6px;">Active License Key</div>
        <div style="font-family: monospace; font-size: 22px; font-weight: 800; letter-spacing: 2px; color: #2DD4BF;">${record.key}</div>
      </div>
      <p style="margin: 0 0 22px; text-align: center;">
        <a href="https://mentalaltitudeconsulting.com/#workspace" style="display: inline-block; background: #38BDF8; color: #0B1120; font-weight: 700; font-size: 14px; text-decoration: none; padding: 12px 24px; border-radius: 8px;">Launch Mental Altitude Suite</a>
      </p>
      <p style="font-size: 12px; color: #94A3B8; line-height: 1.6; margin: 0 0 10px;">
        To activate on a new device, click <strong>License Key / Tier</strong> in the workspace header and enter the key above.
      </p>
      <p style="font-size: 12px; color: #94A3B8; line-height: 1.6; margin: 0;">
        Manage billing, invoices, or cancellation anytime via the <a href="${PORTAL_URL}" style="color: #38BDF8;">Stripe Customer Portal</a>. Questions? Reply to <a href="mailto:${SUPPORT_EMAIL}" style="color: #38BDF8;">${SUPPORT_EMAIL}</a>.
      </p>
    </div>
  `;

  const text = [
    'Mental Altitude Consulting LLC — Your Mental Altitude Suite License Key',
    '',
    `Plan: ${tierName}`,
    `License Key: ${record.key}`,
    '',
    'Launch Workspace: https://mentalaltitudeconsulting.com/#workspace',
    'To activate on another device, click "License Key / Tier" and enter your key.',
    '',
    `Manage Billing / Invoices: ${PORTAL_URL}`,
    `Support: ${SUPPORT_EMAIL}`
  ].join('\n');

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [record.email],
        bcc: [SUPPORT_EMAIL],
        reply_to: SUPPORT_EMAIL,
        subject: `Your Mental Altitude Suite License Key (${record.tier === 'command' ? 'Command Center' : 'Altitude Pro'})`,
        html,
        text
      })
    });
    if (res.ok) {
      record.emailed = true;
      record.emailedAt = new Date().toISOString();
      await env.LICENSES.put(`key:${record.key}`, JSON.stringify(record));
      return true;
    }
  } catch (e) {
    // Non-blocking: never prevent license provisioning if email provider fails
  }
  return false;
}

async function provisionLicenseForSession(session, env) {
  const sessionId = session.id;
  const existingKey = await env.LICENSES.get(`session:${sessionId}`);
  if (existingKey) {
    const recordRaw = await env.LICENSES.get(`key:${existingKey}`);
    if (recordRaw) {
      const existing = JSON.parse(recordRaw);
      await sendLicenseEmailIfConfigured(existing, env);
      return existing;
    }
  }

  const tier = resolveTierFromSession(session);
  const licenseKey = generateLicenseKey(tier);
  const subscriptionId = typeof session.subscription === 'string' ? session.subscription : session.subscription?.id || null;
  const record = {
    key: licenseKey,
    tier,
    active: true,
    emailed: false,
    email: session.customer_details?.email || session.customer_email || null,
    customerId: typeof session.customer === 'string' ? session.customer : session.customer?.id || null,
    subscriptionId,
    sessionId,
    createdAt: new Date().toISOString()
  };

  await env.LICENSES.put(`key:${licenseKey}`, JSON.stringify(record));
  await env.LICENSES.put(`session:${sessionId}`, licenseKey);
  if (subscriptionId) {
    await env.LICENSES.put(`sub:${subscriptionId}`, licenseKey);
  }
  await sendLicenseEmailIfConfigured(record, env);
  return record;
}

async function verifyStripeSignature(payload, sigHeader, secret) {
  if (!sigHeader || !secret) return false;
  const parts = Object.fromEntries(
    sigHeader.split(',').map((kv) => {
      const idx = kv.indexOf('=');
      return idx === -1 ? [kv, ''] : [kv.slice(0, idx), kv.slice(idx + 1)];
    })
  );
  const timestamp = parts.t;
  const signature = parts.v1;
  if (!timestamp || !signature) return false;

  const age = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
  if (!Number.isFinite(age) || age > 300) return false;

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signedPayload = `${timestamp}.${payload}`;
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signedPayload));
  const expected = Array.from(new Uint8Array(mac))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  }
  return diff === 0;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    const url = new URL(request.url);

    // 0) POST /api/create-checkout-session (Stripe Embedded Form — ui_mode: "form")
    if (request.method === 'POST' && url.pathname === '/api/create-checkout-session') {
      if (!env.STRIPE_SECRET_KEY) {
        return jsonResponse({ error: 'Server Stripe key is not configured.' }, 503, request);
      }
      try {
        let body = {};
        try {
          body = await request.json();
        } catch (e) {
          body = {};
        }

        const planKey = String(body.planKey || 'pro_annual');
        const plan = PLAN_CATALOG[planKey] || PLAN_CATALOG.pro_annual;

        const formParams = new URLSearchParams();
        // fixed_by_ui parameters from Stripe Checkout Studio
        formParams.set('ui_mode', 'form');
        formParams.set('billing_address_collection', 'auto');
        formParams.set('phone_number_collection[enabled]', 'false');
        formParams.set('automatic_tax[enabled]', 'false');
        formParams.set('submit_type', 'auto');
        formParams.set('integration_identifier', 'custom_embedded_web_0001');

        // Product mode & line_items
        formParams.set('mode', plan.mode);
        formParams.set('line_items[0][price]', plan.price);
        formParams.set('line_items[0][quantity]', '1');
        formParams.set('return_url', plan.returnUrl);

        // Rule 8: Only include payment_method_collection when mode is "subscription"
        if (plan.mode === 'subscription') {
          formParams.set('payment_method_collection', 'always');
          if (plan.tier) {
            formParams.set('metadata[suite_tier]', plan.tier);
            formParams.set('subscription_data[metadata][suite_tier]', plan.tier);
          }
        }

        const session = await fetchStripe('/v1/checkout/sessions', env.STRIPE_SECRET_KEY, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: formParams.toString()
        });

        return jsonResponse(
          {
            client_secret: session.client_secret,
            session_id: session.id
          },
          200,
          request
        );
      } catch (err) {
        return jsonResponse(
          { error: err.message || 'Unable to create Checkout Session.' },
          500,
          request
        );
      }
    }

    // 1) GET /claim?session_id=cs_...
    if (request.method === 'GET' && url.pathname === '/claim') {
      const sessionId = (url.searchParams.get('session_id') || '').trim();
      if (!sessionId || !sessionId.startsWith('cs_')) {
        return jsonResponse({ valid: false, error: 'Missing or invalid session_id.' }, 400, request);
      }
      if (!env.STRIPE_SECRET_KEY) {
        return jsonResponse({ valid: false, error: 'Server Stripe key is not configured yet.' }, 503, request);
      }
      try {
        const session = await fetchStripe(
          `/v1/checkout/sessions/${encodeURIComponent(sessionId)}?expand[]=line_items`,
          env.STRIPE_SECRET_KEY
        );
        const isPaid = session.payment_status === 'paid' || session.status === 'complete';
        if (!isPaid) {
          return jsonResponse({ valid: false, error: 'Checkout session is not paid yet.' }, 402, request);
        }
        const record = await provisionLicenseForSession(session, env);
        return jsonResponse(
          {
            valid: true,
            tier: record.tier,
            licenseKey: record.key,
            email: record.email,
            emailed: Boolean(record.emailed)
          },
          200,
          request
        );
      } catch (err) {
        return jsonResponse({ valid: false, error: err.message || 'Unable to verify checkout session.' }, 500, request);
      }
    }

    // 2) POST /validate { key }
    if (request.method === 'POST' && url.pathname === '/validate') {
      try {
        const body = await request.json();
        const key = String(body?.key || '').trim().toUpperCase();
        if (!key) {
          return jsonResponse({ valid: false, error: 'License key is required.' }, 400, request);
        }
        const raw = await env.LICENSES.get(`key:${key}`);
        if (!raw) {
          return jsonResponse({ valid: false, error: 'License key not found.' }, 200, request);
        }
        const record = JSON.parse(raw);
        if (!record.active) {
          return jsonResponse({ valid: false, error: 'This subscription license is no longer active.' }, 200, request);
        }
        return jsonResponse({ valid: true, tier: record.tier, licenseKey: record.key }, 200, request);
      } catch (err) {
        return jsonResponse({ valid: false, error: 'Invalid request body.' }, 400, request);
      }
    }

    // 3) POST /webhook (Stripe lifecycle events)
    if (request.method === 'POST' && url.pathname === '/webhook') {
      const payload = await request.text();
      const sig = request.headers.get('Stripe-Signature') || '';
      const verified = await verifyStripeSignature(payload, sig, env.STRIPE_WEBHOOK_SECRET);
      if (!verified) {
        return new Response('Invalid signature', { status: 400 });
      }

      const event = JSON.parse(payload);
      if (event.type === 'checkout.session.completed') {
        const sessionObj = event.data?.object;
        if (sessionObj?.id && env.STRIPE_SECRET_KEY) {
          const fullSession = await fetchStripe(
            `/v1/checkout/sessions/${encodeURIComponent(sessionObj.id)}?expand[]=line_items`,
            env.STRIPE_SECRET_KEY
          );
          if (fullSession.mode === 'subscription') {
            await provisionLicenseForSession(fullSession, env);
          }
        }
      } else if (
        event.type === 'customer.subscription.deleted' ||
        event.type === 'customer.subscription.updated'
      ) {
        const sub = event.data?.object;
        if (sub?.id) {
          const key = await env.LICENSES.get(`sub:${sub.id}`);
          if (key) {
            const raw = await env.LICENSES.get(`key:${key}`);
            if (raw) {
              const record = JSON.parse(raw);
              const isActive =
                event.type !== 'customer.subscription.deleted' &&
                (sub.status === 'active' || sub.status === 'trialing');
              record.active = isActive;
              record.updatedAt = new Date().toISOString();
              await env.LICENSES.put(`key:${key}`, JSON.stringify(record));
            }
          }
        }
      }

      return new Response('ok', { status: 200 });
    }

    return jsonResponse(
      {
        service: 'mental-altitude-licenses',
        status: 'ok',
        embeddedCheckout: true,
        emailEnabled: Boolean(env.RESEND_API_KEY)
      },
      200,
      request
    );
  }
};
