
const enc = new TextEncoder();
const HKDF_SALT = enc.encode("things3-mcp-connector");
const HKDF_INFO = enc.encode("stored-credentials:aes-256-gcm:v2");

async function derivedKey(secret) {
  if (typeof secret !== "string" || !secret) throw new Error("DATA_ENCRYPTION_KEY is not set.");
  const material = await crypto.subtle.importKey("raw", enc.encode(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: HKDF_SALT, info: HKDF_INFO }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

async function legacyKey(secret) {
  return crypto.subtle.importKey("raw", enc.encode(secret.padEnd(32, "0").slice(0, 32)), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function seal(data, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(data)));
  const combined = new Uint8Array(iv.length + ciphertext.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ciphertext), iv.length);
  return btoa(String.fromCharCode(...combined));
}

async function open(encoded, key) {
  const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
  const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, key, bytes.slice(12));
  return JSON.parse(new TextDecoder().decode(decrypted));
}

export async function encryptJson(data, secretKey) {
  return seal(data, await derivedKey(secretKey));
}

export async function encryptJsonLegacy(data, secretKey) {
  return seal(data, await legacyKey(secretKey));
}

export async function decryptJsonDetailed(encoded, secretKey) {
  try {
    return { data: await open(encoded, await derivedKey(secretKey)), legacy: false };
  } catch {
    try {
      return { data: await open(encoded, await legacyKey(secretKey)), legacy: true };
    } catch {
      throw new Error("Stored credentials could not be decrypted with the current key. Please re-authenticate.");
    }
  }
}

export async function decryptJson(encoded, secretKey) {
  return (await decryptJsonDetailed(encoded, secretKey)).data;
}

export async function readStoredCredentials(storage, secretKey) {
  const encrypted = await storage.get("credentials");
  if (!encrypted) return null;
  const { data, legacy } = await decryptJsonDetailed(encrypted, secretKey);
  if (legacy) await storage.put("credentials", await encryptJson(data, secretKey));
  return data;
}

export async function upgradeGrantProps(props, secretKey, clearStore) {
  if (!props?.encryptedCredentials || !secretKey) return null;
  const { data, legacy } = await decryptJsonDetailed(props.encryptedCredentials, secretKey);
  if (!data?.email || !data?.password) return null;
  if (!legacy && !props.grantId) return null;
  const next = { ...props };
  if (legacy) next.encryptedCredentials = await encryptJson(data, secretKey);
  if (props.grantId) {
    await clearStore(props.grantId);
    delete next.grantId;
  }
  return next;
}
