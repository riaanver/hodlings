"use client";

// The non-extractable private signing key stays in this browser's IndexedDB.
async function deviceKey(): Promise<CryptoKeyPair> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("hodlings-device-signer", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("keys");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("This browser cannot store a device signer."));
  });
  try {
    const existing = await new Promise<CryptoKeyPair | undefined>((resolve, reject) => {
      const request = database.transaction("keys").objectStore("keys").get("signer");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error("The device signer could not be read."));
    });
    if (existing) return existing;
    const generated = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
    // add(), unlike put(), cannot overwrite a key created concurrently in another tab.
    return await new Promise<CryptoKeyPair>((resolve, reject) => {
      const transaction = database.transaction("keys", "readwrite");
      const store = transaction.objectStore("keys");
      const read = store.get("signer");
      let chosen = generated;
      read.onsuccess = () => { if (read.result) chosen = read.result; else store.add(generated, "signer"); };
      transaction.oncomplete = () => resolve(chosen);
      transaction.onabort = () => reject(new Error("The device signer could not be saved. Do not fund a wallet until it is available."));
    });
  } finally { database.close(); }
}

export function rawSignatureToDer(raw: Uint8Array): Uint8Array {
  if (raw.length !== 64) throw new Error("Invalid P-256 signature size.");
  const integer = (bytes: Uint8Array) => {
    let start = 0;
    while (start < bytes.length - 1 && bytes[start] === 0) start++;
    const value = [...bytes.slice(start)];
    if (value[0] & 128) value.unshift(0);
    return [2, value.length, ...value];
  };
  const values = [...integer(raw.slice(0, 32)), ...integer(raw.slice(32))];
  return new Uint8Array([48, values.length, ...values]);
}
const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const hex = (bytes: Uint8Array) => [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");

export async function deviceProof(challenge: string) {
  const pair = await deviceKey();
  const publicKey = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pair.privateKey, new TextEncoder().encode(challenge));
  return { publicKey, signature: base64url(new Uint8Array(signature)) };
}

/** Called only by the user's explicit sign-and-submit action. */
export async function signOrderPayloads(payloads: { payload: string; digest: string }[]) {
  const pair = await deviceKey();
  const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const x = Uint8Array.from(atob(publicJwk.x!.replaceAll("-", "+").replaceAll("_", "/")), char => char.charCodeAt(0));
  const y = Uint8Array.from(atob(publicJwk.y!.replaceAll("-", "+").replaceAll("_", "/")), char => char.charCodeAt(0));
  const publicKey = hex(new Uint8Array([y[y.length - 1] % 2 ? 3 : 2, ...x]));
  return Promise.all(payloads.map(async ({ payload, digest }) => {
    const bytes = new TextEncoder().encode(payload);
    const actualDigest = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
    if (actualDigest !== digest) throw new Error("The signing payload failed its integrity check.");
    const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pair.privateKey, bytes);
    return base64url(new TextEncoder().encode(JSON.stringify({ publicKey, signature: hex(rawSignatureToDer(new Uint8Array(signature))), scheme: "SIGNATURE_SCHEME_TK_API_P256" })));
  }));
}
