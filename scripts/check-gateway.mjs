import nextEnv from '@next/env';
import { getGatewayToken } from '../lib/gateway-auth.ts';

nextEnv.loadEnvConfig(process.cwd());

try {
  const { expiresAt } = await getGatewayToken();
  console.log(`Gateway organization authenticated. Token expires ${new Date(expiresAt).toISOString()}.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
