-- Metas por período: descrição, valor opcional e resultado marcado à mão.
--
-- period_goal passa a aceitar três formas de meta:
--   valor + categoria/macro  acompanhada pelas transações (como antes)
--   valor sem alvo           só o número a alcançar, resultado manual
--   só descrição             texto livre, resultado manual

ALTER TABLE finance.period_goal
  ADD COLUMN description text,
  ALTER COLUMN amount DROP NOT NULL;

-- Antes exigia exatamente um alvo; agora no máximo um, e nunca uma meta vazia.
ALTER TABLE finance.period_goal
  DROP CONSTRAINT period_goal_scope_xor,
  ADD CONSTRAINT period_goal_single_scope
    CHECK (macro_category_id IS NULL OR category_id IS NULL),
  ADD CONSTRAINT period_goal_not_empty
    CHECK (
      macro_category_id IS NOT NULL
      OR category_id IS NOT NULL
      OR btrim(COALESCE(description, '')) <> ''
    );

-- Uma meta por alvo, período e tipo. Metas sem alvo podem ser várias.
DROP INDEX finance.period_goal_unique_idx;
CREATE UNIQUE INDEX period_goal_unique_idx ON finance.period_goal (
  client_id,
  COALESCE(macro_category_id, 0),
  COALESCE(category_id, 0),
  period_type,
  COALESCE(year, 0),
  COALESCE(period_index, 0),
  kind
)
WHERE macro_category_id IS NOT NULL OR category_id IS NOT NULL;

-- O resultado é por período: uma meta de "todo trimestre" pode ser atingida em
-- um e não em outro. Sem linha = em aberto. No ano, period_index é 1.
CREATE TABLE finance.period_goal_result (
  period_goal_id bigint NOT NULL REFERENCES finance.period_goal(period_goal_id) ON DELETE CASCADE,
  year           int NOT NULL,
  period_index   int NOT NULL CHECK (period_index BETWEEN 1 AND 4),
  achieved       boolean NOT NULL,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (period_goal_id, year, period_index)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON finance.period_goal_result TO authenticated;

ALTER TABLE finance.period_goal_result ENABLE ROW LEVEL SECURITY;

CREATE POLICY period_goal_result_own ON finance.period_goal_result
  FOR ALL TO authenticated
  USING (period_goal_id IN (
    SELECT g.period_goal_id FROM finance.period_goal g
    JOIN finance.client c ON c.client_id = g.client_id
    WHERE c.auth_user_id = auth.uid()
  ))
  WITH CHECK (period_goal_id IN (
    SELECT g.period_goal_id FROM finance.period_goal g
    JOIN finance.client c ON c.client_id = g.client_id
    WHERE c.auth_user_id = auth.uid()
  ));
