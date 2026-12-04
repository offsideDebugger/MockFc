import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CMAT Mock Lab",
  description:
    "Turn CMAT question-paper PDFs into timed mock tests with scoring, review and response sheets.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-paper font-sans text-zinc-900 antialiased">{children}</body>
    </html>
  );
}
