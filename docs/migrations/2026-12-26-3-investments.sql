-- Investimentos com rendimento, importados do Pluggy ou cadastrados à mão.
-- pluggy_item: cada banco ou corretora conectado. Antes o dono de um item só era
--   conhecido pelas contas dele, e uma corretora pode não ter conta nenhuma.
-- investment: posição importada, com o valor de hoje e o que foi aplicado.
-- investment_transaction: compras, vendas e impostos de cada posição.
-- fixed_income e variable_income ganham o valor atual, para também mostrarem rendimento.

CREATE TABLE finance.pluggy_item (
  item_id    uuid PRIMARY KEY,
  client_id  int NOT NULL REFERENCES finance.client(client_id) ON DELETE CASCADE,
  name       text,
  investments_synced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX pluggy_item_client_idx ON finance.pluggy_item (client_id);

INSERT INTO finance.pluggy_item (item_id, client_id)
SELECT DISTINCT ON (item_id) item_id, client_id
FROM finance.pluggy_account
ORDER BY item_id, created_at;

CREATE TABLE finance.investment (
  investment_id bigserial PRIMARY KEY,
  client_id   int  NOT NULL REFERENCES finance.client(client_id) ON DELETE CASCADE,
  item_id     uuid NOT NULL REFERENCES finance.pluggy_item(item_id) ON DELETE CASCADE,
  pluggy_investment_id uuid NOT NULL UNIQUE,
  name        text NOT NULL,
  type        text NOT NULL,
  subtype     text,
  -- Agrupamento usado no patrimônio.
  asset_class text NOT NULL CHECK (asset_class IN ('fixed', 'variable', 'funds')),
  code        text,
  issuer      text,
  quantity    numeric(24,8),
  -- Quanto foi aplicado; NULL quando a instituição não informa.
  invested    numeric(15,2),
  -- Valor líquido de hoje, já descontados os impostos.
  balance     numeric(15,2) NOT NULL,
  taxes       numeric(15,2),
  rate        numeric(12,4),
  rate_type   text,
  fixed_annual_rate numeric(12,4),
  last_month_rate   numeric(12,4),
  last_year_rate    numeric(12,4),
  purchase_date date,
  due_date    date,
  position_date date,
  is_closed   boolean NOT NULL DEFAULT false,
  -- Escolhas da pessoa: não contar, ou contar no lugar de um cadastro manual.
  is_hidden   boolean NOT NULL DEFAULT false,
  replaces_fixed_income_id    int REFERENCES finance.fixed_income(fixed_income_id) ON DELETE SET NULL,
  replaces_variable_income_id int REFERENCES finance.variable_income(variable_income_id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (replaces_fixed_income_id IS NULL OR replaces_variable_income_id IS NULL)
);

CREATE INDEX investment_client_idx ON finance.investment (client_id);
CREATE INDEX investment_item_idx ON finance.investment (item_id);
CREATE INDEX investment_replaces_fixed_idx ON finance.investment (replaces_fixed_income_id);
CREATE INDEX investment_replaces_variable_idx ON finance.investment (replaces_variable_income_id);

CREATE TABLE finance.investment_transaction (
  pluggy_transaction_id uuid PRIMARY KEY,
  investment_id bigint NOT NULL REFERENCES finance.investment(investment_id) ON DELETE CASCADE,
  date        date NOT NULL,
  type        text NOT NULL,
  -- Positivo entrou na posição (compra), negativo saiu (venda, imposto).
  amount      numeric(15,2) NOT NULL,
  quantity    numeric(24,8),
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX investment_transaction_investment_idx
  ON finance.investment_transaction (investment_id, date DESC);

ALTER TABLE finance.fixed_income
  ADD COLUMN current_value numeric(15,2) CHECK (current_value >= 0);
ALTER TABLE finance.variable_income
  ADD COLUMN current_value numeric(15,2) CHECK (current_value >= 0);

CREATE TRIGGER trg_pluggy_item_updated BEFORE UPDATE ON finance.pluggy_item
  FOR EACH ROW EXECUTE FUNCTION finance.tg_touch_updated_at();
CREATE TRIGGER trg_investment_updated BEFORE UPDATE ON finance.investment
  FOR EACH ROW EXECUTE FUNCTION finance.tg_touch_updated_at();

-- ---------------------------------------------------------------------------
-- Acesso
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, DELETE ON finance.pluggy_item TO authenticated;
-- As posições vêm do servidor; a pessoa só decide como cada uma conta.
GRANT SELECT ON finance.investment TO authenticated;
GRANT UPDATE (is_hidden, replaces_fixed_income_id, replaces_variable_income_id)
  ON finance.investment TO authenticated;
GRANT SELECT ON finance.investment_transaction TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON finance.pluggy_item TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON finance.investment TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON finance.investment_transaction TO service_role;
GRANT USAGE, SELECT ON SEQUENCE finance.investment_investment_id_seq TO service_role;

ALTER TABLE finance.pluggy_item ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.investment ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.investment_transaction ENABLE ROW LEVEL SECURITY;

CREATE POLICY pluggy_item_own ON finance.pluggy_item
  FOR ALL TO authenticated
  USING (client_id = (SELECT finance.current_client_id()))
  WITH CHECK (client_id = (SELECT finance.current_client_id()));

CREATE POLICY investment_own ON finance.investment
  FOR ALL TO authenticated
  USING (client_id = (SELECT finance.current_client_id()))
  WITH CHECK (
    client_id = (SELECT finance.current_client_id())
    AND (
      replaces_fixed_income_id IS NULL
      OR replaces_fixed_income_id IN (
        SELECT f.fixed_income_id FROM finance.fixed_income f
        WHERE f.client_id = (SELECT finance.current_client_id())
      )
    )
    AND (
      replaces_variable_income_id IS NULL
      OR replaces_variable_income_id IN (
        SELECT v.variable_income_id FROM finance.variable_income v
        WHERE v.client_id = (SELECT finance.current_client_id())
      )
    )
  );

CREATE POLICY investment_transaction_own ON finance.investment_transaction
  FOR SELECT TO authenticated
  USING (
    investment_id IN (
      SELECT i.investment_id FROM finance.investment i
      WHERE i.client_id = (SELECT finance.current_client_id())
    )
  );
