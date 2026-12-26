import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "OriCal — Le gare di orienteering in Italia",
    short_name: "OriCal",
    description:
      "Calendario facile delle gare FISO di orienteering: passate e future sulla mappa dell'Italia, con filtri e risultati.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#070a1c",
    theme_color: "#070a1c",
    lang: "it",
    categories: ["sports", "navigation"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
