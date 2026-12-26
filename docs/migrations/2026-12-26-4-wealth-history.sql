-- Histórico do patrimônio: uma foto por dia em que algo mudou.
-- A foto é tirada por trigger, então vale para qualquer tela (nova ou antiga) e para
-- a importação do Pluggy. Quem consulta um dia sem foto usa a última anterior.
-- As contas aqui têm de bater com src/app/new/_lib/wealth.ts.

CREATE TABLE finance.wealth_snapshot (
  client_id     bigint NOT NULL REFERENCES finance.client(client_id) ON DELETE CASCADE,
  snapshot_date date NOT NULL,
  fixed       numeric(15,2) NOT NULL DEFAULT 0,
  variable    numeric(15,2) NOT NULL DEFAULT 0,
  funds       numeric(15,2) NOT NULL DEFAULT 0,
  real_estate numeric(15,2) NOT NULL DEFAULT 0,
  vehicles    numeric(15,2) NOT NULL DEFAULT 0,
  debts       numeric(15,2) NOT NULL DEFAULT 0,
  -- Quanto foi aplicado no que está em fixed + variable + funds.
  invested    numeric(15,2) NOT NULL DEFAULT 0,
  -- Valor de cada item no dia: [{"k":"fixed","id":1,"n":"CDB","v":1100,"c":1000}].
  items       jsonb NOT NULL DEFAULT '[]',
  -- manual: registro de uma data passada, digitado pela pessoa.
  source      text NOT NULL DEFAULT 'auto' CHECK (source IN ('auto', 'manual')),
  notes       text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (client_id, snapshot_date)
);

CREATE TRIGGER trg_wealth_snapshot_updated BEFORE UPDATE ON finance.wealth_snapshot
  FOR EACH ROW EXECUTE FUNCTION finance.tg_touch_updated_at();

CREATE FUNCTION finance.take_wealth_snapshot(p_client_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  -- Apagar o cliente apaga os itens em cascata, e cada um dispararia uma foto.
  IF NOT EXISTS (SELECT 1 FROM finance.client c WHERE c.client_id = p_client_id) THEN
    RETURN;
  END IF;

  INSERT INTO finance.wealth_snapshot AS s (
    client_id, snapshot_date, fixed, variable, funds, real_estate, vehicles, debts, invested, items
  )
  SELECT
    p_client_id,
    (now() AT TIME ZONE 'America/Sao_Paulo')::date,
    COALESCE(sum(w.value) FILTER (WHERE w.class = 'fixed'), 0),
    COALESCE(sum(w.value) FILTER (WHERE w.class = 'variable'), 0),
    COALESCE(sum(w.value) FILTER (WHERE w.class = 'funds'), 0),
    COALESCE(sum(w.value) FILTER (WHERE w.class = 'real_estate'), 0),
    COALESCE(sum(w.value) FILTER (WHERE w.class = 'vehicles'), 0),
    COALESCE(sum(w.value) FILTER (WHERE w.class = 'debts'), 0),
    COALESCE(sum(w.cost) FILTER (WHERE w.class IN ('fixed', 'variable', 'funds')), 0),
    COALESCE(
      jsonb_agg(
        jsonb_build_object('k', w.kind, 'id', w.id, 'n', w.name, 'v', w.value, 'c', w.cost)
        ORDER BY w.kind, w.id
      ),
      '[]'
    )
  FROM (
    SELECT 'fixed' AS kind, 'fixed' AS class, f.fixed_income_id::bigint AS id, f.name,
           COALESCE(f.current_value, f.invested_amount) AS value, f.invested_amount AS cost
    FROM finance.fixed_income f
    WHERE f.client_id = p_client_id AND NOT f.is_redeemed
      AND NOT EXISTS (
        SELECT 1 FROM finance.investment i
        WHERE i.replaces_fixed_income_id = f.fixed_income_id AND NOT i.is_closed AND NOT i.is_hidden
      )
    UNION ALL
    SELECT 'variable', 'variable', v.variable_income_id, v.name,
           COALESCE(v.current_value, v.total_invested), v.total_invested
    FROM finance.variable_income v
    WHERE v.client_id = p_client_id AND NOT v.is_sold
      AND NOT EXISTS (
        SELECT 1 FROM finance.investment i
        WHERE i.replaces_variable_income_id = v.variable_income_id AND NOT i.is_closed AND NOT i.is_hidden
      )
    UNION ALL
    SELECT 'investment', i.asset_class, i.investment_id, i.name,
           i.balance, COALESCE(i.invested, i.balance)
    FROM finance.investment i
    WHERE i.client_id = p_client_id AND NOT i.is_closed AND NOT i.is_hidden
    UNION ALL
    SELECT 'realEstate', 'real_estate', r.real_estate_id, r.name,
           COALESCE(r.current_estimated_value, r.purchase_price), r.purchase_price
    FROM finance.real_estate r
    WHERE r.client_id = p_client_id AND NOT r.is_sold
    UNION ALL
    SELECT 'vehicles', 'vehicles', h.vehicle_id, h.name,
           COALESCE(h.current_estimated_value, h.purchase_price), h.purchase_price
    FROM finance.vehicle h
    WHERE h.client_id = p_client_id AND NOT h.is_sold
    UNION ALL
    SELECT 'liabilities', 'debts', l.liability_id, l.name, l.outstanding_balance, l.original_amount
    FROM finance.liability l
    WHERE l.client_id = p_client_id AND NOT l.is_paid_off
  ) w
  ON CONFLICT (client_id, snapshot_date) DO UPDATE SET
    fixed = EXCLUDED.fixed,
    variable = EXCLUDED.variable,
    funds = EXCLUDED.funds,
    real_estate = EXCLUDED.real_estate,
    vehicles = EXCLUDED.vehicles,
    debts = EXCLUDED.debts,
    invested = EXCLUDED.invested,
    items = EXCLUDED.items,
    source = 'auto';
END;
$function$;

CREATE FUNCTION finance.tg_wealth_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  PERFORM finance.take_wealth_snapshot(COALESCE(NEW.client_id, OLD.client_id));
  RETURN NULL;
END;
$function$;

-- Sem isto, qualquer pessoa logada poderia tirar foto do patrimônio de outra.
REVOKE ALL ON FUNCTION finance.take_wealth_snapshot(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION finance.tg_wealth_snapshot() FROM PUBLIC;

CREATE TRIGGER trg_fixed_income_snapshot AFTER INSERT OR UPDATE OR DELETE ON finance.fixed_income
  FOR EACH ROW EXECUTE FUNCTION finance.tg_wealth_snapshot();
CREATE TRIGGER trg_variable_income_snapshot AFTER INSERT OR UPDATE OR DELETE ON finance.variable_income
  FOR EACH ROW EXECUTE FUNCTION finance.tg_wealth_snapshot();
CREATE TRIGGER trg_investment_snapshot AFTER INSERT OR UPDATE OR DELETE ON finance.investment
  FOR EACH ROW EXECUTE FUNCTION finance.tg_wealth_snapshot();
CREATE TRIGGER trg_real_estate_snapshot AFTER INSERT OR UPDATE OR DELETE ON finance.real_estate
  FOR EACH ROW EXECUTE FUNCTION finance.tg_wealth_snapshot();
CREATE TRIGGER trg_vehicle_snapshot AFTER INSERT OR UPDATE OR DELETE ON finance.vehicle
  FOR EACH ROW EXECUTE FUNCTION finance.tg_wealth_snapshot();
CREATE TRIGGER trg_liability_snapshot AFTER INSERT OR UPDATE OR DELETE ON finance.liability
  FOR EACH ROW EXECUTE FUNCTION finance.tg_wealth_snapshot();

GRANT SELECT, INSERT, UPDATE, DELETE ON finance.wealth_snapshot TO authenticated;

ALTER TABLE finance.wealth_snapshot ENABLE ROW LEVEL SECURITY;

CREATE POLICY wealth_snapshot_own ON finance.wealth_snapshot
  FOR ALL TO authenticated
  USING (client_id = (SELECT finance.current_client_id()))
  WITH CHECK (client_id = (SELECT finance.current_client_id()));

-- Primeira foto: o histórico começa hoje, não na próxima edição.
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT client_id FROM finance.fixed_income
    UNION SELECT client_id FROM finance.variable_income
    UNION SELECT client_id FROM finance.real_estate
    UNION SELECT client_id FROM finance.vehicle
    UNION SELECT client_id FROM finance.liability
  LOOP
    PERFORM finance.take_wealth_snapshot(c.client_id);
  END LOOP;
END $$;
