import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "light";
type Size = "sm" | "md" | "lg";

const variants: Record<Variant, string> = {
  primary: "bg-navy-700 text-white hover:bg-navy-800 shadow-sm",
  secondary: "bg-white text-zinc-800 border border-zinc-300 hover:bg-zinc-50 hover:border-zinc-400 shadow-xs",
  ghost: "text-zinc-700 hover:bg-zinc-100",
  danger: "bg-white text-red-700 border border-red-200 hover:bg-red-50",
  light: "bg-white text-navy-800 hover:bg-navy-50 shadow-sm",
};
const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px] gap-1.5",
  md: "h-10 px-4 text-sm gap-2",
  lg: "h-12 px-6 text-[15px] gap-2",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra?: string) {
  return cn(
    "inline-flex items-center justify-center whitespace-nowrap rounded-lg font-semibold transition disabled:pointer-events-none disabled:opacity-50",
    variants[variant],
    sizes[size],
    extra,
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: Size }) {
  return <button className={buttonClass(variant, size, className)} {...props} />;
}

export function ButtonLink({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}

type Tone = "gray" | "navy" | "green" | "amber" | "red" | "blue" | "violet";
const tones: Record<Tone, string> = {
  gray: "bg-zinc-100 text-zinc-700 ring-zinc-200",
  navy: "bg-navy-50 text-navy-700 ring-navy-200",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  blue: "bg-sky-50 text-sky-700 ring-sky-200",
  violet: "bg-violet-50 text-violet-700 ring-violet-200",
};

export function Badge({ tone = "gray", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export const decisionTone: Record<string, Tone> = {
  PENDING: "gray",
  INTERVIEW: "blue",
  ACCEPTED: "green",
  WAITLISTED: "amber",
  REJECTED: "red",
};
export const formStatusTone: Record<string, Tone> = { DRAFT: "gray", OPEN: "green", CLOSED: "red" };
export const roleTone: Record<string, Tone> = { APPLICANT: "gray", REVIEWER: "violet", ADMIN: "navy" };

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("card", className)}>{children}</div>;
}

export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow ? <div className="eyebrow mb-1.5">{eyebrow}</div> : null}
        <h1 className="text-[26px] font-bold leading-tight tracking-tight text-navy-950">{title}</h1>
        {description ? <p className="mt-1.5 max-w-2xl text-[15px] text-zinc-600">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-white/60 px-6 py-14 text-center">
      <div className="mb-3 h-10 w-10 rounded-full bg-navy-50 ring-8 ring-navy-50/50" />
      <p className="text-[15px] font-semibold text-zinc-900">{title}</p>
      {body ? <p className="mt-1 max-w-sm text-sm text-zinc-500">{body}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function StatCard({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="card p-5">
      <div className="text-[13px] font-semibold text-zinc-500">{label}</div>
      <div className="mt-1 text-3xl font-bold tracking-tight text-navy-950">{value}</div>
      {sub ? <div className="mt-1 text-[13px] text-zinc-500">{sub}</div> : null}
    </div>
  );
}

export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
  required,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  htmlFor?: string;
  children: ReactNode;
  required?: boolean;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="label">
        {label}
        {required ? <span className="ml-0.5 text-red-600">*</span> : null}
      </label>
      {children}
      {error ? <p className="mt-1 text-[13px] font-medium text-red-600">{error}</p> : hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}

export function Notice({ tone = "navy", children }: { tone?: "navy" | "amber" | "red" | "green"; children: ReactNode }) {
  const styles = {
    navy: "border-navy-200 bg-navy-50 text-navy-900",
    amber: "border-amber-200 bg-amber-50 text-amber-900",
    red: "border-red-200 bg-red-50 text-red-800",
    green: "border-emerald-200 bg-emerald-50 text-emerald-900",
  };
  return <div className={cn("rounded-lg border px-4 py-3 text-sm", styles[tone])}>{children}</div>;
}

/** Decision pill; rejections show the stage they happened at. */
export function DecisionBadge({ decision, stage }: { decision: string; stage?: string | null }) {
  const labels: Record<string, string> = { PENDING: "Pending", INTERVIEW: "Interview", ACCEPTED: "Accepted", WAITLISTED: "Waitlisted", REJECTED: "Rejected" };
  return (
    <Badge tone={decisionTone[decision] ?? "gray"}>
      {labels[decision] ?? decision}
      {decision === "REJECTED" ? <span className="font-normal opacity-80">· {stage ?? "App review"}</span> : null}
    </Badge>
  );
}
