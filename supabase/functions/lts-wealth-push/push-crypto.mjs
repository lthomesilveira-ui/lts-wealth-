// Server only. RFC 8292 signing keys are independent of RFC 8291 ephemeral keys.
const utf8 = new TextEncoder();
const bytes = (value) => utf8.encode(value);
const b64 = (value) => btoa(String.fromCharCode(...value))
  .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
function decode(text, size) {
  if (typeof text !== 'string' || text.length !== Math.ceil(size * 4 / 3) ||
      !/^[A-Za-z0-9_-]+$/.test(text)) throw Error('key format');
  const data = Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
  if (data.length !== size || b64(data) !== text) throw Error('key format');
  return data;
}
const concat = (...parts) => {
  const result = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) { result.set(p, offset); offset += p.length; }
  return result;
};
const signAlg = { name: 'ECDSA', namedCurve: 'P-256' };
const exchangeAlg = { name: 'ECDH', namedCurve: 'P-256' };

export async function generateVapidKeys() {
  const pair = await crypto.subtle.generateKey(signAlg, true, ['sign', 'verify']);
  const { d } = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const raw = await crypto.subtle.exportKey('raw', pair.publicKey);
  return { publicKey: b64(new Uint8Array(raw)), privateKey: d };
}

// Only exact public push-service URLs, no userinfo, ports, escaped paths or query.
// Check the raw input before URL normalization (including CR, LF and dot segments).
export function validEndpoint(endpoint) {
  return typeof endpoint === 'string' && endpoint.length <= 2048 &&
    /^https:\/\/(?:web\.push\.apple\.com\/|fcm\.googleapis\.com\/(?:fcm\/send|wp)\/|updates\.push\.services\.mozilla\.com\/wpush\/v2\/)[A-Za-z0-9_:-]{16,}={0,2}$/.test(endpoint);
}

async function receiver(sub) {
  if (!validEndpoint(sub?.endpoint)) throw Error('invalid destination');
  const point = decode(sub.keys.p256dh, 65);
  const auth = decode(sub.keys.auth, 16);
  if (point[0] !== 4 || !auth.some(Boolean)) throw Error('invalid subscription');
  const key = await crypto.subtle.importKey('raw', point, exchangeAlg, false, []);
  return { point, auth, key };
}

export async function validateSubscription(subscription) {
  try { await receiver(subscription); return true; } catch { return false; }
}

async function sign(aud, { publicKey, privateKey }, sub) {
  if (typeof sub !== 'string' || sub.length > 512 ||
    !/^(?:mailto:[^\s@?]+@[^\s@?]+\.[^\s@?]+|https:\/\/[^\s?#@]+)$/.test(sub)) {
    throw Error('invalid VAPID contact');
  }
  const raw = decode(publicKey, 65);
  decode(privateKey, 32);
  if (raw[0] !== 4) throw Error('invalid VAPID key');
  const key = await crypto.subtle.importKey('jwk', {
    kty: 'EC', crv: 'P-256', x: b64(raw.slice(1, 33)), y: b64(raw.slice(33)), d: privateKey,
  }, signAlg, false, ['sign']);
  const header = b64(bytes(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64(bytes(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 3600, sub })));
  const data = header + '.' + claims;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, bytes(data));
  return 'vapid t=' + data + '.' + b64(new Uint8Array(signature)) + ', k=' + publicKey;
}

async function hkdf(ikm, salt, info, size) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, 8 * size);
  return new Uint8Array(bits);
}

async function encrypt({ point, auth, key }, message) {
  const eph = await crypto.subtle.generateKey(exchangeAlg, true, ['deriveBits']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
  const secret = await crypto.subtle.deriveBits({ name: 'ECDH', public: key }, eph.privateKey, 256);
  const ikm = await hkdf(secret, auth, concat(bytes('WebPush: info\0'), point, pub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const [cek, iv] = await Promise.all([
    hkdf(ikm, salt, bytes('Content-Encoding: aes128gcm\0'), 16),
    hkdf(ikm, salt, bytes('Content-Encoding: nonce\0'), 12),
  ]);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // One final record, padded to hide the exact length. rs = 4096, idlen = 65.
  const record = new Uint8Array(513);
  record.set(message);
  record[message.length] = 2;
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, aes, record);
  return concat(salt, Uint8Array.of(0, 0, 16, 0, 65), pub, new Uint8Array(ciphertext));
}

function result(status, retry = null) {
  let seconds = null;
  if (retry) {
    const value = /^\d+$/.test(retry) ? Number(retry) : Math.ceil((Date.parse(retry) - Date.now()) / 1000);
    if (Number.isFinite(value)) seconds = Math.max(0, Math.min(value, 86400));
  }
  return { status, ok: status >= 200 && status < 300, expired: status === 404 || status === 410, retryAfter: seconds };
}

// Only ever send a generic wake-up. Load the authenticated queue after opening.
// 2xx acknowledges the provider's acceptance, not delivery to the device.
export async function sendPush(subscription, keys, subject, payload = { type: 'pending' }) {
  let dest, to, message;
  try {
    dest = subscription.endpoint;
    to = await receiver({ endpoint: dest, keys: subscription.keys });
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return result(400);
    message = bytes(JSON.stringify(payload));
    if (message.length > 512 || !message.length) return result(400);
  } catch { return result(400); }
  let body, authorization;
  try {
    [body, authorization] = await Promise.all([
      encrypt(to, message), sign(new URL(dest).origin, keys, subject),
    ]);
  } catch { return result(500); }
  try {
    const response = await fetch(dest, {
      method: 'POST', redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(7500),
      headers: {
        Authorization: authorization, 'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream', TTL: '3600',
        Urgency: 'normal', Topic: 'wealth-pending',
      },
      body,
    });
    response.body?.cancel().catch(() => {});
    return result(response.status, response.headers.get('Retry-After'));
  } catch { return result(0); }
}
