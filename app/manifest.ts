import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "OriCal — Le gare di orienteering in Italia",
    short_name: "OriCal",
    description:
      "Gare FISO di orienteering sulla mappa, profilo atleta e risultati. Funziona in locale sul telefono, anche senza campo.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "fullscreen",
    display_override: ["fullscreen", "standalone"],
    orientation: "any",
    background_color: "#f7f7f8",
    theme_color: "#ffffff",
    lang: "it",
    categories: ["sports", "navigation"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
