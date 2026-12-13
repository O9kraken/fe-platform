import { origin } from "./posts";

export const metadata = {
  metadataBase: new URL(origin),
  title: { default: "Учебная студия", template: "%s — Учебная студия" },
  description: "Учебный пример блога",
};

export default function RootLayout({ children }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
