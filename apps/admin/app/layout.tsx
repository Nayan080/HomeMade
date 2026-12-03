import type { Metadata } from "next";
import "./globals.css";
import "./experience.css";

export const metadata: Metadata = { title: "Nani’s Nuskha | Owner Console", robots: { index: false, follow: false } };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en-IN"><body>{children}</body></html>;
}
