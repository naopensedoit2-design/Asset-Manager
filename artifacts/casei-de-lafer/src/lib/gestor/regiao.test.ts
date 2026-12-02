import { test } from "node:test";
import assert from "node:assert/strict";
import { faixaDeRegiao, itensParaOCasal } from "./regiao.ts";

test("reconhece as faixas de região, no formato novo e no antigo", () => {
  assert.deepEqual(faixaDeRegiao("Região: Litoral Norte (Carro da Noiva)"), { regiao: "Litoral Norte", servico: "Carro da Noiva" });
  assert.deepEqual(faixaDeRegiao("Região de Caxias (Ensaio Pré-Wedding)"), { regiao: "Caxias", servico: "Ensaio Pré-Wedding" });
  assert.deepEqual(faixaDeRegiao("Regiao - Porto Alegre (Carro da Noiva)"), { regiao: "Porto Alegre", servico: "Carro da Noiva" });
  assert.equal(faixaDeRegiao("Saída dos Noivos"), null);
  assert.equal(faixaDeRegiao("Carro da Noiva"), null);
  assert.equal(faixaDeRegiao("Região sem serviço"), null);
});

test("no orçamento, a faixa entra no próprio serviço e o total não muda", () => {
  const itens = [
    { serviceId: 1, name: "Carro da Noiva", priceCents: 250000 },
    { serviceId: 9, name: "Região: Litoral Norte (Carro da Noiva)", priceCents: 40000 },
  ];
  const r = itensParaOCasal(itens);
  assert.deepEqual(r, [{ serviceId: 1, name: "Carro da Noiva · Litoral Norte", priceCents: 290000 }]);
  assert.equal(itens[0].priceCents, 250000, "não altera a lista original");
});

test("cada faixa vai para o seu serviço; o resto fica como está", () => {
  const r = itensParaOCasal([
    { serviceId: 1, name: "Carro da Noiva", priceCents: 250000 },
    { serviceId: 2, name: "Ensaio Pré-Wedding", priceCents: 205000 },
    { serviceId: 3, name: "Saída dos Noivos", priceCents: 50000 },
    { serviceId: 8, name: "Região de Caxias (Ensaio Pré-Wedding)", priceCents: 20000 },
    { serviceId: 9, name: "Região de Caxias (Carro da Noiva)", priceCents: 20000 },
  ]);
  assert.deepEqual(
    r.map((i) => [i.name, i.priceCents]),
    [
      ["Carro da Noiva · Caxias", 270000],
      ["Ensaio Pré-Wedding · Caxias", 225000],
      ["Saída dos Noivos", 50000],
    ],
  );
});

test("faixa sem o serviço correspondente continua visível (nada some do orçamento)", () => {
  const r = itensParaOCasal([{ serviceId: 9, name: "Região: Porto Alegre (Carro da Noiva)", priceCents: 40000 }]);
  assert.equal(r.length, 1);
  assert.equal(r[0].name, "Região: Porto Alegre (Carro da Noiva)");
});
