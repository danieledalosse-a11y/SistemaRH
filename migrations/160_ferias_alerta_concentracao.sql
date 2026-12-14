-- 160: limites dos alertas de concentração de férias (Painel da Diretoria)
-- % da função (equipe × cargo) ausente ao mesmo tempo
ALTER TABLE param_ferias_config
  ADD COLUMN IF NOT EXISTS alerta_atencao_pct integer NOT NULL DEFAULT 25,
  ADD COLUMN IF NOT EXISTS alerta_critico_pct integer NOT NULL DEFAULT 50;
