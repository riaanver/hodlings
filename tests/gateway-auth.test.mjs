import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getGatewayToken } from '../lib/gateway-auth.ts';

test('Gateway signs challenges, shares concurrent authentication, renews and recovers from errors', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'hodlings-auth-'));
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const originalFetch = globalThis.fetch;
  const originalNow = Date.now;
  const originalPath = process.env.TM_KEY_FILE;
  const originalJson = process.env.TM_ORG_KEY_JSON;
  let now = originalNow();
  let calls = 0;
  let reject = false;
  try {
    delete process.env.TM_ORG_KEY_JSON;
    process.env.TM_KEY_FILE = join(directory, 'test-key.json');
    await writeFile(process.env.TM_KEY_FILE, JSON.stringify({ key_id: 'test', private_key: privateKey.export({ format: 'jwk' }) }));
    Date.now = () => now;
    globalThis.fetch = async (url, options) => {
      calls++;
      assert.equal(url, 'https://api.truemarkets.co/v1/auth/api-key/token');
      const body = JSON.parse(options.body);
      assert.equal(body.timestamp, Math.floor(now / 1000));
      assert.ok(verify('sha256', Buffer.from(`test.${body.timestamp}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(body.signature, 'base64url')));
      if (reject) return new Response('sensitive upstream details', { status: 401 });
      const payload = Buffer.from(JSON.stringify({ exp: Math.floor(now / 1000) + 3600 })).toString('base64url');
      return Response.json({ access_token: `header.${payload}.signature` });
    };
    const [first, second] = await Promise.all([getGatewayToken(), getGatewayToken()]);
    assert.equal(first, second);
    assert.equal(calls, 1);
    await getGatewayToken();
    assert.equal(calls, 1);
    now += 3600000;
    reject = true;
    await assert.rejects(getGatewayToken(), { message: 'Gateway authentication failed (HTTP 401).' });
    reject = false;
    const renewed = await getGatewayToken();
    assert.ok(renewed.expiresAt > first.expiresAt);
    assert.equal(calls, 3);
    // Vercel supplies the key as a sensitive server variable, without a local file.
    now += 3600000;
    delete process.env.TM_KEY_FILE;
    process.env.TM_ORG_KEY_JSON = JSON.stringify({ key_id: 'test', private_key: privateKey.export({ format: 'jwk' }) });
    await getGatewayToken();
    assert.equal(calls, 4);
  } finally {
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
    if (originalPath === undefined) delete process.env.TM_KEY_FILE;
    else process.env.TM_KEY_FILE = originalPath;
    if (originalJson === undefined) delete process.env.TM_ORG_KEY_JSON;
    else process.env.TM_ORG_KEY_JSON = originalJson;
    await rm(directory, { recursive: true, force: true });
  }
});
