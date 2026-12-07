// ─── Acesso ao Supabase ─────────────────────────────────────────────────────
const SB_URL = 'https://rujtbxwssiofiialnbbg.supabase.co';
const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ1anRieHdzc2lvZmlpYWxuYmJnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDUzNjMxMzUsImV4cCI6MjA2MDkzOTEzNX0.KdWamfJDm3i0mPJN59-OKqFCzR4h4GVgxJCwvknH7SA';
function getAuthHeaders() {
  const sess = JSON.parse(localStorage.getItem('sb_session') || '{}');
  const token = sess.access_token || SB_KEY;
  return { apikey: SB_KEY, Authorization: `Bearer ${token}` };
}
async function sbGet(path) { const r = await fetch(SB_URL+path,{headers:getAuthHeaders()}); return r.ok ? r.json() : []; }

// ─── Autenticação ───────────────────────────────────────────────────────────
function getSession() {
  try {
    const sess = JSON.parse(localStorage.getItem('sb_session')||'null');
    const perf = JSON.parse(localStorage.getItem('sb_perfil')||'null');
    if (!sess) return null;
    if (sess.expires_at < Date.now()) { localStorage.removeItem('sb_session'); localStorage.removeItem('sb_perfil'); localStorage.removeItem('sb_permissoes'); return null; }
    return { ...sess, ...(perf||{}) };
  } catch { return null; }
}
function logout() {
  localStorage.removeItem('sb_session');
  localStorage.removeItem('sb_perfil');
  window.location.href = '../../login.html';
}
function initAuth() {
  const s = getSession();
  if (!s) { window.location.href = '../../login.html'; return; }
  const nome = s.nome || s.email || '—';
  const ini  = nome.split(' ').slice(0,2).map(w=>w[0]).join('').toUpperCase();
  document.getElementById('userAvatar').textContent = ini || '?';
  document.getElementById('userName').textContent   = nome.split(' ')[0] || '—';
}

// ─── Modelo de dados ────────────────────────────────────────────────────────
function getParam(k) { return new URLSearchParams(window.location.search).get(k); }

// Estado global
let _colab = null, _ferias = [], _avaliacoes = [], _ciclos = [], _pdi = [], _historico = [];

// ─── Navegação por abas ──────────────────────────────────────────────────────
function showTab(id, btn) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.sec').forEach(s => s.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('sec-'+id).classList.add('active');
  if (id==='ferias')        renderFerias();
  if (id==='desenvolvimento') renderDesenvolvimento();
  if (id==='historico')     renderHistorico();
}

// ─── Formatação ─────────────────────────────────────────────────────────────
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
  if (meses < 12) return `${meses} mês${meses!==1?'es':''}`;
  const anos  = Math.floor(meses/12);
  const rm    = meses % 12;
  return rm > 0 ? `${anos} ano${anos!==1?'s':''} e ${rm} mês${rm!==1?'es':''}` : `${anos} ano${anos!==1?'s':''}`;
}

// ─── Inicialização ───────────────────────────────────────────────────────────
async function init() {
  initAuth();
  if (!getSession()) return;
  const matricula = getParam('matricula');
  if (!matricula) { mostrarErro('Nenhuma matrícula informada.'); return; }

  // definir botão Voltar (referer ou home)
  const ref = document.referrer;
  const voltarHref = ref && ref.includes('SistemaRH') ? ref : '../../index.html';
  document.getElementById('btnVoltar').href = voltarHref;

  // carregar dados em paralelo
  const [colabs, ferias, avaliacoes, ciclos, pdi, hist] = await Promise.all([
    sbGet(`/rest/v1/colaboradores?matricula=eq.${encodeURIComponent(matricula)}&limit=1`),
    sbGet(`/rest/v1/ferias?matricula_colaborador=eq.${encodeURIComponent(matricula)}&order=ano.desc`),
    sbGet(`/rest/v1/dev_avaliacoes?matricula_colaborador=eq.${encodeURIComponent(matricula)}&select=*`),
    sbGet('/rest/v1/dev_ciclos?order=created_at.desc'),
    sbGet(`/rest/v1/dev_pdi?matricula_colaborador=eq.${encodeURIComponent(matricula)}&select=*`),
    sbGet(`/rest/v1/dev_historico?matricula_colaborador=eq.${encodeURIComponent(matricula)}&order=data.desc&limit=100`),
  ]);

  if (!colabs || !colabs.length) { mostrarErro('Colaborador não encontrado.'); return; }

  _colab       = colabs[0];
  _ferias      = ferias || [];
  _avaliacoes  = avaliacoes || [];
  _ciclos      = ciclos || [];
  _pdi         = pdi || [];
  _historico   = hist || [];

  renderHero();
  renderResumo();

  document.getElementById('mainContainer').style.display = 'none';
  document.getElementById('heroArea').style.display = '';
  document.getElementById('tabsArea').style.display = '';
  document.getElementById('tabContent').style.display = '';
}

// ─── Renderização ────────────────────────────────────────────────────────────
function renderHero() {
  const c = _colab;
  const ini = (c.nome||'?').split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase();
  const ph  = document.getElementById('heroPhoto');
  if (c.foto_url) {
    ph.innerHTML = `<img src="${c.foto_url}" style="width:72px;height:72px;border-radius:50%;object-fit:cover" alt="${c.nome}">`;
  } else {
    ph.textContent = ini;
  }
  document.getElementById('heroNome').textContent    = c.nome || '—';
  document.getElementById('topbarNome').textContent  = c.nome || 'Ficha';
  document.getElementById('heroSub').textContent     = [c.cargo, c.setor].filter(Boolean).join(' · ');

  const ativo = !c.data_demissao;
  const chips = [
    `<span class="chip ${ativo?'chip-green':'chip-red'}">${ativo?'Ativo':'Inativo'}</span>`,
    c.empresa_registro ? `<span class="chip">${c.empresa_registro}</span>` : '',
    c.empresa_atuacao  ? `<span class="chip">${c.empresa_atuacao}</span>`  : '',
    c.matricula ? `<span class="chip">Mat. ${c.matricula}</span>` : '',
    c.data_admissao ? `<span class="chip">Admitido em ${fd(c.data_admissao)}</span>` : '',
  ].filter(Boolean).join('');
  document.getElementById('heroChips').innerHTML = chips;
}

// Aba: Resumo
function renderResumo() {
  const c = _colab;

  // saldo total de férias pendente
  const HOJE = new Date().toISOString().slice(0,10);
  let saldoPendente = 0;
  _ferias.forEach(pa => {
    const totalDias = pa.total_dias || 30;
    let usado = 0;
    const lancs = pa.lancamentos || [];
    lancs.forEach(l => { if (l.dias) usado += Number(l.dias); });
    const saldo = totalDias - usado - (pa.dias_antecipados||0) - (pa.abono_pecuniario||0);
    if (saldo > 0 && pa.status !== 'cancelado') saldoPendente += saldo;
  });

  // última avaliação
  let mediaUlt = null, nomeUltCiclo = '';
  if (_avaliacoes.length && _ciclos.length) {
    const ult = _avaliacoes[0];
    const ciclo = _ciclos.find(c => c.id === ult.ciclo_id);
    nomeUltCiclo = ciclo ? ciclo.nome : '';
    const notas = Object.values(ult.notas_gestor||{}).concat(Object.values(ult.notas_auto||{}));
    const vals  = notas.map(Number).filter(n=>n>0);
    if (vals.length) mediaUlt = (vals.reduce((a,b)=>a+b,0)/vals.length).toFixed(1);
  }

  document.getElementById('resumoCards').innerHTML = `
    <div class="rcard c-blue">
      <div class="rcard-label">Tempo de casa</div>
      <div class="rcard-val blue" style="font-size:20px;margin-top:6px">${tempoStr(c.data_admissao)}</div>
      <div class="rcard-sub">desde ${fd(c.data_admissao)}</div>
    </div>
    <div class="rcard c-amber">
      <div class="rcard-label">Saldo de férias</div>
      <div class="rcard-val amber">${saldoPendente}</div>
      <div class="rcard-sub">${saldoPendente===1?'dia pendente':'dias pendentes'}</div>
    </div>
    <div class="rcard c-purple">
      <div class="rcard-label">Última avaliação</div>
      <div class="rcard-val purple">${mediaUlt||'—'}</div>
      <div class="rcard-sub">${nomeUltCiclo||'Nenhuma avaliação'}</div>
    </div>
    <div class="rcard c-green">
      <div class="rcard-label">Ciclos avaliados</div>
      <div class="rcard-val green">${_avaliacoes.length}</div>
      <div class="rcard-sub">${_avaliacoes.length===1?'ciclo':'ciclos'}</div>
    </div>`;

  document.getElementById('resumoInfo').innerHTML = `
    <div class="info-card">
      <div class="info-card-title">Dados Pessoais</div>
      ${infoRow('CPF', c.cpf)}
      ${infoRow('RG', c.rg)}
      ${infoRow('Data de nascimento', fd(c.data_nascimento))}
      ${infoRow('Naturalidade', c.naturalidade)}
      ${infoRow('Estado civil', c.estado_civil)}
      ${infoRow('Escolaridade', c.escolaridade)}
    </div>
    <div class="info-card">
      <div class="info-card-title">Dados Profissionais</div>
      ${infoRow('Matrícula', c.matricula)}
      ${infoRow('Cargo', c.cargo)}
      ${infoRow('Setor', c.setor)}
      ${infoRow('Tipo de contrato', c.tipo_contrato)}
      ${infoRow('Regime de horas', c.regime_horas)}
      ${infoRow('Data de admissão', fd(c.data_admissao))}
      ${c.data_demissao ? infoRow('Data de demissão', fd(c.data_demissao)) : ''}
    </div>`;
}

function infoRow(label, val) {
  if (!val || val === '—') return '';
  return `<div class="info-row"><label>${label}</label><span>${val}</span></div>`;
}

// Aba: Férias
function renderFerias() {
  const el = document.getElementById('feriasContent');
  if (!_ferias.length) {
    el.innerHTML = `<div class="empty-state"><svg viewBox="0 0 24 24" fill="none" stroke-width="1.5"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg><p>Nenhum período aquisitivo encontrado.</p></div>`;
    return;
  }
  const HOJE = new Date().toISOString().slice(0,10);
  el.innerHTML = _ferias.map(pa => {
    const totalDias = pa.total_dias || 30;
    const lancs = pa.lancamentos || [];
    let usado = 0;
    lancs.forEach(l => { if (l.dias) usado += Number(l.dias); });
    const saldo = totalDias - usado - (pa.dias_antecipados||0) - (pa.abono_pecuniario||0);
    const saldoCls = saldo > 15 ? 'saldo-ok' : saldo > 0 ? 'saldo-warn' : 'saldo-crit';

    const lancsHtml = lancs.length ? lancs.map(l => {
      const dot = l.fim && l.fim < HOJE ? '' : (l.inicio && l.inicio > HOJE ? 'fut' : 'pen');
      return `<div class="ferias-lanc-item">
        <div class="ferias-lanc-dot ${dot}"></div>
        <span>${fd(l.inicio)} → ${fd(l.fim)}</span>
        <span style="color:var(--text-sec)">${l.dias||'?'} dias</span>
        ${l.status ? `<span style="color:var(--text-ter);font-size:11px">${l.status}</span>` : ''}
      </div>`;
    }).join('') : `<div style="font-size:12px;color:var(--text-ter);padding:4px 0">Sem lançamentos</div>`;

    return `<div class="ferias-pa">
      <div class="ferias-pa-header">
        <div>
          <div class="ferias-pa-ano">Período ${pa.ano||'—'}</div>
          <div class="ferias-pa-datas">${fd(pa.pa_inicio)} → ${fd(pa.pa_fim)}</div>
        </div>
        <span class="saldo-badge ${saldoCls}">${saldo} dia${saldo!==1?'s':''} de saldo</span>
      </div>
      <div class="ferias-lanc">${lancsHtml}</div>
    </div>`;
  }).join('');
}

// Aba: Desenvolvimento
function renderDesenvolvimento() {
  const el = document.getElementById('devContent');
  if (!_avaliacoes.length && !_pdi.length) {
    el.innerHTML = `<div class="empty-state"><svg viewBox="0 0 24 24" fill="none" stroke-width="1.5"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg><p>Nenhuma avaliação ou PDI registrado.</p></div>`;
    return;
  }
  const LABELS = ['','Insatisfatório','Em desenvolvimento','Dentro do esperado','Acima do esperado','Referência'];
  const N_CLS  = ['','n1','n2','n3','n4','n5'];

  let html = '';

  // avaliacoes por ciclo
  _avaliacoes.forEach(av => {
    const ciclo = _ciclos.find(c => c.id === av.ciclo_id);
    const nomeCiclo = ciclo ? ciclo.nome : `Ciclo ${av.ciclo_id}`;
    const notas = { ...av.notas_gestor, ...av.notas_auto };
    const vals  = Object.values(notas).map(Number).filter(n=>n>0);
    const media = vals.length ? (vals.reduce((a,b)=>a+b,0)/vals.length).toFixed(1) : null;
    const mediaCls = media ? (parseFloat(media)>=4.5?'n5':parseFloat(media)>=3.5?'n4':parseFloat(media)>=2.5?'n3':parseFloat(media)>=1.5?'n2':'n1') : '';

    const notasChips = Object.entries(notas).map(([id,n]) => {
      const ni = parseInt(n);
      if (!ni) return '';
      return `<span class="nota-chip ${N_CLS[ni]}">${LABELS[ni]} (${ni})</span>`;
    }).filter(Boolean).join('');

    html += `<div class="av-ciclo-bloco">
      <div class="av-ciclo-header">
        <div class="av-ciclo-nome">${nomeCiclo}</div>
        ${media ? `<span class="media-grande ${mediaCls}" style="font-size:24px">${media}</span>` : ''}
      </div>
      ${notasChips ? `<div class="av-notas-grid">${notasChips}</div>` : '<p style="font-size:12px;color:var(--text-ter)">Avaliação sem notas preenchidas.</p>'}
      ${av.obs_auto ? `<p style="font-size:12px;color:var(--text-sec);margin-top:8px;padding-top:8px;border-top:1px solid var(--border-light)">"${av.obs_auto}"</p>` : ''}
    </div>`;
  });

  // PDI
  const pdiRec = _pdi[0];
  if (pdiRec && pdiRec.acoes && pdiRec.acoes.length) {
    const acoes = pdiRec.acoes;
    const total = acoes.length;
    const feitas = acoes.filter(a=>a.done).length;
    html += `<div class="av-ciclo-bloco">
      <div class="av-ciclo-header">
        <div class="av-ciclo-nome">PDI — Plano de Desenvolvimento</div>
        <span style="font-size:12px;color:var(--text-sec)">${feitas}/${total} concluídas</span>
      </div>
      <div class="pdi-resumo">
        ${acoes.map(a=>`<div class="pdi-resumo-item ${a.done?'done':''}">
          <div class="pdi-check-ico ${a.done?'ok':'pend'}">${a.done?`<svg viewBox="0 0 10 10" fill="none"><polyline points="2,5 4,7.5 8,2.5" stroke="#fff" stroke-width="2"/></svg>`:''}</div>
          <span>${a.acao}</span>
          ${a.prazo?`<span style="color:var(--text-ter);font-size:11px;margin-left:auto">até ${fd(a.prazo)}</span>`:''}
        </div>`).join('')}
      </div>
    </div>`;
  }

  el.innerHTML = html || `<div class="empty-state"><p>Sem dados de desenvolvimento.</p></div>`;
}

// Aba: Histórico
function renderHistorico() {
  const el = document.getElementById('histContent');

  // montar eventos: dev_historico + sintetizados de férias + admissão
  const eventos = [..._historico];

  // adicionar admissão se não existir no histórico
  if (_colab.data_admissao && !eventos.some(e=>e.tipo==='admissao')) {
    eventos.push({
      data: _colab.data_admissao,
      tipo: 'admissao',
      titulo: `Admitido como ${_colab.cargo||'colaborador'}`,
      descricao: [_colab.empresa_registro, _colab.setor].filter(Boolean).join(' · '),
    });
  }

  // adicionar desligamento se houver
  if (_colab.data_demissao && !eventos.some(e=>e.tipo==='desligamento')) {
    eventos.push({
      data: _colab.data_demissao,
      tipo: 'desligamento',
      titulo: 'Desligamento',
      descricao: _colab.motivo_desligamento || '',
    });
  }

  // adicionar férias gozadas
  _ferias.forEach(pa => {
    (pa.lancamentos||[]).forEach(l => {
      if (l.status === 'concluido' || (l.fim && l.fim < new Date().toISOString().slice(0,10))) {
        eventos.push({
          data: l.inicio,
          tipo: 'ferias',
          titulo: `Férias gozadas — PA ${pa.ano}`,
          descricao: `${fd(l.inicio)} → ${fd(l.fim)} · ${l.dias||'?'} dias`,
        });
      }
    });
  });

  // adicionar avaliações
  _avaliacoes.forEach(av => {
    const ciclo = _ciclos.find(c=>c.id===av.ciclo_id);
    const notas = Object.values({...av.notas_gestor,...av.notas_auto}).map(Number).filter(n=>n>0);
    const media = notas.length ? (notas.reduce((a,b)=>a+b,0)/notas.length).toFixed(1) : null;
    eventos.push({
      data: av.updated_at ? av.updated_at.slice(0,10) : av.created_at?.slice(0,10),
      tipo: 'avaliacao',
      titulo: ciclo ? ciclo.nome : 'Avaliação de desempenho',
      descricao: media ? `Média: ${media}` : 'Avaliação sem notas',
    });
  });

  // ordenar decrescente
  eventos.sort((a,b) => (b.data||'').localeCompare(a.data||''));

  if (!eventos.length) {
    el.innerHTML = `<div class="empty-state"><p>Nenhum evento registrado na linha do tempo.</p></div>`;
    return;
  }

  const ICONS = {
    admissao:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><polyline points="17 11 19 13 23 9"/></svg>`,
    ferias:      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
    avaliacao:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
    pdi:         `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>`,
    desligamento:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
    geral:       `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="4"/></svg>`,
  };

  el.innerHTML = `<div class="timeline">${eventos.map(e=>{
    const tipo = e.tipo||'geral';
    const icon = ICONS[tipo]||ICONS.geral;
    return `<div class="tl-item">
      <div class="tl-dot ${tipo}">${icon}</div>
      <div class="tl-content">
        <div class="tl-titulo">${e.titulo||'—'}</div>
        ${e.descricao?`<div class="tl-desc">${e.descricao}</div>`:''}
        <div class="tl-date">${fd(e.data)}${e.created_by?' · '+e.created_by:''}</div>
      </div>
    </div>`;
  }).join('')}</div>`;
}

// ─── Utilitários ─────────────────────────────────────────────────────────────
function mostrarErro(msg) {
  document.getElementById('mainContainer').innerHTML = `
    <div class="empty-state" style="padding:80px 24px">
      <svg viewBox="0 0 24 24" fill="none" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
      <p style="font-size:15px;font-weight:600;margin-bottom:6px">${msg}</p>
      <p><a href="../../index.html" style="color:var(--blue)">Voltar ao início</a></p>
    </div>`;
}

init();
