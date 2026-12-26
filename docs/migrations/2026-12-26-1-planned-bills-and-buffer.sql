-- Planejamento anual e mensal da interface nova (/new/planejar).
-- planned_bill: conta ou entrada esperada, com recorrência ("Luz, todo mês, dia 10").
-- planned_bill_month: o que é próprio de um mês: valor diferente, mês pulado, paga
--   ou ligada à transação real. Só existe linha quando algo foge do padrão.
-- month_allocation: como o dinheiro que sobra das contas é dividido no mês.
-- buffer_entry: movimentos do caixa buffer (sobra de cada mês, aportes e retiradas).

CREATE TABLE finance.planned_bill (
  planned_bill_id bigserial PRIMARY KEY,
  client_id   bigint NOT NULL REFERENCES finance.client(client_id) ON DELETE CASCADE,
  direction   text NOT NULL CHECK (direction IN ('out', 'in')),
  name        text NOT NULL CHECK (btrim(name) <> ''),
  amount      numeric(14,2) NOT NULL CHECK (amount >= 0),
  due_day     int NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  payment     text NOT NULL DEFAULT 'debit' CHECK (payment IN ('debit', 'card')),
  -- Vazio: todo mês. Senão, só nestes (IPVA em 2, 3 e 4).
  months      int[] NOT NULL DEFAULT '{}'
              CHECK (months <@ ARRAY[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
  start_month date NOT NULL CHECK (EXTRACT(DAY FROM start_month) = 1),
  -- Último mês em que a conta existe; depois dele aparece como quitada.
  end_month   date CHECK (EXTRACT(DAY FROM end_month) = 1 AND end_month >= start_month),
  category_id int REFERENCES finance.category(category_id) ON DELETE SET NULL,
  -- Trecho da descrição no extrato que identifica o pagamento.
  match_text  text,
  notify      boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX planned_bill_client_idx ON finance.planned_bill (client_id);
CREATE INDEX planned_bill_category_idx ON finance.planned_bill (category_id);

CREATE TABLE finance.planned_bill_month (
  planned_bill_id bigint NOT NULL REFERENCES finance.planned_bill(planned_bill_id) ON DELETE CASCADE,
  month    date NOT NULL CHECK (EXTRACT(DAY FROM month) = 1),
  -- NULL: vale o valor padrão da conta.
  amount   numeric(14,2) CHECK (amount >= 0),
  skipped  boolean NOT NULL DEFAULT false,
  -- Marcada à mão. Com trans_id, a conta já é considerada paga.
  paid     boolean NOT NULL DEFAULT false,
  -- UNIQUE: a mesma transação não paga duas contas.
  trans_id int UNIQUE REFERENCES finance.transaction(trans_id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (planned_bill_id, month)
);

CREATE TABLE finance.month_allocation (
  month_allocation_id bigserial PRIMARY KEY,
  client_id bigint NOT NULL REFERENCES finance.client(client_id) ON DELETE CASCADE,
  month     date NOT NULL CHECK (EXTRACT(DAY FROM month) = 1),
  name      text NOT NULL CHECK (btrim(name) <> ''),
  amount    numeric(14,2) NOT NULL CHECK (amount >= 0),
  macro_category_ids bigint[] NOT NULL DEFAULT '{}',
  category_ids       bigint[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (client_id, month, name)
);

CREATE TABLE finance.buffer_entry (
  buffer_entry_id bigserial PRIMARY KEY,
  client_id bigint NOT NULL REFERENCES finance.client(client_id) ON DELETE CASCADE,
  date      date NOT NULL,
  -- Preenchido quando o movimento é o fechamento de um mês.
  month     date CHECK (EXTRACT(DAY FROM month) = 1),
  -- Positivo entra no caixa, negativo sai.
  amount    numeric(14,2) NOT NULL,
  note      text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Cada mês fecha uma vez só; os movimentos avulsos têm month NULL.
  UNIQUE (client_id, month)
);

CREATE INDEX buffer_entry_client_date_idx ON finance.buffer_entry (client_id, date);

CREATE TRIGGER trg_planned_bill_updated BEFORE UPDATE ON finance.planned_bill
  FOR EACH ROW EXECUTE FUNCTION finance.tg_touch_updated_at();
CREATE TRIGGER trg_planned_bill_month_updated BEFORE UPDATE ON finance.planned_bill_month
  FOR EACH ROW EXECUTE FUNCTION finance.tg_touch_updated_at();
CREATE TRIGGER trg_month_allocation_updated BEFORE UPDATE ON finance.month_allocation
  FOR EACH ROW EXECUTE FUNCTION finance.tg_touch_updated_at();
CREATE TRIGGER trg_buffer_entry_updated BEFORE UPDATE ON finance.buffer_entry
  FOR EACH ROW EXECUTE FUNCTION finance.tg_touch_updated_at();

-- ---------------------------------------------------------------------------
-- Acesso
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON finance.planned_bill TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON finance.planned_bill_month TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON finance.month_allocation TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON finance.buffer_entry TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE finance.planned_bill_planned_bill_id_seq TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE finance.month_allocation_month_allocation_id_seq TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE finance.buffer_entry_buffer_entry_id_seq TO authenticated;

ALTER TABLE finance.planned_bill ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.planned_bill_month ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.month_allocation ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.buffer_entry ENABLE ROW LEVEL SECURITY;

CREATE POLICY planned_bill_own ON finance.planned_bill
  FOR ALL TO authenticated
  USING (client_id = (SELECT finance.current_client_id()))
  WITH CHECK (
    client_id = (SELECT finance.current_client_id())
    AND (
      category_id IS NULL
      OR category_id IN (
        SELECT c.category_id FROM finance.category c
        WHERE c.client_id = (SELECT finance.current_client_id())
      )
    )
  );

CREATE POLICY planned_bill_month_own ON finance.planned_bill_month
  FOR ALL TO authenticated
  USING (
    planned_bill_id IN (
      SELECT b.planned_bill_id FROM finance.planned_bill b
      WHERE b.client_id = (SELECT finance.current_client_id())
    )
  )
  WITH CHECK (
    planned_bill_id IN (
      SELECT b.planned_bill_id FROM finance.planned_bill b
      WHERE b.client_id = (SELECT finance.current_client_id())
    )
    AND (
      trans_id IS NULL
      OR EXISTS (
        SELECT 1 FROM finance.transaction t
        JOIN finance.account a ON a.account_id = t.account_id
        WHERE t.trans_id = planned_bill_month.trans_id
          AND a.client_id = (SELECT finance.current_client_id())
      )
    )
  );

CREATE POLICY month_allocation_own ON finance.month_allocation
  FOR ALL TO authenticated
  USING (client_id = (SELECT finance.current_client_id()))
  WITH CHECK (client_id = (SELECT finance.current_client_id()));

CREATE POLICY buffer_entry_own ON finance.buffer_entry
  FOR ALL TO authenticated
  USING (client_id = (SELECT finance.current_client_id()))
  WITH CHECK (client_id = (SELECT finance.current_client_id()));
