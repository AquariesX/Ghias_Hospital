"use client";

import { useState } from "react";

export default function DemoExitButton() {
  const [exiting, setExiting] = useState(false);

  const exitDemo = async () => {
    try {
      setExiting(true);
      await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    } finally {
      window.location.href = new URL("/login", window.location.origin).toString();
    }
  };

  return (
    <button
      type="button"
      onClick={() => void exitDemo()}
      disabled={exiting}
      className="shrink-0 text-[11px] sm:text-xs font-semibold text-teal-200 hover:text-white underline-offset-2 hover:underline disabled:opacity-60"
    >
      {exiting ? "Exiting..." : "Exit Demo"}
    </button>
  );
}
