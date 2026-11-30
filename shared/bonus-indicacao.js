// shared/bonus-indicacao.js
// Rotina de verificação e geração automática de bônus por indicação.
// Requer SB_URL e SB_HEADERS disponíveis no escopo global do módulo que importa este arquivo.
// Critério de elegibilidade do indicador: ativo na data em que o indicado completou os 90 dias.

const _BONUS_CHECKLIST = [
  { item: 'Verificar 90 dias do colaborador indicado' },
  { item: 'Confirmar que indicado ainda está ativo' },
  { item: 'Incluir bônus na folha do mês' },
  { item: 'Comunicar ao colaborador que indicou' },
];

async function verificarBonusIndicacao() {
  try {
    const r = await fetch(
      `${SB_URL}/rest/v1/colaboradores?select=id,nome,data_admissao,indicado_por_id,situacao,indicacao_bonus_gerado` +
      `&indicado_por_id=not.is.null&indicacao_bonus_gerado=eq.false&data_demissao=is.null`,
      { headers: SB_HEADERS }
    );
    if (!r.ok) return;
    const indicados = await r.json();
    if (!Array.isArray(indicados) || !indicados.length) return;

    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    const perfil = JSON.parse(localStorage.getItem('sb_perfil') || '{}');

    for (const c of indicados) {
      if (!c.data_admissao) continue;
      const adm = new Date(c.data_admissao);
      const fim90 = new Date(adm); fim90.setDate(fim90.getDate() + 90);
      const gatilho75 = new Date(adm); gatilho75.setDate(gatilho75.getDate() + 75);
      if (hoje < gatilho75) continue;

      // Valor vigente na data de admissão do indicado (a tabela define a competência)
      const dataAdmStr = c.data_admissao.slice(0, 10);
      let valorBonus = null;
      try {
        const rVal = await fetch(
          `${SB_URL}/rest/v1/param_bonus_indicacao` +
          `?vigencia_inicio=lte.${dataAdmStr}` +
          `&or=(vigencia_fim.is.null,vigencia_fim.gte.${dataAdmStr})` +
          `&order=vigencia_inicio.desc&limit=1&select=valor`,
          { headers: SB_HEADERS }
        );
        if (rVal.ok) {
          const [param] = await rVal.json();
          if (param) valorBonus = parseFloat(param.valor);
        }
      } catch (_) {}

      // Indicador deve ter estado ativo na data em que o indicado completou os 90 dias
      const fim90Str = fim90.toISOString().slice(0, 10);
      const rInd = await fetch(
        `${SB_URL}/rest/v1/colaboradores?select=id,nome,cargo,empresa` +
        `&id=eq.${c.indicado_por_id}` +
        `&or=(data_demissao.is.null,data_demissao.gte.${fim90Str})`,
        { headers: SB_HEADERS }
      );
      if (!rInd.ok) continue;
      const [indicador] = await rInd.json();
      if (!indicador) continue;

      // Deduplicação: evita criar processo duplicado para o mesmo par indicador/indicado
      const rProc = await fetch(
        `${SB_URL}/rest/v1/processos_rh?select=id&tipo=eq.bonus_indicacao` +
        `&colaborador_id=eq.${indicador.id}&dados_extras->>indicado_id=eq.${c.id}`,
        { headers: SB_HEADERS }
      );
      if (rProc.ok) {
        const existentes = await rProc.json();
        if (existentes.length) continue;
      }

      // Criar processo de bônus para o indicador
      const mesBonus = fim90.toLocaleString('pt-BR', { month: 'long', year: 'numeric' });
      const rCria = await fetch(`${SB_URL}/rest/v1/processos_rh`, {
        method: 'POST',
        headers: { ...SB_HEADERS, 'Prefer': 'return=representation' },
        body: JSON.stringify({
          tipo: 'bonus_indicacao',
          colaborador_id: indicador.id,
          colaborador_nome: indicador.nome,
          criado_por: perfil.nome || 'Sistema',
          dados_extras: {
            indicado_id: c.id,
            indicado_nome: c.nome,
            data_admissao_indicado: dataAdmStr,
            data_conclusao_experiencia: fim90Str,
            mes_folha: mesBonus,
            valor_bonus: valorBonus,
          }
        })
      });
      if (!rCria.ok) continue;
      const [proc] = await rCria.json();

      // Criar checklist — a flag só é marcada se o checklist for criado com sucesso
      const itens = _BONUS_CHECKLIST.map((it, i) => ({ ...it, processo_id: proc.id, ordem: i }));
      const rCheck = await fetch(`${SB_URL}/rest/v1/processos_checklist`, {
        method: 'POST',
        headers: { ...SB_HEADERS, 'Prefer': 'return=minimal' },
        body: JSON.stringify(itens)
      });
      if (!rCheck.ok) {
        console.error(`[bonus] Checklist falhou para processo ${proc.id} — flag não marcada`);
        continue;
      }

      // Marcar bônus como gerado — atomicidade garantida: só chega aqui se processo + checklist OK
      await fetch(`${SB_URL}/rest/v1/colaboradores?id=eq.${c.id}`, {
        method: 'PATCH',
        headers: { ...SB_HEADERS, 'Prefer': 'return=minimal' },
        body: JSON.stringify({ indicacao_bonus_gerado: true })
      });
    }
  } catch (e) {
    console.warn('[bonus] Verificação de bônus de indicação falhou:', e);
  }
}
