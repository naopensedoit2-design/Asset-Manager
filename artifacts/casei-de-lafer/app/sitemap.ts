import type { MetadataRoute } from "next";

// Mapa do site para o Google: só as páginas públicas. Painel, proposta (/p) e Termo (/t) ficam de fora.
const SITE = "https://www.eucaseidelafer.com";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/datas", "/orcamento/detalhado", "/privacidade"].map((caminho) => ({ url: `${SITE}${caminho || "/"}` }));
}
