-- Migration 169 — Preenche 'nome' faltante nos itens dos eventos de uniforme já gravados (desde 06/10/2026).
-- Só ACRESCENTA a chave 'nome' (do unif_catalogo) onde falta; mantém ordem e demais campos.
-- Não toca em unif_movimentacoes, unif_estoque nem em nenhum outro campo do evento.
UPDATE historico_eventos h
SET dados = jsonb_set(h.dados, '{itens}', (
  SELECT jsonb_agg(
           CASE WHEN coalesce(e->>'nome','') = '' AND c.nome IS NOT NULL
                THEN e || jsonb_build_object('nome', c.nome) ELSE e END
           ORDER BY o)
  FROM jsonb_array_elements(h.dados->'itens') WITH ORDINALITY AS x(e, o)
  LEFT JOIN unif_catalogo c ON c.id::text = e->>'item_id'
))
WHERE h.tipo IN (SELECT codigo FROM tipos_evento WHERE categoria = 'uniforme')
  AND jsonb_typeof(h.dados->'itens') = 'array'
  AND EXISTS (SELECT 1 FROM jsonb_array_elements(h.dados->'itens') e WHERE coalesce(e->>'nome','') = '');
