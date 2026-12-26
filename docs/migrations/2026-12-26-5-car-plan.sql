-- Planejar o próximo carro (/new/proximo/carro): uma configuração por cliente.
-- O imóvel continua em housing_settings e housing_snapshot.

CREATE TABLE finance.car_plan (
  client_id bigint PRIMARY KEY REFERENCES finance.client(client_id) ON DELETE CASCADE,
  price           numeric(14,2) NOT NULL DEFAULT 0 CHECK (price >= 0),
  -- Valor do carro atual na troca; NULL usa o que está no patrimônio, 0 não troca.
  trade_in        numeric(14,2) CHECK (trade_in >= 0),
  saved           numeric(14,2) NOT NULL DEFAULT 0 CHECK (saved >= 0),
  monthly_saving  numeric(14,2) NOT NULL DEFAULT 0 CHECK (monthly_saving >= 0),
  -- Renda mensal; NULL usa a média do extrato.
  monthly_income  numeric(14,2) CHECK (monthly_income >= 0),
  max_income_pct  numeric(6,4) NOT NULL DEFAULT 0.15,
  purchase_costs_pct    numeric(6,4) NOT NULL DEFAULT 0.02,
  interest_monthly      numeric(8,6) NOT NULL DEFAULT 0.017,
  term_months           int NOT NULL DEFAULT 48 CHECK (term_months BETWEEN 1 AND 120),
  insurance_pct_annual  numeric(6,4) NOT NULL DEFAULT 0.05,
  tax_pct_annual        numeric(6,4) NOT NULL DEFAULT 0.04,
  running_monthly       numeric(14,2) NOT NULL DEFAULT 0 CHECK (running_monthly >= 0),
  depreciation_annual   numeric(6,4) NOT NULL DEFAULT 0.10,
  price_growth_annual   numeric(6,4) NOT NULL DEFAULT 0.04,
  return_annual         numeric(6,4) NOT NULL DEFAULT 0.10,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_car_plan_updated BEFORE UPDATE ON finance.car_plan
  FOR EACH ROW EXECUTE FUNCTION finance.tg_touch_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON finance.car_plan TO authenticated;

ALTER TABLE finance.car_plan ENABLE ROW LEVEL SECURITY;

CREATE POLICY car_plan_own ON finance.car_plan
  FOR ALL TO authenticated
  USING (client_id = (SELECT finance.current_client_id()))
  WITH CHECK (client_id = (SELECT finance.current_client_id()));
