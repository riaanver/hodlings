import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { generateKeyPairSync, sign, verify, createHash } from 'node:crypto';

// Next resolves extensionless TypeScript imports. Match that resolution in these Node tests.
registerHooks({ resolve(specifier, context, next) {
  return next(specifier.startsWith('./') && !/\.[a-z]+$/i.test(specifier) ? `${specifier}.ts` : specifier, context);
} });
const { newPracticeWallet, exampleQuote, simulateFill, readPracticeWallet } = await import('../lib/trade-practice.ts');
const { readLearning, recordAnswer, suggestedSkill, lesson } = await import('../lib/practice.ts');
const { rawSignatureToDer } = await import('../lib/device-signer.ts');
const trading = await import('../lib/gateway-trading.ts');

test('practice journey buys, sells and conserves virtual funds including fees', () => {
  const initial = newPracticeWallet();
  const buy = exampleQuote('buy', '20');
  const holding = simulateFill(initial, buy, 'unchanged', 'buy-1');
  assert.equal(holding.cash, '79.96');
  assert.equal(holding.position.quantity, '2');
  const sell = exampleQuote('sell', holding.position.quantity, holding.position.asset);
  const exited = simulateFill(holding, sell, 'unchanged', 'sell-1');
  assert.equal(exited.cash, '99.92');
  assert.equal(exited.position, null);
  assert.equal(exited.receipts.length, 2);
  assert.deepEqual(readPracticeWallet(JSON.stringify(exited)), exited);
});

test('practice fills reject stale previews, overspending, wrong holdings and duplicate confirmation', () => {
  const initial = newPracticeWallet();
  const buy = exampleQuote('buy', '20');
  const holding = simulateFill(initial, buy, 'less-output', 'buy-1');
  assert.equal(holding.position.quantity, '1.98');
  assert.equal(simulateFill(holding, buy, 'less-output', 'buy-1'), holding);
  assert.throws(() => simulateFill(initial, { ...buy, reviewUntil: 'invalid' }, 'unchanged', 'stale'));
  assert.throws(() => simulateFill(initial, exampleQuote('buy', '100'), 'unchanged', 'overspend'));
  assert.throws(() => simulateFill(holding, exampleQuote('sell', '1', holding.position.asset), 'unchanged', 'partial'));
  assert.deepEqual(readPracticeWallet('{"cash":"NaN"}'), initial);
  assert.deepEqual(readPracticeWallet(JSON.stringify({ ...initial, receipts: [{}] })), initial);
  const stock = { ...buy, quantity: '0.05550351', asset: { ...buy.asset, decimals: 8 } };
  assert.equal(simulateFill(initial, stock, 'less-output', 'precision').position.quantity, '0.05494847');
});

test('learning history prioritizes misunderstandings and provides another question', () => {
  const history = recordAnswer({}, 'ownership', false);
  assert.equal(suggestedSkill(['ownership'], history), 'ownership');
  assert.notEqual(lesson('ownership', 20, true).question, lesson('ownership', 20).question);
  const learned = recordAnswer(history, 'ownership', true);
  assert.equal(learned.ownership.mistakes, 1);
  assert.equal(learned.ownership.needsReview, false);
  assert.equal(suggestedSkill(['ownership'], learned), 'fees');
  assert.deepEqual(readLearning('{"fees":{"mistakes":-1}}'), {});
});

test('device proofs and DER stamps verify the original payload and reject another key', () => {
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicKey = pair.publicKey.export({ format: 'jwk' });
  const identity = trading.deviceIdentity(publicKey);
  const challenge = 'hodlings-device-login:random-challenge';
  const proof = sign('sha256', Buffer.from(challenge), { key: pair.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  assert.equal(trading.verifyDeviceProof(publicKey, challenge, proof), true);
  assert.equal(trading.verifyDeviceProof(publicKey, challenge + 'changed', proof), false);
  assert.throws(() => trading.deviceIdentity(pair.privateKey.export({ format: 'jwk' })));
  const payload = '{"activity":"exact original payload"}\n';
  const raw = sign('sha256', Buffer.from(payload), { key: pair.privateKey, dsaEncoding: 'ieee-p1363' });
  const der = rawSignatureToDer(raw);
  assert.ok(verify('sha256', Buffer.from(payload), pair.publicKey, der));
  const stamp = Buffer.from(JSON.stringify({ publicKey: identity.publicHex, signature: Buffer.from(der).toString('hex'), scheme: 'SIGNATURE_SCHEME_TK_API_P256' })).toString('base64url');
  const user = { userId: 'user-a', publicKey, publicHex: identity.publicHex, expiresAt: Date.now() + 60000 };
  assert.ok(trading.verifyOrderStamps(user, [{ payload }], [stamp]));
  assert.equal(trading.verifyOrderStamps(user, [{ payload: payload.trim() }], [stamp]), false);
  assert.equal(trading.verifyOrderStamps({ ...user, publicHex: 'other-key' }, [{ payload }], [stamp]), false);
});

test('durable live intents enforce user scope, signing, caps, restrictions and one execute', async () => {
  const originalFetch = globalThis.fetch;
  const names = ['TM_ORG_KEY_JSON', 'TM_REDIS_REST_URL', 'TM_REDIS_REST_TOKEN', 'TM_MAX_TRADE_USDC'];
  const savedEnvironment = Object.fromEntries(names.map(name => [name, process.env[name]]));
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicKey = pair.publicKey.export({ format: 'jwk' });
  const user = { userId: '11111111-1111-4111-8111-111111111111', publicKey, publicHex: trading.deviceIdentity(publicKey).publicHex, expiresAt: Date.now() + 60000 };
  const assetId = '22222222-2222-4222-8222-222222222222';
  const id = '33333333-3333-4333-8333-333333333333';
  const orderId = '44444444-4444-4444-8444-444444444444';
  const data = new Map();
  const payload = '{"activity":"test swap, never sent to a provider"}\n';
  let creates = 0;
  let executions = 0;
  let status = 'initialized';
  let simulateTimeout = false;
  try {
    process.env.TM_ORG_KEY_JSON = JSON.stringify({ key_id: 'test', private_key: pair.privateKey.export({ format: 'jwk' }) });
    process.env.TM_REDIS_REST_URL = 'https://redis.example';
    process.env.TM_REDIS_REST_TOKEN = 'test';
    process.env.TM_MAX_TRADE_USDC = '5';
    globalThis.fetch = async (url, options) => {
      if (url === 'https://redis.example') {
        const [command, ...args] = JSON.parse(options.body);
        let result;
        if (command === 'GET') result = data.get(args[0]) ?? null;
        if (command === 'SET') {
          result = args.includes('NX') && data.has(args[0]) ? null : 'OK';
          if (result) data.set(args[0], args[1]);
        }
        if (command === 'EVAL') {
          const [script, count, ...rest] = args;
          const keys = rest.slice(0, count);
          const values = rest.slice(count);
          if (script.includes("redis.call('del'")) { result = data.get(keys[0]) === values[0] ? 1 : 0; if (result) data.delete(keys[0]); }
          else if (keys.length === 2 && keys[0].includes('active:')) { result = data.has(keys[0]) ? 0 : 1; if (result) { data.set(keys[0], values[0]); data.set(keys[1], values[1]); } }
          else { result = data.has(keys[1]) ? 0 : 1; if (result) data.set(keys[0], values[0]); }
        }
        return Response.json({ result });
      }
      const path = new URL(url).pathname;
      if (path.endsWith('/auth/api-key/token')) {
        const claims = { exp: Math.floor(Date.now() / 1000) + 3600, tm: { organization_id: '55555555-5555-4555-8555-555555555555' } };
        return Response.json({ access_token: `header.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature` });
      }
      if (path.endsWith('/assets/restrictions')) return Response.json({ data: [{ asset_class: 'stock', countries: [{ code: 'US' }] }] });
      if (path.endsWith('/assets')) return Response.json({ data: [{ id: assetId, asset_class: 'stock', type: 'spot', symbol: 'TEST', name: 'Test', venue: 'defi', chain: 'solana', is_active: true, tradeable: true, status: 'active' }] });
      if (path.includes('/account/organizations/')) return Response.json({ wallets: [{ address: 'test', chain_family: 'solana' }] });
      assert.equal(options.headers['TM-On-Behalf-Of'], user.userId);
      if (path.endsWith('/balances')) return Response.json({ data: [{ symbol: 'USDC', venue: 'defi', chain: 'solana', available: '100' }] });
      if (path.endsWith('/quotes')) return Response.json({ qty: '0.2', price: '10', notional: JSON.parse(options.body).qty, fee: '0.01' });
      if (path.endsWith('/orders')) { creates++; return Response.json({ order_id: orderId, status: 'initialized', payloads: [{ payload, digest: createHash('sha256').update(payload).digest('hex') }], quote: { qty: '2', qty_out: '0.2', fee: '0.01', fee_asset: 'USDC', base_asset: 'TEST', quote_asset: 'USDC', issues: [] } }); }
      if (path.endsWith('/execute')) { executions++; status = 'pending'; if (simulateTimeout) throw new Error('timeout'); return Response.json({ status }); }
      if (path.endsWith(`/orders/${orderId}`)) return Response.json({ order_id: orderId, status, executed_qty: status === 'complete' ? '0.2' : '0' });
      throw new Error(`Unexpected test request ${path}`);
    };
    await assert.rejects(trading.prepareTrade(user, id, { assetId, amount: '2' }, 'US'), /unavailable in your country/);
    await assert.rejects(trading.prepareTrade(user, id, { assetId, amount: '10' }, 'NZ'), /limit/);
    const prepared = await trading.prepareTrade(user, id, { assetId, amount: '2' }, 'NZ');
    assert.equal(prepared.phase, 'prepared');
    await trading.prepareTrade(user, id, { assetId, amount: '2' }, 'NZ');
    assert.equal(creates, 1);
    await assert.rejects(trading.readIntent({ ...user, userId: 'other-user' }, id), /not found/);
    await assert.rejects(trading.executeTrade(user, id, ['bad-signature'], 'NZ'), /signatures/);
    const stamp = Buffer.from(JSON.stringify({ publicKey: user.publicHex, signature: sign('sha256', Buffer.from(payload), pair.privateKey).toString('hex'), scheme: 'SIGNATURE_SCHEME_TK_API_P256' })).toString('base64url');
    simulateTimeout = true;
    await assert.rejects(trading.executeTrade(user, id, [stamp], 'NZ'), /uncertain/);
    assert.equal(executions, 1);
    await assert.rejects(trading.executeTrade(user, id, [stamp], 'NZ'), /already submitted/);
    await assert.rejects(trading.abandonTrade(user, id), /may be submitted/);
    status = 'complete';
    assert.equal((await trading.refreshTrade(user, id)).phase, 'closed');
    assert.equal(data.get(`hodlings:active:${user.userId}`), undefined);
    assert.equal(executions, 1);
    status = 'initialized';
    simulateTimeout = false;
    const secondId = '66666666-6666-4666-8666-666666666666';
    await trading.prepareTrade(user, secondId, { assetId, amount: '2' }, 'NZ');
    const race = await Promise.allSettled([trading.executeTrade(user, secondId, [stamp], 'NZ'), trading.abandonTrade(user, secondId)]);
    assert.ok(race.some(result => result.status === 'fulfilled'));
    assert.ok(executions <= 2);
    assert.ok(['execute', 'abandon'].includes(data.get(`hodlings:submitted:${user.userId}:${secondId}`)));
  } finally {
    globalThis.fetch = originalFetch;
    for (const name of names) { if (savedEnvironment[name] === undefined) delete process.env[name]; else process.env[name] = savedEnvironment[name]; }
  }
});
