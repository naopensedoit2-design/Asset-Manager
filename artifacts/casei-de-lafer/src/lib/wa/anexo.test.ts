import { test } from "node:test";
import assert from "node:assert/strict";
import { ANEXO_MAX_BYTES, LEGENDA_MAX, conferirAnexo, conferirLegenda, nomeDoArquivo, tamanhoLegivel, tipoPeloConteudo } from "./anexo.ts";

const bytes = (...xs: (number | string)[]) =>
  new Uint8Array(xs.flatMap((x) => (typeof x === "string" ? [...Buffer.from(x, "latin1")] : [x])));
const pdf = bytes("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n1 0 obj");
const jpg = bytes(0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, "JFIF");
const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00);

test("tipoPeloConteudo: reconhece PDF, JPG e PNG pelos primeiros bytes", () => {
  assert.equal(tipoPeloConteudo(pdf), "application/pdf");
  assert.equal(tipoPeloConteudo(jpg), "image/jpeg");
  assert.equal(tipoPeloConteudo(png), "image/png");
  // A norma do PDF tolera alguns bytes antes do cabeçalho.
  assert.equal(tipoPeloConteudo(bytes(0xef, 0xbb, 0xbf, "%PDF-1.7")), "application/pdf");
  assert.equal(tipoPeloConteudo(bytes("<!doctype html><title>x</title>")), null);
  assert.equal(tipoPeloConteudo(bytes("GIF89a")), null);
  assert.equal(tipoPeloConteudo(new Uint8Array()), null);
});

test("conferirAnexo: PDF vira documento e foto vira imagem, com o nome arrumado", () => {
  assert.deepEqual(conferirAnexo({ nome: "Orcamento_Eu_Casei_de_Lafer_Ana_e_Bruno.PDF", tamanho: 1_162_098, inicio: pdf }), {
    ok: true,
    anexo: { tipo: "document", mime: "application/pdf", nome: "Orcamento_Eu_Casei_de_Lafer_Ana_e_Bruno.pdf" },
  });
  assert.deepEqual(conferirAnexo({ nome: "carro.jpeg", tamanho: 900_000, inicio: jpg }), {
    ok: true,
    anexo: { tipo: "image", mime: "image/jpeg", nome: "carro.jpg" },
  });
  assert.deepEqual(conferirAnexo({ nome: "print.png", tamanho: 300_000, inicio: png }), {
    ok: true,
    anexo: { tipo: "image", mime: "image/png", nome: "print.png" },
  });
});

test("conferirAnexo: o tipo vem do conteúdo, não do nome", () => {
  const html = conferirAnexo({ nome: "proposta.pdf", tamanho: 2_000, inicio: bytes("<html><body>oi</body></html>") });
  assert.equal(html.ok, false);
  if (!html.ok) assert.match(html.erro, /PDF, JPG ou PNG/);
  // Foto com nome de PDF sai como foto, com a extensão certa.
  const r = conferirAnexo({ nome: "orcamento.pdf", tamanho: 50_000, inicio: jpg });
  assert.equal(r.ok && r.anexo.tipo, "image");
  assert.equal(r.ok && r.anexo.nome, "orcamento.jpg");
});

test("conferirAnexo: vazio e acima de 4 MB são recusados com o motivo", () => {
  const vazio = conferirAnexo({ nome: "a.pdf", tamanho: 0, inicio: pdf });
  assert.equal(vazio.ok, false);
  const grande = conferirAnexo({ nome: "a.pdf", tamanho: ANEXO_MAX_BYTES + 1, inicio: pdf });
  assert.equal(grande.ok, false);
  if (!grande.ok) assert.match(grande.erro, /limite é de 4 MB/);
  assert.equal(conferirAnexo({ nome: "a.pdf", tamanho: ANEXO_MAX_BYTES, inicio: pdf }).ok, true);
});

test("nomeDoArquivo: sem pasta, sem caractere de controle, até 100 caracteres e nunca vazio", () => {
  assert.equal(nomeDoArquivo("C:\\Users\\fulano\\Downloads\\Proposta.pdf", "application/pdf"), "Proposta.pdf");
  assert.equal(nomeDoArquivo("/tmp/x/Proposta  final\n.pdf", "application/pdf"), "Proposta final.pdf");
  assert.equal(nomeDoArquivo("", "application/pdf"), "arquivo.pdf");
  assert.equal(nomeDoArquivo(".pdf", "application/pdf"), "arquivo.pdf");
  assert.equal(nomeDoArquivo("IMG_1234.HEIC", "image/jpeg"), "IMG_1234.jpg");
  assert.equal(nomeDoArquivo("Proposta v1.2", "application/pdf"), "Proposta v1.2.pdf");
  const longo = nomeDoArquivo("x".repeat(300) + ".pdf", "application/pdf");
  assert.equal(longo.length, 100);
  assert.ok(longo.endsWith(".pdf"));
});

test("conferirLegenda: tira espaços das pontas e recusa acima do limite da Meta", () => {
  assert.deepEqual(conferirLegenda("  Olá, segue a proposta.  "), { ok: true, legenda: "Olá, segue a proposta." });
  assert.deepEqual(conferirLegenda(""), { ok: true, legenda: "" });
  assert.equal(conferirLegenda("a".repeat(LEGENDA_MAX)).ok, true);
  const longa = conferirLegenda("a".repeat(LEGENDA_MAX + 1));
  assert.equal(longa.ok, false);
  if (!longa.ok) assert.match(longa.erro, /mensagem separada/);
});

test("tamanhoLegivel: MB com uma casa e KB inteiro", () => {
  assert.equal(tamanhoLegivel(1_162_098), "1,1 MB");
  assert.equal(tamanhoLegivel(4 * 1024 * 1024), "4 MB");
  assert.equal(tamanhoLegivel(820 * 1024), "820 KB");
  assert.equal(tamanhoLegivel(10), "1 KB");
});
