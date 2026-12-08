import { Hono } from "hono";
import { landingPage, loginPage, privacyPage, errorPage } from "./pages.js";
import { ThingsCloudClient } from "./things-client.js";
import { encryptJson } from "./credential-crypto.js";

const app = new Hono();

app.get("/icon-512.png", async (c) => c.env.ASSETS ? c.env.ASSETS.fetch(c.req.raw) : c.notFound());
app.get("/icon-1024.png", async (c) => c.env.ASSETS ? c.env.ASSETS.fetch(c.req.raw) : c.notFound());
app.get("/icon-192.png", async (c) => c.env.ASSETS ? c.env.ASSETS.fetch(c.req.raw) : c.notFound());
app.get("/apple-touch-icon.png", async (c) => c.env.ASSETS ? c.env.ASSETS.fetch(c.req.raw) : c.notFound());
app.get("/favicon.ico", async (c) => c.env.ASSETS ? c.env.ASSETS.fetch(c.req.raw) : c.notFound());
app.get("/favicon-32x32.png", async (c) => c.env.ASSETS ? c.env.ASSETS.fetch(c.req.raw) : c.notFound());
app.get("/favicon-16x16.png", async (c) => c.env.ASSETS ? c.env.ASSETS.fetch(c.req.raw) : c.notFound());
app.get("/robots.txt", async (c) => c.env.ASSETS ? c.env.ASSETS.fetch(c.req.raw) : c.notFound());
app.get("/sitemap.xml", async (c) => c.env.ASSETS ? c.env.ASSETS.fetch(c.req.raw) : c.notFound());

app.get("/", (c) => c.html(landingPage()));
app.get("/privacy", (c) => c.html(privacyPage()));

app.get("/authorize", async (c) => {
  let oauthReqInfo;
  try {
    oauthReqInfo = await c.env.OAUTH_PROVIDER.parseAuthRequest(c.req.raw);
  } catch (err) {
    console.error("parseAuthRequest error:", err);
    return c.html(errorPage("Invalid authorization request. Please try connecting from your AI client again."), 400);
  }

  if (!oauthReqInfo?.clientId) {
    return c.html(errorPage("Missing OAuth client id."), 400);
  }

  const client = await c.env.OAUTH_PROVIDER.lookupClient(oauthReqInfo.clientId);
  const clientName = client?.clientName || oauthReqInfo.clientId;

  const consentId = crypto.randomUUID();
  if (c.env.OAUTH_KV) {
    await c.env.OAUTH_KV.put(`consent:${consentId}`, JSON.stringify(oauthReqInfo), {
      expirationTtl: 900,
    });
  }

  const queryParams = Object.fromEntries(new URL(c.req.url).searchParams.entries());
  return c.html(loginPage({ clientName, consentId, queryParams }));
});

app.post("/authorize/login", async (c) => {
  let oauthParams = {};
  let email = "";
  let password = "";
  let consentId = "";

  try {
    const body = await c.req.parseBody();
    email = (body.email || "").toString().trim();
    password = (body.password || "").toString();
    consentId = (body.consentId || "").toString().trim();
    const oauthParamsRaw = body.oauthParams ? decodeURIComponent(body.oauthParams.toString()) : "{}";
    try {
      oauthParams = JSON.parse(oauthParamsRaw);
    } catch (_) {}

    if (!email || !password) {
      return c.html(
        loginPage({
          clientName: "AI Assistant",
          consentId,
          queryParams: oauthParams,
          error: "Email and password are required.",
        }),
        400
      );
    }

    // Validate the OAuth request first so this endpoint cannot be used to test whether a password is right.
    let oauthReqInfo = null;
    if (consentId && c.env.OAUTH_KV) {
      try {
        const stored = await c.env.OAUTH_KV.get(`consent:${consentId}`);
        if (stored) {
          oauthReqInfo = JSON.parse(stored);
        }
      } catch (kvErr) {
        console.error("Failed to read consent from KV:", kvErr);
      }
    }

    if (!oauthReqInfo) {
      const authUrl = new URL(`${c.env.CONNECTOR_BASE_URL || "https://things3mcp.org"}/authorize`);
      for (const [k, v] of Object.entries(oauthParams)) {
        authUrl.searchParams.set(k, v);
      }

      const dummyReq = new Request(authUrl.toString(), {
        headers: c.req.raw.headers,
      });

      try {
        oauthReqInfo = await c.env.OAUTH_PROVIDER.parseAuthRequest(dummyReq);
      } catch (_) {
        oauthReqInfo = null;
      }
    }

    if (!oauthReqInfo?.clientId) {
      return c.html(errorPage("Authorization request expired or invalid. Please restart connection from your AI client."), 400);
    }

    let accountInfo;
    try {
      const client = new ThingsCloudClient({ email, password });
      accountInfo = await client.validateAndFetchAccount();
    } catch (err) {
      return c.html(
        loginPage({
          clientName: "AI Assistant",
          consentId,
          queryParams: oauthParams,
          error: err.message || "Failed to authenticate with Things Cloud. Please check your email and password.",
        }),
        401
      );
    }

    const encryptedCredentials = await encryptJson(
      {
        email,
        password,
        historyKey: accountInfo.historyKey,
        mailDropEmail: accountInfo.mailDropEmail,
      },
      c.env.DATA_ENCRYPTION_KEY
    );

    const scopes = Array.isArray(oauthReqInfo.scope)
      ? oauthReqInfo.scope
      : (typeof oauthReqInfo.scope === "string" ? oauthReqInfo.scope.split(" ").filter(Boolean) : ["read", "write"]);

    const { redirectTo } = await c.env.OAUTH_PROVIDER.completeAuthorization({
      request: oauthReqInfo,
      userId: email,
      metadata: {
        authorizedAt: new Date().toISOString(),
        email,
      },
      scope: scopes.length > 0 ? scopes : ["read", "write"],
      props: {
        email,
        historyKey: accountInfo.historyKey,
        encryptedCredentials,
      },
    });

    if (consentId && c.env.OAUTH_KV) {
      c.executionCtx.waitUntil(c.env.OAUTH_KV.delete(`consent:${consentId}`));
    }

    return c.redirect(redirectTo, 302);
  } catch (err) {
    console.error("OAuth authorization error:", err);
    return c.html(
      loginPage({
        clientName: "AI Assistant",
        consentId,
        queryParams: oauthParams,
        error: `Authorization error: ${err.message || "An unexpected error occurred."}`,
      }),
      500
    );
  }
});

export { app as ThingsHandler };
