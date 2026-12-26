/**
 * Security headers middleware.
 *
 * Configures helmet with a strict policy that satisfies the ai-net
 * security requirements:
 *
 *  - Content-Security-Policy  — `script-src 'self' '<nonce>'`
 *  - Strict-Transport-Security — 1 year, includeSubDomains
 *  - X-Frame-Options           — DENY
 *  - Referrer-Policy           — strict-origin
 *
 * A fresh cryptographic nonce is generated for every request and
 * attached to `res.locals.cspNonce` so server-rendered templates can
 * include it in inline `<script nonce="…">` elements.
 *
 * Usage:
 *   import { securityHeadersMiddleware } from './securityHeaders';
 *   app.use(...securityHeadersMiddleware());
 */

import helmet from "helmet";
import { randomBytes } from "crypto";
import type { Request, Response, NextFunction, RequestHandler } from "express";

// ── Nonce generator ───────────────────────────────────────────────────────────

/**
 * Generates a cryptographically random 128-bit base64url nonce.
 * Base64url avoids characters that need HTML-attribute escaping.
 */
export function generateCspNonce(): string {
  return randomBytes(16).toString("base64url");
}

// ── Nonce middleware ──────────────────────────────────────────────────────────

/**
 * Per-request nonce injection.
 *
 * Must be mounted BEFORE the helmet handler so the nonce is available
 * when helmet reads `res.locals.cspNonce` to build the CSP header.
 */
export function cspNonceMiddleware(): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    res.locals.cspNonce = generateCspNonce();
    next();
  };
}

// ── Helmet configuration ──────────────────────────────────────────────────────

export interface SecurityHeadersOptions {
  /**
   * Override the HSTS max-age in seconds.
   * Default: 31 536 000 (1 year).
   */
  hstsMaxAge?: number;
  /**
   * When true, the HSTS header is omitted (e.g. in development where the
   * server is not behind TLS). Default: false.
   */
  disableHsts?: boolean;
}

/**
 * Returns an array of Express middleware that:
 *  1. Generates a per-request CSP nonce and stores it on `res.locals.cspNonce`.
 *  2. Applies a helmet configuration with CSP, HSTS, X-Frame-Options, and
 *     Referrer-Policy.
 *
 * Mount the array with `app.use(...securityHeadersMiddleware())`.
 */
export function securityHeadersMiddleware(
  opts: SecurityHeadersOptions = {},
): RequestHandler[] {
  const hstsMaxAge = opts.hstsMaxAge ?? 31_536_000; // 1 year
  const disableHsts = opts.disableHsts ?? false;

  const nonceHandler = cspNonceMiddleware();

  const helmetHandler = helmet({
    // ── Content-Security-Policy ───────────────────────────────────────────
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          // The nonce function is called per-request by helmet; it reads the
          // value we placed on res.locals in the preceding nonce middleware.
          (_req: Request, res: Response) => `'nonce-${res.locals.cspNonce as string}'`,
        ],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        mediaSrc: ["'self'"],
        frameSrc: ["'none'"],
      },
    },

    // ── Strict-Transport-Security ─────────────────────────────────────────
    strictTransportSecurity: disableHsts
      ? false
      : {
          maxAge: hstsMaxAge,
          includeSubDomains: true,
        },

    // ── X-Frame-Options ───────────────────────────────────────────────────
    frameguard: { action: "deny" },

    // ── Referrer-Policy ───────────────────────────────────────────────────
    referrerPolicy: { policy: "strict-origin" },

    // ── Other sensible helmet defaults (kept) ─────────────────────────────
    xContentTypeOptions: true,
    xDnsPrefetchControl: { allow: false },
    xDownloadOptions: true,
    xPermittedCrossDomainPolicies: { permittedPolicies: "none" },
    crossOriginEmbedderPolicy: false, // may break third-party API responses
    crossOriginResourcePolicy: { policy: "same-origin" },
  });

  return [nonceHandler, helmetHandler];
}
