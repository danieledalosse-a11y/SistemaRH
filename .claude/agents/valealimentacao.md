---
name: valealimentacao
description: Especialista no módulo Vale-Alimentação do SistemaRH Revest. Use quando for implementar, depurar ou documentar modulos/vale-alimentacao/ (conferência mensal), a categoria vale_alimentacao em Parâmetros, o bloco VA na ficha (aba Financeiro) ou o card RH-only na Home.
---

# Skill: Vale-Alimentação — SistemaRH Revest (criado 21/12/2026)

## Regras de negócio (definidas pela Dani)
- Valor único para todas as empresas: R$ 700,00 desde 01/01/2024 (antes R$ 600,00, início não informado — não cadastrado).
- Só CLT: `tipo_vinculo='clt'` e `tipo_contrato` diferente de PJ/APRENDIZ (nulo conta como elegível). Promotora/pró-labore não recebem. Afastados recebem (exceções manuais).
- Proporcional = valor ÷ 30 × DIAS REAIS do mês (mudado em 21/12/2026 para bater com a planilha "Controle de Contratações": =(DIA(FIMMÊS)−DIA(adm)+1)×700/30).
  - Admissão dia D: último dia do mês − D + 1; demissão dia D: D dias; dias de admissão e demissão contam.
  - Limitado a 30 dias (R$ 700) em meses de 31 dias. Mês inteiro (inclusive fevereiro, demissão no último dia) = integral.
  - Ex.: adm 07/12 = 25 dias R$ 583,33; adm 15/02 = 14 dias R$ 326,67; adm 30/12 = 2 dias.
  - Admitido e demitido no mesmo mês: dem − adm + 1, entra no grupo Demissões.
- Compra após o fechamento (recentemente disponibilizada dia 28) → a tela abre no MÊS ATUAL.
- Sem exceções, sem ajustes manuais, sem botão "confirmar compra", sem histórico mês a mês na ficha (rejeitados pela Dani).

## Arquivos
- `modulos/vale-alimentacao/va-calc.js` — objeto `VA` (fonte única da regra): `recebe(c)`, `valorVigente(params,mes)` (vigente no dia 1), `diasNoMes`, `ultimoDia`, `conferencia(colabs,params,mes)` → `{vig,valor,admissoes,demissoes,total,qtd,integrais}`; linhas têm `dias, valor, admNoMes`; ordena empresa_registro → nome. Tem `module.exports` (testável em node).
- `modulos/vale-alimentacao/index.html` — página standalone, só perfil admin/rh (outros → ../../index.html). Tabela compacta: grupo Admissões (azul) e Demissões (vermelho), cor da empresa nas colunas Empresa/Matrícula/Nome (`COR_EMP`), subtotal por grupo, resumo (Integrais / Admissões / Demissões / Total da compra). Tooltip nos dias com a conta. Demissões NÃO têm coluna Admissão; se admNoMes mostra "admitido em dd/mm". Excel HTML-xls com faixas por grupo, subtotais e Resumo do mês. Sem PDF (Dani escolheu só Excel).
- Tabela `param_vale_alimentacao` (migration 166): valor, vigencia_inicio, vigencia_fim, observacao, criado_por, alterado_por, updated_at; RLS leitura/escrita autenticada.

## Integrações
- **Parâmetros** (`CATS.vale_alimentacao`, seção "Benefícios"): flag genérica `vigencia:true` (também em bonus_indicacao, substituiu os `currentCat==='bonus_indicacao'`) e `encerraAnterior:true` (só VA): novo valor fecha o vigente na véspera e valida início posterior + fim ≥ início.
- **Home**: `_ehRH(p)` (admin/rh) antes da IIFE RBAC; tile `soRH:true` em `_renderModules` e card legado `card-vale-alimentacao` oculto por padrão. Gestor/Diretoria não veem.
- **Ficha** (`modulos/colaborador/ficha-render.js` `_vaHtml()` em `renderFinanceiro`): bloco "Vale-Alimentação R$ X por mês · vigente desde" para CLT ativo; carrega param uma vez; sem param não mostra nada. `colaborador/index.html` inclui `../vale-alimentacao/va-calc.js`.

## Testes (harness em $TEMP)
tva.js (casos de dias + dados reais), pva2.js (render + Excel com dados reais; FAKE=1 injeta caso mesmo mês), thome.js (tiles por perfil), tficha.js (bloco ficha). Dez/2026: 5 adm + 5 dem, 203 integrais, total R$ 146.369,99 (regra dias reais).

## Marcação de compra (21/12/2026)
- Tabela `va_compras` (migration 167): colaborador_id integer, mes 'AAAA-MM', status pendente|comprado|nao_comprar, valor, atualizado_por, atualizado_em, log jsonb (de/para/usuario/data, append pela tela). UNIQUE(colaborador_id,mes). RLS: só `auth_perfil() IN ('admin','rh')`.
- Tela: coluna Compra com 2 botões de um clique ✓ (comprado) e ⊘ (não comprar); clicar no marcado volta a Pendente. Não selecionado = tom bem clarinho; selecionado = cheio (verde/vermelho) com símbolo branco. Upsert `on_conflict=colaborador_id,mes`, return=minimal.
- Coluna "Marcado por": nome completo · data (quebra linha, sem corte); tooltip com hora.
- "Não comprar" sai do total da compra e dos subtotais, mas a linha fica NORMAL (sem riscar/esmaecer) — Dani usa para pagar na rescisão. Não criar regra/rótulo "pagar na rescisão" (Dani recusou).
- Resumo: Integrais, Admissões, Demissões, Não comprar (fora do total), Total da compra, Já compradas, Pendentes.
- Histórico do colaborador NÃO registra compra (decisão: fica para o futuro, quando houver folha).
- Tela sem coluna Setor (Excel também sem Setor). Larguras fixas COLW_T para alinhar as duas tabelas.
- Botão "Imprimir / Salvar PDF" = window.print() com @media print (A4 paisagem, cores exatas, esconde botões/aviso).
