/**
 * Integration tests for the security headers middleware.
 *
 * Strategy:
 *  - Mount the middleware on a minimal express app.
 *  - Use supertest to fire real HTTP requests and inspect response headers.
 *  - Assert that every required header is present and has the expected value.
 *  - Verify per-request nonce generation and that it appears in the CSP.
 */

import express, { type Request, type Response } from "express";
import request from "supertest";
import {
  securityHeadersMiddleware,
  cspNonceMiddleware,
  generateCspNonce,
} from "./securityHeaders";

// ── Helpers ───────────────────────────────────────────────────────────────────

function buildApp(opts: Parameters<typeof securityHeadersMiddleware>[0] = {}) {
  const app = express();
  app.use(...securityHeadersMiddleware(opts));
  app.get("/test", (_req: Request, res: Response) => {
    res.json({ nonce: res.locals.cspNonce });
  });
  return app;
}

// ─────────────────────────────────────────────────────────────────────────────
//  generateCspNonce
// ─────────────────────────────────────────────────────────────────────────────

describe("generateCspNonce", () => {
  it("returns a non-empty string", () => {
    expect(typeof generateCspNonce()).toBe("string");
    expect(generateCspNonce().length).toBeGreaterThan(0);
  });

  it("produces unique values across calls", () => {
    const values = new Set(Array.from({ length: 50 }, () => generateCspNonce()));
    expect(values.size).toBe(50);
  });

  it("contains only base64url-safe characters", () => {
    // base64url uses A-Z, a-z, 0-9, -, _  (no + / = padding)
    expect(generateCspNonce()).toMatch(/^[A-Za-z0-9\-_]+$/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  cspNonceMiddleware unit
// ─────────────────────────────────────────────────────────────────────────────

describe("cspNonceMiddleware", () => {
  it("attaches cspNonce to res.locals", () => {
    const app = express();
    app.use(cspNonceMiddleware());
    app.get("/", (_req, res) => {
      res.json({ nonce: res.locals.cspNonce });
    });

    return request(app)
      .get("/")
      .expect(200)
      .then((res) => {
        expect(typeof (res.body as { nonce: unknown }).nonce).toBe("string");
        expect((res.body as { nonce: string }).nonce.length).toBeGreaterThan(0);
      });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  Content-Security-Policy header
// ─────────────────────────────────────────────────────────────────────────────

describe("securityHeadersMiddleware — Content-Security-Policy", () => {
  it("sets the content-security-policy header", async () => {
    const app = buildApp();
    const res = await request(app).get("/test");
    expect(res.headers["content-security-policy"]).toBeDefined();
  });

  it("includes script-src 'self' in the CSP", async () => {
    const app = buildApp();
    const res = await request(app).get("/test");
    const csp = res.headers["content-security-policy"] as string;
    expect(csp).toContain("script-src");
    expect(csp).toContain("'self'");
  });

  it("includes a nonce in the script-src directive", async () => {
    const app = buildApp();
    const res = await request(app).get("/test");
    const csp = res.headers["content-security-policy"] as string;
    expect(csp).toMatch(/'nonce-[A-Za-z0-9\-_]+'/);
  });

  it("includes frame-ancestors or object-src 'none' to block framing", async () => {
    const app = buildApp();
    const res = await request(app).get("/test");
    const csp = res.headers["content-security-policy"] as string;
    // object-src 'none' is in our directives
    expect(csp).toContain("object-src 'none'");
  });

  it("generates a fresh nonce on every request", async () => {
    const app = buildApp();
    const [res1, res2] = await Promise.all([
      request(app).get("/test"),
      request(app).get("/test"),
    ]);

    const csp1 = res1.headers["content-security-policy"] as string;
    const csp2 = res2.headers["content-security-policy"] as string;

    // Extract nonce values from each response's CSP
    const nonceMatch1 = csp1.match(/'nonce-([A-Za-z0-9\-_]+)'/);
    const nonceMatch2 = csp2.match(/'nonce-([A-Za-z0-9\-_]+)'/);

    expect(nonceMatch1).not.toBeNull();
    expect(nonceMatch2).not.toBeNull();
    expect(nonceMatch1![1]).not.toBe(nonceMatch2![1]);
  });

  it("exposes the nonce on res.locals.cspNonce", async () => {
    const app = buildApp();
    const res = await request(app).get("/test");
    const body = res.body as { nonce: string };
    expect(typeof body.nonce).toBe("string");
    expect(body.nonce.length).toBeGreaterThan(0);
  });

  it("nonce in res.locals matches nonce in CSP header", async () => {
    const app = buildApp();
    const res = await request(app).get("/test");
    const csp = res.headers["content-security-policy"] as string;
    const body = res.body as { nonce: string };
    expect(csp).toContain(`'nonce-${body.nonce}'`);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  Strict-Transport-Security header
// ─────────────────────────────────────────────────────────────────────────────

describe("securityHeadersMiddleware — Strict-Transport-Security", () => {
  it("sets the strict-transport-security header", async () => {
    const app = buildApp();
    const res = await request(app).get("/test");
    expect(res.headers["strict-transport-security"]).toBeDefined();
  });

  it("includes max-age of 31536000 (1 year)", async () => {
    const app = buildApp();
    const res = await request(app).get("/test");
    const hsts = res.headers["strict-transport-security"] as string;
    expect(hsts).toContain("max-age=31536000");
  });

  it("includes includeSubDomains", async () => {
    const app = buildApp();
    const res = await request(app).get("/test");
    const hsts = res.headers["strict-transport-security"] as string;
    expect(hsts.toLowerCase()).toContain("includesubdomains");
  });

  it("omits HSTS when disableHsts option is true", async () => {
    const app = buildApp({ disableHsts: true });
    const res = await request(app).get("/test");
    expect(res.headers["strict-transport-security"]).toBeUndefined();
  });

  it("respects a custom hstsMaxAge option", async () => {
    const app = buildApp({ hstsMaxAge: 7_776_000 }); // 90 days
    const res = await request(app).get("/test");
    const hsts = res.headers["strict-transport-security"] as string;
    expect(hsts).toContain("max-age=7776000");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  X-Frame-Options header
// ─────────────────────────────────────────────────────────────────────────────

describe("securityHeadersMiddleware — X-Frame-Options", () => {
  it("sets x-frame-options header", async () => {
    const app = buildApp();
    const res = await request(app).get("/test");
    expect(res.headers["x-frame-options"]).toBeDefined();
  });

  it("sets x-frame-options to DENY", async () => {
    const app = buildApp();
    const res = await request(app).get("/test");
    expect(res.headers["x-frame-options"]).toBe("DENY");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  Referrer-Policy header
// ─────────────────────────────────────────────────────────────────────────────

describe("securityHeadersMiddleware — Referrer-Policy", () => {
  it("sets the referrer-policy header", async () => {
    const app = buildApp();
    const res = await request(app).get("/test");
    expect(res.headers["referrer-policy"]).toBeDefined();
  });

  it("sets referrer-policy to strict-origin", async () => {
    const app = buildApp();
    const res = await request(app).get("/test");
    expect(res.headers["referrer-policy"]).toBe("strict-origin");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  X-Content-Type-Options header
// ─────────────────────────────────────────────────────────────────────────────

describe("securityHeadersMiddleware — X-Content-Type-Options", () => {
  it("sets x-content-type-options to nosniff", async () => {
    const app = buildApp();
    const res = await request(app).get("/test");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  Factory
// ─────────────────────────────────────────────────────────────────────────────

describe("securityHeadersMiddleware — factory", () => {
  it("returns an array of two handlers", () => {
    const handlers = securityHeadersMiddleware();
    expect(Array.isArray(handlers)).toBe(true);
    expect(handlers).toHaveLength(2);
    handlers.forEach((h) => expect(typeof h).toBe("function"));
  });

  it("all returned handlers are Express middleware functions (arity ≥ 2)", () => {
    securityHeadersMiddleware().forEach((h) => {
      expect(h.length).toBeGreaterThanOrEqual(2);
    });
  });
});
