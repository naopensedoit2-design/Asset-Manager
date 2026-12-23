import { test } from "node:test";
import assert from "node:assert/strict";
import { idsLembrados, placasLinha, placasParte, placasParaLembrar, type PedidoParaPlaca } from "./placas.ts";

const hoje = "2027-03-01"; // segunda-feira
const pedido = (id: number, eventDate: string | null, status = "confirmado", nome = "Ana & Bruno"): PedidoParaPlaca => ({
  id,
  status,
  eventDate,
  nome,
});

test("lembra 6 dias antes do evento, uma vez por pedido", () => {
  const r = placasParaLembrar([pedido(1, "2027-03-07")], hoje, new Set());
  assert.deepEqual(r, [{ id: 1, nome: "Ana & Bruno", eventDate: "2027-03-07", faltam: 6 }]);
  assert.deepEqual(placasParaLembrar([pedido(1, "2027-03-07")], hoje, new Set([1])), []);
});

test("não lembra cedo demais, na véspera nem depois do evento", () => {
  assert.deepEqual(placasParaLembrar([pedido(1, "2027-03-08")], hoje, new Set()), []);
  assert.deepEqual(placasParaLembrar([pedido(1, "2027-03-02")], hoje, new Set()), []);
  assert.deepEqual(placasParaLembrar([pedido(1, "2027-03-01")], hoje, new Set()), []);
  assert.deepEqual(placasParaLembrar([pedido(1, "2027-02-27")], hoje, new Set()), []);
});

test("pedido fechado em cima da hora (ou resumo que falhou) ainda é lembrado enquanto dá tempo", () => {
  const r = placasParaLembrar([pedido(1, "2027-03-04")], hoje, new Set());
  assert.equal(r[0]?.faltam, 3);
});

test("só pedido reservado ou confirmado, com data", () => {
  const r = placasParaLembrar(
    [
      pedido(1, "2027-03-05", "novo"),
      pedido(2, "2027-03-05", "orcamento_enviado"),
      pedido(3, "2027-03-05", "cancelado"),
      pedido(4, null),
      pedido(5, "2027-03-05", "reservado", "Carla & Davi"),
    ],
    hoje,
    new Set(),
  );
  assert.deepEqual(r.map((p) => p.id), [5]);
});

test("vários eventos saem em ordem de data e o texto traz casal e data", () => {
  const r = placasParaLembrar(
    [pedido(2, "2027-03-06", "confirmado", "Eva & Fábio"), pedido(1, "2027-03-04", "confirmado", "Gil & Hugo")],
    hoje,
    new Set(),
  );
  assert.deepEqual(r.map((p) => p.id), [1, 2]);
  const linha = placasLinha(r);
  assert.match(linha, /Placas do carro/);
  assert.match(linha, /Gil & Hugo: qui, 04\/03\/2027 \(faltam 3 dias\)/);
  assert.match(linha, /Eva & Fábio: sáb, 06\/03\/2027 \(faltam 5 dias\)/);
  assert.equal(placasParte(r), "placas para Gil & Hugo (04/03) e Eva & Fábio (06/03)");
});

test("nada a lembrar não acrescenta nada ao resumo", () => {
  assert.equal(placasLinha([]), "");
  assert.equal(placasParte([]), "");
});

test("nome vazio vira o número do pedido", () => {
  assert.equal(placasParaLembrar([pedido(9, "2027-03-05", "confirmado", " ")], hoje, new Set())[0]?.nome, "pedido #9");
});

test("lê as marcas gravadas em Setting", () => {
  assert.deepEqual([...idsLembrados(["placas:3", "placas:x", "outra:4", "placas:0", "placas:12"])], [3, 12]);
});
