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
