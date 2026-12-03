/* ── Supabase — mesmo padrão do Cadastro ── */
const SB_URL = 'https://rujtbxwssiofiialnbbg.supabase.co';
const SB_KEY = 'sb_publishable_V4jUw9qvHjN9LvncGunqNQ_o_dj0RdH';
let SB_HEADERS = {};

async function _sbRefreshSession() {
  try {
    const sess = JSON.parse(localStorage.getItem('sb_session') || '{}');
    if (!sess.refresh_token) return false;
    const r = await fetch(`${SB_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: SB_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: sess.refresh_token }),
    });
    if (!r.ok) return false;
    const data = await r.json();
    if (!data.access_token) return false;
    const newSess = { ...sess, access_token: data.access_token, refresh_token: data.refresh_token || sess.refresh_token, expires_at: Date.now() + (data.expires_in || 3600) * 1000 };
    localStorage.setItem('sb_session', JSON.stringify(newSess));
    SB_HEADERS = { ...SB_HEADERS, Authorization: `Bearer ${data.access_token}` };
    return true;
  } catch { return false; }
}

async function sbGet(path) {
  let r = await fetch(SB_URL + path, { headers: SB_HEADERS });
  if (r.ok) return r.json();
  const txt = await r.text().catch(() => '');
  if (r.status === 401 || txt.includes('JWT expired') || txt.includes('PGRST303')) {
    if (await _sbRefreshSession()) {
      r = await fetch(SB_URL + path, { headers: SB_HEADERS });
      if (r.ok) return r.json();
    }
    localStorage.removeItem('sb_session');
    localStorage.removeItem('sb_perfil');
    window.location.href = '../../login.html';
    return [];
  }
  return [];
}

/* ── Auth ── */
function logout() {
  localStorage.removeItem('sb_session');
  localStorage.removeItem('sb_perfil');
  window.location.href = '../../login.html';
}

/* ── URL params ── */
function getParam(k) { return new URLSearchParams(window.location.search).get(k); }

/* ── Dados ── */
let _colab = null, _ferias = [], _dpParticipacoes = [], _pdi = [], _historico = [], _processosAbertos = [], _processosConcluidos = [], _historicoRemuneracao = [], _historicoEventos = [], _tiposEvento = {};
let _heRegistros = null;        // null = não carregado ainda
let _dpRespostasObs = null;     // Map: avaliacao_id → {versao_criterio_id → observacao}; null = não carregado ou erro de servidor
let _dpRespostasAcesso = true;  // false = erro HTTP/rede ao buscar dp_respostas (RLS block retorna 200+[] e não é distinguível)

/* ── Helpers ferias ── */
function addDays(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
function buildLancamentos(pa) {
  const lancs = [];
  if (pa.periodo1_inicio && pa.dias1) {
    const d = Number(pa.dias1);
    lancs.push({ inicio: pa.periodo1_inicio, fim: addDays(pa.periodo1_inicio, d - 1), dias: d, status: pa.status1 || null });
  }
  if (pa.periodo2_inicio && pa.dias2) {
    const d = Number(pa.dias2);
    lancs.push({ inicio: pa.periodo2_inicio, fim: addDays(pa.periodo2_inicio, d - 1), dias: d, status: pa.status2 || null });
  }
  (pa.realizacoes || []).forEach(r => {
    const ini = r.inicio || r.saida;
    if (ini && Number(r.dias) > 0)
      lancs.push({ inicio: ini, fim: r.fim || r.retorno || ini, dias: Number(r.dias), status: (r.status || 'gozado').toLowerCase() });
  });
  return lancs;
}

/* ── Formatação ── */
function fd(d) {
  if (!d) return '—';
  const [y,m,day] = d.split('-');
  return `${day}/${m}/${y}`;
}
function diasEntre(d1, d2) {
  if (!d1||!d2) return null;
  return Math.round((new Date(d2)-new Date(d1))/(1000*60*60*24));
}
function tempoStr(dataAdm) {
  if (!dataAdm) return '—';
  const ms = Date.now() - new Date(dataAdm).getTime();
  const dias = Math.floor(ms/(1000*60*60*24));
  if (dias < 30)  return `${dias} dia${dias!==1?'s':''}`;
  const meses = Math.floor(dias/30.4);
  if (meses < 12) return `${meses} ${meses!==1?'meses':'mês'}`;
  const anos  = Math.floor(meses/12);
  const rm    = meses % 12;
  return rm > 0 ? `${anos} ano${anos!==1?'s':''} e ${rm} ${rm!==1?'meses':'mês'}` : `${anos} ano${anos!==1?'s':''}`;
}

/* ── Init ── */
async function init() {
  const paramId        = getParam('id');
  const paramMatricula = getParam('matricula');
  if (!paramId && !paramMatricula) { mostrarErro('Colaborador não informado.'); return; }

  const ref = document.referrer;
  document.getElementById('btnVoltar').href = ref && ref.includes('SistemaRH') ? ref : '../../index.html';

  // Passo 1 — identificar o colaborador
  const filtro = paramId
    ? `id=eq.${encodeURIComponent(paramId)}`
    : `matricula=eq.${encodeURIComponent(paramMatricula)}`;
  const colabs = await sbGet(`/rest/v1/colaboradores?${filtro}&limit=1`);
  if (!colabs || !colabs.length) {
    mostrarErro('Colaborador não encontrado.');
    return;
  }
  _colab = colabs[0];

  // Passo 2 — buscar dados relacionados com as chaves corretas de cada tabela
  const colabId  = _colab.id;
  const matricula = _colab.matricula;

  const [ferias, dpParticipacoes, pdi, hist, processos, processosConcluidos, histRemuneracao, histEventos, tiposEvento] = await Promise.all([
    sbGet(`/rest/v1/ferias?colaborador_id=eq.${colabId}&order=ano.desc`),
    sbGet(`/rest/v1/dp_ciclo_participantes?colaborador_id=eq.${colabId}&select=id,snapshot,adicionado_em,dp_ciclos(id,nome,status,data_inicio,data_fim)&order=adicionado_em.desc`).catch(() => []),
    matricula ? sbGet(`/rest/v1/dev_pdi?matricula_colaborador=eq.${encodeURIComponent(matricula)}&select=*`) : Promise.resolve([]),
    matricula ? sbGet(`/rest/v1/dev_historico?matricula_colaborador=eq.${encodeURIComponent(matricula)}&order=data.desc&limit=100`) : Promise.resolve([]),
    sbGet(`/rest/v1/processos_rh?colaborador_id=eq.${colabId}&status=eq.aberto&select=id,tipo,criado_em&limit=10`),
    sbGet(`/rest/v1/processos_rh?colaborador_id=eq.${colabId}&status=eq.concluido&select=*&order=created_at.desc`),
    sbGet(`/rest/v1/historico_remuneracao?colaborador_id=eq.${colabId}&order=data_vigencia.desc`),
    sbGet(`/rest/v1/historico_eventos?colaborador_id=eq.${colabId}&order=data_evento.desc`).catch(() => []),
    sbGet(`/rest/v1/tipos_evento?select=codigo,label,categoria,icone_chave,cor_hex&ativo=eq.true`).catch(() => []),
  ]);

  _ferias                = ferias || [];
  _dpParticipacoes       = dpParticipacoes || [];
  _pdi                   = pdi || [];
  _historico             = hist || [];
  _processosAbertos      = processos || [];
  _processosConcluidos   = processosConcluidos || [];
  _historicoRemuneracao  = histRemuneracao || [];
  _historicoEventos      = histEventos || [];
  _tiposEvento           = Object.fromEntries((tiposEvento || []).map(t => [t.codigo, t]));

  // Busca dp_avaliacoes separadamente — embed aninhado na query principal falha silenciosamente
  if (_dpParticipacoes.length) {
    const partIds = _dpParticipacoes.map(p => p.id).join(',');
    const avalSelect = 'id,status,concluida_em,participante_id,dp_resultados(nota_final,conceito,dp_resultados_bonus(valor_bonus,snapshot_criterios))';
    const avals = await sbGet(`/rest/v1/dp_avaliacoes?participante_id=in.(${partIds})&select=${encodeURIComponent(avalSelect)}`);
    const avalMap = {};
    (avals || []).forEach(a => {
      if (!avalMap[a.participante_id]) avalMap[a.participante_id] = [];
      avalMap[a.participante_id].push(a);
    });
    _dpParticipacoes = _dpParticipacoes.map(p => ({ ...p, dp_avaliacoes: avalMap[p.id] || [] }));
  }

  // Aplica reajustes com vigência vencida que o cron ainda não processou
  await _verificarReajustesPendentes(colabId);

  // Carrega HE em background (não bloqueia a renderização)
  loadHE(colabId);

  // Carrega observações de dp_respostas em background (não bloqueia a renderização).
  // Quando concluído, re-renderiza a aba Desenvolvimento se já estiver ativa.
  loadDpRespostas();

  renderHero();
  renderResumo();

  document.getElementById('mainContainer').style.display = 'none';
  document.getElementById('heroArea').style.display = '';
  document.getElementById('tabsArea').style.display = '';
  document.getElementById('tabContent').style.display = '';
}

// Aplica reajustes com data_vigencia vencida que o cron ainda não processou.
// Roda silenciosamente ao carregar qualquer colaborador — garante que o
// cadastro esteja atualizado mesmo se o cron falhar em determinado dia.
async function _verificarReajustesPendentes(colabId) {
  const hoje = new Date().toISOString().slice(0, 10);
  const pendentes = _historicoRemuneracao.filter(
    h => !h.aplicado_em && !h.estornado && h.data_vigencia <= hoje
  );
  if (!pendentes.length) return;

  const _usuario = (() => { try { return JSON.parse(localStorage.getItem('sb_perfil') || '{}').nome || 'Sistema'; } catch(_) { return 'Sistema'; } })();

  for (const h of pendentes) {
    if (!h.processo_id) continue; // registros manuais/migração sem processo vinculado: pula
    try {
      const r = await fetch(`${SB_URL}/rest/v1/rpc/fn_concluir_reajuste`, {
        method: 'POST', headers: SB_HEADERS,
        body: JSON.stringify({ p_processo_id: h.processo_id, p_usuario: _usuario })
      });
      if (r.ok) {
        const res = await r.json();
        if (res.ok) {
          // Atualiza o array local para refletir a aplicação
          h.aplicado_em = new Date().toISOString();
          // Atualiza colab local para renderHero exibir salário correto
          if (_colab) {
            _colab.salario = String(h.salario_novo);
            if (h.cargo_novo) _colab.cargo = h.cargo_novo;
          }
        }
      }
    } catch(_) { /* falha silenciosa — cron tentará novamente */ }
  }
}

async function loadHE(colabId) {
  try {
    // Busca importações ativas para usar como filtro
    const importacoes = await sbGet('/rest/v1/he_importacoes?ativo=eq.true&select=id,competencia,param_empresa_id,empresa:param_empresa(nome_simplificado)');
    if (!importacoes || !importacoes.length) { _heRegistros = []; renderHE(); return; }

    const ids = importacoes.map(i => i.id).join(',');
    const registros = await sbGet(`/rest/v1/he_registros?colaborador_id=eq.${colabId}&importacao_id=in.(${ids})&order=competencia.desc`);
    if (!registros) { _heRegistros = []; renderHE(); return; }

    // Enriquece cada registro com dados da importação
    const impMap = Object.fromEntries(importacoes.map(i => [i.id, i]));
    _heRegistros = registros.map(r => ({ ...r, _imp: impMap[r.importacao_id] || {} }));
  } catch(_) { _heRegistros = []; }
  renderHE();
}

async function loadDpRespostas() {
  const avalIds = (_dpParticipacoes || []).flatMap(p => (p.dp_avaliacoes || []).map(a => a.id)).filter(Boolean);
  if (!avalIds.length) { _dpRespostasObs = {}; return; }
  try {
    const r = await fetch(
      `${SB_URL}/rest/v1/dp_respostas?avaliacao_id=in.(${avalIds.join(',')})&observacao=not.is.null&select=avaliacao_id,versao_criterio_id,observacao`,
      { headers: SB_HEADERS }
    );
    if (r.ok) {
      const rows = await r.json() || [];
      _dpRespostasObs = {};
      rows.forEach(row => {
        if (!_dpRespostasObs[row.avaliacao_id]) _dpRespostasObs[row.avaliacao_id] = {};
        _dpRespostasObs[row.avaliacao_id][row.versao_criterio_id] = row.observacao;
      });
    } else {
      _dpRespostasAcesso = false;
    }
  } catch (_) {
    _dpRespostasAcesso = false;
  }
  // Re-renderiza aba Desenvolvimento somente se já estiver ativa
  if (document.getElementById('sec-desenvolvimento')?.classList.contains('active')) {
    renderDesenvolvimento();
  }
}

function mostrarErro(msg) {
  document.getElementById('mainContainer').innerHTML = `
    <div class="empty-state" style="padding:80px 24px">
      <svg viewBox="0 0 24 24" fill="none" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
      <p style="font-size:15px;font-weight:600;margin-bottom:6px">${msg}</p>
      <p><a href="../../index.html" style="color:var(--blue)">Voltar ao início</a></p>
    </div>`;
}
