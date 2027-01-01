# Margot no WhatsApp — guia de configuração

A Margot atende clientes pelo **número próprio dela** (+55 51 99384-3386), usando a API oficial do WhatsApp (Cloud API da Meta). Quando **o seu** número escreve para ela, ela vira sua **secretária**. Tudo fica registrado no painel, em **Conversas**.

Nada disso exige VPS nem computador ligado: roda no próprio site, na Vercel.

---

## Como vai funcionar no dia a dia

**Para o cliente**
- Escreve para o número da Margot (pelo site, Instagram ou indicação).
- Se a pessoa só cumprimentar ("Oi", "Tudo bem?"), a Margot responde curto e pergunta como pode ajudar; a apresentação do serviço e o site vêm quando ela disser o assunto (`src/lib/wa/contato.ts`).
- A Margot identifica pelo assunto se a pessoa quer o carro. Se não estiver claro, pergunta de um jeito leve se é sobre o aluguel ou se procura outra pessoa. Contrato, orçamento antigo ou comprovante sem pedido nosso na conversa: confirma antes se é sobre o aluguel do Lafer.
- Regras → "Nomes de quem usava este número antes" é opcional: quem chama por um deles, sem falar do nosso serviço, recebe na hora a mensagem de número errado e cai em Ignoradas. Quem veio de anúncio nunca cai nela.
- O resumo do dia só conta como lead quem quer o carro (`conversaELead` em `src/lib/wa/contato.ts`): "Oi" sozinho, quem procura outra pessoa e quem quer contratar música não contam.
- Quem pergunta o preço recebe o "a partir de" já na resposta. O nome do casal é pedido uma vez; sem resposta, o pedido segue com o nome do perfil e "nome do casal a confirmar".
- No primeiro contato em que a pessoa já diz o que quer, a Margot cumprimenta, se apresenta como a Margot, da Eu Casei de Lafer, que vai cuidar do atendimento (sem dizer "assistente virtual"; se perguntarem direto se é IA, não mente), manda o site oficial e faz a primeira pergunta. Depois confere a data, monta o orçamento e manda o link da proposta.
- Para fechar, pede nome completo, CPF e endereço, segura a data por 48h e manda o link do termo e a chave Pix.
- O cliente manda o comprovante. A Margot agradece e diz que a equipe confere.
- Áudios dos clientes são transcritos automaticamente (se a chave de voz estiver configurada).

**Para você (Leonardo)**
- Recebe no seu WhatsApp pessoal um aviso a cada novidade: pedido novo (do WhatsApp ou do chat do site), cliente querendo fechar, comprovante (com a imagem e os botões **✅ Confirmar** / **Cancelar**), cliente pedindo para falar com você.
- **Valor por distância** (cidade fora da região de valor-base ou trajeto longo da noiva): o aviso "precisa de você" só chega com a ficha completa (data, serviço, local exato da cerimônia, onde a noiva se arruma, horário e nome do casal), já no aviso. Enquanto falta algo, a Margot continua pedindo, com o que pede em *negrito* (regra em `src/lib/wa/ficha.ts`). Outros motivos (desconto, reclamação, parceria) avisam na hora. Com a ficha completa, o aviso chega como "💰 Orçamento para calcular", com a ficha e o jeito mais curto de responder: o valor (ex.: "Ana: R$ X"), que a secretária transforma na mensagem com a proposta para você confirmar.
- **Orçamento com valor exato:** a Margot monta a ficha antes de falar de preço e só diz "a partir de" se a pessoa insistir numa faixa (uma vez). Na região de valor-base ela registra o pedido e manda o valor exato; nos outros casos, a nossa equipe confere o trajeto e manda a proposta.
- **Retorno da equipe só com aviso** (`src/lib/wa/retorno.ts`): se a resposta da Margot diz que a equipe "confirma", "responde por aqui" ou "já foi avisada" e nenhum aviso saiu, ela é lembrada e corrige (chama `encaminhar_para_equipe` ou pede o que falta); se ainda assim prometer, o próprio código avisa você (caso de 01/12/2026).
- **Voz da marca conferida antes de enviar** (`src/lib/margot/voz.ts`): se a resposta da Margot sai com palavra que a marca não usa ("sonho", "inesquecível"…), ela reescreve uma vez, sem ferramentas, com as mesmas informações; se a reescrita falhar, vai o texto original.
- **Quem espera quem** (`src/lib/wa/situacao.ts`): a conversa em que a Margot chamou a equipe aparece em Hoje ("espera a proposta da nossa equipe"), na lista de Conversas, no resumo das 7h e na secretária, mesmo com a última mensagem sendo dela, até você responder à pessoa. Depois de 3 h sem resposta (das 8h às 21h, avisos de até 24 h), chega um lembrete "⏰", uma vez por aviso. **Dispensar** (em Hoje, ou ⋮ → "Marcar como respondida" na conversa, ou "desconsidera até ela voltar" para a secretária): já respondeu por fora; sai das listas até a pessoa escrever de novo.
- Tocou em **Confirmar** no comprovante: o sinal é marcado como recebido, a data fica confirmada e bloqueada no site, vai para a Google Agenda e o cliente recebe a confirmação. Tudo com um toque.
- Converse com a Margot como secretária, por texto ou áudio:
  - "me manda o resumo do dia"
  - "como está a agenda de dezembro?"
  - "a data 12/06/2027 está livre?"
  - "quanto entrou esse mês?"
  - "qual anúncio trouxe mais gente?" (por anúncio de clique para o WhatsApp: quantas conversas, quantos pedidos e quantos fechamentos; o gasto de cada anúncio está no gerenciador de anúncios da Meta, a Margot não inventa custo)
  - "lança 150 de gasolina" (ou mande a foto da nota)
  - "a gasolina de 50 era de ontem" / "apaga a gasolina repetida" (corrige data, valor, descrição ou categoria de uma despesa já lançada, ou apaga, sempre com botão Confirmar)
  - "o sinal do pedido 14 caiu"
  - "cria o pedido do casamento de 05/12, WhatsApp 51 99999-0000, total 2.400" (ela lê a Google Agenda para trazer nome, data, hora e local; se o dia tiver "casamento" e "entrega de noiva", pergunta qual é a data)
  - "o valor do pedido 3 é 2.545" ou "dá 55 de desconto no 3" (só antes de lançar o sinal)
  - "a Fulana vai te chamar, atende bem e dá 5% de desconto": ela guarda um **recado** (tabela `Setting`, chave `margotRecado:<código>`, vale 180 dias; regras em `src/lib/wa/recados.ts`). A Margot do atendimento não aplica nem promete o desconto: quando o pedido de uma cliente com esse nome chega, o aviso de novo pedido traz o recado, e a secretária propõe o ajuste no botão Confirmar. "Quais recados?" lista; "apaga o recado X" apaga
  - colar nome completo, CPF, endereço e e-mail da cliente: ela guarda para o Termo (RG, profissão e estado civil não são guardados)
  - "registra o evento de 22/01/2026, já feito, Pix de 400" (evento antigo: entra como realizado, com o pagamento na data certa)
  - "registra 1.018 de sinal no pedido 3, entrou ontem" / "muda o horário do 2 para 16h" / "marca o 2 como realizado"
  - mandar a foto ou o PDF do comprovante e dizer "deu baixa no sinal do 3": o comprovante fica anotado no pedido
  - "manda para a Ana que o motorista chega 15h antes"
  - "pausa a Margot com a Ana" / "pode voltar a atender a Ana"
  - **"pausar Margot" / "retomar Margot"**: interruptor geral. Pausada, ela não responde mais nenhum cliente (WhatsApp e chat do site); o que chegar aparece em Conversas e avisa você. Vale na hora e funciona mesmo sem IA (sem chave ou com o limite do mês estourado). O mesmo liga/desliga está em Regras ("Margot responde clientes no WhatsApp" e "Margot responde no chat do site")
- **Dinheiro e mensagens para clientes nunca acontecem sem o seu OK**: a Margot prepara e manda um botão de confirmação. Um "sim" escrito também vale, mas só para a última confirmação que ela mandou (até 30 minutos).
- Depois de cada resposta, aparece o botão **🔊 Ouvir em áudio**. Se preferir, diga "sempre em áudio" ou "só texto".
- Todo dia às 7h, se houver algo para ver (evento perto, pagamento vencendo, conversa esperando), chega um resumo.
- **Placas do carro:** 6 dias antes de cada evento com pedido reservado ou confirmado, o resumo das 7h traz "🪧 Placas do carro para fabricar" com o nome do casal e a data (uma vez por pedido; pedido fechado em cima da hora é lembrado no resumo seguinte, até 2 dias antes). Chega também pelo modelo, com a janela de 24 h fechada.

**No painel (Conversas)**
- Todas as conversas da Margot, com fotos, áudios e documentos.
- **Ordem da lista:** a sua conversa com a Margot é sempre a primeira. Depois vêm as que você **fixou** (alfinete na linha) e, abaixo, as outras, em ordem automática: pedido esperando resposta, esperando resposta, pedido em andamento, o resto por data e, por último, as que só têm aviso do WhatsApp sem conteúdo (enquete, "ver uma vez", chamada).
  - Para mudar a ordem das fixadas, segure o ícone ≡ da linha e arraste. O alfinete de novo solta a conversa de volta para a ordem automática.
  - O sino cortado na linha ignora a conversa com um toque; aparece "Desfazer" por alguns segundos.
  - Cores: dourado = pedido em andamento, azul = esperando resposta, âmbar = Margot pausada, cinza = só aviso do WhatsApp. "Esperando resposta" e a fila de Hoje não contam o aviso sem conteúdo.
- Você pode responder por ali: a mensagem sai pelo número da Margot, assinada por você, e a Margot fica 24h sem responder naquela conversa (você assumiu). Dá para pausar ou retomar quando quiser.
  - **Mandar PDF ou foto (📎):** na caixa de resposta, toque no clipe, escolha o arquivo (PDF, JPG ou PNG, até 4 MB) e, se quiser, escreva a legenda; ela sai junto, no mesmo balão. Serve para o orçamento em PDF, o Termo ou uma foto do carro. Vale a mesma regra do texto: só dentro das 24 h depois da última mensagem da pessoa. O tipo é conferido pelo conteúdo do arquivo (`src/lib/wa/anexo.ts`), e a Margot passa a saber, pelo histórico, que a equipe mandou aquele documento.
- **Ignorar** (corrente, lista de transmissão, número que já foi de outra pessoa): dentro da conversa, toque nos três pontinhos → **Ignorar conversa**. A Margot deixa de responder, você não é avisado e nada conta como não lido. A conversa fica guardada na aba **Ignoradas** e volta com **Reativar conversa**. Se você responder uma conversa ignorada, ela sai de Ignoradas.
  - Sozinho, só o **primeiro contato de um número novo** cai em Ignoradas, e só quando parece mensagem em massa: **encaminhada**, só **figurinha**, **vídeo**, **contato** ou **localização** (sem falar de casamento, carro ou valor). Quem começa com texto, foto, áudio ou documento é atendido normalmente. Se uma conversa ignorada sozinha receber, depois, uma mensagem sua sobre casamento, carro ou valor (e não encaminhada), ela volta sozinha. O que você ignora à mão só volta quando você reativa.
  - **Bloquear no WhatsApp** (nos mesmos três pontinhos, pede confirmação) impede a pessoa de escrever para o número da Margot. A Meta só deixa bloquear quem escreveu nas últimas 24 horas. Para desfazer: **Desbloquear**.
  - As conversas que já existiam antes desta função não são ignoradas sozinhas: toque em **Ignorar conversa** em cada uma.
- **Veio de um anúncio:** a pessoa que abre a conversa clicando num anúncio de clique para o WhatsApp aparece com o aviso "Veio de um anúncio" (e o título dele) no topo da conversa, e o pedido repete a informação na tela dele. Vale só o **primeiro** anúncio de onde a pessoa veio; conversa que não veio de anúncio fica sem aviso.
- **Nenhuma mensagem fica sem retorno:** se a pessoa manda algo que o WhatsApp não entrega (enquete, "ver uma vez", chamada), a Margot pede, com educação, que reenvie em texto, áudio, foto ou PDF, e avisa você (no máximo uma vez a cada 12 h por conversa). Se a IA terminar sem escrever resposta, a pessoa recebe o retorno automático ("Recebemos sua mensagem…") e você é avisado.
- Dica: no iPhone, abra o painel no Safari → Compartilhar → **Adicionar à Tela de Início**. Fica como um app.

### Um celular só: como organizar
- **Seu número pessoal** continua no WhatsApp Business do iPhone, como hoje.
- **O eSIM da Margot** só precisa receber o SMS de confirmação uma vez. **Não instale o WhatsApp nesse número**: um número na API oficial não pode estar no aplicativo ao mesmo tempo. Se já instalou, apague a conta no app antes (Configurações → Conta → Apagar conta) e espere alguns minutos.
- Salve o número da Margot nos seus contatos como "Margot". A conversa com ela é a sua secretária.

---

## Custos

| Item | Quanto |
|---|---|
| WhatsApp (Meta), mensagens de atendimento | 1.000 por mês grátis por número; depois, cerca de US$ 0,0068 cada (≈ R$ 0,04) |
| WhatsApp, aviso modelo para você (quando a conversa com a Margot está fechada há mais de 24h) | ≈ R$ 0,04 cada; a Margot espera 30 min antes de mandar outro |
| Margot (IA) | entra no mesmo limite mensal de Regras (padrão US$ 10). O cache corta boa parte do custo |
| Áudio (opcional, OpenAI) | ouvir: ~US$ 0,003 por minuto; falar: ~US$ 0,015 por minuto |

Desde 1º de outubro de 2026 a Meta cobra mensagens de atendimento acima de 1.000 por mês e exige cartão cadastrado.

Conversa **ignorada** não custa nada do que a Margot gasta: ela não responde, não consulta a IA e não manda aviso para você. Só a Meta sabe o que cobra por uma mensagem que **chega**; confira na fatura se o número recebe muito lixo e, se receber, bloqueie.

---

## Passo a passo (uma vez só)

Reserve uns 40 minutos. Faça pelo computador.

### Parte 1 — Criar o app na Meta
1. Entre em **developers.facebook.com** com o seu Facebook e conclua o cadastro de desenvolvedor (é aqui que o SMS deu limite; tente de novo no dia seguinte).
2. **Meus apps** → **Criar app**.
3. Nome: `Margot - Eu Casei de Lafer`. Caso de uso: **Conectar-se com clientes pelo WhatsApp** → Avançar.
4. Portfólio empresarial: escolha (ou crie) **Eu Casei de Lafer** → **Criar app**.
5. No painel do app: **Casos de uso → Personalizar → Configuração da API** (às vezes aparece como **WhatsApp → Configuração da API**).
6. Anote o **ID da conta do WhatsApp Business** (aparece no topo dessa página).

### Parte 2 — Colocar o número da Margot
1. Ainda em **Configuração da API**, role até **Adicionar número de telefone**.
2. Perfil: nome de exibição **Eu Casei de Lafer**, categoria **Planejamento de eventos** (ou a mais próxima), descrição curta.
3. Número: **+55 51 99384-3386** → verificação por **SMS** → digite o código que chegar no eSIM.
4. Selecione o número novo no campo **De** e anote o **ID do número de telefone** (é um número comprido, **não** é o telefone).

> O nome de exibição passa por análise da Meta (1 a 2 dias). Enquanto isso o número já funciona; o cliente vê o número em vez do nome.

### Parte 3 — Token permanente (para não expirar)
1. Entre em **business.facebook.com/settings** → **Usuários → Usuários do sistema** → **Adicionar**.
2. Nome `margot-sistema`, função **Admin** → Criar.
3. Com ele selecionado: **Atribuir ativos** →
   - **Apps**: o app da Margot, **Controle total**.
   - **Contas do WhatsApp**: Eu Casei de Lafer, **Controle total**.
4. **Gerar novo token** → escolha o app → validade **Nunca** → marque `whatsapp_business_messaging`, `whatsapp_business_management` e `business_management` → Gerar.
5. **Copie o token na hora** (ele só aparece uma vez).

### Parte 4 — Chave secreta do app
1. developers.facebook.com → seu app → **Configurações do app → Básico**.
2. **Chave secreta do aplicativo** → Mostrar → copie.
3. Nessa mesma tela, em **URL da Política de Privacidade**, cole `https://eucaseidelafer.vercel.app/privacidade` e salve (a página já existe no site).

### Parte 5 — Variáveis na Vercel
Vercel → projeto → **Settings → Environment Variables** → adicione (todas em Production, Preview e Development):

| Nome | Valor |
|---|---|
| `WHATSAPP_TOKEN` | o token da Parte 3 |
| `WHATSAPP_PHONE_NUMBER_ID` | o **ID do número de telefone** da Parte 2 |
| `WHATSAPP_APP_SECRET` | a chave secreta da Parte 4 |
| `WHATSAPP_VERIFY_TOKEN` | invente uma senha sem espaços, ex.: `margot-lafer-serra-2026` |
| `WHATSAPP_WABA_ID` | o **ID da conta do WhatsApp Business** da Parte 1 |
| `VOICE_API_KEY` | opcional: chave da OpenAI (platform.openai.com → API keys) para áudio |
| `VOICE_FALLBACK_API_KEY` | opcional: chave da Groq (console.groq.com/keys), a reserva para **ouvir** os áudios quando a OpenAI falhar ou o crédito acabar. A Groq não fala: a voz falada continua só na OpenAI |

Depois: **Deployments** → último deploy → ⋯ → **Redeploy**.

### Parte 6 — Ligar o webhook (por onde as mensagens chegam)
1. developers.facebook.com → app → **WhatsApp → Configuração**.
2. Em **Webhook**, clique em **Editar**:
   - URL de callback: `https://eucaseidelafer.vercel.app/api/whatsapp/webhook`
   - Token de verificação: exatamente o valor de `WHATSAPP_VERIFY_TOKEN`
   - **Verificar e salvar**.
3. Em **Campos do webhook** → **Gerenciar** → **messages** → **Assinar**.

### Parte 7 — Terminar pelo painel
Abra **/admin → Regras**:
1. Em **WhatsApp da Margot** (no fim da página), preencha **Seu WhatsApp pessoal** com o seu número, com DDD (só números) → **Salvar regras**.
2. No cartão **WhatsApp da Margot** (no topo), abra **Registrar o número na API**, escolha um PIN de 6 números e toque em **Registrar**. **Guarde esse PIN**: ele vira a confirmação em duas etapas do número. (A Meta só aceita 10 tentativas a cada 3 dias.)
3. Toque em **Assinar webhooks**.
4. Toque em **Mandar teste para mim**.

### Parte 8 — Modelo de aviso (para a Margot te chamar depois de 24h)
O WhatsApp só deixa a empresa mandar mensagem livre até 24h depois da sua última mensagem para ela. Fora disso, a Margot usa um modelo aprovado e guarda o aviso completo para quando você responder.

1. **business.facebook.com/wa/manage** → **Modelos de mensagem** → **Criar modelo**.
2. Categoria **Utilidade**. Nome `aviso_margot`. Idioma **Português (BR)**.
3. Corpo (copie exatamente):
   ```
   Olá, Leonardo! Aviso da Margot: {{1}}. Responda esta mensagem para ver os detalhes.
   ```
4. Exemplo para `{{1}}`: `novo pedido de Ana e Pedro para 05/12/2026, total R$ 3.100,00` → **Enviar**. A aprovação costuma sair em minutos.

### Parte 9 — Pagamento e publicação
1. No Gerenciador do WhatsApp → **Configurações de pagamento** → adicione um cartão (para os avisos modelo e o que passar de 1.000 mensagens no mês).
2. developers.facebook.com → app → no topo, mude **Modo do app** de *Desenvolvimento* para **Ao vivo** (pede a política de privacidade da Parte 4). Em modo de desenvolvimento a Meta pode deixar de mandar parte dos webhooks.

### Parte 10 — Testar e virar a chave
1. Do seu WhatsApp, mande "oi" para a Margot → ela responde como secretária (precisa da `ANTHROPIC_API_KEY`; sem ela, avisa que está sem IA).
2. Peça para alguém de confiança escrever como cliente ("Olá, quero o carro para 05/12") e acompanhe em **Conversas**.
3. Tudo certo? **/admin → Site → WhatsApp**: troque o número do site para `5551993843386`. A partir daí todos os botões do site, a bio do Instagram (troque lá também) e o chat do site levam para a Margot.

---

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| A Meta diz que não conseguiu validar a URL do webhook | Confira o `WHATSAPP_VERIFY_TOKEN` (igual nos dois lugares) e se fez o **Redeploy** depois de criar as variáveis. |
| Mensagens chegam no celular mas não aparecem em Conversas | Toque em **Assinar webhooks** (Regras) e confira se o campo **messages** está assinado (Parte 6). Coloque o app em **Ao vivo**. |
| Nos logs da Vercel: "Assinatura inválida" | `WHATSAPP_APP_SECRET` errado. Copie de novo (Parte 4) e faça Redeploy. |
| Erro 133010 | Número não registrado: Parte 7, item 2. |
| Erro 190 | Token expirado ou sem permissão: gere o token do usuário do sistema (Parte 3) com validade "Nunca". |
| Erro 131042 | Falta o cartão na conta do WhatsApp (Parte 9). |
| Avisos só chegam quando você escreve para a Margot | O modelo `aviso_margot` ainda não foi aprovado, ou o nome está diferente. |
| A Margot respondeu algo que não devia | Pause a conversa (botão em Conversas) e responda você. Se for grave ou parecer repetir, mande **pausar Margot** no seu WhatsApp (corta todas as conversas e o chat do site). Os ajustes de comportamento ficam em `src/lib/margot/prompt.ts`. |
| Uma foto, vídeo ou áudio mostra "indisponível" ou "Não consegui tocar" | A Meta guarda a mídia por cerca de 30 dias; depois disso o arquivo some e não há como recuperar. Antes disso, toque em **Baixar**: o arquivo é salvo no aparelho, que pode abrir com o aplicativo certo (o navegador não toca todo formato, por exemplo um vídeo enviado como documento). Vídeos grandes chegam em pedaços; se travar, confira se o aparelho está com internet. |
| Chegam mensagens de gente que nunca vai contratar (corrente, "bom dia" em lista de transmissão, número que já foi de outra pessoa) | Abra a conversa → três pontinhos → **Ignorar conversa**. Para a pessoa não conseguir mais escrever, use **Bloquear no WhatsApp** (só vale para quem escreveu nas últimas 24 horas). Veja também a aba **Ignoradas** para conferir o que a triagem separou sozinha e **Reativar** o que ela errou. |
| **Bloquear no WhatsApp** dá erro | "Só dá para bloquear quem escreveu nas últimas 24 horas": a Meta recusa quem está fora da janela; só dá para **Ignorar**. "O WhatsApp não conseguiu bloquear" (139100) ou "lista de bloqueados chegou ao limite" (139101): tente de novo; se persistir, bloqueie pelo aplicativo do WhatsApp Business, se o número ainda estiver nele, ou pelo Gerenciador do WhatsApp. |
| Chegou algo que o painel não mostra (enquete, "ver uma vez", chamada) | O WhatsApp não entrega esses tipos para o número da Margot pela API. O painel avisa que a pessoa mandou, sem o conteúdo. A Margot já pede à pessoa que reenvie em texto, áudio, foto ou PDF (uma vez a cada 12 h por conversa) e avisa você; se foi você que mandou, ela diz o mesmo na hora. |
| A pessoa recebeu "Recebemos sua mensagem…" e mais nada | A IA terminou sem escrever resposta (raro). A pessoa recebe o retorno automático e você é avisado ("a Margot não escreveu resposta desta vez"). Responda pela conversa. O aviso traz o motivo (como o modelo parou e se a última tentativa falhou), porque o log da Vercel some em 1 h. |
| A conversa não mostra de qual anúncio veio | Só aparece quando a pessoa clica num anúncio de clique para o WhatsApp **e** a Meta manda o `referral` na primeira mensagem. Anúncio de outro tipo, link do Instagram sem anúncio ou conversa que já existia antes não trazem origem. |

---

## Referência técnica (para quem for mexer no código)

- Webhook: `app/api/whatsapp/webhook/route.ts`. `GET` faz a verificação da Meta; `POST` confere `X-Hub-Signature-256` (HMAC do corpo com `WHATSAPP_APP_SECRET`), grava as mensagens (sem duplicar, pelo `wamid`) e responde 200 na hora. A Margot responde em seguida com `after()`.
- Rajadas de mensagens: cada mensagem espera `WHATSAPP_DEBOUNCE_MS` (5 s) e só a execução da mais nova responde, juntando tudo. Uma trava no contato (`WaContact.lockedUntil`) impede respostas duplicadas.
- Código em `src/lib/wa/`:
  - `parse.ts`, `signature.ts`, `phone.ts`, `format.ts`, `history.ts`: puros, com testes em `wa.test.ts`.
  - `client.ts`: chamadas à Graph API (texto, modelo, botões, link, áudio, mídia, leitura, registro).
  - `store.ts`: contatos, mensagens, janela de 24h, travas.
  - `process.ts`: caminho de cada mensagem.
  - `customer.ts`: Margot com clientes.
  - Captação: página pública `/datas` (`app/datas/page.tsx`, regras em `src/lib/gestor/datas-livres.ts`) com os dias livres do mês atual e do próximo; cada dia abre o WhatsApp da Margot (número lido da Meta, `src/lib/wa/numero-margot.ts`) com a mensagem pronta citando a data e a origem (`?origem=anuncio` ou `?origem=instagram`). Lembrete único para lead parado (`lembrete.ts`, `lembrete-service.ts`): depois de 4 h sem resposta à Margot (ou à mensagem que a secretária mandou pelo dono) e pelo menos 3 h depois da nossa última mensagem, dentro da janela de 24 h, das 9h às 21h; roda depois do webhook, no máximo a cada 10 min (o plano Hobby só agenda rotina diária). O texto retoma o que ficou pedido em negrito ("só preciso saber *qual é a data do casamento*"). Quando a nossa equipe deve a resposta, a cliente não recebe lembrete; quem recebe é o dono (`cobrarEquipe`). O resumo das 7h mostra leads novos, pedidos, datas fechadas e lembretes das últimas 24 h. O lembrete só vai para quem falou do serviço (casamento, noiva, ensaio, carro, Lafer, orçamento) ou veio de um anúncio: "valor" sozinho não conta. Mensagem por engano: a Margot só chama `marcar_engano` e o código manda o texto padrão de `src/lib/wa/engano.ts` (este número agora é da Eu Casei de Lafer, número errado, quem é a Margot, "se for casamento ou ensaio, conte por aqui"), sem nova chamada ao modelo (`stop` em `runAgent`) e sem aviso ao dono; a conversa fica ignorada com motivo "engano" e volta sozinha se a pessoa falar de casamento. Engano óbvio no primeiro contato (assunto de salão de beleza, como progressiva, escova, unhas ou sobrancelha, sem nenhuma palavra de casamento ou carro; `enganoObvio` em `engano.ts`) recebe o mesmo texto padrão sem chamar a IA. Sem IA (chave recusada, sem crédito, limite de gasto do Console do Claude, com a hora em que volta, fora do ar, sem chave ou limite do mês; `src/lib/margot/reserva.ts`): a reserva (Groq, modelo `MARGOT_FALLBACK_MODEL` ou `openai/gpt-oss-120b`; se o provedor aposentar o modelo, ela escolhe outro da lista `/models` dele e tenta de novo; chave `MARGOT_FALLBACK_API_KEY` ou a mesma `VOICE_FALLBACK_API_KEY` dos áudios) só acolhe e diz que nossa equipe responde, sem valores, datas nem ferramentas (`respostaReservaSegura` barra o resto e manda o texto fixo), no máximo uma vez a cada 30 min por conversa; o dono recebe o motivo (`motivoFalhaIA`), de novo a cada 3 h ou quando o motivo muda (`Setting` `margotSemIA`), e cada conversa chega a ele como antes. Quem só recebeu esse acolhimento (reserva ou `resposta_automatica`) **continua esperando a equipe** em Hoje, na lista de Conversas, no resumo das 7h e no modo secretária (`esperaResposta` em `src/lib/wa/espera.ts`, com testes); a secretária recebe no `resumo` a data da última falha da IA (`ia`) e a hora da última mensagem de cada conversa, para não contar falha antiga como atual. Resgate (`resgate.ts`, `rescueUnanswered`): mensagem marcada como tratada e sem resposta entre 3 e 60 min depois ganha uma nova tentativa, uma vez; o webhook tem `maxDuration` 300 s e a trava por contato dura 240 s. Leitura para o Claude: `?lista=1` e `?contato=ID` na mesma rota.
  - `secretary.ts`: modo secretária. Acesso completo do dono, sempre com botão Confirmar: `registrar_evento_passado` (`createPastOrder`: pedido já "realizado", sem reserva nem Google Agenda, pagamentos com `paidAt` na data informada), `registrar_pagamento` (valor e data livres), `editar_pedido`, `mudar_status` (só transições permitidas), `ajustar_valor_pedido` (com sinal recebido, recalcula o saldo em aberto). Leitura para o Claude melhorar a Margot: `GET /api/interno/secretaria?dias=N` devolve a conversa do dono com CPF, RG, e-mail e CEP escondidos; só responde pelo endereço único do deploy (`VERCEL_URL`, atrás da Vercel Authentication do projeto; o domínio próprio e `projeto.vercel.app` são públicos e recebem 404) e com `LEITURA_SECRETARIA=1`. Se a proteção da Vercel for desligada, desligue também essa variável. `registrar_evento_passado` e `criar_pedido` recusam cliente que já tem pedido ativo no mesmo dia (`pedidoDoMesmoDia`, na proposta e de novo ao confirmar): era assim que dois botões iguais confirmados duplicavam o pedido. Criar pedido (`criar_pedido`, com `casamentos_da_agenda`): regras puras em `pedido.ts` (testadas); `actions.ts` grava só depois do Confirmar, com `createOrder` (ligado ao evento da Google Agenda quando há) e orçamento sem marcar como enviado; o pedido nasce como "novo" e a data só é reservada com o sinal. Também com Confirmar: `ajustar_valor_pedido` (novo orçamento com desconto, só sem pagamento lançado), `dados_do_contrato` (nome completo, documento, endereço, e-mail do cliente; a confirmação mascara o CPF), `excluir_pedido` (pedido repetido ou criado por engano; a regra pura de `src/lib/gestor/exclusao.ts`, testada, só deixa excluir pedido sem pagamento recebido ou duplicado comprovado, isto é, com outro pedido ativo do mesmo cliente e da mesma data que já tenha esses pagamentos; roda de novo dentro da transação ao confirmar, e o painel tem o mesmo botão em Pedidos → Excluir pedido; sobra um registro sem telefone em `Setting` `pedidoExcluido:<id>`; casamento que não vai acontecer se cancela, não se exclui) e, em `confirmar_pagamento`, o último arquivo que o dono mandou em 2 h vira nota no pedido. Histórico da secretária: as mensagens que a resposta atende vão por último e o que já foi tratado antes, inclusive respostas da Margot gravadas depois delas, vem antes (`replyOrder` em `history.ts`); assim, foto e texto mandados em seguida não geram duas respostas que se contradizem. Se o texto vem sem foto, a foto ou o PDF que o dono mandou nos 5 minutos anteriores volta para a Margot ver (`recentInbound`).
  - `actions.ts`: ações que esperam o "sim" do Leonardo.
  - `notify.ts`: avisos para o Leonardo, com modelo e fila fora da janela.
  - `voice.ts`: transcrição e voz.
  - `summary.ts`: resumo diário (chamado por `/api/cron/diario`). Vai **todo dia**, com a linha "Conversas (24 h)" (`resumo.ts`); sem nada pendente diz "Nada pendente hoje". Aviso de sistema do WhatsApp, reação e afins (`SILENT_TYPES`) não contam como conversa esperando. Placas do carro (`placas.ts`, com testes): pedido reservado ou confirmado com evento entre 6 e 2 dias à frente entra no resumo uma vez; a marca `Setting` `placas:<id do pedido>` é gravada quando o resumo sai (completo, pelo modelo ou na fila), e se o envio falha o resumo seguinte tenta de novo. A secretária lê a última execução (`describeRoutine` em `src/lib/admin/routine.ts`) pela ferramenta `resumo` e o Claude por `?rotina=1` na rota de leitura.
  - `promessa.ts`: se a secretária escreve "é só tocar em Confirmar" sem ter chamado a ferramenta que manda o botão, ela recebe um lembrete e tenta de novo uma vez; se ainda não sair botão, o Leonardo é avisado.
  - `admin.ts`: tela Conversas.
  - `view.ts`: como cada tipo de mensagem aparece no painel (texto, foto, vídeo, áudio, figurinha, documento, localização, contato, reação, avisos). Puro, com testes em `view.test.ts`. Mensagem sem arquivo ou de tipo desconhecido vira um aviso em português, nunca um balão vazio.
  - `range.ts` e `media-cache.ts`: mídia em pedaços. A Vercel recusa resposta de função acima de 4,5 MB e o iPhone só toca vídeo e áudio se o servidor entender o cabeçalho `Range`; por isso `/api/admin/whatsapp/midia/[id]` responde 206 com pedaços de até 4 MB e guarda o arquivo baixado da Meta por 5 minutos (até 48 MB por instância) para o player pedir vários pedaços sem baixar tudo de novo. Só abre mídia que está em alguma conversa; tipos que o navegador poderia executar (HTML, SVG, script) são entregues como download, com `nosniff` e CSP restrita. `media-file.ts` monta o nome do arquivo salvo e essa CSP (nada executa, mas foto, vídeo e áudio abrem sozinhos numa aba); `?baixar=1` força o download (botão **Baixar**).
- Tela da conversa: `app/admin/conversas/[id]/page.tsx` (cabeçalho, papel de parede, caixa de resposta) e `src/components/gestor/wa-message.tsx` (balões e mídia). O visual (papel de parede, rabinho, hora e tiques dentro do balão) fica em `app/admin/whatsapp.css`; as cores são os tokens `--wa-*` de `app/admin/theme.css`, um conjunto por tema, com contraste conferido em `src/lib/admin/look.test.ts`. Dentro de uma conversa o topo e o menu inferior do painel somem no celular (`hidesTopBar`/`hidesTabBar` em `src/lib/admin/nav.ts`), como no WhatsApp.
- Ordem da lista de Conversas: `src/lib/wa/ordem.ts` (puro, com testes em `ordem.test.ts`) ordena a conversa do dono, as fixadas (`WaContact.pinOrder`, menor = mais acima; vazio = ordem automática) e o resto por prioridade. `listConversations` aplica a ordem no servidor; arrastar grava `PUT /api/admin/whatsapp/conversas/ordem { ids }`, e fixar/soltar é `PATCH { acao: "fixar" | "soltar" }`. A coluna `pinOrder` é opcional (adicionada com `prisma db push`, sem perda de dados).
- Conversas ignoradas: `triage.ts` (puro, com testes em `triage.test.ts`) decide o que fazer com cada mensagem que chega. Ignorada = `WaContact.ignoredAt` preenchido, com o motivo em `ignoredReason` (`manual`, `encaminhada`, `figurinha`, `video`, `contato`, `localizacao`). `store.ts` (`saveInbound`) guarda a mensagem já como tratada (`handledAt`) e sem somar em `unread`; por isso `ingest` não cria tarefa e nada chega à Margot, ao `markRead` nem aos avisos. `process.ts` confere de novo antes de responder (o dono pode ignorar durante a espera de 5 s). Só o **primeiro** contato de um número novo, que não é cliente do painel nem o dono, é ignorado sozinho. Ignorada sozinha volta quando a pessoa escreve, sem encaminhar, uma palavra de casamento, carro ou valor (`looksLikeLead`); ignorada à mão só volta pelo dono; o número do dono nunca é ignorado. O selo "Encaminhada" vem de `context.forwarded` e `context.frequently_forwarded` do webhook (`WaMessage.kind = "encaminhada"`). O resumo das 7h, a fila de **Hoje**, o modo secretária e o contador de não lidas pulam as ignoradas; `GET /api/admin/whatsapp/conversas?ignoradas=1` lista só elas e `GET …/nao-lidas` devolve `{ total, ignoradas }`. Ações: `PATCH …/conversas/[id]` com `{ acao: "ignorar" | "reativar" | "bloquear" | "desbloquear" | "dispensar" }` (sem `acao`, `{ pausar }` continua pausando e retomando). `dispensar` grava `Setting` `dispensada:<id>` (`src/lib/wa/situacao-service.ts`).
- Bloqueio no WhatsApp: `blockUsers` e `unblockUsers` (`client.ts`) chamam `POST` e `DELETE` em `<PHONE_NUMBER_ID>/block_users` com `{ messaging_product: "whatsapp", block_users: [{ user }] }`; `blockContact` e `unblockContact` (`admin.ts`) gravam `WaContact.blockedAt`. A Meta só aceita quem escreveu nas últimas 24 horas (erro 131047) e a lista tem até 64.000 números (139101). Bloquear também ignora a conversa (invariante: bloqueada ⇒ ignorada); reativar exige desbloquear antes; responder pelo painel a uma conversa bloqueada é recusado. **[NÃO VERIFICADO] contra a Meta de verdade:** o formato da chamada e da resposta (`block_users.added_users`, `failed_users[].errors[]`) veio de cópias da documentação e foi testado só contra o simulador local (`WHATSAPP_API_BASE`). Confira no primeiro bloqueio real; se a Meta responder diferente, o ajuste é só em `changeBlock` (`client.ts`).
- Números brasileiros: o WhatsApp às vezes identifica celulares sem o nono dígito. Toda comparação usa `phoneVariants` (com e sem o 9).
- Tabelas: `WaContact` e `WaMessage` (novas). `AiUsage` ganhou `cacheReadTokens` e `cacheWriteTokens`. `WaContact` ganhou `ignoredAt`, `ignoredReason` (padrão vazio) e `blockedAt`, todos opcionais ou com padrão, e `adSourceId`, `adHeadline`, `adClickId` (padrão vazio) e `adAt` (opcional), que guardam o anúncio de origem.
- Origem do anúncio: quando a pessoa abre a conversa por um anúncio de clique para o WhatsApp, a Meta manda um objeto `referral` na primeira mensagem (`source_id`, `source_type`, `headline`, `ctwa_clid`…). `parse.ts` lê (`referralOf`, com testes em `wa.test.ts`) e `saveInbound` guarda no contato só o **primeiro** (nunca o do dono, nunca troca depois). O painel mostra "Veio de um anúncio" na conversa e no pedido. A ferramenta `anuncios_origem` da secretária soma, por anúncio (`anuncios.ts`, puro, com testes em `anuncios.test.ts`), conversas, pedidos vivos e fechados (confirmado ou realizado); o gasto de cada anúncio fica no gerenciador de anúncios da Meta, não aqui. O `ctwa_clid` fica guardado para uma futura integração de conversões; hoje nada o envia de volta à Meta.
- Nenhuma mensagem sem retorno: mensagem do tipo `unsupported` não nasce como tratada em `saveInbound`. `process.ts` responde ao dono na hora; para cliente, `respondToClient` chama `replyUnsupported` (pede o reenvio, uma vez a cada 12 h, e avisa o dono). Se o modelo termina a última rodada sem texto, `runAgent` (`src/lib/margot/claude.ts`) devolve o que ele escreveu antes de chamar a ferramenta; se também não houver, o cliente recebe `fallbackReply` e o dono é avisado. Teste: `claude.test.ts` cobre o texto escrito antes da ferramenta. Na secretária (dono) a folga é maior: até 12 rodadas e 4.000 tokens por resposta. `runAgent` informa `truncated` quando a API corta por `max_tokens`, e `ownerReplyText` (`format.ts`, testado em `wa.test.ts`) nunca deixa o dono sem resposta: vazia vira pedido para dividir em partes, cortada no meio ganha "Diga *continua* que eu sigo". Antes, uma resposta longa cortada antes do texto não mandava nada.
- Corrigir despesa já lançada: `despesas_lancadas` (lista do mês, com código) → `corrigir_despesa` (só o que muda: data, valor, descrição, categoria) ou `excluir_despesa`, sempre com Confirmar. Regra pura em `src/lib/gestor/expense-fix.ts` (testes em `expense-fix.test.ts`): despesa paga não vai para data futura; se o pagamento era no mesmo dia do gasto, acompanha a data nova; ao confirmar, a despesa é lida de novo e, se mudou depois do botão, a ação é recusada. Antes, a Margot dizia que não conseguia editar e mandava para o painel.
- Histórico de uma conta ou fornecedor ("os pagamentos da retífica"): `contas_a_pagar` traz `abatimentos_feitos` (data e valor de cada abatimento, lidos das observações inteiras por `abatimentosDasNotas` em `src/lib/gestor/expense-split.ts`, com testes), e `despesas_lancadas` aceita período do ano (`AAAA`) ou, com busca e sem período, todos os meses, com `pago_em` e total. Antes, as observações chegavam cortadas em 200 caracteres e uma data de pagamento saiu como "03/??".
- Planejamento: a ferramenta `projetar_ano` da secretária faz as contas em código (`src/lib/gestor/projecao.ts`, puro, com testes em `projecao.test.ts`): cenários de eventos por mês, faturamento, custos, lucro do ano e por mês, margem e quantos eventos por mês empatam. Sem valores do dono, usa a média dos preços dos serviços ativos (sem adicionais), a média dos gastos lançados nos 6 meses fechados anteriores (sem manutenção e guincho) e, como reserva anual, a manutenção e o guincho dos últimos 12 meses. Só leitura; antes de imposto.
- Perguntas frequentes: em Regras → Políticas, o campo "Perguntas frequentes" (`faq` em `rules.ts`) é texto do dono que entra no prompt da Margot (`prompt.ts`) só quando preenchido. A regra do prompt é nunca deixar a pessoa só com "não sei": responde o que pode, diz o que a equipe fará e encaminha a pergunta exata.
- Avisos ao dono (`aviso.ts`, testado em `aviso.test.ts`): cada assunto novo que a Margot encaminha gera um aviso, mesmo dentro de 10 minutos do anterior; só o mesmo assunto repetido em sequência não avisa de novo. O último aviso de cada conversa fica em `Setting` (`ultimoAviso:<id do contato>`), sem coluna nova.
- Pendências da Margot (`pendencias.ts`, puro, com `pendencias.test.ts`; banco em `pendencias-service.ts`): o dono dita à secretária um pedido de melhoria ("anota pro Claude: ..."); `anotar_pendencia` guarda em `Setting` (`margotPendencia:<número>`), `pendencias` lista e `concluir_pendencia` fecha. A rotina da manhã do Claude lê em `GET /api/interno/secretaria?pendencias=1` (mesmo acesso restrito da leitura da conversa), abre o PR e o dono mescla. A Margot não tem acesso ao código.
- Parceiros: campo "Parceiros que indicamos" em Regras (`parceiros`), um por linha (nome, função, @). Entra no prompt do atendimento só quando preenchido; a secretária vê a lista e acrescenta com `adicionar_parceiro`. A Margot não confere Instagram: usa o @ como o dono escreveu.
- Mensagem que o WhatsApp não entrega, vinda de número que nunca mandou nada legível (chamada, enquete de empresa, spam): a conversa fica ignorada sozinha (`triage.ts`, motivo `nao_entregue`; números que chegaram antes da regra são ignorados em `customer.ts` na próxima mensagem), sem resposta nem aviso ao dono, em Conversas → Ignoradas. Volta sozinha quando a pessoa manda texto, áudio, foto ou documento. Cliente do painel e quem já conversou seguem com o pedido de reenvio.
- A secretária ignora ou reativa uma conversa com `ignorar_conversa` (mesmo efeito do botão Ignorar do painel). Pausar (`pausar_margot`) é outra coisa: o dono assume e continua recebendo aviso.
- Tom com o dono: a secretária usa emojis para organizar (um por item ou bloco). Com clientes, o tom continua formal.
- Variáveis opcionais: `WHATSAPP_OWNER_TEMPLATE` (padrão `aviso_margot`), `WHATSAPP_TEMPLATE_LANG` (`pt_BR`), `WHATSAPP_GRAPH_VERSION` (`v25.0`), `WHATSAPP_API_BASE` (só para testes), `WHATSAPP_DEBOUNCE_MS`, `VOICE_API_BASE`, `TRANSCRIBE_MODEL` (`gpt-4o-mini-transcribe`), `TTS_MODEL` (`gpt-4o-mini-tts`), `TTS_VOICE` (`coral`), `VOICE_FALLBACK_API_BASE` (`https://api.groq.com/openai/v1`) e `VOICE_FALLBACK_TRANSCRIBE_MODEL` (`whisper-large-v3-turbo`). Transcrição: `voice.ts` tenta o provedor principal e, se falhar por qualquer motivo (crédito, limite, fora do ar), a reserva; o aviso fica nos logs como "transcrição feita pela reserva". Sem a chave principal mas com a da reserva, a Margot ouve e não fala (`voiceReady` x `speechReady`).
- Política da Meta: desde janeiro de 2026 a API não aceita assistentes de IA "de uso geral". A Margot é um atendimento do próprio negócio (orçamento, reserva, cobrança), o que continua permitido; mantenha-a restrita ao assunto e sempre com a opção de falar com o Leonardo.
