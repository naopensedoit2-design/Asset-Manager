import { test } from "node:test";
import assert from "node:assert/strict";
import { falaDeDistancia, faltandoNaFicha, instrucaoFaltando, linhasFicha, localExato } from "./ficha.ts";

// Dados fictícios.
const completa = {
  data: "22/01/2027",
  servico: "Carro da Noiva",
  cidade: "Cidade Exemplo",
  local_cerimonia: "Igreja Matriz São Pedro",
  onde_se_arruma: "Salão Bela Noiva, no centro",
  horario: "17h",
  nome_casal: "Ana e Beto",
};

test("ficha completa: nada falta e o aviso pode sair", () => {
  assert.deepEqual(faltandoNaFicha(completa), []);
});

test("caso de 30/11: só data, serviço e cidade não avisam; faltam local exato, onde se arruma, horário e casal", () => {
  const f = { data: "22/01/2027", servico: "Carro da Noiva", cidade: "Cidade Exemplo" };
  assert.deepEqual(
    faltandoNaFicha(f).map((c) => c.campo),
    ["local_cerimonia", "onde_se_arruma", "horario", "nome_casal"],
  );
});

test("local exato: a cidade sozinha ou o tipo do lugar sem nome não bastam", () => {
  assert.equal(localExato("Cidade Exemplo", "Cidade Exemplo"), false);
  assert.equal(localExato("Igreja em Cidade Exemplo", "Cidade Exemplo"), false);
  assert.equal(localExato("centro de Cidade Exemplo, RS", "Cidade Exemplo"), false);
  assert.equal(localExato("igreja", ""), false);
  assert.equal(localExato("Igreja Matriz", "Cidade Exemplo"), true);
  assert.equal(localExato("Vinícola Exemplo", ""), true);
  assert.equal(localExato("Rua das Flores, 100", "Cidade Exemplo"), true);
});

test("respostas vazias não contam como preenchidas", () => {
  const f = { ...completa, horario: "a definir", nome_casal: "não sei" };
  assert.deepEqual(faltandoNaFicha(f).map((c) => c.campo), ["horario", "nome_casal"]);
});

test("motivo que fala de distância é tratado como valor por distância mesmo sem o tipo", () => {
  assert.equal(falaDeDistancia("Valor por distância a confirmar"), true);
  assert.equal(falaDeDistancia("Casamento fora da Serra, em outra cidade"), true);
  assert.equal(falaDeDistancia("Pede desconto de 10%"), false);
  assert.equal(falaDeDistancia("Fotógrafo propondo parceria"), false);
});

test("instrução pede o que falta em negrito e não diz que a equipe foi avisada", () => {
  const t = instrucaoFaltando(faltandoNaFicha({ data: "22/01/2027", servico: "Carro da Noiva" }));
  assert.match(t, /NÃO avisei/);
  assert.match(t, /\*o local exato da cerimônia\*/);
  assert.match(t, /\*onde a noiva vai se arrumar\*/);
  assert.match(t, /\*o nome do casal\*/);
  assert.match(t, / e \*o nome do casal\*\./);
});

test("aviso ao dono traz a ficha inteira, com a cidade junto do local", () => {
  const l = linhasFicha(completa);
  assert.match(l, /Data: 22\/01\/2027/);
  assert.match(l, /Cerimônia: Igreja Matriz São Pedro \(Cidade Exemplo\)/);
  assert.match(l, /Noiva se arruma em: Salão Bela Noiva/);
  assert.match(l, /Horário: 17h/);
  assert.match(l, /Casal: Ana e Beto/);
  assert.equal(l.split("\n").length, 6);
});
