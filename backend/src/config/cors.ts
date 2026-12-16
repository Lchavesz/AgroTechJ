import { CorsOptions } from "cors";

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, "");
}

function wildcardToRegex(pattern: string): RegExp {
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, "[^/]+");
  return new RegExp(`^${escaped}$`, "i");
}

/**
 * Verifica se uma origem HTTP está autorizada pela lista configurada.
 */
export function isOriginAllowed(
  requestOrigin: string | undefined,
  rawAllowedOrigins?: string
): boolean {
  if (!requestOrigin) {
    return true;
  }

  const configured = (rawAllowedOrigins || "").trim();
  if (!configured || configured === "*") {
    return true;
  }

  const normalizedRequest = normalizeOrigin(requestOrigin);
  const allowedList = configured
    .split(",")
    .map(normalizeOrigin)
    .filter(Boolean);

  if (allowedList.length === 0 || allowedList.includes("*")) {
    return true;
  }

  return allowedList.some((allowed) => {
    if (allowed.includes("*")) {
      return wildcardToRegex(allowed).test(normalizedRequest);
    }
    return allowed === normalizedRequest;
  });
}

/**
 * Monta as opções de CORS para o Express com suporte ao frontend na Vercel e desenvolvimento local.
 */
export function buildCorsOptions(
  rawAllowedOrigins = process.env.CORS_ORIGIN || process.env.FRONTEND_URL
): CorsOptions {
  return {
    origin: (requestOrigin, callback) => {
      if (isOriginAllowed(requestOrigin, rawAllowedOrigins)) {
        return callback(null, true);
      }
      return callback(
        new Error(`Origem não autorizada pelo CORS: ${requestOrigin}`)
      );
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  };
}
