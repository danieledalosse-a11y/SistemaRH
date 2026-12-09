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
Importação transacional: advisory lock por empresa+competência, versão sequencial, desativa importação anterior da mesma empresa+competência, insere registros em lote, atualiza `colaboradores.historico` em lote.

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
[ Painel ] [ Colaboradores ] [ Análise ] [ Eventos ] [ Importação ]
```
`showTab()` chama: `renderPainel()`, `renderColabs()`, `renderAnalise()`, `renderEventos()`, `initImportacao()`.

---

## Aba Eventos — Arquitetura completa (migration 147, Nov/2026)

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

### Integração com aba Análise
Chips de eventos aparecem acima dos gráficos para o período selecionado:
```javascript
const evsComp = _allEventos.filter(e => e.ativo && _eventoCobreComp(e, comp));
// _eventoCobreComp: data_inicio <= last_day_of_comp AND data_fim >= first_day_of_comp
```
Checkbox "Exibir eventos e ocorrências" com estado em localStorage(`he_exibir_eventos`).

### Integração com aba Painel
Linha de contexto no rodapé do período:
```javascript
const evsPainel = _allEventos.filter(e => e.ativo && _eventoCobreComp(e, comp));
// Exibe badges com títulos dos eventos se evsPainel.length > 0
```

### Funções principais
| Função | Descrição |
|---|---|
| `renderEventos()` | Render completo da aba; chama `renderEventosList()` |
| `renderEventosList()` | Constrói acordeão ano→mês com `_allEventos` filtrado |
| `abrirFormEvento(id)` | Abre formulário no `evFormArea`; `id=null` → novo, `id=uuid` → editar |
| `fecharFormEvento()` | Limpa `evFormArea` |
| `salvarEvento()` | POST (novo) ou PATCH (editar); atualiza `_allEventos` em memória |
| `inativarEvento(id)` | PATCH `ativo=false` + `inativado_em/por` |
| `reativarEvento(id)` | PATCH `ativo=true` + `inativado_em/por=null` |
| `toggleEvAno(key)` | Expande/recolhe bloco de ano |
| `toggleEvMes(key)` | Expande/recolhe bloco de mês |
| `toggleEvTiposCard()` | Expande/recolhe card de Tipos de Evento |
| `_evCardHtml(ev,canEdit,hoje)` | HTML de um card de evento; recebe `hoje` para badge "Em andamento" |
| `_eventoCobreComp(ev,comp)` | Retorna true se evento cobre a competência YYYY-MM |
| `_evAbrangBadge(ev)` | Badge de abrangência (Global/Empresa/Setor) |
| `_fmtDateRange(ini,fim)` | Formata dd/mm/aaaa ou dd/mm/aaaa até dd/mm/aaaa |

---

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
- Matching: `empresa_registro === pe.nome_simplificado && matricula === String(parseInt(mat, 10))`
- Status: `vinculado` (ativo), `inativo` (desligado), `nao_encontrado`, `ambiguo`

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
| `toggleHistYear(id)` | Expande/recolhe bloco de ano (todos fechados por padrão) |
| `toggleHistAcc(id)` | Expande/recolhe item de mês |

### Visual premium (redesign dez/2026, commits 28fbd8c→35d9d37) ✅ em produção

**Modal:** `max-width:860px`, `border-radius:16px`. Drawer body `padding:0`.

**Header** (`.hist-header`):
- Fundo: `linear-gradient(160deg,#EBF0FB 0%,#DBEAFE 100%)`, `border-bottom:1px solid #c7d7f5`
- Foto/avatar 72px, borda branca 3px, sombra suave
- Layout `space-between`: coluna esquerda (foto+nome/cargo), coluna direita (filtros Por Ano / Ano / Comparar)
- Cargo: ícone SVG de briefcase antes do texto (`stroke="#64748B"`)
- Botão fechar: círculo `rgba(255,255,255,0.7)`, `top:14px right:14px`

**KPI cards** (`.hist-kpi-strip` grid `repeat(3,1fr)`):
- Layout interno: `flex-direction:row`, ícone à esquerda, texto à direita
- Fundo colorido por card:
  - Total Horas: `.hist-kpi-card-blue` → `linear-gradient(135deg,#EFF6FF,#DBEAFE)`
  - Total Valor: `.hist-kpi-card-green` → `linear-gradient(135deg,#F0FDF4,#DCFCE7)`
  - Mês de Pico: `.hist-kpi-card-amber` → `linear-gradient(135deg,#FFF7ED,#FEF3C7)`
- Ícone: círculo 44px, cores `#BFDBFE`/`#BBF7D0`/`#FDE68A`
- Label: `font-size:11px; font-weight:600; text-transform:uppercase; letter-spacing:0.04em; color:#64748B`
- Número: `.hist-kpi-h` `font-size:22px; font-weight:700`
- Subtexto: `.hist-kpi-sub` `font-size:11px`

**Tipos de HE** (`.hist-tipos-row`): prefixo `"Tipos de HE:"` antes das bolinhas coloridas

**Gráfico SVG** (função `_histChartHtml`):
- Dimensões: `LBL_VAL_H=20`, `BAR_H=100`, `MES_H=16`, `H=136`
- Barras: `fill="#60A5FA"`, pico `fill="#2563EB"`, `rx="4"`
- Horas DENTRO das barras: `fill="#fff"`, `font-weight:600`, `y = yBarBot - 6`, só se `bh >= 18`
- Valor R$ SÓ NA BARRA DO PICO: `fill="#059669"`, `y = LBL_VAL_H - 5`
- Linha de valor: `lineY = LBL_VAL_H + (BAR_H - barHeight)` — segue topo exato de cada barra
- Pontos da linha: `r=3`, `fill="#fff"`, `stroke="#1E40AF"`, `stroke-width:1.8`
- Meses abaixo: `fill="#94A3B8"`, `font-size:10`
- Título "Evolução Mensal" com ícone SVG de barras crescentes; legenda à direita

**Accordion Lançamentos:**
- Título com ícone de documento; resumo do período à direita
- Bloco de ano: `.hist-year-block`, cabeçalho `.hist-year-btn`, fundo `var(--bg)`
- Linhas de mês: nome por extenso SEM o ano (ex: "Dezembro", não "Dez 2025")
- Indentação `padding-left:28px` nas linhas de mês
- Badge de empresa/unidade: pill cinza `background:#F1F5F9; border-radius:4px; padding:2px 6px`

**Footer fixo** (`#drawerFooterHist`, fora do `drawerBody`):
- Info "ⓘ Dados referentes às importações de Horas Extras" à esquerda
- Botão "Exportar Relatório" (outline) + botão "Fechar" (azul `#1849A9`) à direita
- `display:flex` ativado em `abrirHistoricoColab`, ocultado em `fecharDrawer`

**Fundo do conteúdo:** `background:#F8FAFF` no div interno de padding

### Classes CSS principais
```
.hist-header, .hist-header-close, .hist-header-top, .hist-header-foto, .hist-header-avatar
.hist-header-nome, .hist-header-sub, .hist-header-filters, .hist-fsel
.hist-kpi-strip, .hist-kpi-card, .hist-kpi-card-blue/green/amber
.hist-kpi-icon, .hist-kpi-icon-blue/green/amber, .hist-kpi-text, .hist-kpi-h, .hist-kpi-label, .hist-kpi-sub
.hist-tipos-row, .hist-chart-wrap, .hist-chart-legenda, .hist-chart-leg-item
.hist-year-block, .hist-year-btn, .hist-year-body, .hist-year-block.open .hist-year-body
.hist-acc-row, .hist-acc-btn, .hist-acc-chevron, .hist-acc-body
```

### Regras permanentes
- Perfil `_userPerfil` controla visibilidade de valores monetários (gestor vê horas, não R$)
- DSR não aparece nos cards de tipo HE — campo separado `dsr_quant`/`dsr_valor`
- Não criar tabela ou RPC no banco para esta feature
- Rótulo R$ só no pico; horas dentro das barras (branco); linha segue topo das barras
- Mês por extenso sem o ano nas linhas do accordion
