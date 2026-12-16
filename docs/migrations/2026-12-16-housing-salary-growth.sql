-- Aumento salarial da projeção: fixo (padrão 8% a.a.) ou CAGR histórico da categoria 47.
ALTER TABLE finance.housing_settings
  ADD COLUMN salary_growth_mode text NOT NULL DEFAULT 'fixed' CHECK (salary_growth_mode IN ('fixed','cagr')),
  ADD COLUMN salary_growth_annual numeric(6,4) NOT NULL DEFAULT 0.08;
