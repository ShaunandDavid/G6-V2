import type { Metadata } from "next";
import Link from "next/link";
import type { Route } from "next";
import { Orbitron, Sora } from "next/font/google";
import "./globals.css";

const sora = Sora({
  subsets: ["latin"],
  variable: "--font-sans"
});

const orbitron = Orbitron({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["500", "700"]
});

export const metadata: Metadata = {
  title: "XenTeck Shield G6",
  description: "Premium intake conversion platform for personal injury firms."
};

const nav = [
  { href: "/", label: "Overview" },
  { href: "/demo", label: "Demo" },
  { href: "/proof", label: "Proof" },
  { href: "/intake-snippet", label: "Intake Flow" },
  { href: "/staff", label: "Staff" }
] as const satisfies Array<{ href: Route; label: string }>;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${sora.variable} ${orbitron.variable}`}>
      <body className="font-sans antialiased">
        <div className="mx-auto min-h-screen max-w-6xl px-4 pb-20 pt-5 sm:px-6 lg:px-8">
          <header className="sticky top-4 z-50 mb-12 rounded-[30px] border border-white/10 bg-slate-950/70 px-4 py-4 shadow-[0_24px_70px_rgba(15,23,42,0.22)] backdrop-blur-xl sm:px-5">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <p className="font-display text-center text-xs uppercase tracking-[0.34em] text-sky-200 md:text-left">
                XENTECK SHIELD G6
              </p>
              <div className="flex justify-center md:justify-end">
                <nav className="flex flex-wrap items-center justify-center gap-1 rounded-full border border-white/10 bg-white/[0.04] p-1.5 text-sm text-slate-300">
                  {nav.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="rounded-full px-4 py-2.5 text-sm font-medium transition hover:bg-white/[0.09] hover:text-white"
                    >
                      {item.label}
                    </Link>
                  ))}
                </nav>
              </div>
            </div>
          </header>
          <div className="page-shell">{children}</div>
        </div>
      </body>
    </html>
  );
}
