import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "LearnProof — Prove learning. Not just answers.",
  description:
    "Independent learning checks, focused retrieval practice, and delayed retention insights.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
