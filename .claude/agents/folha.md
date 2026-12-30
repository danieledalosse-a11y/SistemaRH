---
name: folha
description: Especialista no módulo Painel de Folha do SistemaRH Revest (migrado do PainelRH local). Use quando for implementar, depurar, testar a migração ou modernizar modulos/folha/ (análise salarial a partir da planilha .xlsx da folha).
---

# Skill: Painel de Folha — SistemaRH Revest (criado 30/12/2026)

## Origem e status da migração
- Projeto original: PainelRH local em `RH - Documentos\4.0-FOLHA DE PAGAMENTO\CLAUDE\PainelRH` (index.html + styles.css + app.js; distribuição autocontida `Painel-Salarial-RH.html`). **Não alterar o original** até a Dani autorizar o encerramento.
- Backup integral (com .git): `C:\Users\reves\Backups\PainelRH_original_2026-12-30`.
- Fases (aprovadas pela Dani):
  - **A — feita 30/12**: cópia fiel em `modulos/folha/` + trava de acesso. Sem card na Home.
  - **B — próxima**: Dani carrega a MESMA planilha no original e no módulo e compara as 12 telas; diferenças corrigidas só no módulo.
  - **C**: card "Painel de Folha" na Home (RH/Admin/Diretoria), só após aprovação.
  - **D**: modernizar visual ao padrão SistemaRH, mockup aprovado antes, uma tela por vez.
  - **E**: arquivar o original (nunca apagar), só quando a Dani decidir.
- Fora do escopo da migração: envio por WhatsApp (ideia de 28/05/2026, demanda da Diretoria de mostrar custo total ao colaborador — nunca construída; se voltar, usar telefone do cadastro do SistemaRH em vez de coluna na planilha) e gravar folhas no banco (fase própria, se pedida).

## Arquivos
| Arquivo | Conteúdo |
|---|---|
| `modulos/folha/index.html` | igual ao original + `<meta robots noindex>` + script de trava no `<head>` |
| `modulos/folha/styles.css` | idêntico ao original |
| `modulos/folha/app.js` | idêntico ao original (~2.470 linhas) |
- Na Fase A/B, conferir com `diff` contra o backup: app.js e styles.css devem continuar idênticos.

## Acesso e segurança
- Trava: exige `sb_session.access_token`; perfil `admin`, `rh` ou `diretoria` (senão volta à Home). Não usa `guardModulo`/`acesso_modulos` → não precisa alterar usuários no banco.
- Dados de salário: a planilha é lida **só no navegador** (SheetJS 0.20.2 via cdn.sheetjs.com). Nada vai para Supabase nem para o GitHub (repo PÚBLICO). Nunca commitar planilhas, exports ou prints com salários.

## Regras de negócio (preservar)
- Colunas usadas (parseWorkbook): A empresa (validação), C código, D nome, E cargo, F salarioBase, G comissaoPremio, H holeriteBruto, I holeriteLiquido, J valeMedico, K liqReceber, L bonificacao, M markup, N totalBruto, O totalLiquido, P va, Q he (lido, não exibido), R valorHE, S ferias, T setor, U unidade. V/W (whatsapp/valeGas) previstas, não implementadas.
- Cargo `pro-labore` é descartado. Identidade entre meses: `__key = (codigo|nome).toLowerCase()`.
- Encargos Lucro Real (varejo) sobre Holerite Bruto: INSS 20% + RAT/FAP 1,5% + Terceiros 5,8% + FGTS 8% = ~35,3%.
- Coluna "Salário Base" (Lista de Colaboradores): Gerente de Vendas (`/^gerente\s+de\s+vendas?$/`) = fixo + 40% gratificação (col G); vendedor/comissionado puro = "—"; demais = col F.
- Nunca abreviar valores (R$ 12.500,00). Grupo "Indicadores (Tarefa 1)" colapsado por padrão.
- Telas: Upload, Visão geral, Comparativo, Comparativo por setor, Individual, Evolução, Lista de colaboradores, Massa salarial, Equidade, Custo, Evolução individual, Alertas.

## Link de teste (Fase B)
https://danieledalosse-a11y.github.io/SistemaRH/modulos/folha/index.html (logado no SistemaRH).
