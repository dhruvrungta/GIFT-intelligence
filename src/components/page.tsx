import type { ReactNode } from "react";
import { META } from "../lib/data";
import { fmtDate } from "../lib/format";
import { cx } from "./ui";

export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("px-3 py-4 lg:px-6 lg:py-5 max-w-[1600px] mx-auto", className)}>{children}</div>;
}

export function PageHeader({ title, sub, actions, meta }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; meta?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="text-sm text-mute mt-1 max-w-3xl">{sub}</p>}
        {meta && <div className="mt-1.5 text-xs text-faint">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function AsOf() {
  return <span>Research snapshot {fmtDate(META.asOf)} · IFSCA register observed {fmtDate(META.registerObserved)}</span>;
}
