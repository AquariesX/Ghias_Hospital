import { isDemoMode } from "@/lib/app-mode";
import DemoExitButton from "./DemoExitButton";

export default function DemoBanner() {
  if (!isDemoMode()) return null;

  return (
    <div className="print:hidden w-full bg-slate-800 text-slate-100 border-b border-slate-700">
      <div className="px-3 sm:px-5 py-1.5 flex items-center justify-between gap-3">
        <p className="text-[11px] sm:text-xs font-medium tracking-wide">
          Demo Environment — All records are fictional.
        </p>
        <DemoExitButton />
      </div>
    </div>
  );
}
