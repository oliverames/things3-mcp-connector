import { DurableObject } from "cloudflare:workers";
import { encryptJson, decryptJson, readStoredCredentials } from "./credential-crypto.js";

export { encryptJson, decryptJson };

export class OAuthCredentials extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;
  }

  async setCredentials(credentials) {
    const encrypted = await encryptJson(credentials, this.env.DATA_ENCRYPTION_KEY);
    await this.ctx.storage.put("credentials", encrypted);
    return { ok: true };
  }

  async getCredentials() {
    return readStoredCredentials(this.ctx.storage, this.env.DATA_ENCRYPTION_KEY);
  }

  async clear() {
    await this.ctx.storage.deleteAll();
    return { ok: true };
  }
}
