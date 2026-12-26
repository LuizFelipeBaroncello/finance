-- Aviso no dia da conta (GET /api/cron/bills, uma vez por dia).
-- push_subscription: aparelhos que aceitaram receber notificação.
-- bill_notice: avisos já enviados, para uma nova execução não repetir.

CREATE TABLE finance.push_subscription (
  push_subscription_id bigserial PRIMARY KEY,
  client_id  bigint NOT NULL REFERENCES finance.client(client_id) ON DELETE CASCADE,
  endpoint   text NOT NULL,
  p256dh     text NOT NULL,
  auth       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (client_id, endpoint)
);

CREATE TABLE finance.bill_notice (
  planned_bill_id bigint NOT NULL REFERENCES finance.planned_bill(planned_bill_id) ON DELETE CASCADE,
  month   date NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (planned_bill_id, month)
);

CREATE TRIGGER trg_push_subscription_updated BEFORE UPDATE ON finance.push_subscription
  FOR EACH ROW EXECUTE FUNCTION finance.tg_touch_updated_at();

-- ---------------------------------------------------------------------------
-- Acesso
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON finance.push_subscription TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE finance.push_subscription_push_subscription_id_seq TO authenticated;

ALTER TABLE finance.push_subscription ENABLE ROW LEVEL SECURITY;
-- Sem policy de propósito: só o servidor (service_role) lê e grava.
ALTER TABLE finance.bill_notice ENABLE ROW LEVEL SECURITY;

CREATE POLICY push_subscription_own ON finance.push_subscription
  FOR ALL TO authenticated
  USING (client_id = (SELECT finance.current_client_id()))
  WITH CHECK (client_id = (SELECT finance.current_client_id()));

-- O cron não tem sessão de usuário: lê as contas de todos e limpa os aparelhos
-- que cancelaram a notificação.
GRANT SELECT ON finance.planned_bill TO service_role;
GRANT SELECT ON finance.planned_bill_month TO service_role;
GRANT SELECT, DELETE ON finance.push_subscription TO service_role;
GRANT SELECT, INSERT, DELETE ON finance.bill_notice TO service_role;
