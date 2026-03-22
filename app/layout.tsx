import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Board Candidate Matcher',
  description: 'AI-powered board candidate search',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
