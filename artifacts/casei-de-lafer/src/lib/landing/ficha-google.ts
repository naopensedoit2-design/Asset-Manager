// Ficha do negócio que o Google lê e a pessoa não vê (dados estruturados, schema.org). Só repete o que a
// página já mostra: serviços, valor-base de Regras e a região. Endereço e cidade-base nunca entram aqui.

import type { ServicoPublico } from "./servicos.ts";
import { INSTAGRAM, MARCA, PAGINA, REGIAO } from "./textos.ts";

const SITE = "https://www.eucaseidelafer.com";

export function fichaGoogle(servicos: readonly ServicoPublico[]) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE}/#empresa`,
        name: MARCA,
        url: `${SITE}/`,
        description: PAGINA.descricao,
        image: `${SITE}/hero-desktop.jpg`,
        sameAs: [INSTAGRAM.url],
      },
      ...servicos.map((s) => ({
        "@type": "Service",
        name: s.nome,
        provider: { "@id": `${SITE}/#empresa` },
        areaServed: { "@type": "AdministrativeArea", name: `${REGIAO}, RS` },
        ...(s.aPartirDeCents === null
          ? {}
          : {
              offers: {
                "@type": "Offer",
                priceSpecification: {
                  "@type": "PriceSpecification",
                  priceCurrency: "BRL",
                  minPrice: s.aPartirDeCents / 100,
                },
              },
            }),
      })),
    ],
  };
}

/** Pronto para ir dentro de <script>: "<" vira código, para nenhum texto do painel fechar a tag. */
export function fichaGoogleJson(servicos: readonly ServicoPublico[]): string {
  return JSON.stringify(fichaGoogle(servicos)).replace(/</g, "\\u003c");
}
