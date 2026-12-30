---
name: processos
description: Especialista no módulo de Processos do SistemaRH Revest. Use este skill quando for implementar, depurar ou documentar qualquer coisa em modulos/processos/index.html — workflows, checklists, ficha de encaminhamento VT, e integração com colaboradores/cadastro.
---

# Skill: Módulo Processos — SistemaRH Revest

## Contexto do projeto

Sistema RH da Revest do Brasil. Stack: HTML + CSS + JS puro, sem framework.
Backend: Supabase REST API (`https://rujtbxwssiofiialnbbg.supabase.co`).

Arquivo principal:
- `C:\Users\reves\SistemaRH\modulos\processos\index.html` — painel interno de workflows e checklists

## Regras obrigatórias

1. **Nunca separar CSS ou JS em arquivos externos** — tudo permanece inline no HTML.
2. **NUNCA usar a chave secreta do Supabase no browser** — apenas `SB_KEY` (publishable).
3. **Sempre apresentar proposta antes de implementar** — aguardar aprovação da usuária.
4. **Nunca abreviar valores** (`R$ 12.500,00`, não `12,5k`).
5. **`guardModulo('processos')` obrigatório** — primeira linha do bloco de auth; ver [[permissoes]].
6. **curl falha com PGRST102 para texto português** — acentos/cedilha em `--data-binary` causam `Empty or invalid json` mesmo com escape Unicode. Para UPDATEs com texto em português, **sempre fornecer SQL para o Supabase SQL Editor**; nunca tentar via curl.

## Credenciais

```js
const SB_URL = 'https://rujtbxwssiofiialnbbg.supabase.co';
const SB_KEY = 'sb_publishable_V4jUw9qvHjN9LvncGunqNQ_o_dj0RdH';
```

## Tabelas Supabase

### `processos_rh`
`id, tipo, status, colaborador_id, colaborador_nome, dados_extras (JSONB), criado_em`

- `status`: `'aberto'` | `'concluido'` | `'cancelado'`
- `dados_extras`: campo livre JSONB; usado para `operacao`, `convite_id`, dados de VT (`vt_cartao`, `vt_passes`, `vt_linha`, `vt_viacao`), `mes_vigencia`
- `colaborador_id` pode ser `null` quando criado na aprovação de admissão (antes do colaborador existir)

### `processos_checklist`
`id, processo_id, item (TEXT), concluido (BOOL), prazo_dias (INT), ordem (INT)`

## Tipos de processo (TIPO_CONFIG)

| tipo | label | cor | icon |
|---|---|---|---|
| `admissao` | Admissão | blue | 👤 |
| `vt_alteracao` | VT (dinâmico — ver abaixo) | dinâmico | 🚌 |
| outros tipos | conforme TIPO_CONFIG | — | — |

### Tipo `vt_alteracao` — label e cor dinâmicos

O label e a cor do card dependem de `dados_extras.operacao`:

```js
const _exOp = (p.dados_extras || {}).operacao;
cfg = {
  icon: '🚌',
  label: _exOp === 'exclusao' ? 'Exclusão de VT'
       : _exOp === 'alteracao' ? 'Alteração de VT'
       : 'Inclusão de VT',
  cor:   _exOp === 'exclusao' ? 'red'
       : _exOp === 'alteracao' ? 'purple'
       : 'green',
};
```

Isso se aplica em `buildCard`, `buildCardCancelado` e `phistAbrir`.

## CHECKLISTS — estrutura

O objeto `CHECKLISTS` tem tipos como chaves. Para `vt_alteracao`, a estrutura é aninhada por operação:

```js
const CHECKLISTS = {
  admissao: [ /* 17+ itens */ ],

  vt_alteracao: {
    inclusao: [
      { item: 'Solicitação registrada', prazo_dias: 0 },
      { item: 'Encaminhar solicitação ao Financeiro — inclusão de cartão VT', prazo_dias: 1 },
      { item: 'Confirmar carga/ativação do cartão pelo Financeiro', prazo_dias: 5, _acao_vt: true },
      { item: 'Comunicar colaborador que VT está ativo', prazo_dias: 5 },
    ],
    exclusao: [
      { item: 'Solicitação registrada', prazo_dias: 0 },
      { item: 'Encaminhar solicitação ao Financeiro — cancelamento de cartão VT', prazo_dias: 1 },
      { item: 'Confirmar cancelamento pelo Financeiro', prazo_dias: 5, _acao_vt: true },
    ],
    alteracao: [
      { item: 'Solicitação registrada', prazo_dias: 0 },
      { item: 'Encaminhar solicitação ao Financeiro — alteração de dados VT', prazo_dias: 1 },
      { item: 'Confirmar atualização pelo Financeiro', prazo_dias: 5, _acao_vt: true },
    ],
  },
};
```

### Como `criarProcesso` resolve o checklist

```js
let _chklSrc = CHECKLISTS[tipo];
if (tipo === 'vt_alteracao') {
  const op = dadosExtras?.operacao || 'inclusao';
  _chklSrc = _chklSrc?.[op] || [];
}
let itensBase = [...(_chklSrc || [])];
```

## Formulário de criação manual de VT

Usa radio buttons (não dropdown) para selecionar a operação:

```html
<label><input type="radio" name="xVtOperacao" value="inclusao" checked> Inclusão</label>
<label><input type="radio" name="xVtOperacao" value="exclusao"> Exclusão</label>
<label><input type="radio" name="xVtOperacao" value="alteracao"> Alteração</label>
```

A função `toggleCamposVTAlteracao()` exibe/oculta os campos específicos de cada operação:
- **Inclusão**: cartão, passes, linha, viação, foto do cartão (opcional) — IDs: `xVtCartao`, `xVtPasses`, `xVtLinha`, `xVtViacao`, `xVtFotoCartao`
- **Alteração**: campos separados — IDs: `xVtCartaoAlt`, `xVtPassesAlt`, `xVtLinhaAlt`, `xVtViacaoAlt`
- **Exclusão**: apenas motivo (`xVtMotivo`)

```js
function toggleCamposVTAlteracao() {
  const op = document.querySelector('input[name="xVtOperacao"]:checked')?.value;
  // exibe/oculta divs de campo conforme op
}
```

## Ficha de Encaminhamento VT

Exibida dentro do card expandido de processos `vt_alteracao`. Permite que o RH preencha, salve e imprima os dados de VT sem sair do módulo.

### Estrutura no DOM

```html
<div class="ficha-vt-wrap" id="fichaVT-wrap-${p.id}"></div>
```

Inserida na `.processo-row-detalhe` apenas para cards `vt_alteracao`.

### Carregamento lazy

`toggleRow(id)` chama `_renderFichaVT(id, fichaWrap)` apenas na primeira abertura do card, controlado por `fichaWrap._loaded`.

### Query do colaborador (dentro de `_renderFichaVT`)

```js
colaboradores?id=eq.${colabId}&select=nome,setor,matricula,cpf,data_nascimento,empresa_registro,vt_cartao,vt_passes,vt_linha
```

**Não inclui** `cargo` nem `data_admissao` — intencionalmente removidos da ficha VT.

### Seção "Dados do Colaborador" — campos exibidos

| Campo | Origem | Editável? |
|---|---|---|
| Colaborador | `proc.colaborador_nome` | Não |
| Matrícula | `colab.matricula` | Não |
| CPF | `colab.cpf` (formatado `000.000.000-00`) | **Sim** — `_salvarCpfVT` |
| Data de Nascimento | `colab.data_nascimento` | Não |
| Setor | `colab.setor` sem prefixo numérico (`_stripNum`) | Não |
| Empresa / Unidade | `colab.empresa_registro` | Não |
| Mês de Vigência | `dados_extras.mes_vigencia` (default: próximo mês) | **Sim** — `_salvarVigenciaVT` |

### Seção "Dados do Vale Transporte" — campos

| Campo | ID DOM | dados_extras key |
|---|---|---|
| Nº Cartão VT | `fichaVT-cartao-${procId}` | `vt_cartao` |
| Passes / Dia | `fichaVT-passes-${procId}` | `vt_passes` |
| Linha de Ônibus | `fichaVT-linha-${procId}` | `vt_linha` |
| Viação | `fichaVT-viacao-${procId}` | `vt_viacao` |

### Seção "Foto do Cartão" (apenas inclusão/alteração)

Upload opcional de imagem do cartão VT. Fluxo em 2 etapas:
1. Selecionar arquivo → preview imediato com botões de rotação
2. Confirmar → upload para Storage + registro em `colaborador_documentos`

Estado por processo: `_vtFotoState[procId] = { b64, rotation }`

Após upload bem-sucedido, exibe miniatura + botões **Trocar** (re-abre seletor) e **Excluir** (remove do Storage e do banco com confirmação).

**Auth de Storage:** SEMPRE `Authorization: Bearer ${SB_KEY}` — nunca `SB_HEADERS.Authorization` (que usa o access_token do usuário).

### Funções principais

#### `_renderFichaVT(procId, wrap)`
- Async; busca colaborador e renderiza ficha colapsável com badge colorido por operação
- Cor: inclusão=verde, exclusão=vermelho, alteração=roxo

#### `_toggleFichaVT(procId)`
- Alterna visibilidade de `#fichaVT-body-${procId}` + rotaciona chevron

#### `_salvarDadosVT(procId)`
- Debounced 800ms
- Lê `fichaVT-cartao`, `fichaVT-passes`, `fichaVT-linha`, `fichaVT-viacao`
- PATCH em `processos_rh.dados_extras` com todos os campos VT

#### `_salvarVigenciaVT(procId, valor)`
- PATCH em `processos_rh.dados_extras.mes_vigencia` (formato `YYYY-MM`)
- Chamado no `onchange` do `<input type="month">`

#### `_salvarCpfVT(procId, input)`
- Chamado no `onblur` do campo CPF
- Valida 11 dígitos; PATCH em `colaboradores.cpf` (sem formatação — só dígitos)
- Fundo amarelo quando vazio, borda vermelha se inválido

#### `_usarDadosCadastroVT(procId)`
- GET `colaboradores?select=vt_cartao,vt_passes,vt_linha` (viação não está no cadastro)
- Preenche inputs e chama `_salvarDadosVT` imediatamente

#### `_imprimirFichaVT(procId)` — async
- Busca dados frescos do colaborador (query separada, não reutiliza DOM)
- Lê CPF e mês de vigência dos inputs atuais (para pegar edições não salvas)
- HTML próprio de impressão: grid 2×2 para dados VT (cartão, passes, linha, viação)
- Mês de vigência exibido por extenso: `Outubro / 2026`
- Assinaturas: "Solicitado por (RH)" + "Recebido por (Financeiro)"

#### `_renderSucessoFotoVT(procId, url)`
- Renderiza miniatura + link + botões Trocar e Excluir após upload

#### `_excluirFotoVT(procId, url)`
- Confirm → DELETE Storage (`/storage/v1/object/colaborador-docs` com `{ prefixes: [path] }`) + DELETE `colaborador_documentos?url=eq.${url}`

#### Funções de rotação de foto
- `_rotateImageB64(b64, degrees)` — canvas, retorna Promise\<base64\>
- `_selecionarFotoVT(procId, input)` — lê FileReader, inicia preview
- `_rotarFotoVT(procId, delta)` — aplica rotação acumulada, re-renderiza preview
- `_renderPreviewFotoVT(procId)` — renderiza preview com botões ↺ ↻ + Confirmar + ✕
- `_vtFotoSeletorHtml(procId)` — HTML do botão seletor inicial (reutilizado após cancelar/excluir)
- `_confirmarFotoVT(procId)` — converte base64 para Blob via `fetch(state.b64).blob()`, upload JPEG

### Botão "×" (limpar campos)
Cada campo de VT tem um botão `×` que zera o input e dispara `_salvarDadosVT`.

## Conclusão de processo — `_executarConclusao`

### Tipo `reajuste` — conclusão atômica via RPC

Quando `_proc.tipo === 'reajuste'`, a conclusão **não** faz PATCH direto em `processos_rh`. Em vez disso, chama a função PostgreSQL `fn_concluir_reajuste` que executa tudo atomicamente:

```js
// Salva justificativa se preenchida
if (justificativa) {
  await fetch(`${SB_URL}/rest/v1/processos_rh?id=eq.${processoId}`, {
    method: 'PATCH', headers: SB_HEADERS,
    body: JSON.stringify({ dados_extras: { ...(_proc.dados_extras || {}), justificativa } })
  });
}

// Chama RPC atômico
let rpcRes, rpcOk = false;
const rpcR = await fetch(`${SB_URL}/rest/v1/rpc/fn_concluir_reajuste`, {
  method: 'POST', headers: SB_HEADERS,
  body: JSON.stringify({ p_processo_id: processoId, p_usuario: _usuario })
});
// (JWT retry pattern idêntico ao resto do módulo)
if (rpcR.ok) { rpcRes = await rpcR.json(); rpcOk = rpcRes?.ok; }

// Toast diferenciado por vigência
if (rpcOk) {
  if (rpcRes.aplicado) {
    toast(`Reajuste concluído! Novo salário aplicado a partir de ${rpcRes.data_vigencia}`);
  } else {
    toast(`Reajuste registrado! O novo salário entrará em vigor em ${rpcRes.data_vigencia}`);
  }
  return; // early return — VT/transferência não é tocado
}
```

**Função `fn_concluir_reajuste` (migration 152, dez/2026 — substitui 076/083)** — 7 etapas atômicas em PL/pgSQL + 2 guards de Promoção:

| Etapa | O que faz |
|---|---|
| Guard 1 | Se `v_tipo_evento = 'promocao'` e `v_cargo_novo IS NULL` → retorna `{ok:false, erro}` com mensagem amigável |
| 1 | `SELECT ... FOR UPDATE` em `processos_rh` — evita conclusão simultânea |
| 2 | Extrai e valida `data_vigencia`, `salario_novo`, `cargo_novo` de `dados_extras` |
| 3 | `SELECT ... FOR UPDATE` em `colaboradores` — captura `v_cargo_ant` via `COALESCE(dados_extras->>'cargo_anterior', colaboradores.cargo)` |
| Guard 2 | Se `v_tipo_evento = 'promocao'` e `NOT v_cargo_mudou` → retorna `{ok:false, erro}` com cargo_anterior no texto |
| 4 | Verifica idempotência: se já existe em `historico_remuneracao`, pula INSERT |
| 5 | UPDATE `processos_rh` → `status='concluido'`, grava `percentual_real` e `salario_anterior` em `dados_extras` |
| 6 | INSERT em `historico_remuneracao` (`ON CONFLICT DO NOTHING`) |
| 7 | Se `data_vigencia <= CURRENT_DATE`: UPDATE `colaboradores.salario/cargo` + dois eventos JSONB em `colaboradores.historico` |

Retorna `{ ok, aplicado, data_vigencia, salario_novo, percentual }` ou `{ ok: false, erro }`.

**`v_cargo_ant` — prioridade `dados_extras` (migration 152):**
```sql
v_cargo_ant := COALESCE(
  NULLIF(TRIM(v_extras->>'cargo_anterior'), ''),
  COALESCE(v_colab.cargo, '')
);
```
Isso garante que importações feitas após a criação do processo não sobrescrevam o cargo que estava vigente no momento da criação.

**`v_cargo_mudou`:** `TRUE` somente se `v_cargo_novo IS NOT NULL AND v_cargo_novo IS DISTINCT FROM v_cargo_ant`.

**BUG CONHECIDO (corrigido out/2026):** linha original `salario = v_salario_novo::TEXT` causava erro `column "salario" is of type numeric but expression is of type text`. Fix: `salario = v_salario_novo` (sem cast). Migration 152 já contém a versão correta.

**Idempotência:** `UNIQUE (colaborador_id, processo_id)` + `FOR UPDATE` previnem duplicatas mesmo se "Concluir" for clicado duas vezes. Processo já concluído retorna `{ ok: true, aviso: 'Processo já estava concluído' }`.

### Tipo `vt_alteracao` — sincronização com cadastro

Após PATCH `status='concluido'` bem-sucedido, verifica se deve sincronizar dados VT de volta ao cadastro:

```js
const _proc = _PROC_MAP[processoId];
if (
  _proc &&
  _proc.tipo === 'vt_alteracao' &&
  ['inclusao', 'alteracao'].includes(_proc.dados_extras?.operacao) &&
  _proc.colaborador_id
) {
  const _ex = _proc.dados_extras || {};
  const _vtPatch = {};
  if (_ex.vt_cartao != null) _vtPatch.vt_cartao = _ex.vt_cartao;
  if (_ex.vt_passes != null) _vtPatch.vt_passes = parseInt(_ex.vt_passes);
  if (_ex.vt_linha  != null) _vtPatch.vt_linha  = _ex.vt_linha;
  // vt_viacao não tem coluna em colaboradores — fica só em dados_extras
  if (Object.keys(_vtPatch).length) {
    await fetch(`${SB_URL}/rest/v1/colaboradores?id=eq.${_proc.colaborador_id}`, {
      method: 'PATCH', headers: SB_HEADERS,
      body: JSON.stringify(_vtPatch)
    });
  }
}
```

**Regra:** só sincroniza em `inclusao` e `alteracao` (não em `exclusao`). Exclusão não altera dados VT no cadastro.

## Checklists — regras de prazo (out/2026)

### Demissão — prazos legais preservados

O checklist `demissao` mantém `prazo_dias` em todos os itens — prazos trabalhistas com validade legal.

### Todos os demais tipos — sem prazo

Tipos `reajuste`, `vt_avulso`, `vt_alteracao` (todos os subtipos), `prorrogacao_experiencia`, `avaliacao_final_experiencia`, `bonus_indicacao`, `atestado`, `transferencia_cnpj`: **`prazo_dias` removido** de todos os itens (out/2026).

**Motivo:** prazos arbitrários causavam alerta "Vencido" constante, gerando fadiga de alertas sem valor real. Somente obrigações legais têm prazo.

**Fix colateral (out/2026):** ao salvar checklist no banco, linha corrigida de `prazo_dias: it.prazo_dias ?? 0` para `prazo_dias: it.prazo_dias ?? null`. O `?? 0` fazia itens sem prazo serem gravados com `prazo_dias=0` (= prazo "hoje"), gerando alertas "Vencido" no próximo acesso.

### Badge de urgência — restrito a demissões (commit `9341113`, out/2026)

Os badges `⚠ Prazo vencido` e `⏰ Vence hoje` em `buildCard` só são exibidos quando `p.tipo === 'demissao'`. Para admissão, VT e todos os demais tipos, o badge não é renderizado — apenas a barra de progresso continua visível.

### Agrupamento "Atrasados / Próximos / Em andamento" — restrito a demissões (commit `e57fbe6`, out/2026)

A constante `TIPOS_COM_PRAZO_REGULATORIO = new Set(['demissao'])` governa **tanto** os badges quanto o agrupamento em `_renderAndamento`:

```js
const atrasados = processos.filter(p => TIPOS_COM_PRAZO_REGULATORIO.has(p.tipo) && _diasRestantesProcesso(p) < 0);
const proximos  = processos.filter(p => TIPOS_COM_PRAZO_REGULATORIO.has(p.tipo) && _diasRestantesProcesso(p) >= 0 && _diasRestantesProcesso(p) <= 7);
const normais   = processos.filter(p => !TIPOS_COM_PRAZO_REGULATORIO.has(p.tipo) || _diasRestantesProcesso(p) > 7);
```

Admissões, VT e demais tipos sempre caem em "Em andamento" diretamente. `_diasRestantesProcesso` é um cálculo puro de dias restantes, sem lógica de negócio embutida — a regra de exclusão vive nas três linhas de agrupamento, não na função.

Para adicionar um tipo com prazo regulatório real no futuro: inserir seu nome em `TIPOS_COM_PRAZO_REGULATORIO`.

### Checklist `admissao` — melhorias UX (commits `cf928bf`→`4e9dc97`, out/2026)

**Item removido:** `'Cadastro no sistema concluído'` — retirado de `CHECKLISTS.admissao` e de `GRUPOS_ADMISSAO`. Processos antigos que tinham o item no banco foram corrigidos via SQL DELETE (out/2026). Novos processos não o terão.

**Ordem do grupo Sistemas (commit `4b6442f`, out/2026):** Fronter → Sênior → Solicitar e-mail TI. Processos existentes corrigidos via UPDATE na coluna `ordem` do banco.

**Grupo fallback "📌 Outros" — mantido intencionalmente:** itens do banco que não pertencem a nenhum grupo de `GRUPOS_ADMISSAO` aparecem neste grupo. Serve como rede de segurança para detectar inconsistências (ex: item legado sem grupo mapeado). **Não remover.**

**Item Alelo em todas as admissões (commit `f60520a`, out/2026):** `'Pedir cartão Alelo Pagamento'` é incluído em **todos** os checklists de admissão, independente de cargo. A condição `if (/vendedor/.test(cargo))` foi removida — o `cargo` é sempre `null` no momento da criação (pré-efetivação). Colaboradores que não usam marcam "Não utiliza". Inserção logo após `'Inserir no Vale Gás'` via `findIndex + slice` em `criarProcesso`.

**Meta de conclusão compacta:** exibe apenas `✓ [primeiro nome]` inline. Tooltip no hover mostra `Concluído em DD/MM/AAAA HH:MM por Nome Completo`. Consistente entre render inicial (`itemHtml`) e atualização DOM (`toggleItem`).

**"Não utiliza" por item** — grupos `💳 Benefícios` e `🛡️ Planos & Seguros` têm flag `naoUtilizavel: true` em `GRUPOS_ADMISSAO`. `ITENS_NAO_UTILIZAVEL` é um Set derivado automaticamente:

```js
const ITENS_NAO_UTILIZAVEL = new Set(
  GRUPOS_ADMISSAO.filter(g => g.naoUtilizavel).flatMap(g => g.itens)
);
```

- Botão `⊘ Não utiliza` aparece no hover, posicionado **dentro de `.checklist-item-main` após o texto** (não no canto direito)
- Clicar: `concluido=true`, `observacao='N/A: não utiliza'`, texto fica cinza, rótulo `⊘ Não utiliza` em **vermelho** (`var(--red)`)
- Checkbox fica `disabled` no estado "não utiliza"
- Botão ↩ permite reverter: limpa todos os campos, reinsere botão ⊘ após o texto
- Barra de progresso e badge do grupo contam o item como concluído
- Funções: `marcarNaoUtiliza(checklistId, processoId)` e `reverterNaoUtiliza(checklistId, processoId)`
- Detecção do estado: `c.concluido && c.observacao?.startsWith('N/A:')`

### Checklist `reajuste` — itens atuais

```js
reajuste: [
  { item: 'Aprovação do gestor' },
  { item: 'Comunicar ao colaborador por escrito' },
  { item: 'Atualizar folha de pagamento' },
]
```

Item "Atualizar salário no sistema" **removido** (out/2026) — o sistema agora atualiza automaticamente via `fn_concluir_reajuste` ao concluir o processo.

## Cache global `_PROC_MAP`

`_PROC_MAP` é um objeto `{ [id]: processoObj }` populado durante o carregamento dos cards.
Usado por `_executarConclusao`, `_renderFichaVT` e demais funções que precisam do objeto processo pelo id.

## Formulário de Reajuste Salarial (out/2026)

Tipo `reajuste` no formulário de novo processo. Campos e IDs:

| ID DOM | Campo | Tipo | Observação |
|---|---|---|---|
| `xSalarioAtual` | Salário atual | `input readonly` | `data-raw` com valor numérico para cálculo |
| `xSalarioNovo` | Novo salário | `input text` | `oninput="_mascaraMonetaria(this);_calcPercentualReajuste()"` |
| `xPercentualReajuste` | Percentual | `input readonly` | Calculado em tempo real; aceita valor negativo (vermelho) |
| `xMotivoReajuste` | Motivo | `select` | Carregado de `param_motivo_reajuste` |
| `xDataVigencia` | Data de vigência | `input date` | — |
| `xNovaFuncao` | Nova função | `select` | Carregado de `param_cargo?ativo=eq.true&order=nome`; opção default "Nenhuma mudança de cargo" |
| `xObservacaoReajuste` | Observação | `textarea` | Opcional |

### Funções auxiliares

```js
// Máscara monetária — formata enquanto digita
function _mascaraMonetaria(el) {
  let raw = el.value.replace(/\D/g, '');
  if (!raw) { el.value = ''; return; }
  const num = parseInt(raw, 10) / 100;
  el.value = num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// Percentual calculado — lê data-raw do salário atual
function _calcPercentualReajuste() {
  const atual = parseFloat(document.getElementById('xSalarioAtual')?.dataset.raw) || 0;
  const novoRaw = (document.getElementById('xSalarioNovo')?.value || '').replace(/[^\d,]/g, '').replace(',', '.');
  const novo = parseFloat(novoRaw) || 0;
  const pctEl = document.getElementById('xPercentualReajuste');
  // exibe +/-X,XX% e colore conforme sinal
}

// Carrega param_motivo_reajuste (lazy, chamado no setTimeout ao abrir o form)
async function _carregarMotivosReajuste() { ... }

// Carrega param_cargo (lazy, chamado no mesmo setTimeout)
async function _carregarCargosReajuste() { ... }

// Atualiza label de nova_funcao e regras visuais conforme motivo selecionado
function _onMotivoReajusteChange() { ... }
```

O `setTimeout` que dispara ambas as cargas:
```js
setTimeout(() => { _carregarMotivosReajuste(); _carregarCargosReajuste(); }, 0);
```

### Validação de Promoção (motivo 0.2) — frontend (dez/2026)

Quando `xMotivoReajuste.value === '0.2'` (Promoção), o campo `xNovaFuncao` passa a ser **obrigatório**. A função `_onMotivoReajusteChange()` atualiza o label dinamicamente:

```js
function _onMotivoReajusteChange() {
  const motivo = document.getElementById('xMotivoReajuste')?.value || '';
  const lbl    = document.getElementById('lblNovaFuncao');
  const aviso  = document.getElementById('avisoNovaFuncao');
  if (!lbl) return;
  if (motivo === '0.2') {
    lbl.innerHTML = 'Nova função <span style="color:#b91c1c;font-weight:600;">*</span> <span style="font-weight:400;color:#b91c1c;font-size:12px;">(obrigatória para Promoção)</span>';
  } else {
    lbl.innerHTML = 'Nova função <span style="font-weight:400;color:#667085">(opcional — preencha somente se houver mudança de cargo)</span>';
    if (aviso) aviso.style.display = 'none';
  }
}
```

No submit, duas validações bloqueiam a criação se motivo=0.2:
1. `novaFuncao` vazio → exibe aviso `#avisoNovaFuncao` + toast de erro
2. `novaFuncao.toLowerCase() === cargoAtual.toLowerCase()` → mesmo cargo → exibe aviso com nome do cargo atual

O `cargoAtual` é lido de `fColabCargo` (input hidden populado por `selecionarColab()`).

### `dados_extras` salvo ao criar processo

```js
{
  salario_novo:      <number>,   // obrigatório
  data_vigencia:     'YYYY-MM-DD',
  percentual:        <number>,   // calculado
  motivo_codigo:     '0.x',
  motivo_descricao:  'Mérito',
  cargo_anterior:    'Motorista C',   // capturado em fColabCargo no momento da criação
  nova_funcao:       'Coordenador Comercial' | null,
  observacao:        'texto' | null,
}
```

### Exibição no card (painel Em andamento)

`Novo salário: R$ X.XXX,XX a partir de DD/MM/AAAA · +X,XX% · Motivo`
Percentual em verde (`#166534`) se positivo, vermelho (`#991b1b`) se negativo.

### Tabela `param_motivo_reajuste` (migration 074, out/2026)

```sql
CREATE TABLE param_motivo_reajuste (
  id SERIAL PRIMARY KEY, codigo TEXT NOT NULL, descricao TEXT NOT NULL,
  ordem INTEGER DEFAULT 0, ativo BOOLEAN DEFAULT true, criado_por TEXT,
  CONSTRAINT uq_pmr_codigo UNIQUE (codigo)
);
```
Registros padrão: Mérito (0.1), Promoção (0.2), Dissídio coletivo (0.3), Equiparação salarial (0.4), Acordo coletivo (0.5), Enquadramento (0.6).

> **Atenção:** o registro `codigo='dissidio_coletivo'` foi incluído na Mig 106 com `label='Reajuste integral'` (erro de cadastro). Deve ser corrigido para **"Dissídio coletivo"** no Parâmetros Gerais.

### Convenção do campo `percentual` em `historico_remuneracao` (definida out/2026)

**Inteiro percentual:** `6.0` representa 6%, **não** `0.06`.

- Ao inserir via script/API: usar o valor direto (ex: `6.0`, `2.5`)
- A tela (`ficha-render.js`) usa `pctNum.toFixed(2)` diretamente — sem multiplicar por 100
- Se a fonte (planilha, sistema externo) armazena como decimal (`0.06`): multiplicar por 100 antes de inserir
- Para piso salarial sem percentual informado: calcular `round((sal_nov/sal_ant - 1) * 100, 4)`

### Migração de massa em `historico_remuneracao` — boas práticas (Mig 106–107, out/2026)

- `motivo_descricao` deve ser preenchido com o label do `param_motivo_reajuste` correspondente ao `motivo_codigo` (a tela usa esse campo para exibição, com fallback para "Reajuste salarial")
- `observacao`: usar texto informativo da fonte quando existir; `NULL` quando vazio ou genérico (ex.: "Reajuste integral" é rótulo sem valor — descartar)
- Para demitidos **após** a data de vigência: inserir histórico normalmente, mas **não** atualizar `colaboradores.salario`
- Para colaboradores com múltiplos vínculos (inativo+ativo): usar o vínculo **ativo** para reajuste salarial
- **Idempotência obrigatória:** verificar existência de cada registro antes de inserir (por `colaborador_id + data_vigencia + motivo_codigo`). PATCH em `colaboradores` só executa se houve inserção nessa execução — nunca sobrescrever alteração posterior de outro processo
- **`historico_eventos` em migrações:** constraint `origem` aceita apenas `'sistema'` — nunca usar `'migracao'`
- **Mudança de setor causada por promoção:** incluir `setor_anterior`/`setor_novo` nos `dados` do evento `promocao`, sem criar `alteracao_setor` separado. `alteracao_setor` é para mudança sem promoção de cargo
- **Motivos carregados do banco:** não hardcodar labels de `param_motivo_reajuste` — carregar via query e usar snapshot no momento do registro (Mig 107: labels carregados de `param_motivo_reajuste?select=codigo,descricao,ativo`)

---

## Tipo `transferencia_cnpj`

Processo para registrar transferência de colaborador entre empresas/unidades do grupo.

### `tipo_transferencia` — parametrizado (Mig 102–103, out/2026; expandido dez/2026)

O campo `tipo_transferencia` em `dados_extras` é carregado dinamicamente de `param_tipo_transferencia`:

| código | label | O que altera | Matrícula | Nova admissão |
|---|---|---|---|---|
| `unidade` | Mudança de Unidade | só `empresa_atuacao` | Não | Não |
| `cnpj` | Transferência de CNPJ — matriz ou filial da mesma empresa | `empresa_registro` + `empresa_atuacao` + `matricula` | **Obrigatória** | Não |
| `novo_grupo` | Novo Contrato — CNPJ de outra empresa do grupo | `empresa_registro` + `empresa_atuacao` + `matricula` + `data_admissao` | **Obrigatória** | **Obrigatória** |

**SQL dos tipos (executado no Supabase SQL Editor, dez/2026):**
```sql
UPDATE param_tipo_transferencia SET
  label    = 'Mudança de Unidade',
  descricao = 'Altera apenas empresa de atuação. Empresa de registro, matrícula e datas permanecem inalteradas.'
WHERE codigo = 'unidade';

UPDATE param_tipo_transferencia SET
  label    = 'Transferência de CNPJ — matriz ou filial da mesma empresa',
  descricao = 'Altera empresa de registro e empresa de atuação. Matrícula nova obrigatória. Data de ingresso no grupo é preservada automaticamente.'
WHERE codigo = 'cnpj';

UPDATE param_tipo_transferencia SET
  label    = 'Novo Contrato — CNPJ de outra empresa do grupo',
  descricao = 'Novo vínculo empregatício em outro CNPJ do grupo. Atualiza empresa de registro, empresa de atuação e data de admissão. Data de ingresso no grupo é preservada automaticamente. Nova matrícula e nova data de admissão obrigatórias.'
WHERE codigo = 'novo_grupo';
```

**Radios no formulário:** renderizados via fetch de `param_tipo_transferencia?ativo=eq.true&order=ordem`. A hint de descrição (`xTipoTransferenciaHint`) é atualizada a cada mudança de seleção.

**Campos dinâmicos por tipo** (`atualizarCamposDinamicos()`):
- `data-requer-matricula` em radios `cnpj` e `novo_grupo` → exibe `xNovaMatriculaGrp`
- `data-requer-admissao` apenas em radio `novo_grupo` → exibe `xNovaDataAdmissaoGrp`

**Validação obrigatória:** se nenhum radio selecionado, exibe toast de erro e bloqueia conclusão. Sem fallback hardcoded.

**Fallback somente para processos legados:** `|| 'unidade'` aplicado apenas ao ler `dados_extras` de processos criados antes da parametrização — nunca afeta novos processos.

### Campos extras (`dados_extras`)

| key | descrição |
|---|---|
| `empresa_origem` | preenchida automaticamente do `colaboradores.empresa_registro` ao selecionar o colaborador |
| `empresa_destino` | selecionada via `<select>` carregado de `param_empresa?ativo=eq.true` (excluindo origem) |
| `empresa_destino_id` | id da empresa destino — para identificação futura |
| `data_transferencia` | data da transferência (`<input type="date">`) |
| `tipo_transferencia` | código do tipo: `'unidade'`, `'cnpj'` ou `'novo_grupo'` |
| `nova_matricula` | nova matrícula na empresa destino (obrigatório para `cnpj` e `novo_grupo`) |
| `nova_data_admissao` | nova data de admissão (obrigatório apenas para `novo_grupo`) |

### Busca de colaborador — campos incluídos na query

```
colaboradores?nome=ilike.*q*&ativo=eq.true&select=id,nome,cargo,salario,empresa_registro,setor,matricula&limit=10
```

Campos ocultos populados em `selecionarColab`:
- `fColabEmpresa` — empresa de registro atual
- `fColabSetor` — setor atual
- `fColabMatricula` — matrícula atual

### Checklist padrão

```js
transferencia_cnpj: [
  { item: 'Comunicar a movimentação ao escritório contábil' },
  { item: 'Atualizar folha de pagamento com novo vínculo' },
  { item: 'Verificar benefícios vinculados (VA, VT, Plano de Saúde)' },
]
```

### Conclusão — `_executarConclusao` — atomicidade (dez/2026)

**Ordem obrigatória:** PATCH em `colaboradores` ANTES de concluir o processo. Se o PATCH falhar, o processo permanece "em andamento" (não concluído). Nunca o inverso.

**Validação de matrícula única** (antes de qualquer escrita):
```js
// Para cnpj e novo_grupo: verifica unicidade na empresa destino
colaboradores?matricula=eq.{nova_matricula}&empresa_registro=eq.{destino}&ativo=eq.true&id=neq.{colab_id}&select=id,nome&limit=1
// Se retornar resultado: throw error (bloqueia conclusão)
```

**Idempotência (`jaAplicado`):** antes de inserir no `historico` JSONB, verifica se o último entry já tem `tipo` + `para` + `data` + `usuario` idênticos. Previne duplicatas em retry.

**Patches por tipo:**

| tipo | Campos alterados em `colaboradores` |
|---|---|
| `unidade` | `empresa_atuacao` |
| `cnpj` | `empresa_registro`, `empresa_atuacao`, `matricula` |
| `novo_grupo` | `empresa_registro`, `empresa_atuacao`, `matricula`, `data_admissao`; preserva `data_ingresso_grupo` (preenche com `data_admissao` anterior se ainda não definido) |

**Regra `data_ingresso_grupo` para `novo_grupo`:**
```js
if (dados.nova_data_admissao) {
  if (!colab?.data_ingresso_grupo) patch.data_ingresso_grupo = colab?.data_admissao; // preserva data anterior
  patch.data_admissao = dados.nova_data_admissao;
}
```

**Entradas geradas em `colaboradores.historico` (JSONB append):**

| tipo | entry |
|---|---|
| `unidade` | `{tipo:'empresa', de:empresa_atuacao_anterior, para:destino, data, usuario, detalhe:'Mudança de unidade de trabalho: X → Y'}` |
| `cnpj` | `{tipo:'empresa', de:empresa_registro_anterior, para:destino, data, usuario, detalhe:'Transferência de CNPJ — mesmo grupo: X → Y · Matrícula: A → B'}` |
| `novo_grupo` | `{tipo:'empresa', de:empresa_registro_anterior, para:destino, data, usuario, detalhe:'Novo contrato — grupos diferentes: X → Y · Matrícula: A → B · Nova admissão: YYYY-MM-DD'}` |
| `mudanca_setor` | `{tipo:'setor', de:setor_anterior, para:setor_novo, data, usuario}` |

**Nunca altera `data_ingresso_grupo` diretamente via transferência** — somente indiretamente como fallback no `novo_grupo` quando o campo ainda era nulo.

### Relação com `data_ingresso_grupo`

Colaboradores transferidos de CNPJ têm `data_ingresso_grupo` preenchida manualmente (a data em que entraram no grupo, não na empresa atual).

**Regra global de tempo de casa (padronizada 2026-10-07):** `data_ingresso_grupo || data_admissao` é a data de referência para **todo cálculo e exibição de tempo de empresa** em qualquer tela. `data_admissao` é dado contratual do CNPJ atual — exibido separadamente como "Admissão", nunca substitui `data_ingresso_grupo` para tempo de casa.

Telas que aplicam essa regra:
- `modulos/relatorios/index.html` — Relatório Tempo de Casa (já estava correto)
- `modulos/cadastro/index.html` — coluna Admissão na lista e exportação CSV
- `modulos/colaborador/ficha-render.js` — campo "Admissão" e "Tempo de Casa" no cabeçalho da ficha; card Tempo de Casa e texto "desde X" no Resumo

A data contratual (`data_admissao`) permanece visível apenas no formulário de edição do Cadastro — não deve aparecer em nenhum campo de exibição de tempo de empresa.

**Validação de ano (2026-10-07):** `data_admissao` deve ter ano entre 1950 e 2099. Um ano fora desse intervalo causa `NaN anos` no cálculo de tempo de empresa e impede a abertura do drawer no Cadastro. A validação existe nos inputs HTML (`min`/`max`) e na lógica JS de `salvarFicha()` (cadastro) e `confirmarEfetivar()` (admissão).

Ao criar nova tela ou cálculo que envolva tempo de empresa, aplicar o mesmo padrão.

## Tipo `mudanca_setor` (dez/2026)

Processo para registrar mudança de setor de um colaborador dentro da mesma empresa. Distinto de `transferencia_cnpj` (mecanismo de empresa) e `alteracao_setor` (evento de carreira no Cadastro).

### TIPO_CONFIG

```js
mudanca_setor: { label: 'Mudança de Setor', cor: 'purple', icon: '🏢' }
```

### Checklist padrão

```js
mudanca_setor: [
  { item: 'Comunicar mudança de setor ao gestor de destino' },
  { item: 'Atualizar no Sênior / Fronter se necessário' },
]
```

### Formulário

Campos:
- Setor atual (readonly, lido de `fColabSetor` populado na busca do colaborador)
- Setor novo (`xSetorNovo`, obrigatório)
- Data da mudança (`xDataMudancaSetor`, obrigatório)

### Conclusão — `_executarConclusao`

Mesmo padrão de atomicidade do `transferencia_cnpj`: PATCH em `colaboradores` ANTES de concluir.

```js
patch = { setor: setor_novo };
historico entry: { tipo:'setor', de:setor_anterior, para:setor_novo, data, usuario }
```

---

## Tipo `alteracao_setor` (Mig 105-B, out/2026)

Evento de carreira para **mudança de setor sem transferência de empresa nem promoção de cargo**. Distinto de `transferencia_cnpj` (mecanismo de empresa) e `promocao` (mudança de cargo).

- Criado em `tipos_evento` com `categoria='carreira'`, `icone_chave='briefcase'`
- **Quando usar:** colaborador muda de setor dentro da mesma empresa — ex.: "SDI Adm → Matriz Adm" (Ana Claudia, jul/2025)
- **Schema `dados`:** `setor_anterior`, `setor_anterior_label`, `setor_novo`, `setor_novo_label`
- **Snapshot pattern:** gravar `_label` além do código — proteção contra renomeação futura de `param_setor`
- **`resumo_template`:** `{setor_anterior_label} → {setor_novo_label}`

## Padrão snapshot em `historico_eventos.dados`

Sempre que um evento referencia um param table (setor, tipo_transferencia, etc.), gravar tanto o código estável quanto o label no momento do registro:

```json
{ "setor_anterior": "2584 - SDI Adm", "setor_anterior_label": "SDI Adm",
  "setor_novo": "Matriz Adm",         "setor_novo_label": "Matriz Adm" }
```

O histórico exibirá o label original mesmo se o param mudar de nome. Funções SQL como `fn_concluir_transferencia_cnpj` já implementam este padrão para `tipo_transferencia_label`.

---

## Automação central — Edge Function `verificar-workflows` (set/2026)

**Fonte única de verdade para todas as automações periódicas.** Roda via `pg_cron` todo dia às 07h (Brasília) / 10h UTC.

### Arquitetura

```
pg_cron → net.http_post → Edge Function verificar-workflows → Supabase (service_role)
```

- Edge Function: `supabase/functions/verificar-workflows/index.ts`
- Job: `verificar-workflows-diario`, schedule `0 10 * * *`, `active = true`
- A autenticação usa a `service_role_key` embutida diretamente no comando do cron job (armazenada em `cron.job.command`, acessível apenas a superusuários do banco)

### Rotinas da Edge Function

| Função | O que faz |
|---|---|
| `verificarBonusIndicacao()` | Cria `bonus_indicacao` para o **indicador** quando indicado ≥ 75 dias; janela até 30 dias após vencer |
| `verificarExperiencia()` | Cria `prorrogacao_experiencia` (≤ 12 dias para 45 dias) e `avaliacao_final_experiencia` (≤ 12 dias para 90 dias) |
| `limparExperienciaVencida()` | Atualiza `em_experiencia = false` em colaboradores com período já encerrado |

### `verificarBonusIndicacao()` — regra de negócio completa

- **Quem recebe o processo:** o **indicador** (quem fez a indicação), não o indicado
- **Gatilho de entrada:** `indicado_por_id IS NOT NULL AND indicacao_bonus_gerado = false AND data_demissao IS NULL`
  - `data_demissao IS NULL` é o filtro correto — `ativo=eq.true` retorna 400 (coluna computada, não filtrável via PostgREST)
  - Se o **indicado** foi demitido antes do fim do período de 90 dias, ele é excluído por este filtro → correto, bônus não gerado
- **Gatilho temporal:** `hoje >= data_admissao + 75 dias`
- **Elegibilidade do indicador:** deve ter estado ativo na data em que o indicado completou os 90 dias (`fim90 = data_admissao + 90d`)
  - Filtro: `or=(data_demissao.is.null,data_demissao.gte.{fim90Str})`
  - Se o indicador foi demitido antes do fim90 → não recebe bônus
- **Valor:** buscado em `param_bonus_indicacao` pela data de admissão do indicado (`vigencia_inicio ≤ dataAdm ≤ vigencia_fim`)
  - R$300 (2024-01-01 a 2026-06-30); R$500 (2026-07-01 em diante)
- **Deduplicação:** dupla proteção — flag `indicacao_bonus_gerado=true` no indicado + query por `tipo=eq.bonus_indicacao&colaborador_id=eq.{indicador.id}&dados_extras->>indicado_id=eq.{c.id}`
- **Atomicidade:** flag `indicacao_bonus_gerado=true` só é marcada APÓS processo + checklist criados com sucesso
- `mes_folha`: mês em que o `fim90` ocorre (exibido por extenso: "novembro de 2026")
- `criado_por`: `perfil.nome || 'Sistema'`

#### Casos de não-geração corretos (confirmados em produção, nov/2026)

| Indicado | Motivo da exclusão | Regra aplicada |
|---|---|---|
| Beatriz Sobral Moreira | Demitida com 13 dias de casa (data_demissao não nula) | `data_demissao IS NULL` no filtro de indicados |
| Junior Borges da Rocha | Demitido em 14/11/2026, 1 dia antes do fim90 (15/11/2026) | `data_demissao IS NULL` no filtro de indicados |
| Pedro Henrique (indicado por Mateus) | Mateus demitido em 06/10/2026, antes do fim90 de Pedro (01/12/2026) | `or=(data_demissao.is.null,data_demissao.gte.fim90)` para o indicador |
| Fábio Matheus (indicado por Rebeca) | Rebeca demitida em 10/11/2026, antes do fim90 de Fábio (01/12/2026) | `or=(data_demissao.is.null,data_demissao.gte.fim90)` para o indicador |

### Histórico de correção (set/2026)

O job existia e estava `active=true`, mas usava `current_setting('app.service_role_key', true)` que nunca foi configurado no banco → cada execução chamava a Edge Function com header vazio → 401 silencioso → nenhum workflow gerado.

**Correção aplicada (28/09/2026):** job recriado com a `service_role_key` embutida diretamente no `net.http_post`. A Edge Function não foi alterada.

**Se o cron parar no futuro:** verificar no SQL Editor:
```sql
SELECT jobname, schedule, active FROM cron.job WHERE jobname = 'verificar-workflows-diario';
```
Se não existir ou `active = false`, recriar com `cron.unschedule` + `cron.schedule` com a chave atual (Settings → API → service_role).

### Rotina duplicada no Cadastro — histórico de mudanças

| Data | Mudança | Commit |
|---|---|---|
| 29/09/2026 | Versão local incorreta removida do Cadastro (criava processo para o indicado em vez do indicador, sem deduplicação) | d409129 |
| 30/11/2026 | `verificarBonusIndicacao()` reintroduzida no Cadastro via arquivo compartilhado `shared/bonus-indicacao.js` (versão correta) — dupla entrada junto com cron | d69827d |

**Situação atual (nov/2026):** a rotina roda de duas formas:
1. **Cron diário** (`verificar-workflows-diario`, 07h Brasília) — automação principal, usa `service_role_key`
2. **Carregamento do Cadastro** — entrada secundária, dispara `verificarBonusIndicacao()` do arquivo compartilhado — garante geração imediata sem depender do cron quando a usuária abre o módulo

Ambas usam a mesma implementação em `shared/bonus-indicacao.js` — sem duplicação de lógica.

---

## Workflows automáticos disparados pelo módulo Cadastro

O módulo Cadastro (`modulos/cadastro/index.html`) dispara localmente via `carregarDoSupabase()`:

```js
verificarExperienciaWorkflows();
verificarBonusIndicacao(); // shared/bonus-indicacao.js — workflow independente, não aguarda
```

### `verificarExperienciaWorkflows()`

Varre `COLABORADORES` em busca de colaboradores com `em_experiencia=true` e cria workflows quando o prazo está a **≤ 12 dias**:

| Workflow | tipo | Condição de disparo | Flag que impede duplicata |
|---|---|---|---|
| Avaliação 45 dias | `prorrogacao_experiencia` | `restantes45 >= 0 && <= 12` | `prorrogacao_45_gerado` |
| Avaliação final 90 dias | `avaliacao_final_experiencia` | `restantes90 >= 0 && <= 12` | `avaliacao_90_gerado` |

- Período do 1º prazo: `periodo_experiencia` (coluna da tabela) ou 45 dias como fallback
- Período do 2º prazo: `data_fim_experiencia` (coluna) ou `data_admissao + 90d` como fallback
- Após criar o processo, faz PATCH `prorrogacao_45_gerado=true` / `avaliacao_90_gerado=true` no colaborador

### Armadilha crítica — escopo de variáveis

**Bug corrigido em 2026-08-26:** `SB_URL_CAD` e `headers` eram variáveis locais de outras funções (`_sincronizarProcessoDemissao`) e não existiam no escopo de `verificarExperienciaWorkflows` nem `verificarBonusIndicacao`. O `try/catch` engolia o `ReferenceError` silenciosamente e nenhum workflow era criado.

**Regra:** sempre que qualquer função de verificação precisar de `SB_URL_CAD` ou `headers`, deve declará-las no seu próprio escopo:

```js
async function verificarXxx() {
  try {
    const SB_URL_CAD = SB_URL;
    const headers = { ...SB_HEADERS, 'Content-Type': 'application/json' };
    // ...
  } catch(e) { console.error('Erro verificarXxx:', e); }
}
```

### Campo `em_experiencia` — manutenção

O campo `em_experiencia` deve ser `false` para colaboradores cujo período já encerrou. Colaboradores migrados vieram com `em_experiencia=true` sem data calculada.

Correção aplicada em 2026-08-26 via script Python (scratchpad): 152 colaboradores corrigidos para `false`, 15 permaneceram `true` (ainda dentro do período). Para futuras correções em massa, usar o script `corrigir_em_experiencia.py` que compara `data_fim_experiencia` (ou `data_admissao + periodo_experiencia`) com a data atual.

## Checklists de experiência — itens padrão

### `prorrogacao_experiencia` (Experiência — 45 dias)
1. `Avaliar colaborador {nome} — 1º período de experiência vence em {data}` *(gerado dinamicamente)*
2. `Obter parecer do gestor: prorrogar por mais 45 dias ou encerrar contrato`
3. `Enviar prorrogação de contrato ao escritório contábil`
4. `Arquivar documento assinado de prorrogação`

### `avaliacao_final_experiencia` (Experiência — 90 dias)
1. `Avaliação final de {nome} — experiência vence em {data}` *(gerado dinamicamente)*
2. `Obter parecer do gestor: confirmar efetivação ou iniciar desligamento`

**Regras:**
- Nos 45 dias, o escritório emite um documento que o gestor e colaborador assinam — por isso os itens 3 e 4.
- Nos 90 dias, a continuidade para contrato por prazo indeterminado é **automática em lei** (se não demitiu, virou indeterminado). Não há ação de sistema nem envio ao escritório — checklist intencional mente curto.

## Cards de processo — informações exibidas no subtítulo

| Tipo | Subtítulo |
|---|---|
| `demissao` | `Prazo homologação: DD/MM/AAAA · N dias restantes` |
| `prorrogacao_experiencia` | `Vence em: DD/MM/AAAA · N dias restantes` |
| `avaliacao_final_experiencia` | `Vence em: DD/MM/AAAA · N dias restantes` |
| `bonus_indicacao` | `Indicado: {nome} · Folha de {mes}` |
| `atestado` | `CID: {cid} · {dias} dia(s)` |
| `vt_alteracao` | badge colorido com operação + dados do cartão |

### Prazo de homologação (demissão)

Função `_prazoHomologacao(dataDemissaoStr)`:
- Data da demissão + 9 dias corridos (= 10 dias contando o dia da demissão)
- Se o resultado cair em sábado, domingo ou feriado nacional fixo → antecipa para o dia útil anterior
- Feriados móveis (Carnaval, Sexta-feira Santa, Corpus Christi) **não são detectados** — verificar manualmente nesses casos

```js
const _FERIADOS_FIXOS = new Set([
  '01-01','04-21','05-01','09-07','10-12','11-02','11-15','11-20','12-25'
]);
function _prazoHomologacao(dataDemissaoStr) {
  const d = new Date(dataDemissaoStr + 'T00:00:00');
  d.setDate(d.getDate() + 9);
  while (d.getDay() === 0 || d.getDay() === 6 || _isFeriado(d)) {
    d.setDate(d.getDate() - 1);
  }
  return d;
}
```

O banner interno do card expandido usa a mesma função — prazo sempre consistente entre card e banner.

## Busca nos painéis

Todos os três painéis (Em andamento, Concluídos, Cancelados) têm campo de busca com botão **×** que aparece ao digitar e limpa o filtro com um clique.

## Integração com módulo Admissão

Processos do tipo `admissao` e `vt_alteracao` são criados automaticamente ao **Aprovar Ficha** no módulo admissão:

- Criados com `colaborador_id=null` e `dados_extras.convite_id=<id>`
- Após efetivação, o módulo admissão faz PATCH `colaborador_id` em todos os processos do mesmo `convite_id`

Ver skill `admissao` para o fluxo completo.

## Empresa/Unidade na listagem — regras e layout (commits b60694e/7b5de21/8522450, out/2026)

### Fonte dos dados
- Processos com colaborador (`colaborador_id` não nulo): `colaboradores(empresa_registro)` via embedded select — incluído nas 3 queries (`status=eq.aberto`, `cancelado`, `concluido`)
- Processos de admissão (`colaborador_id=null`): `dados_extras.unidade` — campo salvo no momento da criação do processo (a partir do commit 7b5de21)
- Processos de admissão antigos sem `dados_extras.unidade`: campo não aparece; corrigidos manualmente via UPDATE no banco quando necessário

### Layout no card (linha principal)
```js
<span class="row-nome" style="flex:0 0 auto;">${p.colaborador_nome || '—'}</span>
${(() => {
  const _emp = p.colaboradores?.empresa_registro || (p.tipo === 'admissao' ? extras.unidade : null);
  return _emp ? `<span style="font-size:11px;font-weight:500;color:var(--text-sec);background:var(--bg-alt,#f3f4f6);border:1px solid var(--border);border-radius:4px;padding:1px 7px;flex-shrink:0;letter-spacing:0.01em;">${_emp}</span>` : '';
})()}
```

**Regra crítica de layout:** `.row-nome` tem `flex:1` na classe CSS. O inline style deve ser `flex:0 0 auto` (não `flex-shrink:0`) — sem isso, o nome expande e empurra o pill da empresa para a extrema direita, junto à barra de progresso.

A empresa aparece como pill sutil: fundo `var(--bg-alt)`, borda `var(--border)`, 11px semi-bold, `border-radius:4px`. Não usar o separador `·` — o pill já isola visualmente a informação.

---

## Tipo `reajuste_coletivo` — Reajuste Coletivo em Lote (migration 150, dez/2026)

Processo para aplicar reajuste salarial em lote a múltiplos colaboradores com base em acordo ou dissídio coletivo.

### TIPO_CONFIG

```js
reajuste_coletivo: { label: 'Reajuste Coletivo em Lote', cor: 'blue', icon: '📋' }
```

**Visibilidade:** option com classe `opt-rh-only` — removida do dropdown no init quando `USUARIO_PERFIL === 'gestor'`:
```js
if (USUARIO_PERFIL === 'gestor') {
  document.querySelectorAll('.opt-rh-only').forEach(el => el.remove());
}
```

### Fases (`dados_extras.fase`)

| Fase | Descrição |
|---|---|
| `rascunho` | Processo criado, itens sendo definidos |
| `em_conferencia` | Tabela de itens aberta para revisão e edições individuais |
| `confirmado` | RH confirmou — pronto para execução |
| `concluido` | Executado — salários aplicados |
| `estornado` | Estorno completo concluído |
| `estornado_parcialmente` | Estorno parcial (alguns bloqueados por reajuste posterior) |

### Tabela `reajuste_coletivo_itens` (migration 150)

```
id, processo_id, colaborador_id, colaborador_nome, cargo, empresa_registro,
salario_anterior, salario_novo, percentual_acordo, percentual_aplicado,
editado, editado_por, justificativa,
status (pendente|aplicado|excluido|excluido_divergencia|estornado|cancelado_processo),
historico_remuneracao_id, created_at
```

RLS: apenas `rh`, `diretoria`, `admin` via `auth_perfil()`.

### RPC `fn_executar_reajuste_coletivo(p_processo_id, p_usuario)` (migration 150)

Execução atômica em PL/pgSQL SECURITY DEFINER. Retorna `{ok, aplicados, ignorados[]}`.

- Valida perfil com `COALESCE(auth_perfil(), '') NOT IN (...)` — trata NULL
- Valida fase `= 'confirmado'`; trava processo com `FOR UPDATE`
- Para cada item `status='pendente'`: verifica `data_demissao IS NULL`; se desligado → coleta em `ignorados[]` e `CONTINUE`
- Se `data_vigencia <= CURRENT_DATE`: atualiza `colaboradores.salario`; senão: registra `historico_remuneracao` com `aplicado_em=NULL`
- Conclui processo com `fase='concluido'`
- `EXCEPTION WHEN OTHERS THEN RAISE` — PostgreSQL reverte toda a transação em erro

### RPC `fn_estornar_reajuste_coletivo(p_processo_id, p_usuario, p_motivo)` (migration 150)

Estorno atômico. Retorna `{ok, estornados, bloqueados[]}`.

- Valida perfil (mesmo padrão com COALESCE)
- Valida fase em `('concluido', 'estornado_parcialmente')`
- Para cada item `status='aplicado'`: verifica reajuste posterior em `historico_remuneracao` com `data_vigencia > v_vig AND processo_id <> p_processo_id AND estornado=FALSE` → se existe, coleta em `bloqueados[]` e `CONTINUE`
- **Reverte `colaboradores.salario` somente se** `historico_remuneracao WHERE id = v_item.historico_remuneracao_id AND aplicado_em IS NOT NULL` — evita reverter vigência futura nunca aplicada
- Usa `v_item.historico_remuneracao_id` diretamente (FK precisa, não busca por `colaborador_id + processo_id`)
- Fase final: `estornado_parcialmente` se `bloqueados.length > 0`, senão `estornado`

### Funções JS principais

| Função | O que faz |
|---|---|
| `_executarReajusteLote(procId)` | Chama RPC execução; exibe `alert()` com ignorados se houver; toast se ok |
| `_estornarReajusteLote(procId)` | Prompt motivo → confirm → chama RPC estorno; exibe `alert()` com bloqueados se parcial |
| `_renderConferenciaLote(procId, wrap)` | Renderiza tabela de itens com edição inline de salário e exclusão por item |
| `_confirmarLote(procId)` | Muda fase `em_conferencia → confirmado` via PATCH em `dados_extras` |
| `_reabrirLote(procId)` | Muda fase `confirmado → em_conferencia` (cancelar confirmação) |

### Filtro de colaboradores — redesign (dez/2026)

**Empresas de registro:**
- Iniciam todas **desmarcadas** (não marcadas por padrão)
- Chips arredondados: fundo branco → azul claro (`#EFF6FF`) + borda `#93C5FD` ao marcar
- Links "Selecionar todas" / "Limpar" ao lado do label
- Listener `change` no wrap dispara `_xLoteAtualizarCargos()` automaticamente

**Setor:** input de texto opcional; ao digitar também dispara `_xLoteAtualizarCargos()`

**Cargos abrangidos:**
- Carregados reativamente: busca `colaboradores WHERE empresa_registro=in.(selecionadas)` + filtra por setor no JS
- Usa `empresa_registro=in.("val1","val2")` com aspas duplas — suporta acentos e espaços (ex: "Paranavaí", "Porto Rico"); **nunca usar `or=(empresa_registro.eq.X)` com encodeURIComponent** — falha com caracteres especiais
- Cargos já selecionados são preservados se ainda existem no resultado; removidos automaticamente se a empresa/setor deixar de incluí-los
- Sem seleção de empresa → mensagem "Selecione as empresas para ver os cargos"
- Links "Selecionar todos" / "Limpar" ao lado do label
- Chips com mesmo visual das empresas

**Funções auxiliares:**
- `_xLoteCargoEstilo(cb)` — aplica/remove estilo azul no chip conforme estado do checkbox
- `_xLoteAtualizarCargos()` — async; lê empresas + setor selecionados, busca cargos no banco, re-renderiza lista preservando seleção anterior

**Lógica de filtro em `submitNovoProcesso`:**
```js
const empresasSel = [...document.querySelectorAll('input[name="xLoteEmpresa"]:checked')].map(cb => cb.value);
const filtroSetor = document.getElementById('xLoteFiltroSetor')?.value?.trim().toLowerCase() || '';
const cargosSel   = [...document.querySelectorAll('input[name="xLoteCargo"]:checked')].map(cb => cb.value.toLowerCase());
// empresa (AND) + cargo OR entre selecionados + setor parcial
const cargoOk = !cargosSel.length || cargosSel.includes((c.cargo||'').toLowerCase());
```

### Padrão JWT retry (igual ao resto do módulo)

```js
let rpc = await _chamarRpc();
if (!rpc.ok) {
  const txt = await rpc.text();
  if ((txt.includes('JWT expired') || txt.includes('PGRST303')) && await _sbRefreshSession()) {
    rpc = await _chamarRpc();
  }
  if (!rpc.ok) throw new Error(`HTTP ${rpc.status}: ${await rpc.text()}`);
}
```

### Comportamento de desligados e bloqueados

- **Desligados na execução:** reportados em `alert()` com nome e motivo; os demais são aplicados normalmente (não aborta o lote)
- **Bloqueados no estorno:** reportados em `alert()` com nome; os demais são estornados (estorno parcial, fase `estornado_parcialmente`)

### Drawer de processo concluído — Reajuste Coletivo (commit 0f877f6, dez/2026)

Ao abrir um processo concluído do tipo `reajuste_coletivo`, `phistAbrir` busca `reajuste_coletivo_itens?processo_id=eq.{id}` e passa para `_phistRender` como `rcItens`. O drawer exibe:

1. **Chips de resumo** — percentual do acordo, vigência e motivo (de `dados_extras`)
2. **Tabela "Aplicados (N)"** — `colaborador_nome · salario_anterior · salario_novo · percentual_aplicado%`. Ícone ✏️ discreto quando `editado=true`
3. **Lista "Não aplicados (N)"** — colapsada por padrão (`display:none`); clique no título expande. Cada item mostra nome + `justificativa` ou fallback por `status` (`cancelado_processo` → "Processo cancelado")
4. **Observação** — `dados_extras.conclusao_justificativa`, se houver

Filtro por status: `aplicado` → tabela; `excluido|excluido_divergencia|cancelado_processo` → lista de exceções.
Nenhuma alteração no banco — apenas leitura de dados existentes.

---

### Histórico da ficha do colaborador — migration 151 (dez/2026)

**Problema corrigido:** `fn_executar_reajuste_coletivo` atualizava `colaboradores.salario` e gravava em `historico_remuneracao`, mas não registrava entrada em `colaboradores.historico` (JSONB) — a aba "Histórico" do cadastro ficava sem o evento.

**Correção (migration 151):** dentro do bloco `IF v_aplicar_hoje THEN`, após o UPDATE do salário, adicionado:
```sql
UPDATE colaboradores
SET historico = jsonb_build_array(
  jsonb_build_object(
    'tipo',    'reajuste_coletivo',
    'de',      v_sal_ant::text,
    'para',    v_item.salario_novo::text,
    'data',    NOW(),
    'usuario', p_usuario,
    'detalhe', 'Processo #' || p_processo_id::text
  )
) || COALESCE(historico, '[]'::jsonb)
WHERE id = v_item.colaborador_id;
```

**Vigência futura (`v_aplicar_hoje = FALSE`):** sem registro no `historico` JSONB — pendência separada. `historico_remuneracao` continua gravado normalmente (com `aplicado_em = NULL`).

**Dicionário META em `modulos/cadastro/index.html`:** adicionados três tipos para exibição amigável na aba Histórico:
```js
reajuste_coletivo: { label: 'Reajuste coletivo aplicado', cor: '#16a34a' },
reajuste_salarial: { label: 'Reajuste salarial',          cor: '#16a34a' },
REAJUSTE_SALARIAL: { label: 'Reajuste salarial',          cor: '#16a34a' },
```
(`REAJUSTE_SALARIAL` em maiúsculas cobre registros gravados por migrations/versões anteriores.)

---

## Deploy

GitHub Pages — branch `main`:
`https://danieledalosse-a11y.github.io/SistemaRH`

Deploy automático após push (2–3 min).

## Renovação automática de JWT (2026-09-09)

`_sbRefreshSession()` adicionada ao módulo — mesmo padrão do módulo Cadastro:

```js
async function _sbRefreshSession() {
  try {
    const sess = JSON.parse(localStorage.getItem('sb_session') || '{}');
    if (!sess.refresh_token) return false;
    const r = await fetch(`${SB_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: SB_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: sess.refresh_token }),
    });
    if (!r.ok) return false;
    const data = await r.json();
    if (!data.access_token) return false;
    const newSess = { ...sess, access_token: data.access_token,
      refresh_token: data.refresh_token || sess.refresh_token,
      expires_at: Date.now() + (data.expires_in || 3600) * 1000 };
    localStorage.setItem('sb_session', JSON.stringify(newSess));
    SB_HEADERS = { ...SB_HEADERS, Authorization: `Bearer ${data.access_token}` };
    return true;
  } catch { return false; }
}
```

**Onde é usado:** `_executarConclusao` — ao PATCH `processos_rh`, se retornar JWT expired, chama `_sbRefreshSession()` e refaz a requisição. Evita que a usuária veja "Erro ao concluir processo: JWT expired" quando a sessão expira com o módulo aberto.

**Padrão a seguir em novas operações críticas:** qualquer fetch PATCH/POST de ação irreversível deve ter o mesmo padrão de retry — testa o texto da resposta por `JWT expired` ou `PGRST303`, chama `_sbRefreshSession()`, refaz se obteve `true`.

## 30/12/2026 — Checklist sem perda silenciosa + checklist único de admissão
- **Causa da perda**: `toggleItem`, `marcarNaoUtiliza` e `reverterNaoUtiliza` faziam PATCH sem checar `r.ok` nem renovar JWT; com a tela aberta >1h o token vencia e a marcação sumia sem aviso.
- **Fix**: `_salvarItemChecklist(id, body)` — PATCH com `return=representation`; se falhar por JWT expired/PGRST303/401, chama `_sbRefreshSession()` e repete; sem linha retornada → toast "Não foi possível salvar…" e `init()` (recarrega o estado real). `_aplicarEfeitoVT` só roda se gravou.
- **Alelo**: a Admissão (`_confirmarAprovar` em modulos/admissao) montava a própria lista e só incluía "Pedir cartão Alelo Pagamento" se o cargo tivesse "vendedor". Agora carrega `processos/checklist-admissao.json` (fonte única; fallback interno com Alelo). JSON recebeu "Cadastro no sistema concluído" (antes só existia na lista da Admissão).
- Banco: Alelo inserido nos processos de admissão abertos 158, 159, 160, 162 (sem tocar marcações).

- **Data no checklist (30/12)**: `_dataCurta(iso)` (dd/mm, fuso local) exibida após o nome: "✓ Nome · dd/mm" e "⊘ Não utiliza · dd/mm" — na renderização (`concluido_em`) e na marcação imediata (`agora`). Tooltip com data/hora completa mantido.
