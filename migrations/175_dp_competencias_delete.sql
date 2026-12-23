-- 175 — permite RH/Admin excluir competência (a tela só oferece quando não há nenhuma pergunta ligada)
DO $p$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='dp_competencias' AND policyname='dp_competencias_del') THEN
    CREATE POLICY dp_competencias_del ON dp_competencias FOR DELETE TO authenticated USING (auth_perfil() = ANY (ARRAY['admin','rh']));
  END IF;
END $p$;
