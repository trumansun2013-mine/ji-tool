// JI Tool 后端：授权码校验 + 支付回调
// 路由：
//   GET  /api/health
//   POST /api/license/verify    { key } -> { valid, plan, expiresAt, reason }
//   POST /api/checkout          { plan } -> { url }        （Stripe Checkout）
//   POST /api/webhook/stripe    Stripe 事件回调
// 其余请求交给静态资源（env.ASSETS）

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 去掉易混淆的 I O 0 1
const KEY_RE = /^JITOOL(-[A-Z0-9]{4}){3}$/;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

function newLicenseKey() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const c = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]);
  return 'JITOOL-' + c.slice(0, 4).join('') + '-' + c.slice(4, 8).join('') + '-' + c.slice(8, 12).join('');
}

function addDays(date, days) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

// ---------- 授权校验 ----------

async function verifyKey(env, rawKey) {
  const key = String(rawKey || '').trim().toUpperCase();
  if (!KEY_RE.test(key)) return { valid: false, reason: 'format' };

  const row = await env.DB.prepare(
    'SELECT key, plan, status, expires_at FROM licenses WHERE key = ?'
  ).bind(key).first();

  if (!row) return { valid: false, reason: 'not_found' };
  if (row.status !== 'active') return { valid: false, reason: row.status };
  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
    return { valid: false, reason: 'expired' };
  }
  return { valid: true, plan: row.plan || 'pro', expiresAt: row.expires_at || null };
}

// ---------- Stripe ----------

function parseStripeSignature(header) {
  const out = { t: null, v1: [] };
  for (const part of String(header || '').split(',')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k === 't') out.t = v;
    else if (k === 'v1') out.v1.push(v);
  }
  return out;
}

async function hmacHex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function verifyStripeSignature(payload, header, secret) {
  const { t, v1 } = parseStripeSignature(header);
  if (!t || !v1.length) return false;
  // 5 分钟容差，防重放
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const expected = await hmacHex(secret, t + '.' + payload);
  return v1.some((sig) => timingSafeEqual(sig, expected));
}

async function createCheckout(env, plan) {
  if (!env.STRIPE_SECRET_KEY) return { error: 'payment_not_configured' };
  const priceId = plan === 'yearly' ? env.STRIPE_PRICE_YEARLY : env.STRIPE_PRICE_MONTHLY;
  if (!priceId) return { error: 'price_not_configured' };

  const body = new URLSearchParams();
  body.set('mode', 'subscription');
  body.set('line_items[0][price]', priceId);
  body.set('line_items[0][quantity]', '1');
  body.set('success_url', env.SITE_URL + '/?paid=1#/pricing');
  body.set('cancel_url', env.SITE_URL + '/?canceled=1#/pricing');
  body.set('allow_promotion_codes', 'true');

  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + env.STRIPE_SECRET_KEY,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body,
  });
  const data = await res.json();
  if (!res.ok) {
    console.error('stripe error', data);
    return { error: (data.error && data.error.message) || 'stripe_error' };
  }
  return { url: data.url };
}

async function sendLicenseEmail(env, to, key, expiresAt) {
  if (!env.RESEND_API_KEY) {
    console.log('LICENSE ISSUED', to, key);
    return;
  }
  const html =
    '<div style="font-family:sans-serif;line-height:1.7">' +
    '<h2>感谢购买 JI Tool Pro</h2>' +
    '<p>你的授权码：</p>' +
    '<p style="font-size:22px;font-weight:700;letter-spacing:1px">' + key + '</p>' +
    '<p>有效期至：' + String(expiresAt).slice(0, 10) + '</p>' +
    '<p>打开 <a href="' + env.SITE_URL + '/#/pricing">' + env.SITE_URL + '/#/pricing</a> 输入授权码即可激活。</p>' +
    '</div>';

  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + env.RESEND_API_KEY,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      from: env.MAIL_FROM || 'JI Tool <noreply@jitool.stream>',
      to: [to],
      subject: '你的 JI Tool Pro 授权码',
      html,
    }),
  });
}

async function handleStripeWebhook(request, env) {
  if (!env.STRIPE_WEBHOOK_SECRET) return json({ error: 'webhook_not_configured' }, 500);

  const payload = await request.text();
  const sig = request.headers.get('stripe-signature');
  if (!sig || !(await verifyStripeSignature(payload, sig, env.STRIPE_WEBHOOK_SECRET))) {
    return json({ error: 'invalid_signature' }, 400);
  }

  let event;
  try {
    event = JSON.parse(payload);
  } catch {
    return json({ error: 'invalid_payload' }, 400);
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const email =
      (session.customer_details && session.customer_details.email) || session.customer_email || null;

    // 幂等：同一个 session 只发一次
    const existing = await env.DB.prepare(
      'SELECT key FROM licenses WHERE stripe_session_id = ?'
    ).bind(session.id).first();
    if (existing) return json({ ok: true, duplicate: true });

    const key = newLicenseKey();
    const now = new Date();
    const expiresAt = addDays(now, 365).toISOString();

    await env.DB.prepare(
      'INSERT INTO licenses (key, email, plan, status, created_at, expires_at, stripe_session_id, stripe_customer_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(key, email, 'pro', 'active', now.toISOString(), expiresAt, session.id, session.customer || null).run();

    if (email) await sendLicenseEmail(env, email, key, expiresAt);
    return json({ ok: true, key });
  }

  if (event.type === 'invoice.paid') {
    const invoice = event.data.object;
    const customerId = invoice.customer;
    if (customerId) {
      const row = await env.DB.prepare(
        'SELECT key, expires_at FROM licenses WHERE stripe_customer_id = ?'
      ).bind(customerId).first();
      if (row) {
        const base =
          row.expires_at && new Date(row.expires_at).getTime() > Date.now()
            ? new Date(row.expires_at)
            : new Date();
        await env.DB.prepare(
          'UPDATE licenses SET expires_at = ?, status = ? WHERE key = ?'
        ).bind(addDays(base, 365).toISOString(), 'active', row.key).run();
      }
    }
    return json({ ok: true });
  }

  return json({ ok: true, ignored: event.type });
}

// ---------- 路由 ----------

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (!path.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    try {
      if (path === '/api/health') {
        return json({ ok: true, time: new Date().toISOString() });
      }

      if (path === '/api/license/verify') {
        if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
        let body;
        try {
          body = await request.json();
        } catch {
          return json({ valid: false, reason: 'format' }, 400);
        }
        return json(await verifyKey(env, body && body.key));
      }

      if (path === '/api/checkout') {
        if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
        let body = {};
        try {
          body = await request.json();
        } catch {}
        return json(await createCheckout(env, body.plan));
      }

      if (path === '/api/webhook/stripe') {
        if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
        return handleStripeWebhook(request, env);
      }

      return json({ error: 'not_found' }, 404);
    } catch (err) {
      console.error('api error', err);
      return json({ error: 'server_error', message: String((err && err.message) || err) }, 500);
    }
  },
};
