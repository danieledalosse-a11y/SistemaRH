/* ========================================================
   ESTADO GLOBAL
   ======================================================== */
const state = {
  files: [],           // [{key, month, year, label, employees:[], rawName}]
  currentKey: null,    // key do período selecionado
  filters: { unit: [], setor: [], role: [] },
  compMetric: 'totalBruto',
  setorMetric: 'totalBruto',
  evoMassaMetric: 'liquido',   // Evolução Temporal — combo chart: 'liquido' | 'bruto'
  // Simulação na Comparação por Setor: mapa setor → Set de __key dos excluídos
  setorCompExclusions: {},
  // Simulação na Comparação por Função: mapa cargo → Set de __key dos excluídos
  compExclusions: {},
  indMetric: 'totalBruto',
  alertMetric: 'totalBruto',
  overviewDistDim: 'empresa',     // Card 1 (Distribuição) — empresa | setor
  overviewTopDim: 'cargo',        // Card 2 (Top-10) — cargo | colaborador
  // Lista de Colaboradores
  listaColab: {
    search: '',
    page: 1,
    perPage: 50,
    sortKey: 'nome',
    sortDir: 'asc',
    visibleCols: {
      codigo:true, nome:true, cargo:true, unidade:true, setor:true,
      totalBruto:true, totalLiquido:true,
      holeriteBruto:false, holeriteLiquido:false, bonificacao:false, markup:false,
      valeMedico:false, va:false, comissaoPremio:false, salarioBase:false
    }
  },
  // Colunas visíveis no Detalhamento Mensal (Evolução Temporal)
  evoDetailCols: {
    salarioBase: true, holeriteBruto: true, holeriteLiquido: true,
    valeMedico: true, bonificacao: true, markup: true,
    totalBruto: true, totalLiquido: true, comissaoPremio: false
  }
};

/* ========================================================
   UTILS
   ======================================================== */
const fmtBRL = v => {
  if (v == null || isNaN(v)) return '—';
  return new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:2}).format(v);
};
const fmtInt = v => new Intl.NumberFormat('pt-BR').format(Math.round(v||0));
const fmtBRLNoCents = v => {
  if (v == null || isNaN(v)) return '—';
  return new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0}).format(v);
};
// Formato BRL completo SEM o símbolo "R$" — usado nos rótulos in-chart pra economizar espaço
const fmtBRLNoSymbol = v => {
  if (v == null || isNaN(v)) return '—';
  return new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}).format(v);
};
const fmtPct = (v, d=1) => (v==null||isNaN(v)) ? '—' : (v*100).toFixed(d).replace('.',',') + '%';
const fmtDecimal = (v, d=2) => (v==null||isNaN(v)) ? '—' : v.toFixed(d).replace('.',',');
const monthNames = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
const monthLong  = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const normalizeStr = s => (s == null ? '' : String(s)).replace(/\s+/g,' ').trim();

/* --- Normalização de descrição de cargos ---
   - normalizeCargoKey: usado para AGRUPAR (sem acentos, minúscula, sem espaços extras)
   - canonicalCargo: usado para EXIBIR (title case, sem espaços extras, mantendo acentos)
*/
function stripDiacritics(s) {
  return (s||'').toString().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
}
function normalizeCargoKey(s) {
  return stripDiacritics(s).toLowerCase().replace(/\s+/g,' ').trim();
}
const SMALL_WORDS = new Set(['de','da','do','das','dos','e','a','o','em','na','no','para']);
function canonicalCargo(s) {
  const t = (s||'').toString().replace(/\s+/g,' ').trim();
  if (!t) return '';
  return t.split(' ').map((w,i) => {
    if (!w) return w;
    const lw = w.toLowerCase();
    if (i > 0 && SMALL_WORDS.has(stripDiacritics(lw))) return lw;
    return lw.charAt(0).toUpperCase() + lw.slice(1);
  }).join(' ');
}

/* --- Janela de 12 meses baseada no período selecionado --- */
function filesInWindow12() {
  const cur = currentFile();
  if (!cur) return [];
  const keys = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(cur.year, cur.month - 1 - i, 1);
    const y = d.getFullYear(), m = d.getMonth() + 1;
    keys.push(`${y}-${String(m).padStart(2,'0')}`);
  }
  const map = new Map(state.files.map(f => [f.key, f]));
  // Apenas os meses que realmente foram carregados, em ordem cronológica
  return keys.map(k => map.get(k)).filter(Boolean);
}

/* ========================================================
   NAVEGAÇÃO
   ======================================================== */
const sectionMeta = {
  upload:     {title:'Arquivos',             sub:'Carregue uma ou mais folhas para iniciar'},
  overview:   {title:'Visão Geral',          sub:'Indicadores consolidados do período selecionado'},
  comparison: {title:'Comparação por Função',sub:'Colaboradores da mesma função lado a lado'},
  setorComp:  {title:'Comparação por Setor', sub:'Colaboradores do mesmo setor lado a lado'},
  individual: {title:'Individual vs. Média', sub:'Posição do colaborador frente à média do cargo'},
  evolution:  {title:'Evolução Temporal',    sub:'Variação salarial ao longo dos meses carregados'},
  listaColab: {title:'Lista de Colaboradores', sub:'Tabela detalhada com busca, ordenação e exportação'},
  massa:      {title:'Massa Salarial',       sub:'Indicadores 1 a 5 — custo consolidado com pessoal'},
  equidade:   {title:'Equidade Salarial',    sub:'Indicadores 6 a 8 — dispersão entre cargos'},
  custo:      {title:'Custo por Área/Cargo', sub:'Indicadores 9 a 11 — onde o dinheiro está alocado'},
  evoInd:     {title:'Evolução no Tempo',    sub:'Indicadores 12 e 13 — tendência mês a mês'},
  alertas:    {title:'Alertas de Anomalias', sub:'Indicadores 14 e 15 — inconsistências e variações bruscas'}
};
document.querySelectorAll('.nav-item').forEach(el => {
  el.addEventListener('click', () => {
    document.querySelectorAll('.nav-item').forEach(n=>n.classList.remove('active'));
    document.querySelectorAll('.section').forEach(s=>s.classList.remove('active'));
    el.classList.add('active');
    const sec = el.dataset.section;
    document.getElementById('sec-'+sec).classList.add('active');
    const m = sectionMeta[sec];
    document.getElementById('sectionTitle').textContent = m.title;
    document.getElementById('sectionSubtitle').textContent = m.sub;
    render();
  });
});

/* ========================================================
   UPLOAD
   ======================================================== */
const uploadArea = document.getElementById('uploadArea');
const fileInput = document.getElementById('fileInput');
uploadArea.addEventListener('dragover', e=>{e.preventDefault(); uploadArea.classList.add('drag');});
uploadArea.addEventListener('dragleave', ()=>uploadArea.classList.remove('drag'));
uploadArea.addEventListener('drop', e=>{
  e.preventDefault(); uploadArea.classList.remove('drag');
  handleFiles(e.dataTransfer.files);
});
fileInput.addEventListener('change', e => handleFiles(e.target.files));

function parseMonthYear(fileName) {
  const m = fileName.match(/Folha[-_ ]?(\d{1,2})[-_ ](\d{4})/i);
  if (m) return { month: parseInt(m[1],10), year: parseInt(m[2],10) };
  const m2 = fileName.match(/(\d{1,2})[-_](\d{4})/);
  if (m2) return { month: parseInt(m2[1],10), year: parseInt(m2[2],10) };
  return null;
}

async function handleFiles(fl) {
  for (const file of fl) {
    try {
      const my = parseMonthYear(file.name);
      if (!my) {
        alert(`Não consegui identificar mês/ano no nome "${file.name}". Use o padrão Folha-MM_AAAA.xlsx.`);
        continue;
      }
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const employees = parseWorkbook(wb);
      if (!employees.length) {
        alert(`Nenhum colaborador válido encontrado em "${file.name}".`);
        continue;
      }
      const key = `${my.year}-${String(my.month).padStart(2,'0')}`;
      const label = `${monthLong[my.month-1]}/${my.year}`;
      // Evita duplicado (substitui se mesma chave)
      state.files = state.files.filter(f => f.key !== key);
      state.files.push({ key, month: my.month, year: my.year, label, employees, rawName: file.name });
      state.files.sort((a,b) => a.key.localeCompare(b.key));
      if (!state.currentKey) state.currentKey = key;
    } catch (err) {
      console.error(err);
      alert(`Erro ao ler "${file.name}": ${err.message}`);
    }
  }
  renderFileList();
  rebuildFilters();
  render();
}

function parseWorkbook(wb) {
  const employees = [];
  const targetSheet = wb.SheetNames.find(n => /^Folha[-_ ]\d{1,2}[-_ ]\d{4}/i.test(n)) || wb.SheetNames[0];
  const ws = wb.Sheets[targetSheet];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true });

  rows.forEach((row) => {
    const empresa      = row[0];
    const codigo       = row[2];
    const nome         = row[3];
    const cargo        = row[4];
    const salarioBase  = row[5];
    const comissaoPrem = row[6];
    const holeriteBr   = row[7];
    const holeriteLiq  = row[8];
    const valeMedico   = row[9];
    const liqReceber   = row[10];
    const bonificacao  = row[11];
    const markup       = row[12];
    const totalBruto   = row[13];
    const totalLiquido = row[14];
    const va           = row[15];
    const he           = row[16];
    const valorHE      = row[17];
    const ferias       = row[18];
    const setor        = row[19]; // Coluna T — Setor
    const unidade      = row[20]; // Coluna U — Unidade

    const empStr = normalizeStr(empresa);
    const nomeStr = normalizeStr(nome);
    const cargoStr = normalizeStr(cargo);
    const setorStr = normalizeStr(setor);
    const unidadeRawStr = normalizeStr(unidade);

    // Validação base
    if (!empStr) return;
    if (/total|formula/i.test(empStr)) return;
    if (!codigo || String(codigo).trim()==='' ) return;
    if (!nomeStr) return;
    if (/^total/i.test(nomeStr)) return;
    if (!cargoStr) return;
    if (typeof totalBruto !== 'number') return;

    // [AJUSTE 1] Ignora pro-labores (são lançamentos de PJ, não de folha CLT)
    const cargoKey = normalizeCargoKey(cargoStr);
    if (/pro[-\s]?labore/.test(cargoKey)) return;

    employees.push({
      empresa: empStr,
      codigo: String(codigo).trim(),
      nome: nomeStr,
      cargoRaw: cargoStr,                 // valor original (para debug)
      cargo: cargoStr,                    // será substituído por canonical na 2ª passada
      cargoKey: cargoKey,                 // chave de agrupamento (sem acentos, minúscula)
      salarioBase: Number(salarioBase) || 0,
      comissaoPremio: Number(comissaoPrem) || 0,
      holeriteBruto: Number(holeriteBr) || 0,
      holeriteLiquido: Number(holeriteLiq) || 0,
      valeMedico: Number(valeMedico) || 0,
      liqReceber: Number(liqReceber) || 0,
      bonificacao: Number(bonificacao) || 0,
      markup: Number(markup) || 0,
      totalBruto: Number(totalBruto) || 0,
      totalLiquido: Number(totalLiquido) || 0,
      va: Number(va) || 0,
      he: Number(he) || 0,
      valorHE: Number(valorHE) || 0,
      ferias: Number(ferias) || 0,
      setor: setorStr || '(Sem Setor)',
      unidade: unidadeRawStr || '(Sem Unidade)',           // display (será consolidado abaixo)
      unidadeRaw: unidadeRawStr || '',                     // valor cru (para consolidação)
      unidadeKey: unidadeRawStr ? normalizeCargoKey(unidadeRawStr) : '__sem_unidade__',
      __key: (String(codigo).trim() + '|' + nomeStr).toLowerCase()
    });
  });

  // [AJUSTE 2] Consolida variações de escrita do mesmo cargo (acentos, caixa, espaços)
  // Para cada chave normalizada, escolhe como "display" a versão canônica (Title Case, com acentos).
  // Se houver acentos em alguma variação real, prioriza-a; senão usa canonicalCargo.
  const keyToDisplay = new Map();
  const keyCandidates = new Map(); // key -> Set<raw>
  employees.forEach(e => {
    if (!keyCandidates.has(e.cargoKey)) keyCandidates.set(e.cargoKey, new Set());
    keyCandidates.get(e.cargoKey).add(e.cargoRaw);
  });
  keyCandidates.forEach((variants, key) => {
    // Tenta achar uma variante com acento
    let chosen = null;
    for (const v of variants) {
      if (/[áéíóúâêîôûãõàèìòùç]/i.test(v)) { chosen = v; break; }
    }
    if (!chosen) chosen = [...variants][0];
    keyToDisplay.set(key, canonicalCargo(chosen));
  });
  employees.forEach(e => { e.cargo = keyToDisplay.get(e.cargoKey) || canonicalCargo(e.cargoRaw); });

  // Consolida variações de escrita da UNIDADE (case-insensitive, acentos, espaços).
  // Para cada chave normalizada, escolhe a versão "display" — prioriza variante com acento;
  // se não houver, usa o primeiro valor cru encontrado (sem aplicar title case, pra preservar
  // siglas como "CD" ao invés de virar "Cd").
  const uniKeyToDisplay = new Map();
  const uniKeyCandidates = new Map();
  employees.forEach(e => {
    if (!e.unidadeRaw) { uniKeyToDisplay.set('__sem_unidade__', '(Sem Unidade)'); return; }
    if (!uniKeyCandidates.has(e.unidadeKey)) uniKeyCandidates.set(e.unidadeKey, new Set());
    uniKeyCandidates.get(e.unidadeKey).add(e.unidadeRaw);
  });
  uniKeyCandidates.forEach((variants, key) => {
    let chosen = null;
    for (const v of variants) {
      if (/[áéíóúâêîôûãõàèìòùç]/i.test(v)) { chosen = v; break; }
    }
    if (!chosen) chosen = [...variants][0];
    uniKeyToDisplay.set(key, (chosen || '').trim());
  });
  employees.forEach(e => { e.unidade = uniKeyToDisplay.get(e.unidadeKey) || '(Sem Unidade)'; });

  return employees;
}

function renderFileList() {
  const el = document.getElementById('fileList');
  if (!state.files.length) { el.innerHTML = ''; return; }
  el.innerHTML = state.files.map(f => `
    <div class="file-item">
      <div>
        <strong>${f.rawName}</strong> — ${f.label}
        <div class="file-meta">${f.employees.length} colaboradores identificados</div>
      </div>
      <button data-key="${f.key}" title="Remover">✕ Remover</button>
    </div>
  `).join('');
  el.querySelectorAll('button').forEach(b => b.addEventListener('click', e=>{
    const k = e.currentTarget.dataset.key;
    state.files = state.files.filter(f=>f.key !== k);
    if (state.currentKey === k) state.currentKey = state.files[0]?.key || null;
    renderFileList();
    rebuildFilters();
    render();
  }));
}

/* ========================================================
   FILTROS
   ======================================================== */
/* Cache das opções disponíveis em cada multi-select (preenchido por rebuildFilters) */
const _filterOptions = { unit: [], setor: [], role: [] };

/* Retorna os colaboradores que passariam pelos filtros aplicados EXCETO um deles.
   Usado para construir opções em cascata: o filtro X mostra apenas valores que
   existem dentro da população filtrada pelos OUTROS filtros. */
function _employeesIgnoringFilter(ignoreKey) {
  const f = currentFile();
  if (!f) return [];
  const fU = ignoreKey === 'unit'  ? [] : state.filters.unit;
  const fS = ignoreKey === 'setor' ? [] : state.filters.setor;
  const fR = ignoreKey === 'role'  ? [] : state.filters.role;
  return f.employees.filter(e =>
    (fU.length === 0 || fU.includes(e.unidade || '(Sem Unidade)')) &&
    (fS.length === 0 || fS.includes(e.setor   || '(Sem Setor)'))   &&
    (fR.length === 0 || fR.includes(e.cargo))
  );
}

/* Recomputa as opções de cada filtro em cascata bidirecional.
   Cada filtro mostra apenas valores que existem na população filtrada pelos OUTROS dois. */
function _recomputeFilterOptions() {
  _filterOptions.unit  = [...new Set(_employeesIgnoringFilter('unit') .map(e => e.unidade || '(Sem Unidade)'))].sort();
  _filterOptions.setor = [...new Set(_employeesIgnoringFilter('setor').map(e => e.setor   || '(Sem Setor)'))].sort();
  _filterOptions.role  = [...new Set(_employeesIgnoringFilter('role') .map(e => e.cargo))].sort();
}

/* rebuildFilters(skipKey)
   - Computa opções em cascata (cada filtro depende dos OUTROS dois)
   - Limpa seleções que não existem mais nas opções (cleanup)
   - Itera até estabilizar (cleanup pode expandir opções de novo)
   - skipKey: se passado, NÃO re-renderiza as options daquele filtro
     (usado quando o usuário está com o dropdown aberto, pra preservar
     posição de scroll e foco) */
function rebuildFilters(skipKey = null) {
  const periodSel = document.getElementById('filterPeriod');
  periodSel.innerHTML = state.files.map(f => `<option value="${f.key}" ${f.key===state.currentKey?'selected':''}>${f.label}</option>`).join('') || '<option value="">— sem dados —</option>';

  _recomputeFilterOptions();

  // Cleanup iterativo: remove selecionados que sumiram das opções, recomputa e repete.
  // Cleanup pode expandir opções (pois a seleção removida deixa de restringir os outros),
  // então repete até nada mudar (máx. 5 iterações por segurança).
  let iter = 0;
  while (iter++ < 5) {
    let changed = false;
    ['unit','setor','role'].forEach(k => {
      const before = state.filters[k].length;
      state.filters[k] = state.filters[k].filter(v => _filterOptions[k].includes(v));
      if (state.filters[k].length !== before) changed = true;
    });
    if (!changed) break;
    _recomputeFilterOptions();
  }

  // Re-render UI: pula o filtro que está atualmente sendo manipulado (preserva scroll/foco no menu aberto)
  ['unit','setor','role'].forEach(k => {
    if (k !== skipKey) renderMultiSelectOptions(k);
    updateMultiSelectTrigger(k);
  });
  renderActiveFilters();
}

/* Renderiza checkboxes dentro do menu do multi-select */
function renderMultiSelectOptions(key) {
  const container = document.querySelector(`.multi-select[data-filter-key="${key}"] .multi-select-options`);
  if (!container) return;
  const opts = _filterOptions[key] || [];
  if (!opts.length) {
    container.innerHTML = '<div class="multi-select-option-empty">Sem opções no período.</div>';
    return;
  }
  const selected = new Set(state.filters[key]);
  container.innerHTML = opts.map(v => `
    <label class="multi-select-option">
      <input type="checkbox" value="${escapeHtml(v)}" ${selected.has(v) ? 'checked' : ''}>
      <span>${escapeHtml(v)}</span>
    </label>
  `).join('');
}

/* Atualiza o texto exibido no trigger conforme seleção */
function updateMultiSelectTrigger(key) {
  const root = document.querySelector(`.multi-select[data-filter-key="${key}"]`);
  if (!root) return;
  const txt = root.querySelector('.multi-select-text');
  const def = root.dataset.defaultText || 'Todos';
  const sel = state.filters[key] || [];
  if (!sel.length) {
    txt.textContent = def;
    txt.classList.add('placeholder');
  } else if (sel.length === 1) {
    txt.textContent = sel[0];
    txt.classList.remove('placeholder');
  } else if (sel.length <= 2) {
    txt.textContent = sel.join(', ');
    txt.classList.remove('placeholder');
  } else {
    txt.textContent = `${sel.length} selecionados`;
    txt.classList.remove('placeholder');
  }
}

/* Listener do Período (continua single-select) */
document.getElementById('filterPeriod').addEventListener('change', e => {
  state.currentKey = e.target.value;
  rebuildFilters();
  render();
});

/* Comportamento dos multi-selects: abrir/fechar + checkboxes + ações */
document.querySelectorAll('.multi-select').forEach(root => {
  const trigger = root.querySelector('.multi-select-trigger');
  const menu    = root.querySelector('.multi-select-menu');
  const key     = root.dataset.filterKey;

  // Toggle do menu ao clicar no trigger
  trigger.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const isOpen = root.classList.contains('open');
    // Fecha qualquer outro multi-select aberto
    document.querySelectorAll('.multi-select.open').forEach(o => {
      o.classList.remove('open');
      const m = o.querySelector('.multi-select-menu');
      if (m) m.hidden = true;
      o.querySelector('.multi-select-trigger')?.setAttribute('aria-expanded','false');
    });
    if (!isOpen) {
      root.classList.add('open');
      menu.hidden = false;
      trigger.setAttribute('aria-expanded','true');
    }
  });

  // Click numa checkbox: atualiza state, NÃO fecha o menu.
  // Dispara CASCATA: as opções dos OUTROS filtros são recomputadas em tempo real.
  menu.addEventListener('change', (ev) => {
    const cb = ev.target.closest('input[type="checkbox"]');
    if (!cb) return;
    const v = cb.value;
    const arr = state.filters[key];
    if (cb.checked && !arr.includes(v)) arr.push(v);
    if (!cb.checked) state.filters[key] = arr.filter(x => x !== v);
    rebuildFilters(key); // cascata: recomputa opções de Setor/Cargo se mudou Unidade, etc.
    render();
  });

  // Ações "Selecionar todos" / "Limpar"
  menu.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.multi-select-action');
    if (!btn) return;
    ev.stopPropagation();
    const action = btn.dataset.action;
    if (action === 'all') {
      state.filters[key] = [..._filterOptions[key]];
    } else if (action === 'clear') {
      state.filters[key] = [];
    }
    rebuildFilters(key); // cascata: outros filtros refletem a nova seleção
    render();
  });
});

/* Click fora fecha qualquer multi-select aberto.
   IMPORTANTE: ignora clicks dentro de QUALQUER multi-select (no próprio menu, em checkbox,
   em ações), pra que o usuário possa marcar várias opções sem o menu fechar. */
document.addEventListener('click', (ev) => {
  if (ev.target.closest('.multi-select')) return; // click foi dentro do multi-select → não fecha
  document.querySelectorAll('.multi-select.open').forEach(o => {
    o.classList.remove('open');
    const m = o.querySelector('.multi-select-menu');
    if (m) m.hidden = true;
    o.querySelector('.multi-select-trigger')?.setAttribute('aria-expanded','false');
  });
});

/* --- Renderiza chips dos filtros ativos abaixo do topbar (1 chip por filtro) --- */
function renderActiveFilters() {
  const bar = document.getElementById('activeFiltersBar');
  if (!bar) return;
  const active = [];
  const meta = { unit: 'Unidade', setor: 'Setor', role: 'Cargo' };
  ['unit','setor','role'].forEach(k => {
    const sel = state.filters[k] || [];
    if (sel.length) active.push({ key:k, label: meta[k], values: sel });
  });
  if (!active.length) {
    bar.style.display = 'none';
    bar.innerHTML = '';
    return;
  }
  // Formata texto do chip — até 3 valores listados, depois "N selecionados"
  function chipValueText(values) {
    if (values.length <= 3) return values.join(', ');
    return `${values.length} selecionados`;
  }
  bar.style.display = 'flex';
  bar.innerHTML = '<span class="active-filters-label">Filtros ativos:</span>'
    + active.map(f => `<span class="filter-chip" title="${escapeHtml(f.values.join(', '))}"><span class="filter-chip-key">${f.label}:</span>${escapeHtml(chipValueText(f.values))}<span class="filter-chip-remove" data-filter-key="${f.key}" title="Remover este filtro">×</span></span>`).join('')
    + '<span class="clear-all-filters" id="clearAllFiltersBtn">Limpar tudo</span>';
}

/* Delegação de clicks: remoção individual + limpar tudo */
document.getElementById('activeFiltersBar').addEventListener('click', (ev) => {
  const remove = ev.target.closest('.filter-chip-remove');
  if (remove) {
    const key = remove.dataset.filterKey;
    if (key && state.filters.hasOwnProperty(key)) {
      state.filters[key] = [];
      rebuildFilters(); // cascata: recomputa todas as opções
      render();
    }
    return;
  }
  if (ev.target.closest('#clearAllFiltersBtn')) {
    state.filters.unit  = [];
    state.filters.setor = [];
    state.filters.role  = [];
    rebuildFilters(); // cascata: tudo volta a mostrar opções completas
    render();
  }
});

function currentFile() { return state.files.find(f => f.key === state.currentKey); }
function previousFile() {
  const i = state.files.findIndex(f => f.key === state.currentKey);
  return i > 0 ? state.files[i-1] : null;
}
function currentEmployees(ignoreFilters=false) {
  const f = currentFile();
  if (!f) return [];
  return ignoreFilters ? f.employees : applyFilters(f.employees);
}
function applyFilters(list) {
  const fU = state.filters.unit  || [];
  const fS = state.filters.setor || [];
  const fR = state.filters.role  || [];
  return list.filter(e =>
    (fU.length === 0 || fU.includes(e.unidade || '(Sem Unidade)')) &&
    (fS.length === 0 || fS.includes(e.setor || '(Sem Setor)')) &&
    (fR.length === 0 || fR.includes(e.cargo))
  );
}

/* ========================================================
   AGREGAÇÕES
   ======================================================== */
function aggregate(list) {
  const n = list.length;
  const sum = k => list.reduce((s,e)=>s+(e[k]||0),0);
  const bruto = sum('totalBruto');
  const liquido = sum('totalLiquido');
  const holeriteBr = sum('holeriteBruto');
  const holeriteLq = sum('holeriteLiquido');
  const comissao = sum('comissaoPremio');
  const bonif = sum('bonificacao');
  return {
    headcount: n,
    bruto,
    liquido,
    holeriteBruto: holeriteBr,
    holeriteLiquido: holeriteLq,
    descontosAbs: holeriteBr - holeriteLq,
    descontosPct: holeriteBr > 0 ? (holeriteBr - holeriteLq) / holeriteBr : 0,
    custoMedio: n > 0 ? bruto / n : 0,
    comissao,
    bonif,
    variavel: comissao + bonif,
    pctVariavel: bruto > 0 ? (comissao + bonif) / bruto : 0
  };
}

function groupBy(list, key) {
  const m = new Map();
  list.forEach(e => {
    const k = e[key];
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(e);
  });
  return m;
}

function stats(arr) {
  const n = arr.length;
  if (!n) return { n:0, min:0, max:0, avg:0, std:0, cv:0, ratio:0 };
  const nonZero = arr.filter(v=>v>0);
  const min = nonZero.length ? Math.min(...nonZero) : 0;
  const max = Math.max(...arr);
  const avg = arr.reduce((a,b)=>a+b,0)/n;
  const variance = arr.reduce((a,b)=>a+Math.pow(b-avg,2),0) / n;
  const std = Math.sqrt(variance);
  return { n, min, max, avg, std, cv: avg>0 ? std/avg : 0, ratio: min>0 ? max/min : 0 };
}

function deltaBlock(cur, prev, isPct=false) {
  if (prev == null || isNaN(prev) || prev === 0) return `<div class="kpi-delta delta-flat">—</div>`;
  const d = isPct ? (cur - prev) : (cur - prev) / Math.abs(prev);
  const up = d > 0, flat = Math.abs(d) < 0.001;
  const cls = flat ? 'delta-flat' : (up ? 'delta-up' : 'delta-down');
  const arrow = flat ? '●' : (up ? '▲' : '▼');
  const txt = isPct ? fmtPct(Math.abs(d),1) : fmtPct(Math.abs(d),1);
  return `<div class="kpi-delta ${cls}">${arrow} ${txt} vs. mês anterior</div>`;
}

/* ========================================================
   RENDERIZAÇÃO ORQUESTRADA
   ======================================================== */
function render() {
  const hasData = state.files.length > 0 && state.currentKey;
  // update active section
  const activeSec = document.querySelector('.section.active')?.id?.replace('sec-','');
  if (!activeSec || activeSec === 'upload') return;
  if (!hasData) {
    // emptying all content
    ['overview','comparison','individual','evolution','massa','equidade','custo','evoInd','alertas'].forEach(id => {
      const el = document.getElementById('sec-'+id);
      if (el && id !== 'overview') {
        // skip for now; overview handles empty state
      }
    });
    const oe = document.getElementById('overviewEmpty');
    const oc = document.getElementById('overviewContent');
    if (oe) oe.style.display = 'block';
    if (oc) oc.style.display = 'none';
    return;
  }
  if (activeSec === 'overview') renderOverview();
  if (activeSec === 'comparison') renderComparison();
  if (activeSec === 'setorComp') renderSetorComparison();
  if (activeSec === 'individual') renderIndividual();
  if (activeSec === 'evolution') renderEvolution();
  if (activeSec === 'listaColab') renderListaColaboradores();
  if (activeSec === 'massa') renderMassa();
  if (activeSec === 'equidade') renderEquidade();
  if (activeSec === 'custo') renderCusto();
  if (activeSec === 'evoInd') renderEvoInd();
  if (activeSec === 'alertas') renderAlertas();
}

/* ========================================================
   OVERVIEW
   ======================================================== */
function renderOverview() {
  document.getElementById('overviewEmpty').style.display = 'none';
  document.getElementById('overviewContent').style.display = 'block';

  const curEmp = currentEmployees();
  const prevEmp = previousFile() ? applyFilters(previousFile().employees) : null;
  const cur = aggregate(curEmp);
  const prev = prevEmp ? aggregate(prevEmp) : null;

  const kpis = [
    { label:'Folha Bruta Total', val: fmtBRL(cur.bruto), prevK:'bruto' },
    { label:'Folha Líquida Total', val: fmtBRL(cur.liquido), prevK:'liquido' },
    { label:'Headcount Ativo', val: fmtInt(cur.headcount), prevK:'headcount' },
    { label:'Custo Médio / Colaborador', val: fmtBRL(cur.custoMedio), prevK:'custoMedio' },
    { label:'% Descontos sobre Bruto', val: fmtPct(cur.descontosPct), prevK:'descontosPct', isPct:true }
  ];
  document.getElementById('overviewKpis').innerHTML = kpis.map(k => `
    <div class="kpi">
      <div class="kpi-label">${k.label}</div>
      <div class="kpi-value">${k.val}</div>
      ${deltaBlock(cur[k.prevK], prev?.[k.prevK], k.isPct)}
    </div>
  `).join('');

  /* ===== Card 1: Distribuição da Folha (toggle Unidade ↔ Setor) ===== */
  const distDim = state.overviewDistDim || 'empresa';
  const distGetter = (e) => distDim === 'setor' ? (e.setor || '(Sem Setor)') : (e.unidade || '(Sem Unidade)');
  const byDist = new Map();
  const byDistCount = new Map();
  curEmp.forEach(e => {
    const k = distGetter(e);
    byDist.set(k, (byDist.get(k)||0) + (e.totalBruto||0));
    byDistCount.set(k, (byDistCount.get(k)||0) + 1);
  });
  // Anexa o headcount entre parênteses ao rótulo de cada item
  const distData = [...byDist.entries()]
    .sort((a,b)=>b[1]-a[1])
    .map(([label, val]) => [`${label} (${byDistCount.get(label)})`, val]);
  document.getElementById('overviewDistTitle').textContent =
    distDim === 'setor' ? 'Distribuição da Folha por Setor' : 'Distribuição da Folha por Unidade';
  document.getElementById('overviewUnitBars').innerHTML = barList(distData, fmtBRL);

  /* ===== Card 2: Top-10 (toggle Cargo ↔ Colaborador) ===== */
  const topDim = state.overviewTopDim || 'cargo';
  const topEl = document.getElementById('overviewTopRoles');
  document.getElementById('overviewTopTitle').textContent =
    topDim === 'colaborador' ? 'Top-10 Colaboradores por Custo Total' : 'Top-10 Cargos por Custo Total';

  if (topDim === 'colaborador') {
    // Modo colaborador: cada linha já é uma pessoa — não faz sentido exibir contagem
    // Sem highlight: rankings de Top-N não fazem sentido marcar o último em laranja
    // (ele é "o menor do top 10", não "o menor da empresa" — confunde a interpretação)
    const top10 = curEmp.slice().sort((a,b)=>(b.totalBruto||0)-(a.totalBruto||0)).slice(0,10);
    const entries = top10.map(e => ({ name: e.nome, role: e.cargo, value: e.totalBruto||0 }));
    topEl.innerHTML = buildTwoLineBars(entries, fmtBRL);
  } else {
    // Modo cargo: anexa o headcount do cargo ao rótulo
    const byRole = new Map();
    const byRoleCount = new Map();
    curEmp.forEach(e => {
      byRole.set(e.cargo, (byRole.get(e.cargo)||0) + (e.totalBruto||0));
      byRoleCount.set(e.cargo, (byRoleCount.get(e.cargo)||0) + 1);
    });
    const topRoles = [...byRole.entries()]
      .sort((a,b)=>b[1]-a[1])
      .slice(0,10)
      .map(([label, val]) => [`${label} (${byRoleCount.get(label)})`, val]);
    topEl.innerHTML = barList(topRoles, fmtBRL);
  }
}

/* Wire dos toggles da Visão Geral */
document.getElementById('overviewDistToggle').addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-dim]');
  if (!b) return;
  document.querySelectorAll('#overviewDistToggle button').forEach(x => x.classList.remove('active'));
  b.classList.add('active');
  state.overviewDistDim = b.dataset.dim;
  renderOverview();
});
document.getElementById('overviewTopToggle').addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-dim]');
  if (!b) return;
  document.querySelectorAll('#overviewTopToggle button').forEach(x => x.classList.remove('active'));
  b.classList.add('active');
  state.overviewTopDim = b.dataset.dim;
  renderOverview();
});

function barList(entries, fmt, opts={}) {
  if (!entries.length) return '<p style="color:var(--text-muted);font-size:13px;">Sem dados para exibir.</p>';
  const max = Math.max(...entries.map(e=>e[1]));
  const min = Math.min(...entries.map(e=>e[1]));
  return `<div class="bar-list">${entries.map(([label,val])=>{
    const pct = max > 0 ? (val/max)*100 : 0;
    let cls = '';
    if (opts.highlight) {
      if (val === max) cls = 'highlight-max';
      else if (val === min && entries.length > 1) cls = 'highlight-min';
    }
    return `<div class="bar-row">
      <div class="bar-label" title="${escapeHtml(label)}">${escapeHtml(label)}</div>
      <div class="bar-track"><div class="bar-fill ${cls}" style="width:${pct}%;"></div></div>
      <div class="bar-value ${cls}">${fmt(val)}</div>
    </div>`;
  }).join('')}</div>`;
}
function escapeHtml(s) { return String(s).replace(/[&<>"]/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m])); }

/* ========================================================
   COMPARISON
   ======================================================== */
// Cargos comissionados — usa regex para cobrir variações de gênero/grafia:
//   Vendedor, Vendedora, Vendedor(a)  [opcional Junior / Pleno / Sênior]
//   Gerente de Venda(s)
// NÃO inclui Promotor(a) de Vendas, Gerente de Marketing, etc.
function isCommissionedRole(role) {
  const k = normalizeCargoKey(role || '');
  if (!k) return false;
  if (/^gerente\s+de\s+vendas?$/.test(k)) return true;
  // vendedor / vendedora / vendedor(a) [opcional sufixo de senioridade]
  if (/^vendedor(a|\(a\))?(\s+(junior|pleno|senior))?$/.test(k)) return true;
  return false;
}

// Event delegation — botões são reconstruídos dinamicamente em renderComparison()
document.getElementById('compToggle').addEventListener('click', (ev)=>{
  const b = ev.target.closest('button[data-metric]');
  if (!b) return;
  document.querySelectorAll('#compToggle button').forEach(x=>x.classList.remove('active'));
  b.classList.add('active');
  state.compMetric = b.dataset.metric;
  renderComparison();
});
document.getElementById('compRole').addEventListener('change', renderComparison);

function renderComparison() {
  const emp = currentEmployees();
  if (!emp.length) return;
  const roles = [...new Set(emp.map(e=>e.cargo))].sort();
  const sel = document.getElementById('compRole');
  const prevVal = sel.value;
  sel.innerHTML = roles.map(r=>`<option value="${escapeHtml(r)}">${escapeHtml(r)} (${emp.filter(e=>e.cargo===r).length})</option>`).join('');
  if (roles.includes(prevVal)) sel.value = prevVal;
  const role = sel.value || roles[0];

  // Reconstrói o toggle de métrica com base no cargo selecionado
  const commissioned = isCommissionedRole(role);
  const availableMetrics = commissioned
    ? ['totalBruto','totalLiquido']
    : ['salarioBase','totalBruto','totalLiquido'];
  if (!availableMetrics.includes(state.compMetric)) state.compMetric = 'totalBruto';

  const metricLabels = {
    salarioBase: 'Salários',
    totalBruto: 'Total Bruto c/ VA',
    totalLiquido: 'Total Líquido c/ VA'
  };
  document.getElementById('compToggle').innerHTML = availableMetrics.map(m =>
    `<button data-metric="${m}"${state.compMetric===m?' class="active"':''}>${metricLabels[m]}</button>`
  ).join('');

  // ===== SIMULAÇÃO: exclusões por cargo =====
  if (!state.compExclusions[role]) state.compExclusions[role] = new Set();
  const excludedKeys = state.compExclusions[role];
  // Remove exclusões cujo colaborador saiu do cargo (filtro global mudou)
  const members0 = emp.filter(e=>e.cargo===role).sort((a,b)=>b[state.compMetric]-a[state.compMetric]);
  const memberKeys = new Set(members0.map(m => m.__key));
  for (const k of [...excludedKeys]) { if (!memberKeys.has(k)) excludedKeys.delete(k); }
  const isSimulating = excludedKeys.size > 0;

  const includedMembers = members0.filter(m => !excludedKeys.has(m.__key));
  const valuesIncluded = includedMembers.map(m => m[state.compMetric]||0);
  const stIncluded = stats(valuesIncluded);
  const valuesAll = members0.map(m => m[state.compMetric]||0);
  const stAll = stats(valuesAll);

  const totalIncluded = valuesIncluded.reduce((s, v) => s + v, 0);
  const totalAll      = valuesAll.reduce((s, v) => s + v, 0);
  const simSub = (orig) => isSimulating ? `<div class="kpi-sub">orig: ${fmtBRL(orig)}</div>` : '';

  document.getElementById('compStats').className = 'grid grid-4 grid-5' + (isSimulating ? ' sim-stats' : '');
  document.getElementById('compStats').innerHTML = `
    <div class="kpi${isSimulating?' simulated':''}">
      <div class="kpi-label">Colaboradores</div>
      <div class="kpi-value">${stIncluded.n}</div>
      ${isSimulating ? `<div class="kpi-sub">orig: ${stAll.n}</div>` : ''}
    </div>
    <div class="kpi${isSimulating?' simulated':''}">
      <div class="kpi-label">Menor (piso)</div>
      <div class="kpi-value" style="color:var(--warn);">${fmtBRL(stIncluded.min)}</div>
      ${simSub(stAll.min)}
    </div>
    <div class="kpi${isSimulating?' simulated':''}">
      <div class="kpi-label">Maior (teto)</div>
      <div class="kpi-value" style="color:var(--success);">${fmtBRL(stIncluded.max)}</div>
      ${simSub(stAll.max)}
    </div>
    <div class="kpi${isSimulating?' simulated':''}">
      <div class="kpi-label">Média</div>
      <div class="kpi-value">${fmtBRL(stIncluded.avg)}</div>
      ${simSub(stAll.avg)}
    </div>
    <div class="kpi${isSimulating?' simulated':''}">
      <div class="kpi-label">Total da Função</div>
      <div class="kpi-value">${fmtBRL(totalIncluded)}</div>
      ${simSub(totalAll)}
    </div>
  `;

  // === Banner de simulação ===
  const banner = document.getElementById('compSimBanner');
  if (isSimulating) {
    banner.innerHTML = `
      <div class="sim-banner">
        <span class="sim-banner-label">
          <span class="sim-banner-icon">⚠</span>
          <strong>Simulação ativa:</strong> ${excludedKeys.size} colaborador${excludedKeys.size===1?'':'es'} excluído${excludedKeys.size===1?'':'s'} do cálculo. Esta visualização não altera a planilha.
        </span>
        <button class="sim-restore-btn" id="compRestoreBtn" type="button">↻ Restaurar todos</button>
      </div>
    `;
  } else {
    banner.innerHTML = '';
  }

  document.getElementById('compChart').innerHTML = buildCompBars(members0, excludedKeys);
}

/* Barras da Comparação por Função com botão de exclusão por linha */
function buildCompBars(members, excludedKeys) {
  if (!members.length) return '<p style="color:var(--text-muted);">Nenhum colaborador nesse recorte.</p>';
  const allVals = members.map(m => m[state.compMetric]||0);
  const max = Math.max(...allVals);
  const rows = members.map(m => {
    const v = m[state.compMetric]||0;
    const pct = max > 0 ? (v/max)*100 : 0;
    const excluded = excludedKeys.has(m.__key);
    return `<div class="bar-row has-exclude-btn ${excluded?'excluded':''}" data-key="${escapeHtml(m.__key)}">
      <div class="bar-label" title="${escapeHtml(m.nome)} — ${escapeHtml(m.cargo)}">
        <span class="bar-label-name">${escapeHtml(m.nome)}</span>
        <span class="bar-label-role">${escapeHtml(m.cargo)}</span>
      </div>
      <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
      <div class="bar-value">${fmtBRL(v)}</div>
      <button type="button" class="exclude-btn" title="${excluded?'Restaurar à simulação':'Excluir da simulação'}">${excluded?'↻':'✕'}</button>
    </div>`;
  }).join('');
  return `<div class="bar-list-twoline">${rows}</div>`;
}

/* Click handlers da Comparação por Função */
document.getElementById('compChart').addEventListener('click', (ev) => {
  const btn = ev.target.closest('.exclude-btn');
  if (!btn) return;
  const row = btn.closest('.bar-row');
  const key = row?.dataset.key;
  if (!key) return;
  const role = document.getElementById('compRole').value;
  if (!state.compExclusions[role]) state.compExclusions[role] = new Set();
  const set = state.compExclusions[role];
  if (set.has(key)) set.delete(key); else set.add(key);
  renderComparison();
});
document.getElementById('compSimBanner').addEventListener('click', (ev) => {
  if (ev.target.closest('#compRestoreBtn')) {
    const role = document.getElementById('compRole').value;
    if (state.compExclusions[role]) state.compExclusions[role].clear();
    renderComparison();
  }
});

/* ========================================================
   COMPARISON BY SETOR (Análise Fixa nova)
   Mesma lógica de Comparação por Função, mas agrupando por Setor (coluna T).
   ======================================================== */
const SETOR_METRICS = {
  salarioBase:  'Salário',
  totalBruto:   'Total Bruto c/ VA',
  totalLiquido: 'Total Líquido c/ VA'
};
document.getElementById('setorCompToggle').addEventListener('click', (ev)=>{
  const b = ev.target.closest('button[data-metric]');
  if (!b) return;
  document.querySelectorAll('#setorCompToggle button').forEach(x=>x.classList.remove('active'));
  b.classList.add('active');
  state.setorMetric = b.dataset.metric;
  renderSetorComparison();
});
document.getElementById('setorCompSel').addEventListener('change', renderSetorComparison);

function renderSetorComparison() {
  const emp = currentEmployees();
  if (!emp.length) {
    document.getElementById('setorCompToggle').innerHTML = '';
    document.getElementById('setorCompSel').innerHTML = '';
    document.getElementById('setorCompStats').innerHTML = '';
    document.getElementById('setorCompSimBanner').innerHTML = '';
    document.getElementById('setorCompChart').innerHTML = '<p style="color:var(--text-muted);">Sem dados para exibir.</p>';
    return;
  }
  // Setores disponíveis (aplicando filtros globais — currentEmployees já aplica)
  const setores = [...new Set(emp.map(e => e.setor || '(Sem Setor)'))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const sel = document.getElementById('setorCompSel');
  const prevVal = sel.value;
  sel.innerHTML = setores.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)} (${emp.filter(e => (e.setor||'(Sem Setor)') === s).length})</option>`).join('');
  if (setores.includes(prevVal)) sel.value = prevVal;
  const setor = sel.value || setores[0];

  // Toggle de métricas — sempre mostra as 3 opções (Salário / Total Bruto / Total Líquido).
  // Porém, se TODOS os colaboradores do setor forem comissionados, a opção "Salário" é
  // ocultada — porque para vendedores a coluna F é o valor de Venda, não salário.
  const members0 = emp.filter(e => (e.setor||'(Sem Setor)') === setor);
  const allCommissioned = members0.length > 0 && members0.every(m => isCommissionedRole(m.cargo));
  const availableMetrics = allCommissioned ? ['totalBruto','totalLiquido'] : ['salarioBase','totalBruto','totalLiquido'];
  if (!availableMetrics.includes(state.setorMetric)) state.setorMetric = 'totalBruto';
  document.getElementById('setorCompToggle').innerHTML = availableMetrics.map(m =>
    `<button data-metric="${m}"${state.setorMetric===m?' class="active"':''}>${SETOR_METRICS[m]}</button>`
  ).join('');

  // ===== SIMULAÇÃO: filtra excluídos do setor atual =====
  if (!state.setorCompExclusions[setor]) state.setorCompExclusions[setor] = new Set();
  const excludedKeys = state.setorCompExclusions[setor];
  // Limpa exclusões cujo colaborador não está mais no setor (ex.: muda filtro global)
  const memberKeys = new Set(members0.map(m => m.__key));
  for (const k of [...excludedKeys]) {
    if (!memberKeys.has(k)) excludedKeys.delete(k);
  }
  const isSimulating = excludedKeys.size > 0;

  // Ordena maior → menor pela métrica escolhida
  const members = members0.slice().sort((a,b) => (b[state.setorMetric]||0) - (a[state.setorMetric]||0));
  // Cálculos: KPIs sobre os INCLUÍDOS (filtra excluídos); totais "base" sobre todos (referência)
  const includedMembers = members.filter(m => !excludedKeys.has(m.__key));
  const valuesIncluded = includedMembers.map(m => m[state.setorMetric]||0);
  const stIncluded = stats(valuesIncluded);
  const totalIncluded = valuesIncluded.reduce((s,v) => s + v, 0);
  const valuesAll = members.map(m => m[state.setorMetric]||0);
  const totalAll = valuesAll.reduce((s,v) => s + v, 0);

  // === KPIs (5 cards: Colaboradores, Menor, Maior, Média, Total) ===
  const simSub = (orig, cur) => isSimulating
    ? `<div class="kpi-sub">orig: ${fmtBRL(orig)}</div>`
    : '';
  const stAll = stats(valuesAll);
  document.getElementById('setorCompStats').className = 'grid grid-4 grid-5 sim-stats';
  document.getElementById('setorCompStats').innerHTML = `
    <div class="kpi${isSimulating?' simulated':''}">
      <div class="kpi-label">Colaboradores</div>
      <div class="kpi-value">${stIncluded.n}</div>
      ${isSimulating ? `<div class="kpi-sub">orig: ${stAll.n}</div>` : ''}
    </div>
    <div class="kpi${isSimulating?' simulated':''}">
      <div class="kpi-label">Menor (piso)</div>
      <div class="kpi-value" style="color:var(--warn);">${fmtBRL(stIncluded.min)}</div>
      ${isSimulating ? simSub(stAll.min, stIncluded.min) : ''}
    </div>
    <div class="kpi${isSimulating?' simulated':''}">
      <div class="kpi-label">Maior (teto)</div>
      <div class="kpi-value" style="color:var(--success);">${fmtBRL(stIncluded.max)}</div>
      ${isSimulating ? simSub(stAll.max, stIncluded.max) : ''}
    </div>
    <div class="kpi${isSimulating?' simulated':''}">
      <div class="kpi-label">Média</div>
      <div class="kpi-value">${fmtBRL(stIncluded.avg)}</div>
      ${isSimulating ? simSub(stAll.avg, stIncluded.avg) : ''}
    </div>
    <div class="kpi${isSimulating?' simulated':''}">
      <div class="kpi-label">Total do Setor</div>
      <div class="kpi-value">${fmtBRL(totalIncluded)}</div>
      ${isSimulating ? simSub(totalAll, totalIncluded) : ''}
    </div>
  `;

  // === Banner de simulação ===
  const banner = document.getElementById('setorCompSimBanner');
  if (isSimulating) {
    banner.innerHTML = `
      <div class="sim-banner">
        <span class="sim-banner-label">
          <span class="sim-banner-icon">⚠</span>
          <strong>Simulação ativa:</strong> ${excludedKeys.size} colaborador${excludedKeys.size===1?'':'es'} excluído${excludedKeys.size===1?'':'s'} do cálculo. Esta visualização não altera a planilha.
        </span>
        <button class="sim-restore-btn" id="setorCompRestoreBtn" type="button">↻ Restaurar todos</button>
      </div>
    `;
  } else {
    banner.innerHTML = '';
  }

  // === Barras com botão de exclusão ===
  document.getElementById('setorCompChart').innerHTML = buildSetorBars(members, excludedKeys);
}

/* Renderiza barras da Comparação por Setor com botão de exclusão por linha.
   Versão especializada de buildTwoLineBars que entende excludedKeys e marca rows. */
function buildSetorBars(members, excludedKeys) {
  if (!members.length) return '<p style="color:var(--text-muted);">Nenhum colaborador nesse recorte.</p>';
  // Pra escala da barra, usa o MAIOR valor (independente de excluído ou não) — mantém estável visualmente
  const allVals = members.map(m => m[state.setorMetric]||0);
  const max = Math.max(...allVals);
  const rows = members.map(m => {
    const v = m[state.setorMetric]||0;
    const pct = max > 0 ? (v/max)*100 : 0;
    const excluded = excludedKeys.has(m.__key);
    return `<div class="bar-row has-exclude-btn ${excluded?'excluded':''}" data-key="${escapeHtml(m.__key)}">
      <div class="bar-label" title="${escapeHtml(m.nome)} — ${escapeHtml(m.cargo)}">
        <span class="bar-label-name">${escapeHtml(m.nome)}</span>
        <span class="bar-label-role">${escapeHtml(m.cargo)}</span>
      </div>
      <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
      <div class="bar-value">${fmtBRL(v)}</div>
      <button type="button" class="exclude-btn" title="${excluded?'Restaurar à simulação':'Excluir da simulação'}">${excluded?'↻':'✕'}</button>
    </div>`;
  }).join('');
  return `<div class="bar-list-twoline">${rows}</div>`;
}

/* Click handlers do chart e do banner (delegação) */
document.getElementById('setorCompChart').addEventListener('click', (ev) => {
  const btn = ev.target.closest('.exclude-btn');
  if (!btn) return;
  const row = btn.closest('.bar-row');
  const key = row?.dataset.key;
  if (!key) return;
  const sel = document.getElementById('setorCompSel');
  const setor = sel.value;
  if (!state.setorCompExclusions[setor]) state.setorCompExclusions[setor] = new Set();
  const set = state.setorCompExclusions[setor];
  if (set.has(key)) set.delete(key); else set.add(key);
  renderSetorComparison();
});
document.getElementById('setorCompSimBanner').addEventListener('click', (ev) => {
  if (ev.target.closest('#setorCompRestoreBtn')) {
    const setor = document.getElementById('setorCompSel').value;
    if (state.setorCompExclusions[setor]) state.setorCompExclusions[setor].clear();
    renderSetorComparison();
  }
});

/* Variante de buildBars com label em 2 linhas (nome + cargo) — usada na Comparação por Setor */
function buildTwoLineBars(entries, fmt, opts={}) {
  if (!entries.length) return '<p style="color:var(--text-muted);">Nenhum colaborador nesse recorte.</p>';
  const vals = entries.map(e => e.value);
  const max = Math.max(...vals);
  const positives = vals.filter(v => v > 0);
  const min = positives.length ? Math.min(...positives) : 0;
  const rows = entries.map(({name, role, value}) => {
    const pct = max > 0 ? (value/max)*100 : 0;
    let cls = '';
    if (opts.highlight) {
      if (value === max && vals.filter(v => v === max).length === 1) cls = 'highlight-max';
      else if (value === min && vals.filter(v => v === min).length === 1 && entries.length > 1) cls = 'highlight-min';
    }
    return `<div class="bar-row">
      <div class="bar-label" title="${escapeHtml(name)} — ${escapeHtml(role)}">
        <span class="bar-label-name">${escapeHtml(name)}</span>
        <span class="bar-label-role">${escapeHtml(role)}</span>
      </div>
      <div class="bar-track"><div class="bar-fill ${cls}" style="width:${pct}%"></div></div>
      <div class="bar-value ${cls}">${fmt(value)}</div>
    </div>`;
  }).join('');
  return `<div class="bar-list-twoline">${rows}</div>`;
}

function buildBars(entries, fmt, opts={}) {
  if (!entries.length) return '<p style="color:var(--text-muted);">Nenhum colaborador nesse recorte.</p>';
  const vals = entries.map(e=>e[1]);
  const max = Math.max(...vals);
  const min = Math.min(...vals.filter(v=>v>0));
  return entries.map(([name,val])=>{
    const pct = max > 0 ? (val/max)*100 : 0;
    let cls = '';
    if (opts.highlight) {
      if (val === max && vals.filter(v=>v===max).length===1) cls = 'highlight-max';
      else if (val === min && vals.filter(v=>v===min).length===1 && entries.length>1) cls = 'highlight-min';
    }
    return `<div class="bar-row">
      <div class="bar-label" title="${escapeHtml(name)}">${escapeHtml(name)}</div>
      <div class="bar-track"><div class="bar-fill ${cls}" style="width:${pct}%"></div></div>
      <div class="bar-value ${cls}">${fmt(val)}</div>
    </div>`;
  }).join('');
}

/* ========================================================
   INDIVIDUAL vs AVG
   ======================================================== */
document.querySelectorAll('#indToggle button').forEach(b=>{
  b.addEventListener('click', ()=>{
    document.querySelectorAll('#indToggle button').forEach(x=>x.classList.remove('active'));
    b.classList.add('active');
    state.indMetric = b.dataset.metric;
    renderIndividual();
  });
});
document.getElementById('indEmployee').addEventListener('change', renderIndividual);

function renderIndividual() {
  const emp = currentEmployees();
  if (!emp.length) return;
  const sel = document.getElementById('indEmployee');
  const prevVal = sel.value;
  const opts = emp.slice().sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'))
    .map(e=>`<option value="${escapeHtml(e.__key)}">${escapeHtml(e.nome)} — ${escapeHtml(e.cargo)}</option>`).join('');
  sel.innerHTML = opts;
  if ([...sel.options].some(o=>o.value===prevVal)) sel.value = prevVal;

  const person = emp.find(e=>e.__key === sel.value);
  if (!person) return;

  const peers = emp.filter(e=>e.cargo === person.cargo);
  const peerVals = peers.map(p=>p[state.indMetric]);
  const avg = peerVals.reduce((a,b)=>a+b,0) / peerVals.length;
  const personVal = person[state.indMetric];
  const dev = avg > 0 ? (personVal - avg) / avg : 0;

  let status = 'Na média';
  let cls = 'dev-flat';
  if (Math.abs(dev) < 0.02) { status = 'Na média'; cls = 'dev-flat'; }
  else if (dev > 0) { status = 'Acima da média'; cls = 'dev-above'; }
  else { status = 'Abaixo da média'; cls = 'dev-below'; }

  const maxVal = Math.max(personVal, avg);
  const personW = maxVal > 0 ? (personVal/maxVal)*100 : 0;
  const avgW = maxVal > 0 ? (avg/maxVal)*100 : 0;

  document.getElementById('indContent').innerHTML = `
    <div class="grid grid-2">
      <div>
        <div class="comparison-bars">
          <div class="comp-row">
            <div class="comp-label"><span>${escapeHtml(person.nome)}</span><span>${fmtBRL(personVal)}</span></div>
            <div class="comp-bar"><div class="comp-fill ind" style="width:${personW}%">${escapeHtml(person.nome.split(' ')[0])}</div></div>
          </div>
          <div class="comp-row">
            <div class="comp-label"><span>Média da função (${peers.length} colaboradores)</span><span>${fmtBRL(avg)}</span></div>
            <div class="comp-bar"><div class="comp-fill avg" style="width:${avgW}%">Média</div></div>
          </div>
        </div>
      </div>
      <div>
        <div class="deviation-box">
          <div class="deviation-value ${cls}">${dev > 0 ? '+' : ''}${fmtPct(dev)}</div>
          <div class="deviation-label">${status} — função ${escapeHtml(person.cargo)}</div>
        </div>
        <div style="margin-top:14px;font-size:12px;color:var(--text-muted);">
          <strong>Unidade:</strong> ${escapeHtml(person.unidade || '(Sem Unidade)')}<br>
          <strong>Código:</strong> ${escapeHtml(person.codigo)}<br>
          <strong>Salário base:</strong> ${fmtBRL(person.salarioBase)}<br>
          <strong>Comissão/Prêmio:</strong> ${fmtBRL(person.comissaoPremio)}<br>
          <strong>Bonificação:</strong> ${fmtBRL(person.bonificacao)}<br>
          <strong>VA:</strong> ${fmtBRL(person.va)}
        </div>
      </div>
    </div>
  `;
}

/* ========================================================
   EVOLUÇÃO TEMPORAL (fixa 3)
   ======================================================== */
document.getElementById('evoEmployee').addEventListener('change', renderEvolution);
document.getElementById('evoMassaToggle').addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-metric]');
  if (!b) return;
  state.evoMassaMetric = b.dataset.metric;
  renderEvolution();
});
function renderEvolution() {
  // Janela fixa de 12 meses ancorada no período selecionado
  const windowFiles = filesInWindow12();

  // 1) Sempre populamos o dropdown a partir de QUALQUER colaborador presente
  //    em pelo menos 1 mês da janela (com filtros globais aplicados).
  const counts = new Map();
  const namesMap = new Map();
  windowFiles.forEach(f => {
    applyFilters(f.employees).forEach(e => {
      counts.set(e.__key, (counts.get(e.__key)||0)+1);
      namesMap.set(e.__key, `${e.nome} — ${e.cargo}`);
    });
  });
  const eligible = [...counts.keys()].sort((a,b)=>namesMap.get(a).localeCompare(namesMap.get(b),'pt-BR'));
  const sel = document.getElementById('evoEmployee');
  const prev = sel.value;
  sel.innerHTML = eligible.map(k=>`<option value="${escapeHtml(k)}">${escapeHtml(namesMap.get(k))}</option>`).join('');
  if (eligible.includes(prev)) sel.value = prev;

  // 2) Total Líquido ou Bruto c/ VA + Headcount (eixo duplo)
  // Sincroniza o toggle com o estado atual
  document.querySelectorAll('#evoMassaToggle button').forEach(b => {
    b.classList.toggle('active', b.dataset.metric === state.evoMassaMetric);
  });

  if (windowFiles.length < 2) {
    document.getElementById('evoMassaKpis').style.display = 'none';
    document.getElementById('evoMassa').innerHTML = `<p style="color:var(--text-muted);font-size:13px;">Carregue pelo menos 2 meses dentro da janela de 12 meses para habilitar a evolução temporal.</p>`;
  } else {
    const isLiquido = state.evoMassaMetric === 'liquido';
    const metricKey   = isLiquido ? 'liquido'          : 'bruto';
    const metricLabel = isLiquido ? 'Total Líquido c/ VA' : 'Total Bruto c/ VA';
    const metricTitle = `${metricLabel} e Headcount — últimos 12 meses`;

    // Atualiza título do card e botão ativo do toggle
    document.getElementById('evoMassaTitle').textContent = metricTitle;

    const pts = windowFiles.map(f => {
      const a = aggregate(applyFilters(f.employees));
      return { label: shortLabel(f), bruto: a.bruto, liquido: a.liquido, headcount: a.headcount };
    });

    // KPIs de média
    const avgMetric    = pts.reduce((s, p) => s + p[metricKey], 0) / pts.length;
    const avgHeadcount = pts.reduce((s, p) => s + p.headcount,  0) / pts.length;
    const avgCustoPC   = avgHeadcount > 0 ? avgMetric / avgHeadcount : 0;
    const kpisEl = document.getElementById('evoMassaKpis');
    kpisEl.style.display = '';
    kpisEl.innerHTML = `
      <div class="kpi">
        <div class="kpi-label">Headcount Médio (${pts.length} meses)</div>
        <div class="kpi-value">${fmtInt(Math.round(avgHeadcount))}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">${metricLabel} Médio (${pts.length} meses)</div>
        <div class="kpi-value">${fmtBRL(avgMetric)}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Custo Médio por Colaborador</div>
        <div class="kpi-value">${fmtBRL(avgCustoPC)}</div>
      </div>
    `;

    document.getElementById('evoMassa').innerHTML = comboBarLineChart(pts,
      { key: metricKey,   label: metricLabel,  color: '#1e3a5f', fmt: fmtBRLNoSymbol, fmtAxis: fmtBRL },
      { key: 'headcount', label: 'Headcount',  color: '#dd6b20', fmt: fmtInt,         fmtAxis: fmtInt }
    );
  }

  // 3) Sem colaborador disponível na janela
  if (!eligible.length) {
    document.getElementById('evoChart').innerHTML = `<p style="color:var(--text-muted);font-size:13px;">Nenhum colaborador encontrado na janela atual (verifique o período selecionado e os filtros aplicados).</p>`;
    renderEvoDetailTable(windowFiles, null);
    return;
  }

  const k = sel.value;

  // 4) Gráfico de Evolução Individual — exige 2+ meses para fazer sentido
  if (windowFiles.length < 2) {
    document.getElementById('evoChart').innerHTML = `<p style="color:var(--text-muted);font-size:13px;">Carregue ao menos 2 folhas dentro da janela de 12 meses para habilitar o gráfico de evolução individual. O detalhamento mensal abaixo já mostra os dados disponíveis.</p>`;
  } else {
    const series = windowFiles.map(f => {
      const person = f.employees.find(e => e.__key === k);
      return { label: shortLabel(f), bruto: person?.totalBruto || null, liquido: person?.totalLiquido || null };
    });
    document.getElementById('evoChart').innerHTML = lineChart(series, ['bruto','liquido'], ['Bruto','Líquido'], {
      showLabels: true,        // valores impressos diretamente nos pontos
      hideAxisTicks: true,     // oculta números do eixo Y
      labelFmt: fmtBRLNoSymbol // rótulos sem o prefixo "R$" pra economizar espaço
    });
  }

  // 5) Detalhamento Mensal — funciona mesmo com 1 mês (mostra a única linha)
  renderEvoDetailTable(windowFiles, k);
}

// Definição das colunas do Detalhamento Mensal (ordem fixa).
// label pode ser função (recebe {commissioned}) — usado para alternar Venda/Salário.
const EVO_DETAIL_COLS = [
  { key: 'salarioBase',    label: ({commissioned}) => commissioned ? 'Venda' : 'Salário', fmt: 'brl' },
  { key: 'holeriteBruto',  label: 'Holerite Bruto',                                       fmt: 'brl' },
  { key: 'holeriteLiquido',label: 'Holerite Líquido',                                     fmt: 'brl' },
  { key: 'valeMedico',     label: 'Vale | Unimed | Santa Casa',                                fmt: 'brl' },
  { key: 'bonificacao',    label: 'Bonificação',                                          fmt: 'brl' },
  { key: 'markup',         label: 'Markup',                                               fmt: 'pct' },
  { key: 'comissaoPremio', label: 'Comissão / Prêmio',                                    fmt: 'brl' },
  { key: 'totalBruto',     label: 'Total Bruto c/ Bonificação',                           fmt: 'brl' },
  { key: 'totalLiquido',   label: 'Total Líquido c/ VA',                                  fmt: 'brl' }
];

// Cache para o export usar os mesmos dados renderizados
let _evoDetailLastRender = null;

function colLabel(col, ctx) {
  return typeof col.label === 'function' ? col.label(ctx) : col.label;
}

function renderEvoDetailTable(windowFiles, selKey) {
  const thead = document.querySelector('#evoDetailTable thead tr');
  const tbody = document.querySelector('#evoDetailTable tbody');
  const tfoot = document.querySelector('#evoDetailTable tfoot');
  const pills = document.getElementById('evoDetailColPills');
  if (!thead || !tbody || !tfoot || !pills) return;

  windowFiles = Array.isArray(windowFiles) ? windowFiles : [];

  // Descobre o cargo do colaborador selecionado (usa a ocorrência mais recente na janela)
  let personRole = '';
  let personDisplayName = '';
  if (selKey) {
    for (let i = windowFiles.length - 1; i >= 0; i--) {
      const p = (windowFiles[i].employees || []).find(e => e.__key === selKey);
      if (p) { personRole = p.cargo; personDisplayName = `${p.nome} — ${p.cargo}`; break; }
    }
  }
  const commissioned = isCommissionedRole(personRole);
  const ctx = { commissioned };

  // 1) Pílulas de colunas — sempre renderiza, mesmo sem dados
  pills.innerHTML = '<span class="col-pills-label">Colunas:</span>' +
    EVO_DETAIL_COLS.map(col => {
      const active = !!state.evoDetailCols[col.key];
      return `<span class="col-pill${active?' active':''}" data-col="${col.key}">${escapeHtml(colLabel(col, ctx))}</span>`;
    }).join('');

  // 2) Cabeçalho dinâmico (Período + colunas visíveis) — sempre renderiza
  const visibleCols = EVO_DETAIL_COLS.filter(c => state.evoDetailCols[c.key]);
  thead.innerHTML = '<th>Período</th>' +
    visibleCols.map(c => `<th>${escapeHtml(colLabel(c, ctx))}</th>`).join('');

  // Se não há janela ou colaborador, mostra placeholder e zera cache de export
  if (!windowFiles.length || !selKey) {
    const msg = !windowFiles.length
      ? 'Carregue ao menos 2 meses dentro da janela de 12 meses para visualizar o detalhamento.'
      : 'Selecione um colaborador no filtro acima para ver o detalhamento mensal.';
    tbody.innerHTML = `<tr><td colspan="${1+visibleCols.length}" style="color:var(--text-muted);font-size:13px;text-align:center;padding:18px;">${msg}</td></tr>`;
    tfoot.innerHTML = '';
    _evoDetailLastRender = null;
    return;
  }

  // 3) Helpers de formatação
  const dashCell = '<td style="color:var(--text-muted);">—</td>';
  const fmtCell = (col, v) => {
    if (v == null || !v) return dashCell;
    if (col.fmt === 'pct') return `<td>${Number(v).toFixed(2).replace('.',',')}%</td>`;
    return `<td>${fmtBRL(v)}</td>`;
  };

  // 4) Corpo + dados para export
  const exportRows = []; // matriz [Período, ...cols]
  const rowsHtml = [];
  const brutoVals = [];
  const liquidoVals = [];

  windowFiles.forEach(f => {
    const person = (f.employees || []).find(e => e.__key === selKey);
    if (!person) {
      rowsHtml.push(`<tr><td>${shortLabel(f)}</td>${visibleCols.map(()=>dashCell).join('')}</tr>`);
      exportRows.push([shortLabel(f), ...visibleCols.map(()=>'')]);
      return;
    }
    brutoVals.push(Number(person.totalBruto) || 0);
    liquidoVals.push(Number(person.totalLiquido) || 0);
    rowsHtml.push(`<tr><td>${shortLabel(f)}</td>${visibleCols.map(c => fmtCell(c, person[c.key])).join('')}</tr>`);
    exportRows.push([
      shortLabel(f),
      ...visibleCols.map(c => {
        const v = person[c.key];
        return (v == null || !v) ? '' : (c.fmt === 'pct' ? Number(v) / 100 : Number(v));
      })
    ]);
  });

  tbody.innerHTML = rowsHtml.join('') || `<tr><td colspan="${1+visibleCols.length}" style="color:var(--text-muted);font-size:13px;">Sem dados do colaborador na janela.</td></tr>`;

  // 5) Rodapé com médias — alinhadas às colunas visíveis (totalBruto / totalLiquido)
  const avg = arr => arr.length ? arr.reduce((a,b)=>a+b,0) / arr.length : null;
  const mediaBruto = avg(brutoVals);
  const mediaLiquido = avg(liquidoVals);
  const showMediaBruto = !!state.evoDetailCols.totalBruto;
  const showMediaLiquido = !!state.evoDetailCols.totalLiquido;

  if (!showMediaBruto && !showMediaLiquido) {
    tfoot.innerHTML = '';
  } else {
    // Encontra os índices de totalBruto / totalLiquido dentro de visibleCols
    const idxBruto = visibleCols.findIndex(c => c.key === 'totalBruto');
    const idxLiquido = visibleCols.findIndex(c => c.key === 'totalLiquido');
    // Monta as células do footer alinhando com as colunas visíveis
    const lastIdx = Math.max(showMediaBruto ? idxBruto : -1, showMediaLiquido ? idxLiquido : -1);
    // colunas antes da primeira média viram 1 célula com colspan (rótulo)
    const firstIdx = [showMediaBruto ? idxBruto : Infinity, showMediaLiquido ? idxLiquido : Infinity].reduce((a,b)=>Math.min(a,b));
    const labelColspan = 1 /*Período*/ + firstIdx; // Período + colunas antes da primeira média
    const cells = [];
    cells.push(`<td colspan="${labelColspan}" style="text-align:right;">Média no período (${brutoVals.length} ${brutoVals.length===1?'mês':'meses'})</td>`);
    for (let i = firstIdx; i < visibleCols.length; i++) {
      if (i === idxBruto && showMediaBruto) {
        cells.push(`<td style="color:var(--primary);">${mediaBruto==null?'—':fmtBRL(mediaBruto)}</td>`);
      } else if (i === idxLiquido && showMediaLiquido) {
        cells.push(`<td style="color:var(--primary);">${mediaLiquido==null?'—':fmtBRL(mediaLiquido)}</td>`);
      } else {
        cells.push('<td></td>');
      }
    }
    tfoot.innerHTML = `<tr style="background:#f7fafc;font-weight:600;">${cells.join('')}</tr>`;
  }

  // 6) Cache para o export
  _evoDetailLastRender = {
    person: personDisplayName || '(sem dados)',
    period: windowFiles.length ? `${shortLabel(windowFiles[0])} a ${shortLabel(windowFiles[windowFiles.length-1])}` : '',
    headers: ['Período', ...visibleCols.map(c => colLabel(c, ctx))],
    formats: ['text', ...visibleCols.map(c => c.fmt)],
    rows: exportRows,
    mediaBruto, mediaLiquido,
    showMediaBruto, showMediaLiquido,
    visibleColKeys: visibleCols.map(c => c.key)
  };
}

/* ---------- Toggle das pílulas de coluna ---------- */
document.getElementById('evoDetailColPills').addEventListener('click', (ev) => {
  const pill = ev.target.closest('.col-pill');
  if (!pill) return;
  const key = pill.dataset.col;
  if (!key) return;
  // Não permite desligar todas as colunas — sempre manter pelo menos 1 visível
  const turningOff = !!state.evoDetailCols[key];
  if (turningOff) {
    const visibleCount = Object.values(state.evoDetailCols).filter(Boolean).length;
    if (visibleCount <= 1) return;
  }
  state.evoDetailCols[key] = !state.evoDetailCols[key];
  renderEvolution();
});

/* ---------- Export do Detalhamento Mensal para Excel ---------- */
document.getElementById('evoDetailExportBtn').addEventListener('click', () => {
  const data = _evoDetailLastRender;
  if (!data || !data.rows.length) {
    alert('Não há dados para exportar. Selecione um colaborador e carregue ao menos 2 folhas dentro da janela de 12 meses.');
    return;
  }
  const aoa = [];
  aoa.push(['Detalhamento Mensal — Colaborador Selecionado']);
  aoa.push(['Colaborador:', data.person]);
  aoa.push(['Período:', data.period]);
  aoa.push([]); // linha em branco
  aoa.push(data.headers);
  data.rows.forEach(r => aoa.push(r));
  // Linha de média (apenas para totalBruto / totalLiquido se visíveis)
  const mediaRow = new Array(data.headers.length).fill('');
  mediaRow[0] = `Média no período (${data.rows.length} ${data.rows.length===1?'mês':'meses'})`;
  const idxBrutoExp = data.visibleColKeys.indexOf('totalBruto');
  const idxLiquidoExp = data.visibleColKeys.indexOf('totalLiquido');
  if (data.showMediaBruto && idxBrutoExp >= 0 && data.mediaBruto != null) {
    mediaRow[1 + idxBrutoExp] = data.mediaBruto;
  }
  if (data.showMediaLiquido && idxLiquidoExp >= 0 && data.mediaLiquido != null) {
    mediaRow[1 + idxLiquidoExp] = data.mediaLiquido;
  }
  aoa.push(mediaRow);

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Aplicar formatação numérica (BRL / %) nas células de dados
  const startRow = 5; // linha 5 (1-indexed) — após headers (cabeçalhos na linha 5)
  const dataStartRow = 6; // primeira linha de dados
  const totalDataRows = data.rows.length + 1; // +1 para a linha de média
  for (let r = dataStartRow; r < dataStartRow + totalDataRows; r++) {
    for (let c = 1; c < data.headers.length; c++) {
      const fmt = data.formats[c];
      const cellRef = XLSX.utils.encode_cell({ r: r - 1, c });
      const cell = ws[cellRef];
      if (!cell || cell.v === '' || cell.v == null) continue;
      if (fmt === 'brl') cell.z = 'R$ #,##0.00';
      else if (fmt === 'pct') cell.z = '0.00%';
    }
  }
  // Largura das colunas
  ws['!cols'] = data.headers.map((h, i) => ({ wch: i === 0 ? 12 : Math.max(14, String(h).length + 2) }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Detalhamento');

  // Filename: Detalhamento_<NomePrimeiroSobrenome>_<periodo>.xlsx
  const safeName = (data.person || 'colaborador').split(' — ')[0].replace(/[^\p{L}\p{N}]+/gu,'_').slice(0, 40);
  const safePeriod = (data.period || '').replace(/\//g,'-').replace(/\s/g,'');
  XLSX.writeFile(wb, `Detalhamento_${safeName}_${safePeriod}.xlsx`);
});

/* ========================================================
   MASSA SALARIAL
   ======================================================== */
function renderMassa() {
  const curEmp = currentEmployees();
  const prevEmp = previousFile() ? applyFilters(previousFile().employees) : null;
  const cur = aggregate(curEmp);
  const prev = prevEmp ? aggregate(prevEmp) : null;

  const cards = [
    { label:'1. Folha Bruta Total', val: fmtBRL(cur.bruto), prevK:'bruto' },
    { label:'2. Folha Líquida Total', val: fmtBRL(cur.liquido), prevK:'liquido' },
    { label:'3. Headcount Ativo', val: fmtInt(cur.headcount), prevK:'headcount' },
    { label:'4. Custo Médio / Colaborador', val: fmtBRL(cur.custoMedio), prevK:'custoMedio' },
    { label:'5. % Descontos sobre Bruto', val: fmtPct(cur.descontosPct), prevK:'descontosPct', isPct:true }
  ];
  document.getElementById('massaKpis').innerHTML = cards.map(k => `
    <div class="kpi">
      <div class="kpi-label">${k.label}</div>
      <div class="kpi-value">${k.val}</div>
      ${deltaBlock(cur[k.prevK], prev?.[k.prevK], k.isPct)}
    </div>
  `).join('');

  // Composição (stacked bar)
  const descontos = cur.holeriteBruto - cur.holeriteLiquido;
  const benef = cur.bruto - cur.holeriteBruto; // aproximação: VA, bonif adicionais
  const total = cur.bruto;
  const pDesc = total>0 ? descontos/total*100 : 0;
  const pLiq  = total>0 ? cur.holeriteLiquido/total*100 : 0;
  const pBen  = total>0 ? benef/total*100 : 0;
  document.getElementById('massaComposicao').innerHTML = `
    <div style="margin-bottom:14px;">
      <div style="display:flex;height:34px;border-radius:6px;overflow:hidden;">
        <div style="width:${pLiq}%;background:var(--accent);display:flex;align-items:center;justify-content:center;color:white;font-size:11px;font-weight:600;">${pLiq>8?'Líq. '+fmtPct(pLiq/100):''}</div>
        <div style="width:${pDesc}%;background:var(--warn);display:flex;align-items:center;justify-content:center;color:white;font-size:11px;font-weight:600;">${pDesc>8?'Desc. '+fmtPct(pDesc/100):''}</div>
        <div style="width:${pBen}%;background:var(--success);display:flex;align-items:center;justify-content:center;color:white;font-size:11px;font-weight:600;">${pBen>8?'VA/Bônus '+fmtPct(pBen/100):''}</div>
      </div>
      <div style="display:flex;gap:20px;margin-top:10px;font-size:12px;">
        <span><span style="display:inline-block;width:10px;height:10px;background:var(--accent);border-radius:2px;margin-right:4px;"></span> Holerite Líquido: ${fmtBRL(cur.holeriteLiquido)} (${fmtPct(pLiq/100)})</span>
        <span><span style="display:inline-block;width:10px;height:10px;background:var(--warn);border-radius:2px;margin-right:4px;"></span> Descontos: ${fmtBRL(descontos)} (${fmtPct(pDesc/100)})</span>
        <span><span style="display:inline-block;width:10px;height:10px;background:var(--success);border-radius:2px;margin-right:4px;"></span> VA/Bonificação/Comissão: ${fmtBRL(benef)} (${fmtPct(pBen/100)})</span>
      </div>
    </div>
  `;
}

/* ========================================================
   EQUIDADE
   ======================================================== */
document.getElementById('eqThreshold').addEventListener('input', renderEquidade);
function renderEquidade() {
  const emp = currentEmployees();
  const threshold = parseFloat(document.getElementById('eqThreshold').value) || 1.20;
  const byRole = groupBy(emp, 'cargo');
  const rows = [];
  byRole.forEach((list, cargo) => {
    const vals = list.map(e=>e.totalBruto).filter(v=>v>0);
    if (vals.length < 2) return;
    const st = stats(vals);
    rows.push({ cargo, ...st });
  });
  rows.sort((a,b)=>b.ratio-a.ratio);
  const tbody = document.querySelector('#equidadeTable tbody');
  tbody.innerHTML = rows.map(r=>{
    const alertRatio = r.ratio >= threshold;
    const badge = alertRatio ? '<span class="badge badge-danger">Alerta</span>' : '<span class="badge badge-success">OK</span>';
    return `<tr>
      <td>${escapeHtml(r.cargo)}</td>
      <td class="num">${r.n}</td>
      <td class="num">${fmtBRL(r.min)}</td>
      <td class="num">${fmtBRL(r.max)}</td>
      <td class="num">${fmtBRL(r.avg)}</td>
      <td class="num">${fmtDecimal(r.ratio,2)}x</td>
      <td class="num">${fmtPct(r.cv)}</td>
      <td>${badge}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:20px;">Sem funções com 2+ colaboradores.</td></tr>';

  // Desvios individuais
  const devs = [];
  byRole.forEach((list, cargo) => {
    if (list.length < 2) return;
    const avg = list.reduce((a,e)=>a+e.totalBruto,0)/list.length;
    list.forEach(e => {
      if (avg > 0) devs.push({ nome:`${e.nome} (${cargo})`, dev:(e.totalBruto-avg)/avg });
    });
  });
  const above = devs.filter(d=>d.dev>0).sort((a,b)=>b.dev-a.dev).slice(0,15);
  const below = devs.filter(d=>d.dev<0).sort((a,b)=>a.dev-b.dev).slice(0,15);

  document.getElementById('equidadeAbove').innerHTML = devBars(above, '+');
  document.getElementById('equidadeBelow').innerHTML = devBars(below, '');
}
function devBars(list, prefix) {
  if (!list.length) return '<p style="color:var(--text-muted);font-size:12px;">—</p>';
  const max = Math.max(...list.map(d=>Math.abs(d.dev)));
  return list.map(d => {
    const pct = max > 0 ? (Math.abs(d.dev)/max)*100 : 0;
    const color = d.dev >= 0 ? 'var(--success)' : 'var(--danger)';
    return `<div class="bar-row">
      <div class="bar-label" title="${escapeHtml(d.nome)}">${escapeHtml(d.nome)}</div>
      <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${color}"></div></div>
      <div class="bar-value" style="color:${color}">${prefix}${fmtPct(d.dev)}</div>
    </div>`;
  }).join('');
}

/* ========================================================
   CUSTO
   ======================================================== */
document.querySelectorAll('#custoEvoMode button').forEach(b => {
  b.addEventListener('click', () => {
    document.querySelectorAll('#custoEvoMode button').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    renderCusto();
  });
});

function renderCusto() {
  const emp = currentEmployees();
  // Por unidade (usa coluna U — campo unidade)
  const byUnit = new Map();
  emp.forEach(e => {
    const uni = e.unidade || '(Sem Unidade)';
    if (!byUnit.has(uni)) byUnit.set(uni, { bruto:0, var_:0, hc:0 });
    const o = byUnit.get(uni);
    o.bruto += e.totalBruto;
    o.var_ += (e.comissaoPremio||0) + (e.bonificacao||0);
    o.hc += 1;
  });
  const unitData = [...byUnit.entries()].sort((a,b)=>b[1].bruto-a[1].bruto);
  document.getElementById('custoUnit').innerHTML = barList(unitData.map(([u,o])=>[`${u} (${o.hc} pes.)`, o.bruto]), fmtBRL, {highlight:true});

  // Top cargos
  const byRole = new Map();
  emp.forEach(e => byRole.set(e.cargo, (byRole.get(e.cargo)||0) + e.totalBruto));
  const topRoles = [...byRole.entries()].sort((a,b)=>b[1]-a[1]).slice(0,10);
  document.getElementById('custoTopRoles').innerHTML = barList(topRoles, fmtBRL, {highlight:true});

  // Variável
  const varData = unitData.map(([u,o])=>[u, o.bruto>0 ? o.var_/o.bruto : 0]);
  varData.sort((a,b)=>b[1]-a[1]);
  document.getElementById('custoVariavel').innerHTML = barList(varData, v=>fmtPct(v,1));

  // [AJUSTE 4] Gráfico de Evolução Temporal por Unidade (janela de 12 meses)
  const windowFiles = filesInWindow12();
  const container = document.getElementById('custoEvoChart');
  if (!windowFiles.length) { container.innerHTML = '<p style="color:var(--text-muted);font-size:13px;">Sem dados para exibir.</p>'; return; }
  if (windowFiles.length < 2) {
    container.innerHTML = '<p style="color:var(--text-muted);font-size:13px;">Carregue pelo menos 2 meses dentro da janela de 12 meses para exibir a evolução.</p>';
    return;
  }
  const mode = document.querySelector('#custoEvoMode button.active').dataset.mode;

  if (mode === 'total') {
    const pts = windowFiles.map(f => {
      const list = applyFilters(f.employees);
      const bruto = list.reduce((s,e)=>s+(e.totalBruto||0), 0);
      return { label: shortLabel(f), bruto };
    });
    container.innerHTML = lineChart(pts, ['bruto'], ['Folha Bruta Total']);
  } else {
    // Top 5 unidades (definidas pelo mês atual)
    const topUnits = unitData.slice(0,5).map(([u])=>u);
    const keys = topUnits.map((_,i)=>'u'+i);
    const pts = windowFiles.map(f => {
      const list = applyFilters(f.employees);
      const unitMap = new Map();
      list.forEach(e => { const uni = e.unidade || '(Sem Unidade)'; unitMap.set(uni, (unitMap.get(uni)||0) + (e.totalBruto||0)); });
      const obj = { label: shortLabel(f) };
      topUnits.forEach((u,i)=> obj['u'+i] = unitMap.get(u) || 0);
      return obj;
    });
    container.innerHTML = lineChart(pts, keys, topUnits);
  }
}
function shortLabel(f) { return `${monthNames[f.month-1]}/${String(f.year).slice(-2)}`; }

/* ========================================================
   EVO INDICADORES
   ======================================================== */
function renderEvoInd() {
  // [AJUSTE 5] Janela de 12 meses
  const windowFiles = filesInWindow12();
  if (windowFiles.length < 2) {
    document.getElementById('evoMassaChart').innerHTML = '<p style="color:var(--text-muted);">Carregue ao menos 2 folhas dentro da janela de 12 meses para habilitar gráficos de evolução.</p>';
    document.getElementById('evoHeadcountChart').innerHTML = '';
    document.querySelector('#evoTable tbody').innerHTML = '';
    return;
  }
  const agg = windowFiles.map(f => ({ ...aggregate(applyFilters(f.employees)), label: shortLabel(f), fullLabel: f.label }));
  document.getElementById('evoMassaChart').innerHTML = lineChart(agg, ['bruto','liquido'], ['Bruta','Líquida']);
  document.getElementById('evoHeadcountChart').innerHTML = lineChart(agg, ['headcount'], ['Headcount'], { valueFmt: fmtInt });

  // Tabela
  const tbody = document.querySelector('#evoTable tbody');
  tbody.innerHTML = agg.map((a,i)=>{
    const prev = i>0 ? agg[i-1] : null;
    const dHC = prev ? a.headcount - prev.headcount : null;
    const dBr = prev && prev.bruto > 0 ? (a.bruto-prev.bruto)/prev.bruto : null;
    const dLq = prev && prev.liquido > 0 ? (a.liquido-prev.liquido)/prev.liquido : null;
    const arrow = v => v == null ? '—' : (v>0?'▲':(v<0?'▼':'●'));
    const color = v => v == null ? '' : (v>0?'var(--success)':(v<0?'var(--danger)':'var(--text-muted)'));
    return `<tr>
      <td><strong>${a.fullLabel}</strong></td>
      <td class="num">${fmtInt(a.headcount)}</td>
      <td class="num" style="color:${color(dHC)}">${dHC==null?'—':(dHC>0?'+':'')+dHC}</td>
      <td class="num">${fmtBRL(a.bruto)}</td>
      <td class="num" style="color:${color(dBr)}">${dBr==null?'—':(arrow(dBr)+' '+fmtPct(Math.abs(dBr)))}</td>
      <td class="num">${fmtBRL(a.liquido)}</td>
      <td class="num" style="color:${color(dLq)}">${dLq==null?'—':(arrow(dLq)+' '+fmtPct(Math.abs(dLq)))}</td>
    </tr>`;
  }).join('');
}

/* ========================================================
   ALERTAS
   ======================================================== */
document.getElementById('varThreshold').addEventListener('input', renderAlertas);
document.querySelectorAll('#alertToggle button').forEach(b => {
  b.addEventListener('click', () => {
    document.querySelectorAll('#alertToggle button').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    state.alertMetric = b.dataset.metric;
    renderAlertas();
  });
});
function renderAlertas() {
  const emp = currentEmployees();
  const threshold = (parseFloat(document.getElementById('varThreshold').value) || 20) / 100;
  const metric = state.alertMetric;            // [AJUSTE 3] respeita toggle Bruto/Líquido
  const metricLabel = metric === 'totalBruto' ? 'Total Bruto c/ VA' : 'Total Líquido c/ VA';
  const alerts = [];

  // Salário zerado / negativo / inconsistência
  emp.forEach(e => {
    const val = e[metric];
    if (val <= 0) {
      alerts.push({ lvl:'danger', title:`${metricLabel} zerado`, text:`${e.nome} (${e.cargo} / ${e.unidade || '(Sem Unidade)'}) — ${metricLabel} = ${fmtBRL(val)}` });
    } else if (e.totalLiquido < 0) {
      alerts.push({ lvl:'danger', title:'Líquido negativo', text:`${e.nome} (${e.cargo} / ${e.unidade || '(Sem Unidade)'}) — Total Líquido = ${fmtBRL(e.totalLiquido)}` });
    } else if (e.totalBruto < e.totalLiquido) {
      alerts.push({ lvl:'warn', title:'Bruto < Líquido (inconsistência)', text:`${e.nome} — Bruto ${fmtBRL(e.totalBruto)} vs Líquido ${fmtBRL(e.totalLiquido)}` });
    }
  });

  // Duplicados (mesma chave nome+código)
  const byKey = new Map();
  emp.forEach(e => {
    if (!byKey.has(e.__key)) byKey.set(e.__key, []);
    byKey.get(e.__key).push(e);
  });
  byKey.forEach((list) => {
    if (list.length > 1) {
      alerts.push({ lvl:'warn', title:'Colaborador duplicado', text:`${list[0].nome} aparece ${list.length}x (${list.map(l=>l.unidade || '(Sem Unidade)').join(', ')})` });
    }
  });

  // Variação brusca vs mês anterior — agora usa a métrica selecionada
  const prev = previousFile();
  if (prev) {
    const prevMap = new Map();
    applyFilters(prev.employees).forEach(e => prevMap.set(e.__key, e));
    emp.forEach(e => {
      const p = prevMap.get(e.__key);
      if (!p) return;
      const base = p[metric];
      const cur  = e[metric];
      if (!base || base <= 0) return;
      const delta = (cur - base) / base;
      if (Math.abs(delta) >= threshold) {
        alerts.push({
          lvl: Math.abs(delta) >= 0.5 ? 'danger' : 'warn',
          title: `Variação brusca (${metricLabel}): ${delta>0?'+':''}${fmtPct(delta)}`,
          text: `${e.nome} (${e.cargo} / ${e.unidade || '(Sem Unidade)'}) — ${fmtBRL(base)} → ${fmtBRL(cur)}`
        });
      }
    });
  }

  const container = document.getElementById('alertasList');
  if (!alerts.length) {
    container.innerHTML = `<div class="alert alert-success"><div class="alert-icon">✓</div><div class="alert-body"><div class="alert-title">Nenhuma anomalia detectada</div><div class="alert-text">Com os filtros aplicados e os dados do período ${currentFile()?.label}, nenhuma das regras configuradas disparou.</div></div></div>`;
    return;
  }
  // Ordena por severidade
  const order = {danger:0, warn:1, info:2};
  alerts.sort((a,b)=> (order[a.lvl]||9) - (order[b.lvl]||9));
  container.innerHTML = alerts.map(a => `
    <div class="alert alert-${a.lvl}">
      <div class="alert-icon">${a.lvl==='danger'?'⚠':a.lvl==='warn'?'!':'ℹ'}</div>
      <div class="alert-body">
        <div class="alert-title">${escapeHtml(a.title)}</div>
        <div class="alert-text">${escapeHtml(a.text)}</div>
      </div>
    </div>
  `).join('');
}

/* ========================================================
   LINE CHART SVG
   ======================================================== */
function lineChart(points, keys, labels, opts={}) {
  if (!points.length) return '<p style="color:var(--text-muted);">Sem dados.</p>';
  // Opt-ins (todos default false → comportamento legado preservado)
  const showLabels    = !!opts.showLabels;
  const hideAxisTicks = !!opts.hideAxisTicks;
  const valueFmt = opts.valueFmt || fmtBRL;
  const labelFmt = opts.labelFmt || valueFmt; // fmt usado nos rótulos in-chart (pode omitir R$ p/ ficar mais limpo)

  const W = 820;
  const H = opts.height || (showLabels ? 340 : 260);
  // Padding: mais respiro vertical quando há rótulos; lateral esquerda menor quando não há ticks de eixo
  const P = {
    l: hideAxisTicks ? 30 : 70,
    r: 20,
    t: showLabels ? 32 : 20,
    b: showLabels ? 40 : 34
  };
  const w = W - P.l - P.r, h = H - P.t - P.b;
  const colors = ['#1e3a5f','#4a90c2','#2f855a','#c05621','#805ad5','#d69e2e','#2b6cb0','#9b2c2c'];

  const allVals = [];
  points.forEach(p => keys.forEach(k => { if (typeof p[k]==='number' && !isNaN(p[k])) allVals.push(p[k]); }));
  if (!allVals.length) return '<p style="color:var(--text-muted);">Sem dados.</p>';
  // Escala com padding extra quando rótulos serão impressos (pra não vazarem do gráfico)
  const maxRaw = Math.max(...allVals);
  const minRaw = Math.min(0, Math.min(...allVals));
  const rngRaw = (maxRaw - minRaw) || 1;
  const padTopFactor = showLabels ? 0.12 : 0;
  const padBotFactor = showLabels ? 0.08 : 0;
  const maxV = maxRaw + rngRaw * padTopFactor;
  const minV = Math.max(0, minRaw - rngRaw * padBotFactor);
  const range = (maxV - minV) || 1;

  const x = i => P.l + (points.length <= 1 ? w/2 : (i*(w/(points.length-1))));
  const y = v => P.t + h - ((v - minV)/range) * h;

  // Grid: linhas horizontais sempre; tick numérico só se hideAxisTicks==false
  const yTicks = 4;
  let gridSvg = '';
  for (let i=0;i<=yTicks;i++) {
    const v = minV + (range*i/yTicks);
    const yy = y(v);
    gridSvg += `<line x1="${P.l}" x2="${W-P.r}" y1="${yy}" y2="${yy}" stroke="#edf2f7" stroke-width="1"/>`;
    if (!hideAxisTicks) {
      gridSvg += `<text x="${P.l-6}" y="${yy+4}" font-size="10" fill="#a0aec0" text-anchor="end">${escapeHtml(valueFmt(v))}</text>`;
    }
  }

  // X labels — quando o eixo Y está oculto, usa tom mais firme + peso 500 (alinha com gráfico de barras acima)
  const X_COLOR  = hideAxisTicks ? '#4a5568' : '#a0aec0';
  const X_WEIGHT = hideAxisTicks ? '500' : '400';
  let xLabels = '';
  points.forEach((p,i)=>{
    xLabels += `<text x="${x(i)}" y="${H-12}" font-size="10" font-weight="${X_WEIGHT}" fill="${X_COLOR}" text-anchor="middle">${escapeHtml(p.label)}</text>`;
  });

  // Séries: coleta todos os pontos primeiro, renderiza paths + dots, depois rótulos com
  // posicionamento DINÂMICO por ponto (evita sobreposição mesmo quando valores são próximos).
  let series = '';
  let labelsSvg = '';

  // allSeriesPts[ki][i] = [x, y, value] | null
  const allSeriesPts = keys.map((k) =>
    points.map((p, i) => p[k] == null || isNaN(p[k]) ? null : [x(i), y(p[k]), p[k]])
  );

  // Paths + dots
  keys.forEach((k, ki) => {
    const col = colors[ki % colors.length];
    const pts = allSeriesPts[ki];
    let d = '';
    pts.forEach(pt => { if (pt) d += (d === '' ? 'M' : 'L') + pt[0] + ',' + pt[1] + ' '; });
    if (d) series += `<path d="${d.trim()}" fill="none" stroke="${col}" stroke-width="2.5" stroke-linejoin="round"/>`;
    pts.forEach((pt, i) => {
      if (pt == null) return;
      series += `<circle cx="${pt[0]}" cy="${pt[1]}" r="4" fill="${col}"><title>${escapeHtml(labels[ki])}: ${valueFmt(pt[2])} (${escapeHtml(points[i].label)})</title></circle>`;
    });
  });

  // Rótulos com posicionamento dinâmico por ponto
  if (showLabels) {
    const BASE_ABOVE   = 10;  // distância padrão acima do dot  (px)
    const BASE_BELOW   = 16;  // distância padrão abaixo do dot (px)
    const MIN_GAP      = 26;  // gap mínimo garantido entre baselines de rótulos adjacentes (px)

    points.forEach((p, i) => {
      // Reúne as séries visíveis neste ponto, ordenadas de cima para baixo (y crescente = mais alto na tela)
      const visible = keys.map((k, ki) => {
        const pt = allSeriesPts[ki][i];
        return pt ? { ki, px: pt[0], py: pt[1], v: pt[2] } : null;
      }).filter(Boolean).sort((a, b) => a.py - b.py);

      if (!visible.length) return;

      if (visible.length === 1) {
        // Única série visível: label acima, ou abaixo se estiver muito perto do topo
        const item = visible[0];
        const col  = colors[item.ki % colors.length];
        const off  = (item.py - P.t) < 18 ? BASE_BELOW : -BASE_ABOVE;
        labelsSvg += `<text x="${item.px}" y="${item.py + off}" font-size="10" font-weight="600" fill="${col}" text-anchor="middle" stroke="#fff" stroke-width="3" paint-order="stroke">${escapeHtml(labelFmt(item.v))}</text>`;
        return;
      }

      // Múltiplas séries: a mais ALTA (menor y) recebe rótulo acima; a mais BAIXA, abaixo.
      // Se estiverem próximas, os offsets são ampliados simetricamente para garantir MIN_GAP.
      const top = visible[0];
      const bot = visible[visible.length - 1];
      const dotGap = bot.py - top.py;                           // distância em px entre os dois dots
      const naturalGap = dotGap + BASE_ABOVE + BASE_BELOW;     // gap natural entre baselines
      const extra = Math.max(0, MIN_GAP - naturalGap);         // quanto falta para atingir MIN_GAP
      const aboveOff = BASE_ABOVE + Math.ceil(extra / 2);
      const belowOff = BASE_BELOW + Math.floor(extra / 2);

      visible.forEach((item, rank) => {
        const col = colors[item.ki % colors.length];
        // Top → acima; bottom → abaixo; intermediários → alternam
        let labelY;
        if (rank === 0)                       labelY = item.py - aboveOff;
        else if (rank === visible.length - 1) labelY = item.py + belowOff;
        else                                  labelY = item.py + (rank % 2 === 0 ? -aboveOff : belowOff);
        // Mantém dentro da área do gráfico
        labelY = Math.max(P.t + 8, Math.min(P.t + h + 4, labelY));
        labelsSvg += `<text x="${item.px}" y="${labelY}" font-size="10" font-weight="600" fill="${col}" text-anchor="middle" stroke="#fff" stroke-width="3" paint-order="stroke">${escapeHtml(labelFmt(item.v))}</text>`;
      });
    });
  }

  // Legend
  let legend = '';
  keys.forEach((k,ki)=>{
    const col = colors[ki%colors.length];
    legend += `<span style="display:inline-flex;align-items:center;gap:6px;margin-right:14px;font-size:12px;color:var(--text-light);"><span style="width:10px;height:10px;background:${col};border-radius:2px;"></span> ${escapeHtml(labels[ki])}</span>`;
  });

  return `<div>
    <div style="margin-bottom:6px;">${legend}</div>
    <svg viewBox="0 0 ${W} ${H}" class="svg-chart" preserveAspectRatio="xMidYMid meet">
      ${gridSvg}${series}${labelsSvg}${xLabels}
    </svg>
  </div>`;
}

/* Gráfico de linha com EIXO DUPLO + valores rotulados em cada ponto.
   Ideal pra plotar duas séries com escalas muito diferentes (ex.: R$ vs. Headcount).
   seriesA / seriesB: { key, label, color, fmt }

   Posicionamento dos rótulos: para cada ponto, o rótulo da série visualmente MAIS ALTA
   vai pra cima do dot, e o da MAIS BAIXA pra baixo do dot. Isso evita sobreposição
   independente de qual linha está acima em cada momento. */
function dualAxisLineChart(points, seriesA, seriesB) {
  if (!points.length) return '<p style="color:var(--text-muted);">Sem dados.</p>';
  const W = 820, H = 380, P = { l:90, r:90, t:36, b:38 };
  const w = W - P.l - P.r, h = H - P.t - P.b;
  const AXIS_TICK_COLOR = '#a0aec0'; // cinza claro p/ valores dos eixos (visual mais leve)

  function buildScale(key) {
    const vals = points.map(p => p[key]).filter(v => typeof v === 'number' && !isNaN(v));
    if (!vals.length) return null;
    const lo0 = Math.min(0, ...vals);
    const hi0 = Math.max(0.0001, ...vals);
    // Padding maior em cima e em baixo pra dar respiro pros rótulos
    const padTop = (hi0 - lo0) * 0.22 || 1;
    const padBot = (hi0 - lo0) * 0.10 || 1;
    const lo = Math.max(0, lo0 - padBot);
    const hi = hi0 + padTop;
    return { lo, hi, range: (hi-lo) || 1 };
  }
  const sA = buildScale(seriesA.key);
  const sB = buildScale(seriesB.key);
  if (!sA && !sB) return '<p style="color:var(--text-muted);">Sem dados.</p>';

  const x  = i => P.l + (points.length <= 1 ? w/2 : (i * (w/(points.length-1))));
  const yA = v => sA ? P.t + h - ((v - sA.lo)/sA.range) * h : null;
  const yB = v => sB ? P.t + h - ((v - sB.lo)/sB.range) * h : null;

  // Grid + ticks (5 linhas horizontais; eixo esquerdo = série A, direito = série B; cor cinza claro)
  const ticks = 4;
  let grid = '';
  for (let i=0; i<=ticks; i++) {
    const t = i/ticks;
    const yy = P.t + h - t*h;
    grid += `<line x1="${P.l}" x2="${W-P.r}" y1="${yy}" y2="${yy}" stroke="#edf2f7" stroke-width="1"/>`;
    if (sA) {
      const vA = sA.lo + sA.range * t;
      grid += `<text x="${P.l-10}" y="${yy+4}" font-size="11" font-weight="400" fill="${AXIS_TICK_COLOR}" text-anchor="end">${escapeHtml(seriesA.fmt(vA))}</text>`;
    }
    if (sB) {
      const vB = sB.lo + sB.range * t;
      grid += `<text x="${W-P.r+10}" y="${yy+4}" font-size="11" font-weight="400" fill="${AXIS_TICK_COLOR}" text-anchor="start">${escapeHtml(seriesB.fmt(vB))}</text>`;
    }
  }

  // X labels (também em cinza claro para leveza)
  let xLabels = '';
  points.forEach((p,i)=>{
    xLabels += `<text x="${x(i)}" y="${H-12}" font-size="11" fill="${AXIS_TICK_COLOR}" text-anchor="middle">${escapeHtml(p.label)}</text>`;
  });

  // Calcula posições de cada ponto pras 2 séries
  const ptsA = points.map((p,i) => {
    const v = p[seriesA.key];
    if (v == null || isNaN(v)) return null;
    return { i, x: x(i), y: yA(v), v };
  });
  const ptsB = points.map((p,i) => {
    const v = p[seriesB.key];
    if (v == null || isNaN(v)) return null;
    return { i, x: x(i), y: yB(v), v };
  });

  // Decide offset por ponto: a linha visualmente mais ALTA recebe rótulo ACIMA,
  // a mais BAIXA recebe rótulo ABAIXO. Se distância vertical é pequena, aumenta o gap.
  const VERT_GAP_MIN = 22;
  function offsetsFor(i) {
    const pA = ptsA[i];
    const pB = ptsB[i];
    if (!pA || !pB) return { offsetA: -16, offsetB: 22 };
    const dy = Math.abs(pA.y - pB.y);
    // Boost extra quando linhas estão próximas
    const extra = dy < 30 ? Math.max(0, 14 - dy/3) : 0;
    if (pA.y <= pB.y) {
      // A está mais alta no gráfico → rótulo de A acima, de B abaixo
      return { offsetA: -(16 + extra), offsetB: (22 + extra) };
    } else {
      return { offsetA: (22 + extra), offsetB: -(16 + extra) };
    }
  }

  // Helper que monta path + dots + labels para uma série
  function pathAndDots(pts, color) {
    let d = '';
    let dots = '';
    pts.forEach((pt) => {
      if (pt == null) return;
      d += (d === '' ? 'M' : 'L') + pt.x + ',' + pt.y + ' ';
    });
    const path = d ? `<path d="${d.trim()}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>` : '';
    pts.forEach((pt) => {
      if (pt == null) return;
      dots += `<circle cx="${pt.x}" cy="${pt.y}" r="4.5" fill="${color}" stroke="#fff" stroke-width="1.5"/>`;
    });
    return path + dots;
  }
  function valueLabels(pts, series, getOffset) {
    let s = '';
    pts.forEach((pt) => {
      if (pt == null) return;
      const off = getOffset(pt.i);
      const txt = series.fmt(pt.v);
      s += `<text x="${pt.x}" y="${pt.y + off}" font-size="11" font-weight="700" fill="${series.color}" text-anchor="middle" stroke="#fff" stroke-width="3" paint-order="stroke">${escapeHtml(txt)}</text>`;
    });
    return s;
  }

  const linesAndDots = pathAndDots(ptsA, seriesA.color) + pathAndDots(ptsB, seriesB.color);
  const labels =
      valueLabels(ptsA, seriesA, (i)=>offsetsFor(i).offsetA)
    + valueLabels(ptsB, seriesB, (i)=>offsetsFor(i).offsetB);

  // Legenda
  const legendItem = (s) => `<span style="display:inline-flex;align-items:center;gap:6px;margin-right:18px;font-size:12px;color:var(--text-light);"><span style="width:11px;height:11px;background:${s.color};border-radius:2px;"></span>${escapeHtml(s.label)}</span>`;

  return `<div>
    <div style="margin-bottom:8px;">${legendItem(seriesA)}${legendItem(seriesB)}</div>
    <svg viewBox="0 0 ${W} ${H}" class="svg-chart" preserveAspectRatio="xMidYMid meet">
      ${grid}${linesAndDots}${labels}${xLabels}
    </svg>
  </div>`;
}

/* Gráfico COMBINADO: barras (eixo esquerdo) + linha (eixo direito).
   Ideal pra séries com escalas muito diferentes onde uma é "estoque/volume" (barras)
   e a outra é "tendência/contagem" (linha).
   barSeries / lineSeries: { key, label, color, fmt, fmtAxis }
     fmt     → formatador para os rótulos in-chart (acima das barras / pontos)
     fmtAxis → formatador para os ticks do eixo Y */
function comboBarLineChart(points, barSeries, lineSeries) {
  if (!points.length) return '<p style="color:var(--text-muted);">Sem dados.</p>';
  const W = 820, H = 380, P = { l:90, r:90, t:36, b:38 };
  const w = W - P.l - P.r, h = H - P.t - P.b;

  function buildScale(key, fromZero=true, padTopFactor=0.15) {
    const vals = points.map(p => p[key]).filter(v => typeof v === 'number' && !isNaN(v));
    if (!vals.length) return null;
    const lo0 = fromZero ? 0 : Math.min(...vals);
    const hi0 = Math.max(0.0001, ...vals);
    const padTop = (hi0 - lo0) * padTopFactor || 1;
    return { lo: lo0, hi: hi0 + padTop, range: ((hi0 + padTop) - lo0) || 1 };
  }

  const sBar  = buildScale(barSeries.key,  true, 0.15);
  const sLine = buildScale(lineSeries.key, true, 0.18);
  if (!sBar || !sLine) return '<p style="color:var(--text-muted);">Sem dados.</p>';

  /*
   * ZONAS VERTICAIS EXCLUSIVAS — elimina sobreposição independente dos valores:
   *   Linha  → zona SUPERIOR: y ∈ [P.t  …  P.t + LINE_H]   (40% do h)
   *   Buffer → zona neutra  : 10% do h  (~30 px)
   *   Barras → zona INFERIOR: y ∈ [P.t + h - BAR_H … P.t + h]   (50% do h)
   *
   * Mesmo no pior caso (headcount flat e barras altas) cada série
   * fica contida na sua própria zona sem jamais tocar a outra.
   */
  const LINE_H = h * 0.40;   // altura reservada à linha (topo do gráfico)
  const BAR_H  = h * 0.50;   // altura reservada às barras (base do gráfico)
  // Garantia: topo da zona de barras = P.t + h - BAR_H = P.t + h*0.50
  //           base da zona da linha  = P.t + LINE_H    = P.t + h*0.40
  //           buffer garantido       = h*0.10 ≈ 30 px

  // yLine: mapeia [sLine.lo … sLine.hi] → [P.t + LINE_H … P.t]   (↑ valores maiores = y menor = mais alto)
  const yLine = v => (P.t + LINE_H) - ((v - sLine.lo) / sLine.range) * LINE_H;

  // yBar: mapeia [sBar.lo … sBar.hi]  → [P.t + h … P.t + h - BAR_H] (↑ valores maiores = y menor = mais alto)
  const yBar  = v => (P.t + h)       - ((v - sBar.lo)  / sBar.range)  * BAR_H;

  const x    = i => P.l + (points.length <= 1 ? w/2 : (i * (w/(points.length-1))));
  const slot = points.length <= 1 ? w : (w / (points.length - 1));
  const barW = Math.max(8, Math.min(50, slot * 0.55));

  // Grid horizontal distribuído na altura total
  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const yy = P.t + h - (i/4)*h;
    grid += `<line x1="${P.l}" x2="${W-P.r}" y1="${yy}" y2="${yy}" stroke="#edf2f7" stroke-width="1"/>`;
  }

  // X labels
  const X_LABEL_COLOR = '#4a5568';
  let xLabels = '';
  points.forEach((p, i) => {
    xLabels += `<text x="${x(i)}" y="${H-12}" font-size="10" font-weight="500" fill="${X_LABEL_COLOR}" text-anchor="middle">${escapeHtml(p.label)}</text>`;
  });

  // Barras + rótulos acima do topo de cada barra
  let bars = '', barLabels = '';
  points.forEach((p, i) => {
    const v = p[barSeries.key];
    if (v == null || isNaN(v)) return;
    const bx = x(i) - barW/2;
    const by = yBar(v);
    const bh = (P.t + h) - by;
    bars += `<rect x="${bx}" y="${by}" width="${barW}" height="${bh}" fill="${barSeries.color}" rx="2"/>`;
    const txt = barSeries.fmt(v);
    barLabels += `<text x="${x(i)}" y="${by - 5}" font-size="8.5" font-weight="600" fill="${barSeries.color}" text-anchor="middle" stroke="#fff" stroke-width="3" paint-order="stroke">${escapeHtml(txt)}</text>`;
  });

  // Linha + dots + rótulos
  const linePts = points.map((p, i) => {
    const v = p[lineSeries.key];
    if (v == null || isNaN(v)) return null;
    return { x: x(i), y: yLine(v), v };
  });
  let pathD = '', lineDots = '', lineLabels = '';
  linePts.forEach(pt => { if (pt) pathD += (pathD === '' ? 'M' : 'L') + pt.x + ',' + pt.y + ' '; });
  const linePath = pathD ? `<path d="${pathD.trim()}" fill="none" stroke="${lineSeries.color}" stroke-width="2.5" stroke-linejoin="round"/>` : '';
  linePts.forEach(pt => {
    if (!pt) return;
    lineDots += `<circle cx="${pt.x}" cy="${pt.y}" r="4.5" fill="${lineSeries.color}" stroke="#fff" stroke-width="1.5"/>`;
    // Rótulo abaixo do dot se estiver muito perto do topo da zona de linha, senão acima
    const closeToZoneTop = (pt.y - P.t) < 18;
    const offset = closeToZoneTop ? 16 : -10;
    const txt = lineSeries.fmt(pt.v);
    lineLabels += `<text x="${pt.x}" y="${pt.y + offset}" font-size="10" font-weight="600" fill="${lineSeries.color}" text-anchor="middle" stroke="#fff" stroke-width="3" paint-order="stroke">${escapeHtml(txt)}</text>`;
  });

  // Legenda
  const legBar  = `<span style="display:inline-flex;align-items:center;gap:6px;margin-right:18px;font-size:12px;color:var(--text-light);"><span style="width:12px;height:11px;background:${barSeries.color};border-radius:2px;"></span>${escapeHtml(barSeries.label)}</span>`;
  const legLine = `<span style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--text-light);"><span style="display:inline-flex;align-items:center;justify-content:center;width:14px;"><span style="width:14px;height:2.5px;background:${lineSeries.color};border-radius:2px;"></span></span>${escapeHtml(lineSeries.label)}</span>`;

  return `<div>
    <div style="margin-bottom:8px;">${legBar}${legLine}</div>
    <svg viewBox="0 0 ${W} ${H}" class="svg-chart" preserveAspectRatio="xMidYMid meet">
      ${grid}${bars}${linePath}${barLabels}${lineDots}${lineLabels}${xLabels}
    </svg>
  </div>`;
}

/* ========================================================
   LISTA DE COLABORADORES (tabela detalhada com busca/sort/paginação/export)
   ======================================================== */
const LISTA_COLAB_COLUMNS = [
  { key:'codigo',          label:'Código',                       type:'text' },
  { key:'nome',            label:'Nome',                         type:'text' },
  { key:'cargo',           label:'Cargo',                        type:'text' },
  { key:'unidade',         label:'Unidade',                      type:'text' },
  { key:'setor',           label:'Setor',                        type:'text' },
  { key:'salarioBase',     label:'Salário Base',                 type:'brl-fixo' },
  { key:'totalBruto',      label:'Total Bruto c/ Bonif.',        type:'brl' },
  { key:'totalLiquido',    label:'Total Líquido c/ VA',          type:'brl' },
  { key:'holeriteBruto',   label:'Holerite Bruto',               type:'brl' },
  { key:'holeriteLiquido', label:'Holerite Líquido',             type:'brl' },
  { key:'bonificacao',     label:'Bonificação',                  type:'brl' },
  { key:'markup',          label:'Markup',                       type:'pct' },
  { key:'valeMedico',      label:'Vale | Unimed | Santa Casa',        type:'brl' },
  { key:'va',              label:'VA',                           type:'brl' },
  { key:'comissaoPremio',  label:'Comissão / Prêmio',            type:'brl' }
];

function _listaColabComputeFiltered() {
  const list = currentEmployees();
  const q = (state.listaColab.search || '').toLowerCase().trim();
  let filtered = list;
  if (q) filtered = filtered.filter(e => (e.nome||'').toLowerCase().includes(q));
  // sort
  const sk = state.listaColab.sortKey;
  const dir = state.listaColab.sortDir === 'desc' ? -1 : 1;
  filtered = filtered.slice().sort((a,b) => {
    const va = a[sk], vb = b[sk];
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
    return String(va||'').localeCompare(String(vb||''), 'pt-BR') * dir;
  });
  return filtered;
}

function renderListaColaboradores() {
  const filtered = _listaColabComputeFiltered();
  const perPage = state.listaColab.perPage;
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  if (state.listaColab.page > totalPages) state.listaColab.page = totalPages;
  if (state.listaColab.page < 1) state.listaColab.page = 1;
  const pageStart = (state.listaColab.page - 1) * perPage;
  const pageEnd = Math.min(pageStart + perPage, filtered.length);
  const pageRows = filtered.slice(pageStart, pageEnd);

  // Pílulas de colunas
  const pills = document.getElementById('listaColabColPills');
  pills.innerHTML = '<span class="col-pills-label">Colunas:</span>' +
    LISTA_COLAB_COLUMNS.map(c => {
      const active = !!state.listaColab.visibleCols[c.key];
      return `<span class="col-pill${active?' active':''}" data-col="${c.key}">${escapeHtml(c.label)}</span>`;
    }).join('');

  // Cabeçalho da tabela com colunas visíveis e ícone de ordenação
  const visibleCols = LISTA_COLAB_COLUMNS.filter(c => state.listaColab.visibleCols[c.key]);
  const thead = document.querySelector('#listaColabTable thead tr');
  thead.innerHTML = visibleCols.map(c => {
    const isSorted = state.listaColab.sortKey === c.key;
    const dir = state.listaColab.sortDir;
    const icon = isSorted ? (dir === 'asc' ? '▲' : '▼') : '↕';
    const alignClass = (c.type === 'brl' || c.type === 'pct') ? ' class="num sortable' + (isSorted?' sort-active':'') + '"' : ' class="sortable' + (isSorted?' sort-active':'') + '"';
    return `<th${alignClass} data-col="${c.key}">${escapeHtml(c.label)}<span class="sort-icon">${icon}</span></th>`;
  }).join('');

  // Corpo da tabela
  const tbody = document.querySelector('#listaColabTable tbody');
  if (!pageRows.length) {
    tbody.innerHTML = `<tr><td colspan="${visibleCols.length}" style="text-align:center;padding:24px;color:var(--text-muted);font-size:13px;">${state.listaColab.search ? 'Nenhum colaborador encontrado com esse filtro/busca.' : 'Sem colaboradores no período selecionado.'}</td></tr>`;
  } else {
    tbody.innerHTML = pageRows.map(e => `<tr>${visibleCols.map(c => {
      const v = e[c.key];
      if (c.type === 'brl') return `<td class="num">${fmtBRL(v||0)}</td>`;
      if (c.type === 'brl-fixo') {
        const k = normalizeCargoKey(e.cargo || '');
        if (/^gerente\s+de\s+vendas?$/.test(k)) return `<td class="num">${fmtBRL(e.comissaoPremio||0)}</td>`;
        if (isCommissionedRole(e.cargo)) return '<td class="num" style="color:var(--text-muted);">—</td>';
        return `<td class="num">${fmtBRL(v||0)}</td>`;
      }
      if (c.type === 'pct') return v ? `<td class="num">${Number(v).toFixed(2).replace('.',',')}%</td>` : '<td class="num" style="color:var(--text-muted);">—</td>';
      return `<td>${escapeHtml(v||'')}</td>`;
    }).join('')}</tr>`).join('');
  }

  // Info + contador
  document.getElementById('listaColabCount').textContent =
    `${filtered.length} colaborador${filtered.length===1?'':'es'}${state.listaColab.search ? ' encontrado'+(filtered.length===1?'':'s') : ''}`;
  const info = document.getElementById('listaColabPagInfo');
  info.textContent = filtered.length
    ? `Mostrando ${pageStart + 1}–${pageEnd} de ${filtered.length}`
    : 'Sem registros';

  // Paginação (range com elipses pra muitas páginas)
  const btns = document.getElementById('listaColabPagButtons');
  function pageRange(cur, total) {
    if (total <= 7) return Array.from({length: total}, (_, i) => i + 1);
    const arr = [];
    arr.push(1);
    if (cur > 3) arr.push('…');
    for (let p = Math.max(2, cur - 1); p <= Math.min(total - 1, cur + 1); p++) arr.push(p);
    if (cur < total - 2) arr.push('…');
    arr.push(total);
    return arr;
  }
  const range = pageRange(state.listaColab.page, totalPages);
  btns.innerHTML = `
    <button class="pag-btn" data-page="prev" ${state.listaColab.page <= 1 ? 'disabled' : ''}>‹ Anterior</button>
    ${range.map(p => p === '…' ? '<span class="pag-ellipsis">…</span>' : `<button class="pag-btn ${p===state.listaColab.page?'active':''}" data-page="${p}">${p}</button>`).join('')}
    <button class="pag-btn" data-page="next" ${state.listaColab.page >= totalPages ? 'disabled' : ''}>Próxima ›</button>
  `;

  // Sincroniza select de "por página"
  document.getElementById('listaColabPerPage').value = String(state.listaColab.perPage);
}

/* Listeners (registrados uma vez no init) */
document.getElementById('listaColabSearch').addEventListener('input', (ev) => {
  state.listaColab.search = ev.target.value;
  state.listaColab.page = 1;
  renderListaColaboradores();
});
document.getElementById('listaColabColPills').addEventListener('click', (ev) => {
  const pill = ev.target.closest('.col-pill');
  if (!pill) return;
  const key = pill.dataset.col;
  if (!key) return;
  const turningOff = !!state.listaColab.visibleCols[key];
  if (turningOff) {
    const visibleCount = Object.values(state.listaColab.visibleCols).filter(Boolean).length;
    if (visibleCount <= 1) return; // nunca permitir esconder todas
  }
  state.listaColab.visibleCols[key] = !state.listaColab.visibleCols[key];
  renderListaColaboradores();
});
document.querySelector('#listaColabTable thead').addEventListener('click', (ev) => {
  const th = ev.target.closest('th.sortable');
  if (!th) return;
  const key = th.dataset.col;
  if (state.listaColab.sortKey === key) {
    state.listaColab.sortDir = state.listaColab.sortDir === 'asc' ? 'desc' : 'asc';
  } else {
    state.listaColab.sortKey = key;
    state.listaColab.sortDir = 'asc';
  }
  renderListaColaboradores();
});
document.getElementById('listaColabPagButtons').addEventListener('click', (ev) => {
  const btn = ev.target.closest('.pag-btn');
  if (!btn || btn.disabled) return;
  const p = btn.dataset.page;
  if (p === 'prev') state.listaColab.page = Math.max(1, state.listaColab.page - 1);
  else if (p === 'next') state.listaColab.page = state.listaColab.page + 1;
  else state.listaColab.page = parseInt(p, 10);
  renderListaColaboradores();
});
document.getElementById('listaColabPerPage').addEventListener('change', (ev) => {
  state.listaColab.perPage = parseInt(ev.target.value, 10) || 50;
  state.listaColab.page = 1;
  renderListaColaboradores();
});

/* Export Excel — exporta TODOS os filtrados (não só a página atual) */
document.getElementById('listaColabExport').addEventListener('click', () => {
  const filtered = _listaColabComputeFiltered();
  if (!filtered.length) {
    alert('Nenhum colaborador para exportar. Ajuste os filtros ou a busca.');
    return;
  }
  const visibleCols = LISTA_COLAB_COLUMNS.filter(c => state.listaColab.visibleCols[c.key]);
  const f = currentFile();
  const periodLabel = f ? f.label : '';

  const aoa = [];
  aoa.push(['Lista de Colaboradores']);
  aoa.push(['Período:', periodLabel]);
  const filterDesc = [];
  if (state.filters.unit.length)  filterDesc.push('Unidade: ' + state.filters.unit.join(', '));
  if (state.filters.setor.length) filterDesc.push('Setor: '   + state.filters.setor.join(', '));
  if (state.filters.role.length)  filterDesc.push('Cargo: '   + state.filters.role.join(', '));
  if (state.listaColab.search)    filterDesc.push('Busca: '   + state.listaColab.search);
  aoa.push(['Filtros:', filterDesc.length ? filterDesc.join(' · ') : '(nenhum)']);
  aoa.push(['Total de registros:', filtered.length]);
  aoa.push([]);
  aoa.push(visibleCols.map(c => c.label));
  filtered.forEach(e => {
    aoa.push(visibleCols.map(c => {
      const v = e[c.key];
      if (c.type === 'brl') return Number(v) || 0;
      if (c.type === 'pct') return v ? Number(v) / 100 : '';
      return v || '';
    }));
  });

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const headerRow = 6; // linha 6 (1-indexed) tem os cabeçalhos
  const dataStartRow = 7;
  // Aplica formato numérico
  for (let r = dataStartRow; r < dataStartRow + filtered.length; r++) {
    visibleCols.forEach((c, ci) => {
      if (c.type === 'text') return;
      const cellRef = XLSX.utils.encode_cell({ r: r - 1, c: ci });
      const cell = ws[cellRef];
      if (!cell || cell.v === '' || cell.v == null) return;
      if (c.type === 'brl') cell.z = 'R$ #,##0.00';
      else if (c.type === 'pct') cell.z = '0.00%';
    });
  }
  ws['!cols'] = visibleCols.map(c => ({ wch: c.type === 'text' ? Math.max(14, c.label.length + 2) : Math.max(16, c.label.length + 4) }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Colaboradores');

  const safePeriod = (periodLabel || '').replace(/\//g,'-').replace(/\s/g,'');
  XLSX.writeFile(wb, `Colaboradores_${safePeriod || 'export'}.xlsx`);
});

/* ========================================================
   INIT
   ======================================================== */

/* Toggle colapsável — grupo Indicadores (Tarefa 1) */
(function () {
  const toggle = document.getElementById('indicadoresToggle');
  const items  = document.getElementById('indicadoresItems');
  if (!toggle || !items) return;
  toggle.addEventListener('click', () => {
    const isOpen = items.classList.contains('open');
    items.classList.toggle('open', !isOpen);
    toggle.classList.toggle('open', !isOpen);
  });
})();

render();
