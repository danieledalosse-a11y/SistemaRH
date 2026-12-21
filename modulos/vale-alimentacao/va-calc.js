/* Vale-Alimentação — regras de cálculo (fonte única: tela de conferência e ficha do colaborador)
   - Valor mensal por vigência (param_vale_alimentacao); valor por dia = valor ÷ 30 (mês comercial)
   - Recebe: só CLT (tipo_vinculo clt) — aprendiz e PJ (tipo_contrato) não recebem
   - Admissão no dia D: 30 − D + 1 dias (dia 31 conta 1 dia); o dia da admissão conta
   - Demissão no dia D: D dias (máx. 30); demissão no último dia do mês (inclusive 28 ou 29/02) = integral
   - Admissão e demissão no mesmo mês: dias da demissão − dia da admissão + 1 */
const VA = (() => {
  const dia = iso => Number(iso.slice(8, 10));
  const ultimoDia = mes => new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0).getDate();
  const r2 = v => Math.round(v * 100) / 100;

  function recebe(c) {
    if ((c.tipo_vinculo || 'clt').toLowerCase() !== 'clt') return false;
    return !['PJ', 'APRENDIZ'].includes((c.tipo_contrato || '').toUpperCase());
  }
  // Valor vigente no 1º dia do mês (mes = 'AAAA-MM'); sem mes → valor atual
  function valorVigente(params, mes) {
    const ref = mes ? mes + '-01' : new Date().toISOString().slice(0, 10);
    return (params || []).find(p => p.vigencia_inicio <= ref && (!p.vigencia_fim || p.vigencia_fim >= ref)) || null;
  }
  function diasNoMes(c, mes) {
    const adm = (c.data_admissao || '').slice(0, 10), dem = (c.data_demissao || '').slice(0, 10);
    const admMes = adm.slice(0, 7) === mes, demMes = dem.slice(0, 7) === mes;
    const dDem = demMes ? (dia(dem) === ultimoDia(mes) ? 30 : Math.min(dia(dem), 30)) : 30;
    const dAdm = admMes ? Math.min(dia(adm), 30) : 1;
    return Math.max(0, dDem - dAdm + 1);
  }
  // Movimentações e total do mês; colabs = colaboradores ativos em algum dia do mês
  function conferencia(colabs, params, mes) {
    const vig = valorVigente(params, mes);
    const valor = vig ? Number(vig.valor) : 0;
    const admissoes = [], demissoes = [];
    let total = 0, qtd = 0, integrais = 0;
    const ini = mes + '-01', fim = `${mes}-${String(ultimoDia(mes)).padStart(2, '0')}`;
    colabs.forEach(c => {
      const adm = (c.data_admissao || '').slice(0, 10), dem = (c.data_demissao || '').slice(0, 10);
      if (!recebe(c) || !adm || adm > fim || (dem && dem < ini)) return;
      const dias = diasNoMes(c, mes), v = dias >= 30 ? valor : r2(valor * dias / 30);
      if (!dias) return;
      total += v; qtd++;
      const linha = { ...c, dias, valor: v, admNoMes: adm.slice(0, 7) === mes };
      if (dem && dem.slice(0, 7) === mes) demissoes.push(linha);
      else if (linha.admNoMes) admissoes.push(linha);
      else integrais++;
    });
    const ord = l => l.sort((a, b) => (a.empresa_registro || '').localeCompare(b.empresa_registro || '', 'pt-BR') || (a.nome || '').localeCompare(b.nome || '', 'pt-BR'));
    return { vig, valor, admissoes: ord(admissoes), demissoes: ord(demissoes), total: r2(total), qtd, integrais };
  }
  return { recebe, valorVigente, diasNoMes, conferencia, ultimoDia };
})();
if (typeof module !== 'undefined') module.exports = VA;
