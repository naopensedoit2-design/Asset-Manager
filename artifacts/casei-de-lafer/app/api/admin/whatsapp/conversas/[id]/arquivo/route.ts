import { NextRequest } from "next/server";
import { ok, route, type IdContext } from "@/lib/gestor/http";
import { RuleError } from "@/lib/gestor/rules";
import { sendFileAsLeonardo } from "@/lib/wa/admin";
import { ANEXO_MAX_BYTES } from "@/lib/wa/anexo";

export const dynamic = "force-dynamic";

/** Folga para os campos do formulário além do arquivo. */
const FOLGA_FORMULARIO = 64 * 1024;

// POST multipart { arquivo, texto } → manda o PDF ou a foto como Leonardo pelo número da Margot, com o texto como
// legenda (a Margot pausa nesta conversa por 24h). Tipo e tamanho são conferidos em src/lib/wa/anexo.ts.
export const POST = route(async (req: NextRequest, ctx: IdContext) => {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) throw new RuleError("id_invalido", "Conversa inválida.", 400);
  const declarado = Number(req.headers.get("content-length") ?? 0);
  if (declarado > ANEXO_MAX_BYTES + FOLGA_FORMULARIO) {
    throw new RuleError("arquivo_grande", "O arquivo passa do limite de 4 MB. Diminua o PDF ou a foto e tente de novo.", 413);
  }
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new RuleError("formulario_invalido", "O arquivo não chegou. Escolha de novo no 📎 e envie.", 400);
  }
  const arquivo = form.get("arquivo");
  if (!arquivo || typeof arquivo === "string") throw new RuleError("sem_arquivo", "Escolha o arquivo no 📎.", 400);
  const dados = Buffer.from(await arquivo.arrayBuffer());
  return ok(await sendFileAsLeonardo(id, { nome: arquivo.name, dados }, String(form.get("texto") ?? "")));
});
