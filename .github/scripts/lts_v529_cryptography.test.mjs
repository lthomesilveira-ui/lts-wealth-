// Local only. Node crypto independently plays the role of the receiving browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto';
import { generateVapidKeys, validEndpoint, validateSubscription, sendPush } from '../../supabase/functions/lts-wealth-push/push-crypto.mjs';

const apple = 'https://web.push.apple.com/' + 'x'.repeat(80);
const fcm = 'https://fcm.googleapis.com/fcm/send/example-client-X:APA91' + 'e'.repeat(52);
const moz = 'https://updates.push.services.mozilla.com/wpush/v2/' + 'abcde'.repeat(20) + '==';
const subject = 'https://wealth.example.org/';
const un64 = v => Buffer.from(v, 'base64url');
const json = part => JSON.parse(un64(part).toString());
const client = createECDH('prime256v1');
const point = client.generateKeys();
const auth = randomBytes(16);
const sub = {
  endpoint: apple,
  keys: { p256dh: point.toString('base64url'), auth: auth.toString('base64url') },
};
const vapid = await generateVapidKeys();
const requests = [];
let status = 201, retry = null;
globalThis.fetch = async (url, init) => {
  requests.push({ url, ...init });
  if (status === 0) throw new Error('test transport failure');
  return new Response(null, { status, headers: retry ? { 'Retry-After': retry } : {} });
};
function decrypt(body) {
  const raw = Buffer.from(body);
  const salt = raw.subarray(0, 16);
  assert.equal(raw.readUInt32BE(16), 4096);
  assert.equal(raw[20], 65);
  const ephemeral = raw.subarray(21, 86);
  assert.notDeepEqual(ephemeral, un64(vapid.publicKey));
  const enc = raw.subarray(86, -16);
  const secret = client.computeSecret(ephemeral);
  const ikm = hkdfSync('sha256', secret, auth,
    Buffer.concat([Buffer.from('WebPush: info\0'), point, ephemeral]), 32);
  const material = (str, n) => hkdfSync('sha256', Buffer.from(ikm), salt, 'Content-Encoding: ' + str + '\0', n);
  const aes = createDecipheriv('aes-128-gcm', material('aes128gcm', 16), material('nonce', 12));
  aes.setAuthTag(raw.subarray(-16));
  const record = Buffer.concat([aes.update(enc), aes.final()]);
  let end = record.length - 1;
  while (record[end] === 0) end--;
  assert.equal(record[end], 2);
  return JSON.parse(record.subarray(0, end).toString());
}
function checkAuthorization(req) {
  const parts = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(req.headers.Authorization);
  assert.ok(parts);
  const [, header, body, signature, pub] = parts;
  assert.equal(pub, vapid.publicKey);
  assert.deepEqual(json(header), { typ: 'JWT', alg: 'ES256' });
  const claims = json(body);
  assert.equal(claims.aud, new URL(req.url).origin);
  assert.equal(claims.sub, subject);
  const ttl = claims.exp - Date.now() / 1e3;
  assert.ok(ttl > 3500 && ttl <= 3600);
  assert.equal(un64(signature).length, 64);
  const key = createPublicKey({
    format: 'jwk',
    key: {
      kty: 'EC', crv: 'P-256',
      x: un64(pub).subarray(1, 33).toString('base64url'),
      y: un64(pub).subarray(33).toString('base64url')
    }
  });
  assert.ok(verify('sha256', Buffer.from(header + '.' + body), { key, dsaEncoding: 'ieee-p1363' }, un64(signature)));
  assert.ok(!JSON.stringify(req).includes(vapid.privateKey));
}

test('allowlist of canonical browser notification services', async () => {
  for (const endpoint of [apple, fcm, moz, fcm.replace('fcm/send', 'wp')]) {
    assert.ok(validEndpoint(endpoint));
    assert.ok(await validateSubscription({ ...sub, endpoint }));
  }
  for (const endpoint of [
    apple.replace('https:', 'http:'), apple.replace('.com/', '.com.example.org/'),
    apple.replace('.com/', '.com:444/'), apple.replace('.com/', '.com@invalid.example/'),
    apple + '\n', apple + '?token=abc', apple + '#test', apple + '/x', apple + '%2F',
    'https://127.0.0.1/pushes', 'https://web.push.apple.com/', apple + 'x'.repeat(2049),
    fcm.replace('fcm/send', 'other'), moz.replace('wpush/v2', 'v2'),
    null, {}, false,
  ]) {
    assert.equal(validEndpoint(endpoint), false);
    assert.equal((await sendPush({ ...sub, endpoint }, vapid, subject)).status, 400);
  }
  assert.equal(requests.length, 0);
});

test('invalid curve point, bad auth, invalid VAPID key or oversized data never reach fetch', async () => {
  const invalidPoint = Buffer.alloc(65);
  invalidPoint[0] = 4;
  for (const keys of [
    {}, { ...sub.keys, p256dh: invalidPoint.toString('base64url') },
    { ...sub.keys, auth: Buffer.alloc(16).toString('base64url') },
    { ...sub.keys, auth: sub.keys.auth + '=' }, { ...sub.keys, auth: '123' },
  ]) {
    assert.equal(await validateSubscription({ ...sub, keys }), false);
    assert.equal((await sendPush({ ...sub, keys }, vapid, subject)).status, 400);
  }
  assert.equal((await sendPush(sub, { ...vapid, privateKey: 'bad' }, subject)).status, 500);
  assert.equal((await sendPush(sub, vapid, 'invalid')).status, 500);
  assert.equal((await sendPush(sub, vapid, subject, { s: 'á'.repeat(260) })).status, 400);
  assert.equal(requests.length, 0);
});

test('RFC8291 decryption, RFC8292 JWT validation, ciphertext integrity and transport flags', async () => {
  let previous;
  for (const endpoint of [apple, fcm, moz]) {
    assert.deepEqual(await sendPush({ ...sub, endpoint }, vapid, subject),
      { ok: true, status: 201, expired: false, retryAfter: null });
    const req = requests.at(-1);
    assert.equal(req.method, 'POST');
    assert.equal(req.redirect, 'error');
    assert.equal(req.credentials, 'omit');
    assert.ok(req.signal instanceof AbortSignal);
    assert.equal(req.headers['Content-Encoding'], 'aes128gcm');
    assert.equal(req.headers['Content-Type'], 'application/octet-stream');
    assert.equal(req.headers.TTL, '3600');
    assert.ok(req.body.length <= 4096);
    assert.ok(!Buffer.from(req.body).includes('pending'));
    checkAuthorization(req);
    assert.deepEqual(decrypt(req.body), { type: 'pending' });
    if (previous) {
      assert.notDeepEqual(req.body.slice(0, 16), previous.slice(0, 16));
      assert.notDeepEqual(req.body.slice(21, 86), previous.slice(21, 86));
    }
    const tampered = req.body.slice();
    tampered[100] ^= 1;
    assert.throws(() => decrypt(tampered));
    previous = req.body;
  }
  const payload = { type: 'ativação', test: true };
  assert.ok((await sendPush(sub, vapid, 'mailto:team@example.org', payload)).ok);
  assert.deepEqual(decrypt(requests.at(-1).body), payload);
  assert.equal(requests.at(-1).body.length, previous.length);
});

test('provider failures do not disclose endpoint or errors, expiry limited to 404 and 410', async () => {
  for (const s of [0, 302, 400, 401, 403, 404, 410, 413, 429, 503]) {
    status = s;
    retry = (s === 429) ? '120' : null;
    assert.deepEqual(await sendPush(sub, vapid, subject),
      { status, ok: false, expired: s === 404 || s === 410, retryAfter: s === 429 ? 120 : null });
  }
  retry = new Date(Date.now() + 60000).toUTCString();
  const limited = await sendPush(sub, vapid, subject);
  assert.ok(limited.retryAfter >= 57 && limited.retryAfter <= 60);
});
