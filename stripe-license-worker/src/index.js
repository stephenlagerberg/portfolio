/**
 * Mental Altitude Suite — Stripe License Key Worker
 * Endpoints:
 *   GET  /claim?session_id=cs_...  -> Verify paid Checkout Session & issue/return license key
 *   POST /validate { key }         -> Verify active license key from KV
 *   POST /webhook                  -> Handle Stripe checkout & subscription lifecycle events
 */

const ALLOWED_ORIGINS = new Set([
  'https://mentalaltitudeconsulting.com',
  'https://www.mentalaltitudeconsulting.com',
  'https://stephenlagerberg.github.io',
  'http://127.0.0.1:8765',
  'http://localhost:8765'
]);

const PRICE_TO_TIER = {
  price_1UgVScRsuS46H5rgf9ec5G9K: 'pro',     // Altitude Pro Monthly
  price_1UgVSiRsuS46H5rg5AsZwkJu: 'pro',     // Altitude Pro Annual
  price_1UgVSpRsuS46H5rgqTXalrBb: 'command', // Command Center Monthly
  price_1UgVSvRsuS46H5rgRFotCJJG: 'command'  // Command Center Annual
};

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

async function fetchStripe(path, secretKey) {
  const res = await fetch(`https://api.stripe.com${path}`, {
    headers: { Authorization: `Bearer ${secretKey}` }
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

async function provisionLicenseForSession(session, env) {
  const sessionId = session.id;
  const existingKey = await env.LICENSES.get(`session:${sessionId}`);
  if (existingKey) {
    const recordRaw = await env.LICENSES.get(`key:${existingKey}`);
    if (recordRaw) {
      return JSON.parse(recordRaw);
    }
  }

  const tier = resolveTierFromSession(session);
  const licenseKey = generateLicenseKey(tier);
  const subscriptionId = typeof session.subscription === 'string' ? session.subscription : session.subscription?.id || null;
  const record = {
    key: licenseKey,
    tier,
    active: true,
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

  // Reject replay timestamps older than 5 minutes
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
            email: record.email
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
        if (sessionObj?.id) {
          const fullSession = await fetchStripe(
            `/v1/checkout/sessions/${encodeURIComponent(sessionObj.id)}?expand[]=line_items`,
            env.STRIPE_SECRET_KEY
          );
          await provisionLicenseForSession(fullSession, env);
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

    return jsonResponse({ service: 'mental-altitude-licenses', status: 'ok' }, 200, request);
  }
};
