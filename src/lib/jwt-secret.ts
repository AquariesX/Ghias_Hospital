import { isDemoMode } from "./app-mode";

/**
 * Shared JWT secret resolution for auth helpers and middleware.
 * Demo deployments must use DEMO_JWT_SECRET (never the hospital production secret).
 */
const DEV_FALLBACK = "gias_hospital_super_secret_jwt_key_2026_phase1_secure";
const DEMO_DEV_FALLBACK = "gias_hospital_demo_jwt_dev_only_not_for_production";

export function getJwtSecretKey(): Uint8Array {
  if (isDemoMode()) {
    const demoSecret = process.env.DEMO_JWT_SECRET?.trim();
    if (demoSecret) {
      return new TextEncoder().encode(demoSecret);
    }
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "DEMO_JWT_SECRET is required when APP_MODE=demo in production."
      );
    }
    return new TextEncoder().encode(DEMO_DEV_FALLBACK);
  }

  const fromEnv = process.env.JWT_SECRET?.trim();
  if (fromEnv) {
    return new TextEncoder().encode(fromEnv);
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "JWT_SECRET environment variable is required in production. Refusing to sign/verify sessions with a hardcoded fallback."
    );
  }

  return new TextEncoder().encode(DEV_FALLBACK);
}
