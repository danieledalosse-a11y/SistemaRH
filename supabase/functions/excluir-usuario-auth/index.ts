// Exclui DEFINITIVAMENTE um usuário de acesso (Auth + usuarios_perfil).
// Só admin. Bloqueia se o usuário tiver movimentações (preserva histórico/auditoria)
// e nunca permite excluir o próprio login. Não mexe no cadastro de colaboradores.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

// Tabelas que registram "quem fez" apontando para auth.users (sem cascade)
const REFS: [string, string, string][] = [
  ['processos_rh', 'criado_por_user_id', 'processos de RH'],
  ['dp_versoes', 'publicado_por', 'D&P (versões)'],
  ['dp_ciclos', 'aberto_por', 'D&P (ciclos)'],
  ['dp_ciclos', 'avaliador_id', 'D&P (ciclos)'],
  ['dp_avaliacoes', 'avaliador_id', 'D&P (avaliações)'],
  ['dp_avaliacoes', 'publicada_por', 'D&P (avaliações)'],
  ['dp_resultados', 'calculado_por', 'D&P (resultados)'],
  ['dp_resultados_financeiros', 'ajustado_por', 'D&P (resultados)'],
  ['dp_resultados_bonus', 'calculado_por', 'D&P (bônus)'],
  ['dp_historico_eventos', 'usuario_id', 'D&P (histórico)'],
  ['dp_ciclo_participantes', 'nao_participa_por', 'D&P (participantes)'],
]

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

    // 1. Quem está pedindo precisa ser admin (JWT do usuário logado)
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    const { data: me, error: meErr } = await admin.auth.getUser(jwt)
    if (meErr || !me?.user) return json({ error: 'Sessão inválida. Entre novamente.' }, 401)
    const { data: mp } = await admin.from('usuarios_perfil').select('perfil,nome,ativo').eq('user_id', me.user.id).maybeSingle()
    if (!mp || !mp.ativo || String(mp.perfil).toLowerCase() !== 'admin') return json({ error: 'Somente administradores podem excluir usuários.' }, 403)

    // 2. Alvo
    const { perfil_id } = await req.json()
    if (!perfil_id) return json({ error: 'perfil_id é obrigatório' }, 400)
    const { data: alvo } = await admin.from('usuarios_perfil').select('id,nome,user_id,colaborador_id').eq('id', perfil_id).maybeSingle()
    if (!alvo) return json({ error: 'Usuário não encontrado.' }, 404)
    if (alvo.user_id && alvo.user_id === me.user.id) return json({ error: 'Você não pode excluir o seu próprio usuário.' }, 400)

    // 3. Bloqueia se houver movimentações registradas por ele
    if (alvo.user_id) {
      const achados = new Set<string>()
      for (const [t, c, rot] of REFS) {
        const { count, error } = await admin.from(t).select('*', { count: 'exact', head: true }).eq(c, alvo.user_id)
        if (error) return json({ error: `Não foi possível verificar ${rot}: ${error.message}` }, 500)
        if ((count || 0) > 0) achados.add(rot)
      }
      if (achados.size) return json({ bloqueado: true, onde: [...achados] }, 409)
    }

    // 4. Exclui (Auth em cascata apaga usuarios_perfil; sem Auth, apaga só o perfil)
    if (alvo.user_id) {
      const { error } = await admin.auth.admin.deleteUser(alvo.user_id)
      if (error) throw error
    }
    await admin.from('usuarios_perfil').delete().eq('id', alvo.id)

    // 5. Auditoria: registra no histórico do colaborador vinculado (se houver) + log da função
    const ev = { tipo: 'acesso_excluido', detalhe: `Usuário de acesso "${alvo.nome}" excluído`, data: new Date().toISOString(), usuario: mp.nome }
    console.log('excluir-usuario-auth', JSON.stringify({ ...ev, alvo_perfil_id: alvo.id }))
    if (alvo.colaborador_id) {
      const { data: col } = await admin.from('colaboradores').select('historico').eq('id', alvo.colaborador_id).maybeSingle()
      if (col) await admin.from('colaboradores').update({ historico: [...(Array.isArray(col.historico) ? col.historico : []), ev] }).eq('id', alvo.colaborador_id)
    }
    return json({ ok: true })
  } catch (err) {
    return json({ error: (err as Error).message }, 400)
  }
})
