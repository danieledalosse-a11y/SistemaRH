// permissoes.js — carregado no login, lido localmente (zero chamadas de rede nos módulos)
// Garante shared.css (estilos compartilhados) no <head> de todos os módulos
(function(){ if (document.getElementById('srh-shared-css')) return;
  const l = document.createElement('link');
  l.id = 'srh-shared-css'; l.rel = 'stylesheet'; l.href = '../../shared.css';
  document.head.appendChild(l); })();
const _PERM = (() => {
  try { return JSON.parse(localStorage.getItem('sb_permissoes') || '{}'); }
  catch { return {}; }
})();

// {} no módulo = sem restrição (admin). Ausência da aba/ação na lista = bloqueado.
function podeAba(modulo, aba) {
  if (!_PERM[modulo]) return true;
  const abas = _PERM[modulo].abas;
  return !abas || abas.includes(aba);
}

function podeAcao(modulo, acao) {
  if (!_PERM[modulo]) return true;
  const acoes = _PERM[modulo].acoes;
  return !acoes || acoes.includes(acao);
}

// Raiz do site independente da profundidade do módulo (funciona de vabc123/ ou direto)
const _appRoot = location.pathname.replace(/\/modulos\/.*/, '/');

// Constantes Supabase — usadas apenas para renovação de token
const _SB_URL_PERM = 'https://rujtbxwssiofiialnbbg.supabase.co';
const _SB_KEY_PERM = 'sb_publishable_V4jUw9qvHjN9LvncGunqNQ_o_dj0RdH';

// Tenta renovar o access_token usando o refresh_token gravado em sb_session.
// Atualiza sb_session com os novos tokens se bem-sucedido.
// Retorna true se renovou, false se o refresh_token é inválido ou ausente.
// Nunca apaga outros dados do localStorage.
async function _guardRefreshSession() {
  try {
    const sess = JSON.parse(localStorage.getItem('sb_session') || '{}');
    if (!sess.refresh_token) return false;
    const r = await fetch(`${_SB_URL_PERM}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: _SB_KEY_PERM, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: sess.refresh_token }),
    });
    if (!r.ok) return false;
    const data = await r.json();
    if (!data.access_token) return false;
    const newSess = {
      ...sess,
      access_token:  data.access_token,
      refresh_token: data.refresh_token || sess.refresh_token,
      expires_at:    Date.now() + (data.expires_in || 3600) * 1000,
    };
    localStorage.setItem('sb_session', JSON.stringify(newSess));
    return true;
  } catch(_) {
    return false;
  }
}

// Encerra a sessão sem apagar outros dados do localStorage.
function _guardEncerrarSessao() {
  localStorage.removeItem('sb_session');
  localStorage.removeItem('sb_perfil');
  localStorage.removeItem('sb_permissoes');
  window.location.href = _appRoot + 'login.html';
}

// Verifica autenticação + autorização ao módulo.
// Se o token estiver expirado, tenta renovar antes de deslogar.
// Redireciona para login.html somente se não houver sessão ou renovação falhar.
// Redireciona para index.html se autenticado mas sem acesso ao módulo.
// Admin sempre passa. Qualquer outro perfil precisa ter 'chave' em acesso_modulos.
function guardModulo(chave) {
  const sessRaw = localStorage.getItem('sb_session');
  if (!sessRaw) { window.location.href = _appRoot + 'login.html'; return false; }
  try {
    const s = JSON.parse(sessRaw);
    if (s.expires_at < Date.now()) {
      // Token expirado — tenta renovar antes de deslogar
      _guardRefreshSession().then(function(renovado) {
        if (!renovado) {
          _guardEncerrarSessao();
          return;
        }
        // Renovado: relê perfil e verifica acesso
        try {
          const p2 = JSON.parse(localStorage.getItem('sb_perfil') || '{}');
          if ((p2.perfil || '') === 'admin') return; // ok, permanece na página
          const acesso2 = Array.isArray(p2.acesso_modulos) ? p2.acesso_modulos : [];
          if (!acesso2.includes(chave)) window.location.href = _appRoot + 'index.html';
          // acesso ok — permanece
        } catch(_) {
          _guardEncerrarSessao();
        }
      });
      // Retorna true otimisticamente enquanto a renovação async resolve;
      // se falhar, o .then acima redireciona.
      return true;
    }
    const p = JSON.parse(localStorage.getItem('sb_perfil') || '{}');
    if ((p.perfil || '') === 'admin') return true;
    const acesso = Array.isArray(p.acesso_modulos) ? p.acesso_modulos : [];
    if (acesso.includes(chave)) return true;
    window.location.href = _appRoot + 'index.html';
    return false;
  } catch(_) {
    _guardEncerrarSessao();
    return false;
  }
}
