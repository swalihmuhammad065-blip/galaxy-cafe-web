import "./globals.css";

export const metadata = {
  title: "Galaxy Cafe - good things, made fresh",
  description: "Galaxy Cafe. Order fresh food and drinks.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
