import nextEnv from '@next/env';
import { createECDH } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { getGatewayToken } from '../lib/gateway-auth.ts';

nextEnv.loadEnvConfig(process.cwd());

// One local development user. This script only creates/reads accounts and wallets.
const externalRef = 'hodlings_local_dev_1';

try {
  if (!process.env.TM_KEY_FILE) throw new Error('Configure TM_KEY_FILE first.');
  const signerPath = process.env.TM_SIGNER_FILE || join(dirname(process.env.TM_KEY_FILE), 'hodlings-local-dev-signer.json');
  const { accessToken } = await getGatewayToken();
  const claims = JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64url').toString());
  const organizationId = claims.tm?.organization_id;
  if (typeof organizationId !== 'string' || !organizationId) throw new Error('The token does not identify a Gateway organization.');
  const userPath = `/v1/account/organizations/${encodeURIComponent(organizationId)}/users`;

  async function request(path, body) {
    const response = await fetch(`https://api.truemarkets.co${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      const error = new Error(`Gateway user setup failed (HTTP ${response.status}).`);
      error.status = response.status;
      throw error;
    }
    return response.json();
  }

  const existing = await request(`${userPath}?external_ref_id=${externalRef}`);
  if (!Array.isArray(existing.data)) throw new Error('Gateway returned an invalid user list.');
  let signer;
  try {
    signer = JSON.parse(await readFile(signerPath, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('Could not read the existing signer file. Preserve it and check its format.');
    if (existing.data.length) throw new Error('This user already exists but its signer file is missing. Restore the original signer file.');
    const ecdh = createECDH('prime256v1');
    ecdh.generateKeys();
    signer = {
      external_ref_id: externalRef,
      organization_id: organizationId,
      signer_public_key: ecdh.getPublicKey('hex', 'compressed'),
      signer_private_key: ecdh.getPrivateKey('hex'),
    };
    // Exclusive creation prevents replacing the signer another setup run saved.
    await writeFile(signerPath, JSON.stringify(signer, null, 2), { flag: 'wx', mode: 0o600 });
  }
  const verifier = createECDH('prime256v1');
  verifier.setPrivateKey(Buffer.from(signer.signer_private_key, 'hex'));
  if (signer.external_ref_id !== externalRef || signer.organization_id !== organizationId || verifier.getPublicKey('hex', 'compressed') !== signer.signer_public_key) {
    throw new Error('Signer file does not match this organization, user reference, or public key.');
  }

  let user;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      user = await request(userPath, { external_ref_id: externalRef, signer_public_key: signer.signer_public_key });
      if (typeof user.user_id !== 'string' || !Array.isArray(user.wallets)) throw new Error('Gateway returned an invalid user.');
      if (user.wallets.some((wallet) => wallet.chain_family === 'solana' && wallet.address) && user.wallets.some((wallet) => wallet.chain_family === 'evm' && wallet.address)) break;
    } catch (error) {
      if (error.status !== 503 || attempt === 5) throw error;
    }
    if (attempt === 5) throw new Error('Wallets are still provisioning. Rerun this script with the same signer file.');
    await delay(2000);
  }

  const confirmed = await request(`${userPath}/${encodeURIComponent(user.user_id)}`);
  if (confirmed.user_id !== user.user_id || confirmed.external_ref_id !== externalRef) throw new Error('Could not verify the created user.');
  console.log(`Gateway user verified: ${confirmed.user_id}`);
  console.log(`Signer file: ${signerPath}`);
  console.log(`Wallets ready: ${confirmed.wallets.map((wallet) => wallet.chain_family).join(', ')}`);

  // Save only identifiers and the signer path in the ignored local environment file.
  const envPath = join(process.cwd(), '.env.local');
  let environment = await readFile(envPath, 'utf8');
  for (const [name, value] of Object.entries({ TM_USER_ID: confirmed.user_id, TM_SIGNER_FILE: signerPath.replaceAll('\\', '/') })) {
    const entry = `${name}=${value}`;
    const pattern = new RegExp(`^${name}=.*$`, 'm');
    environment = pattern.test(environment) ? environment.replace(pattern, () => entry) : `${environment.trimEnd()}\n${entry}\n`;
  }
  await writeFile(envPath, environment);
  console.log('Local Gateway user configuration saved.');
} catch (error) {
  // Avoid printing provider bodies, tokens or private key contents.
  console.error(error instanceof Error ? error.message : 'Gateway user setup failed.');
  process.exitCode = 1;
}
