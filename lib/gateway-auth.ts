// Node-only module. Never import into a client component.
import { createPrivateKey, sign } from "node:crypto";
import { readFile } from "node:fs/promises";

type GatewayToken = { accessToken: string; expiresAt: number };
let cachedToken: GatewayToken | undefined;
let pendingToken: Promise<GatewayToken> | undefined;

async function mintToken(): Promise<GatewayToken> {
  const keyFile = process.env.TM_KEY_FILE;
  const keyJson = process.env.TM_ORG_KEY_JSON;
  if (!keyFile && !keyJson) throw new Error("Configure the Gateway organization key on the server.");

  let key;
  try {
    key = JSON.parse(keyJson || await readFile(keyFile!, "utf8"));
    if (typeof key.key_id !== "string" || !key.key_id || key.private_key?.crv !== "P-256") {
      throw new Error("Invalid key file");
    }
  } catch {
    throw new Error("Could not load the Gateway organization key. Check the server configuration.");
  }

  const timestamp = Math.floor(Date.now() / 1000);
  let signature: string;
  try {
    signature = sign("sha256", Buffer.from(`${key.key_id}.${timestamp}`), {
      key: createPrivateKey({ key: key.private_key, format: "jwk" }),
      dsaEncoding: "ieee-p1363",
    }).toString("base64url");
  } catch {
    throw new Error("The Gateway organization key could not sign the authentication request.");
  }

  let response: Response;
  try {
    response = await fetch("https://api.truemarkets.co/v1/auth/api-key/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key_id: key.key_id, timestamp, signature }),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new Error("Could not reach True Markets authentication. Check the connection and retry.");
  }
  // Provider error bodies may contain request details. Keep them out of logs and responses.
  if (!response.ok) throw new Error(`Gateway authentication failed (HTTP ${response.status}).`);

  try {
    const result = await response.json();
    const claims = JSON.parse(Buffer.from(result.access_token.split(".")[1], "base64url").toString());
    const expiresAt = claims.exp * 1000;
    if (typeof claims.exp !== "number" || !Number.isFinite(expiresAt) || expiresAt <= Date.now() + 60000) {
      throw new Error("Expired token");
    }
    return { accessToken: result.access_token, expiresAt };
  } catch {
    throw new Error("True Markets returned an invalid or expired organization token.");
  }
}

/** Reauthenticate before expiry and share an in-flight request among concurrent callers. */
export async function getGatewayToken(): Promise<GatewayToken> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60000) return cachedToken;
  if (!pendingToken) {
    pendingToken = mintToken().then((token) => {
      cachedToken = token;
      return token;
    }).finally(() => { pendingToken = undefined; });
  }
  return pendingToken;
}
