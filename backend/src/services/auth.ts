import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Request, RequestHandler } from "express";
import { ApiError, type GoogleAuthConfig, type GoogleUserInfo, type Profile } from "../types.ts";
import type { Repository } from "../repository/repository.ts";

declare module "express-serve-static-core" {
  interface Request {
    studentId?: string;
  }
}

const scrypt = promisify(scryptCallback);

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64) as Buffer;
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex || !/^[a-f\d]+$/i.test(saltHex) || !/^[a-f\d]+$/i.test(hashHex)) return false;
  const salt = Buffer.from(saltHex, "hex");
  const expected = Buffer.from(hashHex, "hex");
  if (salt.length !== 16 || expected.length !== 64) return false;
  const actual = await scrypt(password, salt, 64) as Buffer;
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function bearerToken(request: Request): string | undefined {
  const header = request.header("authorization");
  if (!header) return undefined;
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match?.[1];
}

export function studentIdOf(request: Request): string {
  if (!request.studentId) {
    throw new ApiError(401, "UNAUTHENTICATED", "Sign in with your student account to continue.");
  }
  return request.studentId;
}

export function createRequireAuth(repository: Repository): RequestHandler {
  return async (request, _response, next) => {
    try {
      const token = bearerToken(request);
      const studentId = token ? await repository.getStudentIdForSession(token) : undefined;
      if (!studentId) {
        next(new ApiError(401, "UNAUTHENTICATED", "Sign in with your student account to continue."));
        return;
      }
      request.studentId = studentId;
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function authPayload(token: string, profile: Profile) {
  return { token, profile };
}

export function createOptionalAuth(repository: Repository): RequestHandler {
  return async (request, _response, next) => {
    try {
      const token = bearerToken(request);
      if (token) {
        request.studentId = await repository.getStudentIdForSession(token);
      }
      next();
    } catch (_error) {
      next();
    }
  };
}

export function getGoogleAuthConfig(): GoogleAuthConfig {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || null;
  return {
    configured: Boolean(clientId),
    clientId,
  };
}

export async function verifyGoogleIdToken(
  idToken: string,
  expectedClientId?: string | null,
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<GoogleUserInfo> {
  const trimmed = idToken.trim();
  if (!trimmed) {
    throw new ApiError(400, "INVALID_FIELDS", "Google ID token must be a non-empty string.");
  }

  let res: globalThis.Response;
  try {
    res = await fetchFn(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(trimmed)}`);
  } catch {
    throw new ApiError(502, "GOOGLE_AUTH_UNAVAILABLE", "Unable to verify Google ID token right now. Please try again.");
  }

  if (!res.ok) {
    throw new ApiError(401, "INVALID_GOOGLE_TOKEN", "Invalid or expired Google ID token.");
  }

  const payload = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!payload || typeof payload !== "object") {
    throw new ApiError(401, "INVALID_GOOGLE_TOKEN", "Invalid Google token response.");
  }

  const uid = typeof payload.sub === "string" ? payload.sub.trim() : "";
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const emailVerified = payload.email_verified === true || payload.email_verified === "true";
  const aud = typeof payload.aud === "string" ? payload.aud.trim() : "";

  if (!uid || !email) {
    throw new ApiError(401, "INVALID_GOOGLE_TOKEN", "Google token is missing required user identity fields.");
  }
  if (!emailVerified) {
    throw new ApiError(401, "GOOGLE_EMAIL_UNVERIFIED", "Your Google account email is not verified.");
  }
  if (expectedClientId && aud !== expectedClientId) {
    throw new ApiError(401, "INVALID_GOOGLE_TOKEN", "Google ID token audience does not match this application.");
  }

  const rawName = typeof payload.name === "string" ? payload.name.trim() : "";
  const name = rawName || email.split("@")[0] || "Google Student";

  return {
    uid,
    email,
    name,
    emailVerified: true,
  };
}
