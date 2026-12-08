/* HanLingo 付费 API（Cloudflare Worker）
 * 职责：创建 Stripe Checkout → 付款后生成一单一码 → 存 KV → 前端凭码取包裹密钥解密课文。
 * 绝不返回付费课文明文：课文只在浏览器解密。
 */

const KDF_INFO = "hanlingo-license-v1";
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
/* 下单时先“占用”订单号 30 天；付款成功后转永久。
   这样被放弃的订单号会自动回收，恶意刷接口也不会把 9000 个号占死。 */
const RESERVATION_TTL_SECONDS = 60 * 60 * 24 * 30;
const RATE_LIMIT_WINDOW_SECONDS = 600;
const RATE_LIMIT_MAX = 5;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);

    if (request.method === "OPTIONS") return new Response(null, { headers: cors });

    try {
      if (url.pathname === "/api/health") return json({ ok: true }, 200, cors);
      if (url.pathname === "/api/checkout" && request.method === "POST") return await checkout(request, env, cors);
      if (url.pathname === "/api/success") return await success(url, env);
      if (url.pathname.startsWith("/api/key/") && request.method === "GET") return await keyLookup(url, env, cors);
      if (url.pathname === "/api/webhook" && request.method === "POST") return await webhook(request, env);
      if (url.pathname === "/api/admin/lookup" && request.method === "GET") return await adminLookup(url, env);
      return json({ error: "not_found" }, 404, cors);
    } catch (error) {
      return json({ error: "server_error", detail: String(error && error.message ? error.message : error) }, 500, cors);
    }
  }
};

/* ---------- CORS ---------- */
function corsHeaders(request, env) {
  const allowed = String(env.ALLOWED_ORIGINS || "https://hanlingo.app,https://www.hanlingo.app")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const origin = request.headers.get("Origin") || "";
  const headers = {
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin"
  };
  if (allowed.includes(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function json(body, status, extra) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: { "Content-Type": "application/json; charset=utf-8", ...(extra || {}) }
  });
}

/* ---------- 编码工具 ---------- */
function b64encode(bytes) {
  let binary = "";
  const view = new Uint8Array(bytes);
  for (let i = 0; i < view.length; i += 1) binary += String.fromCharCode(view[i]);
  return btoa(binary);
}

function b64decode(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function randomString(length) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join("");
}

/* ---------- Stripe ---------- */
async function stripe(env, path, form) {
  const body = form ? new URLSearchParams(form).toString().replace(/%7BCHECKOUT_SESSION_ID%7D/g, "{CHECKOUT_SESSION_ID}") : undefined;
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: form ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body
  });
  const data = await response.json();
  if (!response.ok) throw new Error((data.error && data.error.message) || "stripe_error");
  return data;
}

async function verifyStripeSignature(payload, header, secret) {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(",").map((piece) => {
      const index = piece.indexOf("=");
      return [piece.slice(0, index), piece.slice(index + 1)];
    })
  );
  const timestamp = Number(parts.t);
  if (!timestamp || Math.abs(Date.now() / 1000 - timestamp) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = b64encode(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${parts.t}.${payload}`)));
  return signature === parts.v1;
}

/* ---------- 码与密钥 ---------- */
async function nextOrderId(env) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const id = String(1000 + Math.floor(Math.random() * 9000));
    const existing = await env.HANLINGO_ORDERS.get(`key:${id}`);
    if (!existing) return id;
  }
  throw new Error("无法分配订单号");
}

async function wrapMasterKey(env, code) {
  const masterKey = b64decode(String(env.MASTER_KEY || "").trim());
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(code), "HKDF", false, ["deriveKey"]);
  const wrapKey = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: new TextEncoder().encode(KDF_INFO) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"]
  );
  const wrapped = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, wrapKey, masterKey);
  return { salt: b64encode(salt), iv: b64encode(iv), wrapped: b64encode(wrapped) };
}

/* ---------- 下单 ---------- */
/* 每 IP 每 10 分钟最多 5 次下单请求，防止刷接口耗尽订单号 */
async function isRateLimited(env, request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const key = `rl:${ip}`;
  const used = Number(await env.HANLINGO_ORDERS.get(key)) || 0;
  if (used >= RATE_LIMIT_MAX) return true;
  await env.HANLINGO_ORDERS.put(key, String(used + 1), { expirationTtl: RATE_LIMIT_WINDOW_SECONDS });
  return false;
}

async function checkout(request, env, cors) {
  if (!env.STRIPE_SECRET_KEY || !env.PRICE_ID || !env.MASTER_KEY) {
    return json({ error: "not_configured" }, 503, cors);
  }
  if (await isRateLimited(env, request)) return json({ error: "rate_limited" }, 429, cors);
  const id = await nextOrderId(env);
  const code = `HL-${id}-${randomString(10)}`;
  const material = await wrapMasterKey(env, code);

  await env.HANLINGO_ORDERS.put(`key:${id}`, JSON.stringify({ id, ...material }), {
    expirationTtl: RESERVATION_TTL_SECONDS
  });
  await env.HANLINGO_ORDERS.put(`pending:${id}`, JSON.stringify({ code, created: Date.now() }), {
    expirationTtl: RESERVATION_TTL_SECONDS
  });

  const apiBase = new URL(request.url).origin;
  const site = env.SITE_URL || "https://www.hanlingo.app";
  const session = await stripe(env, "checkout/sessions", {
    mode: "payment",
    "line_items[0][price]": env.PRICE_ID,
    "line_items[0][quantity]": "1",
    success_url: `${apiBase}/api/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}/pricing.html`,
    "metadata[code]": code,
    "metadata[id]": id,
    allow_promotion_codes: "true"
  });

  await env.HANLINGO_ORDERS.put(`session:${session.id}`, JSON.stringify({ code, id }), {
    expirationTtl: RESERVATION_TTL_SECONDS
  });
  return json({ url: session.url, id }, 200, cors);
}

/* ---------- 付款完成 → 开单 ---------- */
async function openOrder(env, id, code, session) {
  const existing = await env.HANLINGO_ORDERS.get(`order:${code}`);
  if (existing) return JSON.parse(existing);
  const order = {
    id,
    code,
    email: (session.customer_details && session.customer_details.email) || "",
    session: session.id,
    amount: session.amount_total || 0,
    currency: session.currency || "usd",
    created: Date.now()
  };
  await env.HANLINGO_ORDERS.put(`order:${code}`, JSON.stringify(order));
  /* 已付款：把 30 天临时的包裹密钥转成永久，用户多年后重装设备仍能解锁 */
  const material = await env.HANLINGO_ORDERS.get(`key:${id}`);
  if (material) await env.HANLINGO_ORDERS.put(`key:${id}`, material);
  await env.HANLINGO_ORDERS.delete(`pending:${id}`);
  return order;
}

async function success(url, env) {
  const sessionId = url.searchParams.get("session_id");
  if (!sessionId) return htmlPage("Missing session", "No checkout session was provided.", "");
  const link = await env.HANLINGO_ORDERS.get(`session:${sessionId}`, "json");
  if (!link) return htmlPage("Order not found", "This payment link is no longer valid. Email support with your Stripe receipt.", "");

  let session;
  try {
    session = await stripe(env, `checkout/sessions/${sessionId}`);
  } catch (error) {
    return htmlPage("Could not confirm payment", "Stripe did not confirm this payment yet. Refresh this page in a minute.", "");
  }
  /* 100% 折扣码下单时 Stripe 把状态标成 no_payment_required，同样算付款完成 */
  if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") {
    return htmlPage("Payment not completed", "Stripe has not marked this session as paid. If you were charged, refresh in a minute.", "");
  }

  const order = await openOrder(env, link.id, link.code, session);
  return htmlPage("You're in", "Save this unlock code. It works on any device and never expires.", order.code, order.email, env.SITE_URL);
}

/* ---------- webhook（用户没跳回来时的兜底） ---------- */
async function webhook(request, env) {
  const payload = await request.text();
  const valid = await verifyStripeSignature(payload, request.headers.get("stripe-signature"), env.STRIPE_WEBHOOK_SECRET || "");
  if (!valid) return json({ error: "bad_signature" }, 400);
  const event = JSON.parse(payload);
  if (event.type === "checkout.session.completed") {
    const session = event.data.object;
    const id = session.metadata && session.metadata.id;
    const code = session.metadata && session.metadata.code;
    if (id && code) await openOrder(env, id, code, session);
  }
  return json({ received: true }, 200);
}

/* ---------- 前端取包裹密钥 ---------- */
async function keyLookup(url, env, cors) {
  const id = url.pathname.split("/").pop();
  if (!/^[0-9]{4}$/.test(id)) return json({ error: "bad_id" }, 400, cors);
  const entry = await env.HANLINGO_ORDERS.get(`key:${id}`, "json");
  if (!entry) return json({ error: "not_found" }, 404, cors);
  return json(entry, 200, cors);
}

/* ---------- 售后查询（需要 ADMIN_TOKEN） ---------- */
async function adminLookup(url, env) {
  const token = (url.searchParams.get("token") || "").trim();
  if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) return json({ error: "forbidden" }, 403);

  /* 售后排查：直接看 Stripe 里这笔会话的状态与跳转地址 */
  const sid = url.searchParams.get("session");
  if (sid) {
    const session = await stripe(env, `checkout/sessions/${encodeURIComponent(sid)}`);
    return json({
      id: session.id,
      status: session.status,
      payment_status: session.payment_status,
      amount_total: session.amount_total,
      currency: session.currency,
      success_url: session.success_url,
      email: (session.customer_details && session.customer_details.email) || ""
    }, 200);
  }

  const code = (url.searchParams.get("code") || "").toUpperCase();
  const email = (url.searchParams.get("email") || "").toLowerCase();
  const list = await env.HANLINGO_ORDERS.list({ prefix: "order:", limit: 1000 });
  const orders = [];
  for (const item of list.keys) {
    const order = await env.HANLINGO_ORDERS.get(item.name, "json");
    if (!order) continue;
    if (code && order.code !== code) continue;
    if (email && String(order.email || "").toLowerCase() !== email) continue;
    orders.push(order);
  }
  return json({ count: orders.length, orders }, 200);
}

/* ---------- 结果页 ---------- */
function htmlPage(title, message, code, email, siteUrl) {
  const site = String(siteUrl || "https://www.hanlingo.app").replace(/\/$/, "");
  const body = code
    ? `<p class="label">Your unlock code</p>
       <div class="code" id="code">${code}</div>
       <a class="btn" href="${site}/pricing.html?code=${encodeURIComponent(code)}">Open HanLingo and unlock &rarr;</a>
       <button onclick="navigator.clipboard.writeText('${code}')">Copy code</button>
       <p class="steps">The button unlocks every paid day on this device. On another device, open <a href="${site}/pricing.html">${site.replace(/^https?:\/\//, "")}/pricing.html</a>, click “Already purchased? Enter your unlock code” and paste it. The code never expires.</p>
       <p class="steps">Once you are unlocked, the same code is shown on the pricing page and in the library, so you never have to hunt for it. Lose it anyway? Email <a href="mailto:support@hanlingo.app">support@hanlingo.app</a> with this receipt and we resend it within one business day.</p>
       ${email ? `<p class="muted">A receipt was sent to ${email}.</p>` : ""}`
    : "";
  return new Response(
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · HanLingo</title>
<style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;max-width:560px;margin:0 auto;padding:48px 24px;color:#1a1a1a;line-height:1.7;text-align:center}
h1{font-size:26px;margin:0 0 8px}p{color:#555}.label{font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#888}
.code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:22px;font-weight:700;letter-spacing:1px;background:#f7f7f7;border:1px dashed #ccc;border-radius:8px;padding:16px;margin:12px 0;user-select:all}
.btn{display:block;background:#E11D48;color:#fff;border-radius:8px;padding:14px 20px;font-size:16px;font-weight:600;text-decoration:none;margin:16px 0 10px}
button{background:#fff;color:#E11D48;border:1px solid #E11D48;border-radius:8px;padding:10px 18px;font-size:14px;cursor:pointer}
.steps{font-size:14px;margin-top:20px}.muted{font-size:13px;color:#999}a{color:#E11D48}.btn{color:#fff}</style></head>
<body><h1>${title}</h1><p>${message}</p>${body}
<p class="muted" style="margin-top:36px">HanLingo · Practical Mandarin for Real Life · 100 sentence patterns for everyday life and work</p>
</body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
  );
}