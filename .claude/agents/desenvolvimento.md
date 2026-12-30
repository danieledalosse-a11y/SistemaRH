---
name: desenvolvimento
description: Especialista no módulo Desenvolvimento & Performance do SistemaRH Revest. Use este skill quando for implementar, depurar ou documentar qualquer coisa em modulos/desenvolvimento/index.html ou nas migrations dp_* do Supabase.
---

# Skill: Módulo Desenvolvimento & Performance — SistemaRH Revest

## Contexto do projeto

Sistema RH da Revest do Brasil Acabamentos Ltda (varejo, Lucro Real).
Stack: HTML + CSS + JS puro, sem framework. Backend: Supabase REST API.
Arquivo principal: `C:\Users\reves\SistemaRH\modulos\desenvolvimento\index.html` (~11.071 linhas, tudo inline).

## Regras obrigatórias

1. **Nunca separar CSS ou JS em arquivos externos** — tudo permanece inline no index.html.
2. **Nunca usar a chave secreta do Supabase no browser** — chave publicável apenas.
3. **Sempre apresentar proposta antes de implementar** — aguardar aprovação da usuária.
4. **Nunca abreviar valores** (`R$ 12.500,00`, não `12,5k`).
5. **`guardModulo('desenvolvimento')` obrigatório** — chamado na primeira linha de `initAuth()`; ver [[permissoes]].
6. **Não tocar nas abas legadas** (Colaboradores, Ciclos de Avaliação) — usam tabelas dev_* que ainda coexistem com as dp_*. Só alterar com aprovação explícita.
7. **Imutabilidade de versões e escalas publicadas é garantia do banco** — o front deve verificar `em_uso` e desabilitar campos, mas o trigger do banco é a proteção real. Tratar erros HTTP 4xx com mensagem clara ao usuário.
8. **Não misturar dados financeiros com valor_numerico da escala** — `valor_numerico` serve para cálculo/comparação; valores financeiros ficam em `dp_regras_financeiras`.
9. **verde/laranja/amarelo (melhorou/piorou/manteve/sem_comparacao) são calculados na camada de apresentação** — nunca armazenar no banco.
10. **Legibilidade mínima 11px** para qualquer texto informativo; usar tokens `--text-sec/#4B5565` e `--text-ter/#6C7589`.
11. **Biblioteca de Critérios usa `dp_criterios` exclusivamente** — `dev_competencias` é legado preservado para referência histórica, nunca exibida na UI.
12. **`renderModelos()` deve ser chamado APÓS o `await Promise.all` no `init()`** — nunca encadeado dentro de `.then()` dentro do Promise.all. Encadear como `.then()` interno cria ponto de falha sem fallback: se o inner chain não executar, o spinner fica eterno. Posição correta: `populateSetorFilter(); renderColabList(); renderModelos();` após o `await`.
13. **Abas Colaboradores · legado e Avaliações · legado foram removidas da UI** (commit `12a046e`) — elementos `#cicloSelect`, `#cicloBadge`, `#colabList`, `#searchInput`, `#filterStatus`, `#filterSetor` não existem mais no DOM. As funções `populateCicloSelect`, `onCicloChange`, `populateSetorFilter`, `renderColabList` têm null guards. As tabelas `dev_ciclos`, `dev_avaliacoes`, `dev_colaboradores` e o JS legado permanecem intactos.
14. **`dev_historico.colaborador_id` é o identificador único** (migration 142-a, out/2026) — `matricula_colaborador` pode se repetir entre empresas/setores; `colaborador_id integer FK colaboradores.id` é a chave real. Toda gravação nova inclui `colaborador_id` quando a coluna existe (detectado via probe `_trDetectColaboradorIdExists()`). Toda consulta prioriza `colaborador_id=eq.X`; matrícula só como fallback para registros legados NULL com matrícula única. Nunca filtrar por matrícula em colaboradores com matrícula ambígua — retorna `[]` para evitar contaminação.
15. **`_trHistoricoMap` é indexado por `colaborador_id`, nunca por `matricula_colaborador`** (commit `75b2e29`, out/2026) — o mapa é construído em `renderTrajetoria` a partir de `dev_historico?select=colaborador_id,...`; registros com `colaborador_id = NULL` são ignorados (`if (!r.colaborador_id) return`), sem fallback por matrícula. `trRenderLista` usa `c.id` para lookup; KPI do gestor usa `c.id`/`r.colaborador_id`. Nunca reverter para matrícula como chave do mapa — isso recria a contaminação que esta regra preveniu.
16. **Trajetória — timeline suporta edição e exclusão de registros manuais** (commits `d6c14a1`, `75c00bf`) — ícone lápis abre textarea inline pré-preenchido (`trEditarFeedback` → PATCH `descricao`); ícone lixeira abre `pdiConfirmModal` antes de deletar (`trExcluirFeedback`). Ambos visíveis apenas para `tipo IN (feedback_positivo, ponto_melhoria, anotacao)`, respeitando as mesmas regras de permissão. Registros de avaliação (`avaliacao_concluida`) não têm edição — dados vêm do fluxo Ajuste na aba Avaliações. Sempre usar `pdiConfirmModal` para confirmar exclusões — nunca `confirm()` nativo nem confirmação inline.
17. **Trajetória — avatar usa `foto_url` com fallback para iniciais** (commit `f6100a1`) — tanto em `trRenderLista` quanto em `trAbrirPerfil`, o avatar é `<img src="${foto_url}">` quando disponível; fallback para `<div class="colab-av" style="background:${cor}">${iniciais}</div>`. `foto_url` já vem em `_colaboradores` (campo incluído no select de `loadColaboradores`). Nunca omitir `foto_url` do select de colaboradores.
18. **Toast `#toast` tem `z-index: 10001`** (commit `a33252e`) — acima de todos os modais do módulo (o mais alto usa `10000`). Nunca reduzir esse valor; qualquer novo modal deve usar z-index ≤ 10000.
17. **`.aval-obs-expanded` expande no fluxo flex, sem posicionamento absoluto** (commit `bab3be1`) — a regra CSS correta é `height:auto; min-height:80px; max-height:160px; overflow:auto; resize:vertical; align-self:flex-start; box-shadow:…; border-color:var(--accent)`. Nunca adicionar `position/right/top/z-index`: causam desalinhamento da coluna de observação e cobertura dos botões Sim/Não. `dpAvalObsBlur` remove a classe e reseta `el.style.height` para recolher.

---

## Diretriz arquitetural permanente — Motor genérico

**Antes de implementar qualquer etapa, responder internamente:**
> "Estou criando uma solução parametrizável e reutilizável para diferentes modelos, ou estou criando uma regra para fazer o caso atual funcionar?"

Se for a segunda opção, parar e ajustar a abordagem.

### Requisitos inegociáveis

- RH cria e configura modelos de avaliação **sem alterar código** — tudo via tabelas dp_* e param_*
- Motor suporta: Sim/Não, escalas numéricas, pesos, conceitos, texto — com ou sem conversão financeira
- Nenhuma string de negócio (nome de setor, cargo, modelo) como condição no código
- Conversão financeira é **opcional por modelo** — motor funciona sem ela
- Gestores vinculados às equipes via `colaboradores.gestor` — reutilizar, não duplicar
- Visões RH / Gestor / Diretoria usam a mesma estrutura dp_*, mudam apenas escopo e permissão
- Relatórios nascem da estrutura genérica — não de lógica avulsa
- **Complexidade no motor; simplicidade para o RH operar**

### Parametrizações canônicas — sempre reutilizar

| O que | Fonte oficial | Nunca |
|---|---|---|
| Setores | `param_setor.descricao` (remove prefixo `"2148 - "` para exibição e busca) | Hardcodar nome de setor |
| Cargos | `param_cargo` | Hardcodar cargo |
| Gestores/equipes | `param_gestor.apelido → colaboradores.gestor ilike apelido` (mesma cadeia do Férias) | Criar escopo paralelo; usar `colaboradores.gestor` diretamente sem passar por `param_gestor` |
| Tipos de avaliador | `dp_tipos_avaliador` | ENUM no código |
| Tipos de cálculo | `dp_tipos_calculo_config` | `if tipo === 'soma'` espalhado |

### Quando surgir lacuna

- **Lacuna arquitetural real:** sinalizar com impacto + proposta objetiva, aguardar aprovação
- **Questão de parametrização/cadastro:** resolver com estrutura existente, sem interromper

---

## Arquitetura: Motor D&P V1

### Visão geral do fluxo

```
Biblioteca (dp_criterios, dp_escalas)
        ↓  [adotar: na_biblioteca=true]
Modelo (dp_modelos)
        ↓
Versão (dp_versoes) — define tipo_calculo, critérios, escalas, blocos, tabela_conceito
        ↓   [publicar: em_uso=true → imutável + snapshot de nomes]
Ciclo (dp_ciclos) — referencia versão publicada, define tipo_avaliador e elegibilidade
        ↓
Participantes (dp_ciclo_participantes) — snapshot do colaborador
        ↓
Avaliações (dp_avaliacoes) — por tipo_avaliador_id
        ↓
Respostas (dp_respostas) — por critério
        ↓
Resultado (dp_resultados) — nota final calculada
        ↓   [histórico comparável por mesmo modelo+critério+escala+tipo_resposta]
dp_historico_eventos
```

### Regra de imutabilidade

| O que | Quando | Comportamento |
|---|---|---|
| `dp_versao_criterios` e `dp_versao_blocos` | versao.em_uso = true | INSERT/UPDATE/DELETE bloqueados (trigger) |
| `dp_escala_opcoes` | escala referenciada por versão publicada | INSERT/UPDATE/DELETE bloqueados (trigger) |
| `dp_escalas` | idem | DELETE bloqueado |
| `dp_faixas_conceito` | tabela_conceito referenciada por versão publicada | INSERT/UPDATE/DELETE bloqueados (trigger) |
| `dp_tabelas_conceito` | idem | DELETE bloqueado |

**No front:** verificar `v.em_uso` e aplicar `disabled` nos campos. Tratar erro HTTP 4xx do banco com `toast('Mensagem do banco.', true)`.

### Regra de comparabilidade histórica

`dp_fn_historico_criterio` retorna `{comparavel: false}` quando não encontra avaliação anterior **do mesmo**:
- `modelo_id`, `criterio_id`, `escala_id`, `tipo_resposta`, status `IN ('concluida', 'publicada')`

> **Armadilha (migration 143, nov/2026):** o filtro original era `a.status = 'publicada'` — ciclos encerrados sem publicação formal nunca apareciam como histórico. Corrigido para `IN ('concluida', 'publicada')`. Outro bug na mesma migration: `dp_fn_historico_criterio_batch` declarava `p_colaborador_id bigint` mas a função interna espera `integer` — PostgreSQL com parâmetros nomeados (`=>`) não faz cast implícito, causando erro 42883 silencioso. Corrigido alinhando para `integer` e removendo a sobrecarga `bigint` com `DROP FUNCTION`.

> **Armadilha (migration 144, nov/2026):** funções plpgsql `SECURITY INVOKER` com JOINs multi-tabela no contexto do Gestor disparam avaliação simultânea de todas as políticas RLS no plano de execução — incluindo dependências cruzadas entre tabelas. A recursão estrutural `dp_ciclos → dp_ciclo_participantes → dp_ciclos` (via `auth_avaliador_ciclo_ids`) que a migration 117 resolveu para acesso direto à API **não está resolvida** dentro de plpgsql SECURITY INVOKER. **Regra:** qualquer nova função plpgsql que faça JOIN em múltiplas tabelas com RLS do Gestor deve ser `SECURITY DEFINER` com verificação de acesso inline usando `auth_perfil()` + `auth_gestor_equipe_ids()`. `DROP + CREATE` é necessário porque `CREATE OR REPLACE` não muda a cláusula SECURITY.

**Campos retornados (pós-migration 115):**
`comparavel`, `ciclo_nome`, `ciclo_encerrado_em`, `escala_opcao_label`, `escala_opcao_valor`, `valor_numerico_livre`, `meta`, `realizado`, `conceito_selecionado`, `resposta_texto` *(novo — Sim/Não para binários)*, `nota_final`, `conceito_resultado`

---

## Tabelas: Motor D&P (dp_*)

### `dp_criterios` — biblioteca de critérios
```
id                 UUID PK
nome               TEXT NOT NULL
tipo               dp_tipo_criterio ('tecnico'|'comportamental'|'resultado'|'outros')
area               TEXT nullable — área de aplicação (valor texto, ex: "Compras")
descricao          TEXT nullable — "O que será avaliado?"
referencia         TEXT nullable — "Resultado esperado" (referência conceitual para o avaliador)
ativo              BOOLEAN DEFAULT true
na_biblioteca      BOOLEAN DEFAULT false — true = adotado pela Revest; false = sugestão do catálogo
dev_competencias_id BIGINT nullable — FK legada para dev_competencias (não dropar)
criado_em          TIMESTAMPTZ
```

**Estados possíveis de um critério:**
| `dev_competencias_id` | `na_biblioteca` | Estado na UI |
|---|---|---|
| IS NOT NULL | false | Catálogo de sugestões — não adotado |
| IS NOT NULL | true | Sugestão adotada pela Revest |
| IS NULL | true | Critério criado pela Revest |

**Regras de UI:**
- **Minha Biblioteca**: exibe apenas `na_biblioteca = true`
- **Catálogo de Sugestões**: exibe apenas `dev_competencias_id IS NOT NULL`
- **Picker de modelos**: exibe apenas `na_biblioteca = true AND ativo = true`
- "Adicionar à minha biblioteca" = PATCH `{ na_biblioteca: true }` — sem duplicar registro
- Novos critérios criados pelo RH entram com `na_biblioteca: true` no POST
- `descricao` = "O que será avaliado?"; `referencia` = "Resultado esperado" (opcional)

**Proteção de edição (front):**
- Critério em versão publicada (`_dpCriteriosEmUso`): só Duplicar e Ativar/Desativar — sem Editar
- `criterio_nome_snapshot` em `dp_versao_criterios` preserva o nome no momento da publicação

### `dp_escalas` / `dp_escala_opcoes`
```
dp_escalas: id UUID PK, nome TEXT, descricao TEXT, ativo BOOLEAN, criado_em
dp_escala_opcoes: id UUID PK, escala_id FK, rotulo TEXT, valor_numerico NUMERIC, ordem INTEGER
```
- `valor_numerico` é para cálculo/comparação, nunca financeiro
- Imutáveis quando referenciadas por versão publicada (triggers)

### `dp_tipos_avaliador` — substitui ENUM dp_tipo_avaliador (migration 067)
```
id UUID PK, codigo TEXT UNIQUE, label TEXT, descricao TEXT, ativo BOOLEAN, ordem SMALLINT
```
Valores iniciais: `gestor_direto`, `autoavaliacao`, `rh`, `especifico`

### `dp_tipos_calculo_config` — metadados de UI para tipos de cálculo (migration 067)
```
codigo TEXT PK (= valor do ENUM dp_tipo_calculo), label TEXT, descricao TEXT, ativo BOOLEAN, ordem SMALLINT
```
Valores: `media`, `media_ponderada`, `soma`, `percentual_atingimento`, `qualitativo`

### `dp_tabelas_conceito` / `dp_faixas_conceito` — conversão nota→conceito (migration 067)
```
dp_tabelas_conceito: id UUID PK, nome TEXT, descricao TEXT, ativo BOOLEAN, criado_em
dp_faixas_conceito:  id UUID PK, tabela_id FK, nota_min NUMERIC, nota_max NUMERIC,
                     conceito TEXT, descricao TEXT, cor TEXT, ordem SMALLINT
```
- Substituem `faixas_conceito JSONB` que foi removido de `dp_versoes`
- Imutáveis quando tabela referenciada por versão publicada (triggers)

### `dp_modelos` — modelos de avaliação
```
id UUID PK, nome TEXT, descricao TEXT, ativo BOOLEAN, criado_por UUID, criado_em
```

### `dp_versoes` — versões de um modelo
```
id UUID PK
modelo_id UUID REFERENCES dp_modelos
versao TEXT DEFAULT 'v1'
em_uso BOOLEAN DEFAULT false          — true = publicada, imutável
tipo_calculo dp_tipo_calculo NOT NULL DEFAULT 'soma'
tipo_avaliador_id UUID REFERENCES dp_tipos_avaliador  — substituiu coluna ENUM
converte_para_conceito BOOLEAN DEFAULT false
tabela_conceito_id UUID REFERENCES dp_tabelas_conceito — substituiu faixas_conceito JSONB
publicado_em TIMESTAMPTZ, publicado_por UUID, criado_em
```

### `dp_versao_blocos` — blocos organizacionais (opcional)
```
id UUID PK, versao_id FK, nome TEXT, descricao TEXT, ordem INTEGER
```
Bloqueado quando versao.em_uso = true.

### `dp_versao_criterios` — critérios configurados em uma versão
```
id UUID PK
versao_id UUID REFERENCES dp_versoes
criterio_id UUID REFERENCES dp_criterios
bloco_id UUID REFERENCES dp_versao_blocos (nullable)
tipo_resposta dp_tipo_resposta NOT NULL
escala_id UUID REFERENCES dp_escalas (nullable)
criterio_nome_snapshot TEXT   — nome do critério no momento da publicação (snapshot)
peso NUMERIC
obrigatorio BOOLEAN DEFAULT true
contribui_calculo BOOLEAN DEFAULT true
obs_obrigatoria BOOLEAN DEFAULT false
ordem INTEGER DEFAULT 1
nota_min NUMERIC (nullable)  — orientação visual: valor mínimo de referência (migration 114)
nota_max NUMERIC (nullable)  — orientação visual: valor máximo de referência (migration 114)
valor_se_sim NUMERIC (nullable) — bônus monetário quando resposta = "sim" (binário; migration 114)
valor_se_nao NUMERIC DEFAULT 0  — bônus monetário quando resposta = "não" (binário; migration 114)
UNIQUE(versao_id, criterio_id)
CONSTRAINT escala_obrigatoria CHECK (tipo_resposta != 'escala' OR escala_id IS NOT NULL)
```
- `criterio_nome_snapshot` populado pelo trigger `trg_versao_snapshot_criterios` ao publicar
- Bloqueado quando versao.em_uso = true (trigger)
- `escala_obrigatoria` exige `escala_id` apenas para `tipo_resposta='escala'` — binário não precisa (migration 114)
- `nota_min`/`nota_max` são orientação visual (borda laranja + toast não-bloqueante), sem bloquear salvamento
- `valor_se_sim`/`valor_se_nao` + `tipo_resposta='binario'` → critério produz `resultado_bonus`, não `nota_final`

### `dp_ciclos` — ciclos de avaliação
```
id UUID PK
versao_id UUID REFERENCES dp_versoes
nome TEXT NOT NULL
status dp_status_ciclo DEFAULT 'rascunho'
tipo_avaliador_id UUID REFERENCES dp_tipos_avaliador  — migrado de ENUM
tipo_elegibilidade dp_tipo_elegibilidade DEFAULT 'todos'  — movido de dp_versoes
elegibilidade_ids UUID[]   — movido de dp_versoes
avaliador_id UUID REFERENCES auth.users(id)  — migration 116: gestor designado como avaliador responsável
data_inicio DATE, data_fim DATE
prazo_avaliacao DATE nullable  — prazo para os gestores concluírem avaliações (≠ data_fim); opcional
aberto_por UUID, aberto_em, encerrado_em, criado_em
```

**`prazo_avaliacao`** é o prazo que o RH define para gestores concluírem avaliações. Difere de `data_fim` (fim do período avaliado). Campo opcional — ciclos sem prazo não exibem alerta. Migration: `ALTER TABLE dp_ciclos ADD COLUMN IF NOT EXISTS prazo_avaliacao DATE` (executada em produção 2026-10-15).

### `dp_ciclo_participantes`
```
id UUID PK, ciclo_id FK, colaborador_id INTEGER REFERENCES colaboradores(id),
snapshot JSONB NOT NULL  — {nome, matricula, empresa, setor, cargo, unidade, em_experiencia, data_admissao}
adicionado_em, UNIQUE(ciclo_id, colaborador_id)
```
`colaboradores.id` é INTEGER, não UUID — nunca declarar FK como UUID.

`em_experiencia` (boolean) gravado no snapshot desde commit f49e176 — exibe destaque mesmo após recarregar ciclo.
`data_admissao` (string `'YYYY-MM-DD'`) gravado no snapshot desde commit 8b10116 — exibido nos cards como "Admissão: dd/mm/aaaa".

### `dp_avaliacoes`
```
id UUID PK, ciclo_id FK, participante_id FK, tipo_avaliador_id UUID FK,
avaliador_id UUID  — auth.users.id do gestor responsável (propagado de dp_ciclos.avaliador_id ao criar avaliação),
status dp_status_avaliacao DEFAULT 'nao_iniciada',
iniciada_em, concluida_em, publicada_em, publicada_por
UNIQUE(ciclo_id, participante_id, tipo_avaliador_id)
```
**`avaliador_id` propagado em `dpAbrirFormAvaliacao`:** `avaliador_id: _dpCicloAtual.avaliador_id || null`

### `dp_respostas`
```
id UUID PK, avaliacao_id FK, versao_criterio_id FK,
escala_opcao_id FK nullable, valor_numerico_livre NUMERIC,
meta NUMERIC, realizado NUMERIC, conceito_selecionado TEXT, resposta_texto TEXT,
snapshot_opcao_label TEXT, snapshot_opcao_valor_num NUMERIC,  — trigger
observacao TEXT, respondido_em TIMESTAMPTZ
UNIQUE(avaliacao_id, versao_criterio_id)
```

### `dp_resultados`
```
id UUID PK, avaliacao_id UNIQUE FK, nota_final NUMERIC (nullable), conceito TEXT,
calculado_em, calculado_por
```
- Constraint `resultado_tem_valor` **DROPADA** na migration 114 — `nota_final=NULL` é correto para modelos exclusivamente monetários
- `nota_final=NULL + conceito=NULL` só ocorre em modelos puramente monetários (protegido pelo RPC)

### `dp_resultados_bonus` — bônus monetário por critérios binários (migration 114)
```
id UUID PK
resultado_id UUID UNIQUE REFERENCES dp_resultados(id) ON DELETE CASCADE
valor_bonus NUMERIC NOT NULL CHECK (valor_bonus >= 0)
snapshot_criterios JSONB  — [{criterio_id, nome, valor_se_sim, valor_se_nao, resposta, valor_apurado}]
calculado_em TIMESTAMPTZ NOT NULL DEFAULT now()
calculado_por UUID REFERENCES auth.users(id)
```
**RLS (pós-migration 116):** SELECT: rh/admin/diretoria (irrestrito) **OU** gestor com `resultado_id` vinculado a avaliação onde `avaliador_id = auth.uid()`. INSERT/UPDATE: restrito a rh/admin. O gestor vê apenas o bônus das avaliações que ele conduz — para fins de transparência e feedback.

### Camada financeira (criada, sem UI)
```
dp_regras_financeiras, dp_regra_financeira_opcoes,
dp_regra_financeira_faixas, dp_resultados_financeiros
```

### `dp_historico_eventos`
```
id UUID PK, tipo dp_evento_historico, entidade TEXT, entidade_id UUID,
detalhe JSONB, usuario_id UUID, criado_em
```

---

## ENUMs dp_*

| ENUM | Valores |
|---|---|
| `dp_tipo_criterio` | `tecnico`, `comportamental`, `resultado`, `outros` |
| `dp_tipo_resposta` | `binario`, `escala`, `numerico`, `numerico_com_meta`, `conceito`, `texto` |
| `dp_tipo_calculo` | `soma`, `media`, `media_ponderada`, `percentual_atingimento`, `qualitativo` |
| `dp_status_ciclo` | `rascunho`, `aberto`, `em_andamento`, `encerrado`, `cancelado` |
| `dp_status_avaliacao` | `nao_iniciada`, `em_andamento`, `respondida`, `concluida`, `publicada` |
| `dp_tipo_elegibilidade` | `todos`, `por_setor`, `por_cargo`, `por_gestor`, `por_colaborador` |
| `dp_tipo_regra_financeira` | `percentual_salario`, `valor_fixo`, `por_criterio` |
| `dp_status_resultado_financeiro` | `calculado`, `ajustado`, `aprovado`, `pago` |
| `dp_evento_historico` | `ciclo_aberto`, `ciclo_fechado`, `avaliacao_publicada`, `resultado_calculado`, `resultado_ajustado`, `resultado_recalculado` |

**Nota:** `dp_tipo_avaliador` ENUM foi DROPADO na migration 067 — substituído pela tabela `dp_tipos_avaliador`.

---

## Funções e triggers do banco

### `dp_validar_versao(p_versao_id UUID)` → JSONB
Valida versão antes de publicar. **Regra 2 (migration 068):** verifica `tabela_conceito_id IS NULL` (não mais `faixas_conceito`).

| Regra | O que verifica |
|---|---|
| 1 | Não-qualitativo precisa de ≥1 critério com `contribui_calculo=true` |
| 2 | `converte_para_conceito=true` exige `tabela_conceito_id` preenchido |
| 3 | Critérios calculáveis com **`tipo_resposta='escala'`** precisam de `valor_numerico` nas opções (migration 114: binário excluído dessa verificação) |
| 4 | `media_ponderada` exige `peso > 0` em todos calculáveis |
| 5a | `percentual_atingimento` exige `tipo_resposta='numerico_com_meta'` em todos calculáveis |
| 5b | `qualitativo` proíbe `contribui_calculo=true` |

### `dp_salvar_resultado(p_avaliacao_id, p_nota_final, p_conceito, p_bonus_total, p_snapshot, p_motivo_recalculo)` → JSONB (migration 114)
RPC `SECURITY DEFINER` — único ponto de entrada para salvar resultados. Garante atomicidade.

- **Acesso:** apenas `rh` e `admin` — retorna erro JSON se outro perfil chamar
- **Upsert `dp_resultados`:** atualiza se já existe para `avaliacao_id`, insere se não
- **Upsert `dp_resultados_bonus`:** só executa quando `p_bonus_total IS NOT NULL`
- **Recálculo:** ao sobrescrever `dp_resultados_bonus` existente, registra snapshot anterior em `dp_historico_eventos` com `tipo='resultado_recalculado'` antes do UPDATE
- **Validação:** rejeita quando `p_nota_final`, `p_conceito` e `p_bonus_total` são todos NULL
- **Frontend:** chamado via `sbRpc('dp_salvar_resultado', { p_avaliacao_id, p_nota_final, p_conceito, p_bonus_total, p_snapshot, p_motivo_recalculo })`

### Triggers de imutabilidade
- `trg_eo_proteger_em_uso` — dp_escala_opcoes
- `trg_e_proteger_delete` — dp_escalas
- `trg_vc_proteger_em_uso` — dp_versao_criterios
- `trg_vb_proteger_em_uso` — dp_versao_blocos
- `trg_fc_proteger_em_uso` — dp_faixas_conceito
- `trg_tc_proteger_delete` — dp_tabelas_conceito
- `trg_resposta_snapshot` — dp_respostas (popula snapshot_opcao_*)
- `trg_versao_snapshot_criterios` — dp_versoes (popula criterio_nome_snapshot ao publicar)

---

## Tabelas legadas (dev_*) — coexistem com dp_*

| Tabela | Status |
|---|---|
| `dev_competencias` | Mantida — origem dos 39 critérios seed em dp_criterios. NUNCA dropar. |
| `dev_ciclos` | Ativa nas abas legadas |
| `dev_avaliacoes` | Ativa nas abas legadas |
| `dev_pdi` | Mantida para V2 PDI |
| `dev_historico` | Ativa nas abas legadas |

---

## Estrutura do módulo (abas atuais)

| Aba | Tabelas principais | Status |
|---|---|---|
| Colaboradores | dev_ciclos, dev_avaliacoes, colaboradores | Legado — funcional |
| Ciclos de Avaliação | dev_ciclos | Legado — funcional |
| **Competências** | dp_criterios | Novo — Biblioteca de Critérios |
| **Modelos** | dp_modelos, dp_versoes, dp_versao_blocos, dp_versao_criterios | Novo — V1 |
| **Escalas** | dp_escalas, dp_escala_opcoes | Novo — V1 |
| **Configurações D&P** | dp_tipos_avaliador, dp_tipos_calculo_config, dp_tabelas_conceito, dp_faixas_conceito | Novo — V1 |

---

## Aba Competências — Biblioteca de Critérios

### Duas abas internas
- **Minha Biblioteca** (`bibSecBiblioteca`): critérios com `na_biblioteca=true`; empty state com CTA "Novo critério" e "Explorar catálogo"
- **Catálogo de Sugestões** (`bibSecCatalogo`): critérios com `dev_competencias_id IS NOT NULL`; botão "Adicionar" → PATCH `na_biblioteca=true`; badge "Já adicionado" quando `na_biblioteca=true`

### Variáveis de estado (Competências)
```js
let _dpCriterios       = [];      // dp_criterios (todos)
let _dpCriteriosEmUso  = new Set(); // ids em dp_versao_criterios de versão publicada
let _dpSetores         = [];      // param_setor como fonte das áreas
let _bibFiltroTipo     = '';      // filtro ativo na aba Minha Biblioteca
let _catFiltroTipo     = '';      // filtro ativo na aba Catálogo
```

### Status visual nos cards (Minha Biblioteca)
- `● Disponível` (verde): `ativo=true` e não em versão publicada
- `● Em uso` (âmbar): `ativo=true` e `id ∈ _dpCriteriosEmUso`
- `● Inativa` (cinza): `ativo=false`

### Modal de competência (`modalCompetencia`)
Campos:
1. **Nome da competência** * — `compNome`
2. **Tipo** * — `compTipo` (`comportamental`|`tecnico`); ao mudar para comportamental, área reseta para "Todas as áreas"
3. **Área de aplicação** — `compArea` (select populado de `_dpSetores`; opção padrão "Todas as áreas" = `value=""` → salva `area=null`)
4. **O que será avaliado?** * — `compDescricao`
5. **Resultado esperado** (opcional) — `compReferencia`

`salvarCompetencia()` envia: `{ nome, tipo, area, descricao, referencia, ativo: true, na_biblioteca: true }` no POST.
Edição (`emUso=true`): todos os campos desabilitados, botão Salvar oculto, aviso exibido.

---

## Aba Configurações D&P

4 blocos renderizados em `renderConfiguracoes()`:
1. **Tipos de Avaliador** — tabela `dp_tipos_avaliador`; labels editáveis inline
2. **Escalas de Resposta** — tabela `dp_escalas`; atalho para aba Escalas
3. **Tabelas de Conceito** — cards com faixas; modal para nova tabela; drawer para editar faixas
4. **Tipos de Cálculo** — tabela `dp_tipos_calculo_config`; toggle ativo/inativo

---

## Aba Modelos — detalhes de implementação

### Drawer de versão (`drawerVersao`) — Construtor de Avaliações (commits 9a4aa79 → 388640f, nov/2026)

Layout de duas colunas substituiu as antigas abas Critérios / Configurações de cálculo.
**Fase 2** adicionou prévia em tempo real. **Fase 3** converteu a prévia para modo tela cheia com toggle.

**Estrutura do drawer:**
```
Header: nome do modelo / versão / badge status
dvConfigRow: Tipo de cálculo [select] | Converter para conceito [checkbox] [tabela select]
dvStatusBar: barra verde/amber/vermelho (publicada / rascunho com crits / sem crits)
dv-builder-body (flex row, classe .preview-mode togglada por dvTogglePrevia()):
  dv-secoes-panel (220px): lista de seções (blocos) + "Sem seção" + botão "+ Nova seção"
              [oculto quando .preview-mode]
  dv-crits-panel (flex:1): header da seção ativa + cards de critérios
              [oculto quando .preview-mode]
  dv-preview-panel (flex:1, oculto por padrão):
              cabeçalho simulado (avatar "RH", "NOME DO COLABORADOR", "Cargo · Unidade")
              + critérios de TODAS as seções em linhas .aval-card (mesmo HTML do formulário real)
              + footer simulado com botões desabilitados
dvValBar: "X critérios · Y seções" + alerta sem escala + barra de pesos (media_ponderada)
drawer-footer: botão Prévia (#btnDvPrevia) | Verificar e publicar | Fechar
```

**Painel de seções (esquerda):**
- Cada `dp_versao_bloco` é um item clicável com ícone colorido, nome, contagem
- Hover mostra botões ✎ (renomear) e ✕ (excluir) — ocultos quando `readonly`
- Item "Sem seção" aparece quando há critérios sem bloco ou não há blocos
- "+ Nova seção" no rodapé invoca `adicionarBloco()` existente

**Cards de critério (direita):**
- Fechado: `⠿ [nome] [badge tipo] [badge escala/alerta] [badge peso] [badge conta] ▼`
- Expandido: grid 2 colunas com todos os campos editáveis (tipo_resposta, escala, peso, obrigatório, contribui_calculo, range/monetário por tipo)
- Rodapé do card: select "Mover para seção…" + setas ↑↓ + botão Remover
- Arrasto drag/drop reaproveitado das funções `dpCritDragStart/Over/Leave/Drop/End` existentes

**Variáveis de estado adicionadas:**
```js
let _dvSecaoAtiva = null;  // id do bloco ativo, ou 'sem-secao'
let _dvCardAberto = null;  // id do critério com card expandido
```

**Funções novas:**
| Função | O que faz |
|---|---|
| `dvSelectSecao(id)` | Clica em uma seção no painel esquerdo — atualiza `_dvSecaoAtiva` e re-renderiza |
| `dvToggleCritCard(critId)` | Abre/fecha um card de critério — atualiza `_dvCardAberto` e re-renderiza |
| `dvTogglePrevia()` | Liga/desliga `.preview-mode` em `.dv-builder-body`; atualiza label de `#btnDvPrevia`; chama `dvRenderPreview()` ao entrar |
| `dvRenderPreview()` | Renderiza **todas** as seções no `#dvPreviewScroll` usando `.aval-card` (mesmas classes do formulário real do gestor); cabeçalho com avatar "RH" + "NOME DO COLABORADOR" / "Cargo · Unidade" + contador "0 de N critérios" |
| `dvMoverCritSecao(critId, secaoId)` | PATCH `bloco_id` no banco; navega para a seção destino |
| `_dvBuildCritCard(c, readonly, RESP_OPTS, showPeso)` | Constrói o HTML de um card; chamada internamente por `renderVersaoCriterios` |

**Funções reutilizadas sem alteração:**
`setCritField`, `moverCrit`, `removerCrit`, `adicionarBloco`, `renomearBloco`, `excluirBloco`, `abrirModalCriterio`, `adicionarCritVersao`, `verificarEPublicar`, `salvarConfigVersao`, `toggleFaixasConceito`

**`fecharDrawerVersao()`** — reaproveitada, mas recebeu adição: reseta `.preview-mode` e rótulo do `#btnDvPrevia` para garantir que o próximo drawer abra sempre em modo edição.

### PDI — Restrição de equipe no modal Novo PDI (commit 5f1e590, nov/2026)

**Problema:** `pdiFilterColab` usava `_colaboradores` (array global, todos os ativos) sem filtro de equipe — Gestor via todos os colaboradores da empresa no autocomplete.

**Fix — duas alterações:**

1. **`pdiAbrirCriacao`:** carga lazy de `_trGestorApelido` antes de abrir o modal (mesma lógica de `renderTrajetoria()`; sem nova requisição se já carregado):
```js
if (_perfil === 'gestor' && !_trGestorApelido && _sessionColaboradorId) {
  const pg = await sbGet(`/rest/v1/param_gestor?colaborador_id=eq.${_sessionColaboradorId}&select=apelido&limit=1`);
  _trGestorApelido = pg?.[0]?.apelido || '';
}
```

2. **`pdiFilterColab`:** Gestor filtra por `c.gestor ILIKE apelido` — mesmo critério de `renderTrajetoria()` e da policy `pdi_gestor_ins` do banco. Se apelido não resolvido: lista vazia (nunca libera todos como fallback):
```js
if (_perfil === 'gestor') {
  if (!_trGestorApelido) { list.style.display = 'none'; return; }
  base = base.filter(c => (c.gestor || '').toLowerCase() === _trGestorApelido.toLowerCase());
}
```

**Proteção de banco:** `pdi_gestor_ins` (migration 140) já bloqueava INSERT fora da equipe via RLS — sem migration necessária.

**Regra:** o critério de equipe no PDI é sempre `c.gestor ILIKE _trGestorApelido`, compatível com a policy do banco. Nunca usar `_colaboradores` direto no PDI para o Gestor. RH/Admin/Diretoria: sem alteração.

**`salvarAvaliacaoLegado()`** — função legada renomeada (era `salvarAvaliacao`); chamada apenas pelo botão do drawer legado (`id="btnSalvarAv"`). A função D&P ativa permanece `salvarAvaliacao(status)` — não confundir.

**Prévia — regras de fidelidade:**
- Usa exatamente as mesmas classes CSS do formulário real: `.aval-card`, `.aval-card-num`, `.aval-nome-info`, `.aval-hist-chip`, `.aval-btn-bin`, `.aval-btn-bin--sim`, `.aval-btn-bin--nao`, `.aval-obs-input`
- Chip de histórico exibe "1ª avaliação" como placeholder (nenhum dado real)
- Botões e campos ficam desabilitados (`pointer-events: none` / `disabled`) — prévia é somente leitura
- `dvRenderPreview()` **não é chamada automaticamente** dentro de `renderVersaoCriterios()` — só ao entrar no modo prévia via `dvTogglePrevia()`

**`renderVersaoConfigs()` agora renderiza para `dvConfigRow`** (barra de configuração inline), não mais para `dvConfigsBody` (elemento removido do DOM).

**`atualizarStatusBarVersao()` agora também popula `dvValBar`** com contagens, alertas e barra de pesos.

**`adicionarCritVersao`** sincroniza `_dvSecaoAtiva` para a seção que recebeu o critério.

### Variáveis de estado (Modelos)
```js
let _dpModelos        = [];
let _dpVersoes        = {};       // { modelo_id: [versao, ...] }
let _dpVersaoAtual    = null;
let _dpVersaoCrits    = [];
let _dpVersaoBlocos   = [];
let _dpVersaoReadonly = false;
let _dpBlocoAlvoId    = null;
let _dvSecaoAtiva     = null;     // seção ativa no construtor (bloco id ou 'sem-secao')
let _dvCardAberto     = null;     // critério com card expandido no construtor
let _dpTiposCalculo   = [];       // dp_tipos_calculo_config
let _dpTiposAvaliador = [];       // dp_tipos_avaliador
let _dpTabelasConceito = [];      // dp_tabelas_conceito
let _dpFaixasConceito  = {};      // { tabela_id: [faixas] }
```

### Editar nome e excluir modelo (commit 47ceb77, nov/2026)

**Editar nome:**
- Botão de lápis sempre visível no card → abre `modalEditarModelo` com nome pré-preenchido e selecionado
- `abrirEditarModelo(modeloId)` / `salvarEdicaoModelo()` — PATCH em `dp_modelos`
- Usa `sbPatch('/rest/v1/dp_modelos?id=eq.{id}', { nome })`

**Excluir:**
- Botão de lixeira aparece **somente quando `versoes.some(v => v.em_uso) === false`** (nenhuma versão publicada)
- `excluirModelo(modeloId)`:
  1. Verifica dinamicamente `dp_ciclos?versao_id=in.(...)` — se houver ciclo vinculado, bloqueia com mensagem
  2. `confirm()` de confirmação
  3. DELETE em cada versão em rascunho → DELETE no modelo
- Participantes e avaliações são cobertos transitivamente: só existem se há ciclo vinculado
- `sbDelete` retorna `true/false` (não `null`) — verificar com `!ok`

**Modal `modalEditarModelo`:** padrão idêntico ao `modalNovoModelo` — `modal-overlay` → `modal` → `form-group` → `modal-footer`.

---

## Padrão de acesso ao Supabase

```js
const SB_URL = 'https://rujtbxwssiofiialnbbg.supabase.co';
const SB_KEY = '...'; // publishable key
const HDR = { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`,
              'Content-Type': 'application/json', Prefer: 'return=representation' };

async function sbGet(path)        { ... }
async function sbPost(path,body)  { ... }
async function sbPatch(path,body) { ... }   // herda Prefer: return=representation — use _dpPatchMinimal em saves D&P
async function sbDelete(path)     { ... }   // já usa return=minimal
async function sbRpc(fn, params={}) { ... } // POST /rest/v1/rpc/<fn> — retorna null em erro, popula _sbLastError
                                             // ⚠ RPCs que retornam VOID respondem HTTP 200 com corpo VAZIO — sbRpc usa r.text() + JSON.parse condicional para não lançar SyntaxError (commit 0c379d5)
async function sbUpsert(path,body){ ... }   // usa return=representation — use _dpUpsertMinimal em saves D&P
```

### ⚠ Regra obrigatória — return=minimal em operações de escrita D&P

`return=representation` (padrão de HDR e sbUpsert) faz o PostgREST executar um SELECT após cada escrita para retornar as linhas salvas. Com RLS complexo (múltiplas subqueries), isso **dobra o custo de cada operação**. Medição real em produção (2026-10-23):

| Operação | Com return=representation | Com return=minimal | Ganho |
|---|---|---|---|
| UPSERT dp_respostas (10 linhas) | ~4.700 ms | ~580 ms | **−88%** |
| PATCH dp_avaliacoes (1 linha) | ~1.850 ms | ~360 ms | **−80%** |
| Total Salvar | ~6.500 ms | **~940 ms** | **−86%** |

**Regra:** toda operação de escrita no D&P que **não precisa do retorno do banco** deve usar as funções locais:

```js
// Declaradas logo após sbUpsert, usadas SOMENTE nas 4 chamadas de save do D&P:
async function _dpUpsertMinimal(path, body) { /* Prefer: resolution=merge-duplicates,return=minimal → true em sucesso, null em erro */ }
async function _dpPatchMinimal(path, body)  { /* Prefer: return=minimal → true em sucesso, null em erro */ }
```

**Quando usar _dpUpsertMinimal / _dpPatchMinimal:**
- `salvarAvaliacao()` — upsert dp_respostas + patch dp_avaliacoes
- `_dpSalvarParaNavegar()` — upsert dp_respostas + patch dp_avaliacoes

**Quando NÃO usar (continuar com sbUpsert/sbPatch):**
- Qualquer chamada que precise do `id` gerado ou de campos computados pelo banco para prosseguir
- Chamadas de outros módulos — não alterar funções globais

**Atualização de `_dpRespostasAtual` sem retorno do banco:**
```js
// Merge cirúrgico via versao_criterio_id (nenhum consumidor usa o campo id)
const novo = [..._dpRespostasAtual];
for (const p of payloads) {
  const idx = novo.findIndex(r => r.versao_criterio_id === p.versao_criterio_id);
  if (idx >= 0) Object.assign(novo[idx], p); else novo.push(p);
}
_dpRespostasAtual = novo;
```

**Campos de `_dpRespostasAtual` usados pelos consumidores:** `versao_criterio_id`, `resposta_texto`, `escala_opcao_id`, `valor_numerico_livre`, `observacao`, `snapshot_opcao_label`, `snapshot_opcao_valor_num` — todos enviados no payload.

**Nota sobre `trg_resposta_snapshot`:** trigger dispara em INSERT e preenche `snapshot_opcao_label`/`snapshot_opcao_valor_num`. O payload já envia esses campos explicitamente (linhas 6686-6688 do index.html) — sem divergência entre enviado e persistido.

---

## Padrão de design — tokens CSS

```css
--text-sec: #4B5565  --text-ter: #6C7589
--border: #E4E7EC    --border-light: #F2F4F7
--surface: #ffffff   --bg: #F8FAFC   --accent: #101828
--green: #12B76A     --amber: #F79009  --red: #F04438
--blue: #2E90FA      --radius: 12px
```

**Nota:** `--bg` foi alterado de `#E8EDF4` para `#F8FAFC` no redesign visual de 2026-10-02.

**Classes base:** `.btn`, `.btn-primary`, `.btn-secondary`, `.btn-sm`, `.sbadge`, `.sbadge-green/amber/blue/red/gray`, `.modal-overlay`, `.modal`, `.modal-lg`, `.form-group`, `.form-label`, `.form-input`, `.drawer`, `.drawer-versao`, `.loader`, `.spinner`, `.empty-state`, `toast(msg, err=false)`

**Classes da Biblioteca:** `.bib-tabs`, `.bib-tab`, `.bib-sec`, `.comp-card`, `.comp-card.inativo`, `.comp-card-top-row`, `.comp-card-nome`, `.comp-card-desc`, `.comp-card-ref`, `.comp-card-actions`, `.comp-area-header`, `.comp-grid-list`, `.comp-em-uso-aviso`, `.comp-status-row`, `.status-dot.disponivel/em-uso/inativa`, `.cat-card`, `.cat-ja-adicionado`, `.filter-chip`

**Classes de Configurações:** `.conf-bloco`, `.conf-bloco-titulo`, `.conf-bloco-desc`, `.conf-table`, `.tabela-conceito-card`, `.faixas-preview`, `.faixa-chip`

---

## Sistema visual — redesign D&P (2026-10-02)

Redesign **somente visual** implementado em todas as seções do módulo D&P. Nenhuma lógica JS ou chamada ao Supabase foi alterada.

### Layout de duas colunas — `.content-area`

Todas as seções (exceto legadas) usam o padrão:

```html
<div class="content-area">
  <div class="list-col"><!-- lista principal --></div>
  <div class="sidebar-col"><!-- painéis laterais --></div>
</div>
```

```css
.content-area  { display: flex; gap: 20px; align-items: flex-start; }
.list-col      { flex: 1; min-width: 0; }
.sidebar-col   { width: 220px; flex-shrink: 0; display: flex; flex-direction: column; gap: 12px; }
@media (max-width: 900px) { .sidebar-col { display: none; } .content-area { display: block; } }
```

### Painéis laterais — `.sidebar-panel`

```html
<div class="sidebar-panel">
  <div class="panel-title">TÍTULO</div>
  <div class="stat-row">
    <span class="stat-label">Label</span>
    <span class="stat-value accent">42</span>
  </div>
  <div class="progress-bar-wrap">
    <div class="progress-labels"><span>0%</span><span>100%</span></div>
    <div class="progress-track"><div class="progress-fill" style="width:65%"></div></div>
  </div>
</div>
```

`.stat-value.accent` usa `var(--accent)`. `.progress-fill.green` usa `#22C55E`.

**IDs dos elementos populados por JS:**

| Seção | ID | Conteúdo |
|---|---|---|
| Ciclos | `cicloSidebarStats` | Contadores + progresso do ciclo ativo |
| Modelos | `sideModAtivos`, `sideModInativos`, `sideModCiclos`, `sideModAtividade` | Contadores modelos |
| Competências | `sideCriterios`, `sideCriteriosComp`, `sideCriteriosTec` | Totais critérios |
| Escalas | `sideEscalas`, `sideEscalasEmUso` | Total + em uso |
| Configurações | `sideConfAvaliadores` | Total tipos de avaliador |

### Cabeçalhos de grupo — `.section-header`

```html
<div class="section-header">
  <span class="section-title">RASCUNHOS</span>
  <span class="section-count">3</span>
</div>
```

Usado em `renderCiclos()` (rascunhos / ciclos anteriores), `renderModelos()` (ativos / inativos), `renderConfiguracoes()` (cada bloco de config).

### Ciclo banner — `.ciclo-banner`

Exibido no topo da lista de ciclos quando há ciclo com `status === 'aberto'`:

```html
<div class="ciclo-banner">
  <div class="ciclo-banner-title">Nome do ciclo</div>
  <div class="ciclo-banner-sub">X participantes · encerra dd/mm/aaaa</div>
  <div class="ciclo-banner-progress"><div class="ciclo-banner-fill" style="width:65%"></div></div>
</div>
```

### Toggle switches — `.toggle`

Substitui `<input type="checkbox">` raw nas seções Avaliadores e Tipos de Cálculo:

```html
<label class="toggle">
  <input type="checkbox" checked onchange="salvarAvaliador(id, this.checked)">
  <div class="toggle-track"></div>
  <div class="toggle-thumb"></div>
</label>
```

`toggle-track` fica azul (`var(--accent)`) quando checked. `toggle-thumb` desliza 14px.

### Ícones SVG nas row-cards

Substituíram emojis em todas as funções de render. Padrão:

```js
// dentro da string do row-icon
`<div class="row-icon" style="background:${cor}22;color:${cor}">
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
    <path .../>
  </svg>
</div>`
```

| Seção | Cor | Ícone |
|---|---|---|
| Ciclos | `#2563EB` (aberto) / `#D97706` (rascunho) / `#64748B` (outros) | calendar |
| Modelos | `#2563EB` (ativo) / `#64748B` (inativo) | clipboard-list |
| Escalas | `#7C3AED` | bar-chart |
| Avaliadores | `#2563EB` (autoavaliacao) / `#7C3AED` (gestor) / `#D97706` (par) | user / users / arrows |
| Tabelas de Conceito | `#16A34A` | tag |
| Tipos de Cálculo | `#16A34A` (ativo) / `#64748B` (inativo) | gear/settings |

### Botões de ação — `.icon-btn`

```html
<div class="row-actions">
  <button class="icon-btn" onclick="..."><!-- SVG 16×16 --></button>
</div>
```

### Busca em lista — `.list-search`

Implementado na seção Modelos (`id="modelosSearchInput"`). Filtra em tempo real via `oninput="renderModelos()"`:

```html
<div class="list-search">
  <svg .../><!-- lupa 16×16 -->
  <input id="modelosSearchInput" type="text" placeholder="Buscar modelo...">
</div>
```

### Drawers — dois padrões

**Wizards de configuração (right-side):**

| Overlay class | Panel class | Abertura | Fechamento |
|---|---|---|---|
| `.wiz-overlay` | `.wiz-panel` | `abrirWizard()` | `fecharWizard()` |
| `.wizard-overlay` | `.wizard-panel` | `wizardAbrir()` | `wizardFechar()` |

CSS base (right-side):
```css
.wizard-panel {
  position: absolute; top: 0; right: 0; bottom: 0;
  width: 820px; max-width: 96vw;
  transform: translateX(100%);
  transition: transform 0.28s cubic-bezier(0.4,0,0.2,1);
}
.wizard-overlay.open .wizard-panel { transform: translateX(0); }
```

**Drawers de ciclo e avaliação (modal centrado) — `.wiz-overlay--center`:**

O modificador `.wiz-overlay--center` converte qualquer `.wiz-overlay` + `.wiz-container` de right-side para modal centrado:

```css
.wiz-overlay--center { display: flex; align-items: center; justify-content: center; padding: 20px; z-index: 9100; }
.wiz-overlay--center .wiz-container { position: static; width: 900px; max-width: 96vw; max-height: 90vh; border-radius: 16px; transform: scale(0.96) translateY(10px); }
.wiz-overlay--center.open .wiz-container { transform: scale(1) translateY(0); }
```

Elementos que usam modal centrado:

| Elemento | Overlay ID | Classes |
|---|---|---|
| Drawer ciclo RH | `drawerDpCicloOverlay` | `wiz-overlay wiz-overlay--center` |
| Panel ciclo RH | `drawerDpCiclo` | `wiz-container` (filho do overlay) |
| Drawer ciclo Gestor | `gestorDpDrawerOverlay` | `wiz-overlay wiz-overlay--center` |
| Panel ciclo Gestor | `gestorDpDrawerPanel` | `wiz-container` (filho do overlay) |
| Overlay formulário avaliação | `formAvalOverlay` | `wiz-overlay wiz-overlay--center` |
| Panel formulário avaliação | `formAvalPanel` | `wiz-container modal-aval-panel` |

**Regra JS para drawers centrados:** togglear `.open` somente no overlay pai — o painel recebe a animação via CSS (`.wiz-overlay.open .wiz-container`). Não adicionar/remover `.open` no painel separadamente.

```js
// Abrir:
document.getElementById('drawerDpCicloOverlay').classList.add('open');
// Fechar:
document.getElementById('drawerDpCicloOverlay').classList.remove('open');
```

---

## Migrations executadas

| Arquivo | Conteúdo | Status |
|---|---|---|
| `065_desenvolvimento_performance_v1.sql` | Motor D&P completo + migração dev_competencias → dp_criterios | Executado |
| `066_dp_desabilitar_rls.sql` | Desabilitar RLS nas tabelas dp_* | Executado |
| `067_dp_parametrizacao_v1.sql` | dp_tipos_avaliador, dp_tipos_calculo_config, dp_tabelas_conceito, dp_faixas_conceito, criterio_nome_snapshot, elegibilidade → dp_ciclos, DROP ENUM dp_tipo_avaliador | Executado |
| `068_dp_corrigir_validar_versao.sql` | Corrige dp_validar_versao regra 2: tabela_conceito_id IS NULL | Executado |
| `069_dp_criterios_na_biblioteca.sql` | ADD COLUMN na_biblioteca BOOLEAN; UPDATE seed → false | Executado |
| `070_dp_criterios_referencia_meta.sql` | ADD COLUMN referencia, meta_valor, meta_unidade; CREATE dp_meta_unidades | Executado (revertido em 071) |
| `071_dp_criterios_remover_meta.sql` | DROP meta_valor, meta_unidade; DROP TABLE dp_meta_unidades | Executado |
| `112_dp_rls.sql` | Habilita RLS nas 21 tabelas dp_*; políticas por perfil: RH/admin CRUD, diretoria SELECT, gestor sem acesso (fase 2), histórico append-only | Executado |
| `113_dp_rls_gestor.sql` | Fase 2 RLS: função `auth_gestor_equipe_ids()` SECURITY DEFINER + 21 políticas gestor por equipe (SELECT config, CRUD operacional restrito, INSERT histórico) | Executado |
| `114_dp_versao_criterios_range_monetario.sql` | 7 blocos + 5b: ADD colunas range/monetário em `dp_versao_criterios`; corrige `escala_obrigatoria` e `dp_validar_versao`; cria `dp_resultados_bonus` com RLS; DROP `resultado_tem_valor` em `dp_resultados`; ADD ENUM `resultado_recalculado`; cria RPC `dp_salvar_resultado` | **Executado** |
| `115_dp_fn_historico_criterio_resposta_texto.sql` | `CREATE OR REPLACE` em `dp_fn_historico_criterio` — adiciona `'resposta_texto', r.resposta_texto` ao `jsonb_build_object`; mesma assinatura, sem alteração de tabelas | **Executado** |
| `116_dp_trigger_fix_e_rls_gestor.sql` | **Bloco 1:** ADD COLUMN `dp_ciclos.avaliador_id UUID` (nullable, FK auth.users). **Bloco 2:** Corrige `dp_fn_versao_proteger_em_uso` — permite EXCLUSIVAMENTE transição `criterio_nome_snapshot: NULL→valor` sem alterar nenhum campo estrutural (fix do conflito entre triggers `trg_versao_snapshot_criterios` AFTER e `trg_vc_proteger_em_uso` BEFORE). Todos os 14 campos estruturais verificados com `IS NOT DISTINCT FROM`. **Bloco 3:** 9 policies RLS (sufixo `_avaliador_*`) — gestor acessa ciclos/participantes/avaliações/respostas/resultados/bônus onde `avaliador_id = auth.uid()`; coexiste com migration 113 via OR | **Executado** (commit c0c65e8, 2026-10-14) |
| `117_dp_rls_fix_recursao_ciclo_participantes.sql` | Cria `auth_avaliador_ciclo_ids()` SECURITY DEFINER que lê `dp_ciclos` sem RLS; reescreve `dp_ciclo_participantes_avaliador_sel` para usar `ciclo_id = ANY(SELECT auth_avaliador_ciclo_ids())` em vez de subquery direta — quebra a recursão estrutural PostgreSQL entre `dp_ciclos_gestor_sel` (migration 113) e `dp_ciclo_participantes_avaliador_sel` (migration 116) | **Executado** (commit b1e6e82, 2026-10-14) |
| `118_dp_tipo_elegibilidade_atualizar_enum.sql` | DROP + RECREATE do ENUM `dp_tipo_elegibilidade` com valores corretos (`todos`, `por_setor`, `por_cargo`, `por_gestor`, `por_colaborador`); DROP + ADD COLUMN `dp_ciclos.tipo_elegibilidade`. Safe — nenhum ciclo existia. Corrige HTTP 400 "invalid input value for enum" ao salvar ciclo | **Executado** (commit f07750f, 2026-10-14) |
| `119_dp_rls_historico_gestor_sel.sql` | Adiciona SELECT em `dp_historico_eventos` para perfil `gestor` — completa migration 113 (que só criou INSERT). Âncora dupla: `entidade='dp_ciclos' AND entidade_id = ANY(auth_avaliador_ciclo_ids())` OU `entidade='dp_avaliacoes' AND entidade_id IN (SELECT id FROM dp_avaliacoes WHERE avaliador_id=auth.uid())`. Usa `auth_avaliador_ciclo_ids()` (migration 117) para evitar recursão. Idempotente. | **Executado** (commit a78b661, 2026-10-15) |
| `120_dp_param_motivos_nao_participacao.sql` | Cria tabela `dp_param_motivos_nao_participacao` (id UUID PK, descricao TEXT, ativo BOOLEAN, criado_em). RLS: RH/admin CRUD; gestor/diretoria SELECT ativo=TRUE. 4 motivos seed: "Demissão prevista", "Afastamento médico", "Licença", "Outro". | **Executado** (commit de05db4, 2026-10-15) |
| `121_dp_ciclo_participantes_nao_participa.sql` | ADD 6 colunas em `dp_ciclo_participantes`: `nao_participa BOOLEAN NOT NULL DEFAULT FALSE`, `nao_participa_motivo_id UUID FK`, `nao_participa_motivo TEXT` (snapshot), `nao_participa_obs TEXT`, `nao_participa_em TIMESTAMPTZ`, `nao_participa_por UUID FK auth.users`. CHECK: motivo obrigatório quando `nao_participa=TRUE`. | **Executado** (commit de05db4, 2026-10-15) |
| `122_dp_trg_bloqueia_aval_nao_participa.sql` | Trigger `BEFORE INSERT` em `dp_avaliacoes` (`WHEN NEW.participante_id IS NOT NULL`) — função `dp_fn_bloqueia_aval_nao_participa()` bloqueia INSERT para participante com `nao_participa=TRUE`. **Apenas INSERT**: UPDATE de avaliações existentes é livre. | **Executado** (commit de05db4, 2026-10-15) |
| `123_dp_rls_nao_participa_update.sql` | Policy UPDATE em `dp_ciclo_participantes` para o flag `nao_participa`: RH/admin irrestrito; gestor apenas em ciclos onde `ciclo_id = ANY(auth_avaliador_ciclo_ids())`. Idempotente. | **Executado** (commit de05db4, 2026-10-15) |
| `124_dp_fn_marcar_reverter_nao_participa.sql` | Funções `SECURITY DEFINER` atômicas: `dp_fn_marcar_nao_participa(p_participante_id, p_motivo_id, p_motivo_texto, p_obs)` e `dp_fn_reverter_nao_participa(p_participante_id)`. Cada uma: (1) valida permissão (rh/admin ou gestor do ciclo via `auth_avaliador_ciclo_ids()`); (2) UPDATE `dp_ciclo_participantes`; (3) INSERT `dp_historico_eventos` (`nao_participa_marcado` / `nao_participa_revertido`). Atomicidade garante que histórico nunca fica dessincronizado. | **Executado** (commit de05db4, 2026-10-15) |
| `125_dp_enum_nao_participa.sql` | `ALTER TYPE dp_evento_historico ADD VALUE IF NOT EXISTS 'nao_participa_marcado'` e `'nao_participa_revertido'`. Corrige HTTP 400 ao marcar não participante — migration 124 usava esses valores nas RPCs mas nunca os adicionou ao ENUM. | **Executado** (commit 432ae11, 2026-10-16) |
| `126_dp_bloquear_aval_concluida.sql` | Dois triggers: (1) `trg_bloquear_resp_aval_concluida` — BEFORE INSERT/UPDATE em `dp_respostas` verifica se avaliação pai tem `status IN ('concluida','publicada')` e bloqueia com EXCEPTION; (2) `trg_bloquear_reverter_conclusao` — BEFORE UPDATE em `dp_avaliacoes` impede reversão de `concluida`/`publicada` para outro status. | **Executado** (commit 7149edb, 2026-10-16) |
| `127_dp_rls_bonus_gestor.sql` | Policy SELECT em `dp_resultados_bonus` para perfil `gestor`: cadeia `bonus → resultado → avaliacao → participante → equipe` via `auth_gestor_equipe_ids()`. Pré-requisito para o gestor usar o embed PostgREST `dp_resultados?select=*,dp_resultados_bonus(*)`. Segue padrão da migration 113. Idempotente. | **Executado** (2026-10-16) |
| `128_dp_historico_batch.sql` | `dp_fn_historico_criterio_batch(p_versao_id uuid, p_colaborador_id bigint, p_ciclo_atual_id uuid)` — retorna `TABLE(versao_criterio_id uuid, resultado jsonb)`. Itera os critérios da versão server-side e chama `dp_fn_historico_criterio` para cada um; substitui N RPCs paralelas por 1 chamada HTTP. `SECURITY INVOKER`. `GRANT EXECUTE TO authenticated`. | **Executado em produção** (2026-10-23) — Nota: após aplicar no Supabase, o PostgREST no plano gratuito demora até ~15 min para reconhecer a nova função via PGRST202 (schema cache assíncrono). O curl com service key confirma disponibilidade imediata; o browser (JWT usuário) reflete após o cache atualizar. |
| `143_dp_fix_historico_criterio_status_e_tipo.sql` | **Bug 1:** `dp_fn_historico_criterio` — filtro `a.status = 'publicada'` ampliado para `IN ('concluida', 'publicada')`. Ciclos encerrados sem publicação formal passam a ser localizados como histórico. **Bug 2:** `dp_fn_historico_criterio_batch` — `p_colaborador_id bigint` corrigido para `integer` (alinha com migration 115). `DROP FUNCTION` remove a sobrecarga `bigint` sobrante (PostgreSQL não substitui overloads com `CREATE OR REPLACE`). Validado em produção: chips D&P passam a exibir nota anterior de ciclos `'concluida'`. | **Executado em produção** (2026-11-03, commit 14ae0c4) |
| `144_dp_historico_batch_security_definer.sql` | **Bug:** `dp_fn_historico_criterio_batch` era `SECURITY INVOKER` — no contexto do Gestor, o JOIN de 6 tabelas em `dp_fn_historico_criterio` ativa avaliação simultânea das políticas RLS que contêm dependências cruzadas (`dp_ciclos_gestor_sel → dp_ciclo_participantes → dp_ciclo_participantes_avaliador_sel → auth_avaliador_ciclo_ids() → dp_ciclos`), causando recursão no plano de execução. Resultado: `sbRpc` retornava `null` → "Histórico indisponível" para todos os critérios na visão do Gestor, enquanto RH funcionava normalmente. **Fix:** `SECURITY DEFINER` + `SET search_path = public` remove a avaliação de RLS no plano interno. Verificação de acesso inline via `auth_perfil()` + `auth_gestor_equipe_ids()` substitui o RLS para o Gestor — mesmas funções já usadas pelas policies da migration 113. `dp_fn_historico_criterio` (interna) **não alterada** — ao ser chamada por função SECURITY DEFINER já roda com as permissões do owner. `DROP explícito` necessário porque `CREATE OR REPLACE` não pode alterar a cláusula SECURITY de uma função existente no PostgreSQL. | **Executado em produção** (2026-11-07, commit 81fb8f9) |
| `130_dp_respondida_enum.sql` | `ALTER TYPE dp_status_avaliacao ADD VALUE IF NOT EXISTS 'respondida' BEFORE 'concluida'` — adiciona status intermediário entre `em_andamento` e `concluida`. **Deve ser executado e committed ANTES da migration 131** (restrição PostgreSQL: ADD VALUE não pode estar na mesma transação que código usando o novo valor). | **Executado em produção** (2026-10-16) |
| `131_dp_validar_conclusao.sql` | Função `dp_fn_validar_conclusao()` + trigger `trg_validar_conclusao` BEFORE UPDATE em `dp_avaliacoes`. Bloqueia transição `status → concluida` quando há critérios `obrigatorio=true` sem resposta preenchida. Obtém `versao_id` via `dp_ciclos`. Não interfere em saves `em_andamento` ou `respondida`. `SECURITY DEFINER`. | **Executado em produção** (2026-10-16) |
| `132_dp_corrigir_respondidas.sql` | Correção de dados: UPDATE `dp_avaliacoes SET status='respondida'` para registros com `status='em_andamento'` que já tinham todos os critérios obrigatórios respondidos (criados antes da migration 130). Corrigiu 9 avaliações do ciclo Gratificação CD - Setembro/2026. 1 avaliação permaneceu `em_andamento` (9/10 critérios — incompleta). | **Executado em produção** (2026-10-16) |
| `134_dp_avaliacoes_unique_participante.sql` | `ALTER TABLE dp_avaliacoes ADD CONSTRAINT dp_avaliacoes_participante_id_key UNIQUE (participante_id)` — impede duplicatas por condição de corrida (duplo clique ou requisições paralelas antes do retorno do primeiro POST). Pré-requisito: limpar duplicatas existentes com `SELECT participante_id, COUNT(*) FROM dp_avaliacoes GROUP BY participante_id HAVING COUNT(*) > 1`. | **Executado em produção** (2026-10-26) |
| `133_dp_permitir_ajuste_avaliacao.sql` | **(1)** `ALTER TYPE dp_evento_historico ADD VALUE IF NOT EXISTS 'avaliacao_ajuste_iniciado'` e `'avaliacao_ajuste_concluido'`. **(2)** Reescreve `dp_fn_bloquear_reverter_conclusao()` com exceção explícita: permite `concluida → respondida` apenas quando `auth_perfil() IN ('rh','admin')`; todas as demais proteções (publicada irrestrita; outros perfis; outras transições) mantidas. | **Executado em produção** (2026-10-27) |

---

## Estado atual — Etapas D&P

| Etapa | O que cobre | Status |
|---|---|---|
| **Etapa 1 — Ciclos D&P** | Criar ciclo, definir elegibilidade, adicionar/remover participantes, mudar status rascunho→aberto | ✅ Implementado (commit f94d3e9) |
| **Etapa 2 — Avaliação do Gestor** | Formulário guiado por critérios da versão; CRUD dp_avaliacoes + dp_respostas | ✅ Implementado (2026-10-03) |
| **Etapa 3 — Cálculo** | Cálculo JS por tipo_calculo → dp_resultados; conversão para conceito | ✅ Implementado (2026-10-03) |
| **Etapa 4 — Regra financeira UI** | Configuração de dp_regras_financeiras no drawer da versão | ⏭ Pulada — baixa prioridade |
| **Etapa 5 — Análise e fechamento RH** | Ajuste inline de resultados, encerramento com confirmação, histórico de eventos | ✅ Implementado (2026-10-03) |
| **Etapa 6 — Relatório/exportação** | Botão Exportar Excel na aba Resultados | ✅ Implementado (2026-10-03) |
| **Gestor D&P — Minha Equipe** | Aba exclusiva do Gestor: lista ciclos ativos, drawer com 3 abas (Participantes/Avaliações/Resultados), formulário de avaliação reutilizando motor RH | ✅ Implementado (commit fbd50bb, 2026-10-14) |

## Drawer `drawerDpCiclo` — abas e funções por aba

| Aba | Visível quando | Função de load | O que faz |
|---|---|---|---|
| Participantes | sempre | `dpLoadParticipantes(cicloId)` | Lista + adicionar/remover participantes |
| Avaliações | aberto ou encerrado | `dpLoadAvaliacoes(cicloId)` | Cards por participante com status; abre `formAvalOverlay` |
| Resultados | aberto ou encerrado | `dpLoadResultados(cicloId)` | Cards com nota/conceito; calcular, ajustar, encerrar, exportar |
| Histórico | sempre | `dpLoadHistorico(cicloId)` | Eventos do ciclo e avaliações em ordem cronológica reversa |
| Informações | sempre | inline em `dpAbrirDrawerCiclo` | Detalhes do ciclo, versão, tipo avaliador |

## Variáveis de estado — motor D&P (completo)

```js
// Biblioteca/escalas
let _dpCriterios, _dpEscalas, _dpEscalaOpcoes, _dpCriteriosEmUso, _dpSetores
let _bibFiltroTipo, _catFiltroTipo

// Modelos/versões
let _dpModelos, _dpVersoes, _dpVersaoAtual, _dpVersaoCrits, _dpVersaoBlocos
let _dpVersaoReadonly, _dpBlocoAlvoId, _escalaOpcoesTemp

// Configuração
let _dpTiposCalculo, _dpTiposAvaliador, _dpTabelasConceito, _dpFaixasConceito

// Ciclos
let _dpCiclos, _dpCicloAtual
let _dpCicloElegSetorTemp, _dpCicloElegCargoTemp
let _dpElegColabSel, _dpPickerColabs

// Participantes
let _dpParticipantes    // [{ id, ciclo_id, colaborador_id, snapshot:{nome,matricula,empresa,setor,cargo,unidade,em_experiencia,data_admissao} }]

// Gestores (param_gestor) — para exibição no drawer de ciclo
let _dpParamGestores    // [{apelido, nome}] — carregado no init() junto com outros dados

// Avaliações (Etapa 2)
let _dpAvaliacoes       // [{ id, ciclo_id, colaborador_id, tipo_avaliador_id, status }]
let _dpAvaliacaoAtual   // avaliação aberta no formulário
let _dpRespostasAtual   // respostas da avaliação aberta
let _dpVersaoCritsParaForm  // critérios da versão para o formulário
let _dpFormNavList = [] // IDs de participantes navegáveis no formAvalOverlay
let _dpFormNavIdx  = -1 // posição atual na lista de navegação

// Resultados (Etapa 3)
let _dpResultados       // [{ id, avaliacao_id, nota_final, conceito, calculado_em }]
let _dpResultadosBonus  // [{ id, resultado_id, valor_bonus, snapshot_criterios, calculado_em }] — rh/admin/diretoria only

// Histórico por critério (Etapa 2 — formulário de avaliação)
let _dpHistoricoCriterios = {}  // { versao_criterio_id: JSONB retornado por dp_fn_historico_criterio }

// Cache de performance (2026-10-16)
let _dpFormCache            = {}    // { [versaoId]: { versaoCrits, modeloId } } — dados estáticos da versão; invalida ao fechar drawer
let _dpResultadosCicloId    = null  // cicloId dos resultados já carregados na aba Resultados
let _dpHistoricoCarregadoCicloId = null // cicloId do histórico já carregado na aba Histórico
let _gdpCiclosCarregados    = []    // ciclos enriquecidos do gestorDpLoadCiclos (cache para gestorDpAbrirDrawer)
```

## Funções novas — Etapas 2, 3, 5, 6

### Etapa 2 — Avaliação do Gestor
| Função | O que faz |
|---|---|
| `dpLoadAvaliacoes(cicloId)` | GET dp_avaliacoes; chama dpRenderAvaliacoes |
| `dpRenderAvaliacoes(opts={})` | Card por participante cruzando _dpAvaliacoes; badge por status. Opts: `containerId` (default `dpAvaliacoesBody`), `onAvaliarFn` (default `dpAbrirFormAvaliacao`), `participants` (default `_dpParticipantes`), `prefixHtml` (HTML antes da lista), `hideAvaliarWhenDone` (boolean — se `true`, oculta botão Avaliar para status `concluida`/`publicada`) |
| `dpAbrirFormAvaliacao(participanteId, navList?)` | Busca/cria dp_avaliacao; carrega critérios via `_dpFormCache` + respostas (`sbGet`) de forma bloqueante; abre o modal imediatamente; dispara `dp_fn_historico_criterio_batch` em background (fire-and-forget) com guard de corrida `_thisAvalId = aval.id` — resultado descartado se `_dpAvaliacaoAtual` mudou antes da resposta; preenche chips via `_dpAtualizarChipsHistorico()` quando retorna. `navList` opcional: se passado, seta a lista; se omitido e lista já existir, mantém; se omitido e lista vazia, auto-constrói de `_dpParticipantes` ativos. |
| `dpRenderFormAvaliacao()` | Linha compacta por critério (num, nome, botão ℹ, Sim/Não, obs, chip histórico); bloco expandível `.aval-info-expand` como irmão do `.aval-card`. Chip histórico renderiza como `<span id="dp-hist-{vc.id}"></span>` (vazio) e é preenchido por `_dpAtualizarChipsHistorico()` após o batch retornar. |
| `_dpAtualizarChipsHistorico()` | Percorre `_dpVersaoCritsParaForm`; para cada critério com `_dpHistoricoCriterios[vc.id]` preenchido, localiza `#dp-hist-{vc.id}` e injeta o HTML do chip. Chamada somente após batch retornar, somente se `_dpAvaliacaoAtual.id === _thisAvalId` (guard de corrida). |
| `salvarAvaliacao(status)` | Coleta resp_*; upsert dp_respostas (`on_conflict=avaliacao_id,versao_criterio_id`); PATCH dp_avaliacoes; **só então** chama `fecharFormAval()` (modal fecha após confirmação de gravação); re-render da lista via `setTimeout(0)` (próximo tick — sem bloquear pintura do fechamento); se `_gdpCicloAtual` estiver ativo, sincroniza `_gdpAvaliacoes = _dpAvaliacoes` e re-renderiza `gdptab-avaliacoes` preservando filtros, também diferido no mesmo `setTimeout(0)`. Registra evento se concluída. |
| `fecharFormAval(foiSalvo=false)` | Fecha overlay; limpa estado (`_dpAvaliacaoAtual`, `_dpRespostasAtual`, `_dpVersaoCritsParaForm`); zera `_dpFormNavList` e `_dpFormNavIdx`. Se `_dpModoAjuste=true AND foiSalvo=true`: recalcula resultado e PATCH `concluida_em`. Fechar sem salvar (Fechar, clique fora, reload) não altera o banco. |
| `dpNavForm(delta)` | Navega ±1 na `_dpFormNavList`; detecta alterações via `_dpFormTemAlteracoes()`; salva rascunho via `_dpSalvarParaNavegar()` se houver mudanças; bloqueia navegação se save falhar; chama `dpLoadAvaliacoes` + `dpAbrirFormAvaliacao(nextId)` |
| `_dpSalvarParaNavegar()` | Versão silenciosa de save (sem toast de sucesso); retorna `true/false`; apenas para status `em_andamento` — `concluida`/`publicada` retornam `true` sem salvar |
| `_dpFormTemAlteracoes()` | Compara valores atuais do DOM com `_dpRespostasAtual`; detecta alterações em respostas e observações |
| `_dpRenderAvalAvatar(fotoUrl, nome)` | Atualiza `#formAvalAvatar` com `<img>` + onerror fallback para iniciais |
| `_dpAvalIniciais(nome)` | Retorna `<span>XY</span>` com as iniciais do nome |
| `_dpAtualizarNavBtns()` | Atualiza `disabled` e `display` dos botões `#formAvalPrev`/`#formAvalNext` e contador `#formAvalCounter` |

**Histórico por critério no formulário (commit 172f23f):**
- Carregado em background após abertura do modal via `dp_fn_historico_criterio_batch` (migration 128) — 1 RPC, não N
- Guard de corrida: `_thisAvalId = aval.id` capturado antes do fire-and-forget; se `_dpAvaliacaoAtual.id !== _thisAvalId` no retorno, resultado descartado (usuário navegou para outro colaborador)
- Chips renderizados como `<span id="dp-hist-{vc.id}"></span>` no `dpRenderFormAvaliacao()` e preenchidos depois por `_dpAtualizarChipsHistorico()`
- `_dpHistoricoCriterios[vc.id]` → JSONB com campos; `null` = sem histórico (chip permanece vazio)
- `comparavel: false` → exibe "Sem avaliação anterior comparável" em itálico
- Critérios **binários**: exibe `resposta_texto` (Sim/Não) quando disponível; fallback `conceito_selecionado`
- Critérios **escala**: `escala_opcao_label (valor)` | **numérico**: `valor_numerico_livre` | **conceito**: `conceito_selecionado`

**Overlay:** `#formAvalOverlay` / `#formAvalPanel` — **modal centralizado** (`.modal-aval-overlay` pattern, `position:fixed; display:flex; align-items:center; justify-content:center; z-index:9100`); **não** usa `.wiz-overlay` (que é right-side drawer z-index 9000).
**IDs dos inputs de resposta:** `resp_${versaoCriterioId}`

### Etapa 3 — Cálculo
| Função | O que faz |
|---|---|
| `dpLoadResultados(cicloId)` | GET `dp_resultados` filtrando pelos ids das avaliações do ciclo; GET `dp_resultados_bonus` filtrando pelos resultado_ids obtidos |
| `dpRenderResultados()` | Toolbar com contador + botões; card por participante com badge + nota (quando `nota_final != null`) + conceito + bônus (de `_dpResultadosBonus`) |
| `dpCalcularTodos()` | Promise.all de dpCalcularAvaliacao para todas concluídas sem resultado |
| `dpCalcularAvaliacao(avaliacaoId)` | Busca versão+critérios+respostas; separa critsNota e critsBonus (Opção B); aplica tipo_calculo nos critsNota; salva via RPC `dp_salvar_resultado` |

**Lógica de tipo_calculo:** soma · media · media_ponderada (usa `peso`) · percentual_atingimento · qualitativo (nota=null)

**Opção B — separação critérios binários monetários:**
- `critsBonus`: `tipo_resposta='binario' AND valor_se_sim IS NOT NULL` → `bonusTotal`, gravado em `dp_resultados_bonus`
- `critsNota`: todos os demais → `nota_final` (null quando só há critsBonus)
- Os dois resultados são independentes — sem soma automática entre nota e bônus

### Etapa 5 — Análise e Fechamento
| Função | O que faz |
|---|---|
| `dpRegistrarEvento(tipo, entidade, entidadeId, detalhe)` | POST dp_historico_eventos; silencioso em caso de falha |
| `dpToggleAjuste(resultadoId, avaliacaoId)` | Alterna modo visualização/edição inline no card de resultado |
| `dpSalvarAjuste(resultadoId, avaliacaoId)` | PATCH dp_resultados com nota/conceito editados |
| `dpEncerrarCiclo()` | Confirmação dois cliques → dpMudarStatus('encerrado') → fecha drawer |
| `dpLoadHistorico(cicloId)` | GET eventos do ciclo + avaliações em paralelo; ordena desc |
| `dpRenderHistorico(eventos)` | Lista label legível + detalhe + data/hora |

**Eventos registrados automaticamente:**
- `ciclo_aberto` / `ciclo_encerrado` — em `dpMudarStatus`
- `avaliacao_iniciada` — em `dpAbrirFormAvaliacao` ao criar avaliação nova
- `avaliacao_concluida` — em `salvarAvaliacao('concluida')`

### Etapa 6 — Exportação
| Função | O que faz |
|---|---|
| `dpExportarResultados()` | Gera .xls (HTML-as-XLS com mso-conditionals); participantes antes dos não-participantes; colunas: Empresa, Matrícula, Nome, Cargo, Valor, Status; badges coloridos por status; `<colgroup>` com larguras fixas (Nome 220pt, Cargo 180pt, Empresa 160pt, Status 120pt, Valor 90pt, Matrícula 70pt) |

**Regras de `dpExportarResultados()` (commits 92762d5 / e885120 / eff1736 / a84cf1e / e2bd234):**
- **Empresa:** busca `empresa_registro` do banco na hora da exportação via `empresaMap` (query por `colaborador_id`), com fallback para `snap.empresa_registro_nome || snap.empresa_registro`. O fallback cobre snapshots históricos cujo JSON ainda contém a chave `empresa_registro_nome` — a **coluna** foi removida do banco na migration 148 (2026-11-24), mas a chave no JSONB é inofensiva.
- **Valor:** `_dpResultadosBonus` → `valor_bonus`; formata como `R$ X.XXX,XX`; `—` quando sem bônus calculado.
- **Status:** badge colorido inline: verde (Concluída), azul (Publicada), âmbar (Em andamento), vermelho (Não iniciada), roxo (Respondida), cinza (Não participou).
- **Lookup de avaliação:** `_dpAvaliacoes.find(a => a.participante_id === p.id)` — não por `colaborador_id` (campo inexistente em `dp_avaliacoes`).
- **`loadColaboradores`** e query de retroativos incluem `empresa_registro` no `select=`. Nunca selecionar `empresa_registro_nome` — coluna removida do banco.
- **Snapshot** em `dpAdicionarColaboradores` mapeado com `empresa_registro_nome: c.empresa_registro || ''` (chave no JSON mantida para retrocompatibilidade com snapshots antigos — não é a coluna do banco).

## Melhorias entregues (2026-10-27) — fluxo Ajustar e Resultados

### Etapa 0 — Correção do fluxo de Ajuste de Avaliação (commits `3f…` → `e885120`)

**Problema:** botão "Ajustar" na aba Resultados retornava HTTP 400 ao tentar reverter `concluida → respondida`.

**Três causas corrigidas:**

| Causa | Correção |
|---|---|
| Trigger `trg_bloquear_reverter_conclusao` bloqueava toda reversão | Migration 133: exceção explícita para `concluida → respondida` quando `auth_perfil() IN ('rh','admin')` |
| `dpAbrirAjuste` passava `avaliacaoId` para `dpAbrirFormAvaliacao` que espera `participanteId` | Função reescrita como `dpIniciarAjuste(participanteId)` com lookup correto |
| ENUM `dp_evento_historico` não tinha `avaliacao_ajuste_iniciado`/`concluido` | Adicionados na migration 133 via `ADD VALUE IF NOT EXISTS` |

**Redesign UX do Ajuste:**
- Botão Ajustar **removido** da aba Resultados
- Na aba Avaliações: ícone de lápis (botão `editarBtn`) aparece para avaliações com `status=concluida`, visível apenas para RH/admin
- `editarBtn` chama `dpIniciarAjuste(participanteId)`:
  1. Registra evento `avaliacao_ajuste_iniciado` (**sem** PATCH de status — banco permanece `concluida`)
  2. Seta `_dpModoAjuste = true`
  3. Abre `dpAbrirFormAvaliacao(participanteId)`
- "Salvar ajuste" → `salvarAvaliacao(...)` → fluxo completo com PATCH temporário de status → `await fecharFormAval(true)`: recalcula resultado, restaura `concluida`, registra `avaliacao_ajuste_concluido`, toast "Ajuste salvo e resultado recalculado."
- Fechar sem salvar (botão Fechar, clique fora) → `fecharFormAval(false)` → nenhuma alteração no banco — status permanece `concluida`
- Toast de "Avaliação concluída." suprimido durante ajuste (`if (!_dpModoAjuste)`)

**⚠ Fluxo completo do ajuste (commits f7a0af5 + 5de4397 + 50c99dd):**

`dpIniciarAjuste` **não faz PATCH** — banco permanece `concluida`. `_dpModoAjuste=true` é o único sinalizador em memória.

`salvarAvaliacao` em modo ajuste executa:
1. PATCH `dp_avaliacoes.status = 'respondida'` — única transição permitida por `trg_bloquear_reverter_conclusao` para RH/admin
2. Se PATCH falhar → aborta (banco permanece `concluida`)
3. Upsert `dp_respostas` — permitido pois `trg_bloquear_resp_aval_concluida` não bloqueia status `'respondida'`
4. Se upsert falhar → PATCH `status = 'concluida'` de volta (rollback; `respondida→concluida` é sempre permitido) → exibe erro → formulário permanece aberto
5. Se upsert OK → `fecharFormAval(true)` → `dpCalcularAvaliacao` → PATCH `{status:'concluida', concluida_em:agora}` → evento `avaliacao_ajuste_concluido` → reload resultados

**Triggers envolvidos:**
- `trg_bloquear_resp_aval_concluida` (dp_respostas): bloqueia INSERT/UPDATE quando `dp_avaliacoes.status IN ('concluida','publicada')`. Por isso o PATCH para `'respondida'` é necessário antes do upsert.
- `trg_bloquear_reverter_conclusao` (dp_avaliacoes): permite apenas `concluida→respondida` para `auth_perfil() IN ('rh','admin')`; bloqueia qualquer outro rollback de `concluida/publicada`.
- `trg_validar_conclusao` (dp_avaliacoes): valida `status→concluida` — não interfere no ajuste pois as respostas já existem ao restaurar.

**Variável de estado:**
```js
let _dpModoAjuste = false;  // true quando formulário aberto via dpIniciarAjuste
```

### Aba Resultados — simplificação visual

- **Bônus duplicado removido:** linha `"bônus: R$ X"` abaixo do nome eliminada. A informação permanece como badge à direita. `notaInfo` agora exibe nota/conceito apenas quando não há bônus — nunca duplica.
- **Botões Recalcular/Calcular por linha removidos:** toolbar mantém apenas "Calcular resultados (N)" em lote, exportar e encerrar ciclo. Cards da Resultados são somente leitura — lista limpa e visual.

## Melhorias entregues (2026-10-15) — prazo_avaliacao e edição de ciclos

| Commit | O que foi feito |
|---|---|
| `c0f3a93` | Campo `prazo_avaliacao DATE NULL` em `dp_ciclos`; modal criação/edição com campo "Prazo para avaliações"; `dpSalvarCiclo` envia `prazo_avaliacao: null` quando vazio; `dpLoadCiclos` usa `select=*` (inclui campo automaticamente) |
| `068abb9` | Remove nota âmbar "Período avaliado encerrado" do card sidebar (era baseada em `data_fim < hoje` — substituída pelo sistema de prazo) |
| `ae1a530` | Bloco "Período avaliado" no card sidebar com borda lateral azul e fundo suave para diferenciar das demais informações |
| `56b2480` | Rótulo "Período avaliado" no banner azul do ciclo ativo (antes da data) |
| `aef45cf` | Ajuste de estilo: rótulo em minúsculas, mesma cor da data |
| `737e631` | `dpAbrirModalCiclo(cicloId?)`: modo edição carrega dados do ciclo, título muda para "Editar Ciclo D&P", botão "Salvar alterações"; `dpSalvarCiclo` faz PATCH quando `_dpCicloEditandoId` presente; botão "Editar ciclo" na aba Informações, visível apenas para RH (`_perfil !== 'gestor'`); `_dpCicloEditandoId = null` declarado junto às demais variáveis de ciclo |

### Card sidebar — 4 estados do `prazo_avaliacao`

| Situação | Condição | Apresentação |
|---|---|---|
| **Concluído** | `pendentes === 0` (qualquer) | Verde: "Todas as avaliações concluídas" |
| **Prazo vencido** | `prazo_avaliacao < hoje` + pendentes > 0 | Âmbar: "Prazo de avaliações vencido" |
| **Dentro do prazo** | `prazo_avaliacao >= hoje` + pendentes > 0 | Cinza discreto: "Prazo: DD/MM/AAAA" |
| **Sem prazo** | `prazo_avaliacao` null | Silêncio — sem nota |

### Lista de ciclos — `prazo_avaliacao`
- Com prazo futuro: linha discreta "Prazo: DD/MM/AAAA" em `--text-ter`
- Com prazo vencido (ciclo ativo): âmbar com ícone "Prazo vencido: DD/MM/AAAA"
- Sem prazo: silêncio

### Aba Informações — `prazo_avaliacao`
Linha "Prazo para avaliações": data formatada ou "Não definido" em `--text-ter` quando null.

### Edição de ciclos — `_dpCicloEditandoId`

```js
let _dpCicloEditandoId = null;  // null = modo criação; UUID = modo edição
```

- `dpAbrirModalCiclo()` → modo criação (limpa campos, título "Novo Ciclo D&P")
- `dpAbrirModalCiclo(cicloId)` → modo edição (carrega dados, título "Editar Ciclo D&P")
- `dpFecharModalCiclo()` zera `_dpCicloEditandoId`
- Botão "Editar ciclo" na `dpRenderInfoCiclo()` — oculto quando `_perfil === 'gestor'`

---

## Trajetória Profissional — feature completa (commits cb588c6 / 7ed2703 / 3f8a5e3 / d18613a, 27/10/2026)

### O que é

Rastreia o histórico de desempenho de cada colaborador ao longo dos ciclos D&P, gravando registros em `dev_historico` a cada avaliação concluída, e exibindo essa linha do tempo tanto no módulo D&P quanto na aba "Desempenho" do drawer do Cadastro.

### Migrations envolvidas

| Migration | Conteúdo | Status |
|---|---|---|
| **135** (`135_trajetoria_dev_historico.sql`) | ADD COLUMN `ciclo_id uuid` + `avaliacao_id uuid` em `dev_historico` (nullable, SEM NOT NULL) | ✅ executada |
| **136** (`136_dev_pdi_created_at.sql`) | ADD COLUMN `created_at TIMESTAMPTZ DEFAULT now()` em `dev_pdi` | ✅ executada |

### Etapa 1 + 2 + 3 — Gravação e exibição no D&P (commit cb588c6)

**`dpGravarTrajetoriaDP(avaliacaoId, cicloId, colaboradorId, matricula, nota, conceito)`**
- POST em `dev_historico` com `modulo_origem='dp'`, `tipo='avaliacao_concluida'`, `ciclo_id`, `avaliacao_id`, `matricula_colaborador`
- Chamada dentro de `salvarAvaliacao('concluida')` como fire-and-forget (sem `await`) para não bloquear o save
- Título: `"Avaliação concluída — Ciclo {nome_ciclo}"` com nota e conceito no detalhe

**Seção "Trajetória Profissional" no drawer D&P (aba Histórico ou seção separada):**
- `renderTrajetoria(matricula)` — GET `dev_historico?matricula_colaborador=eq.X&modulo_origem=eq.dp&order=data.desc`
- `trFiltrar(tipo)` — filtra por tipo de registro (todos/avaliação/feedback/melhoria/anotação)
- `trRenderLista(registros)` — lista de cards com dot colorido, título, descrição, data
- `trAbrirPerfil(registroId)` — abre painel lateral com detalhes
- `trRenderTimeline(registros)` — linha do tempo visual com dados de cada ciclo
- `trSalvarFeedback(tipo, titulo, descricao)` — POST novo registro em `dev_historico`

**Tipos reconhecidos em `dev_historico` para o módulo D&P:**
```js
const TIPO_META = {
  avaliacao_concluida: { label: 'Avaliação concluída', cor: '#16a34a' },
  feedback_positivo:   { label: 'Feedback positivo',  cor: '#1570EF' },
  ponto_melhoria:      { label: 'Ponto de melhoria',  cor: '#D97706' },
  anotacao:            { label: 'Anotação',            cor: '#64748b' },
};
```

### Etapa 4 — Aba "Desempenho" no drawer do Cadastro (commit 7ed2703)

**Arquivo:** `modulos/cadastro/index.html`

Tab button adicionado após "Histórico":
```html
<button class="drawer-tab" id="tab-btn-desempenho" onclick="setDrawerTab('desempenho', this)">
  <svg viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>Desempenho
</button>
```

Array `setDrawerTab` inclui `'desempenho'`; hook: `if (nome === 'desempenho') renderDesempenhoDP()`.

**`renderDesempenhoDP()`** (Cadastro):
- Usa `sbGet('dev_historico', 'matricula_colaborador=eq.X&modulo_origem=eq.dp&order=data.desc&limit=100')`
- Assinatura `sbGet(tableName, queryParams)` — dois argumentos (padrão Cadastro, diferente do D&P que usa path completo)
- `c.codigo` = matrícula (mapeado de `row.matricula` em L1746 do Cadastro)
- Renderiza cards com dot colorido, título, descrição e data — mesma estrutura visual do `hist-item`

### Etapa 5 — PDI vinculado ao ciclo ativo (commit 3f8a5e3)

**Problema corrigido:** `renderPDI` e `salvarPDI` consultavam `dev_pdi` filtrando só por `matricula_colaborador` — o `[0]` poderia retornar o PDI de qualquer ciclo.

**Comportamento atual:**

`renderPDI()`:
```js
if (!_cicloAtivo) {
  _pdiAcoes = [];
  el.innerHTML = `<div class="empty-state"><p>Selecione um ciclo para gerenciar o PDI.</p></div>`;
  return;  // bloqueio explícito — sem consultar banco
}
// filtra por ciclo_id=eq.{_cicloAtivo.id}
```

`salvarPDI()`:
```js
if (!_cicloAtivo) { toast('Selecione um ciclo antes de salvar o PDI.', true); return; }
// upsert com ciclo_id=eq.{_cicloAtivo.id} — PATCH no registro deste ciclo ou POST novo
```

**Regra permanente:** quando `_cicloAtivo` é null, renderPDI e salvarPDI NUNCA consultam nem alteram o banco. Registros de outros ciclos são preservados. Sem risco de duplicidade porque o PATCH inclui filtro `ciclo_id=eq.X` e o POST cria com `ciclo_id` explícito.

### Trajetória Profissional — título, resultado financeiro e gráfico (commit 4519ee7)

**Migration 137:** `ALTER TABLE dev_historico ADD COLUMN IF NOT EXISTS resultado_valor NUMERIC` — campo numérico para resultado financeiro; nullable, sem impacto em outros módulos.

**`dpGravarTrajetoriaDP(avalId, snap, cicloId)`** — chamada ao concluir avaliação:
- `titulo` = nome do ciclo (`_dpCiclos.find(c => c.id === cicloId)?.nome`) — antes era string fixa
- Busca `dp_resultados → dp_resultados_bonus.valor_bonus` e grava em `resultado_valor`
- `descricao` = `"cargo · cicloNome · R$ valor"` quando há resultado financeiro
- `created_by = _nomeUsuario` (vem de `s.nome || s.email` via `getSession()`)
- Todos os selects de `dev_historico` na Trajetória incluem `resultado_valor`

**Gráfico `trRenderGraficoCiclos(avalList)`** — SVG inline em `trAbrirPerfil`:
- Lê `h.resultado_valor` (numérico) — nunca regex em texto
- `avalList`: avaliações com `resultado_valor != null`, ordem cronológica (`.slice().reverse()`)
- Renderizado acima da timeline, oculto quando não há dados
- 1 ponto = ponto único sem linha; 0 pontos = componente não renderizado

**Backfill setembro/2026 (executado em produção, 27/10/2026):**
- 73 registros em `dev_historico` atualizados: `titulo = dp_ciclos.nome`, `descricao += ' · R$ X,XX'`, `resultado_valor = dp_resultados_bonus.valor_bonus`
- Validado: `total=73, com_resultado_valor=73, menor_valor=200, maior_valor=400`
- Guard idempotente: Passo 2 usa `titulo = 'Avaliação de desempenho concluída'`; Passo 3 usa `resultado_valor IS NULL`

**D3 (responsável) — setembro:** avaliador não recuperável (`fn_get_usuarios_perfil()` retornou 0 linhas para `ciclos.avaliador_id`). `created_by` dos 73 registros permanece nulo. Futuros ciclos gravam `_nomeUsuario` automaticamente.

### Trajetória Profissional — cor por percentual de atingimento (commit 31238cb)

**Migration 138:** `ALTER TABLE dev_historico ADD COLUMN IF NOT EXISTS resultado_valor_max NUMERIC` — valor máximo possível do ciclo; nullable.

**`dpGravarTrajetoriaDP`** atualizado:
- Busca `SUM(vc.valor_se_sim)` de `dp_versao_criterios` via `_dpCiclos.find(c => c.id === cicloId)?.versao_id`
- Grava `resultado_valor_max` junto com `resultado_valor` em cada conclusão de avaliação

**`trCorAting(valor, max)`** — função auxiliar de cor:
- `pct >= 1.0` → verde `#047857`
- `pct >= 0.7` → âmbar `#b45309`
- `pct < 0.7` → vermelho `#dc2626`
- Sem `max` válido → fallback `var(--accent)`

**Timeline (`trRenderTimelineItens`):** para `avaliacao_concluida`, renderiza linha `"cargo · Resultado: R$ X,XX"` (cargo extraído do 1º segmento de `descricao`; R$ colorido por tier). Outros tipos (feedback, anotação) mantêm renderização original.

**Gráfico (`trRenderGraficoCiclos`):** cada ponto (`<circle>`) e o valor do último ciclo no cabeçalho usam `trCorAting` em vez de `var(--accent)` fixo.

**Todos os 4 selects** de `dev_historico` na Trajetória incluem `resultado_valor_max`.

**Backfill setembro/2026 (executado em produção, 27/10/2026):**
- 73 registros atualizados: `resultado_valor_max = 400`
- Validado: `total=73, com_max=73, menor_max=400, maior_max=400`

---

### Trajetória Profissional — observações por competência (commit 77db59b/31419e9/e67bd22)

**Fluxo de gravação:** `dpCalcularAvaliacao` inclui `observacao` no select de `dp_respostas` e `criterio_nome_snapshot` no select de `dp_versao_criterios`; propaga ambos em `critsComValor`, gravando em `dp_resultados_bonus.snapshot_criterios` (JSONB). Cobre conclusão normal e ajuste RH — ambos passam por `dpCalcularAvaliacao → dp_salvar_resultado` via RPC.

**Exibição na Trajetória:** `trAbrirPerfil` busca `dp_resultados + dp_resultados_bonus(snapshot_criterios)` para os `avaliacao_id`s do perfil e popula `_trSnapshotCriteriosMap` (variável de módulo: `avaliacao_id → [critérios com observação]`). `trRenderTimelineItens` renderiza `<details>` colapsável "Observações por competência (N)" apenas quando há observações — oculto caso contrário.

**⚠ Armadilha do embed PostgREST (fix commits c77e11d, 3f1a47e):** `dp_resultados_bonus.resultado_id` tem `UNIQUE` constraint → PostgREST retorna o embed como **objeto** (não array). Acesso **correto**: `row.dp_resultados_bonus?.snapshot_criterios` e `res?.[0]?.dp_resultados_bonus?.valor_bonus`. O acesso via `[0]` retorna `undefined` silenciosamente.

**Nomes dos critérios nos snapshots legados:** snapshots criados antes do fix tinham `nome: ""`. `trAbrirPerfil` resolve isso após montar `_trSnapshotCriteriosMap`: extrai `versao_id` dos ciclos via `_dpCiclos` (em memória), busca `dp_versao_criterios(criterio_nome_snapshot)` e preenche `c.nome` nos critérios com observação — sem alterar `dp_resultados_bonus`.

---

### Trajetória Profissional — performance (commits 5537612, d3a20d0)

**Problema 1:** `renderTrajetoria` refazia fetch completo de `dev_historico` a cada clique na aba; select trazia 10 campos desnecessários.

**Solução implementada:**
- `_trInicializado` (flag de módulo): fast path — se já carregado, `renderTrajetoria` apenas chama `trRenderLista()` sem nova requisição
- Select global reduzido a `matricula_colaborador,tipo,data` — suficiente para badges da lista e KPIs; perfil individual faz seu próprio fetch completo
- Invalidação automática: `dpGravarTrajetoriaDP` seta `_trInicializado = false` ao gravar novo registro, garantindo dados frescos após conclusão de avaliação

**O que NÃO foi implementado (risco de regressão):** lazy load do histórico — `trRenderLista` usa `_trHistoricoMap` para badges "N ciclos / N feedbacks"; remover o fetch global quebraria esses indicadores.

**Problema 2 (commit d3a20d0):** ao clicar em outro colaborador na lista, a view do perfil trocava de `display` mas `tr-perfil-resumo`, `tr-perfil-timeline` e `tr-perfil-form` continuavam com os dados do colaborador anterior até as duas queries (`dev_historico` + `dp_resultados`) retornarem — usuário via conteúdo desatualizado por 1–2 s.

**Solução:** `trAbrirPerfil` limpa os três elementos imediatamente após atualizar o breadcrumb, antes do primeiro `await`:
```js
if (_resumoEl) _resumoEl.innerHTML = '<div style="color:var(--text-ter);font-size:12px;padding:16px 0;text-align:center">Carregando...</div>';
if (_timelineEl) _timelineEl.innerHTML = '';
if (_formEl) _formEl.style.display = 'none';
```
As duas queries permanecem sequenciais (a segunda depende de `avalIds` da primeira — impossível paralelizar). O ganho é perceptual: a transição entre perfis é imediata para o usuário.

---

### Próxima feature — Análise por critério na Trajetória (aguarda 2º ciclo)

**Objetivo:** seção "Pontos de atenção" no perfil do colaborador, abaixo do gráfico, com três blocos:
- **Pontos fortes:** critérios respondidos "sim" em todos os ciclos disponíveis
- **Pontos de atenção:** critérios respondidos "não" em ≥2 ciclos consecutivos
- **Em observação:** critérios com variação (alternaram sim/não entre ciclos)

**Dados disponíveis:**
- `dp_respostas` — resposta por critério por avaliação (`versao_criterio_id`, `resposta_texto`)
- `dp_resultados_bonus.snapshot_criterios` — JSONB com `criterio_id`, `resposta`, `valor_apurado` (campo `nome` está vazio nos registros atuais — buscar nome via `dp_versao_criterios`)
- Critérios são por versão (`versao_id`); comparação cross-ciclo só é válida quando o mesmo modelo é usado

**Regra de exibição:** com 1 ciclo, exibe fotografia atual sem inferir tendência. Análise de recorrência aparece apenas com ≥2 ciclos do mesmo modelo concluídos. Nunca exibir conclusão sem evidência mínima de 2 ocorrências.

**Quando implementar:** após o segundo ciclo com o mesmo modelo (ex: Gratificação CD Outubro/2026) ser encerrado.

---

### Permissões por perfil na Trajetória Profissional (commit ade208f)

**Feedback/anotação — excluir na timeline:**

- `trRenderTimelineItens()`: calcula `podeExcluir` por item — só para tipos editáveis (`feedback_positivo`, `ponto_melhoria`, `anotacao`):
  - RH/admin: sempre pode
  - Gestor: apenas se `h.created_by === _nomeUsuario`
  - Diretoria: nunca
- `trExcluirFeedback(id)`: dupla proteção — guard frontend para Diretoria + consulta ao banco confirmando `created_by` antes do DELETE para Gestor (impede exclusão via console)
- `_trMatriculaAtual`: variável de estado que armazena a matrícula aberta em `trAbrirPerfil()`; usada pelo `trExcluirFeedback` para recarregar a timeline

**PDI — somente leitura para Diretoria:**

- `renderPDIHtml()`: constante `_pdiPodeEditar = (_perfil === 'rh' || 'admin' || 'gestor')` — oculta formulário de nova ação e botões de excluir para Diretoria
- `adicionarPDIItem()` e `deletePDIItem()`: guards bloqueiam Diretoria na camada de função
- `togglePDIItem()` (marcar como concluído): sem restrição de perfil

**Importante:** `dev_historico` não tem RLS habilitado (ver migration 135). Toda a proteção de exclusão de feedback é no frontend + verificação de `created_by` no banco antes do DELETE.

---

### Relatório Completo do Colaborador (commits 69db8ce / 495847a, 27/10/2026)

**Botão "Relatório completo"** aparece no breadcrumb da view de perfil da Trajetória Profissional após `trAbrirPerfil` carregar os dados. Código **único e compartilhado** entre RH, Gestor e Diretoria — sem ramificações por perfil.

**Como funciona:**
- `trGerarRelatorio(matricula)` — gera o relatório em memória e exibe overlay fullscreen `#trRelatorioOverlay`
- **Zero fetches adicionais**: todos os dados já estão em memória quando o botão é clicado:
  - `_trHistAtual` (hist do colaborador — todos os tipos, order desc)
  - `_trSnapshotCriteriosMap` (avaliacao_id → critérios **com observação** apenas)
  - `_dpCiclos` (para resolver nome do ciclo)
  - `_colaboradores` (admissão/cargo/setor)
- `trFecharRelatorio()` — fecha o overlay
- `window.print()` abre o diálogo de impressão com CSS `@media print`: `@page { size:A4; margin:20mm 25mm }`, tudo exceto `#trRelatorioOverlay` oculto

**Variáveis de módulo adicionadas:**
- `_trHistAtual = []` — populado ao final de `trAbrirPerfil`
- `_trSnapshotFullMap = {}` — mantido em memória; usado na expansão inline da timeline (todos os critérios) e internamente; o relatório usa `_trSnapshotCriteriosMap` (só critérios com observação)

**Estrutura do relatório:**
- Cabeçalho: avatar colorido, nome, cargo/setor, empresa, admissão + tempo na empresa, matrícula
- KPIs: ciclos D&P, registros de feedback, último resultado financeiro (colorido por % atingimento)
- Linha do tempo (mais recente → topo):
  - **Avaliação D&P:** resultado financeiro + lista compacta de observações por competência (`Nome — *comentário*`) — só critérios com observação; se não houver, a seção de observações é omitida
  - **Feedback positivo / Ponto de melhoria / Anotação:** título, texto (`descricao`), data, autor (`created_by` ou "—")
- `created_by` mostra "—" quando nulo (registros históricos de setembro/2026 não têm autor)
- Rodapé: data/hora de geração

**⚠ Limitação conhecida (intencional):** Gestor não tem acesso a `dp_resultados_bonus` (RLS) → `_trSnapshotCriteriosMap` fica vazio para o Gestor; observações por competência não aparecem no relatório dele. Tratar permissões em tarefa futura.

---

### Filtros da seção Trajetória Profissional (commits e891d71 / 4758fc6 / e2b3fb3 / 2975d22, 28/10/2026)

Localização: `sec-trajetoria`, ~L1258 de `index.html`.

**Filtros implementados:**
- **Nome:** `<input id="tr-filtro-nome">` com ícone lupa, botão X para limpar, foco automático
- **Setor:** dropdown customizado (sempre abre para baixo) com busca interna + X para limpar busca
- **Função/cargo:** dropdown customizado idem

**Variáveis de estado:** `_trFiltroNome`, `_trFiltroSetor`, `_trFiltroCargo` — aplicadas juntas em `trRenderLista()`.

**Dropdowns customizados (não usar `<select>` nativo — abre para cima dependendo do viewport):**
- `<select id="tr-filtro-setor|cargo">` ficam **ocultos** (`display:none`) — mantidos apenas para compatibilidade com JS existente que lê `.value` e popula `.options`
- Elemento visual: `<div class="tr-custom-select">` com botão trigger + `<div id="tr-filtro-X-list">` posicionado `top: calc(100% + 4px)` para sempre abrir para baixo
- Funções de controle: `trToggleDropdown(which)`, `trSelectOption(which, value, label)`, `trSyncDropdown(which)`, `trSyncDropdownActive(which, value)`, `trFilterDropdownItems(which, q)`
- `trSyncDropdown(which)` deve ser chamado após popular o select oculto com opções — já feito em `renderTrajetoria()` para ambos
- Campo de busca interno: `input.tr-dd-search` sticky no topo da lista; foco automático ao abrir; X aparece só quando há texto
- Fechar ao clicar fora: listener global `document.addEventListener('click', ...)` checa `.closest('.tr-custom-select')`
- **Fonte oficial do setor:** `_dpSetores` via `loadParamSetores()`
- **Fonte oficial do cargo:** `_colaboradores` (dinâmico, A-Z, sem duplicatas)

### Etapa 6 — Aba Resultados oculta para Gestor (commit d18613a)

**Local:** `dpAbrirDrawerCiclo` (~L4533 de `modulos/desenvolvimento/index.html`)

```js
// antes:
if (btnRes) btnRes.style.display = ativoOuEncerrado ? '' : 'none';
// depois:
if (btnRes) btnRes.style.display = (ativoOuEncerrado && _perfil !== 'gestor') ? '' : 'none';
```

Gestor não tem acesso à aba Resultados (nota final, conceito, bônus). RH/admin permanecem sem alteração.

---

### Trajetória Profissional — KPIs filtrados por equipe e registro de conclusão de PDI (28/10/2026)

#### KPIs da seção Trajetória — filtro por equipe do gestor

**Problema corrigido:** os 4 KPI cards (`trRenderKpis`) usavam dados globais (`registros`, `_trHistoricoMap`) sem filtrar pela equipe do gestor — exibiam números de toda a empresa para qualquer perfil.

**Solução:** `renderTrajetoria` agora constrói um `equipeSet` para o perfil gestor e filtra todas as contagens:

```js
let kpiRegistros = registros;
let kpiMatriculas = Object.keys(_trHistoricoMap);

if (_perfil === 'gestor' && _trGestorApelido) {
  const equipeSet = new Set(
    (_colaboradores || [])
      .filter(c => c.ativo !== false && (c.gestor || '').toLowerCase() === _trGestorApelido.toLowerCase())
      .map(c => c.matricula)
  );
  kpiRegistros  = registros.filter(r => equipeSet.has(r.matricula_colaborador));
  kpiMatriculas = Object.keys(_trHistoricoMap).filter(m => equipeSet.has(m));
}
```

- **Colaboradores com histórico D&P:** conta `kpiMatriculas.length` (apenas equipe do gestor)
- **Ciclos realizados:** para gestor = `distinct ciclo_id` de `avaliacao_concluida` na equipe; para RH/admin = `_dpCiclos` com `status='encerrado'`
- **Feedbacks recentes (90 dias):** filtra `kpiRegistros` por tipo e data
- **PDI ativo:** permanece como `—` (implementação futura separada)
- Select global de `dev_historico` agora inclui `ciclo_id` além de `matricula_colaborador,tipo,data`

#### Conclusão de PDI → registro em `dev_historico`

**Problema corrigido:** ao concluir um PDI pelo drawer, o evento não era gravado em `dev_historico` — não aparecia na linha do tempo da Trajetória Profissional.

**Solução em `pdiSalvarDrawer`:** captura `statusAnterior` antes de atualizar os campos; após o PATCH bem-sucedido, faz POST condicional:

```js
if (_pdiDrawerPlano.status === 'concluido' && statusAnterior !== 'concluido') {
  await fetch(`${SB_URL}/rest/v1/dev_historico`, {
    method: 'POST',
    headers: { ...HDR, Prefer: 'return=minimal' },
    body: JSON.stringify({
      matricula_colaborador: _pdiDrawerPlano.matricula_colaborador,
      modulo_origem: 'dp',
      tipo: 'pdi',
      titulo: `PDI concluído: ${_pdiDrawerPlano.titulo}`,
      descricao: _pdiDrawerPlano.gatilho ? `Gatilho: ${_pdiDrawerPlano.gatilho}` : null,
      data: hoje,
      created_by: _nomeUsuario || '—',
      avaliacao_id: _pdiDrawerPlano.avaliacao_id || null,
      ciclo_id: _pdiDrawerPlano.ciclo_id || null,
    })
  });
}
```

- Guard `statusAnterior !== 'concluido'` evita duplicatas ao salvar um PDI já concluído
- Falha silenciosa (`catch(_) {}`) — não bloqueia o save principal
- `return=minimal` evita SELECT após POST (reduz custo RLS)

---

### Trajetória Profissional — timeline expansível com accordion (28/10/2026)

**Motivação:** cada item da linha do tempo agora é clicável e expande detalhes inline, sem novas consultas ao banco. O antigo `<details>` "Observações por competência" foi removido e substituído por este sistema.

#### Funções novas

**`trBuildExpandHtml(h)`** — constrói o HTML de detalhes por tipo de registro:
- `avaliacao_concluida`: tabela de critérios com resposta (✓ Sim / ✗ Não) e observação, vinda de `_trSnapshotFullMap[h.avaliacao_id]` (TODOS os critérios, não só os com observação)
- `feedback_positivo` / `ponto_melhoria` / `anotacao`: exibe `h.descricao` e `h.created_by`
- `pdi`: busca em `_trPdiData` pelo `ciclo_id`, exibe gatilho, responsável e lista de ações com status ✓/○
- Retorna `''` quando não há dados → item não fica clicável

**`trToggleHistItem(idx)`** — toggle accordion:
- Abre o item clicado e fecha todos os outros (accordion: um aberto por vez)
- Rotaciona o chevron SVG 180° no item aberto
- Acessa `#tr-hi-{idx}` e o `.tr-hi-detail` dentro dele

#### `trRenderTimelineItens` atualizado

Cada item recebe:
- `id="tr-hi-N"` para o toggle
- `onclick="trToggleHistItem(N)"` e `cursor:pointer` somente quando `trBuildExpandHtml(h)` retorna conteúdo
- Chevron SVG no canto direito que rotaciona ao expandir
- `.tr-hi-detail` com `display:none` inicialmente
- `event.stopPropagation()` no botão Excluir para não acionar o toggle

**Dados usados (todos já em memória — zero fetches novos):**
- `_trSnapshotFullMap` → critérios de avaliação
- `_trPdiData` → planos PDI do colaborador
- `h.descricao`, `h.created_by` → feedbacks e anotações

---

## Correções e melhorias entregues (2026-10-15) — primeiro ciclo D&P

| Commit | O que foi feito |
|---|---|
| `3125ee8` | Fix dropdown elegibilidade "Por gestor": usa `param_gestor?ativo=eq.true&select=apelido,nome`; `opt.value = g.apelido` (antes: `usuarios_perfil.nome` → mismatch com `colaboradores.gestor`) |
| `5a48b78` | Fix `dpGerarPreviewParticipantes`: coluna `empresa` → `empresa_atuacao`, removida coluna `unidade` (inexistentes → HTTP 400 → array vazio silencioso) |
| `6791ef1` | Fix `loadColaboradores`: mesma correção de colunas — era fonte de picker vazio |
| `117215b` | Fix adicional de colunas após recarregamento do módulo |
| `57848b4` | Modal inline substituiu `confirm()` nativo do browser — usa CSS vars, fundo overlay, botões Cancelar/Confirmar estilizados |
| `dd10432` | Picker aplica `dpIsElegivel(c)` como filtro rígido para ciclos não-`todos`; badge "Equipe" removido |
| `a38c159` | `dpRenderInfoCiclo`: exibe "Por gestor — ORIEL LEITE RODRIGUES" em vez de `"por_gestor"` raw; usa `_dpParamGestores` |
| `f49e176` | `em_experiencia` adicionado ao select de `loadColaboradores` e `dpGerarPreviewParticipantes`; gravado no snapshot; picker e lista de participantes exibem badge âmbar "⏱ Em período de experiência" / "⏱ Em experiência" |
| `8993586` | Redesign visual do picker: cabeçalho + lupa + colunas alinhadas; `dpFecharPicker()` criado como helper que chama `dpRenderParticipantes()` |
| `690c32c` | UX picker: abre com estado vazio ("Digite um nome ou setor para buscar"); lista só aparece após digitar ≥1 caractere — elimina poluição visual de 88 itens ao abrir |
| `73e8ce8` | Botões "Gerar sugestão automática" e "+ Adicionar manualmente" movidos para `#dpParticipantesBotoes` (container fixo acima de `#dpParticipantesBody`); permanecem visíveis quando picker está aberto; `dpRenderParticipantes` controla `display` desse container via `botoes.style.display = readonly ? 'none' : 'flex'` |
| `8b10116` | `data_admissao` adicionado ao select de `loadColaboradores` e ao snapshot em `dpAdicionarColaboradores`; exibido nos cards como "Admissão: dd/mm/aaaa"; matrícula agora exibida como "Mat. 205" |
| `bd7f700` | Filtro por período do ciclo: `dpIsElegivelPeriodo` criado; aplicado em `dpIsElegivel` (picker) e `dpGerarPreviewParticipantes` (sugestão); `loadColaboradores` inclui `data_demissao`; merge retroativo de inativos em `dpAbrirDrawerCiclo`; sem `data_admissao` + ciclo com `data_fim` → bloqueado |

**Correção de dado no banco (2026-10-15):** `dp_ciclos` id `3462b8f0` — `elegibilidade_ids` atualizado para `["ORIEL"]` via PATCH com secret key (antes estava com nome completo "Oriel Capoia", incompatível com `colaboradores.gestor`).

**SQL executado em produção (2026-10-15):** snapshots dos 88 participantes já cadastrados atualizados com `data_admissao` via:
```sql
UPDATE dp_ciclo_participantes dcp
SET snapshot = dcp.snapshot || jsonb_build_object('data_admissao', c.data_admissao::text)
FROM colaboradores c
WHERE dcp.colaborador_id = c.id
  AND c.data_admissao IS NOT NULL
  AND (dcp.snapshot->>'data_admissao' IS NULL OR dcp.snapshot->>'data_admissao' = '');
```

## Correções e melhorias entregues (2026-10-14)

| Commit | O que foi feito |
|---|---|
| `9137cdc` | Removido `obs_obrigatoria` de todos os INSERTs em `dp_versao_criterios` (campo inexistente → PGRST204) |
| `9137cdc` | Default `tipo_resposta` trocado de `'escala'` para `'numerico'` (constraint `escala_obrigatoria` exige `escala_id` não-nulo quando escala) |
| `9137cdc` | Label "v?" no drawer corrigido: `_dpVersaoAtual.versao` → `_dpVersaoAtual.numero` |
| `9137cdc` | Checkbox `obs_obrigatoria` e header "Obs." removidos da tabela de critérios (campo não existe) |
| `bbc29f4` | Modal "Adicionar Critério" arrastável pelo título; reset ao reabrir |
| `9cfdab0` | UX: reordenação de abas, renome de colunas, fluxo Verificar e publicar unificado, helper texts |
| `274143c` | Aba Ciclos conectada ao motor dp_* — `renderCiclos()` reescrita para dp_ciclos; botão chama `dpAbrirModalCiclo()`; sec-avaliacoes legada restaurada para `renderColabList()` |
| `9da2c52` | UX aba Modelos: faixa de orientação ①②③, barra de status contextual no drawer (`dvStatusBar`), tab renomeada, dica "+ Novo bloco", coluna Escala oculta quando irrelevante, aviso no footer |
| `d9ee5b7` | Fix: `renderModelos()` chamado na inicialização — spinner infinito ao entrar no módulo corrigido |

## Estrutura de abas atual (pós-commits 2026-10-14)

| Aba | Tabelas | Status |
|---|---|---|
| Configurações | dp_tipos_avaliador, dp_tipos_calculo_config, dp_tabelas_conceito | Novo — funcional |
| Critérios | dp_criterios | Novo — funcional |
| **Modelos** | dp_modelos, dp_versoes, dp_versao_blocos, dp_versao_criterios | Novo — **aba padrão ao entrar** |
| **Ciclos** | dp_ciclos, dp_ciclo_participantes | Novo — conectado ao motor dp_* |
| Colaboradores · legado | dev_ciclos, dev_avaliacoes | Legado — preservado |
| Avaliações · legado | dev_ciclos, dev_avaliacoes | Legado — preservado |
| Minha Equipe | dp_ciclos, dp_avaliacoes, dp_respostas | Gestor — funcional |

## Regra de navegação: aba ativa ao inicializar

`sec-modelos` tem `class="sec active"` no HTML e `renderModelos()` é chamada no `init()` RH (última linha após o `Promise.all`). Ao alterar a aba padrão: (1) mudar `active` no HTML; (2) trocar `renderModelos()` pela função da nova aba no `init()`.

## Barra de status contextual — `dvStatusBar`

Div `id="dvStatusBar"` posicionada entre metadados do header e as abas do drawer de versão. Atualizada por `atualizarStatusBarVersao()`, chamada ao abrir o drawer e a cada `renderVersaoCriterios()`.

- Versão sem critérios: fundo vermelho suave, texto "Adicione pelo menos um critério antes de publicar."
- Versão com critérios, rascunho: fundo âmbar, texto "Versão em rascunho. Confirme e clique em Verificar e publicar."
- Versão publicada: fundo verde, texto "Versão publicada. Para alterar, crie uma nova versão a partir desta."

## Avaliação Individual (commit 62efde4, 2026-10-14)

Não há estrutura paralela — um ciclo com 1 participante é uma avaliação individual.

**Botão "Avaliação individual"** (secundário, ao lado de "Novo ciclo"):
- Chama `dpAbrirModalCicloIndividual()` → `dpAbrirModalCiclo()` + pré-define `tipo_elegibilidade='por_colaborador'` + chama `dpAtualizarElegibilidade()` + define placeholder de nome
- O RH seleciona 1 colaborador no picker, nomeia (ex: "Avaliação de Experiência — João Silva"), escolhe versão e segue o fluxo normal
- Histórico comparável garantido: ciclos futuros do mesmo colaborador com mesmo modelo retornam o resultado desse ciclo individual via `dp_fn_historico_criterio`

## Elegibilidade de ciclos (commit d81f2a0, 2026-10-14)

| Tipo | Filtro aplicado em `dpGerarPreviewParticipantes` | `elegibilidade_ids` salvo |
|---|---|---|
| `todos` | sem filtro | `null` |
| `por_setor` | `c.setor.includes(eleg0)` | `[nome_setor]` |
| `por_cargo` | `c.cargo.includes(eleg0)` | `[nome_cargo]` |
| `por_gestor` | `(c.gestor\|\|'').toLowerCase() === eleg0.toLowerCase()` (case-insensitive) | `[apelido_gestor]` |
| `por_colaborador` | `ids.has(c.id)` | `[id1, id2, ...]` (strings) |

- `elegIds` computado em `dpSalvarCiclo` antes de enviar ao banco — nunca mais `null` indevidamente
- `dpGerarPreviewParticipantes` lê sempre de `ciclo.elegibilidade_ids`, não de variáveis temporárias
- Select "Por gestor" populado de `param_gestor?ativo=eq.true&select=apelido,nome` (commit 3125ee8). `opt.value = g.apelido` (chave canônica), `opt.textContent = g.nome`. Cadeia completa: `dropdown → apelido salvo em elegibilidade_ids[0] → filtro compara com colaboradores.gestor ilike apelido`.
- `_colaboradores` carregado com `ativo=eq.true` e campos válidos confirmados: `id,matricula,nome,cargo,setor,empresa_atuacao,foto_url,gestor,ativo,em_experiencia,data_admissao,data_demissao`. Colunas **inexistentes** (causam HTTP 400 silenciado → array vazio): `situacao`, `empresa`, `unidade`. (commits ff6b380, 5a48b78, 6791ef1, 117215b, f49e176, 8b10116, bd7f700)
- Para ciclos retroativos (`data_fim < hoje`), `dpAbrirDrawerCiclo` faz GET adicional `ativo=eq.false&data_demissao=gte.data_inicio` e mescla inativos não-duplicados em `_colaboradores`. A sugestão automática (`dpGerarPreviewParticipantes`) usa `_colaboradores` diretamente e inclui esses inativos retroativos automaticamente.
- **`elegibilidade_ids`** é `TEXT[]` (não `UUID[]`) — alterado via SQL inline `ALTER TABLE dp_ciclos ALTER COLUMN elegibilidade_ids TYPE TEXT[] USING elegibilidade_ids::TEXT[]`. Armazena: apelido do gestor, nome do setor/cargo, IDs inteiros de colaboradores como string.
- **Dropdown Avaliador Responsável** usa `sbRpc('fn_get_usuarios_perfil')` (SECURITY DEFINER, JOINa auth.users) + filtro JS `u.perfil === 'gestor'`. `opt.value = u.user_id` (UUID). Não usar `usuarios_perfil.id` (BIGINT serial) nem `select=user_id` direto (pode retornar null para usuários sem auth vinculado). (commit 0c1536b, 2026-10-14)

**Armadilha HTML — valor de `<option>`:** Se `opt.value = null` ou `opt.value = undefined`, o HTML não seta o atributo `value` e o valor do option cai para `textContent` (o nome da pessoa). Sempre garantir que `u.user_id` é UUID válido antes de atribuir.

**Normalização de dados executada (2026-10-14, Fase 1):** 11 registros em `colaboradores.gestor` corrigidos para bater com `param_gestor.apelido` — Evandro (+4), Flávio (+2), Jander (+2), Juninho (+3). `Robson (R)` → CAPOIA: pendente confirmação.

**Bug corrigido (2026-10-14, commit dc9cb2b):** `dpGerarPreviewParticipantes` usava `situacao=eq.ativo` (coluna inexistente → 400 silencioso). Corrigido para `ativo=eq.true`.

## Funções auxiliares — Etapa 1 (ciclos/participantes)

### `dpIsElegivelPeriodo(c, ciclo)` — filtro por período do ciclo (commit bd7f700, 2026-10-15)

```js
function dpIsElegivelPeriodo(c, ciclo) {
  if (!ciclo) return false;
  const inicio = ciclo.data_inicio ? new Date(ciclo.data_inicio) : null;
  const fim    = ciclo.data_fim    ? new Date(ciclo.data_fim)    : null;
  if (!inicio && !fim) return true; // ciclo sem período = sem filtro de data
  const admissao = c.data_admissao ? new Date(c.data_admissao) : null;
  const demissao = c.data_demissao ? new Date(c.data_demissao) : null;
  // Sem data_admissao e ciclo com data_fim definida: não inclui automaticamente
  if (!admissao && fim) return false;
  // Admitido após o término do período
  if (admissao && fim && admissao > fim) return false;
  // Desligado antes do início do período
  if (demissao && inicio && demissao < inicio) return false;
  return true;
}
```

**Regras:**
- Colaborador sem `data_admissao` é **bloqueado** quando o ciclo tem `data_fim` (precisa ser adicionado manualmente com aprovação explícita)
- Limites **inclusivos**: admitido no último dia (`admissao === fim`) e desligado no primeiro dia (`demissao === inicio`) são elegíveis
- Ciclo sem `data_inicio` e sem `data_fim` não aplica filtro temporal

**Onde é chamada:**
- `dpIsElegivel(c)` — primeiro guard antes de qualquer filtro de tipo de elegibilidade (picker manual)
- `dpGerarPreviewParticipantes` — filtro aplicado em `_colaboradores` antes dos filtros de tipo (sugestão automática)
- Tanto picker quanto sugestão automática aplicam **exatamente a mesma regra** — sem divergência

### `dpIsElegivel(c)` — verifica se colaborador é elegível para o ciclo atual
```js
function dpIsElegivel(c) {
  const ciclo = _dpCicloAtual;
  if (!ciclo) return false;
  if (!dpIsElegivelPeriodo(c, ciclo)) return false; // ← filtro de período aplicado primeiro
  const eleg0 = (ciclo.elegibilidade_ids||[])[0] || '';
  if (ciclo.tipo_elegibilidade === 'todos') return true;
  if (ciclo.tipo_elegibilidade === 'por_gestor' && eleg0)
    return (c.gestor||'').toLowerCase() === eleg0.toLowerCase();
  if (ciclo.tipo_elegibilidade === 'por_setor' && eleg0)
    return (c.setor||'').toLowerCase().includes(eleg0.toLowerCase());
  if (ciclo.tipo_elegibilidade === 'por_cargo' && eleg0)
    return (c.cargo||'').toLowerCase().includes(eleg0.toLowerCase());
  if (ciclo.tipo_elegibilidade === 'por_colaborador')
    return (ciclo.elegibilidade_ids||[]).map(Number).includes(c.id);
  return false;
}
```
Aplicado como **filtro rígido** em `dpFiltrarPicker()` para ciclos não-`todos`. Garante que o picker manual só lista colaboradores elegíveis dentro do período — adição por exceção não existe.

### Destaque visual `em_experiencia` — regra atualizada (commits f49e176 / dc461c6 / 6680267, 27/10/2026)

- **Picker:** fundo âmbar suave `rgba(245,158,11,0.06)` + texto `#b45309` "⏱ Em período de experiência" abaixo do nome
- **Lista de participantes:** badge compacto `#b45309`/`rgba(245,158,11,0.15)` "⏱ Em experiência" ao lado do nome + fundo âmbar suave na linha
- **Regra:** colaboradores elegíveis são incluídos normalmente — o destaque é visual, não filtrante
- **NUNCA usar `em_experiencia` booleano diretamente para exibir o badge** — o campo pode estar desatualizado no banco. Usar sempre `isEmExperiencia(c)` ou `isEmExperienciaNoContexto(snap, cicloDataFim)`.

#### `isEmExperiencia(c)` — função presente em desenvolvimento, cadastro e ficha-render

```js
function isEmExperiencia(c) {
  const hoje = new Date(); hoje.setHours(0,0,0,0);
  const fimExp = (c.data_fim_experiencia || c.fimExperiencia) || null;
  if (fimExp) return new Date(fimExp) >= hoje;          // fonte confiável
  const admissao = (c.data_admissao || c.dataAdmissao) || null;
  if (admissao && (c.em_experiencia || c.periodoExp)) { // fallback 90d
    const fim = new Date(admissao);
    fim.setDate(fim.getDate() + 90);
    return fim >= hoje;
  }
  return false;
}
```

#### `isEmExperienciaNoContexto(snap, cicloDataFim)` — somente em desenvolvimento

Para ciclos históricos usa `cicloDataFim` como data de referência (não hoje) — preserva o significado do badge na época da avaliação. Se `cicloDataFim` for null/undefined, usa hoje (ciclo atual).

```js
// Ciclo atual:
const exp = isEmExperienciaNoContexto(snap, _dpCicloAtual?.data_fim);
// Ciclos históricos:
const exp = isEmExperienciaNoContexto(snap, ciclo.data_fim);
```

#### SELECT obrigatório em `loadColaboradores`

`data_fim_experiencia` e `data_admissao` devem estar no select — ambos são necessários para `isEmExperienciaNoContexto`.

#### Snapshot ao adicionar participante

```js
snapshot: {
  nome, matricula, empresa, setor, cargo, unidade,
  em_experiencia: !!c.em_experiencia,
  data_fim_experiencia: c.data_fim_experiencia || null,  // ← obrigatório
  data_admissao: c.data_admissao || null,
}
```

#### Migration 141 — executada em produção (27/10/2026)

Corrigiu 31 registros com `em_experiencia=true` e `data_fim_experiencia` no passado. Todos os colaboradores que já saíram do período tinham o booleano desatualizado. O sistema já não depende do booleano para exibir o badge (usa a data), mas a migration elimina inconsistência nos dados.

### `_dpParamGestores` e exibição de elegibilidade

```js
let _dpParamGestores = [];  // [{apelido, nome}] — carregado no init()
```
Carregado junto com outros dados no `init()`:
```js
sbGet('/rest/v1/param_gestor?ativo=eq.true&select=apelido,nome&order=apelido.asc')
  .then(r => { _dpParamGestores = r || []; })
```
Usado em `dpRenderInfoCiclo` para exibir "Por gestor — ORIEL LEITE RODRIGUES" em vez de `"por_gestor"`.

## Correções entregues (2026-10-15) — segurança e acesso gestor/diretoria

| Commit | O que foi feito |
|---|---|
| `3b5a0fb` | Correção 1: `init()` — seção `sec-gestor-dp` ativada ANTES de qualquer `await`; gestor nunca vê seções RH mesmo em caso de falha assíncrona |
| `3b5a0fb` | Correção 3: `initDpGestor()` lança erro explícito se `gestor_direto` não encontrado em `dp_tipos_avaliador`; `gestorDpAbrirFormAvaliacao` tem segunda guarda antes de criar avaliações |
| `a78b661` | Migration 119: SELECT em `dp_historico_eventos` para gestor (ciclos + avaliações próprias) |
| `a78b661` | Interface diretoria — `isDiretoria` adicionada ao `init()`; 5 pontos ocultam botões de ação para diretoria |

## D&P — "Não participa" — entrega completa (commits 5b7648b / 0c379d5, 2026-10-26)

### Problema original
Botão ⊘ no modal "Não participa deste ciclo" não gravava. Dois bugs independentes:

1. **Migrations não executadas no banco:** RPCs `dp_fn_marcar_nao_participa` e `dp_fn_reverter_nao_participa` (migration 124) retornavam PGRST202 ("function not found"). Migrations 122, 123, 125 e 124 foram executadas manualmente no Supabase Dashboard em 2026-10-26 (nessa ordem — 125 deve preceder 124 pois o enum `dp_evento_historico` precisa ter os valores antes das RPCs os usarem).

2. **`sbRpc` lançava `SyntaxError` em resposta VOID (commit 0c379d5):** RPCs VOID respondem HTTP 200 com corpo vazio. O código antigo fazia `r.json()` → `SyntaxError` → `catch` de `sbRpc` → `_sbLastError` setado → modal tratava como falha. Fix: `if (r.ok) { const t = await r.text(); return t ? JSON.parse(t) : null; }`.

3. **Modal fechava antes do RPC (commit 5b7648b):** overlay era removido ANTES da chamada `await sbRpc(...)`. Fix: modal fecha APÓS sucesso; erros aparecem no `#dpNpErro` (div inline acima dos botões) mantendo modal aberto.

### Ordem de execução obrigatória das migrations NP
122 → 123 → 125 → 124 (125 obrigatória antes de 124 — enum antes das RPCs)

### Funções NP no código

| Função | Linha aprox. | O que faz |
|---|---|---|
| `dpAbrirModalNaoParticipa(participanteId)` | ~7469 | Busca participante, filtra `_dpMotivosNaoParticipa.filter(m => m.ativo)`, overlay com select + textarea + `#dpNpErro` |
| `dpConfirmarNaoParticipa(participanteId)` | ~7503 | RPC → erro exibe `#dpNpErro` sem fechar → sucesso remove overlay, atualiza otimisticamente os dois arrays, re-renderiza |
| `dpReverterNaoParticipa(participanteId)` | ~7547 | RPC reverter → em erro toast; em sucesso atualiza estado e re-renderiza |
| `loadDpMotivosNaoParticipa()` | ~3070 | GET `dp_param_motivos_nao_participacao?order=criado_em.asc&select=*` → `_dpMotivosNaoParticipa[]` |

Variável: `let _dpMotivosNaoParticipa = []` — carregada no init RH e Gestor se vazia.

---

## Melhoria: "Não participará" direto na aba Participantes (commit c30e31e, 2026-10-16)

### O que foi adicionado

`dpRenderParticipantes` passou a exibir controles de não participação diretamente na aba Participantes do drawer RH, reutilizando toda a infraestrutura existente (modal, RPCs, permissões).

### Regra de exibição

```js
const podeNP = opts.readonly !== true &&
               (s === 'aberto' || s === 'em_andamento') &&
               (_perfil === 'rh' || _perfil === 'admin');
```

- `opts.readonly !== true` → exclui visão do gestor (que passa `readonly: true` explicitamente)
- Ciclos em `rascunho` não exibem os controles (a elegibilidade está sendo montada)
- Gestor não tem acesso pelos Participantes — continua podendo marcar pela aba Avaliações (⊘) quando `_podeMarcarNP` permite

### Visual por estado

| Estado do participante | O que aparece na linha |
|---|---|
| Ativo | Botão ⊘ (28×28px, tooltip "Marcar como não participante") |
| Marcado como NP | Badge cinza "⊘ Não participa" + observação em itálico + botão "Reverter" |

### Contador de cabeçalho

`"X participante(s) ativo(s) · Y não participam"` substituiu o simples `"N participante(s)"`.

### Sincronização entre abas

`dpConfirmarNaoParticipa` e `dpReverterNaoParticipa` agora chamam `dpRenderParticipantes()` após concluir — ambas as abas ficam consistentes sem recarregar o drawer.

### Sem alterações na aba Avaliações

Todo o comportamento existente foi preservado: `_ativos`, `_naoParticipa`, `_avalsAtivas`, seção "Não participam deste ciclo", contagens de pendentes, encerramento — nada foi modificado.

---

## Nome do colaborador clicável na aba Avaliações (commit `2725b25`, out/2026)

O nome do colaborador na lista de avaliações (função `dpRenderAvaliacoes`) agora é clicável, com comportamento dependente do status:

| Status | Clique no nome | Equivalente ao botão |
|---|---|---|
| Não iniciada / Em andamento / Respondida | `dpAbrirFormAvaliacao(p.id)` via `_onAvaliarFn` | Avaliar (clipboard) |
| Concluída | `dpAbrirFormAvaliacaoReadonly(p.id)` | Visualizar (olho) |
| Não participante | Sem ação | — |

**Visual:** `text-decoration: underline` discreto (cor `var(--border)`) + `cursor: pointer`; hover muda a cor do nome para `var(--blue)`. Botões de ação originais (Avaliar, Olho, Concluir, Editar, ⊘) **preservados e inalterados**.

**Escopo:** funciona em RH e Gestor — ambos usam `dpRenderAvaliacoes` com `_onAvaliarFn` como parâmetro, então o comportamento é herdado corretamente em cada visão.

**Implementação:** ternário inline no template literal da linha ~5920 em `dpRenderAvaliacoes`. Sem nova função, sem duplicação de lógica.

---

## Fix: status não atualizava na lista após salvar (commit `ffc789d`, out/2026)

**Causa:** `salvarAvaliacao` atualizava `_dpAvaliacoes` em memória corretamente, mas após `fecharFormAval()` nenhuma função re-renderizava a lista. O HTML da aba Avaliações mostrava o snapshot anterior até a próxima entrada no ciclo.

**Correção:** uma linha adicionada após `fecharFormAval()` em `salvarAvaliacao`:
```js
fecharFormAval();
_dpRenderAvaliacoesComFiltro(); // redesenha a lista com status já em memória
```

**Comportamento:** sem requisição ao banco — usa `_dpAvaliacoes` já atualizado na etapa 5. Filtros ativos são respeitados. Status "Respondida" aparece imediatamente quando todos os critérios estão respondidos; "Em andamento" se incompleto.

---

## Fix: status da avaliação não atualizava na lista do Gestor (commit `ab31288`, out/2026)

**Causa raiz:** Após salvar avaliação, `dpLoadAvaliacoes` recarregava `_dpAvaliacoes` e renderizava via `_dpRenderAvaliacoesComFiltro()` — mas essa função usa o container `dpAvaliacoesBody` (RH). No contexto do Gestor, o container visível é `gdptab-avaliacoes` e o mirror `_gdpAvaliacoes` não era atualizado.

**Correção:** No final de `salvarAvaliacao`, após o reload, verifica `_gdpCicloAtual`; se ativo, sincroniza `_gdpAvaliacoes = _dpAvaliacoes` e re-renderiza `gdptab-avaliacoes` preservando filtros de nome, cargo e status.

**Padrão confirmado:** Existem duas funções `salvarAvaliacao` no arquivo — linha ~2154 (legado, tabela `dev_avaliacoes`) e linha ~6561 (motor `dp_*`, com fix aplicado). O botão do formulário moderno chama sempre a segunda.

---

## KPI "Não participam" clicável na aba Avaliações (commits `ab31288`, `125786f`, `06572e6`, out/2026)

Novo chip KPI interativo ao lado dos status existentes (Não iniciada / Em andamento / Respondida / Concluída), implementado em ambas as visões (RH e Gestor) **sem alterações no banco**.

### Funções envolvidas

| Função | O que faz |
|---|---|
| `_dpStatusCounts(participantes, avaliacoes)` | Retorna `{ nao_iniciada, em_andamento, respondida, concluida, nao_participa }` — o 5º contador soma `participantes.filter(p => p.nao_participa).length`. **Usa Maps internos** (`avalByPartId`, `avalByColabId`) para lookup O(1) e consistência com `dpRenderAvaliacoes` (última vence em chave duplicada) |
| `_dpStatusChipsHtml(counts, filtroAtivo)` | Gera o HTML dos 5 chips em grid `repeat(5,1fr)`; chip "Não participam" tem cor vermelha (`#DC2626`) e `labelSize: '9px'` para caber sem corte |
| `_dpFiltrarPorStatus(lista, status, avaliacoes)` | Quando `status === 'nao_participa'`: retorna `lista.filter(p => p.nao_participa)`. Para qualquer outro status: **constrói Maps** `avalByPartId`/`avalByColabId` antes do loop (idêntico a `dpRenderAvaliacoes`) para garantir que o mesmo registro de avaliação seja usado no filtro e na renderização |
| `_dpRenderAvaliacoesComFiltro()` | Branch triplo: `=== 'nao_participa'` → só NP; `else if (status)` → só ativos com aquele status (sem concat NP); sem filtro → todos ativos + seção NP no rodapé |
| `gestorDpShowTab('avaliacoes')` | Mesma lógica de branch triplo para o container `gdptab-avaliacoes` |

### Comportamento dos filtros de status

| Filtro ativo | Quem aparece |
|---|---|
| Nenhum | Todos os ativos + seção "Não participam" separada no rodapé |
| Em andamento / Respondida / Não iniciada / Concluída | Somente os ativos com aquele status — **sem** seção NP |
| Não participam | Somente a seção NP (com motivo + observação) — sem ativos |

**Regra crítica:** nunca fazer `.concat(naoParticipa)` no branch `else if (filtroStatus)` — isso fazia não-participantes aparecerem junto a resultados de status específicos. A seção NP só é incluída no array quando `filtroStatus` está vazio.

### Visual do chip "Não participam"

- `bgOff: '#FFF5F5'`, `bgOn: '#FEE2E2'`, `numOff: '#DC2626'`, `numOn: '#991B1B'`, `ring: '#EF4444'`, `labelSize: '9px'`
- CSS das linhas de não participantes: `.dp-np-row` com borda esquerda vermelha (`#EF4444`), fundo `#FFF5F5`
- `.dp-np-badge`: texto vermelho (`#DC2626`), fundo `#FEE2E2`, borda `#FECACA`

### ⚠ Regra: Maps em lookup de avaliação por status

`_dpFiltrarPorStatus`, `_dpStatusCounts` e `dpRenderAvaliacoes` devem sempre usar a mesma lógica de lookup: `new Map(avaliacoes.map(a => [a.participante_id, a]))` (e fallback `colaborador_id` se existir na tabela). **Nunca usar `Array.find`** nessas funções — quando há dois registros com a mesma chave, `find` retorna o primeiro e `Map` retorna o último, causando divergência entre filtro e renderização. Contexto: `dp_avaliacoes` não tem coluna `colaborador_id`; o Map por `colaborador_id` é inócuo mas mantido para robustez futura.
- `.dp-np-section-header`: vermelho (`#B91C1C`), uppercase, `border-top:2px solid #FECACA`

### Filtros de nome e cargo

Continuam funcionando normalmente com todos os filtros de status — `_dpFiltrarParticipantes` é aplicado antes de qualquer branch de status.

---

## Fix: filtro de status exibia não participantes indevidamente (commit `6d5bd84`, out/2026)

**Sintoma:** clicar no KPI "Em andamento" mostrava o participante correto (Leandro Loyola) mais os 6 não participantes abaixo — como se o filtro "Não participam" estivesse ativo ao mesmo tempo.

**Causa:** o branch `else if (_dpAvalFiltroStatus)` terminava com `.concat(naoParticipa)` nos três pontos de renderização. Isso anexava sempre todos os não-participantes ao resultado de qualquer filtro de status ativo.

**Correção (3 locais):**

| Local | Linha aprox. | O que mudou |
|---|---|---|
| `_dpRenderAvaliacoesComFiltro` | ~5834 | Removido `.concat(naoParticipa)` do `else if`; variável órfã `const naoParticipa` também removida |
| `salvarAvaliacao` (sync gestor) | ~6669 | Removido `.concat(naoP)`; variável órfã `const naoP` também removida |
| `gestorDpShowTab` (aba avaliacoes) | ~7889 | Removido `.concat(naoParticipa)`; variável órfã também removida |

---

## Fix: 409 Conflict ao salvar avaliação retomada (commit `a68631e`, out/2026)

**Causa:** `sbUpsert` em `dp_respostas` usava `Prefer: resolution=merge-duplicates` sem indicar qual constraint usar. O PostgREST tentava resolver conflitos pela PK (`id`), que não estava no payload → tentativa de INSERT puro → 409 na constraint `UNIQUE (avaliacao_id, versao_criterio_id)`.

**Correção:** adicionado `?on_conflict=avaliacao_id,versao_criterio_id` na URL da chamada (~linha 6620):
```js
// antes
await sbUpsert('/rest/v1/dp_respostas', payloads);
// depois
await sbUpsert('/rest/v1/dp_respostas?on_conflict=avaliacao_id,versao_criterio_id', payloads);
```

**Efeito:** PostgREST usa a constraint correta → INSERT para respostas novas, UPDATE para existentes. Avaliações novas (sem respostas anteriores) não são afetadas. Trigger `trg_resposta_snapshot` só dispara em INSERT — comportamento preservado.

**Armadilha:** ao criar novas tabelas com upsert via `sbUpsert`, sempre incluir `?on_conflict=<colunas_da_unique>` na URL. Sem isso, o `resolution=merge-duplicates` usa a PK implicitamente e falha se o payload não inclui o `id`.

---

## Feature: "Não participa deste ciclo" (commit de05db4, 2026-10-15)

### Visão geral

Permite marcar um participante como não participante em um ciclo D&P (afastamento, demissão prevista etc.), com motivo obrigatório, histórico rastreável e reversível. O participante marcado é **excluído** de todos os cálculos (pendentes, médias, resultados, exportação, encerramento), sem deletar avaliações existentes.

### Regras de negócio

- **Gestor**: só para participantes de ciclos sob sua responsabilidade (`auth_avaliador_ciclo_ids()`)
- **Motivo**: obrigatório; selecionado de `dp_param_motivos_nao_participacao`; snapshot do texto salvo em `nao_participa_motivo` (imutável mesmo se motivo for inativado)
- **Avaliações existentes**: preservadas no banco (trigger só bloqueia INSERT novo)
- **Sem nota zero**: participante não entra em nenhum cálculo, médio ou pendência
- **Reversível**: `dp_fn_reverter_nao_participa` limpa os 6 campos; histórico anterior preservado
- **Rastreabilidade**: todo marcação/reversão registrada em `dp_historico_eventos` (`nao_participa_marcado` / `nao_participa_revertido`) com motivo, observação, quem e quando

### Tabela `dp_param_motivos_nao_participacao`

```sql
id          UUID PK
descricao   TEXT NOT NULL
ativo       BOOLEAN NOT NULL DEFAULT TRUE
criado_em   TIMESTAMPTZ DEFAULT NOW()
```

4 seeds: "Demissão prevista", "Afastamento médico", "Licença", "Outro". Inativação via toggle (nunca DELETE físico).

### Variável de estado

```js
let _dpMotivosNaoParticipa = [];  // carregado em dpAbrirDrawerCiclo e renderConfiguracoes
```

### Funções JS

| Função | O que faz |
|---|---|
| `loadDpMotivosNaoParticipa()` | GET `dp_param_motivos_nao_participacao?order=criado_em.asc&select=*` → `_dpMotivosNaoParticipa` |
| `dpAbrirModalNaoParticipa(participanteId)` | Cria overlay modal com select de motivos (ativos) + textarea observação |
| `dpConfirmarNaoParticipa(participanteId)` | Lê motivo selecionado (id + snapshot de texto); chama `sbRpc('dp_fn_marcar_nao_participa', {...})`; atualiza `_dpParticipantes` em memória; chama `dpRenderAvaliacoes()` |
| `dpReverterNaoParticipa(participanteId)` | Chama `sbRpc('dp_fn_reverter_nao_participa', {...})`; limpa campos no `_dpParticipantes` em memória; chama `dpRenderAvaliacoes()` |
| `renderMotivosNaoParticipa()` | Card CRUD de motivos na aba Configurações (toggle ativo/inativo + adicionar novo) |
| `dpSalvarMotivoNaoParticipa(id, campo, valor)` | sbPatch para atualizar motivo no banco + array local |
| `dpAdicionarMotivoNaoParticipa()` | sbPost para criar novo motivo + push no array + rerender |

### Impacto em funções existentes

| Função | Alteração |
|---|---|
| `dpRenderAvaliacoes(opts)` | Separa `_ativos` e `_naoParticipa`; filtra `_avalsAtivas` excluindo npIds; renderiza seção inferior "Não participam deste ciclo" com botão Reverter; botão ⊘ em cada ativo para marcar |
| `_dpSidebarAvalCounts` (sidebar) | 2 queries paralelas (`dp_avaliacoes` + `dp_ciclo_participantes`) → filtra npIds antes de contar pendentes |
| `dpRenderResultados()` | `_partAtivos` e `_partNP` separados; cálculos usam só `_partAtivos`; seção informativa no final para NP |
| `dpCalcularTodos()` | Filtra `npIds` antes de processar pendentes |
| `dpExportarResultados()` | NP recebem `npRow:true` → linha cinza itálico com "Não participou" + motivo como conceito |
| `dpAbrirFormAvaliacao` | Guard: se `part.nao_participa` → toast + return (não abre formulário) |
| `dpAbrirDrawerCiclo` | Chama `loadDpMotivosNaoParticipa()` se `_dpMotivosNaoParticipa.length === 0` |
| `renderConfiguracoes()` | `loadDpMotivosNaoParticipa()` no `Promise.all`; novo card "Motivos de não participação" |

### CSS adicionado

```css
.dp-np-row { display:flex;align-items:center;gap:10px;padding:10px 12px;border-bottom:1px solid var(--border-light);background:rgba(107,114,128,0.05); }
.dp-np-badge { font-size:10px;font-weight:600;color:#6B7280;background:rgba(107,114,128,0.12);border:1px solid rgba(107,114,128,0.25);border-radius:4px;padding:1px 5px;white-space:nowrap;flex-shrink:0; }
.dp-np-section-header { font-size:11px;font-weight:600;color:var(--text-ter);text-transform:uppercase;letter-spacing:.5px;padding:10px 12px 4px;border-top:1px solid var(--border); }
```

### Novos tipos em `dp_evento_historico` ENUM

`nao_participa_marcado` e `nao_participa_revertido` — adicionados via **migration 125** (`ALTER TYPE dp_evento_historico ADD VALUE IF NOT EXISTS`). A migration 124 usava esses valores nas RPCs mas esqueceu de adicioná-los ao ENUM — causava HTTP 400. Se recriar o ENUM, incluir esses dois valores.

---

## Melhorias no formulário de avaliação (commit bd11018, 2026-10-16)

### 1. Foto do colaborador no header

- Avatar circular 40px (`#formAvalAvatar`, classe `.modal-aval-avatar`) exibido ao lado esquerdo das setas
- `.modal-aval-header-info`: `justify-content:flex-start` + `text-align:left` no container de nome/cargo — explícitos para evitar herança acidental
- Iniciais como fallback imediato; foto carregada async sem bloquear abertura
- Helper `_dpRenderAvalAvatar(fotoUrl, nome)` — se `fotoUrl` presente insere `<img>` com `onerror` fallback; senão, insere `_dpAvalIniciais(nome)`
- **Fonte da foto (commit 85cc945):** busca primeiro em memória (`_colaboradores`, populada na init RH); se vazio (visão Gestor) faz fetch de `/rest/v1/colaboradores?id=eq.${colabId}&select=foto_url`; comparação usa `Number()` em ambos os lados para evitar mismatch int/string
- **Atenção:** `_colaboradores` só é populada no path RH (não em `initDpGestor`); o fallback async REST garante foto no Gestor também

### 2. Setas de navegação entre colaboradores

- `_dpFormNavList` e `_dpFormNavIdx` — estado de navegação limpo em `fecharFormAval()`
- RH: auto-constrói lista respeitando filtros ativos (`_dpFiltrarParticipantes`); fallback para todos os ativos se resultado vazio
- Gestor: `gestorDpAbrirFormAvaliacao` constrói navList filtrada por `_gdpAvalFiltroNome` + `_gdpAvalFiltroCargos`; fallback para todos os ativos se resultado vazio
- Setas `#formAvalPrev` / `#formAvalNext` ocultas quando lista tem ≤1 item; primeira/última desabilitadas
- Contador `#formAvalCounter` mostra `"N / total"` quando navegação ativa
- `dpNavForm(delta)` — antes de navegar: detecta mudanças (`_dpFormTemAlteracoes`); se houver, salva via `_dpSalvarParaNavegar()`; se save falhar, permanece na avaliação atual (toast de erro); só então chama `dpAbrirFormAvaliacao(nextId)` reusando `_dpFormNavList`

### 3. Info ícone — bloco inline (corrige clipping)

**Problema:** `.aval-info { position:absolute }` dentro de `.modal-aval-body { overflow-y:auto }` — o popup era clipado invisível.

**Solução:** bloco `.aval-info-expand` como **irmão** do `.aval-card` no DOM (não filho), fora do contexto `overflow:auto`. `dpToggleInfo(vcId)` agora usa `id="info_exp_${vcId}"` (era `info_${vcId}`).

```css
.aval-info-expand { display:none; padding:8px 16px 10px 50px; background:var(--bg); border-bottom:1px solid var(--border-light); }
.aval-info-expand.open { display:block; }
```

### CSS do header — classes novas

```css
.modal-aval-nav-btn        /* botões < > — 28px, hover accent, disabled opacity 0.3 */
.modal-aval-header-info    /* flex 1, avatar + texto */
.modal-aval-avatar         /* 40px circular, background accent, overflow:hidden */
.modal-aval-nav-counter    /* "N / total", 11px, text-ter */
```

### HTML do header (overlay `#formAvalOverlay`)

```html
<div class="modal-aval-header-row">
  <button id="formAvalPrev" class="modal-aval-nav-btn" onclick="dpNavForm(-1)">‹</button>
  <div class="modal-aval-header-info">
    <div id="formAvalAvatar" class="modal-aval-avatar"></div>
    <div><div id="formAvalTitulo">…</div><div id="formAvalSub">…</div></div>
  </div>
  <span id="formAvalCounter" class="modal-aval-nav-counter"></span>
  <button id="formAvalNext" class="modal-aval-nav-btn" onclick="dpNavForm(1)">›</button>
  <button class="btn btn-secondary btn-sm" onclick="fecharFormAval()">Fechar</button>
</div>
```

---

## Filtros da aba Avaliações (commits 1dc4d94, 191f100, 432ae11 — 2026-10-16)

### Arquitetura

**Princípio:** RH e Gestor compartilham a mesma função de renderização (`dpRenderAvaliacoes`) e o mesmo componente de dropdown. Diferenças controladas por variáveis de estado isoladas por perfil.

### Estado

| Variável | Perfil | Tipo | Descrição |
|---|---|---|---|
| `_dpAvalFiltroNome` | RH | string | Filtro de busca por nome |
| `_dpAvalFiltroCargos` | RH | Set | Cargos selecionados no multi-select |
| `_gdpAvalFiltroNome` | Gestor | string | Filtro de busca por nome |
| `_gdpAvalFiltroCargos` | Gestor | Set | Cargos selecionados no multi-select |

Resetados em `dpFecharDrawerCiclo()` (RH) e `gestorDpFecharDrawer()` (Gestor) via `new Set()`.

### Funções

| Função | Descrição |
|---|---|
| `_dpFiltrarParticipantes(lista, nome, cargos)` | Utilitária compartilhada — filtra por nome (substring) e `Set.has(cargo)` |
| `_dpRenderAvaliacoesComFiltro()` | RH: aplica filtros e chama `dpRenderAvaliacoes` com `prefixHtml + participants + hideAvaliarWhenDone:true` |
| `_dpCargoDropdownHtml(ddId, cargos, selecionados)` | Gera HTML do dropdown multi-select; label dinâmico: "Todos os cargos" / cargo único / "N cargos"; ✕ inline no botão quando há seleção (`stopPropagation` para não abrir menu); "Limpar seleção" no rodapé do menu |
| `_dpCargoToggleDd(ddId)` | Abre/fecha dropdown; fecha ao clicar fora via listener no `document` |
| `_dpCargoToggle(ddId, cargo, checked)` | Toggle checkbox: atualiza Set (RH ou Gestor por `ddId`) e re-renderiza |
| `_dpCargoClear(ddId)` | Limpa Set e re-renderiza |
| `_dpFiltrosHtml()` | RH: input em `.gdp-aval-search-wrap` com ✕ (`.gdp-aval-search-clear`, `id=dpNomeBusca`) + dropdown (ddId `dpCargoDd`) |
| `_gdpFiltrosHtml()` | Gestor: mesma estrutura (input `id=gdpNomeBusca`, ddId `gdpCargoDd`) |

### CSS — classes dos filtros

| Classe | Descrição |
|---|---|
| `.gdp-aval-filtros` | Flex wrapper da barra de filtros; `gap:8px; flex-wrap:wrap` |
| `.gdp-aval-search-wrap` | Wrapper relativo do input; `flex:1; min-width:140px` |
| `.gdp-aval-search` | Input de busca; padding direito para o ✕ |
| `.gdp-aval-search-clear` | ✕ absoluto à direita; `display:none` por padrão; exibido inline quando há texto via `style="display:block"` |
| `.gdp-cargo-dd` | Wrapper relativo; `min-width:190px; flex-shrink:0`; `.open` controla visibilidade do menu |
| `.gdp-cargo-btn` | Botão disparador; `.active` quando há seleção |
| `.gdp-cargo-x` | ✕ inline no botão disparador; visível só quando `nSel > 0` |
| `.gdp-cargo-menu` | `display:none` → `display:block` quando `.open`; `max-height:260px; overflow-y:auto` |
| `.gdp-cargo-item` | `<label>` com checkbox; `hover: background var(--bg)` |
| `.gdp-cargo-clear` | Link "Limpar seleção" no rodapé do menu |

### Foco restaurado no input (commit 432ae11)

`dpRenderAvaliacoes` salva `document.activeElement.id` e `selectionStart` antes de substituir `el.innerHTML`. Após a substituição, localiza o elemento pelo id salvo e chama `focus()` + `setSelectionRange()`. Evita que o cursor suma a cada letra digitada na busca por nome.

### Navegação respeita filtros

`dpAbrirFormAvaliacao` (auto-build RH) e `gestorDpAbrirFormAvaliacao` constroem a navList chamando `_dpFiltrarParticipantes` com os filtros ativos no momento da abertura. Se o resultado for vazio, fallback para todos os participantes ativos (garante que o colaborador clicado sempre esteja na navList).

**Fix commit `eab7e09` (2026-10-26):** a navList RH também aplica `_dpAvalFiltroStatus` — se um chip de status estiver ativo ("Em andamento", "Não iniciada", "Concluída"), a construção automática chama `_dpFiltrarPorStatus(base, _dpAvalFiltroStatus, _dpAvaliacoes)` após o filtro de nome/cargo. Antes disso, as setas percorriam todos os participantes independentemente do card selecionado. O caso `nao_participa` é excluído (card não abre formulário).

---

## Arquitetura de Performance (2026-10-16, commits fca3346 / a96bea9 / 4671245)

### Contexto

O módulo D&P apresentava latência perceptível em múltiplas interações (abertura do drawer, abertura do formulário de avaliação, navegação entre colaboradores). Diagnóstico completo e otimizações aplicadas em sessão de 2026-10-16.

### Padrão 1 — Cache de dados estáticos do formulário (`_dpFormCache`)

`dpAbrirFormAvaliacao` buscava `dp_versao_criterios`, `dp_criterios`, `dp_escalas`, `dp_escala_opcoes` e `dp_versoes` a cada colaborador aberto, mesmo sendo dados imutáveis (versão publicada não muda).

**Fix:** na primeira abertura de cada `versaoId`, os dados são armazenados em `_dpFormCache[versaoId]`. Nas aberturas seguintes, o cache é usado sem round-trip. **Invalidação:** `_dpFormCache = {}` em `dpFecharDrawerCiclo()` e `gestorDpFecharDrawer()`.

**Cache miss — queries em paralelo:**
```js
const [vc, respsEarly] = await Promise.all([
  sbGet(`/rest/v1/dp_versao_criterios?versao_id=eq.${versaoId}&order=ordem.asc&select=*`),
  sbGet(`/rest/v1/dp_respostas?avaliacao_id=eq.${aval.id}&select=*`)
]);
_dpRespostasAtual = respsEarly || [];
_respostasJaBuscadas = true; // flag local para não re-buscar respostas adiante
// dp_criterios + dp_escalas + dp_escala_opcoes + dp_versoes em Promise.all
_dpFormCache[versaoId] = { versaoCrits: _dpVersaoCritsParaForm, modeloId };
```

### Padrão 2 — RPC em lote para histórico (`dp_fn_historico_criterio_batch`)

Antes: N chamadas paralelas `sbRpc('dp_fn_historico_criterio', {...})` — 1 round-trip por critério (10 critérios = 10 requisições simultâneas).

**Fix (migration 128):** `dp_fn_historico_criterio_batch` executa o loop server-side e retorna todos os históricos em uma única chamada HTTP. **Fallback automático:** se a RPC retornar `null` (migration não executada), cai nas N chamadas individuais.

```js
const [resps, batch] = await Promise.all([
  _respostasJaBuscadas ? Promise.resolve(_dpRespostasAtual) : sbGet(...dp_respostas...),
  (modeloId && part.colaborador_id)
    ? sbRpc('dp_fn_historico_criterio_batch', {
        p_versao_id: versaoId, p_colaborador_id: part.colaborador_id, p_ciclo_atual_id: _dpCicloAtual.id
      })
    : Promise.resolve(null)
]);
if (batch && Array.isArray(batch)) {
  batch.forEach(row => { _dpHistoricoCriterios[row.versao_criterio_id] = row.resultado; });
} else if (modeloId && part.colaborador_id) {
  // fallback: N chamadas individuais
}
```

### Padrão 3 — Guards para recarregamento de abas

`dpShowDcTab` chamava a função de carregamento a cada troca de aba, mesmo que os dados já estivessem carregados.

**Fix:** guards por `cicloId` — só recarrega se o ciclo mudou:
```js
if (id === 'resultados' && _dpResultadosCicloId !== cicloId) dpLoadResultados(cicloId);
if (id === 'historico'  && _dpHistoricoCarregadoCicloId !== cicloId) dpLoadHistorico(cicloId);
```
`dpLoadResultados` e `dpLoadHistorico` atualizam `_dpResultadosCicloId` e `_dpHistoricoCarregadoCicloId` ao concluir. Invalidados em `dpFecharDrawerCiclo()` e `gestorDpFecharDrawer()`.

### Padrão 4 — Cache de ciclos do Gestor (`_gdpCiclosCarregados`)

`gestorDpAbrirDrawer` buscava ciclo + versão no banco mesmo quando `gestorDpLoadCiclos` já tinha esses dados em memória.

**Fix:** `gestorDpRenderCiclos` salva `_gdpCiclosCarregados = enriquecidos`. Em `gestorDpAbrirDrawer`:
```js
const cicloCache = _gdpCiclosCarregados.find(c => c.id === cicloId);
if (cicloCache) {
  // Normalização: gestorDpLoadCiclos salva como .dp_versoes; motor usa .versao
  _gdpCicloAtual = { ...cicloCache, versao: cicloCache.dp_versoes || cicloCache.versao };
} else {
  // fallback: busca no banco
}
```

### Padrão 5 — PostgREST embedding para resultados + bônus

`dpLoadResultados` / `gestorDpLoadResultados` faziam 2 queries sequenciais (`dp_resultados` → `dp_resultados_bonus`).

**Fix (pré-requisito: migration 127):** query única com embed:
```js
const resultadosRaw = await sbGet(
  `/rest/v1/dp_resultados?avaliacao_id=in.(${ids.join(',')})&select=*,dp_resultados_bonus(*)`
) || [];
_dpResultados      = resultadosRaw.map(r => { const { dp_resultados_bonus: _, ...rest } = r; return rest; });
_dpResultadosBonus = resultadosRaw.flatMap(r => r.dp_resultados_bonus || []);
```

### Padrão 6 — Maps O(1) em `dpRenderAvaliacoes`

O loop de renderização usava `.find()` O(n) para cada participante → O(n²) no total.

**Fix:** Maps construídos uma vez antes do loop:
```js
const _avalByPartId  = new Map(_dpAvaliacoes.map(a => [a.participante_id, a]));
const _avalByColabId = new Map(_dpAvaliacoes.map(a => [a.colaborador_id, a]));
const _resByAvalId   = new Map(_dpResultados.map(r => [r.avaliacao_id, r]));
const _bonusByResId  = new Map(_dpResultadosBonus.map(b => [b.resultado_id, b]));
const aval = _avalByPartId.get(p.id) || _avalByColabId.get(p.colaborador_id);
```

### Padrão 7 — Fire-and-forget para `dpRegistrarEvento`

`dpRegistrarEvento` era chamado com `await` na criação de avaliação, bloqueando a abertura do formulário.

**Fix:** chamada sem `await` para eventos de auditoria que não afetam o estado da tela:
```js
dpRegistrarEvento('avaliacao_iniciada', 'dp_avaliacoes', aval.id, { colaborador: snap.nome }); // fire-and-forget
```

**Limitação:** falhas de log passam silenciosas. Aplicar **apenas** para eventos de auditoria — nunca para operações que afetam estado visível.

### Padrão 8 — `gestorDpLoadCiclos` paralelo

Versões e participantes eram buscados sequencialmente após carregar ciclos.

**Fix:**
```js
const [versoes, participantes] = await Promise.all([
  versaoIds.length ? sbGet(`/rest/v1/dp_versoes?id=in.(${versaoIds.join(',')})&select=...`) || [] : Promise.resolve([]),
  sbGet(`/rest/v1/dp_ciclo_participantes?ciclo_id=in.(${cicloIds.join(',')})&select=id,ciclo_id,colaborador_id`) || []
]);
```

### Tabela resumo de otimizações

| Gargalo identificado | Fix aplicado | Status |
|---|---|---|
| Critérios/escalas/versão re-buscados a cada colaborador | `_dpFormCache` | ✅ |
| N RPCs de histórico (1 por critério) | `dp_fn_historico_criterio_batch` (migration 128) | ✅ |
| `dp_respostas` e batch histórico em sequência | `Promise.all` no cache miss | ✅ |
| Aba Resultados recarrega a cada visita | Guard `_dpResultadosCicloId` | ✅ |
| Aba Histórico recarrega a cada visita | Guard `_dpHistoricoCarregadoCicloId` | ✅ |
| Ciclo + versão re-buscados no drawer Gestor | `_gdpCiclosCarregados` | ✅ |
| 2 queries para resultados + bônus | PostgREST embed `dp_resultados_bonus(*)` | ✅ |
| `.find()` O(n²) no render loop | Maps O(1) | ✅ |
| `dpRegistrarEvento` bloqueando abertura | Fire-and-forget | ✅ |
| `gestorDpLoadCiclos` sequencial | `Promise.all` versoes + participantes | ✅ |

### Diagnóstico restante

Se a lentidão persistir: medir no DevTools (Network tab) o tempo real de `dp_fn_historico_criterio_batch`. A função executa N queries server-side em loop PL/pgSQL — se o banco estiver lento, o overhead de I/O domina e otimizações JS não ajudam. Próximo passo: reescrever a função com JOIN em vez de loop imperativo.

---

## Pendências técnicas

| Item | Prioridade | Detalhe |
|---|---|---|
| **Primeiro ciclo real** | Alta | Ciclo "Gratificação CD - Outubro/2026" criado (`rascunho`), 88 participantes adicionados. Falta: (1) validar interface com Oriel; (2) abrir o ciclo após validação. |
| **Validação funcional** | Alta | Testar com perfis reais: RH (todas as abas), ORIEL (gestor — seção Minha Equipe), Diretoria (somente leitura) |
| Escalas | Média | `dp_escalas` vazia — só bloqueia critérios do tipo `escala`; V1 usa apenas `binario`, então não bloqueia o primeiro ciclo |
| Testes funcionais com dados reais | Alta | Depende do primeiro ciclo real estar aberto com participantes |
| `param_setor` populado | Média | Pré-requisito para elegibilidade por setor |
| **Histórico de avaliações — Caminho 1** | Média | Aba "Histórico por Colaborador" no D&P (entre ciclos) — frontend only, sem migration |
| **Histórico de avaliações — Caminho 2** | Média | Registro em `historico_eventos` do cadastro; exige novo `tipo_evento` + ajuste no RPC; decisões A/B/C pendentes de aprovação |
| `nota_range_obrigatorio` toggle | Baixa | Futura migration para bloqueio obrigatório de range (hoje é apenas orientativo) |
| Camada financeira UI (Etapa 4 / Fase 5) | Baixa | dp_regras_financeiras por faixas — arquitetura planejada, não iniciada |
| PDI V2 vinculado a dp_ciclo_participantes | Baixa | Fase futura |
| DROP tabelas dev_* | Baixa | Pós-migração completa |

## Estado atual do banco — D&P (verificado 2026-10-15)

| Item | Qtd / Estado |
|---|---|
| `dp_escalas` | **0** — nenhuma criada |
| `dp_tabelas_conceito` | **0** |
| `dp_criterios` (biblioteca) | **49** critérios ativos (comportamentais + técnicos) |
| `dp_modelos` | **1** — "Avaliação Mensal Produtividade CD" |
| `dp_versoes` | **1** — V1, `em_uso=true` (publicada 2026-10-14T18:43:02), `converte_para_conceito=false` · 10 critérios binários monetários (`tipo_resposta='binario'`, `valor_se_sim=40`) |
| `dp_ciclos` | **1** — "Gratificação CD - Outubro/2026", `status='rascunho'`, `tipo_elegibilidade='por_gestor'`, `elegibilidade_ids=["ORIEL"]`, `avaliador_id=UUID do Oriel` |
| `dp_ciclo_participantes` | **88** — todos os colaboradores elegíveis da equipe do Oriel adicionados via sugestão automática (2026-10-15); snapshots incluem `data_admissao` |
| `dp_tipos_avaliador` | **4** — Gestor, RH, Auto-avaliação, Avaliador específico |

### V1 — detalhes (publicada)
- **Modelo:** "Avaliação Mensal Produtividade CD"
- **Tipo de cálculo:** `soma` · **Conversão para conceito:** não
- **Critérios:** 10 critérios binários, cada um vale R$40 se Sim / R$0 se Não → máximo R$400
- **Motor verificado:** dp_validar_versao → `{erros: [], valida: true}`
- **Trigger de imutabilidade corrigido** (migration 116) — V1 não pode mais ser alterada acidentalmente

## Decisões abertas — Histórico de avaliações na Ficha do Colaborador

Antes de implementar o Caminho 2 (integração com `historico_eventos`), confirmar:

| # | Questão | Impacto |
|---|---|---|
| **A** | A ficha deve mostrar apenas "avaliação concluída" (evento simples) ou também nota/conceito? | Define `titulo`/`resumo` gravados em `historico_eventos` |
| **B** | Gestor consegue ver o evento de avaliação na ficha do colaborador (Cadastro)? | Define RLS de SELECT em `historico_eventos` para esse tipo |
| **C** | Recálculo gera novo evento na ficha ("Avaliação D&P recalculada") ou só o evento original permanece? | Define se o RPC grava segundo evento em recálculos |

---

---

## Visão Gestor D&P — "Minha Equipe" (commit fbd50bb, 2026-10-14)

### Modelo de negócio

- RH cria modelos / versões / ciclos — Gestor **só preenche avaliações**
- Gestor não vê abas de RH; RH não vê aba do Gestor
- `auth_gestor_equipe_ids()` (migration 113) determina quem pertence à equipe via `colaboradores.gestor ILIKE param_gestor.apelido`

### Separação de perfis no `init()`

```js
const isGestor    = _perfil === 'gestor';
const isDiretoria = _perfil === 'diretoria';

document.querySelectorAll('[data-rh-only]').forEach(el => {
  el.style.display = (isGestor || isDiretoria) ? 'none' : '';
});
const tabGestor = document.getElementById('tabGestorDP');
if (tabGestor) tabGestor.style.display = isGestor ? '' : 'none';
if (isGestor) {
  await initDpGestor();
  // ativa sec-gestor-dp e tabGestorDP; retorna sem chamar init RH
  return;
}
```

Todas as 6 abas de RH têm `data-rh-only` no HTML — ocultam também para `diretoria`. O `init()` RH continua após o `return` para gestor.

**Botões de ação — diretoria vê somente leitura (commit a78b661, 2026-10-15):**
- `data-rh-only` adicionado nos botões "Novo ciclo" e "Avaliação individual" do header
- Condição `&& _perfil !== 'diretoria'` adicionada nos botões Abrir/Encerrar da lista de ciclos
- Condição `&& _perfil !== 'diretoria'` adicionada nos botões Editar/Abrir ciclo/Encerrar ciclo do drawer
- Condição `&& _perfil !== 'diretoria'` adicionada no botão "Encerrar ciclo" da aba Resultados
- Escrita via API continua bloqueada pela RLS (migration 112) — UI é proteção extra

### IDs HTML da visão Gestor

| Elemento | ID / classe |
|---|---|
| Tab nav | `tabGestorDP` |
| Seção principal | `sec-gestor-dp` |
| Corpo da lista de ciclos | `gestorDpBody` |
| Overlay do drawer | `gestorDpDrawerOverlay` |
| Botão aba Participantes | `gdptab-btn-participantes` |
| Botão aba Avaliações | `gdptab-btn-avaliacoes` |
| Botão aba Resultados | `gdptab-btn-resultados` |
| Conteúdo aba Participantes | `gdptab-participantes` |
| Conteúdo aba Avaliações | `gdptab-avaliacoes` |
| Conteúdo aba Resultados | `gdptab-resultados` |

### Variáveis de estado (Gestor)

```js
let _gdpCicloAtual    = null;   // ciclo selecionado no drawer (objeto completo)
let _gdpParticipantes = [];     // participantes da equipe no ciclo
let _gdpAvaliacoes    = [];     // avaliações do gestor no ciclo
let _gdpResultados    = [];     // resultados para aba Resultados
let _gdpTipoGestorId  = null;   // UUID de dp_tipos_avaliador WHERE codigo='gestor_direto'
```

**Atenção — variáveis compartilhadas com o motor RH:** `_dpCicloAtual`, `_dpParticipantes`, `_dpAvaliacoes` são reaproveitadas para chamar `dpAbrirFormAvaliacao`. Devem ser limpas ao fechar o drawer.

### Funções JS

| Função | O que faz |
|---|---|
| `initDpGestor()` | Resolve `_gdpTipoGestorId` (fallback GET se `_dpTiposAvaliador` vazio) |
| `gestorDpLoadCiclos()` | **3 queries separadas** (dp_ciclos → dp_versoes → dp_ciclo_participantes) — sem INNER JOIN implícito; monta objeto enriquecido em JS; renderiza cards |
| `gestorDpRenderCiclos(ciclos)` | Renderiza lista de ciclos; card exibe nome + "Período avaliado DD/MM a DD/MM" + "N participantes"; clique → `gestorDpAbrirDrawer` |
| `gestorDpAbrirDrawer(cicloId)` | **2 queries separadas** (dp_ciclos → dp_versoes por versao_id) — sem INNER JOIN implícito; pre-carrega participantes + avaliações; abre overlay |
| `gestorDpFecharDrawer()` | Fecha overlay; limpa `_gdpCicloAtual` e as 3 variáveis compartilhadas |
| `gestorDpShowTab(id, btn)` | Troca aba ativa no drawer |
| `gestorDpAbrirFormAvaliacao(participanteId)` | **Usa spread** para não mutar cache: `_dpCicloAtual = { ..._gdpCicloAtual, tipo_avaliador_id: _gdpTipoGestorId }` ; chama `dpAbrirFormAvaliacao` do motor RH |
| `gestorDpLoadResultados()` | Filtra resultados por `tipo_avaliador_id === _gdpTipoGestorId`; chama `dpRenderResultados({containerId:'gdptab-resultados', readonly:true})` |
| `gestorDpShowTab(id, btn)` | Troca aba ativa; chama funções **compartilhadas** do motor RH com `opts` — ver seção abaixo |

### Funções de renderização compartilhadas RH × Gestor (commit 0a36c67)

**Premissa:** RH e Gestor reutilizam **as mesmas três funções** de renderização — diferenças controladas por `opts`:

| Função | Chamada pelo RH | Chamada pelo Gestor (via `gestorDpShowTab`) |
|---|---|---|
| `dpRenderParticipantes(opts)` | `dpRenderParticipantes()` — botões visíveis, editável em rascunho | `dpRenderParticipantes({containerId:'gdptab-participantes', readonly:true})` |
| `dpRenderAvaliacoes(opts)` | `_dpRenderAvaliacoesComFiltro()` — aplica `_dpAvalFiltroNome` + `_dpAvalFiltroCargos`, passa `prefixHtml:_dpFiltrosHtml()` | `gestorDpShowTab('avaliacoes')` — aplica `_gdpAvalFiltroNome` + `_gdpAvalFiltroCargos`, passa `prefixHtml:_gdpFiltrosHtml()` |
| `dpRenderResultados(opts)` | `dpRenderResultados()` — toolbar + botões recalcular/ajustar/encerrar visíveis | `dpRenderResultados({containerId:'gdptab-resultados', readonly:true})` — toolbar e botões omitidos |

**`opts` disponíveis por função:**

`dpRenderParticipantes(opts)`:
- `containerId` — ID do container (default: `dpParticipantesBody`)
- `readonly` — boolean; se `true`, oculta botões de edição e container `#dpParticipantesBotoes` (default: baseado em `ciclo.status !== 'rascunho'`)

`dpRenderAvaliacoes(opts)`:
- `containerId` — ID do container (default: `dpAvaliacoesBody`)
- `onAvaliarFn` — nome da função JS chamada pelo botão Avaliar (default: `dpAbrirFormAvaliacao`)
- `participants` — array de participantes a renderizar (default: `_dpParticipantes`)
- `prefixHtml` — HTML inserido antes da lista (ex: filtros do gestor)
- `hideAvaliarWhenDone` — se `true`, oculta botão Avaliar para `status=concluida` ou `publicada`

`dpRenderResultados(opts)`:
- `containerId` — ID do container (default: `dpResultadosBody`)
- `readonly` — se `true`, omite toolbar (Calcular todos/Exportar/Encerrar) e botões por card (Recalcular/Ajustar)

**Estado compartilhado:** `gestorDpAbrirDrawer` (linha 6449 do index.html) seta `_dpAvaliacoes = _gdpAvaliacoes` antes de chamar `gestorDpShowTab` — garante que o lookup de status na `dpRenderAvaliacoes` funciona corretamente para o gestor.

### Regra crítica: spread no `gestorDpAbrirFormAvaliacao`

```js
async function gestorDpAbrirFormAvaliacao(participanteId) {
  // SPREAD obrigatório — sem isso, mutaria _gdpCicloAtual (mesmo objeto)
  _dpCicloAtual = { ..._gdpCicloAtual, tipo_avaliador_id: _gdpTipoGestorId || _gdpCicloAtual?.tipo_avaliador_id };
  _dpParticipantes = _gdpParticipantes;
  _dpAvaliacoes    = _gdpAvaliacoes;
  await dpAbrirFormAvaliacao(participanteId);
}
```

### Limpeza ao fechar drawer

```js
function gestorDpFecharDrawer() {
  document.getElementById('gestorDpDrawerOverlay').classList.remove('open');
  _gdpCicloAtual   = null;
  _dpCicloAtual    = null;   // compartilhada — limpar para não vazar para motor RH
  _dpParticipantes = [];
  _dpAvaliacoes    = [];
}
```

### RLS — dois mecanismos que coexistem via OR

**Migration 112 — base RLS (21 tabelas):**
- Config (11): SELECT para rh/admin/diretoria; INSERT/UPDATE/DELETE para rh/admin
- Operacional (5 — dp_ciclos, dp_ciclo_participantes, dp_avaliacoes, dp_respostas, dp_resultados): SELECT para rh/admin/diretoria; escrita só rh/admin
- Histórico: SELECT para rh/admin/diretoria; INSERT para rh/admin; UPDATE/DELETE bloqueados
- Financeiro (4 — dp_regras_financeiras, dp_regra_financeira_opcoes, dp_regra_financeira_faixas, dp_resultados_financeiros): somente rh/admin — diretoria e gestor sem acesso
- Sem `anon_all`: todas as queries D&P usam `access_token`; role anon bloqueado por padrão

**Migration 113 — equipe-based (via `auth_gestor_equipe_ids()`):**
- **Grupo 1 — config (11 tabelas):** SELECT para `auth_perfil()='gestor'` (irrestrito — qualquer gestor lê config)
- **Grupo 2 — operacional:** SELECT por equipe (`colaboradores.gestor ILIKE param_gestor.apelido`); INSERT/UPDATE com guarda `gestor_direto` + ciclo `aberto/em_andamento` + status `NOT IN ('concluida','publicada')`
- **Grupo 3 — histórico:** INSERT restrito a `avaliacao_iniciada/concluida` de `entidade='dp_avaliacoes'` vinculadas à equipe; **SELECT ausente nesta migration** (adicionado na 119)
- Total: 21 políticas aditivas (não altera policies de RH da migration 112)
- Idempotente via consulta a `pg_policies` (PostgreSQL não tem `CREATE POLICY IF NOT EXISTS`)

**Migration 116 — avaliador_id-based (`dp_ciclos.avaliador_id = auth.uid()`):**
- 9 policies com sufixo `_avaliador_*` — sem conflito com `_gestor_*` da migration 113
- Âncora: `avaliador_id = auth.uid()` em dp_ciclos → propaga para participantes, avaliações, respostas, resultados, bônus
- `dp_ciclos_avaliador_sel`, `dp_ciclo_participantes_avaliador_sel`, `dp_avaliacoes_avaliador_sel/ins/upd`, `dp_respostas_avaliador_sel/ins/upd`, `dp_resultados_avaliador_sel`, `dp_resultados_bonus_sel` (substituída — OR com admin/rh/diretoria)
- Gestor de outro ciclo não vê dados: âncora é o UUID do auth.uid(), não o nome

**Migration 119 — SELECT histórico para gestor:**
- Complementa migration 113 que só criou INSERT para gestor
- Policy `dp_historico_gestor_sel`: `entidade='dp_ciclos' AND entidade_id = ANY(auth_avaliador_ciclo_ids())` OR `entidade='dp_avaliacoes' AND entidade_id IN (dp_avaliacoes WHERE avaliador_id=auth.uid())`
- Usa `auth_avaliador_ciclo_ids()` (migration 117) para evitar recursão entre dp_ciclos e dp_ciclo_participantes
- `dp_fn_historico_criterio` é SECURITY INVOKER: RLS do gestor filtra automaticamente avaliações acessíveis

---

## Modal "Adicionar Critério" — arrastável (commit bbc29f4, 2026-10-14)

**Elemento:** `#modalSelecionarCriterio` (`.modal-overlay`) / `#modalSelecionarCriterioPanel` (`.modal` interno).

**Handle:** `#modalSelecionarCriterioHandle` (o `.modal-title`) — `cursor:move; user-select:none`.

**Mecanismo CSS:**
```css
.modal-overlay.dragging { align-items: flex-start; justify-content: flex-start; }
.modal-overlay.dragging > .modal { position: absolute; }
```
Na primeira drag, a overlay recebe `.dragging` e o painel recebe `left`/`top` fixos em pixels, convertendo de flex-centrado para posição absoluta.

**Mecanismo JS — IIFE `initCriterioModalDrag()`:**
- `mousedown` no handle: se não tem `.dragging`, captura o `getBoundingClientRect()` do painel antes de adicionar a classe; depois registra `startX/Y` e `origLeft/Top`
- `mousemove` no `document`: aplica `left/top` clampados entre 0 e os limites da viewport
- `mouseup` no `document`: para o drag
- Não afeta outros modais

**Reset:** `abrirModalCriterio` remove `.dragging` e limpa `left/top` antes de abrir — modal sempre reabre centrado.

---

## Compatibilidade: tipos de dados

- **`colaboradores.id` é INTEGER** — FKs para colaboradores usam `INTEGER`, nunca UUID
- **`dev_competencias.id` é BIGINT** — não confundir com UUID de dp_criterios
- **`dev_competencias.tipo`** usa `'tecnica'` (feminino); `dp_tipo_criterio` usa `'tecnico'`

---

## INNER JOIN implícito no PostgREST — armadilha crítica RLS

### O problema

PostgREST usa **INNER JOIN** automaticamente quando uma FK é `NOT NULL` e o recurso relacionado é embutido via `select=*,tabela_relacionada(*)`. Com RLS ativa, se a policy da tabela relacionada não retornar linhas para o perfil do usuário autenticado no contexto do embed, o INNER JOIN **zera toda a query pai** — sem erro, sem aviso, resultado vazio silencioso.

### Onde ocorre no D&P

| Query | FK NOT NULL | Impacto |
|---|---|---|
| `gestorDpLoadCiclos`: `dp_ciclos?select=*,dp_versoes(*)` | `versao_id NOT NULL` | Lista de ciclos vazia para gestor |
| `gestorDpAbrirDrawer`: `dp_ciclos?select=*,dp_versoes(*)` | `versao_id NOT NULL` | Drawer abre sem dados de versão; `_gdpCicloAtual.dp_versoes` null |
| `dpAbrirFormAvaliacao`: `dp_versao_criterios?select=*,dp_criterios(...),dp_escalas(...)` | `criterio_id NOT NULL` | Formulário abre sem critérios ("Nenhum critério configurado") |

### Fix padrão — separar queries e montar em JS

```js
// NUNCA (para perfil gestor):
const ciclos = await sbGet('/rest/v1/dp_ciclos?select=*,dp_versoes(*)');

// SEMPRE:
const ciclos = await sbGet('/rest/v1/dp_ciclos?select=*');
const versaoIds = [...new Set(ciclos.map(c => c.versao_id).filter(Boolean))];
const versoes = versaoIds.length ? await sbGet(`/rest/v1/dp_versoes?id=in.(${versaoIds.join(',')})&select=...`) : [];
const versaoMap = Object.fromEntries(versoes.map(v => [v.id, v]));
const enriquecidos = ciclos.map(c => ({ ...c, dp_versoes: versaoMap[c.versao_id] || null }));
```

**Regra:** sempre que uma tabela relacionada tem RLS ativa com policies diferentes do perfil atual, usar queries separadas + montagem manual em JS.

### Correções aplicadas

| Função | Commit | Fix |
|---|---|---|
| `gestorDpLoadCiclos` | `89effd2` | 3 queries: dp_ciclos → dp_versoes → dp_ciclo_participantes |
| `gestorDpAbrirDrawer` | `f3de5d9` | 2 queries: dp_ciclos → dp_versoes |
| `dpAbrirFormAvaliacao` (critérios) | `5bf1b9f` | Promise.all: dp_versao_criterios → dp_criterios + dp_escalas + dp_escala_opcoes |

---

## Correções entregues (2026-10-15) — visão Gestor funcional

### Bugs corrigidos

| Commit | Problema | Causa raiz | Fix |
|---|---|---|---|
| `e3bd216` | `ReferenceError: initDpGestor is not defined` ao inicializar com perfil gestor | `init()` chamado no primeiro `<script>` antes do segundo `<script>` (que define `initDpGestor`) ser parseado | Removida chamada `init()` do primeiro script; adicionada ao final do segundo script |
| `89effd2` | Token de sessão sempre avaliado como "não expirado" | `sess.expires_at` é em UNIX **segundos**; `Date.now()` é em **milissegundos** → comparação direta sempre falsa | Corrigido para `sess.expires_at * 1000 < Date.now()` |
| `89effd2` | Requisições com token expirado retornam 401 silencioso → array vazio | `sbGet` retornava `[]` em qualquer erro HTTP | `sbGet` detecta `r.status === 401` → chama `logout()` |
| `89effd2` | Gestor não via nenhum ciclo ("Nenhum ciclo aberto") | `versao_id NOT NULL` → PostgREST INNER JOIN → RLS zerando resultado | `gestorDpLoadCiclos` separado em 3 queries |
| `f3de5d9` | `dp_versoes` nulo no drawer (exibia "—" onde deveria ser versão) | Mesmo INNER JOIN em `gestorDpAbrirDrawer` | Separado em 2 queries |
| `5bf1b9f` | Botão "Avaliar" não fazia nada (formulário abria vazio) | `criterio_id NOT NULL` em `dp_versao_criterios` → INNER JOIN zerando critérios para gestor | `dpAbrirFormAvaliacao` separado em Promise.all de 3 queries |
| `ade208f` | Diretoria podia criar/excluir ações de PDI e ver botão Excluir em feedbacks alheios | `renderPDIHtml`, `adicionarPDIItem`, `deletePDIItem` e `trRenderTimelineItens` sem verificação de perfil | Guards por `_perfil` nas funções de gravação/exclusão + `trExcluirFeedback` confirma `created_by` no banco antes do DELETE para Gestor |
| `f5dbcf9` + `5f27b98` | Aba Modelos exibia spinner eterno na abertura do módulo; funcionava ao navegar para outra aba e voltar | Remoção das abas legado (commits `12a046e`/`614a49a`) eliminou do DOM: `#cicloSelect`, `#cicloBadge`, `#colabList`, `#searchInput`, `#filterStatus`, `#filterSetor`. `loadCiclos()` chamava `populateCicloSelect()` que tentava acessar `#cicloSelect` → TypeError → `Promise.all` rejeitava → `renderModelos()` (chamada após o `await`) nunca executava | (1) Null guards adicionados em `populateCicloSelect`, `onCicloChange`, `populateSetorFilter`, `renderColabList`; (2) `renderModelos()` restaurado para **depois** do `await Promise.all` — não encadeado dentro de `.then()` |

### UX gestor — melhorias entregues (commit `f3de5d9`)

| Melhoria | Detalhe |
|---|---|
| **Modal centralizado** | `formAvalOverlay` migrado de `.wiz-overlay` (right-side, z-index 9000) para `.modal-aval-overlay` (centered, z-index 9100). CSS: `position:fixed; inset:0; display:flex; align-items:center; justify-content:center`. Painel com `border-radius:12px; max-width:900px; max-height:90vh` |
| **Indicador de progresso** | Header do modal exibe barra azul + label "X de Y critérios respondidos"; atualizado ao abrir e ao salvar rascunho via `dpAtualizarProgressoAval()` |
| **Filtros na aba Avaliações** | Input busca por nome (tempo real) + select cargo (populado dos participantes). Estados: `_gdpAvalFiltroNome` / `_gdpAvalFiltroCargo`; resetados ao abrir/fechar drawer |

### Paridade visual RH × Gestor — card de ciclo (commits b062ba1, f1e3395)

Card do gestor (`gestorDpRenderCiclos`) alinhado ao padrão do RH:
- Período exibido em linha própria abaixo do nome: `"Período avaliado DD/MM/AAAA a DD/MM/AAAA"` (separador `" a "`, não `" → "`)
- Meta-info em `12px`, cor `var(--text-sec)`, `justify-content:flex-start` (`.row-meta` tem `flex-end` global)
- Participantes na mesma linha secundária: `"Período avaliado DD/MM a DD/MM · N participantes"`
- **Causa da regressão anterior:** `.row-meta` tem `justify-content:flex-end` no CSS global → todo conteúdo ia para a direita. Fix: `style="justify-content:flex-start"` inline.

---

## Melhorias entregues (2026-10-15) — unificação visual RH × Gestor

| Commit | O que foi feito |
|---|---|
| `0a36c67` | Refatoração arquitetural: 3 funções de render duplicadas do Gestor (`gestorDpRenderParticipantes`, `gestorDpRenderAvaliacoes`, `gestorDpRenderResultados`) eliminadas. Substituídas por chamadas às funções compartilhadas do motor RH com `opts` parametrizados. Sem alteração de lógica ou comportamento — apenas fonte única de código. |
| `cfb4846` | Drawer de ciclo do RH (`#drawerDpCicloOverlay` + `#drawerDpCiclo`) convertido de right-side para modal centrado. Classes `drawer-overlay`/`drawer-versao` substituídas por `wiz-overlay wiz-overlay--center`/`wiz-container` (mesmo padrão do drawer gestor). Painel agora é filho do overlay. JS simplificado: `dpAbrirDrawerCiclo` e `dpFecharDrawerCiclo` toggleiam apenas o overlay. |
| `63c3a60` | Parâmetro `hideAvaliarWhenDone: true` adicionado a `dpRenderAvaliacoes`. Gestor passa `true` → botão Avaliar oculto para avaliações `concluida`/`publicada`. RH não passa (default `false`) → comportamento inalterado. Interface reflete corretamente as permissões sem duplicar lógica de renderização. |

## Redesign formulário de avaliação — layout compacto (commit 3d88bc0, 2026-10-15)

### Antes × depois

| Aspecto | Antes | Depois |
|---|---|---|
| Estrutura por critério | Card com borda, sombra, ícone decorativo, histórico como bloco separado | Linha compacta: num \| nome \| [i] \| [Sim][Não] \| obs \| chip histórico |
| Espaço vertical (10 critérios) | ~700px de conteúdo | ~440px — cabe na viewport sem scroll |
| Ícone decorativo | `.aval-card-icon` (30×30px, SVG) | Removido |
| Info block | Bloco abaixo do cabeçalho do card | Popup absoluto (`.aval-info-wrap { position:relative }`) |
| Histórico anterior | `<div class="aval-hist">` block com borda esquerda | Chip inline `border-radius:20px` à direita da obs |

### Mudanças CSS (classes afetadas)

| Classe | Mudança |
|---|---|
| `.aval-card` | `display:flex; align-items:center; gap:10px` — flex row, `padding:8px 16px`, sem border/shadow individual, `border-bottom` entre critérios |
| `.aval-card-header` | `display:none` |
| `.aval-card-icon` | `display:none` |
| `.aval-card-num` | `width:22px; text-align:right; flex-shrink:0` |
| `.aval-nome-info` (nova) | `flex:1; display:flex; align-items:center; gap:5px; overflow:hidden` — contém nome + info-wrap |
| `.aval-card-nome` | `white-space:nowrap; overflow:hidden; text-overflow:ellipsis` |
| `.aval-info-wrap` (nova) | `position:relative; flex-shrink:0` — âncora do popup |
| `.aval-info` | `position:absolute; z-index:200; left:0; top:calc(100%+4px); width:260px; box-shadow:…` — popup dropdown |
| `.aval-info-btn` | Reduzido para 17×17px |
| `.aval-row` | `display:contents` — botões e obs fluem diretamente no flex do `.aval-card` |
| `.aval-btn-bin` | `padding:5px 14px; font-size:12px` (era 7px 22px 13px) |
| `.aval-obs-input` | `height:28px; max-width:240px; font-size:11px` |
| `.aval-hist` | `display:inline-flex; border-radius:20px; padding:2px 8px` — chip inline com ícone SVG de relógio |
| Responsivo | `@media (max-width:600px)` — `flex-wrap:wrap`, obs e hist em `flex-basis:100%` |

### Mudança no template `dpRenderFormAvaliacao`

- Removido `<div class="aval-card-icon">${icon}</div>` e `<div class="aval-card-header">`
- Introduzido `.aval-nome-info` com `.aval-card-nome` + `.aval-info-wrap` (info-btn + popup inline)
- `histHtml` simplificado: ícone relógio SVG + label curto (nome do ciclo sem prefixo "Gratificação CD -") + valor em bold
- `modal-aval-header-info` substituído por `modal-aval-progress-label` com `display:flex; justify-content:space-between` — badge valor e contagem de progresso na mesma linha

### O que não mudou

Toda lógica JS preservada: `dpAvalBinario`, `dpAvalObsFocus/Blur`, `dpAvalRadioChange`, `dpToggleInfo`, `dpAtualizarProgressoAval`, `salvarAvaliacao`. IDs de inputs inalterados (`resp_${vc.id}`, `obs_${vc.id}`, `info_${vc.id}`). RH e Gestor usam o mesmo formulário via `dpRenderFormAvaliacao` — sem impacto.

---

## Estado atual — ciclos em produção (2026-10-15)

| Ciclo | Status | Avaliador | Participantes |
|---|---|---|---|
| Gratificação CD - Setembro/2026 | **aberto** | Oriel | 82 da equipe |
| Gratificação CD - Outubro/2026 | rascunho | Oriel | 88 (elegíveis) |

**Pendência:** validar fluxo completo com Oriel (abrir → Avaliar → salvar rascunho → concluir) sem criar avaliações reais durante os testes; outubro permanece em rascunho até aprovação.

---

## Fluxo de conclusão de avaliações (2026-10-16, commits 65ce27f + 7149edb)

### Separação Salvar × Concluir

| Ação | Onde | O que faz |
|---|---|---|
| **Salvar** | Footer do formulário | `salvarAvaliacao('em_andamento')` — salva respostas, mantém editável |
| **Concluir** (individual) | Botão por linha na lista (visível quando `st === 'em_andamento'`) | `dpConcluirAvaliacaoIndividual(participanteId)` — confirma + PATCH `status→concluida` |
| **Concluir equipe** (Gestor) | Botão no cabeçalho da aba Avaliações (só quando ciclo aberto) | `dpConcluirTodasAvaliacoes('gestor')` — bloqueado se pendentes; confirma; PATCH em lote |
| **Concluir todas** (RH) | Botão no cabeçalho da aba Avaliações (só quando ciclo aberto) | `dpConcluirTodasAvaliacoes('rh')` — mesma lógica, escopo ciclo inteiro |
| **Encerrar ciclo** | Sidebar (já existia via `dpEncerrarCicloSidebar`) | `dpMudarStatus('encerrado')` — ação exclusiva RH |

### Regra de bloqueio em "Concluir equipe/todas"

- **Pendente** = participante `nao_participa=false` E (sem avaliação OU `status='nao_iniciada'`)
- Se houver pendentes: modal informativo com lista de nomes — botão apenas "Entendido"
- Se nenhum pendente: confirmação → conclui todas `em_andamento` em lote
- Participantes com `status='concluida'` ou `nao_participa=true` são ignorados silenciosamente

### Avaliação concluída — modo leitura

- `dpAbrirFormAvaliacao` chama `dpAvalFormSetReadonly(true, concluida_em)` quando `aval.status ∈ ['concluida','publicada']`
- Todos os inputs desabilitados; footer substitui botão Salvar por banner verde "✓ Avaliação concluída em DD/MM/AAAA"
- `salvarAvaliacao()` recusa no topo se `_dpAvaliacaoAtual.status ∈ ['concluida','publicada']`

### Backend (migration 126)

- Trigger `trg_bloquear_resp_aval_concluida` em `dp_respostas` — BEFORE INSERT/UPDATE
- Trigger `trg_bloquear_reverter_conclusao` em `dp_avaliacoes` — BEFORE UPDATE
- Ambos lançam EXCEPTION — o front exibe o erro via `sbErrMsg()`

### Helpers novos

```js
dpConfirmDialog(titulo, corpo, btnLabel, somenteOk) → Promise<boolean>
dpAvalFormSetReadonly(readonly, concluida_em)
dpConcluirAvaliacaoIndividual(participanteId)
dpConcluirTodasAvaliacoes(escopo) // 'rh' | 'gestor'
dpLimparAvaliacao()
```

### Comportamentos do formulário (commit f72308a, 2026-10-16)

| Comportamento | Detalhe |
|---|---|
| **Salvar fecha o formulário** | `salvarAvaliacao('em_andamento')` chama `fecharFormAval()` ao final — retorna à lista após salvar |
| **Auto-save na navegação** | `dpNavForm(delta)` detecta mudanças via `_dpFormTemAlteracoes()`; se houver, chama `_dpSalvarParaNavegar()` antes de navegar; exibe toast "Salvo automaticamente ✓" em caso de sucesso |
| **Footer dinâmico** | `dpAvalFormSetReadonly(false)` injeta dois botões no `#formAvalFooter`: "Limpar avaliação" (vermelho sutil, esquerda) + "Salvar" (direita). `dpAvalFormSetReadonly(true)` substitui por banner verde "✓ Avaliação concluída em DD/MM/AAAA" |

### "Limpar avaliação" (commit f72308a, 2026-10-16)

Botão vermelho sutil no rodapé esquerdo do formulário — visível apenas quando avaliação está editável.

**Fluxo:**
1. `dpLimparAvaliacao()` verifica `_dpAvaliacaoAtual.status` — aborta com toast se concluída/publicada
2. `dpConfirmDialog('Limpar avaliação', …, 'Limpar')` — confirmação obrigatória
3. `sbDelete('/rest/v1/dp_respostas?avaliacao_id=eq.${avalId}')` — apaga todas as respostas
4. `sbPatch('/rest/v1/dp_avaliacoes?id=eq.${avalId}', { status: 'nao_iniciada', concluida_em: null })` — reverte status
5. Atualiza `_dpRespostasAtual = []`, `_dpAvaliacaoAtual.status` e `_dpAvaliacoes` em memória
6. Chama `dpRenderFormAvaliacao()` + `dpAvalFormSetReadonly(false)` — re-renderiza formulário vazio
7. Toast "Avaliação limpa." — formulário **permanece aberto** (não chama `fecharFormAval()`)

**Proteção de backend:** trigger `trg_bloquear_reverter_conclusao` (migration 126) impede que `status` seja revertido de `concluida`/`publicada` para outro valor via API direta. O front adiciona guard anterior, mas o banco é a proteção real.

---

## Status "Respondida" — implementação completa (2026-10-16, commits 6a9cdb6, fe1463d, 618fd69)

### Conceito

`respondida` = todos os critérios obrigatórios preenchidos, aguardando conclusão formal. Fica entre `em_andamento` e `concluida` no ENUM.

| Status | Significado |
|---|---|
| `nao_iniciada` | Avaliação não aberta |
| `em_andamento` | Aberta, ao menos 1 critério respondido, falta completar |
| `respondida` | Todos os critérios obrigatórios preenchidos — aguarda conclusão |
| `concluida` | Formalmente concluída pelo RH/gestor |
| `publicada` | Publicada para o colaborador |

### Auto-detecção em `salvarAvaliacao(status)`

Quando `status='em_andamento'`, antes do PATCH verifica:
```js
const totalCrits   = _dpVersaoCritsParaForm.length;
const respondidos  = _dpRespostasAtual.filter(r =>
  r.resposta_texto != null || r.escala_opcao_id != null || r.valor_numerico_livre != null
).length;
if (totalCrits > 0 && respondidos >= totalCrits) statusEfetivo = 'respondida';
```

### Auto-detecção em `_dpSalvarParaNavegar()`

Usa `payloads` (estado atual do formulário, não `_dpRespostasAtual` que é pré-form):
```js
const _statusNav = (_totalCritsNav > 0 && _respondidosNav >= _totalCritsNav) ? 'respondida' : 'em_andamento';
```

### Guards de conclusão

- **Frontend** (`dpConcluirAvaliacaoIndividual`): bloqueia se `aval.status !== 'respondida'` com toast
- **Backend** (`trg_validar_conclusao`): BEFORE UPDATE, conta critérios obrigatórios vs. respostas e lança EXCEPTION se incompleto
- `dpConcluirTodasAvaliacoes` inclui `respondida` no lote (além de `em_andamento`)

### Variáveis e constantes adicionadas

```js
const STATUS_LABEL = { nao_iniciada: '...', em_andamento: '...', respondida: 'Respondida', concluida: '...', publicada: '...' };
const STATUS_BADGE = { ..., respondida: 'purple', ... };  // sbadge-purple
const _dpAvatarColors = ['#1849A9','#0E7490','#6D28D9','...'];  // cores determinísticas por nome
const _dpAvatarColor  = n => { ... };  // hash do nome → cor
```

CSS: `.sbadge-purple { background: var(--purple-bg); color: var(--purple); }`

### Banner home (visão gestor)

`emAndamento` no banner inclui `respondida`:
```js
const emAndamento = avals.filter(a => a.status === 'em_andamento' || a.status === 'respondida').length;
```

---

## Redesign visual da aba Avaliações (2026-10-16, commits c4f13b0, 0684f76, 5e08f7a, f2698e1, e7d1dfb, 1a5fe90)

### Layout de cada linha

```
[avatar+dot] [flex:1 info] [120px badge] [valor bonus?] [120px botões justify-end]
```

Cada bloco é filho **direto** do flex row com tamanho fixo — garante alinhamento vertical independente do nome ou do número de botões.

### Avatar com foto e bolinha de status

```js
const _colab   = (_colaboradores||[]).find(c => String(c.id) === String(p.colaborador_id));
const _fotoUrl = _colab?.foto_url || null;
// fallback: iniciais com cor determinística via _dpAvatarColor(nome)
// bolinha de status: position:absolute, bottom:0, right:0, 11px, border:2px solid var(--surface)
```

Cores da bolinha por status:
| Status | Cor |
|---|---|
| `nao_iniciada` | `#9CA3AF` |
| `em_andamento` | `#F59E0B` |
| `respondida` | `#7C3AED` |
| `concluida` | `#10B981` |
| `publicada` | `#3B82F6` |

### Badge de status — sempre visível

Badge exibido para **todos** os status (antes só aparecia para `concluida`/`publicada`). Usa `.sbadge-dot` para o ponto colorido inline. Container com `width:120px` garante a coluna alinhada.

### Botões ícone-only (30×30px)

| Ação | SVG | Visível quando | Tooltip |
|---|---|---|---|
| **Avaliar** | Clipboard com linhas | `!concluido` | "Avaliar" |
| **Visualizar** | Olho | `concluido` | "Visualizar avaliação" |
| **Concluir** | Check-circle verde (`#10B981`) | `respondida` + ciclo aberto | "Concluir avaliação" |
| **Editar RH** | Lápis | `concluida` + perfil rh/admin | "Editar avaliação (RH)" |
| **Não participa** | ⊘ | `!concluido` + `_podeMarcarNP` | "Marcar como não participante" |

Estilo base (`_ib`): `display:inline-flex; align-items:center; justify-content:center; width:30px; height:30px; border:1px solid var(--border); border-radius:6px; background:transparent; cursor:pointer; color:var(--text-sec); transition:background .15s`

"Concluir" usa `border-color:#10B981; color:#10B981` para destaque discreto sem ser chamativo.

### KPI cards — fundos preenchidos

4 cards (Não iniciada / Em andamento / Respondida / Concluída) com:
- Fundo sempre colorido (`bgOff` = cor suave quando inativo, `bgOn` = mais saturado quando ativo)
- Borda `ring` colorida + `box-shadow` quando filtro ativo
- Grid `repeat(4, 1fr)` fixo

### Barra de progresso

Conta `respondida + concluida` (não só `concluida`):
```js
const respondidas = (counts.respondida || 0) + counts.concluida;
const pct = total > 0 ? Math.round((respondidas / total) * 100) : 0;
// texto: "X respondidas · Y%"
```

Valor monetário (`valorStr`) aparece à direita da barra quando `valorBonus != null` — calculado via `_dpSomaBonus` sobre `dp_resultados_bonus`.

---

## Unificação da tela de Ciclos RH × Gestor (commits c546268, 079e417, f9e5017 — 2026-10-23)

### `dpRenderCiclosUnificado(ciclosInput, opts)` — função compartilhada

Substitui `gestorDpRenderCiclos` (40+ linhas com estrutura distinta). RH e Gestor chamam a mesma função; diferenças controladas por `opts`:

| opt | RH | Gestor |
|---|---|---|
| `containerId` | `'ciclosList'` | `'gestorDpBody'` |
| `sidebarId` | `'cicloSidebarStats'` | `'gestorDpSidebarStats'` |
| `onClickCiclo` | `dpAbrirDrawerCiclo` | `gestorDpAbrirDrawer` |
| `showRascunhos` | `true` | `false` |
| `showAnteriores` | `true` | `false` |
| `showBtnEncerrar` | `true` | `false` |
| `showBtnAbrir` | `true` | `false` |

### Múltiplos ciclos ativos simultâneos (commits 9922c67, 549e017 — nov/2026)

A premissa de ciclo único foi removida. A função suporta N ciclos com `status='aberto'` ou `'em_andamento'` ao mesmo tempo:

- **`ativos = ciclosInput.filter(...)`** substitui o antigo `ativo = ciclosInput.find(...)` — todos os ciclos ativos são retornados
- Um banner `.ciclo-banner` é renderizado para **cada** ciclo ativo, com id único `cbannerFill_${containerId}_${idx}` / `cbannerPct_${containerId}_${idx}`
- **`_carregarProgresso(cicloObj, bannerId, sideEl)`** — função auxiliar interna que faz o `Promise.all` de `dp_avaliacoes` + `dp_ciclo_participantes` para um ciclo específico e preenche sua barra de progresso. Recebe `sideEl=null` para banners que não atualizam a sidebar
- Os banners de ciclos adicionais (idx ≥ 1) chamam `_carregarProgresso` com `sideEl=null` — apenas o banner, sem sidebar
- A **sidebar** continua exibindo apenas o ciclo mais recente (`ativos[0]`, o primeiro da query ordenada por `criado_em.desc`)
- O `panel-title` da sidebar RH foi renomeado de "Ciclo atual" para **"Ciclo mais recente"** (linha ~1200 do index.html)
- `populateCicloSelect` auto-seleciona `c.status === 'aberto' || c.status === 'em_andamento'` (antes só `'aberto'`)

**Regra:** nunca reverter para `find()` nessa linha — causaria o bug de ciclos anteriores desaparecendo ao criar um novo.

### Estrutura da sidebar do Gestor (`sec-gestor-dp`)

Adicionado `<div class="content-area">` com `.list-col` + `.sidebar-col` — mesma estrutura do RH. Sidebar renderiza contadores, progresso e dots via as mesmas queries (`dp_avaliacoes` + `dp_ciclo_participantes`), filtradas pelo RLS do Supabase ao perfil do Gestor.

### Onclick em HTML dinâmico

`window._dpCicloClickFn = onClickCiclo` no início da função; `onclick="_dpCicloClickFn('${id}')"` no HTML gerado. Evita serialização de arrow function como string.

### ID do cbannerFill

`id="cbannerFill_${containerId}_${idx}"` e `id="cbannerPct_${containerId}_${idx}"` — sufixo `_${idx}` garante IDs únicos quando há múltiplos ciclos ativos. Nunca usar `containerId` sozinho como sufixo.

### `_dpSidebarAvalCounts` restrito ao RH

Populado apenas quando `containerId === 'ciclosList'`. `dpEncerrarCicloSidebar` (RH-only) lê essa variável — o Gestor não a usa.

### Nome do modelo no Gestor

`loadDpModelos()` chamado dentro de `gestorDpLoadCiclos` via `Promise.all`, mas **somente se `_dpModelos.length === 0`** (sem requisição redundante se RH já carregou). Popula `_dpVersoes` para que `_dpCicloModeloNome` retorne o nome completo ("Avaliação Mensal Produtividade CD — V1").

### CI — `cancel-in-progress: false` (commit de968cc — nov/2026)

`.github/workflows/deploy.yml` foi alterado para `cancel-in-progress: false`. O valor `true` causava race condition entre `upload-pages-artifact@v4` e `deploy-pages@v4` quando dois commits eram enviados em sequência rápida — o artifact era registrado mas o deploy-pages não o encontrava ("Found 0 artifacts"). Com `false`, cada deploy aguarda sua vez sem cancelar o anterior.

---

## Seção PDI (Aba dentro do módulo D&P)

### Banco de dados

**`pdi_planos`** (migration 140, executada em produção 27/10/2026):
```
id                    UUID PK
matricula_colaborador TEXT NOT NULL
titulo                TEXT NOT NULL
gatilho               TEXT  — valor vem de pdi_config; nunca hardcoded no JS
ciclo_id              UUID nullable — ciclo de origem quando aplicável
avaliacao_id          UUID nullable
dev_historico_id      UUID nullable — feedback/anotação de origem
criado_por            TEXT
responsavel           TEXT  — preenchido automaticamente com _nomeUsuario
status                TEXT DEFAULT 'ativo'  — opções em pdi_config
acoes                 JSONB DEFAULT '[]'
observacoes           TEXT
created_at/updated_at TIMESTAMPTZ
```

**`pdi_config`** — singleton (id=1), dados JSONB:
```json
{
  "gatilhos": ["Resultado de avaliação","Feedback/anotação","Iniciativa do gestor","Iniciativa RH","Outro"],
  "categorias_acao": ["Técnica","Comportamental","Liderança","Processo","Comunicação","Outro"],
  "status_opcoes": ["ativo","concluido","arquivado"]
}
```
Listas 100% dinâmicas — editáveis pelo RH sem alterar código. JS lê de `_pdiConfig` em runtime.

**RLS em `pdi_planos`:** habilitado. rh/admin CRUD irrestrito, diretoria SELECT, gestor SELECT/INSERT/UPDATE via `auth_colaborador_id() + param_gestor` (padrão migration 113).

**`dev_pdi`:** preservada no banco, não lida em nenhum ponto do código.

---

### Estrutura de cada ação (JSONB `acoes`)

```json
{
  "acao": "texto",
  "categoria": "",
  "prazo": "YYYY-MM-DD",
  "area": "",
  "done": false,
  "concluido_em": null,
  "cancelada": false,
  "historico": [
    { "evento": "acompanhamento|conclusao|cancelamento|reativacao", "nota": "", "autor": "_nomeUsuario", "data": "YYYY-MM-DD" }
  ]
}
```

**Regras de negócio das ações:**
- Ações **com histórico**: nunca excluídas — recebem `cancelada: true` + entrada no historico
- Ações **sem histórico**: exclusão direta com confirmação inline
- **Prazo vencido**: detectado automaticamente (`prazo < hoje AND done=false AND cancelada≠true`); campo de andamento torna-se obrigatório ao registrar
- **Conclusão**: `done=true`, `concluido_em=hoje`, entrada `conclusao` no historico (nota opcional); checkbox verde, data com `✓` em verde, texto normal sem risco
- **Reativação**: `done=false`, `concluido_em=null`, `cancelada=false`, entrada `reativacao` no historico (todo histórico anterior preservado)
- **Edição**: altera campos da ação (`acao`, `categoria`, `prazo`, `area`) SEM tocar em `historico`, `done`, `concluido_em`
- **autor** sempre vem de `_nomeUsuario` — nunca string fixa

---

### Funções JS (bloco `pdi*`)

| Função | O que faz |
|---|---|
| `pdiInit()` | Carrega config + planos ao ativar a aba |
| `pdiCarregarConfig()` | Lê `pdi_config`, popula `_pdiConfig` |
| `pdiCarregarPlanos()` / `pdiRenderTabela()` | Lista com filtros por nome e status |
| `pdiAbrirCriacao(preenchimento)` | Modal com autocomplete de colaborador (sem matrícula visível), responsável auto-preenchido com `_nomeUsuario` |
| `pdiSalvarNovo()` | POST em `pdi_planos` |
| `pdiAbrirDrawer(planoId)` | Drawer de edição do plano |
| `pdiSalvarAcoesDrawer()` | PATCH com `return=minimal` |
| `pdiRenderDrawerBody()` | Header estático + body scrollável; título "Plano de Desenvolvimento" fica no header (à direita dos chips de status/vínculo), não no body |
| `pdiRenderDrawerAcoes()` | Renderiza ações; ícone de categoria = toggle de conclusão (sem checkbox separado) |
| `pdiAbrirAndamento(idx)` / `pdiSalvarAndamento()` | Registro inline de acompanhamento |
| `pdiConcluirAcao(idx)` / `pdiConfirmarConclusao()` | Conclusão com observação opcional |
| `pdiIniciarReativacao(idx)` / `pdiConfirmarReativacao()` | Reativação preservando histórico |
| `pdiExcluirAcao(idx)` | Exclusão (sem histórico) ou cancelamento (com histórico); opções visíveis inline no card (lápis + lixeira), sem menu `···` |
| `pdiEditarAcao(idx)` / `pdiSalvarEdicaoAcao()` | Edição inline sem tocar no histórico |
| `pdiVerHistorico(idx)` | Expansão inline do histórico por ação |
| `pdiEditarHistorico(acaoIdx, histIdx)` | Edita nota de um registro de histórico via `prompt()` |
| `pdiExcluirHistorico(acaoIdx, histIdx)` | Exclui registro do histórico; usa `pdiConfirmModal` (não `confirm()` nativo); atualiza contador do botão `pdi-hist-toggle` sem re-renderizar o card |
| `pdiConfirmModal(msg, confirmLabel)` | Modal de confirmação customizado (overlay + botões estilizados); substitui `confirm()` nativo; retorna `Promise<boolean>` |
| `pdiToggleHeaderMenu(btn)` | Menu `···` no header: Editar plano / Excluir plano / Imprimir |
| `pdiExcluirPlano()` | Confirmação inline no body (painel vermelho) |
| `pdiExcluirPlanoById(id)` | Exclusão da linha da tabela; usa `pdiConfirmModal` |
| `pdiFilterColab(q)` / `pdiSelectColab(matricula, nome)` / `pdiLimparColab()` | Autocomplete do modal de criação |
| `trCarregarPdi(matricula)` | Lê `pdi_planos` para a Trajetória (substituiu leitura de `dev_pdi`) |

**Variáveis de módulo:**
```js
let _pdiConfig        = null;  // dados de pdi_config
let _pdiPlanos        = [];    // planos carregados na aba
let _pdiDrawerPlano   = null;  // cópia de trabalho do plano aberto no drawer
```

---

### Drawer PDI — layout e comportamento visual (estado atual)

**Estrutura HTML:**
```html
<div id="pdiDrawerPanel" class="wiz-container" style="width:680px;flex-direction:column;max-height:90vh">
  <div id="pdiDrawerHeader" style="flex-shrink:0"></div>   <!-- fixo, fora do scroll -->
  <div id="pdiDrawerBody"   style="flex:1;overflow-y:auto"></div>
  <div id="pdiDrawerFooter" style="flex-shrink:0"></div>
</div>
```

**Header** (gerado por `pdiRenderDrawerBody`):
- Foto 64px + nome (20px bold) + cargo · setor
- Chips: `● Ativo/Concluído/Arquivado` + chip de vínculo (quando não é "PDI independente")
- **Label "Plano de Desenvolvimento"** — chip roxo à direita dos chips, antes dos botões `···` e `✕` (commit `077fc8e`)
- Botões: `···` (menu: Editar / Excluir / Imprimir) + `✕` fechar

**Body** (gerado por `pdiRenderDrawerBody`):
- Card `.pdi-plan-card` começa **direto no `.pdi-plan-card-body`** — sem linha de cabeçalho separada (`.pdi-plan-card-hdr` removido em `077fc8e`)
- Grid 3 colunas: Gatilho (select) | Status (select) | Responsável (read-only box)
- Textarea de Observações
- Seção `.pdi-actions-section`: header com contadores + botão "+ Nova ação" + `div#pdiDrawerAcoes`

**Cards de ação** (gerados por `pdiRenderDrawerAcoes`):
- **Ícone de categoria = toggle de conclusão** (commit `ba64c5b`) — elemento único, sem checkbox separado:
  - Pendente → círculo colorido (cor derivada por hash do nome da categoria) com ícone task, cursor pointer, `onclick=pdiConcluirAcao(i)`
  - Concluída → círculo verde `#dcfce7` com visto ✓ e borda `#bbf7d0`, `onclick=pdiIniciarReativacao(i)`
  - Cancelada → círculo cinza `#f3f4f6` com traço `—`, cursor default
- **Ícones de ação** visíveis no canto direito (sem menu `···`): lápis (editar, só quando não concluída/cancelada) + lixeira (cancelar/excluir) ou seta de reativar (quando cancelada)
- **Footer do card**: botão `+ Andamento` + botão `↓ N registros` (`.pdi-hist-toggle`)
- **Painel de histórico** (`.pdi-hist-panel`): itens em linha única (dot + data + badge tipo + nota truncada + ícones editar/excluir); cabeçalho mostra só "HISTÓRICO DA AÇÃO" sem repetir contador (commit `953a0c9`)

**Regras de confirmação:**
- `confirm()` nativo **não usado** em nenhuma função PDI — todos os flows usam `pdiConfirmModal` (overlay customizado) ou painel inline vermelho (`pdiExcluirPlano`)
- `prompt()` nativo ainda usado apenas em `pdiEditarHistorico` (edição de nota)

---

### Integração com Trajetória Profissional

- `trCarregarPdi(matricula)` chamada em `trAbrirPerfil` via `Promise.all`
- `trRenderPdiSection`: agrupa por plano (`titulo`), filtra `cancelada !== true`
- Mini-stat PDI: conta ações `done=false AND cancelada≠true` de planos com `status='ativo'`
- `trGerarRelatorio`: seção PDI exibe planos ativos primeiro, concluídos depois; histórico por ação quando existe; ações canceladas aparecem como "(cancelada)"
- Ações sem campo `historico` (registros antigos) tratadas como `[]` — sem quebra

---

### Banner de ciclo — visual e percentual (commits 079e417, f9e5017)

- **Visual:** fundo `#f0f5ff` com borda `#c7d9fb`, título `#1a3a6e`, barra `#2563EB`. Dark mode via `prefers-color-scheme`. Substituiu gradiente escuro anterior.
- **Percentual:** `<span class="ciclo-banner-pct" id="cbannerPct_${containerId}">` exibido à direita da barra, atualizado junto com o fill.
- **Base do cálculo:** `respondidas = avals onde status ∈ ['respondida','concluida','publicada']` ÷ total de participantes ativos. Em andamento e não iniciadas ficam fora do numerador — representam o que ainda falta responder.

## Desmarcar resposta + coleta única de respostas (17/12/2026)
- Clicar de novo na opção marcada desmarca: `dpAvalBinario` (Sim/Não) zera o valor; escala usa `dpAvalRadioClick` + `data-sel` (o `change` não dispara ao clicar no radio já marcado). Ao desmarcar: tendência limpa (`_dpAtualizarTendencia` com valor vazio), observação digitada preservada.
- **`_dpColetarRespostasForm(avalId)`** — fonte ÚNICA dos payloads de `salvarAvaliacao` e `_dpSalvarParaNavegar`. Pergunta sem resposta vai como null (escala: `escala_opcao_id` + snapshots null) para não manter a resposta anterior no upsert.
- `dpAtualizarProgressoAval`: com o formulário aberto, a escala conta pelo que está na tela (não pelo banco).
- Inalterado: avaliação concluída (inputs disabled por `dpAvalFormSetReadonly`), conclusão exige todos os critérios (`dpConcluirAvaliacaoIndividual`), modo ajuste, permissões, cálculo da gratificação.
- Hoje todos os critérios em uso são binários (10). Harness: `%TEMP%/dp_run.js` + `dp_tests.js`.

## Navegação estável do formulário de avaliação (17/12/2026)
- Fluxo ÚNICO de abertura (lista, setas, modo leitura, modo ajuste): `_dpCarregarForm(participanteId)` busca avaliação (cria se não existir), critérios (cache `_dpFormCache`) e respostas SEM tocar no estado da tela e lança erro em falha; `_dpExibirForm(dados, navList)` é o único ponto que troca `_dpAvaliacaoAtual`, `_dpRespostasAtual`, `_dpVersaoCritsParaForm`, `_dpFormNavList/Idx` e renderiza.
- `dpAbrirFormAvaliacao` retorna boolean (callers de leitura/ajuste checam; ajuste reseta `_dpModoAjuste` se falhar). Lista de navegação: `_dpMontarNavList`.
- Trava `_dpFormCarregando` (setas desativadas, contador "Carregando…"); `_dpFormLoadSeq` descarta respostas atrasadas (fecharFormAval incrementa).
- `dpNavForm`: `Promise.allSettled([_dpSalvarParaNavegar, _dpCarregarForm(next)])` — só navega se salvar E carregar derem certo; senão fica no atual com aviso. `_dpSalvarParaNavegar` nunca lança (wrapper de `_dpSalvarParaNavegarInt`).
- `_dpGetEstrito`: GET que falha em erro (sbGet devolve [] e faria colaborador com respostas parecer vazio → risco de sobrescrever com null). Usado no carregador.
- Antecipação `_dpRespPrefetch` (anterior/próximo, só leitura, TTL 2 min, iniciada após o salvamento; limpa ao fechar).
- Fechamento: overlay NÃO fecha ao clicar fora; botão Fechar → `dpFecharFormAvalSeguro` (Continuar / Descartar / Salvar e fechar). Modo ajuste: `_dpConfirmarDescarte` ao navegar/fechar com alteração (ajuste salva só por "Salvar ajuste").
- Diálogos: `dpEscolhaDialog(titulo, corpo, opcoes)`; `dpConfirmDialog` é wrapper dele. Listas após salvar: `_dpAtualizarListasAval`.
- Botões: `_dpAtualizarNavBtns` gera "‹ Anterior · N de T · Próximo ›" (title com o nome) em todos os `[data-dp-nav]` (cabeçalho e rodapé). Rodapé: `.modal-aval-footer` > `[data-dp-nav]` + `#formAvalFooter.modal-aval-footer-acoes` (dpAvalFormSetReadonly continua trocando só o innerHTML de #formAvalFooter).
- Harness: `%TEMP%/dpnav_run.js` + `dpnav_tests.js` (T1–T10, relógio simulado; o teste replica o desenho dos campos a partir das respostas).
- Pendente/futuro: atalhos de teclado e "Próximo pendente" (adiados pela Dani).

## Simplificação do fluxo de ciclos — plano em 4 etapas (aprovado em 17/12/2026)
Mockup de referência (visual aprovado): telas 1–1E, 2 e 3 (scratchpad da sessão; recriar se necessário seguindo esta descrição).
Princípio da Dani: simplificar, sem gerar complexidade; RH (rh/admin) pode ajustar tudo; não mexer no que não foi aprovado.

### Etapa 1 — PUBLICADA (17/12/2026)
- `DP_CICLO_STATUS_LABEL` = fonte única dos rótulos: rascunho → "Em preparação", aberto/em_andamento → "Em avaliação", encerrado/fechado → "Encerrado". Banco inalterado.
- `DP_CICLO_ETAPAS` + `_dpCicloEtapaAtual(c)` + `dpRenderEtapasCiclo()` → `#dpDcEtapas` (abaixo do head do drawer) e `#dpDcStatus` (badge no head). Chamado em `dpAbrirDrawerCiclo` e após `dpMudarStatus`.
- `dpLiberarCiclo(id)`: conta participantes ativos (sem nao_participa), busca nome do avaliador via `fn_get_usuarios_perfil`, mostra resumo em `dpEscolhaDialog` (Voltar e revisar / Liberar para o gestor) e chama `dpMudarStatus(id,'aberto')`. Após liberar, o drawer é reaberto (`dpAbrirDrawerCiclo`) para exibir abas de avaliação.
- Lista (`dpRenderCiclosUnificado`): seção "Em preparação", card com "Etapa 2 de 5…" e botão "Continuar preparação →" (abre o drawer); sidebar mostra o ciclo em preparação quando não há ativo (botão só rh/admin).
- Botões de liberar: só rh/admin (Diretoria vê etapas sem botões; Gestor usa drawer próprio, sem rascunhos).
- Harness: `%TEMP%/dpet_run.js` + `dpet_tests.js`.
- Código morto identificado (NÃO removido, aguarda aprovação): `dpRenderCiclos()` (container `avaliacoesList` inexistente, botão "Abrir" antigo). `onCicloChange` usa rótulos antigos de `_ciclos` (outro fluxo, não alterado).

### Próximas (aguardam aprovação)
- Etapa 2: componente único de painel flutuante (✕/Esc, pergunta se houver marcação); "Atualizar pela equipe" (grupos: admitidos / desligados / sem data de admissão, botão Aplicar, quem tem respostas vira nao_participa) e "Incluir outra pessoa" (busca, "Já está no ciclo"); resumo + botão "Continuar — liberar" na aba Participantes. Elegibilidade atual (`dpIsElegivelPeriodo`) já inclui admitidos até o fim do período e desligados após o início — manter; "Em experiência" e data de admissão mantidos.
- Etapa 3: RH/admin ajusta lista com ciclo liberado (incluir cria avaliação; retirar com respostas = nao_participa; tudo no histórico). Gestor/Diretoria inalterados.
- Etapa 4: abas Informações/Histórico viram painéis (botões ℹ️ Detalhes do ciclo / 🕒 Histórico); filtros da lista de avaliações em painel ⚙️ com etiquetas ativas.
- Depois: reabrir ciclo encerrado (só RH); simplificar formulário Novo ciclo e guia de parametrização.

### Correção — gravação de participantes em lote (PUBLICADA 17/12/2026)
- Causa do ciclo Dez/2026 com 59 de 83: `dpAdicionarColaboradores` gravava 1 POST por pessoa em ordem alfabética usando `_dpCicloAtual.id` a cada volta; fechar o drawer zerava `_dpCicloAtual` → TypeError e parada silenciosa (parou no "M").
- Agora: um único POST via `_dpInsertLoteMinimal(path, linhas)` (`Prefer: resolution=ignore-duplicates,return=minimal`, `?on_conflict=ciclo_id,colaborador_id` — índice único existente). Tudo ou nada; ciclo fixado no início; aviso claro em falha; contagem real de incluídos ("já estavam no ciclo" se nenhum novo).
- `_dpGravandoParticipantes`: `dpFecharDrawerCiclo` não fecha durante a gravação.
- Cor da etapa atual: `--accent` / `--accent-light` (módulo não tem `--primary`).
- Harness: `%TEMP%/dppart_run.js` + `dppart_tests.js`.
- Pendente: Dani completar Dez/2026 via "Gerar sugestão automática" (24 faltantes) → conferir no banco (leitura) 83 sem duplicados.

### Ações de status num lugar só (PUBLICADA 17/12/2026)
- Regra: o que muda a etapa do ciclo (Liberar / Encerrar) fica SOMENTE na faixa `#dpDcEtapas` (rh/admin). Não recriar botões em abas, cards ou quadro lateral.
- `dpEncerrarCiclo(cicloId)` é a função ÚNICA de encerrar: busca participantes e avaliações do ciclo no banco, pendentes = mesma regra do aviso da aba Avaliações (avaliações de ativos não concluídas; sem avaliações → todos os ativos). 0 pendentes → confirmação simples → `dpMudarStatus(id,'encerrado')`; com pendentes → `_dpEncerrarPendente=true` + `dpAbrirDrawerCiclo(id,'avaliacoes')` (banner "Encerrar mesmo assim" → `dpConcluirEncerramento`).
- Removidos: botões Liberar/Encerrar da aba Informações; "Encerrar ciclo" da aba Resultados (antiga `dpEncerrarCiclo()` de 2 cliques, que tinha o MESMO nome — conflito evitado); "Encerrar" do card da lista; `_dpSidebarAvalCounts`/`dpEncerrarCicloSidebar`. Quadro lateral agora tem "Acompanhar →".
- Faixa "Em avaliação" mostra "X de Y concluídas" (ativos sem nao_participa); `dpRenderEtapasCiclo()` é chamada de novo após `dpLoadResultados` no drawer.
- Diferença assumida: o Encerrar da aba Resultados exigia resultado calculado; o da faixa não (igual ao antigo do quadro lateral).
- Checagem obrigatória antes de publicar: nenhuma função com nome duplicado no arquivo (script node que conta `function nome`).
- Harness: `%TEMP%/dpenc_run.js` + `dpenc_tests.js`.

### Excluir ciclo em preparação (PUBLICADA 17/12/2026)
- Lixeira 🗑️ SÓ no card da lista (`renderCicloCard`), apenas `status='rascunho'` e perfil rh/admin. Não colocar em outros lugares.
- `dpExcluirCiclo(id)`: relê no banco ciclo/participantes/avaliações; bloqueia se não for rascunho ou se houver avaliação; confirmação com `dpEscolhaDialog` (botão `perigo: true` = vermelho); `sbDelete('dp_ciclos?id=eq.X&status=eq.rascunho')`; confirma que sumiu (RLS pode retornar ok sem apagar); registra `ciclo_excluido` {nome, participantes} em `dp_historico_eventos` (sem FK, sobrevive à exclusão).
- Banco: FK dp_ciclo_participantes → ON DELETE CASCADE; dp_avaliacoes e dev_historico → NO ACTION (por isso só rascunho sem avaliações). RLS dp_ciclos_del = rh/admin.
- `dpEscolhaDialog` ganhou opção `perigo` (reutilizar para ações destrutivas).
- Harness: `%TEMP%/dpdel_run.js` + `dpdel_tests.js`.
- Ciclo liberado/encerrado não tem exclusão; se precisar desfazer liberação, discutir "cancelar" (pendente de conversa).

### Formulário de novo ciclo em 4 blocos (PUBLICADA 17/12/2026)
- Modal `#modalDpCiclo`: atalho `#dpCicloRepetirBox` (só criar ciclo normal) + blocos ① Modelo (`#dpCicloVersao`) ② Gestor avaliador (`#dpCicloAvaliadorResp`; `#dpCicloAvaliador` oculto) ③ Quem será avaliado (rádio `dpCicloQuem` equipe|outra; "outra" usa `#dpCicloElegTipo` setor/cargo/por_gestor/colaborador/todos) + prévia `#dpCicloPreview` ④ Quando (`#dpCicloMes` input month, início/fim/prazo, nome). IDs antigos mantidos.
- Campos gravados IGUAIS aos de antes. Tipo de avaliador: criar = `_dpTipoGestorId()` (label "Gestor " tem espaço no banco → trim); editar = `_dpCicloTipoOriginal`. RH/Auto/Avaliador específico ocultos (não apagados).
- Equipe do avaliador: `_dpApelidoDoAvaliador(userId)` = usuário (fn_get_usuarios_perfil) → `colaborador_id` → nome do colaborador = `param_gestor.nome` → apelido (fallback: apelido = nome do usuário). Conferido: 13/13 gestores mapeiam; Oriel → ORIEL.
- `_dpLerElegForm()` = fonte única do que o formulário escolheu; `_dpFiltrarElegiveis(colabs, ciclo)` = regra ÚNICA de quem entra (prévia, criação e "Gerar sugestão automática"). `dpIsElegivel` (picker) não foi alterada.
- Sugestões: `_dpUltimoCicloDoModelo(versaoId)` (maior data_fim do mesmo modelo); `dpCicloMesEscolhido()` desloca início/fim por k meses (`_dpIsoAddMeses`, ajusta dia 31), prazo = mesma distância em dias, nome troca "Mês/AAAA" só se o usuário não editou (`_dpNomeSugerido`). Sem ciclo anterior → datas em branco.
- `dpSalvarCiclo`: trava `_dpSalvandoCiclo` (duplo clique); avisos por bloco; criar → POST rascunho → `await dpAbrirDrawerCiclo` → `dpAdicionarColaboradores(_dpFiltrarElegiveis(...))` (lote). Editar → PATCH (salvar sem mexer = zero campos alterados).
- `dpAbrirModalCiclo(cicloId, {individual})`; `dpAbrirModalCicloIndividual` agora aguarda (corrigido race antigo que resetava a seleção).
- Removidas variáveis sem uso `_dpCicloElegSetorTemp/_dpCicloElegCargoTemp`.
- Harness: `%TEMP%/dpform_run.js` + `dpform_tests.js` (T1–T10).

### Layout do formulário de ciclo + correção do botão Criar (PUBLICADA 17/12/2026)
- Incidente: a publicação de 14:09 deixou no rodapé um `<button id="dpSalvarCicloBtn"` malformado + botão duplicado (o "cut" do script de edição manteve o trecho final). "Criar" podia não responder; nenhum ciclo foi criado no intervalo (conferido no banco). Corrigido às 14:18.
- Causa de não ter sido pego: harness simula DOM e não valida HTML.
- REGRA OBRIGATÓRIA antes de publicar qualquer alteração de HTML: rodar a checagem estrutural (fora de <script>/<style>): nenhuma tag com "<" dentro dos atributos, nenhum id duplicado, contagem de abre/fecha de div/button/label/select igual. Rodar também no arquivo baixado de produção.
- Layout: `.modal.dpf-modal` (min(1080px,96vw), max-height 94vh, flex coluna, sem padding) → `.dpf-head` (título + atalho Repetir à direita) / `.dpf-body` (rolagem só se necessário) com `.dpf-grid` 2x2 de cartões `.dpf-blk` (①② em cima, ③④ embaixo) / `.dpf-foot` fixo. ③: `.dpf-opcs` lado a lado; "Selecionar por" + valor em `.form-row`. ④: `.dpf-row2` (mês | nome) + `.dpf-row3` (início | fim | prazo). Abaixo de 860px vira 1 coluna.
- Prévia estática para validação visual (sem browser): extrair <style> + HTML do modal com valores de exemplo para um .html no scratchpad e enviar à Dani.

### Formulário de ciclo — pré-preenchido, mês duplicado e "sugerido" (PUBLICADA 17/12/2026)
- Atalho "Repetir o ciclo anterior" REMOVIDO. Novo ciclo normal já abre preenchido por `_dpPreencherPeloUltimo(base)` (último ciclo por data_fim, +1 mês: modelo, gestor, equipe, datas, prazo, nome). Linha `#dpCicloBaseInfo` abaixo do título: "↻ Preenchido com base em …". Edição e avaliação individual NÃO pré-preenchem.
- Mês duplicado BLOQUEADO (decisão da Dani): `_dpCicloDuplicadoNoMes()` = mesmo modelo + mesmo mês de data_fim (ou `#dpCicloMes`), ignora o próprio ciclo em edição e cancelados. Aviso vermelho `#dpCicloAvisoMes` no bloco ④, botão Criar desativado em `dpCicloFormAtualizar`, e guarda extra em `dpSalvarCiclo`.
- Etiquetas `.dpf-sug` (`#sug_<idCampo>`) via `_dpMarcarSugerido(id, on)`: ligadas quando o sistema preenche (mês, início, fim, prazo, nome); somem quando o usuário altera.
- Texto do bloco ③: "Selecione o gestor avaliador ao lado" / "Equipe de NOME".
- Testes: `dpform_tests.js` T1–T12 (T11 mês duplicado, T12 etiqueta).

### Etapa 2 — Participantes em painéis (PUBLICADA 17/12/2026)
- Componente reutilizável: `dpAbrirPainel({titulo, sub, corpo, rodape})` / `dpFecharPainel()` sobre `#dpPainel` (`.dpp-ov`, z-index 9500, CSS `.dpp-*`). Não fecha clicando fora; não fecha durante gravação; `dpFecharDrawerCiclo` fecha o painel. Usar este componente nas Etapas 3/4 (Detalhes, Histórico, Filtros).
- Lista em preparação (`dpRenderParticipantes`, só quando !readonly): resumo `.dpp-resumo` com total + `_dpDescSelecaoCiclo(ciclo)` + botões "↻ Atualizar pela equipe|seleção" (oculto em por_colaborador) e "+ Incluir outra pessoa"; "✕ Remover" por linha. Ciclo liberado: sem ações (Etapa 3).
- `dpAbrirAtualizarEquipe()`: busca inativos dos participantes ausentes em `_colaboradores` (`id=in.(…)`), usa a regra única `_dpFiltrarElegiveis`. Grupos: Entraram (marcados), Saíram (desmarcados, motivo: desligamento/hoje na equipe de X/admitido depois/fora da seleção), Sem data de admissão (desmarcados). Participante só sem admissão NÃO conta como saída; desligado no meio do período continua elegível.
- `dpAplicarAtualizacao(btn)`: flag `_dpAplicando`; DELETE em lote primeiro (`ciclo_id=eq&id=in.(…)`) — se falhar, para ("Nada foi alterado"); depois `dpAdicionarColaboradores(inc,{silencioso:true})`.
- `dpAbrirIncluirPessoa()`/`_dpIncFiltrar`/`_dpIncAlternar`/`dpConfirmarIncluir`: busca nome/matrícula em ativos, seleção múltipla, "Já está no ciclo" não selecionável.
- `dpAdicionarColaboradores(colabs, opts)` agora retorna boolean e aceita `silencioso`. Histórico: `participante_adicionado` / `participante_removido` em dp_historico_eventos (entidade dp_ciclos, `{quantidade, nomes}` via `_dpNomesCurto`, até 10 nomes). `dpRemoverParticipante` também registra.
- REMOVIDOS: dpGerarPreviewParticipantes, dpAbrirPickerParticipante, dpFecharPicker, dpFiltrarPicker, dpAdicionarUm, dpIsElegivel, _dpPickerColabs, #dpParticipantesBotoes.
- Harness: `dppan` (11 linhas T). Deploy: se o GitHub Actions falhar com "No artifacts named github-pages", é falha do GitHub → `gh run rerun <id>`.
- Próximo: Etapa 3 (RH ajusta lista com ciclo liberado; quem tem respostas vira "não participa") e Etapa 4 (Detalhes/Histórico/Filtros em painéis).

## Etapa 3 participantes — ajustes com ciclo liberado (publicado 17/12/2026)
- `dpRenderParticipantes`: botões Atualizar/Incluir aparecem quando `ciclo && (!readonly || podeNP)`; `podeNP` = status aberto/em_andamento + perfil rh/admin + não visão gestor. Linha "Ciclo liberado: ajustes da lista somente pelo RH…". ✕ Remover NÃO aparece no liberado (fica só ⊘). Encerrado e gestor: sem ações.
- `dpAbrirAtualizarEquipe` no liberado: grupo Saíram vira "marque quem passa a “não participa”", `<select id="dpAtuMotivo">` (padrão motivo /deslig/i; sem motivos → aviso). `_dpAtuContar`: rodapé "X a incluir · Y não participa(m)"; Aplicar desabilitado se há saída marcada sem motivo.
- `dpAplicarAtualizacao` no liberado: saídas via RPC `dp_fn_marcar_nao_participa` sequencial (obs 'Atualização pela equipe'), NUNCA DELETE; na 1ª falha recarrega, toast com quem foi marcado e quem falhou, e NÃO faz inclusões. Depois inclui e atualiza `_dpRenderAvaliacoesComFiltro()` + `dpRenderEtapasCiclo()`. Rascunho continua com DELETE.
- `dpAbrirIncluirPessoa`/`dpConfirmarIncluir` no liberado: aviso "aparece na hora para o gestor" e refresh da lista de avaliações/barra de etapas.
- Banco: nenhuma mudança (RLS já permitia INSERT rh/admin e RPC SECURITY DEFINER).
- Harness: `dplib` (10 linhas T); `dppan` T8 atualizado (liberado agora tem Atualizar, sem ✕ Remover).
- Próximo: Etapa 4 (Detalhes/Histórico/Filtros em painéis via `dpAbrirPainel`; talvez botões Atualizar/Incluir na barra de filtros de Avaliações). Adiados: reabrir ciclo encerrado; cancelar ciclo liberado por engano.

## Etapa 4 — Detalhes do ciclo e Histórico em painéis (publicado 17/12/2026)
- Drawer do ciclo: abas Informações e Histórico REMOVIDAS (e `#dptab-info`, `#dptab-historico`, `#dptabBtn-historico`). Abas restantes: Participantes, Avaliações, Resultados. À direita, `<span class="dp-dc-acoes">` com botões ℹ️ Detalhes do ciclo / 🕒 Histórico.
- `dpAbrirDetalhesCiclo()`: `dpAbrirPainel` com corpo `<div id="dpInfoBody">` e chama `dpRenderInfoCiclo()` (agora grade `.dp-dl` label/valor; sem botão interno). Rodapé: Fechar + "✏️ Editar ciclo" só se perfil ≠ gestor/diretoria (`dpFecharPainel();dpAbrirModalCiclo(id)`).
- `dpAbrirHistoricoCiclo()`: painel com `<div id="dpHistoricoBody">` e `dpLoadHistorico(id)` SEMPRE (sem guarda de cache). `_dpHistoricoCarregadoCicloId` ainda existe mas não bloqueia mais nada.
- `dpRenderInfoCiclo` / `dpLoadHistorico` retornam cedo se o elemento não existe (painel fechado) — chamada em `dpAlterarStatusCiclo` é segura.
- `dpShowDcTab` não trata mais 'info'/'historico'.
- Harness: `dpdet` (6 linhas T). `dpenc` T2 mostra "só informação" sem Editar (botão foi para o rodapé do painel) — esperado.
- Em aberto (Dani vai validar): filtros da aba Avaliações em painel (recomendado manter inline) e duplicar Atualizar/Incluir na aba Avaliações (recomendado não duplicar). Adiados: reabrir ciclo encerrado; cancelar ciclo liberado por engano.

## Formulário Novo ciclo — "Começar em branco" (publicado 17/12/2026)
- `_dpLimparFormCiclo()`: fonte única da limpeza do formulário (usada na abertura e no "em branco").
- `_dpCicloBase` guarda o último ciclo (maior data_fim) usado como base. `dpCicloUsarBase()` limpa + `_dpPreencherPeloUltimo(base)` e mostra em `#dpCicloBaseInfo` o aviso com link "Começar em branco". `dpCicloComecarEmBranco()` limpa tudo (inclusive modelo), sem etiquetas "sugerido", aviso "Formulário em branco. ↻ Preencher com base em “…”". Alterna nos dois sentidos.
- `_dpTxt()` escapa o nome do ciclo, pois o aviso agora usa innerHTML. Classe `.dpf-base-link`.
- Editar ciclo e Avaliação individual não usam base (aviso oculto).
- Harness `dpform`: agora 14 linhas (TB branco / TB voltar base).
- Nota: a base vem de `_dpCiclos` em memória; se o usuário excluir ciclo em outra aba sem recarregar, a base pode ficar desatualizada (F5 resolve).

## Formulário de ciclo — ✕ e linha de datas (publicado 17/12/2026)
- `.dpf-head` tem botão `✕` (classe `.dpp-x`, mesmo padrão dos painéis) → `dpFecharModalCiclo()`. Vale para Novo ciclo, Editar ciclo e Avaliação individual (mesmo modal).
- Linha `.dpf-row3` (datas): rótulos curtos "Início" / "Fim" / "Prazo do gestor" (title com "… do período avaliado"); CSS: form-group flex column, label `nowrap` + ellipsis, input `margin-top:auto` → campos sempre alinhados mesmo com a etiqueta "sugerido". Fonte mantida.

## Tela do ciclo reorganizada + confirmação de retirada (publicado 17/12/2026)
- `dpRemoverParticipante` (ciclo em preparação): pede `dpConfirmDialog('Retirar da lista?', …, 'Retirar')` antes do DELETE; regra igual (sem motivo). Harness `dprem` (2 linhas T).
- Cabeçalho do drawer: `<span class="dp-hd-acoes">` com `.dp-hd-btn` "ℹ️ Detalhes" / "🕒 Histórico" (ghost, ao lado do ✕). `.dp-dc-acoes` removido da linha de abas.
- Linha de abas `#dpDcTabs` oculta quando o ciclo não é aberto/em_andamento/encerrado (em preparação só existe Participantes) — controlado em `dpAbrirDrawerCiclo`.
- `#drawerDpCiclo .drawer-body { padding-top:0 }`.
- `.dpp-resumo` agora é barra FIXA (`position:sticky; top:0`), 1 linha: "**N participantes** · seleção" + botões "↻ Atualizar" (title "Atualizar pela equipe/seleção: …") e "+ Incluir pessoa". Aviso do ciclo liberado virou ícone `.i` (title) + `<span class="d" hidden>` com o texto.
- Testes dppan/dplib atualizados para os rótulos curtos (procuram "↻ Atualizar<", "+ Incluir pessoa", title "Atualizar pela …").

## Incluir pessoa — seleção do ciclo primeiro (publicado 17/12/2026)
- `_dpIncFiltrar`: busca continua em TODOS os ativos (permite empréstimo de outra equipe), mas agrupa: `daSel` = `_dpFiltrarElegiveis(ativos, {...ciclo, data_inicio:null, data_fim:null})` (seleção ignorando datas) → seção com título `_dpDescSelecaoCiclo` (por_gestor: "Equipe de …"; demais: "Da seleção do ciclo — …"); resto em "Outras equipes" (por_gestor) / "Fora da seleção". Até 30 por seção.
- Sem texto digitado: dica `.dpp-dica` + lista de quem é elegível e está fora da lista, usando `_dpFiltrarElegiveis(ativos, ciclo)` COM datas (mesma regra do ↻ Atualizar). Se ninguém, mostra "Digite um nome ou matrícula".
- Subtítulo do painel explica a busca. Gravação/regras inalteradas. Harness `dpinc` (6 linhas T).
- Lição: "Incluir pessoa" ≠ "Atualizar" — o usuário tende a usar Incluir para trazer alguém da própria equipe; por isso a equipe aparece primeiro.

## Busca na lista de participantes (publicado 17/12/2026)
- Campo `.dpp-busca` (#dpPartBusca) dentro da barra fixa `.dpp-resumo` (só quando há participantes e a barra aparece: RH/admin, preparação/liberado). Linhas da lista têm `class="dpp-pr"` + `data-busca="nome matrícula"` (minúsculas, via `_dpTxt`).
- `_dpPartBusca` (estado) + `_dpPartFiltrar()`: esconde linhas via `hidden` (CSS `.dpp-pr[hidden]{display:none!important}` — necessário porque a linha tem display:flex inline), contador "N de T" em #dpPartAchados, ✕ só com texto, aviso #dpPartNada. Digitar NÃO re-renderiza (foco preservado); `dpRenderParticipantes` reaplica o filtro ao final. `dpFecharDrawerCiclo` zera a busca.
- Visão do gestor (containerId gdptab-participantes) sem busca. Só visual — nenhum dado alterado. Harness `dpbus` (8 linhas T).

## Formulário de avaliação — lista, desempenho, Limpar, linha clicável (publicado 17/12/2026)
- **Lista redesenha ao fechar (fonte única):** `fecharFormAval()` termina com `setTimeout(_dpAtualizarListasAval, 0)` — vale para Fechar, Descartar, Salvar, "Salvar e fechar" (RH e gestor). Os `setTimeout(_dpAtualizarListasAval)` avulsos de `salvarAvaliacao`/`dpFecharFormAvalSeguro` foram removidos. Harness `dpfch` (3).
- **Abertura imediata (A):** `dpAbrirFormAvaliacao` chama `_dpFormMostrarCarregando(part)` antes de carregar: nome/cargo/foto do snapshot, corpo "Carregando avaliação…" (`.dp-aval-carregando`), painel com classe `dp-carregando` (esconde `.modal-aval-footer-acoes`), `_dpAvaliacaoAtual=null`, nav oculta. `_dpExibirForm` remove a classe. Erro → `fecharFormAval()` + toast. `dpFecharFormAvalSeguro`: se `_dpFormCarregando && !_dpAvaliacaoAtual` → fecha e descarta (seq guard). Navegação (dpNavForm) inalterada (mantém atual visível + "Carregando…" na nav).
- **Sem busca inútil (B):** `_dpCarregarForm` — `novaAval` → respostas = `Promise.resolve([])`.
- **Critérios (C):** `_dpFormCache[versaoId]` agora guarda **Promise** (`_dpCarregarVersaoForm`), compartilhada entre pré-carga e abertura; falha apaga a entrada (retry). `_dpPreCarregarVersaoForm` chamado ao entrar na aba Avaliações (RH em `dpShowDcTab`, gestor em `gestorDpShowTab`). `_dpCarregarForm` inicia `versaoP` antes do POST (paralelo). Criação lazy da avaliação ao abrir, evento `avaliacao_iniciada`, status, salvamento e permissões preservados. Harness `dpperf` (12). Decisão da Dani: NÃO criar avaliação só ao salvar a 1ª resposta.
- **Limpar avaliação:** `dpLimparAvaliacao(btn)` — sem respostas gravadas, nada marcado e status nao_iniciada → toast "Não há respostas para limpar." (sem diálogo/banco); botão "Limpando…" + `_dpLimpando`; PATCH via `_dpPatchMinimal`; guarda de troca de tela; após limpar: `_dpAplicarHistorico()` (reaplica chips do ciclo anterior já em memória), `dpAtualizarProgressoAval()`, `_dpAtualizarListasAval()`. Apaga só `dp_respostas?avaliacao_id=eq.<atual>` — histórico de meses anteriores nunca é tocado.
- **Histórico de critérios:** `_dpHistResultado = {avalId, ok}` gravado no retorno do RPC `dp_fn_historico_criterio_batch`; `_dpAplicarHistorico()` centraliza preenchimento/"Histórico indisponível" (antes duplicado). Reset em `_dpExibirForm`. Harness `dplimp` (6).
- **Linha clicável:** em `dpRenderAvaliacoes`, linha `.dp-aval-linha` com `onclick="if(!event.target.closest('button'))<fn>(id)"` — concluída → `dpAbrirFormAvaliacaoReadonly`, senão `_onAvaliarFn`; não participa sem clique; nome `.dp-aval-nome` sem onclick (evita abrir 2x); hover fundo leve + nome azul. RH e gestor. Harness `dplinha` (4+).
- Lição: "status errado na lista" com banco certo costuma ser página aberta desde antes do deploy — conferir banco (read-only) e pedir F5 antes de concluir bug.

## Status pelas respostas + observação do mês anterior (publicado 18/12/2026)
- **Critérios em branco não são gravados:** `_dpColetarRespostasForm` pula critério sem conteúdo (`_dpRespPreenchida`: resposta, escala, valor ou observação), exceto se já existe linha gravada (para apagar a resposta anterior ao desmarcar).
- **Status centralizado:** `_dpStatusPelasRespostas()` — nada preenchido → `nao_iniciada`; tudo respondido → `respondida`; senão `em_andamento`. Usado no Salvar (`salvarAvaliacao('em_andamento')`) e na navegação Próximo/Anterior. Na navegação, se continua nao_iniciada não faz PATCH; no Salvar, nao_iniciada não grava `iniciada_em`. Ajuste RH e Concluir inalterados. Causa: avaliação do Adilson tinha 10 linhas vazias + em_andamento gravadas por salvamento em branco. Teste `dpvazio.js` (5).
- **Observação do mês anterior:** migration **165** — `dp_fn_historico_criterio` devolve também `'observacao'` (só leitura, mesma assinatura, batch inalterado). Em `_dpAtualizarChipsHistorico`, se `hist.observacao` → 💬 (`.aval-hist-obs`) dentro do selo "Novembro: ✓ SIM/✗ NÃO" + classe `tem-obs`; balão flutuante `#dpHistTip` (fixed, fundo #F5F8FF, borda #C7D7FE, `textContent` — seguro) via `_dpHistTipMostrar/_dpHistTipEsconder` no mouseenter/leave; escondido ao re-render e em `fecharFormAval`. Teste `dpobs.js`.
- **Decisão de design da Dani (não reabrir):** a tela da avaliação fica exatamente como está — selo "Novembro: ✓ SIM" com as cores atuais, sem título de coluna, sem cabeçalho, sem setas extras, sem mudar o (i). Mockups com coluna/cabeçalho/selo neutro foram rejeitados como poluídos. Mudanças visuais nessa tela: mínimas e sempre por mockup antes.

## Atualização 22/12/2026 — Diretoria, ordem das abas e KPIs da Trajetória
- **Diretoria abre na Trajetória Profissional** (antes via sec-modelos "active" do HTML com botões do RH). No init: se `isDiretoria`, troca a seção ativa ANTES dos awaits; no fim do init chama `showSec('trajetoria')` e não roda `renderModelos()`.
- **Guard em showSec**: diretoria/gestor nunca abrem `configuracoes|competencias|modelos|ciclos`.
- **Ordem das abas (todos os perfis)**: Trajetória Profissional antes do PDI.
- **KPIs da Trajetória clicáveis** (`trKpiClick(k)`, estado `_trKpiFiltro`, classe `.tr-kpi-click.on`; clicar de novo desfaz; combina com busca/setor/função):
  - `colab` → só quem tem histórico D&P; `ciclos` → quadro `#tr-kpi-detalhe` com ciclos encerrados (nome, período, nº avaliados via `_trCiclosAval`) + lista só de avaliados; `feed` → `_trFeed90Set` (feedback 90 dias); `pdi` → `_trPdiSet`.
  - Recorte por perfil igual aos números (gestor = equipe).
- **PDI ativos** agora calculado: `pdi_planos?status=eq.ativo` cruzado por **matrícula** com colaboradores visíveis (pdi_planos não tem colaborador_id). Em 22/12 a tabela está vazia (0). **Pendência**: adicionar colaborador_id em pdi_planos quando PDI entrar em uso (risco de matrícula repetida entre empresas).
- **Linha do tempo da Trajetória (22/12/2026)**: data exibida completa `formatDate(h.data)` (dd/mm/aaaa) em vez de mês/ano — dia importa para feedbacks. Relatório completo já usava data completa.
- **Diretoria sem card de ciclos (22/12/2026)**: KPI `ciclos` filtrado fora quando `_perfil === 'diretoria'`; selo da lista vira "N avaliações" (RH/Gestor mantêm "ciclos"). Decisão da Dani: Trajetória = pessoas; avaliação já fica no histórico. Visão do Gestor ainda a validar (Gestor NÃO tem aba Ciclos; Minha Equipe mostra só ciclos abertos).
- **Visual modernizado da Trajetória (22/12/2026)** — mesma informação/funcionalidade:
  - Painel `.tr-fbar` com busca `.tr-search` (borda #C4CAD4, foco azul) + botões `.tr-ddb` 🏢 Setores / 💼 Funções.
  - **Multi-seleção**: `_trFiltroSetor`/`_trFiltroCargo` agora são **Set**; `trSyncDropdown` monta checkboxes (`trToggleOption`) a partir das `<option>` do select oculto (que continua sendo a fonte populada). Removidos `trSelectOption`/`trSyncDropdownActive`.
  - `trRenderChips()` (chamado no `trRenderLista`): contador nos botões, linha "Filtros ativos" com chips (busca, KPI, setores, funções) + `trRemoverChip(i)` e botão vermelho `trLimparFiltros()`.
  - `#tr-res`: "N colaboradores" / "Mostrando X de N" (`_trTotalBase` = após recorte de perfil, antes dos filtros). Lista vazia com botão Limpar filtros.
  - KPIs com ícone (`.tr-kpi-ic`) e "✓ filtrando" quando ativo.

## Trajetória — perfil modernizado (22/12/2026)
- Código único para RH/Gestor/Diretoria (só permissões variam). Mini-stat do perfil: "Avaliações" para todos.
- **Gráfico** `trRenderGraficoCiclos(avalList)` → guarda `_trGrafAval` (com `_ref` {m,a} via `_trRefMes`: mês/ano do título "… - Novembro/2026", fallback `data`) e renderiza `#tr-graf` com `trGrafConteudo()`. Barras SVG (viewBox 340×170), eixo Y em R$ completo (`_trBrl`), tracejado do máximo se `resultado_valor_max` único, cor por `trCorAting` (100% verde / ≥70% âmbar / <70% vermelho), valor sobre barra só se ≤6 barras, mês abaixo (≤18 barras; senão só Jan), ano sob Jan/1ª barra, tooltip SVG `<title>`. Resumo: média, último mês ▲/▼, meses com máximo X de N.
- **Período**: dropdown `.tr-graf-per` (`trGrafToggleMenu`, `trGrafSetPer`, estado `_trGrafPer` '12'|'all'|ano). Só aparece se >12 avaliações ou >1 ano. Fecha por click fora (listener global).
- **Linha do tempo**: chips `#tr-tl-chips` (`_TR_TL_FILTROS`: Todos/Avaliações/Feedbacks/PDI c/ contagem; PDI só se houver) via `trFiltrarTimeline(f)` (estado `_trTlFiltro`). `trRenderTimelineItens` agrupa por ano (`.tr-tl-ano`), ano mais recente aberto (`_trTlAnoRecente`, `_trTlAnos`, `trTlToggleAno`), limite 10 por ano + `trTlVerMais` (`_trTlMais`). Item (`itemHtml`, ids `tr-hi-idx`, expand `trBuildExpandHtml`, editar/excluir) inalterado. `trRenderTimeline` reseta estado.
- Mockup: Downloads/mockup_grafico_trajetoria.html (fora do repo).
- **Gráfico limpo (22/12/2026, substitui parte do bloco acima):** sem eixo Y, sem gridlines, sem linha de máximo, sem legenda e sem subtítulo. Rótulo de valor em TODAS as barras (`_trBrl`; >8 barras sem "R$", ex. "400,00"; fonte 9/7.5/6.5). Ano junto do mês embaixo (`<tspan>` na 1ª barra e em cada Jan) + pontilhado vertical na virada de ano. Seletor de Período sempre visível. Cards do resumo: número + `<small>` embaixo ("N meses" · "▼ R$ x vs. outubro"/"= mês anterior" · "%" ). Cores SÓ no gráfico: azul #7DA7F5 = valor máximo, coral #F58A80 = abaixo do máximo (decisão da Dani, mais elegante); `trCorAting` (timeline) inalterado.

## Advertência disciplinar (22/12/2026) — migrations 171 + 172
- Grava em `dev_historico` com `tipo='advertencia'`, `titulo='Advertência — <motivo>'`, `data`=ocorrência, nova coluna `dados JSONB` {motivo, ciencia:'assinou'|'testemunhas', carta_path, cancelada, cancel_justificativa, cancel_por, cancel_em}. `_trFetchHist` SELECT inclui `dados` (exige a coluna).
- Permissões: **RH/Admin** registram, editam (texto do fato), excluem e cancelam; **Gestor** (só equipe) e **Diretoria** só visualizam. Botão ⚠️ no form só p/ rh/admin.
- Banco: trigger `dp_advertencia_guard` (SECURITY DEFINER) atua SÓ em tipo advertencia: exige auth_perfil rh/admin ou flag `dp.adv_rpc`; edição/exclusão logam em `colaboradores.historico` (tipos advertencia_editada/excluida, usuario = perfil). RPCs `fn_dp_registrar_advertencia(p_colaborador_id,p_data,p_motivo,p_descricao,p_ciencia,p_carta_path,p_usuario)` e `fn_dp_cancelar_advertencia(p_id,p_justificativa,p_usuario)` — ambos logam na ficha. 172: descrição opcional se houver carta (vazia → NULL; tela mostra "Detalhes na carta anexada").
- Cartas: bucket **privado** `dp-advertencias`, caminho `<colaborador_id>/<timestamp>.<ext>`; policy INSERT rh/admin, SELECT rh/admin/diretoria + gestor se pasta ∈ auth_gestor_equipe_ids(); sem UPDATE/DELETE (excluir registro mantém o arquivo). Upload via fetch `/storage/v1/object/dp-advertencias/...` com HDR.Authorization; visualização por signed URL 300s (`trAdvVerCarta`).
- Front: `trAdvFormHtml`, `trFbTipo` (tipos em botões; hidden `#tr-fb-tipo` mantém `trSalvarFeedback` intacto), `trSalvarAdvertencia`, `trAdvCancelar` + `trAdvPedirJustificativa` (modal próprio). Timeline: TIPO_LABEL advertencia `tag-adv`, chip "⚠️ Advertências", card coral (`.hist-item.adv`), 4º mini-stat só se houver advertência ativa. Não entra ainda no Relatório completo; carta gerada pelo sistema = fase futura.
- Fix: `trEditarFeedback` — form inline com `pointer-events:auto` + stopPropagation (o card fica `pointer-events:none`; antes o mouse não funcionava no editor).

## Catálogo de tipos, perfil, relatório (22/12/2026) — migration 173
- `dp_tipos_registro` (173): codigo PK, nome, icone, categoria (feedback|acompanhamento|disciplinar), perfis_registro[], setores[], cargos[], campos JSONB (texto|brl|numero|pct|data|mes), descricao_obrig, sistema, ordem, ativo. Guard: codigo imutável; sistema só nome/icone/ordem. RLS: select authenticated; insert/update rh/admin; sem delete. Fallback front `_TR_TIPOS_PADRAO`.
- Front: `trLoadTipos`, `_trTipo`, `_trTiposDoForm(colab)` (perfil/setor/cargo), `trFbCamposHtml` (mes = select 12 meses, anterior selecionado), `_trCamposResumo` ("Meta · Realizado · % da meta"). Config: card "Tipos de registro da Trajetória" (`trCfgTiposHtml`, `trCfgTipoEditar`, `trCfgTipoSalvar`). `trSalvarFeedback` grava `dados` + título "Nome — Mês/Ano".
- Formulário começa FECHADO: `_tipoIni=''`, hint `#tr-fb-hint`; `trFbTipo` abre com animação `.tr-fb-anim`, clicar no mesmo tipo fecha; `trFbFechar`; `trFbCancelar` confirma descarte se preenchido.
- Cabeçalho do perfil: `.tr-phd` (botão ‹ `.tr-phd-bk` → `trVoltarLista`, foto 56px, nome único, sub "cargo · setor · Admissão", ações 🎯 Novo PDI / 📄 Relatório), KPIs `#tr-perfil-kpis` (Advertência só se houver). `#tr-perfil-resumo` oculto se sem gráfico/PDI.
- Gráfico: altura fixa 160 (W = largura real do card), rótulos 11px cinza, barra máx 36px; resumo `.tr-graf-sum b` 14px/600.
- Relatório (`trGerarRelatorio`): documento `.rel-page` (barra ✕ + Imprimir), cabeçalho REVEST + emissão/emissor, identificação sem repetição, resumo em linha, SVG compacto, seções Avaliações / Acompanhamentos / Feedbacks e anotações / Advertências / PDI (só se houver), "% do valor máximo" (não "da meta"), rodapé confidencial. Classificação por catálogo + fallback `tipo==='acompanhamento_meta'`.

## Configurações — menu lateral + painel único (22/12/2026)
- HTML `sec-configuracoes`: faixa `#cfgGuia` ("Como configurar" 1→4, ✕ = `cfgGuiaFechar`, lembra em localStorage `dp_cfg_guia_off`) + `#confBody`. Sidebar Resumo/Sequência removida (`sideConf*` sumiram; o código tem guard `if (el)`).
- `renderConfiguracoes` gera `.cfg-lay` = `<nav class="cfg-nav">` (grupos Avaliações / Ciclos / Trajetória, botões `.cfg-nav-it[data-cfg]`) + `.cfg-pane` com os 6 `.cfg-card[data-cfg]` (escalas, tabelas, metodos, avaliadores, motivos, tipos).
- TODOS os cards ficam no DOM; `cfgIr(k)` só alterna display e recalcula contadores (`_cfgCont`). Assim os re-renders por id (confEscalas, confTabelasConceito, confCalculo, confAvaliadores, confMotivosNaoParticipa, confTiposRegistro) continuam funcionando. Seção atual em `_cfgSec` (padrão 'metodos'), preservada ao re-renderizar.
- Pendente (próxima etapa, se aprovada): redesenho das telas internas (régua de faixas da Tabela de conceito, prévia da Escala, confirmação padrão ao excluir).

## Configurações — telas internas (22/12/2026)
- Menu: `.cfg-nav-it` com ícone `.e` (📏 Escalas, 🏷️ Conceitos, 🧮 Métodos, 👥 Perfis, 🚫 Motivos de ausência, 🗂️ Tipos), contador `_cfgCont(v)` ('—' se zero), barrinha azul no ativo, grupos com divisória.
- Listas no painel: CSS escopado `.cfg-pane .row-card` (linhas sem card, moldura única no container por id).
- Métodos: ícone por `codigo` (media, media_ponderada, soma, percentual_atingimento, qualitativo); descrição dividida em texto + `.cfg-exige` a partir de "Exige".
- Perfis de avaliador e Motivos: lista só texto + "Editar" → `_cfgJanela(titulo, sub, campos, onSalvar)` (overlay `.tpm-ov`). `cfgEditarAvaliador` usa `salvarAvaliador`; `cfgEditarMotivo` usa `dpSalvarMotivoNaoParticipa` / `_dpInserirMotivoNaoParticipa(descricao)`; `dpAdicionarMotivoNaoParticipa()` agora só abre a janela (não cria "Novo motivo").
- Conceitos: `_cfgReguaHtml(faixas)` (régua 0–10, cores da faixa ou paleta, aviso de lacuna > 1 ponto ou sobreposição) na lista e no drawer (`#dvFaixasRegua`, `_cfgFaixasRegua` nos onchange).
- Escala: prévia `#escalaPrevia` via `_cfgEscalaPrevia` (oninput do label).
- Fora do escopo (não existe/ não feito): arrastar opções da escala, Publicar tabela de conceito, mudança no Excluir.

## Biblioteca de Competências em famílias (migration 174 — 23/12/2026)
- **Banco (só acréscimos):** `dp_familias` (nome, icone, cor, ordem, ativo) · `dp_competencias` (nome, descricao, tipo comportamental|tecnico, familia_id, areas text[] — vazio = todas as áreas, ordem, ativo) · `dp_criterios.competencia_id` (nullable). RLS: select admin/rh/diretoria/gestor; insert/update admin/rh; SEM delete (desativar).
- Seeds: 5 famílias (🤝 Relacionamento e Comunicação · 💪 Atitude e Compromisso · 🎯 Cliente e Resultados · 🛒 Técnico — Vendas · 🚚 Técnico — Processos e Sistemas) e 23 competências. Ligadas só as 20 perguntas da avaliação de vendas (lista explícita por id + trava: critério fora de dp_versao_criterios).
- **CD INTOCADO:** os 10 critérios do CD (Apresentação Pessoal, Assiduidade, Atendimento, Comprometimento, Comunicação, Pontualidade, Produtividade, Responsabilidade, Trabalho em Equipe, Zelo/Quebra) ficam com competencia_id NULL → aparecem no cartão "📋 Outros critérios". Verificado por hash (dp_versao_criterios+dp_criterios) antes/depois e 2.340 respostas. Ligá-los (opção B) só com aprovação da Dani.
- 8 competências seedadas ficam sem perguntas (as do CD) até a opção B.
- **UI (sec-competencias, aba Minha Biblioteca):** `renderBiblioteca` → `_bibHtml(lista, busca, area)`. Nível 1 = cartões `.bib-fc` por família (+ Outros); nível 2 = `_bibFam` com competências `.bib-cp` FECHADAS (`_bibAbertas`), perguntas `.bib-q` com menu `details.bib-mn` "⋯" (Editar/Duplicar/Desativar; Editar some se em uso). Filtros tipo/área REDUZEM os cartões (não trocam de tela); só a busca lista direto (com família ao lado; abre só quando bate em pergunta). `loadDpFamilias()` carrega `_dpFamilias/_dpCompetencias`. Modal critério tem select `#compCompetencia` (optgroup por família); "+ Nova pergunta nesta competência" usa `_bibCompNova`. Sidebar de contagens removida.
- **Próximo (etapa 2):** aba "Perfis de competências" (agrupamento por função selecionando da biblioteca, meta/peso por competência) → depois modelo com partes/escala própria, regras de leitura, gráficos (radar/barras/evolução), aplicação avulsa + lembrete 6/12 meses. Mockups: Downloads/mockup_avaliacao_vendas_fluxo.html e mockup_biblioteca_cartoes_kits.html.
- **Ações na biblioteca (migration 175 — 23/12/2026):** menu "⋯" (`details.bib-mn`) também na competência: ✏️ Editar (`bibEditarCompetencia` via `_cfgJanela`: nome, família, tipo, áreas separadas por vírgula), ⏸️ Desativar/Ativar (`bibAtivarCompetencia`), 🗑️ Excluir (`bibExcluirCompetencia`, só se NENHUMA pergunta ligada). Pergunta: 🗑️ Excluir (`bibExcluirPergunta`) só se não estiver em NENHUMA versão — `_dpCriteriosVinculados` (todas as dp_versao_criterios, rascunho incluso), distinto de `_dpCriteriosEmUso` (só publicadas, controla Editar). Banco protege em dobro: FK dp_versao_criterios→dp_criterios é NO ACTION. Migration 175 = policy `dp_competencias_del` (admin/rh). Critérios do CD nunca mostram Excluir.

## Perfis de competências (migration 176 — 23/12/2026)
- Tabelas: `dp_perfis` (nome, icone, descricao, cargos text[], area, status rascunho|ativo|cancelado) e `dp_perfil_itens` (perfil_id CASCADE, competencia_id OU criterio_id — CHECK exatamente um, ambos RESTRICT; parte comportamental|tecnico, meta nullable, peso, ordem). RLS: select admin/rh/diretoria/gestor; ins/upd/del admin/rh.
- Seeds: "🚚 Ajudante / Operador — CD" (ativo, 10 itens por criterio_id = critérios do modelo CD na mesma ordem, sem meta — só APONTA, modelo CD intocado) e "🛍️ Vendedor Júnior" (rascunho, Comercial, 15 itens por competência com metas da planilha da Dani).
- UI: aba "Perfis de competências" em Critérios (`#bibSecPerfis`, `renderPerfis`). Cartões `.pf-card` com ações; editor `_pfRenderEditor` (`_pfEd`): campos ícone/nome/cargos/área/situação, partes com meta/peso/✕, picker à direita por família + Outros critérios. `pfSalvar` grava itens NOVOS antes de apagar os antigos. `pfDuplicar` (cópia em rascunho), `pfStatus` (cancelar/reativar), `pfExcluir`.
- Próximo: Modelo usando perfil (escalas por parte, regras de leitura, gráficos radar/barras/evolução).

## PADRÃO GERAL DE AÇÕES DO MÓDULO (23/12/2026 — obrigatório)
- Ações de linha/cartão = SÓ ÍCONE SVG via `_icBtn(ic, tip, onclick, cls)` + objeto `_IC` (edit, copy, pause, play, trash, lock). Classe `.ic-b` cinza → hover azul; `.dg` (excluir) hover vermelho; `.lk` cadeado bloqueado com motivo. Etiqueta escura via `data-tip` (CSS ::after), não usar `title`. Agrupar em `.ic-acts`, sempre à direita, ordem Editar · Duplicar · Desativar/Ativar · Excluir. Nada de menu "⋯" (`details`) — removido (cortava e escondia ações). Não usar overflow:hidden em containers com etiquetas.
- Botões de fluxo (+ Novo, Salvar, Publicar, Cancelar) continuam com texto. Fechar janela = ✕ único no canto.
- Aplicado: Biblioteca, Perfis, Configurações (Escalas, Conceitos, Avaliadores, Motivos, Tipos de registro). FALTA: Modelos (blocos/critérios), Ciclos (participantes), PDI (menu ⋯ das ações), Trajetória. Tela de preenchimento da avaliação NÃO muda.
- Biblioteca: área só quando restringe, na linha de baixo ("1 pergunta · Comercial") — nunca selo "Todas as áreas". Competência aberta: borda esquerda azul + cabeçalho #F5F8FF; perguntas numeradas `.bib-qn`, separadas por linha fina; botão `.bib-add` "＋ Adicionar pergunta". Mesmo formato em Todos/Comportamentais/Técnicas/busca/Outros.
- Deploy: se Pages falhar com "No artifacts named github-pages", rerun não resolve — fazer commit vazio e push.
- **Padrão de ícones aplicado em todo o módulo (23/12/2026):** além de Biblioteca/Perfis/Configurações, agora Modelos (lista: edit/trash ou lock "em uso"; perguntas da versão: up/down/trash), Ciclos (excluir ciclo em preparação; participantes: x remover, ban não participante, undo reverter — drawer e lista), PDI (edit, trash = excluir/cancelar ação, undo reativar; wrapper `.ic-acts`) e Trajetória (feedback edit/trash; descrição escapa `"` → `&quot;`). `_IC` ganhou up, down, x, ban, undo. Botões de ação principal (+ Versão, Continuar preparação, + Nova ação, + Andamento) e de confirmação continuam com texto. Regra: toda nova ação de linha usa `_icBtn` — nunca botão de texto/emoji solto.

## Modelo a partir de Perfil — Etapa 1 (23/12/2026, migration 177)
- **Banco (só acréscimos):** enum `dp_tipo_calculo` += `por_competencia` (+ linha em dp_tipos_calculo_config); `dp_versoes.perfil_id`; `dp_versao_blocos.escala_id/peso` (parte com escala e peso próprios); `dp_versao_criterios.competencia_id/meta` (meta e peso da competência repetidos em cada pergunta dela). Escalas criadas: **Frequência** (Nunca…Todas as vezes) e **Domínio** (Não tem conhecimento…Multiplicador), 0–5, editáveis em Configurações.
- **Criar:** botão "🧩 Criar a partir de perfil" (Modelos) → `dvPfAbrirCriar` / `dvPfEscolher` / `dvPfCriar`: escolhe perfil, escala e peso por parte; cria modelo + versão (tipo_calculo por_competencia, perfil_id) + blocos por parte + perguntas ativas de cada competência (tipo_resposta escala). Itens de perfil com criterio_id também entram.
- **Construtor isolado:** `renderVersaoCriterios` desvia para `_dvPfRender` só quando tipo_calculo === 'por_competencia' — CD e demais modelos usam o construtor antigo. Funções: dvPfBloco (escala/peso da parte; escala propaga às perguntas), dvPfComp (meta/peso por competência), dvPfMover, dvPfRemover, dvPfAbrirAdicionar/dvPfAdicionar. Somente leitura se em_uso.
- **Cálculo:** `_dpNotaPorCompetencia` — competência = média das perguntas; parte = média ponderada (peso da competência); final = média ponderada das partes (peso do bloco). Branch `tc === 'por_competencia'` em dpCalcularAvaliacao (select ganhou bloco_id, competencia_id). Validado: exemplo do mockup = 3,6. `novaVersaoBaseada` copia perfil_id, escala/peso do bloco, meta/competencia_id.
- **Proteção CD:** hash `$TEMP/qh.sql` idêntico antes/depois (2340 respostas, 69 critérios); versão do CD segue `soma`.
- **Pendente — Etapa 2:** regras de leitura (Apto a Pleno / Dentro do esperado / Sugerir PDI, configuráveis) e gráficos (radar meta × resultado, gap, evolução 6→12 meses).

## Tela limpa — Biblioteca, Perfil e Modelo (23/12/2026)
- Abas da Biblioteca em **pílulas com ícone** (📚/🧩/💡); descrição dinâmica `#bibTabDesc` abaixo (setBibTab).
- **Editor de perfil e construtor por_competencia no mesmo padrão** (classes `.pfx-*`): coluna única; cabeçalho enxuto (ícone, nome, selo, "Cargo · Área" + "✏️ Editar detalhes" — campos sempre no DOM para `_pfColetar`); partes recolhíveis com resumo (n competências · meta média); **meta em bolinhas 1–5** (`_metaDots`, clicar de novo limpa; meia nota existente preservada); **peso oculto** se todos = 1 ("Pesos iguais · personalizar"); ações ↑↓🗑 no hover (`.pfx-acts`, sempre visíveis em touch); rodapé fixo Cancelar/Salvar no perfil.
- **Janela única de adicionar** `_compPicker({titulo, excluir, soltos, onAdd})` — busca, famílias fechadas, só competências disponíveis (fora e com perguntas), seleção múltipla. Usada por `pfAbrirAdicionar(parte)` (item entra na parte clicada) e `dvPfAbrirAdicionar(bloco)`. Painel lateral `#pfPick`/`pfAdicionarSel` removidos.

## Etapa 2 — Resultado com gráficos, leitura configurável, PDI opcional e devolutiva (23/12/2026)
- Migration 178 (só acrescenta): `dp_versoes.regras_leitura jsonb`; `dp_resultados.leitura_rh/leitura_rh_por/leitura_rh_em`; tipo `devolutiva_avaliacao` em dp_tipos_registro.
- Só para versões `tipo_calculo='por_competencia'` (CD intocado; hash CD conferido igual).
- `dpAvalFormSetReadonly(true)` chama `_dpResInjetar()`: move o conteúdo do form para `#rsResp` e cria abas `📊 Resultado` / `📝 Respostas` (`dpResAba`). Painel `#rsPainel` via `_dpResCarregar` → `_dpResRender` (estado `_dpRes`).
- Cálculo: competência = média das perguntas; parte = média ponderada por peso; final = `dp_resultados.nota_final` (fallback: ponderada por peso do bloco). Esperado = meta.
- Regras: `_DP_REGRAS_PADRAO` (Apto a Pleno 0 abaixo + nota≥4 / Dentro do esperado ≤2 / Sugerir PDI ≥3, pdi:true); campos {nome, icone, cor, min_abaixo, max_abaixo, nota_min, pdi}; primeira que casa vence (`_dpAplicarRegras`). Editor no construtor: seção recolhida `#dvRegras` (`_dvRegrasHtml`, dvRegraSet/Mover/Remover/Add, grava em dp_versoes).
- RH ajusta leitura (`dpResAjustarLeitura`, select; vazio = volta à sugestão). Gestor/RH: `dpResCriarPDI` (só ao clicar; pdi_planos com avaliacao_id, uma ação por competência abaixo) e `dpResRegistrarDevolutiva` (dev_historico tipo devolutiva_avaliacao, com ciclo/avaliação/nota). Diretoria só lê.
- Gráficos: `_dpGauge` (nota + marca esperado), `_dpBarra` com rótulos SEMPRE visíveis "Nota X" e "Esperado Y" + diferença (preferência da Dani), começa só com abaixo do esperado ("Ver todas"); `_dpLinha` evolução só se houver ≥2 avaliações do mesmo modelo. CSS `.rs-*`.
- Pendente: validar com ciclo real do Vendedor Júnior.

## Tela de Modelos — visual limpo (23/12/2026)
- Só visual; mesmas funções (abrirDrawerVersao, novaVersaoBaseada, publicarVersaoDirecto, criarVersaoModelo, abrirEditarModelo, excluirModelo).
- HTML `#sec-modelos`: KPIs `.mdl-kpis` (ids mantidos sideModAtivos/sideModCiclos/sideModInativos), busca + pílulas `#mdlFiltro` (`mdlFiltrar`, `_mdlAplicarFiltro` por `data-st` pub/rasc/inat, esconde section-header vazio). Sidebar e "Últimas ações" (nunca populado) removidos.
- `renderModelo`: cartão `.mdl-card` numa linha — ícone por tipo (🧩 por_competencia, 📦 CD/produtividade, 🛒 vendas, 📋 demais), linha "vN · Cálculo", selo, botão principal (Configurar rascunho / Ver publicada; versão principal = rascunho mais recente, senão a última), dica âmbar no rascunho, ações `_icBtn` edit/trash|lock + menu ⋯ `.mdl-dd` (`mdlMenu`; Publicar/Nova versão + Versão em branco). >1 versão: "N versões ▾" (`mdlToggleVersoes`, `#mdlv-<id>`).
- Investigado "tela não abre": simulação com dados reais abriu Ver (CD) e Configurar (Vendas) sem erro, antes e depois das mudanças — não reproduzido; pedido Ctrl+Shift+R e qual modelo.

## Versão: consulta, início, passos, Nova versão e lixeira de seção (23/12/2026)
- Drawer da versão: `_dvAplicarModo()` no fim de `abrirDrawerVersao`.
  - Consulta (publicada/readonly): classe `.dv-ro`, abas `#dvRoTabs` (`dvRoAba('aval'|'cfg')`) — "Como o avaliador vê" = preview-mode com `dvRenderPreview` (+ `_dvResumoPrevia`: nº perguntas/tipos, cálculo, ~tempo); "Configuração" = builder. Oculta config row, head da prévia e botão Prévia.
  - Rascunho vazio (0 perguntas e 0 blocos, não por_competencia): overlay `#dvInicio` (`_dvInicioRender`) com 3 caminhos: perfil → `dvPfAbrirCriar(versaoId)` (`_dvPfAlvo`: PATCH da versão vazia p/ por_competencia + monta blocos/perguntas, confere vazia antes); Do zero → `dvInicioZero` (Set `_dvInicioDispensado`); Copiar → `dvInicioCopiar`/`dvCopiarConfirmar` (copia config + blocos + perguntas genericamente, origem intacta).
  - Passos `#dvSteps` (`_dvSteps`, chamado em atualizarStatusBarVersao) só informativos. Rascunho vazio: barra azul (não mais vermelha).
  - Linhas cortadas corrigidas: `.dv-crit-card{flex-shrink:0}`.
- Modelos: menu ⋯ removido → botão secundário visível (Publicar / Nova versão) + `_icBtn('plus','Nova versão em branco')` (ícone `plus` novo em `_IC`).
- `novaVersaoBaseada` corrigido: não envia `faixas_conceito` (dp_versoes) nem `descricao` (blocos) — colunas inexistentes que faziam dar erro; copia blocos/perguntas com TODOS os campos (`_sem` tira id/versao_id: inclui valor_se_sim/nao, instrucao_avaliador, snapshot, nota_min/max), numero = máx+1, erro mostra sbErrMsg.
- Seção: montagem clássica usa `_icBtn` edit/trash sempre visíveis (`.dv-secao-actions` opacity); `excluirBloco` com dpConfirmDialog e bloqueio em_uso (perguntas vão p/ Sem seção). Perfil: `dvPfExcluirParte` (apaga perguntas da parte só na versão + bloco).
- Conferência do CD: usar hash só da versão do CD (`$TEMP/qh_cd.sql`, versao f9bbd6f9…, h=12b7beb3…) — o hash geral muda quando a Dani monta Vendas (já tem 7 perguntas no rascunho).

## Critério na montagem: lixeira no cabeçalho + arrastar (23/12/2026)
- `_dvBuildCritCard`: `_icBtn('trash')` em `.dv-crit-del` no cabeçalho (só se !readonly); `removerCrit` usa dpConfirmDialog, bloqueia em_uso, remove só da versão.
- Arrastar: `dpCritDragStart` faz `dataTransfer.setData`; `ondragenter` com preventDefault; dragover sempre preventDefault; dragleave ignora filhos; dragend limpa destaques. CSS `.dv-crit-card.crit-row-dragover` (linha azul acima) — antes o destaque era só `td` (tabela), sem feedback nos cards. Pendente: Dani confirmar no navegador.

## "Sem seção definida" + Transformar em seção; modelo Vendas montado (23/12/2026)
- Montagem clássica: rótulo "Sem seção definida" (lista, cabeçalho, mover, excluir seção) + dica âmbar; botão `dvTransformarEmSecao` (modal `#modalTransfSecao`, `dvTransformarConfirmar`: cria bloco e PATCH `bloco_id=is.null` da versão → novo bloco; bloqueia nome repetido).
- Dados (aprovado pela Dani): rascunho "Avaliação de Desempenho em Vendas – Semestral" v1 (63d2823a…) remontado por SQL a partir do perfil Vendedor Júnior: tipo por_competencia, Comportamental 50% (8 comp/13 perguntas, escala Frequência) + Técnica 50% (7 comp/7 perguntas, escala Domínio), metas do perfil. Removidos do rascunho os 7 critérios numéricos que ela tinha posto (seguem na Biblioteca). Backup em $TEMP/bk_vendas_v1.json. Script: $TEMP/montar_vendas.sql. CD intacto (hash 12b7beb3…). Falta a Dani revisar e publicar.

## Correções de 28/12/2026 (modelo Vendas por perfil)
- **Configurar não abria** em modelo por perfil quando a Biblioteca não tinha sido carregada: `_dpCompetencias` começa `null` → `_dvPfRender`, `_dvPfGarantirBase` e um `.find` quebravam. Agora usam `(_dpCompetencias || [])`.
- **Opções de escala "undefined"**: o campo real em dp_escala_opcoes é `label` (não `rotulo`). Prévia e formulário usam `op.label ?? op.rotulo`. Só aparecia agora porque Vendas é o 1º modelo com escala (CD é Sim/Não).
- **Pergunta sumia ao lado das 6 opções**: classe `.aval-card--escala` (opções em linha própria, texto quebra linha) na prévia e no formulário real.
- **Agrupamento por competência** (só quando `vc.competencia_id`; CD não tem): `_dpCompHeader(lista, i)` insere `.aval-comp-head` "Competência · meta X · N perguntas · vale a média" antes da 1ª pergunta; `_dpTxtPergunta` mostra o texto (`criterio_nome_snapshot`/descrição) em vez do nome (na Biblioteca o nome da pergunta = nome da competência); sem botão "i". Prévia e formulário carregam `loadDpFamilias()` se faltar o nome da competência (formulário só re-renderiza se não houver alteração).
- Visual: `.dv-crits-list > *{flex-shrink:0}` (partes do perfil sem corte), painel de seções 190px sem rolagem lateral.
- Pendente: Dani revisar a prévia e publicar o modelo de Vendas; testar Nova versão no uso real.

## 28/12/2026 (tarde) — Biblioteca por área, perfil expansível, prévia simulada
- **Configuração por competência**: rótulo "META ESPERADA" (`.pfx-meta-lbl`) antes das bolinhas; sub "N perguntas · cada uma respondida separadamente · nota = média". Bolinhas = meta, não resposta.
- **Perfil (Perfis de competências)**: competência com perguntas vira `<details>` (clique no nome mostra as perguntas ativas, só leitura); seta `.pfx-chev` também no builder do modelo.
- **Migration 179** (aplicada): tabela `dp_areas` (nome único, icone, cor, ordem, ativo; RLS igual dp_familias) + `dp_familias.area` (null = comum a todas). Seed: Comercial, CD, Marketing, E-commerce, Compras, Administrativo e Financeiro. Família "Técnico — Vendas" renomeada "Técnicas do Comercial" (area Comercial) e recebeu as 3 competências de "Técnico — Processos e Sistemas" (essa ficou ativo=false, não apagada); as 7 com areas=['Comercial']. Backup `$TEMP/bk_biblioteca_179.json`.
- **Biblioteca nível 1** (`_bibHtml`): bloco "🌐 Comuns a todas as áreas" (famílias sem area) + "🏢 Por área" (um `.bib-area` por dp_areas, fechado; `bibToggleArea`/`_bibAreasAbertas`; abre sozinho se a pílula da área estiver ativa; área sem família = linha simples "Nenhuma competência ainda") + "📋 Critérios sem competência" (soltos, inclui CD — NÃO marcar area nos critérios do CD). Selo `.bib-vaz` "N sem perguntas". Filtro de área virou pílulas `#bibAreaPills` (`_bibArea`, `bibFiltrarArea`); o select `bibFiltroArea` não existe mais. Não há tela para criar família/área (feito via banco).
- **Prévia = simulação**: faixa `.dv-prev-sim` "nada é salvo"; Sim/Não clicáveis (`dvPrevBin`), opções de escala clicáveis (`dvPrevOp`, `.dv-prev-op.on`), observação editável; rodapé Limpar/Salvar removido.
- `.aval-card-nome` quebra linha (sem reticências) na prévia e no formulário real.
- Alerta/badge "sem escala" e campo de escala no builder só para `tipo_resposta === 'escala'` (binário não usa escala).
- Hash CD (`qh_cd.sql`) inalterado após tudo: 12b7beb3c91150d443a7deebf473c2de.
- Pendente: gráfico de teia (radar) NÃO implementado — oferecido para a aba Resultado; Dani renomear "Sistemas (Fronter e Cria)" em Minha Biblioteca.

## 28/12/2026 (noite) — Biblioteca em caixinhas por área (migration 180)
- Conceito: **Área → Comportamentais | Técnicas → Competência → Perguntas**. "Família" e "Comuns" saíram da tela (família virou detalhe interno: uma por área × tipo).
- **Migration 180** (aplicada, backup `$TEMP/bk_biblioteca_180.json`): `dp_familias.tipo`; 12 famílias "Comportamentais do X"/"Técnicas do X" (area+tipo); 8 comportamentais com perguntas → Comportamentais do Comercial (areas Comercial); 8 competências vazias de mesmo nome dos critérios do CD → Comportamentais do CD + criadas Comunicação e Responsabilidade do CD; os 10 `dp_criterios` do CD ligados (`competencia_id`) à competência do CD de mesmo nome; famílias antigas sem área → ativo=false.
- **Segurança CD**: formulário/cálculo usam `dp_versao_criterios.competencia_id` (snapshot, continua null no CD) — nunca `dp_criterios.competencia_id`. Hash `qh_cd.sql` igual (12b7beb3…, r=2340) antes/depois. Não marcar nada na versão do CD.
- Mesmo nome em áreas diferentes é permitido (Comunicação do CD ≠ do Comercial) — evita pergunta do CD entrar em Vendas.
- **UI** `_bibHtml` nível 1: `caixa(a)` por `_dpAreas` (fechada; `bibToggleArea`; abre com pílula), colunas `.bib-col` por tipo (respeita filtro Comportamentais/Técnicas), reaproveita `compHtml`; áreas vazias em `.bib-mini` "Áreas ainda sem competências"; famílias legado sem área e critérios soltos ainda aparecem como fallback.
- `bibNovaCompArea(area, tipo)`: cria competência na família área×tipo (cria a família se faltar). Primeira tela de criação de competência do sistema.
- Pendente: "Copiar de outra área" (não feito); gráfico de teia; editar competência ainda mostra select "Família".

## 28/12/2026 — Copiar de outra área + editar por Área/Tipo
- `_bibFamAreaTipo(area, tipo)`: fonte única da família interna da caixinha (cria se faltar). Usada por `bibNovaCompArea`, `bibCopiarArea` e `bibEditarCompetencia`. `_bibAreaDe(k)` = área da competência via família.
- `bibCopiarArea(area, tipo)`: janela com competências de outras áreas que têm perguntas (mesmo tipo primeiro, busca `.bcp-i`, nome já existente na caixinha = desabilitado "já existe aqui"). Cópia independente: novo dp_competencias (tipo da coluna, areas [area]) + POST em lote das perguntas ativas (nome, descricao, referencia, area, na_biblioteca, competencia_id novo). Não toca versões/perfis.
- Editar competência: campos Nome · Área (select de dp_areas) · Tipo; salva familia_id = `_bibFamAreaTipo`, areas=[area]. Campos "Família" e "Áreas" texto removidos.
- Botões da coluna: `.bib-colb` (⧉ Copiar `.bib-addc.sec` + ＋ Nova competência). CD hash inalterado.
- Pendente: Dani testar cópia real (ex.: Marketing); gráfico de teia.

## 28/12/2026 — Gráfico de teia + Relatório de devolutiva
- `_dpTeia(comps, cor, W=620, H=430)`: radar SVG (≥3 competências; senão ''). Etiqueta com a nota em cada ponto (laranja `#DC6803`/fundo `#FFF4E5` se abaixo do esperado), esperado = polígono tracejado, escala 1–5 no centro, nome ao redor quebrando em 2 linhas (≤16 chars/linha), tooltip com nota/esperado.
- `_dpTeiaResumo(p, icone)`: linha acima de cada teia (nota · esperado · "⚠ N abaixo: …" / "✓ todas atingiram").
- Aba Resultado: cartão "🕸️ Visão geral por competência" (uma teia por parte, empilhadas) entre a leitura e as barras; botão "📄 Relatório para devolutiva".
- `dpResRelatorio()`: abre nova aba (window.open + document.write) com A4 autocontido (CSS literal, sem var() — `_DP_COR` usa var, por isso cores locais `_cor`), barra "Imprimir / Salvar PDF" (some no print, `@page A4`). Seções: cabeçalho (snapshot nome/cargo/setor/unidade, ciclo, emitido por `_nomeUsuario`), faixa (modelo `R.versao.nome`, período do ciclo, concluída em, matrícula), 1 Resultado geral (gauge, selo leitura, KPIs por parte), 2 teias (520×380), 3 pontos fortes (top 3 ≥ meta) / a desenvolver (R.abaixo), 4 PDI (ações de pdi_planos.acoes se existir, senão linhas a preencher), 5 devolutiva (R.devs[0]), 6 comentários colaborador, assinaturas. Só leitura.
- Limitações: sem nome do avaliador (não carregado); conferir se `R.versao.nome` existe. CD não afetado (só por_competencia). Dani ainda não testou com avaliação real.

## 28/12/2026 — Relatório de devolutiva v2 (premium, aprovado)
- Substitui a v1 (removidos: faixa modelo/matrícula, gauge, PDI pré-montado, frases prontas, seção "Detalhe por competência").
- `_dpTeiaRel(comps, W=400, H=310)`: teia exclusiva do relatório (navy `#1E3A8A`, esperado cinza tracejado, nota abaixo do nome, âmbar se abaixo). A teia da aba Resultado (`_dpTeia`) é separada.
- `dpResRelatorio()` (síncrono): nova aba, 2 folhas A4 (`break-after:page`), CSS literal, barra "Imprimir / Salvar PDF" some no print.
  - Folha 1: filete gradiente, iniciais, nome/cargo/setor/unidade, REVEST + ciclo + concluída em; chip da leitura (cores literais `corL`); cartões `kpi()` (Nota final hero + uma por parte: barra, marca do esperado, diferença ±); "Em destaque" (▲ top 3 acima do esperado / ● todas abaixo); teias.
  - Folha 2: "Conversa de feedback · conduzida pelo gestor" — 4 blocos em branco (pontos fortes, desenvolver, ações O quê/Como/Até quando ×5, comentários) + assinaturas. Sempre em branco (não puxa devolutiva registrada) — decisão da Dani: não engessar o feedback.

## 28/12/2026 — Motivo da nota (observação) em todas as avaliações (migration 181)
- **Premissa da Dani**: toda avaliação deve permitir registrar o motivo da nota e manter o histórico no perfil do colaborador.
- Migration 181: `dp_versoes.exigir_motivo boolean default false` (nenhuma versão existente muda; CD = false).
- Form (`dpRenderFormAvaliacao`): perguntas escala/numérico/numerico_com_meta recebem `_dpMotHtml(vc, resp)` → link "💬 Anotar motivo" + `textarea#obs_${vc.id}` (classe `.aval-mot-ta`, NÃO `.aval-obs-input` do binário). A coleta já genérica (`obs_${id}` → `dp_respostas.observacao`). Binário do CD intocado.
- `_dpExigirMotivo` (carregado em `_dpCarregarVersaoForm` select `exigir_motivo` → `_dpExibirForm`). `_dpMotObrig(vc,v)` = exige && v < vc.meta. `dpAvalRadioChange` chama `_dpMotAtualizar` (abre/âmbar). `_dpMotivosFaltando()` impede status 'respondida' em `_dpStatusPelasRespostas`; toast de aviso ao salvar.
- Config: `_dvRegrasHtml` (só builder por competência `_dvPfRender`) ganhou `#dvMotivo` com switch `.dv-sw` → `dvExigirMotivo(el)` (PATCH dp_versoes).
- Resultado: `_dpResCarregar` lê `observacao, snapshot_opcao_label`; comps ganham `notas[]` {q, lab, v, obs}; `_dpBarra` mostra botão `.rs-ob` 💬 que alterna `.rs-notas` (hidden).
- Trajetória: após o bloco do snapshot de bônus (CD), fallback para avaliações sem `_trSnapshotFullMap`: busca `dp_respostas` com observacao + `dp_versao_criterios` (nome da competência ou snapshot) → `_trSnapshotCriteriosMap`. CD segue pelo caminho antigo.
- Visibilidade: RH/gestor/diretoria; não vai ao relatório de devolutiva nem ao Meu RH (decisão da Dani).
- Pendente: Dani testar em ciclo real (campo, obrigatoriedade, 💬, Trajetória).

## 28/12/2026 — Prévia com motivo + desmarcar
- Prévia (`dvRenderPreview`) espelha o formulário: escala recebe `_dvPrevMotHtml()` (💬 Anotar motivo, nada salvo). Opções `.dv-prev-op` com `data-v`/`data-meta`; `dvPrevOp` alterna (clicar de novo desmarca) e simula obrigatoriedade via `_dpVersaoAtual.exigir_motivo`. Removido o `<input radio>` oculto do label da prévia (evitava duplo clique cancelar o toggle).
- **Regra (Dani)**: o gestor sempre pode desmarcar uma resposta e deixar para depois. Formulário real já faz isso (`dpAvalRadioClick` desmarca se data-sel=1; coleta grava null) e `_dpMotAtualizar` remove a obrigatoriedade ao desmarcar.
- Lição: toda mudança no formulário real deve ser replicada na Prévia (caminhos de render separados).

## 28/12/2026 — Alerta "recomendado" como padrão
- Estados do motivo: `_dpMotEstado(meta, v, exige)` → 'req' (modelo exige + abaixo), 'rec' (abaixo, sem exigência — alerta âmbar suave "recomendado… ajuda muito na conversa de feedback", não bloqueia), '' (normal). Rótulo único `_dpMotRot(meta, est)`; usado no formulário, em `_dpMotAtualizar` e na prévia (`dvPrevOp`).
- **Decisão da Dani**: padrão = só alerta. `exigir_motivo` = false em todas as versões (Vendas foi ligado e desligado a pedido). A chave continua disponível no modelo.

## 28/12/2026 — Fix "Verificar e publicar" (Pendências vazio)
- RPC `dp_validar_versao` devolve `{ erros: [], valida: true }`; o front lia `data.valido` → sempre "Pendências:" sem itens. Helper `_dpValidaOk(d)` (aceita `valida`/`valido`/erros vazio; falso se `erro`/`message`) usado em `verificarEPublicar` e `publicarVersaoDirecto`. Regras de validação inalteradas.
- Modelo Vendas (63d2823a…) validado no banco: válido. Próximo passo da Dani: publicar, criar ciclo TESTE com 1 colaborador, testar fluxo completo; depois pedir limpeza dos dados de teste (ciclo/avaliação/observações) — só com aprovação.

## 28/12/2026 — Novo ciclo: abre em branco + período por periodicidade
- `dpAbrirModalCiclo`: novo ciclo NÃO autopreenche mais. `dpCicloVersao` onchange → `dpCicloModeloEscolhido()`: `_dpCicloBase = _dpUltimoCicloDoModelo(versão)` (só do MESMO modelo) e mostra banner "↻ Preencher com base em …" (clique → `dpCicloUsarBase`). `dpCicloComecarEmBranco` mantém o modelo. `_dpCicloIndividual` (individual abre em Personalizado).
- Quando: pills `#dpCicloPer` (mensal/trimestral/semestral/anual/personalizado), `_dpPer`, `_DP_PER_MESES`. Mensal = `dpCicloMes` (fluxo CD intacto: `dpCicloMesEscolhido` desloca o último ciclo; sem ciclo anterior → mês cheio). Tri/Sem/Anual = `#dpCicloPerN` + `#dpCicloPerAno` → `_dpPerAplicar` calcula início/fim, prazo fim+15 (`_dpSugerirPrazo`) e nome "Modelo · 1º semestre 2027" (`_dpSugerirNome`, só se vazio/sugerido). Resumo `#dpCicloPerRes` "📅 dd/mm a dd/mm · alterar datas"; Início/Fim (`.dpf-dt`) só em Personalizado ou "alterar datas" (`_dpPerDatasAbertas`). Inputs dpCicloInicio/Fim/Prazo continuam a fonte do salvar.
- `_dpPerInferir(ini,fim)`: span ≤1 mês → mensal (CD 26→25 = mensal); alinhados 3/6/12 → tri/sem/anual; senão personalizado. `_dpPerPelaPalavra(nomeModelo)` sugere pela palavra no nome. `_dpPerSync` ajusta UI ao editar/repetir. Repetir base não-mensal → período seguinte.
- CSS: `.dpf-per`, `.dpf-persel`, `.dpf-perres`, `#modalDpCiclo [hidden]{display:none!important}`, `.dpf-row2:has(#dpCicloPerGrp[hidden])`.

## 28/12/2026 — Avaliação SOB DEMANDA (migration 182)
- **Conceito (Dani)**: Comercial não é periódico — avaliação pontual quando o gestor/RH percebe que o vendedor pode evoluir (Jr→Pl→Sr); gera metas/PDI; sem reflexo em folha. Marco de 6 meses é só lembrete, nada obrigatório. CD = periódico, intocado.
- Migration 182: `dp_modelos.modo` ('periodico' default | 'sob_demanda', check `dp_modelos_modo_chk`); `dp_ciclos.sob_demanda bool`, `motivo text`, `iniciado_por uuid`. RPC SECURITY DEFINER `dp_iniciar_sob_demanda(p_versao_id, p_colaborador_id int, p_avaliador_id, p_nome, p_motivo, p_prazo, p_snapshot)`: RH/admin livre; gestor só colaborador de `auth_gestor_equipe_ids()` e avaliador = auth.uid(); exige versão em_uso de modelo sob_demanda; cria ciclo 1 pessoa já `aberto` (por_colaborador, data_fim = hoje, tipo gestor_direto) + participante. Testado em transação c/ rollback (gestor ok; fora da equipe e modelo CD bloqueados).
- Front: `dpAbrirSobDemanda()` (painel `dpAbrirPainel`, classes `.sd-*`): modelo, colaborador (tempo de casa `_dpMesesDeCasa/_dpTxtCasa`, "nunca avaliado" via `_dpSdJaAvaliados`), motivo chips `_DP_SD_MOTIVOS`, avaliador (RH: select gestores, sugere pelo param_gestor do colaborador; gestor: ele mesmo via `_dpMeuUid()` do JWT), prazo opcional → `dpSdIniciar` → abre drawer (RH `dpAbrirDrawerCiclo`, gestor `gestorDpAbrirDrawer`). Nome do ciclo "🎯 Nome · Modelo".
- Snapshot do participante: fonte única `_dpSnapColab(c)` (usada também por `dpAdicionarColaboradores`).
- Botões "🎯 Avaliar um colaborador" no toolbar RH (sec-ciclos) e gestor (sec-gestor-dp). Lembrete `dpSdLembrete('gdpSdLembrete')` só gestor (equipe 6+ meses nunca avaliada). RH sem lembrete (precisa escopo por área — pendente).
- Modelo: seção `#dvModo` (botões `.dv-modo`) no `_dvRegrasHtml` → `dvModoModelo(modo)` PATCH dp_modelos.
- Pendente: Dani colocar Vendas em "Sob demanda" e testar; limpar dados de teste com aprovação; lembrete RH por área.

## 28/12/2026 — Tela "Avaliações" (antiga aba Ciclos) redesenhada + migration 183
- Aba renomeada "Avaliações". Botão "Avaliação individual" removido (0 uso; função `dpAbrirModalCicloIndividual` mantida).
- Abas segmentadas `.av-seg` (Periódicas/Pontuais) via `dpAvTab(p, aba)` (p='rh'|'g'); contadores `_dpAvCont`. Botão único por aba no cabeçalho: `[data-av-btn][data-a]` alternado pela classe `.av-hide` (NÃO usar `hidden` — `.btn`/data-rh-only sobrescrevem display).
- RH Periódicas: `renderCiclos` → `dpAvRenderPer()` (substitui `dpRenderCiclosUnificado` só no RH; gestor continua no unificado): KPIs `.av-kpis` (em andamento, pendentes, encerrados no ano), card `.av-at` por ciclo aberto (progresso ignora nao_participa; legenda; prazo vencido; Acompanhar), "Em preparação" `.av-rs` (Continuar/Excluir), "Histórico por área" agrupado por modelo (`.av-grp`, ícone/cor da área via `_dpAreaDoModelo`) e dentro por ano (`_dpHistAnos`, fechado; `dpToggleAno`, `_dpAnosAbertos`). `#ciclosSidebar` oculto.
- Pontuais: `dpSdRenderLista` divide Em andamento × Concluídas (por ano).
- Migration 183: `dp_modelos.area text` (CD='CD', Vendas='Comercial'). Select de área no `#dvModo` → `dvAreaModelo`. 
- Pendente: aplicar resumo/histórico por área também na tela do gestor (se a Dani pedir).

## 29/12/2026 — Vendas sob demanda + cargos do modelo + busca de colaborador (migration 184)
- Vendas (2d7f40da…) passou a `modo='sob_demanda'` (aprovado). Sem modelo sob demanda → painel guiado com "Abrir Modelos →" (RH) / "peça ao RH" (gestor), em vez de toast.
- Migration 184: `dp_modelos.cargos text[]` (null/vazio = todos). Vendas pré-preenchido com cargos `ilike 'vendedor%'` ativos (Vendedor(a), Júnior, Pleno(a), Sênior); Dani ajusta.
- Modelo: seção `#dvCargos` (`_dvCargosHtml`) dentro do `_dvRegrasHtml` (após `#dvModo`): tags `.cg-tag` (✕ `dvCargoTirar`), input+datalist de cargos do cadastro com contagem (`dvCargoIncluir`), total de pessoas; salva `_dvCargosSalvar` (PATCH) e re-renderiza a seção. Match de cargo por `_dpNorm` (sem acento/caixa).
- Avaliar um colaborador: select gigante substituído por busca `#sdBusca` + `#sdLista` (`dpSdListar`): filtra `_dpElegivelModelo(c, modelo)` (cargos) + equipe (gestor); sem texto → até 5 sugestões (6+ meses, nunca avaliado); cartões `.sd-p` (`_dpSdCard`, tempo `_dpTxtCasaCurto`); escolher `dpSdEscolher(id)` → hidden `#sdColab`, "trocar". Troca de modelo limpa a escolha.
- Filtro de cargos é só no front (RPC não restringe cargo — RH mantém flexibilidade).

## 29/12/2026 — Avaliação pontual: formulário guiado, capa, tela Avaliações

**Formulário guiado** (`_dpFormGuiadoAtivo`: todas as perguntas com `competencia_id` e não binárias → CD fica fora, sem mudança)
- `dpRenderFormAvaliacao` monta os cards normais (mesmos ids `resp_`/`obs_` — salvar/cálculo inalterados) e entrega a `_fgMontar(el, cards)`.
- Abas por bloco (`dp_versao_blocos`, carregado em `_dpCarregarVersaoForm` → `d.blocos` → `_fgBlocos`), ícone por nome (`_fgIcone`), lista lateral de competências (✓/atual/x de y), uma competência por vez (`.fg-comp.on`).
- Escala compacta `_fgEscalaHtml` (botões 0–5 `.fg-o`, meta = contorno azul + etiqueta "meta", significado ao lado `fglg_`), legenda única `_fgLegenda`.
- Navegação `.fg-nx`: ‹ Anterior · "x de y" + pontos · `.fg-prox` (largura pelo texto, azul cheio quando a competência está completa; última = "Revisar e salvar ✓").
- Layout compacto: pergunta na linha inteira, notas abaixo, sem caixa por pergunta; 💬 único no canto (`.aval-mot-lk` com font-size 0 + :before), abre/recolhe (`dpMotAbrir` alterna dentro de `.fg`), ponto azul quando recolhido com texto.
- Contexto `_fgCtx` (`_FG_FORM` / `_FG_PREV`, prefixo `resp_`/`pv_`): a Prévia do modelo (`_dvFgPreview` em `dvRenderPreview`) usa o mesmo visual sem interferir no formulário; cliques `dvFgClick`, `dpFgAba/dpFgComp(k, this)` resolvem o contexto via `_fgCtxDe`.
- Etiquetas "Carregando…" de histórico ocultas no modo guiado.

**Capa da avaliação pontual** (`dpSdAbrirPainel(cicloId, aba, {refresh})` via `dpAbrirPainel`) — substitui a tela de ciclo para `sob_demanda` (RH e gestor; listas `sdListaRH`/`sdListaGestor` chamam a capa)
- Topo: foto, nome, cargo, status. Abas `dpSdAba`: 📋 Resumo (grade 2 colunas: motivo, avaliador [`usuarios_perfil?user_id=`], iniciada, prazo com ✎ `dpSdPrazoEditar`/`dpSdPrazo` só RH; quadro "📝 Perguntas x de y" informativo) · 📊 Resultado (apagado até concluir; nota_final de `dp_resultados` + "Ver teia, competências e respostas" = formulário readonly, que já injeta o relatório `_dpResInjetar`) · 🕘 Histórico (`_dpSdHistorico`: outras pontuais da pessoa + `dpSdTrajetoria` → aba Trajetória).
- Um só botão de ação no rodapé conforme status (Avaliar agora / Continuar / Concluir [`dpConcluirAvaliacaoIndividual`] / Ver resultado completo); RH tem "Detalhes" (tela de ciclo antiga).
- `dpSdAcao` prepara `_dpCicloAtual/_dpParticipantes/_dpAvaliacoes` (`_dpSdPrepararEstado`, gestor injeta `_gdpTipoGestorId`) e abre o formulário. Ao fechar, `fecharFormAval` chama `_dpSdRetorno(foiSalvo)` → `_dpSdVoltarCapa`: reabre a capa na hora a partir de `_dpSdUi[cicloId]` (cache) e, se salvo, atualiza capa (`refresh`, sem reabrir) e lista em modo quieto (`dpSdRenderLista(..., quieto)`).
- Criar com "Avaliar agora" (`dpSdIniciar`) abre a capa e já o formulário.
- Sem cancelamento de pontual (status 'cancelado' em dp_ciclos não verificado).

**Tela Avaliações** (RH `#sec-ciclos` e gestor)
- Sem título/frases. Seletor em cartões `.avs` (`#dpAvTabs_rh|g`, botões `.bib-tab.avs-op` data-a): 👤 Individuais (pon) primeiro · 👥 Ciclos da equipe (per); contador `.avs-ct` via `_dpAvCont` (número + "em andamento").
- Ação dentro do painel (`.avs-acao`): "+ Avaliar um colaborador" / "+ Novo ciclo" (RH).
- Aba automática: `_dpAvCont` → abre em Ciclos só se há ciclo em andamento e nenhuma individual; senão Individuais; respeita escolha manual (`_dpAvMan[p]`).
- Card do ciclo em andamento (RH, `dpAvRenderPer`) com anel `.av-ring` (conic-gradient, `--p`). Cards Individuais premium (CSS escopado em `#sdListaRH/#sdListaGestor`, motivo em etiqueta, datas em negrito, status com ponto).

## 29/12/2026 — Meta editável em versão publicada (migration 185)
- Em versão publicada (`em_uso`), a **meta** das competências pode ser alterada **enquanto nenhuma avaliação da versão estiver `concluida`**. Escala, pesos, perguntas, partes continuam travados.
- Banco: `dp_fn_versao_proteger_em_uso()` ganhou a Exceção 3 — UPDATE onde só `meta` muda (`to_jsonb(NEW)-'meta' = to_jsonb(OLD)-'meta'`) e NOT EXISTS avaliação concluída em ciclos da versão. Exceções 1 (snapshot) e 2 (ordem) idênticas. Arquivo `migrations/185_dp_meta_editavel_publicada.sql`.
- Front: `_dvMetaLivre` + `_dvChecarMetaLivre(v)` (chamado em `abrirDrawerVersao`; erro de leitura ⇒ fica travado). `_metaDots(..., ro && !_dvMetaLivre)`; `dvPfComp` aceita campo `meta` se `_dvMetaLivre`.
- Mensagens: faixa verde "metas ainda podem ser ajustadas…" ou "🔒 metas travadas… crie uma nova versão" (só `por_competencia`); tooltip das bolinhas travadas; se o banco recusar a meta, toast amigável e trava a tela.
- CD fica travado automaticamente (tem avaliações concluídas); hash CD conferido inalterado.

## 29/12/2026 — Documento assinado da devolutiva (migration 186)
- Opcional e posterior: no card "💬 Devolutiva ao colaborador" (resultado), após registrar a devolutiva → "📎 Anexar documento assinado" (PDF/foto ≤10 MB); depois "📄 Ver documento assinado" + "Trocar arquivo".
- Storage: bucket privado `dp-avaliacoes`, path `{colaborador_id}/{timestamp}.ext`; policies `dp_avd_insert`/`dp_avd_select` = RH/admin/diretoria ou gestor da equipe (mesmo padrão de `dp-advertencias`).
- Vínculo: `dev_historico.dados.doc_path` (+ `doc_em`, `doc_por`) do registro `tipo=devolutiva_avaliacao`; PATCH faz merge do `dados` existente.
- Funções: `_dpDevDocHtml(dev, podeAgir)`, `dpDevAnexarDoc(inp, devId)`; visualizador genérico `trAdvVerCarta(path, bucket='dp-advertencias')` (URL assinada 300s).
- Trajetória: `devolutiva_avaliacao` entra no ramo de texto do detalhe e mostra "📄 Ver documento assinado" se houver `doc_path`.
- Pendente (pré-existente): `dev_historico` está com RLS desligado — propor correção à Dani.

## 29/12/2026 (tarde) — Pontual: cálculo, encerramento, cancelar, navegação e documentos da devolutiva
- **Cálculo automático**: `dpSdAbrirPainel` — avaliação concluída sem `dp_resultados` + perfil RH/admin → `dpCalcularAvaliacao` (mesma conta; RPC `dp_salvar_resultado` só aceita rh/admin). Gestor concluindo → calcula quando o RH abrir.
- **Encerra sozinha**: concluída + RH abre a capa → `dp_ciclos.status='encerrado'` + evento `ciclo_encerrado` {automatico:true}. Ciclos periódicos (CD) seguem manuais.
- **Cancelar avaliação** (`dpSdCancelar`, RH, só não concluída): status `cancelado` (enum já existia) + evento `ciclo_cancelado`; respostas preservadas. Capa mostra "Cancelada".
- **Sem botão Detalhes** na capa (não leva mais ao drawer de ciclo). **Movimentações** (`dpSdMovimentacoes`, RH) na aba Histórico: dp_historico_eventos do ciclo + avaliações; nomes via `usuarios_perfil.user_id` (coluna é `usuario_id`).
- **Readonly**: `dpAvalFormSetReadonly` não desabilita botões dentro de `.fg` (abas/lista/Anterior/Próxima); `_dpResInjetar` remonta se `#rsPainel` não existir (dataset antigo não bloqueia mais).
- **Documentos da devolutiva** (`_dpRelDoc(tipo)`): `dpResRelatorio()` = Documento do colaborador (resumo em linha, teias `_dpTeiaRel` redesenhada — área cinza = esperado, azul = atingido, nome+nota na ponta, laranja abaixo; Combinados, Comentários, declaração, 3 assinaturas Colaborador/Gestor/RH). `dpResRoteiro()` = Roteiro do gestor (lista barra+nota+status: Superou/Atingiu verde, A desenvolver laranja; linha de anotação; motivos do 💬; "não entregar"). Dois botões no card da teia.
- PENDENTE: perguntar à Dani se gestor vai direto ao formulário ao clicar no card (pergunta feita 29/12, aguardando).

## 29/12/2026 (noite) — Capa concluída organizada (sem repetição)
- Capa pontual: abas só **Resumo · Histórico** (aba Resultado removida; `dpSdAba('res')` cai em resumo).
- Concluída: no Resumo, sai o quadro Perguntas/"Ver respostas"; entra `#sdpFb` preenchido por `_dpSdFeedback(cicloId)` → linha "Nota final · esperado · leitura" + bloco **💬 Feedback** (📄 Documento do colaborador, 🗂️ Roteiro, status da devolutiva, 📄 Ver documento assinado).
- `_dpSdCarregarRes()` reaproveita `_dpResCarregar` (sem `#rsPainel` o render não ocorre) com estado da capa e restaura `_dpCicloAtual/_dpParticipantes/_dpAvaliacoes` se o drawer de ciclo (`drawerDpCicloOverlay`) não estiver aberto. `_dpRes._ciclo` guarda o ciclo para o documento.
- `dpSdDoc(t)` abre a janela antes do await (evita bloqueio de pop-up) e chama `_dpRelDoc(tipo, w0)`.
- Rodapé: Fechar + **Ver resultado completo** (única porta para teia/respostas/devolutiva/anexo). No resultado completo, botões de documento no topo (fora do card da teia).
- Preferência da Dani: manter o visual; ajustes eram de organização das informações.

## PENDENTE (29/12/2026) — Redesenho do Documento do colaborador (NÃO aplicado)
- Dani achou o documento atual (`_dpRelDoc('colab')`) ruim: teias lado a lado se misturam (rótulos longos), letra cinza/pequena ilegível, cabeçalho fraco, e o cabeçalho mostra `ci.nome` do ciclo pontual ("🎯 NOME · modelo") — trocar por `_dpCicloModeloNome(versao_id)`.
- Direção proposta: seguir o padrão do **Relatório da Trajetória** (classes `.rel-dh/.rel-id/.rel-res/.rel-st/.rel-page`): REVEST + "Desenvolvimento & Performance", documento/emissão à direita, linha escura 2px; foto+nome+cargo; faixa resumo (nota · esperado · leitura · modelo · concluída em); teias empilhadas em largura total, rótulos ≥12px escuros, esperado área cinza tracejada; legibilidade #101828/#4B5565, mínimo 11px.
- **Assinaturas na MESMA folha do resultado** (Dani exige): resultado + combinados + comentários + declaração + 3 assinaturas numa folha.
- Mockups em Downloads: `mockup_relatorio_padrao_trajetoria.html`, `mockup_relatorio_uma_folha.html` (último). Dani disse "ainda não ficou bom" — perguntar o que mais incomoda antes de aplicar. Roteiro do gestor ganharia o mesmo cabeçalho/tipografia.
- Também pendente: resposta sobre gestor ir direto ao formulário; segurança RLS de dev_historico (guardada).

## 30/12/2026 — Documento do colaborador novo + RLS da Trajetória
- **Documento do colaborador** (`_dpDocColabHtml(R)`, chamado por `_dpRelDoc('colab')`): cabeçalho azul degradê (#16295E→#2B4FB0) com nome/cargo·setor·unidade; à direita REVEST · D&P · Período (ciclo.data_inicio||aberto_em → data_fim||concluida_em) · Concluída em. Sem Modelo/Matrícula/Ciclo.
  1. Resultado geral: `_dpGaugeDoc` (arco 270°, #2563EB, bolinha no esperado) + selo da leitura (cor da regra) + caixinhas por parte (roxo/verde). 2. Teias em caixas com contorno (`_dpTeiaRel(comps, cor, bg)` com "pílulas" de nota; laranja abaixo do esperado). 3. Pontos fortes / A desenvolver sem caixa (traço colorido no título, bolinha nos itens) + frase de introdução. 4. Combinados e orientações (3 linhas). 5. Comentários do colaborador (2 linhas). Declaração de ciência + 3 assinaturas (Colaborador/Gestor/RH). PDI fora do documento.
  - Mockup aprovado: Downloads/mockup_documento_colaborador_v10.html. Roteiro do gestor inalterado.
- **Migration 187 — RLS em dev_historico**: anon REVOKE; `devh_rh_all` (rh/admin), `devh_dir_sel` (diretoria lê), `devh_gestor_all` via `fn_dev_hist_gestor_pode(colaborador_id, matricula, avaliacao_id)` (equipe `auth_gestor_equipe_ids`, matrícula da equipe quando colaborador_id nulo, ou avaliação onde `avaliador_id=auth.uid()`). Testado por perfil em transação com rollback. Gestor não vê demitidos (saem da equipe).
- Deploy de 30/12 ficou preso em "Waiting for a runner" no GitHub Actions (não é erro do código nem da conta).
