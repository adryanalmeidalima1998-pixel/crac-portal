import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Portal CRAC",
    short_name: "CRAC",
    description: "Portal de gestão do Clube Recreativo e Atlético Catalano",
    lang: "pt-BR",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f7f7f5",
    theme_color: "#0b2545",
    icons: [
      { src: "/app-icons/crac-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app-icons/crac-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app-icons/crac-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
