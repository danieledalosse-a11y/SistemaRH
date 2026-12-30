---
name: admissao
description: Especialista no módulo de Admissão Online do SistemaRH Revest. Use este skill quando for implementar, depurar ou documentar qualquer coisa em admissao-online.html (formulário do candidato) ou modulos/admissao/index.html (painel RH de admissão). Também cobre modulos/cadastro/index.html quando a mudança envolve campos que vêm da ficha de admissão.
---

# Skill: Módulo Admissão Online — SistemaRH Revest

## Contexto do projeto

Sistema RH da Revest do Brasil. Stack: HTML + CSS + JS puro, sem framework.
Backend: Supabase REST API (`https://rujtbxwssiofiialnbbg.supabase.co`).

Três arquivos principais:
- `C:\Users\reves\SistemaRH\admissao-online.html` — formulário do candidato (público, acesso por link com token)
- `C:\Users\reves\SistemaRH\modulos\admissao\index.html` — painel interno do RH (revisão e efetivação)
- `C:\Users\reves\SistemaRH\modulos\cadastro\index.html` — cadastro do colaborador (recebe dados após efetivação)

## Regras obrigatórias

1. **Nunca separar CSS ou JS em arquivos externos** — tudo permanece inline no HTML.
2. **NUNCA usar a chave secreta do Supabase no browser** — apenas `SB_KEY` (publishable) no HTML.
3. **Sempre apresentar proposta antes de implementar** — aguardar aprovação da usuária.
4. **Nunca abreviar valores** (`R$ 12.500,00`, não `12,5k`).
5. **Todo texto salvo vai em maiúsculas** — `up = s => s ? s.toUpperCase() : s` antes de enviar para Supabase.
6. **`guardModulo('admissao')` obrigatório** — apenas no painel RH (`modulos/admissao/index.html`); o formulário público (`admissao-online.html`) não usa guard; ver [[permissoes]].

## Credenciais (browser — publishable key apenas)

```js
const SB_URL = 'https://rujtbxwssiofiialnbbg.supabase.co';
const SB_KEY = 'sb_publishable_V4jUw9qvHjN9LvncGunqNQ_o_dj0RdH';
```

## Fluxo completo de admissão

```
RH cria convite (painel admissão)
  → candidato recebe link: admissao-online.html?token=UUID
  → preenche 5 steps do formulário
  → faz upload dos documentos no Storage
  → envia ficha (POST admissao_fichas)
  → RH valida no painel
  → clica "Aprovar Ficha"
  → modal confirma candidato + lista workflows que serão criados
  → RH confirma → PATCH convite status='aprovado'
             → POST processos_rh tipo='admissao' (colaborador_id=null, dados_extras.convite_id)
             → POST checklist admissão (17 itens + Alelo se vendedor)
             → se vale_transporte=true: POST processos_rh tipo='vt_alteracao' operacao='inclusao'
             → POST checklist VT inclusão (4 itens)
  → RH clica "Efetivar Contratação"
  → modal auto-preenche dados + gera matrícula
  → RH confirma → POST colaboradores + PATCH convite status='efetivado'
             → vincula colaborador_id nos processos criados na aprovação (filtra por convite_id em dados_extras)
  → colaborador aparece em TODOS os módulos (férias, cadastro, etc.)
```

## Tabelas Supabase (módulo admissão)

### `admissao_convites`
`id, token (UUID), nome, email, cargo, salario, status, empresa_id, criado_em`

Status: `pendente` → `preenchido` → `efetivado`

Convites efetivados permanecem visíveis no painel na aba "Efetivados" (histórico permanente).

### `admissao_fichas`
Campos principais:
- Pessoais: `nome, nascimento, sexo, nacionalidade, naturalidade, estado_naturalidade, rg, rg_orgao, rg_data, cpf`
- Eleitor: `titulo_eleitor, titulo_zona, titulo_secao`
- Trabalho: `ctps_numero, ctps_serie, pis, cnh_numero, cnh_categoria`
- Endereço: `endereco (concatenado), cep, logradouro, numero, complemento, bairro, cidade, uf`
- Contato: `celular, tel_recado, tel_recado_nome, email`
- Família: `nome_pai, nome_mae, estado_civil, data_casamento`
- Cônjuge: `conjuge_nome, conjuge_cpf, conjuge_rg, conjuge_nascimento`
- Filhos/Dependentes: `tem_filhos (bool), qtd_filhos (int), dependentes (JSONB array)`
- Complementares: `escolaridade, cor_raca, vale_transporte, banco, agencia, conta, primeiro_emprego, hobby`
- Docs: `docs (JSONB — paths no Storage)`
- LGPD: `aceite_lgpd (bool), aceite_lgpd_em`

Migrações executadas: 024 (criação), 027 (logradouro/numero/complemento/bairro), 028 (estado_naturalidade), 029 (qtd_filhos)

### `colaboradores`
Tabela master — alimentada na efetivação. Todos os outros módulos leem daqui.
Chave: `matricula` (TEXT, gerada automaticamente com zero-padding)

Campos relevantes para admissão:
- `naturalidade` (TEXT) — cidade de nascimento
- `estado_naturalidade` (TEXT) — UF de nascimento (2 letras, ex: "SP")
- `escolaridade` (TEXT) — grau de formação em Title Case
- `qtd_filhos` (INTEGER, nullable) — quantidade total de filhos (adicionado 2026-08-25)
- `tem_filhos` (BOOL) — possui filhos menores de 6 anos

## Formulário candidato (admissao-online.html)

### Steps e seções

| Step | Seções (cor) |
|---|---|
| 1 | Identificação (azul `sec-id`) + Documentos (roxo `sec-doc`) + Endereço (ciano `sec-end`) + Contato (verde `sec-cont`) |
| 2 | Filiação (âmbar `sec-fam`) + Dependentes (ciano `sec-dep`) |
| 3 | Formação (roxo `sec-comp`) + Dados Bancários (verde `sec-bank`) |
| 4 | Anexos obrigatórios + opcionais |
| 5 | Confirmação + LGPD |

### Campos de endereço (ordem obrigatória)
CEP → logradouro → número → complemento → bairro → cidade → UF
CEP tem autocomplete ViaCEP: preenche logradouro e bairro via API pública

### Cidade e UF de nascimento (campo separado desde 2026-08-25)
- **UF de Nascimento** (`estado_naturalidade`): `<select>` com as 27 UFs
- **Cidade de Nascimento** (`naturalidade`): input texto com autocomplete via API IBGE
  - Só habilita após UF selecionada
  - Ao digitar 3+ letras busca municípios do estado selecionado (`https://servicodados.ibge.gov.br/api/v1/localidades/estados/{UF}/municipios`)
  - Filtra localmente, exibe dropdown com até 8 sugestões
- Antes era um único campo de texto livre ("Ex: São Paulo - SP") — NÃO voltar a esse formato

### Grau de Formação (padronizado em 2026-08-25)
- Campo interno: `escolaridade` (em todos os três arquivos)
- Rótulo visual: **"Grau de Formação"** nas três visões
- Opções (Title Case, igual em todos): `Fundamental Incompleto, Fundamental Completo, Médio Incompleto, Médio Completo, Superior Incompleto, Superior Completo, Pós-graduação, Mestrado, Doutorado`
- Normalização na revisão (modulos/admissao): converte qualquer capitalização para Title Case antes de preencher o select

### Máscaras (funções reutilizáveis)
- CPF: `bindCpfMasks()` — aplica em `#cpf`, `#conjuge_cpf`, `.dep-cpfval`; guarda flag `el._cpfMask`
- Datas: `bindDateMasks()` — texto `DD/MM/AAAA` (sem calendar picker — inviável em mobile para datas antigas); guarda flag `el._dateMask`
- Telefone: `(00) 00000-0000`
- CEP: `00000-000`

**ATENÇÃO:** `bindDateMasks()` e `bindCpfMasks()` devem ser chamados sempre que novos elementos forem inseridos dinamicamente (ex: nova linha de dependente). Os flags `_dateMask` / `_cpfMask` evitam dupla aplicação.

### Filhos e Dependentes
- Seção renomeada: "Possui filhos?" (antes: "Possui dependentes?")
- Campo `qtd_filhos` (number, min 1, max 20) aparece quando "Sim" — informa total de filhos
- Os cards de dependentes (nome, tipo, CPF, nascimento, cidade) são **exclusivos para filhos menores de 6 anos**
- Estrutura de cada dependente: `{ nome, tipo (Filho/Enteado/Outro), cpf (opcional), nascimento (DD/MM/AAAA), cidade_nascimento }`
- Radio "Sim" auto-abre a primeira linha e chama `bindDepEvents()` + masks
- Campos obrigatórios por dependente: nome, tipo, nascimento (CPF é opcional)

### Documentos
**Obrigatórios:** RG (frente apenas — verso removido), CPF, Foto 3x4, Comprovante de residência, CTPS  
**Opcionais:** CNH, Título de eleitor, Comprovante bancário, Certidão dos dependentes (`depOnly: true` — só aparece se `tem_filhos = true`)

### Upload de documentos
```js
// Padrão de URL
`${SB_URL}/storage/v1/object/admissao-docs/${token}/${key}.${ext}`
// Headers obrigatórios
{ Authorization: `Bearer ${SB_KEY}`, 'x-upsert': 'true' }
```
- `x-upsert: true` permite substituir arquivo já enviado
- Usar `SB_KEY` direto como Bearer (token anônimo era instável)
- Candidatos podem tirar foto diretamente pelo celular (input type=file com câmera)

### Conversão para data ISO
`parseDateBR(str)`: converte `DD/MM/AAAA` → `YYYY-MM-DD`; retorna `''` se inválido

## Painel RH (modulos/admissao/index.html)

### Salvar alterações na revisão — `savePanel()` (out/2026)

Botão "Salvar alterações" no rodapé do painel de revisão. Executa PATCH em `admissao_fichas`.

**Helpers de feedback (não alterar):**
- `_painelIrAba(ptab)` — troca a aba ativa do painel (`pessoal`, `familia`, `comp`, `docs`)
- `_painelErro(info, mensagem, ptabDestino)` — exibe mensagem vermelha em negrito no rodapé + navega para a aba do erro automaticamente; desaparece após 6s

**Ordem de validação antes do fetch:**

1. **VT incompleto:** se `vale_transporte === true` e `vt_cartao` ou `vt_passes` estiver vazio → destaca campos em vermelho + mensagem no rodapé + navega para aba `comp`. Campos: `pf_vt_cartao`, `pf_vt_passes`.

2. **Campos críticos em branco:** verifica os 11 campos obrigatórios abaixo. Se algum estiver vazio → borda vermelha nos elementos `pf_<id>` + mensagem listando todos os que faltam + navega para aba do primeiro campo com erro.

| Campo (`fv(id)`) | Label na mensagem | Aba |
|---|---|---|
| `nome` | Nome completo | pessoal |
| `cpf` | CPF | pessoal |
| `rg` | RG | pessoal |
| `nascimento` | Data de nascimento | pessoal |
| `sexo` | Sexo | pessoal |
| `celular` | Celular | pessoal |
| `cidade` | Cidade | pessoal |
| `uf` | UF | pessoal |
| `ctps_numero` | CTPS nº | pessoal |
| `ctps_serie` | CTPS série | pessoal |
| `pis` | PIS/PASEP | pessoal |

3. **Erro de servidor:** mensagem "Não foi possível salvar. Tente novamente ou recarregue a página."
4. **Erro de rede:** mensagem "Erro de conexão. Verifique sua internet e tente novamente."
5. **Sucesso:** mensagem verde "✓ Alterações salvas com sucesso." por 4s.

**Regra:** nunca bloquear campos opcionais (título eleitor, CNH, hobbie, banco). Apenas os 11 listados acima + VT quando marcado.

### Geração de matrícula automática
```js
// Busca top 10 matrículas em desc, extrai parte numérica, max+1, mantém zero-padding
const rows = await sb.GET('colaboradores?select=matricula&order=matricula.desc&limit=10')
// Ex: "0042" → 43 → "0043"
```
Matrícula é editável pelo RH antes de confirmar.

### Aprovar Ficha (cria workflows)

```js
function aprovarFicha(f) {
  // Abre #modalAprovar mostrando candidato + workflows a criar
  // Botão "Aprovar e criar workflows" chama _confirmarAprovar(ficha, temVT)
}

async function _confirmarAprovar(f, temVT) {
  // 1. PATCH admissao_convites status='aprovado'
  // 2. POST processos_rh tipo='admissao' { colaborador_id: null, dados_extras: { convite_id } }
  // 3. POST checklist admissão (17 itens, +Alelo se vendedor)
  // 4. if (temVT): POST processos_rh tipo='vt_alteracao' operacao='inclusao' + 4 itens
}
```

**Regra:** workflows são criados com `colaborador_id=null` e `dados_extras.convite_id=<id>`. O vínculo ocorre na efetivação.

**VT:** só cria workflow de VT se `ficha.vale_transporte === true`.

### Fluxo obrigatório: Aprovar → Efetivar (corrigido 2026-09-09)

**Regra de negócio:** o checklist de admissão deve estar aberto *antes* da efetivação, para que o RH acompanhe os itens de onboarding (criação de usuário, VT, crachá, etc.) antecipadamente.

**Implementação:** convites com `status='aprovado'` exibem dois botões na lista (commit `4bc23c4`):
- **"Ver ficha"** (secundário) — abre o painel para consultar dados e adicionar/substituir documentos, sem alterar o status nem efetivar
- **"Efetivar contratação"** (verde) — também abre o mesmo painel; a efetivação real ocorre apenas ao clicar no botão **dentro** do painel e confirmar no modal

Abrir o painel por qualquer um dos dois botões **nunca efetiva a contratação automaticamente**. A função `efetivarDireto` foi excluída em sessão anterior.

**Antes (errado):** botão "Efetivar" direto na lista pulava aprovação e abria o modal de efetivação sem passar pelo painel.
**Agora (correto):** ambos os botões → painel → RH usa o botão de efetivação dentro do painel.

**Consequência:** sem passar por `_confirmarAprovar`, nenhum processo de admissão é criado. `efetivarDireto` era o único caminho que permitia efetivar sem aprovação prévia.

### Efetivar Contratação

1. `efetivarContratacao(f)`: abre modal com dados pré-preenchidos da ficha
2. `confirmarEfetivar()`:
   - Valida: matrícula, data_admissao, empresa, cargo, tipo_contrato, salario
   - **Valida ano de `data_admissao`:** rejeita valores com ano < 1950 ou > 2099 e exibe erro inline antes de enviar ao Supabase (previne `NaN anos` e drawer inoperante no Cadastro)
   - POST `colaboradores` com TODOS os dados da ficha mapeados
   - PATCH `admissao_convites` → `status = 'efetivado'`
   - Vincula `colaborador_id` nos processos criados na aprovação:
     ```js
     // Busca processos abertos com colaborador_id=null e dados_extras.convite_id correspondente
     // PATCH colaborador_id em cada um
     ```
   - **Copia documentos da ficha para a Pasta Funcional Digital** (ver seção abaixo)
   - Recarrega painel (loadFichas + loadConvites)

## Pasta Funcional Digital

### Conceito
Cada colaborador tem uma pasta permanente de documentos acessível pela aba **Arquivos** no drawer do Cadastro. Armazena o ciclo de vida completo de documentos: admissão, contratos, ASOs, VT, rescisão, etc.

### Tabela `colaborador_documentos`
```sql
id              uuid PK
colaborador_id  bigint FK → colaboradores(id) ON DELETE CASCADE
nome            text NOT NULL
categoria       text CHECK (admissao|contrato|saude|vt|financeiro|rescisao|outros)
url             text NOT NULL   -- URL pública do arquivo
tipo_arquivo    text CHECK (pdf|imagem|outro)
data_documento  date
data_validade   date            -- se preenchida, gera alerta de vencimento
criado_em       timestamptz
criado_por      text
```
Migration: `migrations/030_colaborador_documentos.sql`  
RLS: policies `anon_all` (TO anon) e `authenticated_all` (TO authenticated) — ambas obrigatórias porque o módulo Cadastro usa JWT de usuário autenticado.

### Storage bucket `colaborador-docs`
- Bucket público, RLS policy `anon_all` criada via Supabase UI
- Path de upload: `${colaborador_id}/${categoria}/${timestamp}.${ext}`

### Cópia automática na efetivação
Em `confirmarEfetivar()`, após criar o colaborador:
```js
// DOC_LABELS: mapa key → nome legível (ex: rg_frente → 'RG')
// DOC_CATEGORIA: exceções (exame_admissional→saude, comp_banco→financeiro, cart_vt→vt)
// Itera f.docs (JSONB da ficha), constrói URL pública do bucket admissao-docs
// POST colaborador_documentos com todos os docs encontrados
// Erros são silenciosos (try/catch warn) — nunca bloqueiam a efetivação
```

### UI no Cadastro (`modulos/cadastro/index.html`)
- Aba **Arquivos** na drawer (8ª aba, antes de Histórico)
- Documentos agrupados por categoria em acordeão colapsável (fechado por padrão)
- Cabeçalho de cada categoria mostra: dot colorido, nome, contagem, ponto laranja se há vencimento próximo
- Funções JS: `loadDocsPasta(colabId)`, `renderDocsPasta()`, `togglePastaCat(id,btn)`, `abrirDocPasta()`, `deleteDocPasta()`, `abrirFormPasta()`, `fecharFormPasta()`, `salvarDocPasta()`
- Badge laranja na aba se algum documento vence em ≤ 30 dias

### Migração retroativa
Script Python `migrar_docs_admissao.py` (no scratchpad da sessão):
- Busca convites com `status='efetivado'` → fichas → colaboradores (match por CPF)
- Insere em `colaborador_documentos` pulando duplicatas por `(colaborador_id, nome)`
- Usado 1× em 2026-08-26 para migrar 73 docs de 9 colaboradores já efetivados antes do deploy

## Deploy

GitHub Pages — branch `main`:
`https://danieledalosse-a11y.github.io/SistemaRH`

Deploy automático após push (2–3 min). Para testar localmente usar Live Server ou similar.

## Ficha de Registro — "Gerar PDF" (out/2026)

Botão **Gerar PDF** disponível no painel de revisão da ficha. Gera a ficha de registro impressa via `window.print()` em uma nova janela.

### Composição dos campos na Ficha de Registro (linha ~2421)

```js
// Nacionalidade / Naturalidade
[f.nacionalidade, [f.naturalidade, f.estado_naturalidade].filter(Boolean).join(' / ')].filter(Boolean).join(' — ')
// Resultado: "BRASILEIRA — PARANAVAÍ / PR"
```

**Regra:** `estado_naturalidade` deve estar salvo no banco para aparecer. Se o campo estiver nulo (ficha antiga), só a cidade aparece. O RH precisa abrir o painel, confirmar que PR está selecionado e clicar "Salvar alterações" antes de gerar o PDF.

**Fix aplicado (out/2026):** antes, `estado_naturalidade` era ignorado no PDF — apenas `f.naturalidade` (cidade) entrava na composição. Corrigido para incluir a UF após a cidade separada por ` / `.

## Aba Anexos — Rotação de documentos (out/2026, commits 4f4c5d4, 816501c, 9888e2f)

### Arquitetura

Documentos enviados pelo candidato podem estar em orientação errada (deitados). O RH pode girar cada imagem na aba Anexos antes de efetivar.

**Persistência:** rotação salva em `admissao_fichas.docs` JSONB como campos `_rot_<key>` (ex: `_rot_rg_frente: 270`). **Nunca** reescreve o arquivo original no Storage.

**In-memory:** `_docRotations` — objeto global `{ "${fichaId}_${key}": degrees }`. Inicializado vazio; restaurado de `docs._rot_*` ao abrir `renderPanelDocs`.

**Variável de autenticação:** usar sempre `SB_HEADERS` (contém o `access_token` do usuário logado, montado em login). Nunca usar `HDR` — essa variável não existe neste módulo.

### Funções principais

| Função | Descrição |
|---|---|
| `rotateDoc(fichaId, key, delta)` | Abre modal de preview com rotação aplicada via CSS |
| `_adjustRotPreview(delta)` | Ajusta ±90° no preview sem confirmar |
| `_confirmRotPreview()` (async) | Confirma: salva em `_docRotations`, chama `renderPanelDocs`, faz PATCH no banco |
| `viewDocRotated(url, rot, label)` | Abre lightbox interno com `transform:rotate()` aplicado |
| `closeLightbox()` | Fecha o lightbox |
| `renderPanelDocs(f)` | Restaura `_docRotations` de `docs._rot_*` no início (linhas ~1616-1622) |

### Lightbox (commit 9888e2f)

HTML: `#imgLightbox` com `#imgLightboxImg` e `#imgLightboxLabel`. Inserido antes do Slide-in Panel Revisão.

**Regra de ordem no DOM (commit `e6d13af`):** todos os modais (`modalPDF`, `modalEfetivar`, `modalAprovar`, `modalCancelamento`) devem ficar **depois** do `#panelOverlay` no HTML. O `panel-overlay` tem `position:fixed; z-index:300` e cria contexto de empilhamento próprio — modais declarados antes dele ficam atrás mesmo com `z-index:500`. Mover para depois do painel + `z-index:500` nos modais garante que apareçam na frente corretamente.

**Imagens:** botão "Ver" chama `viewDocRotated(url, rot, label)` — aplica rotação via CSS. Para 90°/270°, dimensões são trocadas para evitar corte.

**PDFs:** continuam abrindo em `<a href target="_blank">` — não passam pelo lightbox.

### Geração do PDF da ficha

`gerarPDFFicha` (linha ~2175) já aplica `_docRotations` a cada documento via `rotateImageB64(b64, rot)` — independente do lightbox.

### PATCH no banco

```js
const patchDocs = Object.assign({}, currentFicha.docs || {}, { [`_rot_${key}`]: rotation || null });
await fetch(`${SB_URL}/rest/v1/admissao_fichas?id=eq.${fichaId}`, {
  method: 'PATCH',
  headers: { ...SB_HEADERS, Prefer: 'return=representation' },
  body: JSON.stringify({ docs: patchDocs })
});
```

---

## Integração: campos preservados na efetivação (fix nov/2026)

### CNH Categoria (`cnh_categoria`)

**Problema corrigido:** o painel de revisão usava `fiSel('cnh_categoria', ...)` — um `<select>` com opções fixas (A, B, AB, C, D, E). Quando o candidato preenchia um valor que não correspondia exatamente às opções (ex: "b", "ab"), o SELECT ficava em branco e o save sobrescrevia o banco com `null`.

**Fix aplicado:**
1. Painel de revisão: substituído `fiSel()` por `fi()` (input texto livre) — o valor do candidato sempre aparece e pode ser editado pelo RH sem risco de perda.
2. Save (`savePanel()`): `cnh_categoria: fv('cnh_categoria') || currentFicha.cnh_categoria || null` — fallback para o valor original da ficha se o campo estiver em branco no painel.

**Regra crítica:** campos preenchidos pelo candidato no formulário online **DEVEM** usar `fi()` no painel de revisão, **NUNCA** `fiSel()`. Um SELECT com opções fixas silenciosamente descarta valores que não batem exatamente.

### Possui filhos / Quantidade de filhos (`tem_filhos`, `qtd_filhos`)

**Problema corrigido:** o toggle "Possui filhos?" era inicializado com `deps.length` (comprimento do array de dependentes cadastrados pelo RH no painel). Se o candidato declarou "Sim" mas o RH não adicionou dependentes individuais, o toggle ficava em "Não" e o save gravava `tem_filhos: false`, apagando o dado original.

**Fix aplicado:**
1. Inicialização do toggle: `(deps.length || f.tem_filhos) ? ...` — o toggle já aparece ativo quando o candidato declarou filhos, mesmo sem dependentes cadastrados no painel.
2. Save (`savePanel()`): `tem_filhos: getPanelDeps().length > 0 || currentFicha.tem_filhos || false` — preserva o valor original quando o RH não adicionou dependentes pelo painel.
3. `qtd_filhos` é pré-preenchido com `f.qtd_filhos` no input `panel-qtd-filhos` — preservado automaticamente.

### Regra geral para campos da ficha de admissão

Quando um campo existe tanto na ficha online quanto no painel de revisão:
- **No painel:** sempre `fi()` (nunca `fiSel()`) para campos de texto livre preenchidos pelo candidato.
- **No save:** sempre fallback `|| currentFicha.campoOriginal || null` para evitar que interação do RH com o painel sobrescreva o dado do candidato com vazio.

## Pendências conhecidas

- Notificação por email ao candidato quando convite é criado

## 30/12/2026 — Guard de overlay + aprovação salva ajustes do painel
- **Overlay guard** (`_sbOvMdEl`, mesmo padrão do commit dfcab2a de 07/12, que tinha deixado a Admissão de fora): `panelOverlay` e `imgLightbox` só fecham se o mousedown também foi no backdrop (não fecham ao selecionar texto e soltar o mouse fora). Aplicado também em `uniformes/index.html` e nas janelas da Home (`index.html`).
- **`_pfDirty`**: listeners de input/change marcam ajuste em qualquer campo dentro de `#panelOverlay` (exceto file). Zera ao abrir o painel e após `savePanel()` com sucesso. `aprovarFicha` agora é async: se `_pfDirty`, chama `savePanel()` antes; se a validação falhar, não abre o modal de aprovação. Sem ajustes = comportamento original.
- **Hobby**: investigado (caso William 30/12) — não é bug; campo opcional deixado em branco (mesma etapa salvou formação/cor). 38 de 41 fichas têm hobby. Dani decidiu manter opcional.

## 30/12/2026 — checklist único
- `_confirmarAprovar` usa `../processos/checklist-admissao.json` (fonte única com o Workflow; Alelo sempre presente, "Não utiliza" quando não aplicável). Lista interna só como reserva.
