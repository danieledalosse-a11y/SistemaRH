---
name: horasextras
description: Especialista no módulo Horas Extras do SistemaRH Revest. Use este skill quando for implementar, depurar ou documentar qualquer coisa em modulos/horasextras/index.html, nas migrations he_* do Supabase, ou no parser de PDF Senior CADCALC.
tools:
  - Glob
  - Grep
  - Read
  - Edit
  - Write
  - Bash
  - PowerShell
---

# Módulo Horas Extras — SistemaRH

## ⚡ HANDOFF — estado em 10/12/2026 (ler primeiro)
**Abas:** Painel · Colaboradores · Eventos (só rh/admin) · Importação (rh/admin). Aba Análise removida.
**Regras de trabalho com a Dani:** analisar e propor antes; "só responda" = não alterar nada; UPDATE em banco só após apresentar registros afetados e aprovação explícita (guardar backup antes; arquivos de backup ficam fora do git); migrations são aplicadas pela Dani (apresentar SQL completo); nunca `select=*` em he_importacoes; colaborador_id é a chave (matrícula repete entre empresas e até na mesma empresa por erro de cadastro); nunca abreviar valores; não verificar UI no browser (Dani valida); editar com Python preservando CRLF + `node --check`; commit com Co-Authored-By; push em main (GitHub Pages).
**Feito hoje:** Colaboradores renovada (mesma base do Painel); Cargo múltiplo + × em todo filtro; lista de cargo própria (sem datalist); gestor com Cargo na barra; regra de identificação `_heIdentificar` (período + nome prefixo + transferência; só vincula com 1 candidato; faixa `.he-vinc` explica conflito e orienta corrigir cadastro + reimportar); migration 158 DESCARTADA (sem vínculo manual/log); Cadastro: Admin corrige matrícula (motivo + histórico); correções de dados: Cleber 1966 229→208, Antonio Marcos 1698 490→491 (+5 HE vinculados), 88 HE de fichas duplicadas → cadastro vigente. Hoje 0 lançamentos ativos sem vínculo.
**Pendências:** (1) análise SEPARADA das fichas duplicadas no Cadastro (Gisele 1872/1689, Marcilene 1878/1787, Francisco 1873/1688, Sabrina 1880/1778, Maria Luiza 1874/1629 — provável movimentação registrada como desligamento+readmissão; 17 HE ficaram nas fichas antigas); (2) mover `docs/conferencia_88_lancamentos_HE.xlsx`, `docs/backup_vinculos_HE_*` para OneDrive (não versionados, contêm dados); (3) Exportar Excel na aba Colaboradores; (4) Dani validar na tela os filtros Setor/Cargo; (5) correção de segurança ampla (anon_all em colaboradores, proteção da matrícula no banco) — ver memória sistemarh_security_audit; (6) data_fim do evento "Maringá Liquida set/25" (usuária corrige).

---

## Arquivo principal
`modulos/horasextras/index.html` — ~2600 linhas, tudo inline.

## Stack
- **PDF.js (pdfjs-dist 3.11.174)** via CDN: `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js`
- **SheetJS 0.20.2** via CDN oficial: `https://cdn.sheetjs.com/xlsx-0.20.2/package/dist/xlsx.full.min.js`  
  ⚠️ Versão 0.20.x **não está no npm** — usar somente `cdn.sheetjs.com`, nunca jsdelivr/unpkg para esta versão
- **Supabase** via fetch direto (chave publicável + JWT do usuário em `SB_HEADERS`)

## Variáveis globais de autenticação
```javascript
const SB_URL = 'https://rujtbxwssiofiialnbbg.supabase.co';
const SB_KEY = 'sb_publishable_...';          // chave publicável — NUNCA usar como Bearer
let SB_HEADERS = { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` }; // sobrescrito após login
```
Após login: `SB_HEADERS.Authorization = 'Bearer <JWT do usuário>'`. **Todo PATCH/POST deve usar `SB_HEADERS`**, nunca `SB_KEY` como Bearer isolado — isso faz `auth_perfil()` retornar null e o RLS bloqueia silenciosamente.

---

## Banco de dados (migrations 145–147)

### Tabelas
| Tabela | Descrição |
|---|---|
| `he_importacoes` | Cabeçalho de cada importação: competência, empresa, versão, arquivo, totais |
| `he_registros` | Um registro por colaborador por importação: percentuais JSONB, dsr, total, status_vinculo |
| `he_config` | Singleton (id=1), JSONB `dados` com `tipos_evento[]` configuráveis pelo RH |
| `he_eventos` | Eventos e ocorrências com abrangência global/empresa/setor, soft delete |

### Campo `percentuais` JSONB (he_registros)
```json
{
  "50": {"quant": 7.57, "valor": 95.66},
  "60": {"quant": 2.00, "valor": 38.24},
  "80": {"quant": 0,    "valor": 0},
  "85": {"quant": 0,    "valor": 0},
  "100": {"quant": 0,   "valor": 0}
}
```
As chaves são o percentual como string. Nunca fixas — lidas do próprio PDF. Grupo Revest usa 50/70/80/85/100%; Paranavaí e Porto Rico usam 50/60/80/85/100% (convenção sindical diferente).

### RPC `he_fn_importar` (migration 146)
Importação transacional: SECURITY DEFINER (owner postgres), valida `auth_perfil() IN ('rh','admin')`, advisory lock por empresa+competência, versão sequencial, desativa importação anterior da mesma empresa+competência, insere registros em lote.

**NÃO grava mais em `colaboradores.historico`** (migration 154, 09/12/2026). Decisão da Dani: histórico do colaborador = só movimentações funcionais (admissão, cargo, transferência, reajuste, desligamento). HE é dado mensal; rastreabilidade fica em `he_registros` (valores) e `he_importacoes` (quem/quando/versão). Nunca reintroduzir o registro `he_importacao` no histórico. O campo `detalhe_historico` que a tela ainda envia é ignorado (remover da tela quando mexer na importação).

Limpeza (migration 155, 09/12/2026): 2.048 entradas `he_importacao` removidas de 248 colaboradores; backup em `public.bkp_historico_he_20261209` (sem acesso pela API; restauração comentada no fim do arquivo da 155).

### Segurança / RLS (migrations 150 e 153, 09/12/2026)
| Tabela | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| `he_registros` | rh/admin e diretoria: tudo (inclui demitidos); gestor: só `colaborador_id IN auth_gestor_equipe_ids()` (equipe ATUAL ativa) | rh/admin | — | ninguém |
| `he_importacoes` | authenticated só colunas sem totais (privilégio de coluna, migration 156); totais só via `he_fn_historico_importacoes` (rh/admin/diretoria) | rh/admin | rh/admin | ninguém |
| `he_config` | authenticated (não anon) | — | rh/admin | — |

- Decisão: gestor vê só a equipe atual — NÃO reconstruir histórico de vínculos gestor×colaborador.
- Gestor vê R$ da própria equipe atual (Etapa 2 ✅ 09/12/2026, commit 278ece9, validada pela Dani como admin).

### Acesso ao módulo (Etapa 2)
- `guardModulo('horasextras')` no topo (permissoes.js): entra admin sempre; demais só com `horasextras` em `usuarios_perfil.acesso_modulos`.
- Liberação é **individual pelo RH em Parâmetros** (`MODULOS_SISTEMA` inclui `horasextras`). Nunca liberar perfis no código nem automaticamente.
- Abas: Painel/Colaboradores = todos autorizados (aba Análise REMOVIDA em 10/12 — tudo centralizado no Painel); Eventos = só rh/admin (desde 10/12; diretoria e gestor veem eventos no Painel); Importação = rh/admin (ambas `hidden` por padrão).
- **Status (09/12/2026): módulo em construção — só admin acessa.** Dani libera RH/diretoria/gestores quando o módulo estiver validado; o primeiro gestor liberado serve de teste visual (R$ + restrição à equipe).
- `he_importacoes`: nunca usar `select=*` (quebra pelo privilégio de coluna). Coluna nova só fica legível se entrar no GRANT. Histórico de Importações usa `GET /rest/v1/rpc/he_fn_historico_importacoes?p_limite=100`.
- Sem checks `isGestor` escondendo valores — a restrição é do banco (RLS 150).

**Chave:** a desativação (`ativo=false`) é por `(competencia, param_empresa_id)` — empresas diferentes COEXISTEM na mesma competência. Reimportar a mesma empresa substitui apenas ela.

### Versionamento
- `he_importacoes.versao`: sequência por empresa+competência; v1 = primeira importação, v2 = reimportação
- `he_importacoes.ativo`: apenas a última versão é `ativo=true`

---

## Estado — variáveis globais
```javascript
let _paramEmpresas    = [];   // param_empresa ativas
let _allImportacoes   = [];   // he_importacoes ativo=true + empresa relacionada
let _colabsMap        = {};   // colaborador_id → { nome, cargo, matricula, empresa_registro, foto_url }
let _dataLoaded       = false;
// Cache por aba — { comp, empId, regs } — invalida quando comp ou empId muda
let _painelCache      = null;
let _colabsCache      = null;
let _analiseCache     = null;
let _colabsForImport  = null;
let _importPreviewData = [];  // blocos parseados aguardando confirmação (somente 1 PDF por vez)
let _userName         = '';
let _userPerfil       = '';
let _allEventos       = [];   // he_eventos — RLS filtra por perfil automaticamente
let _heConfig         = null; // he_config.dados — carregado em loadData()
```

⚠️ **`_allRegistros` foi removido** (dez/2026, commit `36a97b4`). Nunca reintroduzir — ver seção Performance abaixo.

**Atenção:** `_MESES_PT` já está declarado na linha ~490 como objeto para o parser (mapa nome→número). Não redeclarar. Para nomes de meses por extenso usar `_MESES_NOMES` (array, linha ~1075).

---

## Abas do módulo
```
[ Painel ] [ Colaboradores ] [ Eventos ] [ Importação ]
```
`showTab()` chama: `renderPainel()`, `renderColabs()`, `renderEventos()`, `initImportacao()`.

---

## Aba Eventos — Arquitetura completa (migration 147, Nov/2026)

**Excluir × Cancelar (migration 157, 10/12):** Acordeão ano/mês: estado em `_evAbertos` (Set de chaves `evano_AAAA`/`evmes_AAAA_MM`), atualizado por `toggleEvAno/Mes` e reaplicado em `renderEventosList`; 1ª abertura = ano e mês atuais abertos; `renderEventos` preserva a rolagem. Ações do card são botões SÓ ÍCONE `_evIcoBtn(tipo, nome, onclick)` (`.ev-ib` edit/cancel/undo/del; balão CSS via `data-tt` + `aria-label`; cinza em repouso, cor no hover: azul/âmbar/verde/vermelho). Textos: "Cancelar evento" (função `inativarEvento`, campo `ativo=false`), selo "Cancelado em dd/mm/aaaa"; na janela `heConfirmar` o botão de desistir é "Voltar" (evita dois sentidos para "Cancelar"). Inativar/Cancelar = `ativo=false`, continua visível ao RH e pode ser reativado. Excluir = exclusão LÓGICA (`excluido_em`, `excluido_por`): some de todas as telas (loadData filtra `excluido_em=is.null`; policies sel_dir/sel_ges exigem `excluido_em IS NULL`; sel_rh mantida para conferência). DELETE físico continua sem policy. Botão "Excluir" (RH/admin) abre janela de confirmação `heConfirmar({titulo, resumo, texto, okTxt, okLoading, perigo, onOk})` — componente genérico do módulo (Esc/clique fora fecha, foco em Cancelar, botão em carregamento; `onOk` retorna true para fechar). `pedirExclusaoEvento` → `excluirEvento` (retorna boolean). Recuperar: `UPDATE he_eventos SET excluido_em=NULL, excluido_por=NULL WHERE id=…`.

### Tabela `he_eventos`
```sql
he_eventos (
  id uuid PK, titulo text, tipo text, data_inicio date, data_fim date,
  descricao text, abrangencia text CHECK IN ('global','empresa','setor'),
  empresa_id integer → param_empresa, setor text,
  criado_por text, criado_em timestamptz, inativado_em timestamptz,
  inativado_por text, ativo boolean DEFAULT true
)
```
Constraints: `data_fim >= data_inicio`; empresa_id obrigatório para empresa/setor; setor obrigatório para setor.

### RLS (migration 147)
| Perfil | Vê | Cria/Edita |
|---|---|---|
| rh / admin | todos (ativos + inativos) | ✓ |
| diretoria | todos os ativos | — |
| gestor | ativos globais + ativos de empresa/setor da sua equipe | — |

SRF `auth_gestor_equipe_ids()` deve ser usado como `= ANY(SELECT auth_gestor_equipe_ids())`, nunca `= ANY(auth_gestor_equipe_ids())` — SRF em WHERE de RLS gera `ERROR: 0A000`.

### he_config (singleton)
```sql
he_config (id=1, dados jsonb)
-- dados: { "tipos_evento": ["Campanha de vendas", "Balanço / inventário", ...] }
```
RLS: SELECT para todos autenticados; UPDATE apenas rh/admin. GRANT SELECT,INSERT,UPDATE para `authenticated`.

### loadData() — 5 itens em Promise.all (desde dez/2026)
```javascript
const [emps, importacoes, eventos, cfg, colabs] = await Promise.all([
  sbGet('/rest/v1/param_empresa?...'),
  sbGet('/rest/v1/he_importacoes?ativo=eq.true&select=*,empresa:param_empresa(nome_simplificado)&order=competencia.desc,importado_em.desc'),
  sbGet('/rest/v1/he_eventos?select=*,empresa:param_empresa(nome_simplificado)&order=data_inicio.desc'),
  sbGet('/rest/v1/he_config?id=eq.1&select=dados&limit=1'),
  sbGet('/rest/v1/colaboradores?select=id,nome,matricula,empresa_registro,cargo,ativo,foto_url&order=nome')
]);
_allEventos = eventos || [];
_heConfig = cfg?.[0]?.dados || { tipos_evento: ['Campanha de vendas', ...] };
// he_registros NÃO é mais carregado aqui — ver _fetchRegs()
```

### Estrutura da aba Eventos
```
[ Header: título + "+ Novo Evento" ]
[ <div id="evFormArea"> ]           ← formulário abre aqui (posição: após header, antes filtros)
[ Filtros: tipo · abrangência ]
[ <div id="evListaAcordeon"> ]      ← acordeão ano → mês → cards
[ Card "Tipos de Evento" (recolhível) ]
```

### Acordeão ano → mês (renderEventosList)
- Eventos agrupados por `data_inicio` (mês de início) — sem duplicidade para multi-mês
- Todos os anos e meses recolhidos por padrão
- Ano atual recebe badge "Ano atual" (identificação visual, não expansão automática)
- Filtros (tipo, abrangência) atuam sobre todo o histórico — ativos e inativos
- Eventos inativos integrados no mesmo acordeão: borda tracejada + badge discreto de data de inativação
- Badge verde "● Em andamento" nos cards cujo período cobre a data de hoje
- IDs de accordion: `evano_${ano}_btn/chev/body`, `evmes_${ano}_${mes}_btn/chev/body`
- Funções: `toggleEvAno(key)`, `toggleEvMes(key)`

### Tipos de Evento (card recolhível)
- Card `ev-config-card` recolhido por padrão; cabeçalho clicável via `toggleEvTiposCard()`
- Ao expandir: chips com `×` hover-only + campo "+ Novo tipo" toggle via `toggleEvTiposInput()`
- `_renderTiposChips()` — atualização cirúrgica sem re-render da aba
- `adicionarTipoEvento()` — validação case-insensitive de duplicidade, rollback em caso de erro
- `removerTipoEvento(idx)` — rollback em caso de erro
- `_salvarHeConfig()` — retorna bool; usa `SB_HEADERS` + `Prefer: return=minimal`

### Integração com aba Análise (HISTÓRICO — aba removida em 10/12)
Chips de eventos aparecem acima dos gráficos para o período selecionado:
```javascript
const evsComp = _allEventos.filter(e => e.ativo && _eventoCobreComp(e, comp));
// _eventoCobreComp: data_inicio <= last_day_of_comp AND data_fim >= first_day_of_comp
```
Checkbox "Exibir eventos e ocorrências" com estado em localStorage(`he_exibir_eventos`).

### Integração com aba Painel
Eventos aparecem no Painel via `_pnlEventos(comp)`, que reutiliza `_eventoCobreComp` (fonte única para Painel e Análise).
`_eventoCobreComp` compara datas como TEXTO: `data_inicio <= 'AAAA-MM-31' && (data_fim||data_inicio) >= 'AAAA-MM-01'`. Corrigido em 09/12 (commit 69ca8c5): a versão antiga usava `new Date('AAAA-MM-01')` (UTC) e em UTC-3 calculava o mês ANTERIOR — eventos sumiam da Análise. Regra: nunca usar `new Date('AAAA-MM-DD')` para comparar datas puras no módulo.

## Parser PDF — `_parsePDFPages`

### Formato do PDF Senior CADCALC (PIVOT)
- **Colaboradores = COLUNAS** (eixo x), tipos HE = LINHAS (eixo y)
- Linha "Trabalhador" é o **cabeçalho de colunas** (primeira linha da tabela)
- Dados processados linha a linha, ordenados por y crescente
- `LABEL_X_MAX = 90`, `EMP_X_MIN = 90`
- `VALUE_X_MIN_DYN = min(90, cols[0].x − ceil(colSpacing×1.5))` — captura valores numericamente largos
- `colIdxForX`: zona por ponto médio entre colunas adjacentes

### Estrutura Grupo Revest (formato A)
Label e valores de quant na mesma linha; "Valor" chega depois:
```
"HExt"       → pendingLabelParts
"50%"  [q…]  → TYPE_RESOLVE: detecta tipo, aplica bufferedQuant, expectQuant=true
"Valor" [v…] → expectQuant=false, aplica como valor
```

### Estrutura Paranavaí / Porto Rico (formato B — 50% e 60%)
Quant chega **antes** do label do tipo:
```
[q…] "Quant"   → bufferedQuant (Fix C: bufferiza, não aplica — tipo ainda desconhecido)
"HExt"         → pendingLabelParts
"50%"          → TYPE_RESOLVE: detecta tipo, descarrega bufferedQuant como quant
[v…] "Valor"   → aplica como valor
```
Para 80%, 85%, 100% em Paranavaí: mesmo formato A.

### TOTAL EXTRA em Paranavaí
Label inclui CNPJ antes do texto: `"07.666.823/0004-42 TOTAL EXTRA Quant"`
- **Fix D**: regex `/\btotal\b/i` (não `/^\s*total/i`) detecta "TOTAL" em qualquer posição do label

---

## State machine — variáveis
```javascript
let pendingLabelParts = [];    // partes do label do tipo ainda não resolvidas
let currentType  = null;       // tipo atual: '50', '60', '70', '80', '85', '100', 'dsr', 'pdf_total'
let expectQuant  = false;      // próximos valores são quant (não valor)
let bufferedQuant = [];        // valores de quant bufferizados enquanto tipo desconhecido
let bufferedLabelValor = [];   // valores de valor bufferizados junto com label parcial
```

## Regras do state machine

### Fix C — Quant antes do label
Só aplica imediatamente se o tipo foi resolvido AGORA via `pendingLabelParts`. Se `currentType` já vinha de bloco anterior sem pending recém-resolvido: bufferiza (desde que haja itens válidos — ver Fix E).
```javascript
const hadPending = pendingLabelParts.length > 0;
if (hadPending) { currentType = detectType(...); pendingLabelParts = []; }
if (currentType && hadPending) { expectQuant = true; }
else {
  // Fix E: só bufferiza se há itens válidos de colaborador
  const validQuant = valueItems.filter(it => parseBR(it.str) > 0 && colIdxForX(Math.round(it.x)) >= 0);
  if (validQuant.length > 0) { bufferedQuant = [...valueItems]; bufferedLabelValor = []; skipApply = true; }
  else { expectQuant = true; }
}
```

### Fix D — TOTAL EXTRA com CNPJ
Ambos os handlers de Quant (nV≥3 e nV<3) usam `/\btotal\b/i`:
```javascript
} else if (/quant/i.test(labelStr) && !/\btotal\b/i.test(labelStr)) {
```

### Fix E — Linha "Quant" com itens lixo (commit b185097)
Contexto: na última página de empresa 2148 (CD), a linha standalone "Quant" (y=614.6) continha 3 itens extras além do label: dois separadores `====` e o valor da coluna TOTAL (x=305, fora do range de colaboradores). Com nV=3, entrava no branch de bufferização do Fix C, ativando incorretamente o Fix A na linha seguinte de DSR S/EXTRA — fazendo os 24 valores de DSR Quant serem aplicados como Valor.

**Regra:** antes de bufferizar, verifica se há ao menos um item com `parseBR > 0` E `colIdxForX >= 0`. Separadores retornam `parseBR=0`; coluna TOTAL fica fora do range de colunas.

⚠️ `parseBR()` retorna `0` para strings inválidas (não `NaN`) — a verificação DEVE ser `> 0`, nunca `!isNaN(parseBR(...))`.

---

## Fluxo de importação
1. Usuário arrasta PDF na aba Importação
2. `parsePDFSource(file)` → `_parsePDFPages()` → retorna array de blocos por empresa
3. Preview exibido em `_importPreviewData` (sobrescreve o anterior — 1 PDF por vez)
4. Usuário confirma → `confirmarImportacao()` → `he_fn_importar` RPC por empresa
5. Empresas diferentes do mesmo PDF confirmadas juntas; reimportação substitui apenas empresa+competência

## Vinculação colaborador
- Função única `_heIdentificar(reg, empNome, comp)` — ver seção "Vínculo de colaboradores na importação" no fim. A regra antiga (matrícula+empresa; "mesmo nome → maior id") foi SUBSTITUÍDA em 10/12/2026.
- Status: `vinculado` (ativo), `inativo` (desligado), `nao_encontrado`, `ambiguo`. `empresa_nao_mapeada` só existe na tela (o CHECK do banco não aceita; esses blocos não são salvos).

---

## Resultados de validação (Nov/2026, PDF 11_2026 Grupo Revest.pdf)
| Relatório | Empresa | Resultado |
|---|---|---|
| Grupo Revest | 0148 | 53/53 ✓ |
| CD | 2148 | 61/61 ✓ (Fix E — era 32/61) |
| Paranavaí + Porto Rico | 4148 + 5148 | 24/24 ✓ (Fix C + Fix D) |

Validado em produção (GitHub Pages) — 0 divergências para todas as empresas.

Percentuais Grupo Revest: 50/70/80/85/100%
Percentuais Paranavaí/Porto Rico: 50/60/80/85/100% (convenção sindical diferente — 60% em vez de 70%)

---

## CSS — classes de Eventos
```
.ev-card, .ev-card:hover, .ev-card.inativo (borda tracejada, opacity 0.75)
.ev-badge-inativo, .ev-badge-hoje (badges discretos de status)
.ev-ano-group, .ev-ano-btn, .ev-ano-chevron, .ev-ano-label, .ev-ano-count, .ev-ano-badge-atual
.ev-mes-group, .ev-mes-btn, .ev-mes-chevron, .ev-mes-label, .ev-mes-count
.ev-config-card (recolhível), .ev-config-header (clicável), .ev-config-body, .ev-config-actions
.ev-tipos-chips, .ev-tipo-chip (× hover-only)
.ev-form-panel, .ev-form-row, .ev-form-group
.ev-abrang-badge, .ev-abrang-global, .ev-abrang-empresa, .ev-abrang-setor
.ev-chip, .ev-chip-tipo, .ev-chip-titulo (chips na aba Análise)
```

## Extração de competência — dois padrões (Fix F, dez/2026)

PDFs da **Relação Cadastral** (série 2025) têm o mês no cabeçalho da página, não na linha
"Inscrição". O parser tenta dois padrões na mesma varredura de linhas:

```javascript
// Padrão 1 (prioridade): "Inscrição MÊS/ANO" — formato CADCALC pivot (Nov/2026+)
const m1 = txt.match(/Inscri[çc][ãa]o\s+([A-ZÁÉÍÓÚÂÊÔÃÕÇ]+)\s*\/\s*(\d{4})/i);
// Padrão 2 (fallback): "MÊS/ANO" em qualquer posição — cabeçalho "DD/MM/YYYY HH:MM MÊS/YYYY Pag N"
const m2 = txt.match(/\b([A-ZÁÉÍÓÚÂÊÔÃÕÇ]{4,})\s*\/\s*(\d{4})\b/i);
```

Filtro natural: `_MESES_PT` só mapeia nomes de meses válidos — palavras como "TOTAL" ou "EXTRA"
não geram falso positivo.

O `\s*\/\s*` em ambos os padrões tolera espaço ao redor da barra — pdf.js às vezes separa
`"FEVEREIRO"` e `"/2025"` em itens distintos.

**Fluxo completo validado (dez/2026):** PDF fev/2025 → competência `2025-02` → Excel com
`_meta.empresas[n].competencia = "2025-02"` → reimportação do Excel preserva → Confirmar
envia `"2025-02"` para `he_fn_importar` → sem erro [P0002].

---

## Pitfalls conhecidos
- `_MESES_PT` já existe como objeto na linha ~490 (parser). Para nomes de meses usar `_MESES_NOMES` (array).
- Writes sempre via `SB_HEADERS` (contém JWT); usar `SB_KEY` como Bearer faz RLS bloquear silenciosamente.
- SRF `auth_gestor_equipe_ids()` em RLS: `= ANY(SELECT fn())`, nunca `= ANY(fn())`.
- **Template literals multi-linha**: edições via substituição por byte-position (Python) podem fechar o backtick prematuramente, gerando código JS com literal truncado + divs soltos fora da string. Sintoma: aba Importação some + loop infinito na tela. Sempre verificar as linhas de fechamento do template literal após qualquer edição automática.

---

## Fluxo de conferência via Excel (implementado Nov/2026)

### Visão geral — dois caminhos de importação
```
PDF → parsePDFSource → preview → [Baixar Excel] → [usuário confere/edita] → Reimportar Excel
                                                                           ↓
                                                                   parseExcelSource → preview (com badges de Origem)
```

### Aba Importação — UI com dois cards
```html
<div class="import-cards" id="dropZone">
  <!-- Card 1: PDF principal -->
  <div class="import-card import-card-primary" onclick="document.getElementById('pdfInput').click()">
    <div class="import-card-step">1</div>  <!-- badge "1" roxo -->
    <!-- ícone PDF + título "Importar PDF original" -->
  </div>
  <div class="import-cards-sep">›</div>
  <!-- Card 2: Excel corrigido (borda tracejada) -->
  <div class="import-card import-card-secondary" onclick="document.getElementById('excelInput').click()">
    <div class="import-card-step">2</div>  <!-- badge "2" cinza -->
    <!-- ícone grade + título "Reimportar Excel corrigido" -->
  </div>
</div>
<!-- inputs ocultos separados por tipo -->
<input type="file" id="pdfInput"   accept=".pdf">
<input type="file" id="excelInput" accept=".xlsx,.xls">
<input type="file" id="fileInput"  accept=".pdf,.xlsx,.xls">  <!-- fallback drag-drop genérico -->

<!-- Bridge: aparece após parse do PDF via classList.add('visible') -->
<div class="import-excel-bridge" id="importExcelDownloadArea">
  <button id="btnBaixarExcel">Baixar Excel para conferência</button>
  <span id="importExcelMsg"></span>
</div>
```
Classes CSS relevantes: `.import-cards`, `.import-card`, `.import-card-primary`, `.import-card-secondary`, `.import-card-step`, `.import-cards-sep`, `.import-excel-bridge`, `.import-excel-bridge.visible`.

A bridge usa `classList.add('visible')` / `classList.remove('visible')` — **nunca** `style.display`.

---

### Fase 1 — `gerarExcelHE(allBlocks, pdfFileName)`
Gera um `.xlsx` estruturado para conferência após o parse do PDF.

**Estrutura de colunas (dinâmica por tipos HE encontrados):**
```
A=Status  B=Matrícula  C=Nome
D,E = 50%_Quant, 50%_Valor   (par por tipo — dinâmico)
...
DSR_Q=DSR_Quant  DSR_V=DSR_Valor
TOT_Q=Total_Quant (formula)  TOT_V=Total_Valor (formula)
PDF_Q=PDF_Total_Quant  PDF_V=PDF_Total_Valor
DIF_Q=Dif_Quant (formula)  DIF_V=Dif_Valor (formula)
```
Índices calculados:
```javascript
const HE_START = 3;
const DSR_Q = HE_START + nT * 2;
const DSR_V = DSR_Q + 1;
const TOT_Q = DSR_V + 1;  const TOT_V = TOT_Q + 1;
const PDF_Q = TOT_V + 1;  const PDF_V = PDF_Q + 1;
const DIF_Q = PDF_V + 1;  const DIF_V = DIF_Q + 1;
```
Fórmulas: `Total_Quant = D2+F2+...+N2+DSR_Q2`, `Dif_Quant = PDF_Q2 - TOT_Q2`.

**Planilhas geradas por `wb.SheetNames`:**
- Uma aba por empresa: nome = `${empresaCodigo} - ${_fmtCompExcel(competencia)}`
- `_orig_${empresaNome}` (oculta): snapshot exato pré-edição para detecção de diferenças
- `_meta` (oculta): `source=sistemarh-he-export`, `tipos`, `empresas` (JSON)

Planilhas com `_` no nome ficam ocultas via:
```javascript
wb.Workbook = { Sheets: wb.SheetNames.map(n => ({ Hidden: n.startsWith('_') ? 1 : 0 })) };
```

Linhas em branco: 10 quando 0 colaboradores, 2 quando há dados.
Nome do arquivo: `${basename} - Conferência.xlsx`.

**Helpers usados:**
```javascript
function _colLetter(idx) {   // índice 0-based → letra de coluna Excel (A, B, ... AA, AB...)
  let n = idx + 1, s = '';
  while (n > 0) { s = String.fromCharCode(64 + (n - 1) % 26 + 1) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
function _fmtCompExcel(comp) {   // '2026-01' → 'Jan/2026'
  const [ano, mes] = comp.split('-');
  const meses = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  return `${meses[parseInt(mes)-1]}/${ano}`;
}
```

---

### UI de preview — comportamento por origem

**Importação de PDF** (comportamento inalterado): grupos e empresas colapsados por padrão.

**Reimportação de Excel corrigido**: quando qualquer registro tem `fonte !== 'pdf'`:
- Grupo **abre automaticamente** (`hidden` não é emitido)
- Empresa **abre automaticamente** idem
- Badge `✂ N corrigidos` (badge-amber) e `+ N manuais` (badge-purple) aparecem nos cabeçalhos de grupo e empresa ANTES dos demais badges
- Coluna "Origem" exibida na tabela com badge por linha

Lógica de contagem (calculada antes do HTML do cabeçalho, dentro do `for` de blocos):
```javascript
const bCorr = block.registros.filter(r=>r.fonte==='excel_corrigido').length;
const bMan  = block.registros.filter(r=>r.fonte==='excel_manual').length;
const temOrigem = bCorr > 0 || bMan > 0;
// grupo:
const gCorr = blocos.reduce((s,b) => s + b.registros.filter(r=>r.fonte==='excel_corrigido').length, 0);
const gMan  = blocos.reduce((s,b) => s + b.registros.filter(r=>r.fonte==='excel_manual').length, 0);
const temOrigem_grp = gCorr > 0 || gMan > 0;
```

---

### Fase 2 — `parseExcelSource(file)`
Lê um Excel gerado por `gerarExcelHE`, detecta edições vs. `_original` e classifica cada linha.

**Validação de autoria:**
```javascript
const metaWs = wb.Sheets['_meta'];
if (!metaWs) throw new Error('Este arquivo não foi gerado pelo módulo de HE...');
if (meta.source !== 'sistemarh-he-export') throw new Error('...');
```

**Campo `fonte` nos registros retornados:**
| Valor | Significado |
|---|---|
| `'pdf'` | Linha existia no PDF e não foi alterada |
| `'excel_corrigido'` | Linha existia no PDF mas teve algum campo editado |
| `'excel_manual'` | Linha nova criada no Excel, sem correspondente no parser |

Detecção: compara cada campo numérico com o snapshot `_orig_*`; `campos_editados[]` lista quais colunas diferiram.

**Recálculo de totais**: células de fórmula não têm valor cacheado em arquivos XLSX recém-gerados → `total_quant` e `total_valor` são recalculados em JS somando os campos individuais:
```javascript
const total_quant = tiposHE.reduce((s,t) => s + Number(row[colMap[`${t}%_Quant`]]||0), 0) + dsr_quant;
```

**Coluna "Origem" no preview** (exibida quando `temOrigem = block.registros.some(r => r.fonte && r.fonte !== 'pdf')`):
```javascript
// excel_corrigido: badge âmbar com ✂ e tooltip dos campos editados
// excel_manual: badge roxo com + Manual
// pdf: badge cinza "PDF"
```

---

## `confirmarImportacao()` — compatibilidade com Excel
A RPC `he_fn_importar` recebe o mesmo formato de blocos independente da origem (PDF ou Excel). O campo `fonte` não é salvo no banco — serve apenas para o preview. Após confirmação, `_importPreviewData = []` e bridge some.

---

## Performance — Lazy fetch por aba (dez/2026, commit `36a97b4`) ✅ em produção

### Motivação
`_allRegistros` carregava todos os `he_registros` de todas as importações ativas na abertura do módulo. Com histórico crescendo, isso causava lentidão perceptível no carregamento inicial.

### Solução implementada
Cada aba busca `he_registros` sob demanda via `_fetchRegs(comp, empId, cacheKey)`, com cache por aba invalidado apenas quando competência ou empresa mudam.

### `_fetchRegs(comp, empId, cacheKey)`
```javascript
async function _fetchRegs(comp, empId, cacheKey) {
  const cache = { painel: '_painelCache', colabs: '_colabsCache', analise: '_analiseCache' }[cacheKey];
  const cached = window[cache];
  if (cached && cached.comp === comp && cached.empId === empId) return cached.regs;

  const imps = _allImportacoes.filter(i => i.competencia === comp && (!empId || String(i.param_empresa_id) === empId));
  if (!imps.length) { window[cache] = { comp, empId, regs: [] }; return []; }

  const ids = imps.map(i => i.id);
  const chunks = [];
  for (let i = 0; i < ids.length; i += 50) chunks.push(ids.slice(i, i + 50));
  const results = await Promise.all(
    chunks.map(chunk => sbGet(`/rest/v1/he_registros?importacao_id=in.(${chunk.join(',')})&select=*&order=total_valor.desc`))
  );
  const regs = results.flatMap(r => r || []);
  window[cache] = { comp, empId, regs };
  return regs;
}
```

### Funções afetadas
- `renderPainel()` — agora `async`, usa `_fetchRegs(comp, empId, 'painel')`
- `renderColabs()` — agora `async`, usa `_fetchRegs(comp, empId, 'colabs')`
- `renderAnalise()` — agora `async`, usa `_fetchRegs(comp, '', 'analise')` (sem filtro empresa)
- `abrirDrawer(colabId, importacaoId)` — agora `async`; não-vinculado faz query direta por `importacao_id`
- `renderDrawerRegs(regs, importacaoId)` — recebe `regs` pré-buscados (não busca internamente)

### Regra permanente
Nunca reintroduzir `_allRegistros`. Qualquer nova função que precise de registros deve chamar `_fetchRegs()` ou fazer query direta ao banco.

---

## Histórico Individual do Colaborador (dez/2026) ✅ em produção

Implementado na aba Colaboradores como substituição do drawer anterior. Clique num colaborador vinculado abre `abrirHistoricoColab(colabId)`.

### Variáveis de estado
```javascript
let _histColab     = null;  // { colaborador_id, comps[], dados[], inicio, fim }
let _histChartMode = 'valor'; // 'valor' | 'horas'
```

### Busca em duas fases (server-side)
**Fase 1** — lista leve de competências disponíveis:
```javascript
sbGet(`/rest/v1/he_registros?select=competencia&colaborador_id=eq.${colabId}&importacao_id=in.(...)&order=competencia.desc`)
```

**Fase 2** — dados completos para o período selecionado (via `_histFetchDados`):
```javascript
sbGet(`/rest/v1/he_registros?select=competencia,percentuais,total_quant,total_valor,dsr_quant,dsr_valor,importacao:he_importacoes!inner(empresa:param_empresa(nome_simplificado))&colaborador_id=eq.${colabId}&competencia=gte.${inicio}&competencia=lte.${fim}&importacao_id=in.(...)&order=competencia.desc`)
```

Nunca filtrar competências no cliente — usar `competencia=gte/lte` no banco.

### Funções principais
| Função | Descrição |
|---|---|
| `abrirHistoricoColab(colabId)` | Abre drawer; two-phase fetch; default: ano mais recente |
| `_histFetchDados(colabId, inicio, fim)` | Busca dados JSONB para intervalo |
| `_histComputeRange()` | Calcula `{ inicio, fim }` a partir dos selects de filtro |
| `_histOnFilterChange()` | Re-busca apenas se intervalo mudou; preserva dados se igual |
| `_renderHistoricoBody()` | Renderiza foto, KPIs, gráfico SVG, accordion ano>mês |
| `_histKpisHtml(...)` | 3 KPIs compactos (Horas, Valor, Pico) |
| `_histTotTipos(regs)` / `_histTemComp` | Soma por tipo de HE / se há composição |
| `_histComposicaoHtml(regs, tipos)` | Card "Composição por tipo": uma linha por tipo |
| `_histDesenharGrafico()` / `histSetChartMode(mode)` | Redesenha só o gráfico (Horas/Valor) |
| `_histChartHtml(regs, regsB, modo)` | SVG de barras; modo Comparar pareia B por MÊS |
| `_histAccHtml(regs)` | Lançamentos: tabela por ano (ano mais recente aberto) |
| `toggleHistYear(id)` | Alterna classe `open` do bloco de ano |

### Layout atual (dez/2026, commits bd88341, 9a76326, eabf306) ✅ em produção
Aprovado pela Dani após mockups. Objetivo: tudo em uma vista, lançamentos visíveis sem rolar.

- **Drawer:** `.drawer.hist-mode{max-width:min(1280px,94vw)}` (retangular, espaço para o Comparar). Não passar de ~1300px.
- **Header** `.hist-header`: gradiente azul, foto, nome, cargo·empresa; filtros Por ano / Ano / Comparar à direita.
- **KPIs** `.hist-kpi-strip` (3 colunas, gap 10px), cards baixos: padding 10px 14px, ícone 36px (svg 18px), label 12px, número `.hist-kpi-h` 20px, sub 11px. Sem decorações (seta/estrela removidas).
  - Horas: azul (`-blue`). Valor: verde (`-green`). **Pico: âmbar** (classe ainda chama `-purple`, mas cores `#FFFBF2→#FEF3DC`, ícone fundo `#FDE7B8`, stroke `#B45309`) — roxo foi rejeitado (não comunica atenção e colide com HE 70%).
  - Pico exibido curto: `fmtComp` → "Dez/2025" (extenso cortava).
- **Linha do meio** `.hist-mid`: grid `2fr 1fr` → gráfico (`.hist-chart-wrap`) + composição (`.hist-comp`); `.solo` quando não há composição; empilha abaixo de 860px.
- **Gráfico:** abre em **Horas** (`_histChartMode='horas'`), seletor `.hist-seg` na ordem Horas | Valor. viewBox W=860, BH=165. Horas azul `#B5D4F4`/pico `#185FA5`; Valor verde `#A7E3CB`/pico `#0F6E56`. Rótulo completo acima de cada barra; pico em negrito; SEM legenda "Mês de pico". Comparar: B em cinza `#D3D1C7` pareado por mês; rótulos ocultos se `slot < 70` (valor) / `< 44` (horas) — aparecem no `<title>` (hover).
- **Composição:** uma linha por tipo: bolinha+“HE x%” e % à direita; barrinha própria (`.hist-comp-track`) na cor do tipo; horas (negrito) e R$ embaixo; rodapé "Xh em horas extras". Cores `_HIST_TIPO_CORES`. (Barra única segmentada foi rejeitada: cores não se ligavam aos valores.)
- **Lançamentos:** título + pills (meses·horas, R$ verde). Bloco por ano `.hist-year-block` **recolhido ao abrir** (todos os anos). Faixa do ano `.hist-year-btn` em destaque: gradiente azul igual ao header, ano `.hist-year-ano` 16px/800, rótulo "TOTAL DO ANO" `.hist-year-lbl`, horas `.hist-year-h`, valor `.hist-year-v`, toggle "Ver N meses"/"Ocultar" (`.tog-off`/`.tog-on` pela classe `open`). Corpo `.hist-year-body` recuado 18px com guia `border-left:3px solid #93B4EC`. Tabela `.hist-tab`: cabeçalhos discretos (10.5px, maiúsculas, `#8A94A6`); colunas numéricas com largura fixa 118px, agrupadas à direita. Colunas: Mês, HE x% dinâmicas, DSR (se houver), Total, Valor. **Sem etiqueta de empresa no cabeçalho do ano**; empresa só aparece por mês se o colaborador mudou de empresa no período.
- **Mês de pico segue o modo do gráfico** (decisão da Dani, 09/12/2026): Horas → mês com mais horas; Valor → maior valor. KPI (`#histPicoMes`/`#histPicoSub`), barra escura e etiqueta "pico" (`tr[data-comp].pico`) usam o MESMO critério, via `_histPico(regs, modo)` + `_histAtualizarPico(modo)`, chamado em `_histDesenharGrafico`. Etiqueta marca o pico do período (não por ano).
- **Composição:** rodapé "Xh em HE · sem DSR (Yh)" — DSR entra no Total de Horas mas não é tipo de HE. Espaço vazio quando há poucos tipos: aceito pela Dani, não mexer.
- **Footer** `#drawerFooterHist`: info à esquerda; "Exportar Relatório" (ainda `toast('Em breve')`) e "Fechar".

### Histórico de Importações — cascata (09/12/2026, commit 3299ef6) ✅ em produção
Aba Importação, `renderHistoricoImportacoes()`. Hierarquia **Ano → Mês → Empresa** (3 níveis; detalhes ficam na linha da empresa — 4º nível foi descartado por excesso de cliques).
- Dados: `GET rpc/he_fn_historico_importacoes?p_limite=500` (todas as versões; função limita a 500 — se atingir, `console.warn`; ampliar a função via migration).
- **Ano:** reaproveita `.hist-year-block/.hist-year-btn/.hist-year-ano/.hist-year-lbl/.hist-year-h/.hist-year-v` + `toggleHistYear`. Mais recente aberto mostrando só os meses. (Decisão da Dani 09/12: manter assim — não recolher, evita tela vazia.) Prévia da importação: empresas SEMPRE recolhidas, mesmo com correções do Excel (commit f72fd1d). Totais = só versões ativas (batem com o Painel).
- **Mês** `.imp-mes`/`.imp-mes-btn` (recolhido): nome, "X de Y empresas" (Y = empresas que já tiveram alguma importação), indicador `.imp-tag-ok` "todas ativas" / `.imp-tag-re` "N reimportadas" / `.imp-tag-wa` "faltam: …", totais.
- **Empresas** `.imp-tab`: Empresa, Colabs, Horas, Valor, Versão, Importado em/por — só versão ativa; se houver substituídas, botão `.imp-vbtn` "vN ▸" → `toggleImpVersoes(id, btn)` mostra `tr.imp-old` em cinza.
- CSS: chevron do ano usa seletor filho (`.hist-year-block.open > .hist-year-btn .hist-year-chev`) para não girar os chevrons dos meses.

### Rejeitado pela Dani (não repetir)
- Linha de valores abaixo dos meses / tooltip como solução principal ("poluiu").
- KPIs grandes com decorações; composição em barra única com legendas em colunas iguais.

### Regras permanentes
- Gestor vê R$ da própria equipe atual; restrição garantida pelo banco, não pela tela
- DSR não aparece nos cards de tipo HE — campo separado `dsr_quant`/`dsr_valor`
- Não criar tabela ou RPC no banco para esta feature
- Mês por extenso sem o ano nas linhas da tabela


## Painel — dashboard (dez/2026, commits 6f0d93e → 54069df → 7420f9b) ✅ em produção

Código: bloco `// ─── Estado do Painel` até o comentário `ABA COLABORADORES`. CSS: `/* ═══ Painel (dashboard) ═══ */` (classes `pnl-*`).

**Estado `_pnl`:** `modo` ano|mes|periodo · `ano` · `mes` · `ini/fim` · `cmp` (bool) · `cmpAno` · `cmpMes` 'ano'(mesmo mês ano anterior)|'ant'(mês anterior) · `emp` · `mEmp` valor|horas|media · `mEv` valor|horas · `mRk` horas|valor · `rkTodos` · `cache` por `ini|fim|emp`. Tudo muda via `pnlSet(campo, valor)`; seletores de visualização só redesenham (`_pnlDesenhar`), os demais refazem fetch (`renderPainel`).

**Intervalos (fonte única — todos os blocos obedecem):** `_pnlRange` (KPIs, empresas, tipos, insights, ranking) · `_pnlRangeCmp` · `_pnlRangeEv`/`_pnlRangeEvCmp` (gráfico mensal; no modo Mês mostra o ano inteiro com o mês destacado). Comparação justa: `Bk` = agregado do comparado só nos MESMOS meses que têm dados no principal. Linha `#pnlCtx` sob os filtros declara período, comparação e empresa (uma vez só).

**Dados:** `_pnlFetch` lê `he_registros` em lotes de 50 importações (select explícito, nunca `*`); `_pnlAgg` → `{v,h,dsr,colabs,porMes,porEmp,porColab,tipos,comDados}`. RLS garante gestor = equipe atual (inclui ranking).

**Ordem da página (decisão Dani 09/12):** título + filtros → contexto → 4 KPIs (R$, horas, média/h, colaboradores; variação + sparkline suave) → faixa de Insights (até 4 cartões, `.pnl-strip`) → **Horas extras mês a mês** (largura total) → **Horas extras por empresa** | Tipo de HE → Ranking.

**Nomenclatura (regra permanente):** nunca "Desempenho" nem "Evolução" — HE maior não é desempenho melhor. Usar "Horas extras por empresa" e "Horas extras mês a mês".

**Gráfico mensal:** W=1200, curvas suaves (`_pnlCurva`), rótulos FIXOS nas duas séries (Diretoria quer ler sem passar o mouse): principal azul-escuro negrito (pico/mês selecionado em selo azul), comparado cinza menor. Em cada mês o ponto mais alto leva rótulo acima e o mais baixo abaixo (não se cruzam); >12 meses → alternados. Eventos: bandeirinha laranja sob o mês com tooltip (`_pnlTip`); modo Mês mostra só a do mês.

**Insights (máx. 4, prioridade):** eventos do período → variação vs. comparação → mês de maior valor (ou colaborador líder no modo Mês) → empresa de maior crescimento (base ≥ R$ 500) ou maior participação.

**Ranking:** top 10 + "Ver todos", Horas|Valor, foto/iniciais, cargo · empresa, barra proporcional, variação vs. comparado ("novo" se não tinha HE), clique → `abrirHistoricoColab(id)`. Rodapé: % dos 10 primeiros.

**Etapa 2 — Painel explorável (09/12, commit 713ea82) ✅:**
- Estado extra: `_pnl.tipo` (chave '50'|'100'|'DSR'…; só reordena o ranking, NUNCA altera totais) e `_pnl.voltar` (modo anterior quando o mês foi aberto por clique; `pnlSet('modo')` zera).
- Ações: `_pnlAct(a,v)` — `emp` (por nome → id; clicar de novo remove), `mes` → `pnlMes(c)` (abre modo Mês; mesmo mês de novo volta), `tipo`, `colab` → `abrirHistoricoColab`. `pnlLimpar('mes'|'emp'|'tipo'|'all')`.
- Delegação única `_pnlLigar(el)`: elementos com `data-act`/`data-v` (clique) e `data-tip` (índice em `_pnl._tips`, preenchido por `_pnlT(html)`; zera a cada `_pnlDesenhar`). Um só `#pnlTip` dentro de `#painelContent` (position:relative). Não usar `<title>` nem `onmouseenter` inline no painel.
- Empresa filtrada: KPIs/mensal/ranking usam só ela, mas o gráfico de empresas recebe `EmpA/EmpBk` (todas, via `_pnlFetch(r, '')`) com as demais esmaecidas (`.pnl-dim`). Barra superior sincroniza (fonte única `_pnl.emp`).
- `_pnlAgg.porColab[ck].t` = horas por tipo (+ DSR) para o ranking por tipo.
- `#pnlCtx`: sem filtro = linha de contexto; com filtro = etiquetas `.pnl-chip` removíveis + "Limpar tudo" (≥2) via `_pnlChips()`.
- Dicas "clique para…" (`.pnl-hint`) só aparecem ao passar sobre o card. Rótulos fixos continuam obrigatórios.
- Insights clicáveis: mês de pico (mes), empresa (emp), colaborador líder (colab).

**Comparação clara (09/12, commit 12b18ff) ✅ — regras permanentes:**
- Painel ABRE SEM comparação (`_pnlInit` → `cmp=false`), no último ano com dados; "+ Comparar" ativa (sugere ano anterior).
- KPI: valor principal + etiqueta `.pnl-kpi-tag` do período; abaixo `.pnl-kpi-cmp` = "‹período comparado›: valor" + selo `.pnl-pill` up/dn + "mesmos N meses" se parcial. Sem comparação: `.pnl-kpi-sub` com meses cobertos. Sparkline no topo do card. (`_pnlDelta` removido.)
- Sem escala numérica nos gráficos (valores estão nos rótulos); só 3 linhas de grade discretas (0, metade, máximo).
- Ano comparado SEMPRE diferenciado sem depender de cor: linha tracejada `#A9BCD9` (rótulos menores/claros), barras claras com contorno tracejado; selos com o ano no fim de cada linha (afastam-se se coincidirem); legendas desenham a série (`legL` linha sólida/tracejada, `legB` barra cheia/contornada).
- Linha de variação "vs. ‹ano›" sob os meses (↑/↓ % verde/vermelho) quando há comparação; bandeirinhas de eventos descem (fy = base+49) e o SVG cresce (H = base+70).

**Etapa 3 — Alertas de concentração (10/12) ✅ — três níveis:**
- Parâmetros de GESTÃO (não legais) em `he_config.dados.alertas` = `{aten_on, aten_h:10, limite_on, limite_h:20, crit_on, crit_h:25, rec_on, rec_meses:3, h100_on, h100_h:12}`. Padrão `_HE_AL_PADRAO`; `_pnlAlCfg()` trata o formato antigo (sem `crit_h`) voltando os níveis ao padrão. Níveis: `_pnlNivel(h,c)` → 3 crítico / 2 alerta / 1 atenção / 0.
- Config: card "Parâmetros de alerta (Painel)" na aba Eventos, só RH/admin (`_heAlCfgHtml`, `salvarHeAlertas` valida ordem Atenção < Alerta < Crítico). Dicas CALCULADAS (`_heAlDicas`, sem números fixos): último mês e média histórica para o valor digitado.
- Cálculo `_pnlAlertas(regs, mesesA)` (usa `_pnlPorColabMes`; HE100 = `percentuais['100'].quant`); faixa estendida `_pnlRangeAl` para sequências. `Al[ck] = {nv, mes[], pior{comp,h}, h100[], rec, al}`; `al` = nível ≥ 2 ou HE100 (usado no filtro/contagem "Só alertas"). Meses seguidos contam a partir do nível Alerta.
- Exibição (decisão da Dani: "olhou, entendeu" — SEM marcas de limite na barra): cor da barra = nível (`.pnl-rk-tr.at/.al/.cr`), UM selo do pior nível ("● Crítico · Xh" / "⚠ Alerta · Xh"; período: "· N meses"), selos à parte "Nº mês seguido" e "Xh a 100%"; Atenção só cor, sem selo. Legenda curta `_pnlAlLeg()` sob o título do ranking. Detalhe no balão da barra (horas acima do limite / pior mês). Insight âmbar: "N acima de 20h · X críticos (acima de 25h) · …".
- RLS garante que o gestor só vê alertas da equipe atual.

Pendentes: agrupamento por 7 "empresas de atuação" (regra do Férias), Exportar.

**Padrão de unidade (10/12, regra da Dani):** gráficos "mês a mês" e "por empresa" abrem em **Horas** (`mEv`/`mEmp` = `horas`) e o seletor mostra Horas primeiro, depois Valor (R$) [e Média/h]. Ranking já segue o mesmo padrão.

**Ranking — nome (10/12):** grid `34px 38px minmax(0,3fr) minmax(90px,.9fr) 130px 62px` (barra menor, mais espaço ao nome). Nome curto `_pnlNomeCurto` = primeiro + segundo nome (partículas da/de/dos… entram com o nome seguinte: "Marcos dos Santos"); nome completo no `title`. O nome não encolhe; selos quebram para a linha de baixo (`.pnl-rk-nl` flex-wrap) se faltar espaço.

**Filtros Setor / Cargo / Empresa considerada (10/12):** mesmos blocos do Painel, sem painel novo.
- Estado: `_pnl.emp` agora é o NOME da empresa (não id), `set`, `cargo`, `ag` ('atu' onde trabalha = padrão | 'reg' folha), `dim` ('emp'|'set' no gráfico), `mf` (painel Mais filtros aberto).
- `_pnlFetch` busca SEMPRE todas as empresas e anota em cada registro `_reg` (empresa da importação), `_atu` (`colaboradores.empresa_atuacao` ou `_reg`), `_set` (setor ou "Sem setor"), `_cargo`. Filtragem no cliente via `_pnlFiltrar(regs, sem)` (define `_emp` conforme `_pnlAg()`); `sem` ignora um filtro para montar listas e o gráfico de contexto.
- Listas coerentes: `_pnl._ops = {emp,set,cargo}` do período principal, cada uma sem o próprio filtro. Setor aparece na barra se houver >1 opção; Cargo (datalist + `pnlCargo`, aceita trecho único) e Empresa considerada ficam em "Mais filtros" (`_pnlMaisHtml`); gestor não vê a opção de folha (`_pnlAg()` força 'atu').
- `_pnlAgg` também gera `porSet`. Gráfico: chave Empresa|Setor; setor usa barras horizontais `_pnlSetChart` (data-act="set"). Eventos filtrados por `e.empresa.nome_simplificado`.
- Etiquetas: Empresa, Setor, Cargo, "Empresa: por registro (folha)"; `pnlLimpar('set'|'cargo'|'ag'|'all')`.
- Setores do cadastro padronizados em 10/12 (removido prefixo "2148 - "); 2 desligados sem setor → "Sem setor".

## Aba Colaboradores (renovada 10/12)
- Mesma base do Painel, sem duplicar lógica: `_pnlFetch` → `_pnlFiltrar(regs, sem, _cl)` → `_pnlAgg` (uma linha por colaborador, somando todas as importações) → `_pnlAlertas` (faixa `_pnlRangeAl`). `_pnlFiltrar`/`_pnlAg` recebem o objeto de estado (padrão `_pnl`). Validado: totais, nº de colaboradores e alertas IDÊNTICOS ao Painel no mês, no ano e com filtros (empresa, setor, folha).
- Estado `_cl = {ano, mes ('MM' | 'ano' = Ano inteiro), emp, set, cargo, ag, mf, q, ord, asc}`; funções `clSet`, `clLimpar`, `clCargo`, `clBusca` (redesenha só a tabela, mantém o foco), `clOrdenar`; `_clFiltrosHtml`, `renderColabs`, `_clTabela`.
- Barra: ano + botões de mês ("Ano inteiro" + Jan–Dez; meses sem importação desabilitados) / Empresa, Setor, Mais filtros (Cargo + empresa considerada; gestor não vê folha), busca por nome ou matrícula com ×. Etiquetas removíveis em `#clChips`.
- Resumo: N colaboradores · horas · valor · com alerta · críticos · período. Tabela `.cl-*`: foto/iniciais + nome completo + cargo · Mat.; empresa (conforme visão) · setor; horas + "50% · 100% · outras" (outras = demais percentuais, sem DSR; detalhe completo no histórico); valor; situação (mesmos níveis/selos do Painel; no ano conta meses). Cabeçalhos ordenam. Linha sem vínculo: selo "Sem vínculo" e abre o detalhe do lançamento (`abrirDrawer(null, imp)`).
- Removidos `colabComp`/`colabEmp`/`colabBusca`. Após importação, `_pnl.cache = {}`.
- Pendente: Exportar Excel (próxima etapa).

## Filtros — padrão do módulo (10/12)
- Cargo é MÚLTIPLO nas duas abas: `_pnl.cargo` e `_cl.cargo` são arrays; `_pnlFiltrar` usa `st.cargo.includes`. Componente único `_heCargoHtml(st, 'pnl'|'cl')` (etiquetas com ×, busca, × limpa todos; lista suspensa própria `_heCargoDd` abaixo do campo — NÃO usar datalist nativo, que abre para cima e cobre a tela) + `_heCargoAdd(st, v)`; funções `pnlCargo/pnlCargoRm`, `clCargo/clCargoRm` (`-1` = limpar). Etiquetas de cargo: `pnlLimpar('cargo:i')`.
- REGRA: todo filtro ativo tem × para limpar. Selects usam `_heSelX(selHtml, ativo, acaoLimpar)` (classe `.he-fs.on` destaca o filtro aplicado). Busca de nome já tem ×.
- Gestor (10/12): NÃO vê "Mais filtros"; o Cargo (múltiplo) fica direto na barra principal (`.he-cg`), no Painel e em Colaboradores. RH/diretoria: Cargo + Empresa considerada dentro de "Mais filtros".

## Vínculo de colaboradores na importação (decisão 10/12/2026)
- Migration 158 (auditoria/vincular manual) DESCARTADA. Fluxo simples: regra identifica; se ambíguo/não encontrado, a conferência mostra o conflito com candidatos (nome, ID, empresa, matrícula, setor); RH/Admin corrige o CADASTRO e REIMPORTA o arquivo (versionamento preserva a versão anterior). Nunca forçar vínculo.
- IMPLEMENTADO 10/12 (`_heIdentificar`, `_heNorm`; linha explicativa `.he-vinc` na conferência com candidatos): regra matrícula+empresa_registro -> filtro período (admissão/demissão vs competência) -> nome do arquivo como PREFIXO do nome do cadastro (Senior corta o nome, ex. "GONZAL") -> se nenhum na empresa, mesma matrícula+nome em outras empresas (transferência) -> vincula só com 1 candidato. Bloquear bloco de empresa não mapeada (o CHECK de status_vinculo não aceita empresa_nao_mapeada).
- Pendentes: 229 Paranavaí Out/2025 e Abr/2026 = Guilherme (ID 1794, confirmado nos PDFs); Cleber (ID 1966) teve matrícula corrigida 229->208; basta reimportar. 491 CD (Jul–Nov/2026) sem cadastro: aguardando identificação.
- Admin pode corrigir matrícula no Cadastro (motivo + histórico), ver skill cadastro.
- Regra antiga ("mesmo nome → maior id") ligava HE de readmitidos ao cadastro ANTIGO (inativo). Simulação 10/12: 88 lançamentos ativos (mat. 345 CD, 549 Matriz, 424 CD, 107 Log, 102 Log) estão no cadastro antigo; a regra nova escolhe o cadastro vigente no mês. CORRIGIDO 10/12 (UPDATE aprovado, só colaborador_id, 88 lançamentos pós-desligamento → cadastro vigente: 1872→1689, 1878→1787, 1873→1688, 1880→1778, 1874→1629). 17 lançamentos anteriores ao desligamento ficaram nos cadastros antigos (1880:7, 1873:6, 1878:4). Backup dos vínculos: docs/backup_vinculos_HE_antes_correcao_2026-12-10.csv (NÃO versionado). Totais gerais inalterados (4.203 · 39.811,68h · R$ 775.325,29). Pares de cadastros parecem movimentação de cargo/setor registrada como desligamento+readmissão (dias seguidos, mesma matrícula) — análise de unificação no Cadastro PENDENTE, separada.
- 10/12: mat. 491 CD = Antonio Marcos da Silva (ID 1698; cadastro corrigido 490→491 com histórico). 5 lançamentos ativos Jul–Nov/2026 vinculados direto (colaborador_id=1698, status vinculado); backup docs/backup_vinculos_HE_491_2026-12-10.json (não versionado). Paranavaí Out/2025 e Abr/2026 reimportados pela Dani → Guilherme 1794. Nenhum lançamento ativo sem vínculo.
- 10/12: gráfico "Horas extras mês a mês" — rótulo do ano no fim da linha só aparece na comparação (EvB) e em texto simples (#334155 principal / #94A3B8 comparado); pílula azul preenchida é reservada aos valores.
- 10/12: KPIs com comparação — valor atual com ano à direita (`.pnl-kpi-a`), ano anterior abaixo legível (`.pnl-kpi-b`, 16px), pílula +0iferença absoluta (`.pnl-kpi-dif`; sufixos "por hora"/"colaboradores"); `anoCurto()` mostra só o(s) ano(s) (modo Mês: o mês). Cores/ícones/sparkline inalterados; sem comparação o card é o antigo.
- 10/12: histórico do colaborador — "Composição por tipo" = barra única empilhada (`.hist-comp-bar`, sem legenda) + tabela `.hist-comp-tab` (Tipo|Horas|Valor|
- 10/12: histórico do colaborador — "Composição por tipo" = barra única empilhada (.hist-comp-bar, sem legenda) + tabela .hist-comp-tab (Tipo | Horas | Valor | percentual), DSR é linha normal (cinza) após os tipos, entra na barra e no percentual; linha Total = cards do topo; percentuais inteiros por maiores restos (somam 100). Rodapé antigo removido.
- 10/12: histórico do colaborador compactado para caber sem rolagem: janela max-height 97vh; cabeçalho padding 10px, foto/avatar 56px; KPIs padding 7px; gráfico mensal BH 130 (era 165); composição td 6px; rodapé padding 8px e botões 34px. Conteúdo e cálculos inalterados.
- 10/12: Diretoria segue o padrão do gestor nos filtros (Painel e Colaboradores): helper _heFiltroSimples() (gestor|diretoria) — Cargo na barra, sem Mais filtros, _pnlAg forçado a atu (sem visão por empresa de registro). Setor disponível. RH/admin inalterados.
- 10/12: abas do módulo (só HE, não no shared.css): ícone emoji (📊 👥 🚩 ⬆️), 15px semibold, ativa azul com fundo #EEF4FF e sublinhado 3px; regras com prefixo .tabs para vencer o shared.css injetado depois; .tabs .tab.hidden mantém abas ocultas; largura acompanha a aba ativa (#heTabsInner.he-tabs-wide = 1280px no Painel). Campo Cargo do gestor/diretoria sem quebra de linha. Padrão a levar depois p/ Processos, Autoatendimento, Colaborador após validação.
- 10/12: aba Colaboradores no padrão do Painel: container pnl-container (1280px; abas he-tabs-wide também em colaboradores), cabeçalho pnl-head com ícone + #clUpd (última importação), filtros sem card (.cl-bar), resumo em 4 cards pnl-kpis (Colaboradores, Horas, Valor, Alertas). Card Alertas clicável alterna _cl.soAl (filtra nv>=2; totais passam a refletir o filtro). Classe .cl-resumo ficou sem uso.
- 14/12: histórico do colaborador mais rápido e arrastável. abrirHistoricoColab busca competências + dados do ano atual em paralelo (Promise.all); se o colaborador não tem o ano atual, busca o ano mais recente dele. _histFetchDados não faz mais join com he_importacoes/param_empresa: anexa r.importacao a partir de _allImportacoes por importacao_id (mesmo formato). Cache _histColab zerado em pnlRecarregar. _heJanelaArrastavel(drawer): arrasta pela .hist-header (ignora botões/selects), duplo clique recentraliza, limites mantêm 80px visíveis; transform limpo ao abrir e em fecharDrawer.
- 14/12: eventos no histórico do colaborador. Helpers compartilhados (perto de _pnlData): _heEventosColab(comp, emp, setor) (global | empresa do lançamento | setor do colaborador), _heEvTip(comp, evs) (balão), _heEvFlag(fx, fy, n, attrs) (bandeirinha SVG), _heTipLigar(el, tip, tips) (balão que segue o mouse). Painel (_pnlEvChart/_pnlLigar) passou a usar esses helpers, com saída idêntica (testado). _histChartHtml desenha a bandeira sob o mês (H +22 só se houver evento), tips em _histColab._tips, balão #histTip ligado em _histDesenharGrafico. Diferença intencional: o Painel ignora o setor; o histórico filtra pelo setor do colaborador.
- 14/12: Eventos com várias empresas/setores (migration 159: he_eventos.empresa_ids int[], setores text[]; colunas antigas empresa_id/setor recebem o 1º item; RLS gestor usa = ANY das listas). Regra única: _evEmpIds/_evSetores (fallback colunas antigas), _evEmpNomes, _evAplica(e, emp, setor); _pnlEventos (setor: filtro _pnl.set ou algum colaborador da empresa filtrada com o setor), _heEventosColab e _pnlEvLocal usam essas funções. Setor evento = nome exato de param_setor.descricao (= colaboradores.setor), sem empresa. Tela Eventos: cabeçalho pnl-head + 4 cards, lista em .ev-lista com filtros na barra (.ev-lista-hd), cartão com bloco de data .ev-dt; formulário em janela #evModal (.he-cfm + .ev-modal), abrangência em .ev-seg, seleção múltipla _evSel {emp,set} com _evSelRender/evSelAdd/evSelRem; setores carregados de param_setor em _heSetores (lazy). Setor antigo fora da lista aparece em vermelho e bloqueia salvar até remover. Ações do cartão inalteradas (editar, cancelar/reativar, excluir).
- 15/12: migration 162 (aplicada e conferida) — constraints de he_eventos alinhadas à 159: he_eventos_chk_setor = abrangencia<>'setor' OR array_length(setores)>0 (antes exigia empresa_id+setor e recusava todo evento por setores); he_eventos_chk_empresa = empresa_ids não vazio OU empresa_id. Regra: o banco exige só o que a tela já valida com mensagem tratada (campo obrigatório → mensagem, nunca erro técnico). Modal de edição: título = nome do evento, subtítulo "Editar evento" (402a9b2). param_setor "2584 - SDI Adm" renomeado pela usuária para "SDI Adm" (= colaboradores.setor); setores de param_setor devem ter o MESMO nome de colaboradores.setor ou o evento não alcança o colaborador.
