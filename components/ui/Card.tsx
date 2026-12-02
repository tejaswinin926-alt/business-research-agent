import type { ReactNode } from "react";

interface CardProps {
  id?: string;
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Card({
  id,
  title,
  subtitle,
  action,
  children,
  className = "",
}: CardProps) {
  return (
    <section
      id={id}
      className={`print-break-inside-avoid rounded-xl border border-[#E5E4DF] bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)] sm:p-6 ${className}`}
    >
      {(title || subtitle || action) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-[#F0EFEA] pb-3.5">
          <div>
            {title && (
              <h2 className="text-base font-semibold tracking-tight text-stone-900">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="mt-0.5 text-sm text-stone-500">{subtitle}</p>
            )}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </header>
      )}
      {children}
    </section>
  );
}
