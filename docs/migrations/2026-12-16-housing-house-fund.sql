-- Entrada só do "fundo casa" (destino casa = 20% do salário), além de venda + FGTS.
ALTER TABLE finance.housing_settings
  ADD COLUMN down_payment_source text NOT NULL DEFAULT 'house_fund' CHECK (down_payment_source IN ('house_fund','all'));
ALTER TABLE finance.housing_snapshot
  ADD COLUMN house_fund numeric(14,2) NOT NULL DEFAULT 0 CHECK (house_fund >= 0);
COMMENT ON COLUMN finance.housing_snapshot.invested_total IS 'Investimentos SEM o FGTS e SEM o fundo casa';
