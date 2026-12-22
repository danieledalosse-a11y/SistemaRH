---
name: cadastro
description: Especialista no módulo Cadastro de Colaboradores do SistemaRH Revest. Use este skill quando for implementar, depurar ou documentar qualquer coisa em modulos/cadastro/index.html, incluindo ficha do colaborador, linha do tempo (historico JSONB), navegação por setores/empresas e edição de dados cadastrais. Também cobre modulos/admissao/index.html quando a mudança envolve campos que vêm da ficha de admissão.
---

# Skill: Módulo Cadastro — SistemaRH Revest

## Contexto

Arquivo principal: `C:\Users\reves\SistemaRH\modulos\cadastro\index.html` (~4.200+ linhas, tudo inline).
Painel de admissão: `C:\Users\reves\SistemaRH\modulos\admissao\index.html` (~2.600+ linhas, tudo inline).
Backend: Supabase REST API (`https://rujtbxwssiofiialnbbg.supabase.co`).

## Regras obrigatórias

1. **Nunca separar CSS ou JS em arquivos externos** — tudo permanece inline no index.html.
2. **Nunca usar a chave secreta no browser** — chave publicável apenas no index.html.
3. **Sempre apresentar proposta antes de implementar** — aguardar aprovação da usuária.
4. **`guardModulo('cadastro')` obrigatório** — primeira linha do bloco de auth; ver [[permissoes]].
5. **`matricula` nunca como chave de relacionamento** — matrículas se repetem entre empresas do grupo (ex: dois colaboradores ativos com matricula=229 em empresas distintas). Usar sempre `colaboradores.id` (`c._sbId` no frontend) para relacionar dados entre tabelas. `matricula` (`c.codigo`) é permitida apenas em: exibição na tela, busca textual/filtro visual, exportação CSV. Nunca como filtro em `dev_historico`, `historico_remuneracao`, `historico_eventos`, `processos_rh` ou qualquer tabela que armazene registros por colaborador. Ver [[feedback-matricula-vs-id]].

## Tabela `colaboradores`

Campos principais usados no módulo:

| Campo | Tipo | Descrição |
|---|---|---|
| `id` | int | PK |
| `nome` | text | Nome completo |
| `matricula` | int | Matrícula |
| `cargo` | text | Cargo atual |
| `setor` | text | Setor atual |
| `empresa_registro` | text | Empresa do registro trabalhista |
| `empresa_atuacao` | text | Empresa onde atua fisicamente |
| `data_admissao` | date | Data de admissão original — **nunca alterar sem análise de impacto** |
| `data_demissao` | date | Null = colaborador ativo |
| `ativo` | bool | true = ativo |
| `historico` | JSONB | Array append-only de movimentações |
| `gestor` | text | Nome do gestor (texto, não FK) |
| `cnh_categoria` | text | Categoria CNH — preenchida pela admissão online |
| `qtd_filhos` | int | Quantidade de filhos — preenchida pela admissão online |
| `possui_filhos` | text | 'Sim' ou 'Não' — derivado de `tem_filhos` na efetivação |
| `motivo_demissao` | text | Motivo operacional do desligamento — flui para Workflow e Excel |
| `obs_desligamento` | text | Contexto do desligamento (texto livre) |
| `aviso_previo` | text | Tipo de aviso (Trabalhado / Indenizado) — de `param_aviso_previo` |
| `data_aviso` | date | Data em que o aviso prévio foi comunicado |
| `venc_aviso` | date | Vencimento do aviso — calculado automaticamente |
| `lotacao` | text | Local de lotação — de `param_lotacao`; preenchido via UPDATE em nov/2026 |
| `causa_rescisao` | text | **Legado** — não exibido nem editado; mantido no banco para histórico |

## Campo Lotação (nov/2026)

Campo `lotacao` (text) adicionado ao drawer, aba Geral, **abaixo de Empresa (atuação)** e acima de Tipo de Vínculo.

- Alimentado por `param_lotacao` (ativo, ordenado por `ordem, descricao`).
- Campo opcional — não bloqueia save quando vazio.
- Carregado em `carregarLotacaoParam()` → `popularSelectLotacao(valorAtual?)`, chamado junto com as demais cargas iniciais.
- Mapeado em `mapRow`, `abrirFicha`, `syncColabState`, payload de novo colaborador e payload de atualização.
- Incluído no array de reset ao iniciar novo cadastro (`df-lotacao`).
- **Independente de Empresa (atuação)** — pode ter valor diferente; ambos os campos coexistem sem relação de dependência.

**Seed e carga inicial (migration 149 + UPDATE pontual):**
1. Migration criou `param_lotacao` com seed a partir de `colaboradores.empresa_atuacao` (casing original, dedup por `LOWER/TRIM`).
2. UPDATE preencheu `colaboradores.lotacao` via JOIN com `param_lotacao` (`LOWER(pl.descricao) = LOWER(TRIM(empresa_atuacao))`), somente onde `lotacao IS NULL`. Colaboradores sem `empresa_atuacao` ficaram com `lotacao` nulo.

## Fluxo de desligamento (Aba Geral — seção Desligamento)

Todos os dados de desligamento ficam em **uma única seção**, na aba Geral:

| Campo UI | ID DOM | Coluna DB | Uso fora do drawer |
|---|---|---|---|
| Motivo de desligamento | `df-motivo` | `motivo_demissao` | **Workflow** + **Excel** |
| Observação | `df-obsDesligamento` | `obs_desligamento` | — |
| Data de demissão | `df-demissao` | `data_demissao` | **Gatilho do Workflow** + **Excel** + Processos |
| Aviso prévio | `df-aviso` | `aviso_previo` | — |
| Data do aviso | `df-dataAviso` | `data_aviso` | — |
| Vencimento do aviso | `df-vencAviso` | `venc_aviso` | — (calculado auto) |

**Regra:** `causa_rescisao` foi removida da UI em nov/2026 (redundante com `motivo_demissao`). A coluna existe no banco mas não deve ser exibida ou editada em código novo.

### Workflow de demissão

Disparado APENAS quando `data_demissao` muda (linha ~3766 em `salvarFicha()`). Chama `_sincronizarProcessoDemissao(sbId, nomeColab, novaData, motivo)` que usa `motivo_demissao`. Não usa `causa_rescisao`, `aviso_previo` ou `data_aviso`.

### Cálculo do vencimento do aviso

`calcularVencimentoAviso()` lê `df-dataAviso` e usa `REGRAS_AVISO` (configuradas no banco) com dedução de dias úteis e feriados. `df-vencAviso` tem `background:var(--bg-alt,#f5f5f5)` para indicar que é calculado automaticamente.

## Histórico — `historico` JSONB

Array append-only de eventos. Renderizado em `renderHistoricoFicha()` (linha ~4068).

### Estrutura de cada evento

```json
{
  "tipo": "empresa",
  "de": "valor anterior",
  "para": "novo valor",
  "data": "YYYY-MM-DD",
  "usuario": "Nome do usuário",
  "detalhe": "texto opcional — se presente, substitui de/para na exibição"
}
```

### META — tipos conhecidos e sua exibição

| `tipo` | Label exibido | Cor |
|---|---|---|
| `admissao` | Admissão | `#10b981` (verde) |
| `admissao_link` | Admissão via formulário | `#10b981` |
| `ficha_preenchida` | Ficha preenchida | `#10b981` |
| `efetivacao` | Efetivação | `#10b981` |
| `cargo` | Cargo alterado | `#f59e0b` (âmbar) |
| `setor` | Setor alterado | `#f59e0b` |
| `gestor` | Gestor alterado | `#f59e0b` |
| `nome` | Nome alterado | `#f59e0b` |
| `empresa` | Empresa alterada | `#6366f1` (índigo) |
| `demissao` | Desligamento | `#ef4444` (vermelho) |

**Fallback para tipos desconhecidos:** `{ label: h.tipo, cor: '#64748b' }` — exibe o `tipo` como texto puro em cinza.

### Como representar uma transferência de CNPJ

Usar `tipo: "empresa"` (já mapeado no META como "Empresa alterada"):

```json
{
  "tipo": "empresa",
  "de": "Matriz / Gerente Comercial",
  "para": "Paranavaí / Gerente de Vendas",
  "data": "2023-10-01",
  "usuario": "Correção cadastral — transferência de CNPJ"
}
```

**Nunca criar `tipo: "transferencia_cnpj"`** sem antes adicionar ao META — caso contrário exibe string crua em cinza.

## Cadastro duplicado por transferência de CNPJ

### Como identificar

- Dois registros na tabela `colaboradores` com mesmo nome/CPF
- Um tem `data_admissao` = data original de contratação, `data_demissao` preenchida, `ativo=false`
- Outro tem `data_admissao` = data da transferência, `data_demissao=null`, `ativo=true`

### Impactos em outros módulos

| Módulo | Impacto |
|---|---|
| **Férias** | PAs do cadastro duplicado têm ciclo errado (baseado na data de transferência, não na admissão original). Ver skill [[ferias]] seção "PA com ciclo de datas incorreto". |
| **Uniformes** | Movimentações ficam vinculadas ao cadastro duplicado (`unif_movimentacoes.colaborador_id`) |
| **Parâmetros** | Entrada em `param_gestor` pode apontar para o cadastro duplicado |
| **Histórico** | `historico_eventos` referencia o `colaborador_id` errado |

### Procedimento de correção

Ver skill [[ferias]] seção "PA com ciclo de datas incorreto — causa e correção" para o passo-a-passo completo, incluindo a ordem de migração e como lidar com FK violations iterativas.

## Ficha do Colaborador (`modulos/colaborador/`)

Módulo separado do Cadastro — read-only, para o RH consultar o perfil individual de cada colaborador.

**Arquivos ativos:**
- `modulos/colaborador/index.html` — estrutura + IIFE que inicializa `SB_HEADERS` e chama `init()`
- `modulos/colaborador/ficha-data.js` — carregamento de dados (globals, queries Supabase)
- `modulos/colaborador/ficha-render.js` — renderização de todas as abas
- `modulos/colaborador/ficha.css` — estilos

> `modulos/colaborador/src/app.js` — **MORTO, não carregado**. Referencia tabelas legadas (`dev_avaliacoes`, `dev_ciclos`). Ignorar.

**Globals em `ficha-data.js`:** `_colab`, `_ferias`, `_dpParticipacoes`, `_pdi`, `_historico`, `_processosAbertos`, `_processosConcluidos`, `_historicoRemuneracao`, `_historicoEventos`, `_tiposEvento`, `_heRegistros`, `_dpRespostasObs`, `_dpRespostasAcesso`.

**Inicialização (`index.html`):** IIFE entre os `<script>` de `ficha-data.js` e `ficha-render.js` inicializa `SB_HEADERS` a partir da sessão salva antes de chamar `init()` — sem race condition.

### Aba Desenvolvimento — arquitetura D&P

A aba lê `dp_ciclo_participantes → dp_avaliacoes → dp_resultados → dp_resultados_bonus` via **duas queries separadas** (embed aninhado via PostgREST falha silenciosamente):

1. `Promise.all`: carrega `dp_ciclo_participantes` com embed só de `dp_ciclos`
2. Pós-Promise.all: query separada `dp_avaliacoes?participante_id=in.(ids)` com embed completo
3. Merge manual em `_dpParticipacoes`

**`dp_resultados` retorna objeto único** (FK com UNIQUE) — nunca array. Usar `aval.dp_resultados || {}`, nunca `?.[0]`.

**Data de competência:** usar sempre `ciclo.data_fim` (cai no mês da competência). `concluida_em` cai no mês seguinte (gestora conclui no início do próximo mês). Fallback: `data_fim → data_inicio → concluida_em`.

**Timeline visual:** `renderDesenvolvimento()` usa classes `.timeline`, `.tl-item`, `.tl-dot.avaliacao/.pdi`, `.tl-content` — mesmo sistema da aba Histórico. Critérios recolhidos por padrão; clique no cabeçalho expande. Observações inline: `**Nome** — *comentário*`.

**`loadDpRespostas()`:** carrega observações em background, re-renderiza aba se ativa.

### Aba Desempenho — campo `resultado_valor` em `dev_historico`

**Arquitetura de dados (03/12/2026):**

A tabela `dev_historico` tem dois campos para o valor monetário da avaliação:
- `descricao` (text): texto composto, ex. `"Ajudante de Entrega · Gratificação CD - Setembro/2026 · R$ 400,00"` — registros do backfill de setembro já vieram com R$ concatenado
- `resultado_valor` (numeric): campo separado — preenchido a partir de outubro/2026 via avaliação D&P

**`renderDesempenhoDP()` no Cadastro (`modulos/cadastro/index.html`):** exibe `resultado_valor` ao final da descrição quando ele existe e R$ ainda não está na `descricao`, evitando duplicidade (commit `d8bbc06`, dez/2026):
```js
const valorSufixo = h.resultado_valor && !(h.descricao || '').includes('R$')
  ? ` · R$ ${Number(h.resultado_valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  : '';
const descricao = (h.descricao || valorSufixo) ? `<div class="hist-detalhe">${(h.descricao || '') + valorSufixo}</div>` : '';
```

**Regra:** setembro tem R$ na `descricao` → sufixo não é adicionado. Outubro/novembro têm `resultado_valor` sem R$ na `descricao` → valor appended. Sem `resultado_valor` → sem mudança.

**UPDATE executado em produção (03/12/2026):** 100 registros de outubro e novembro tiveram `resultado_valor` preenchido via:
```sql
UPDATE dev_historico dh
SET resultado_valor = drb.valor_bonus
FROM dp_avaliacoes da
JOIN dp_resultados dr ON dr.avaliacao_id = da.id
JOIN dp_resultados_bonus drb ON drb.resultado_id = dr.id
WHERE da.id = dh.avaliacao_id
  AND dh.resultado_valor IS NULL
  AND dh.descricao NOT LIKE '%R$%'
  AND da.status IN ('concluida', 'publicada');
```

**Regra permanente:** ao gerar novos registros em `dev_historico` para avaliações D&P, sempre preencher `resultado_valor` com o `valor_bonus` correspondente — não concatenar R$ na `descricao`. A renderização já trata o append automaticamente.

---

## Integração com Admissão Online — campos preservados na efetivação

### CNH Categoria (`cnh_categoria`)

**Fluxo:** candidato preenche texto livre no formulário online → salvo em `admissao_fichas.cnh_categoria` → painel de revisão exibe como `input[type=text]` (nunca SELECT) → `salvarAlteracoesPainel()` usa `fv('cnh_categoria') || currentFicha.cnh_categoria || null` → `confirmarEfetivar()` usa `up(f.cnh_categoria) || null`.

**Regra crítica (fix nov/2026):** o campo no painel de revisão **DEVE ser `fi()` (input texto)**, nunca `fiSel()` (SELECT com opções fixas). Um SELECT com opções fixas causa perda do valor original quando o candidato preencheu algo que não corresponde exatamente às opções. No save, sempre usar o fallback `|| currentFicha.cnh_categoria || null` para preservar o valor original quando o campo estiver em branco.

### Possui filhos / Quantidade de filhos (`tem_filhos`, `qtd_filhos`)

**Fluxo:** candidato seleciona Sim/Não e informa quantidade no formulário online → salvo em `admissao_fichas.tem_filhos` e `admissao_fichas.qtd_filhos` → painel exibe toggle Sim/Não com seção de dependentes → `salvarAlteracoesPainel()` usa `getPanelDeps().length > 0 || currentFicha.tem_filhos || false` para `tem_filhos` → `confirmarEfetivar()` usa `f.tem_filhos ? 'Sim' : 'Não'` e `f.qtd_filhos`.

**Regra crítica (fix nov/2026):**
1. A inicialização do toggle usa `f.tem_filhos || deps.length` — garante que o botão "Sim" já apareça destacado quando o candidato declarou filhos, mesmo sem dependentes individuais cadastrados
2. O save de `tem_filhos` usa `getPanelDeps().length > 0 || currentFicha.tem_filhos || false` — preserva o valor original quando o RH não adicionou dependentes pelo painel
3. `qtd_filhos` é lido do input `panel-qtd-filhos` que é pré-preenchido com `f.qtd_filhos` — preservado automaticamente

### Regra geral para campos da ficha de admissão

Quando um campo existe tanto na ficha online quanto no painel de revisão: o save do painel deve **sempre** ter um fallback para o valor original (`currentFicha.campoOriginal`), para evitar que uma interação do RH com o painel sobrescreva o dado do candidato com vazio.


## Padrão global — Overlay guard (commit dfcab2a, dez/2026)

**Problema resolvido:** selecionar texto dentro de um modal/drawer e soltar o mouse fora fechava a tela automaticamente.

**Mecanismo implementado em todos os módulos:** variável global `_sbOvMdEl` + listener `mousedown` em capture phase, adicionados uma vez no início do `<script>` principal de cada arquivo:

```js
var _sbOvMdEl = null;
document.addEventListener('mousedown', function(e) { _sbOvMdEl = e.target; }, true);
```

Cada handler de overlay fecha somente se `mousedown` E `click` ocorreram no próprio backdrop:
```js
// inline onclick
onclick="if(event.target===this&&_sbOvMdEl===this)fecharX()"

// ou dentro de função
function overlayClick(e) {
  if (e.target === overlayEl && _sbOvMdEl === e.target) fecharX();
}
```

**Regra:** ao adicionar um novo overlay/modal em qualquer módulo, sempre usar esse padrão. O comportamento de fechamento pelo botão X ou Cancelar não é afetado — somente o clique no backdrop verifica o guard.

**Módulos que já têm o guard:** cadastro, desenvolvimento, ferias, horasextras, relatorios, uniformes/configuracoes, parametros.

## Correção de matrícula (10/12/2026)
- Só Admin edita a matrícula de colaborador existente (`_isAdminCad`, `_cfgMatriculaEdicao` ao abrir a ficha); demais perfis: readonly como antes. Cadastro novo inalterado.
- Ao salvar com matrícula diferente: `_pedirCorrecaoMatricula` valida (bloqueia se outro colaborador ATIVO da MESMA empresa_registro usa a matrícula; outras empresas/inativos são permitidos) e abre modal `matCorrOverlay` com motivo obrigatório; `_confirmarCorrecaoMatricula` chama `salvarFicha()` de novo com `_matAprovada`.
- Histórico: `{tipo:'matricula', de, para, data, usuario, detalhe:'Motivo: ...'}` (label "Matrícula alterada"); `matricula` só entra no PATCH quando mudou; audit em `registrarAudit('editado')`.
- Proteção no banco (RLS por coluna / anon_all) fica para a correção de segurança.

## Workflow de demissão ao salvar a ficha (fix 10/12/2026)
- Bug desde 5523c21 (03/10/2026): a comparação usava `c.dataDemissao` já sobrescrito com a data nova → a pergunta "Abrir processo de demissão?" nunca aparecia (nem processo de demissão nem devolução de uniforme). Correção: `demAnteriorSalva` capturada ANTES de atualizar `c` e usada no `.then` do PATCH.
- 12 desligamentos de 02/10 a 09/12/2026 ficaram sem processo (Riberto, Mateus Valerio Fossa, Thalia, Rebeca, Junior Borges, Rodrigo Aparecido Rocha, Kesia, Paulo Sergio Rodrigues, Robson Buzinaro Garcia, Rayssa, Aline Gravena, Douglas Larrara). Retroativos: por decisão da Dani, criados só para Robson Garcia (proc 136), Douglas (137), Rayssa (138 + devolução uniforme 140) e Aline (139), mesmo checklist do código, criado_por "Daniele Dalosse". Os 8 mais antigos NÃO serão criados (tratados fora do sistema).

## Campo Gestor — não apagar ao salvar (19/12/2026)
- Falha corrigida: a lista usa `param_gestor.apelido` (maiúsculas) e cadastros antigos têm outra grafia ("Juninho"); o select abria vazio e salvar a ficha apagava o gestor (a pessoa sumia da visão do gestor em Férias).
- `popularSelectGestor` reconhece a grafia (`_normTxt`) e, se o gestor não estiver na lista (ex.: inativo), mantém o valor gravado como opção. Mudança só de grafia não gera movimentação no histórico. A grafia se ajusta na próxima vez que a ficha é salva.
- **Regra para qualquer select da ficha:** valor gravado fora da lista não pode abrir vazio, porque salvar apaga o dado. Gestor e Cargo usam `_selecionarGravado(sel, valor)`; usar a mesma função se outro select precisar. Novo colaborador recarrega as duas listas só com as opções dos Parâmetros.

## Aba Desempenho (D&P) na ficha (22/12/2026)
- `renderDesempenhoDP(mais)`: lê `dev_historico` (modulo_origem=dp, limit 200), catálogo `dp_tipos_registro` (nome/ícone/categoria; fallback PAD), snapshot de critérios via `dp_resultados → dp_resultados_bonus(snapshot_criterios)` + nomes legados em `dp_versao_criterios`.
- Autor = coluna `created_by` (NÃO existe `usuario_nome`). Advertência visível só a rh/admin/diretoria/gestor (perfil de `sb_perfil`); carta só no D&P.
- Layout `.dsp-*`: KPIs, itens com etiqueta, resumo, data · autor; seta ⌄ expande (linha clicável) critérios ✓/✗ + observações, fato da advertência, texto longo. 10 itens + "Ver mais" (+20).
- Link "Abrir no D&P →" mantido; Dani decide depois se fica.

## Ficha Completa (modulos/colaborador) — aba Desenvolvimento (22/12/2026)
- A ficha usada pela Dani é `modulos/colaborador/index.html` + `ficha-render.js` (src/app.js é cópia antiga, não carregada). O drawer do Cadastro (`tab-desempenho`) é secundário.
- `renderDesenvolvimento` (async) junta avaliações dos ciclos + PDI + registros do D&P (`_historico` = dev_historico por matrícula, já carregado em ficha-data.js): `_dpRegistrosFicha()` (filtra modulo dp, exclui avaliacao/pdi, advertência só rh/admin/diretoria/gestor) e `_dpRegistroHtml` (etiqueta do catálogo `dp_tipos_registro` via `_dpTiposCat`, resumo meta/realizado, autor, seta ▾ expandir). Tudo ordenado por data desc. Cache-bust `ficha-render.js?v=3`.
