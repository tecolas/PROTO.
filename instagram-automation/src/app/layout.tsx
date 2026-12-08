import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Insta Scheduler", template: "%s · Insta Scheduler" },
  description: "Automação de marketing e publicações para Instagram via API oficial da Meta.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
