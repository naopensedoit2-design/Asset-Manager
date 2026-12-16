import { test } from "node:test";
import assert from "node:assert/strict";
import { describeExpense, expenseSavedText, pedidoLabel } from "./despesa.ts";

const base = {
  data: "2026-12-07",
  descricao: "Gasolina do casamento",
  categoria: "combustivel",
  fornecedor: "",
  valorCents: 15_000,
  pago: true,
  vencimento: null,
  pedido: null,
};

test("botão da despesa sem pedido fica como antes", () => {
  const t = describeExpense(base);
  assert.match(t, /^Lançar despesa: \*Gasolina do casamento\*/);
  assert.match(t, /Valor: R\$\s150,00/);
  assert.match(t, /Data: 07\/12\/2026 · já paga/);
  assert.doesNotMatch(t, /Pedido:/);
});

test("botão da despesa mostra o pedido ligado, com o nome", () => {
  const t = describeExpense({ ...base, pedido: 3, pedidoNome: "Ana & Bruno" });
  assert.match(t, /\nPedido: #3 \(Ana & Bruno\)$/);
});

test("pedido sem nome aparece só com o número", () => {
  assert.equal(pedidoLabel(7), "#7");
  assert.equal(pedidoLabel(7, "  "), "#7");
  assert.equal(pedidoLabel(null, "Ana"), "");
});

test("resposta depois de lançar diz o pedido ligado", () => {
  const e = { description: "Gasolina", amountCents: 15_000, category: "combustivel", status: "pago", dueDate: null };
  assert.match(expenseSavedText({ ...e, orderId: 3 }), /· paga · pedido #3\. Já aparece no Financeiro\.$/);
  assert.match(expenseSavedText({ ...e, orderId: null }), /· paga\. Já aparece no Financeiro\.$/);
  assert.match(
    expenseSavedText({ ...e, status: "a_pagar", dueDate: "2026-12-20", orderId: null }),
    /a pagar até 20\/12\/2026\./,
  );
});
