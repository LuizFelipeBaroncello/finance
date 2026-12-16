-- Aporte-meta dividido: % do salário para investimentos (protegido pela regra 1)
-- e % destinado à casa (entra no orçamento de moradia). Total padrão = 50%.
-- Base do patrimônio da regra 2: líquido (− dívida) ou bruto (como na planilha).
ALTER TABLE finance.housing_settings RENAME COLUMN my_contribution_pct TO invest_contribution_pct;
ALTER TABLE finance.housing_settings ALTER COLUMN invest_contribution_pct SET DEFAULT 0.30;
ALTER TABLE finance.housing_settings
  ADD COLUMN housing_contribution_pct numeric(6,4) NOT NULL DEFAULT 0.20,
  ADD COLUMN net_worth_basis text NOT NULL DEFAULT 'net' CHECK (net_worth_basis IN ('net','gross'));
