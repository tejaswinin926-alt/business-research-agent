import type { ReactNode } from "react";

export type BadgeVariant =
  | "neutral"
  | "accent"
  | "verified"
  | "partially_verified"
  | "contradicted"
  | "unverified"
  | "fact"
  | "inference"
  | "recommendation";

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral: "border-stone-200 bg-stone-100 text-stone-700",
  accent: "border-orange-200 bg-orange-50 text-orange-700",
  verified: "border-emerald-200 bg-emerald-50 text-emerald-800",
  partially_verified: "border-amber-200 bg-amber-50 text-amber-800",
  contradicted: "border-rose-200 bg-rose-50 text-rose-800",
  unverified: "border-slate-200 bg-slate-100 text-slate-700",
  fact: "border-stone-300 bg-stone-100 text-stone-800",
  inference: "border-sky-200 bg-sky-50 text-sky-800",
  recommendation: "border-orange-200 bg-orange-50 text-orange-800",
};

interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
}

export function Badge({
  variant = "neutral",
  children,
  className = "",
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium tracking-tight ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {children}
    </span>
  );
}
