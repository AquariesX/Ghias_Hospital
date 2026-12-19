export type AppMode = "production" | "demo";

/** Demo mode is opt-in. Any value other than "demo" is production. */
export function getAppMode(): AppMode {
  return process.env.APP_MODE === "demo" ? "demo" : "production";
}

export function isDemoMode(): boolean {
  return getAppMode() === "demo";
}

export const DEMO_SESSION_HOURS = 2;
export const DEMO_MARKER_IDENTITY = "ghias-hospital-demo";
