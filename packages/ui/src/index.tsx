import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: Array<string | false | null | undefined>) {
  return twMerge(clsx(inputs));
}

const buttonVariants = cva(
  "inline-flex items-center justify-center rounded-full text-sm font-medium transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "bg-sky-400 px-4 py-2 text-slate-950 shadow-[0_10px_24px_rgba(56,189,248,0.2)] hover:bg-sky-300 focus-visible:ring-sky-300",
        secondary:
          "bg-white/[0.07] px-4 py-2 text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] hover:bg-white/[0.11] focus-visible:ring-white/30",
        ghost: "px-3 py-2 text-slate-300 hover:bg-white/[0.08] hover:text-white focus-visible:ring-white/20"
      },
      size: {
        default: "h-11",
        sm: "h-9 px-3 text-xs",
        lg: "h-12 px-6"
      }
    },
    defaultVariants: {
      variant: "default",
      size: "default"
    }
  }
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export function Card(props: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      className={cn(
        "rounded-[30px] border border-white/10 bg-white/[0.045] p-6 shadow-[0_18px_48px_rgba(15,23,42,0.16)] backdrop-blur-xl",
        props.className
      )}
    />
  );
}

export function Badge({ children, tone = "neutral" }: React.PropsWithChildren<{ tone?: "neutral" | "success" | "warning" | "danger" }>) {
  const toneClass = {
    neutral: "bg-white/10 text-slate-200",
    success: "bg-emerald-500/15 text-emerald-300",
    warning: "bg-amber-500/15 text-amber-300",
    danger: "bg-rose-500/15 text-rose-300"
  }[tone];
  return <span className={cn("rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em]", toneClass)}>{children}</span>;
}

export function SectionHeader(input: { eyebrow: string; title: string; description: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
      <div className="max-w-3xl space-y-3">
        <p className="text-xs font-semibold uppercase tracking-[0.28em] text-sky-200">{input.eyebrow}</p>
        <h2 className="text-3xl font-semibold tracking-tight text-white sm:text-[2.15rem]">{input.title}</h2>
        <p className="max-w-2xl text-sm leading-7 text-slate-400">{input.description}</p>
      </div>
      {input.action}
    </div>
  );
}

export function StatCard(input: { label: string; value: string; helper: string }) {
  return (
    <Card className="space-y-3">
      <p className="text-xs uppercase tracking-[0.22em] text-slate-500">{input.label}</p>
      <p className="text-4xl font-semibold text-white">{input.value}</p>
      <p className="text-sm leading-6 text-slate-400">{input.helper}</p>
    </Card>
  );
}
