/* Vale-Alimentação — regras de cálculo (fonte única: tela de conferência e ficha do colaborador)
   - Valor mensal por vigência (param_vale_alimentacao); valor por dia = valor ÷ 30
   - Recebe: só CLT (tipo_vinculo clt) — aprendiz e PJ (tipo_contrato) não recebem
   - Dias = dias reais do mês trabalhados (dia da admissão e da demissão contam), limitado a 30 (= valor cheio)
     · admissão no dia D: último dia do mês − D + 1   · demissão no dia D: D dias
     · mês inteiro (inclusive fevereiro, ou demissão no último dia do mês) = integral
   - Regra aprovada pelo RH em 21/12/2026 (mesma fórmula da planilha de controle de contratações)
 */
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
    const adm = (c.data_admissao || '').slice(0, 10), dem = (c.data_demissao || '').slice(0, 10), ult = ultimoDia(mes);
    const dAdm = adm.slice(0, 7) === mes ? dia(adm) : 1;
    const dDem = dem.slice(0, 7) === mes ? dia(dem) : ult;
    if (dAdm === 1 && dDem === ult) return 30;          // mês inteiro = valor cheio
    return Math.min(30, Math.max(0, dDem - dAdm + 1));  // 31 dias limitado a 30 (R$ 700,00)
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
