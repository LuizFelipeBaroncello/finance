-- Padrão da base do patrimônio = como a planilha de objetivos (sem descontar dívida).
ALTER TABLE finance.housing_settings ALTER COLUMN net_worth_basis SET DEFAULT 'gross';
COMMENT ON COLUMN finance.housing_settings.net_worth_basis IS 'gross = como a planilha (investido+FGTS + imóvel + carro, sem descontar dívida); net = descontando a dívida';
COMMENT ON COLUMN finance.housing_snapshot.invested_total IS 'Investimentos SEM o FGTS (FGTS fica em fgts_balance)';
