-- Página "Próximo imóvel": premissas editáveis e snapshots mensais de posição.
-- Não altera tabelas existentes.

-- ---------------------------------------------------------------------------
-- Premissas (1 linha por cliente)
-- ---------------------------------------------------------------------------
CREATE TABLE finance.housing_settings (
  client_id bigint PRIMARY KEY REFERENCES finance.client(client_id) ON DELETE CASCADE,

  -- Venda / compra
  brokerage_pct                 numeric(6,4)  NOT NULL DEFAULT 0.06,
  purchase_costs_pct            numeric(6,4)  NOT NULL DEFAULT 0.025,
  use_fgts                      boolean       NOT NULL DEFAULT true,

  -- Financiamento
  interest_monthly              numeric(8,6)  NOT NULL DEFAULT 0.0095,
  insurance_monthly             numeric(8,6)  NOT NULL DEFAULT 0.00035,
  ltv_max                       numeric(6,4)  NOT NULL DEFAULT 0.80,
  max_installment_gross_pct     numeric(6,4)  NOT NULL DEFAULT 0.30,
  max_term_months               int           NOT NULL DEFAULT 420,
  payoff_deadline               date          NOT NULL DEFAULT '2041-12-01',

  -- Renda
  gross_income_monthly          numeric(14,2) NOT NULL DEFAULT 16000,
  partner_net_income_monthly    numeric(14,2) NOT NULL DEFAULT 0,
  partner_contribution_monthly  numeric(14,2) NOT NULL DEFAULT 0,
  my_contribution_pct           numeric(6,4)  NOT NULL DEFAULT 0.50,

  -- Custos do imóvel novo
  condo_iptu_mode               text          NOT NULL DEFAULT 'fixed' CHECK (condo_iptu_mode IN ('fixed','pct')),
  condo_iptu_fixed_monthly      numeric(14,2) NOT NULL DEFAULT 1200,
  condo_iptu_pct_annual         numeric(6,4)  NOT NULL DEFAULT 0.01,

  -- Regras
  reserve_months                int           NOT NULL DEFAULT 12,
  invested_target_pct           numeric(6,4)  NOT NULL DEFAULT 0.50,

  -- Projeção
  investment_return_annual          numeric(6,4) NOT NULL DEFAULT 0.105,
  current_home_appreciation_annual  numeric(6,4) NOT NULL DEFAULT 0.04,
  target_home_appreciation_annual   numeric(6,4) NOT NULL DEFAULT 0.07,
  inflation_annual                  numeric(6,4) NOT NULL DEFAULT 0.04,
  car_depreciation_annual           numeric(6,4) NOT NULL DEFAULT 0,
  fgts_return_annual                numeric(6,4) NOT NULL DEFAULT 0.03,
  fgts_deposit_pct_gross            numeric(6,4) NOT NULL DEFAULT 0.08,
  current_debt_amortization_monthly numeric(14,2) NOT NULL DEFAULT 0,
  contribution_window_months    int     NOT NULL DEFAULT 12 CHECK (contribution_window_months IN (12,24)),
  consider_raises               boolean NOT NULL DEFAULT true,
  salary_cagr_years             int     NOT NULL DEFAULT 3 CHECK (salary_cagr_years BETWEEN 1 AND 10),

  -- Histórico de gastos
  housing_category_ids          int[]   NOT NULL DEFAULT '{1,4}',
  spending_stat                 text    NOT NULL DEFAULT 'mean' CHECK (spending_stat IN ('mean','median')),
  ignore_outliers               boolean NOT NULL DEFAULT false,
  outlier_rule                  text    NOT NULL DEFAULT 'transaction' CHECK (outlier_rule IN ('transaction','month')),
  outlier_tx_threshold          numeric(14,2) NOT NULL DEFAULT 10000,
  outlier_month_factor          numeric(6,2)  NOT NULL DEFAULT 2.0,

  -- Alvo
  target_price                  numeric(14,2),

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON finance.housing_settings TO authenticated;
ALTER TABLE finance.housing_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY housing_settings_select_own ON finance.housing_settings
  FOR SELECT TO authenticated
  USING (client_id IN (SELECT client_id FROM finance.client WHERE auth_user_id = auth.uid()));
CREATE POLICY housing_settings_insert_own ON finance.housing_settings
  FOR INSERT TO authenticated
  WITH CHECK (client_id IN (SELECT client_id FROM finance.client WHERE auth_user_id = auth.uid()));
CREATE POLICY housing_settings_update_own ON finance.housing_settings
  FOR UPDATE TO authenticated
  USING (client_id IN (SELECT client_id FROM finance.client WHERE auth_user_id = auth.uid()))
  WITH CHECK (client_id IN (SELECT client_id FROM finance.client WHERE auth_user_id = auth.uid()));
CREATE POLICY housing_settings_delete_own ON finance.housing_settings
  FOR DELETE TO authenticated
  USING (client_id IN (SELECT client_id FROM finance.client WHERE auth_user_id = auth.uid()));

-- ---------------------------------------------------------------------------
-- Snapshot mensal da posição (atualizado pela página)
-- ---------------------------------------------------------------------------
CREATE TABLE finance.housing_snapshot (
  housing_snapshot_id bigserial PRIMARY KEY,
  client_id           bigint NOT NULL REFERENCES finance.client(client_id) ON DELETE CASCADE,
  snapshot_date       date   NOT NULL,
  invested_total      numeric(14,2) NOT NULL CHECK (invested_total >= 0),
  liquid_reserve      numeric(14,2) NOT NULL CHECK (liquid_reserve >= 0),
  current_home_value  numeric(14,2) NOT NULL CHECK (current_home_value >= 0),
  current_home_debt   numeric(14,2) NOT NULL CHECK (current_home_debt >= 0),
  car_value           numeric(14,2) NOT NULL CHECK (car_value >= 0),
  fgts_balance        numeric(14,2) NOT NULL CHECK (fgts_balance >= 0),
  notes               text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT housing_snapshot_unique_date UNIQUE (client_id, snapshot_date)
);

CREATE INDEX housing_snapshot_client_idx ON finance.housing_snapshot(client_id, snapshot_date DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON finance.housing_snapshot TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE finance.housing_snapshot_housing_snapshot_id_seq TO authenticated;
ALTER TABLE finance.housing_snapshot ENABLE ROW LEVEL SECURITY;

CREATE POLICY housing_snapshot_select_own ON finance.housing_snapshot
  FOR SELECT TO authenticated
  USING (client_id IN (SELECT client_id FROM finance.client WHERE auth_user_id = auth.uid()));
CREATE POLICY housing_snapshot_insert_own ON finance.housing_snapshot
  FOR INSERT TO authenticated
  WITH CHECK (client_id IN (SELECT client_id FROM finance.client WHERE auth_user_id = auth.uid()));
CREATE POLICY housing_snapshot_update_own ON finance.housing_snapshot
  FOR UPDATE TO authenticated
  USING (client_id IN (SELECT client_id FROM finance.client WHERE auth_user_id = auth.uid()))
  WITH CHECK (client_id IN (SELECT client_id FROM finance.client WHERE auth_user_id = auth.uid()));
CREATE POLICY housing_snapshot_delete_own ON finance.housing_snapshot
  FOR DELETE TO authenticated
  USING (client_id IN (SELECT client_id FROM finance.client WHERE auth_user_id = auth.uid()));
