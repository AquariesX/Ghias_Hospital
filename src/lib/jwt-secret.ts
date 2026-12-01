/**
 * Shared JWT secret resolution for auth helpers and middleware.
 * Development may fall back to a fixed secret; production requires JWT_SECRET.
 */
const DEV_FALLBACK = "gias_hospital_super_secret_jwt_key_2026_phase1_secure";

export function getJwtSecretKey(): Uint8Array {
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
