---
name: integracao
description: Especialista no módulo Jornada Digital de Integração (em protótipo). Use ao continuar a construção/validação da integração de novos colaboradores (TV + celular, narração sintética, quiz, painel RH).
---
# Integração Digital — estado (21/12/2026)

**Status:** PROTÓTIPO em validação. Nada implementado no SistemaRH, sem migrations.

## Fontes de conteúdo (pasta interna, NUNCA commitar)
`RH - Documentos\RECURSOS HUMANOS\NOVO RH\INTEGRAÇÃO - GRUPO REVEST\`
- INTEGRAÇÃO_GeralAtualizada.pptx (= PDF) e INTEGRAÇÃO_CDAtualizada.pptx — 50 slides, sem notas.
- Jovem Aprendiz: PPT ainda não enviado.
- Protótipos e fontes: subpasta `prototipo-digital\` (tv_tpl.html + fotos.js + logo_w.txt → montar prototipo_integracao_tv.html substituindo `/*FOTOS*/`). Fotos/logo do PPT → não vão para o repo público.

## Regras de conteúdo
- Fiel ao PPT: não inventar regras/datas/benefícios. Visual, imagens e ordem podem ser modernizados.
- Trilhas = conteúdo comum + variações. Geral vale para lojas, Atelier, escritório, compras, ecommerce. CD difere nos slides 16 (cordialidade/sem pós-vendas), 17 (ramais, celular do caminhão), 21 (sem bonificação vendas; Gratificação por Resultados SÓ CD; folga ligada ao vale gás), 32 (EPI obrigatório).
- Condutas 38–49 e higiene 35: só imagem → Claude escreve RASCUNHO, Dani aprova.
- Pendentes Dani: frase "a nossa primeira loja" incompleta; "Siketsu: senso de saúde"; datas das lojas no PPT possivelmente desatualizadas (Porto Rico consta 2021, Dani acha que foi 2025) — aguardando anos corretos + ano do CD.

## Formato aprovado
- Apresentação COLETIVA na TV da sala, falada; quiz individual no celular (modelo Kahoot). Link individual continua para remotos.
- Voz SINTÉTICA GRATUITA (Web Speech API; melhor no Edge "Francisca Online (Natural)"); avança sozinha ao fim da fala; controles Voltar/Pausar/Pular.
- Pronúncia: falar "Revésti" (substituir só na fala; texto continua Revest).
- Legenda desligada por padrão e FORA da TV (sobreposta poluiu).
- Visual: preto + amarelo Revest, amarelo só como detalhe (palavra-chave do título, números destaque). Marca-texto e diagonal grande foram rejeitados (pesado).
- Fotos da trajetória: uma por tela, inteira (contain + fundo desfocado), sem logo por cima.
- Abertura: QR da turma; participantes aparecem ao conectar com foto do cadastro ou iniciais; sem ranking/nomes nos resultados da TV.

## Fase 1 (a propor tecnicamente)
Turma (sessão) criada pelo RH, QR real, sync TV↔celular via Supabase Realtime, respostas por colaborador_id, painel RH (concluído ≠ aproveitamento, acertos por assunto), geração a partir da admissão. Versionar conteúdo para não afetar histórico. Participante sem login → RPCs SECURITY DEFINER com token da turma.
