import type { Metadata, Viewport } from "next";

import { PortalInstalavel } from "@/components/instalar-app";
import "./globals.css";
import "./mobile.css";
import "./portal.css";
import "./colecoes.css";

export const metadata: Metadata = {
  title: { default: "CRAC · Portal de Gestão", template: "%s · CRAC" },
  description: "Portal de gestão do Clube Recreativo e Atlético Catalano",
  robots: { index: false, follow: false },
  applicationName: "Portal CRAC",
  appleWebApp: {
    capable: true,
    title: "Portal CRAC",
    statusBarStyle: "black-translucent",
  },
  other: { "apple-mobile-web-app-capable": "yes" },
  icons: {
    icon: [
      { url: "/favicon.ico?v=2", type: "image/x-icon", sizes: "16x16 32x32 48x48" },
      { url: "/app-icons/crac-tab-16.png", type: "image/png", sizes: "16x16" },
      { url: "/app-icons/crac-tab-32.png", type: "image/png", sizes: "32x32" },
      { url: "/app-icons/crac-tab-48.png", type: "image/png", sizes: "48x48" },
    ],
    shortcut: "/favicon.ico?v=2",
    apple: {
      url: "/app-icons/crac-apple-180.png",
      sizes: "180x180",
      type: "image/png",
    },
  },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#0b2545",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR">
      <body>
        <PortalInstalavel>{children}</PortalInstalavel>
      </body>
    </html>
  );
}
