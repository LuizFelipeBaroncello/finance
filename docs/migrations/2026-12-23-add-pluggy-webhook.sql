-- Webhook do Pluggy: tudo que chega vira transação provisória (staging), revisada
-- em /transactions/review.
-- pluggy_account: liga cada conta do Pluggy (banco ou cartão) a uma conta do app.
-- pluggy_transaction: registro do que já passou pelo staging. Sobrevive ao descarte
--   na revisão (trans_id vira NULL), então um reenvio não traz a transação de volta.
-- pluggy_webhook_event: eventos recebidos, para idempotência e nova tentativa.

CREATE TABLE finance.pluggy_account (
  pluggy_account_id uuid PRIMARY KEY,
  item_id     uuid NOT NULL,
  client_id   int  NOT NULL REFERENCES finance.client(client_id) ON DELETE CASCADE,
  account_id  int  REFERENCES finance.account(account_id) ON DELETE SET NULL,
  name        text NOT NULL,
  type        text NOT NULL CHECK (type IN ('BANK', 'CREDIT')),
  number      text,
  import_from date NOT NULL,
  last_synced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX pluggy_account_client_idx ON finance.pluggy_account (client_id);
CREATE INDEX pluggy_account_item_idx ON finance.pluggy_account (item_id);
CREATE INDEX pluggy_account_account_idx ON finance.pluggy_account (account_id);

CREATE TRIGGER trg_pluggy_account_updated
  BEFORE UPDATE ON finance.pluggy_account
  FOR EACH ROW EXECUTE FUNCTION finance.tg_touch_updated_at();

CREATE TABLE finance.pluggy_transaction (
  pluggy_transaction_id uuid PRIMARY KEY,
  pluggy_account_id     uuid NOT NULL,
  trans_id              int UNIQUE REFERENCES finance.transaction(trans_id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX pluggy_transaction_account_idx ON finance.pluggy_transaction (pluggy_account_id);

CREATE TABLE finance.pluggy_webhook_event (
  event_id    text PRIMARY KEY,
  event       text NOT NULL,
  payload     jsonb NOT NULL,
  status      text NOT NULL DEFAULT 'received'
              CHECK (status IN ('received', 'processed', 'ignored', 'unlinked', 'failed')),
  error       text,
  received_at     timestamptz NOT NULL DEFAULT now(),
  last_attempt_at timestamptz
);

CREATE INDEX pluggy_webhook_event_pending_idx
  ON finance.pluggy_webhook_event (received_at)
  WHERE status IN ('received', 'failed');

-- ---------------------------------------------------------------------------
-- Acesso
-- ---------------------------------------------------------------------------
ALTER TABLE finance.pluggy_account ENABLE ROW LEVEL SECURITY;
-- Sem policies de propósito: só o servidor (service_role) lê e grava nestas duas.
ALTER TABLE finance.pluggy_transaction ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.pluggy_webhook_event ENABLE ROW LEVEL SECURITY;

CREATE POLICY pluggy_account_own ON finance.pluggy_account
  FOR ALL TO authenticated
  USING (client_id = (SELECT finance.current_client_id()))
  WITH CHECK (
    client_id = (SELECT finance.current_client_id())
    AND (
      account_id IS NULL
      OR account_id IN (
        SELECT a.account_id FROM finance.account a
        WHERE a.client_id = (SELECT finance.current_client_id())
      )
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON finance.pluggy_account TO authenticated;

-- O webhook não tem sessão de usuário, então usa a service_role, que hoje não
-- enxerga o schema finance. Só o necessário para gravar no staging.
GRANT USAGE ON SCHEMA finance TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON finance.pluggy_account TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON finance.pluggy_transaction TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON finance.pluggy_webhook_event TO service_role;
GRANT SELECT ON finance.account TO service_role;
GRANT SELECT ON finance.classification_rule TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON finance.transaction TO service_role;
GRANT SELECT, INSERT ON finance.re_category_transaction TO service_role;
GRANT USAGE, SELECT ON SEQUENCE finance.transaction_trans_id_seq TO service_role;

-- ---------------------------------------------------------------------------
-- Staging
-- ---------------------------------------------------------------------------
-- Insere o que é novo e atualiza o que ainda está provisório. Transação já
-- confirmada ou descartada na revisão nunca é alterada.
CREATE FUNCTION finance.stage_pluggy_transactions(p_pluggy_account_id uuid, p_rows jsonb)
RETURNS TABLE (inserted int, updated int)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_account_id int;
  v_trans_id   int;
  r            record;
BEGIN
  inserted := 0;
  updated := 0;

  -- O lock serializa entregas simultâneas da mesma conta.
  SELECT pa.account_id INTO v_account_id
  FROM finance.pluggy_account pa
  WHERE pa.pluggy_account_id = p_pluggy_account_id
  FOR UPDATE;

  IF v_account_id IS NULL THEN
    RAISE EXCEPTION 'Conta Pluggy % sem conta de destino', p_pluggy_account_id;
  END IF;

  -- Se a conta de destino mudou, leva junto o que ainda está em revisão.
  UPDATE finance.transaction t
  SET account_id = v_account_id
  FROM finance.pluggy_transaction pt
  WHERE pt.pluggy_account_id = p_pluggy_account_id
    AND pt.trans_id = t.trans_id
    AND t.is_provisional
    AND t.account_id <> v_account_id;

  FOR r IN
    SELECT * FROM jsonb_to_recordset(p_rows) AS x(
      id uuid, date date, description text, amount numeric,
      type finance.transaction_type, category_id int
    )
  LOOP
    INSERT INTO finance.pluggy_transaction (pluggy_transaction_id, pluggy_account_id)
    VALUES (r.id, p_pluggy_account_id)
    ON CONFLICT (pluggy_transaction_id) DO NOTHING;

    IF FOUND THEN
      INSERT INTO finance.transaction (account_id, date, description, amount, type, is_provisional)
      VALUES (v_account_id, r.date, r.description, r.amount, r.type, true)
      RETURNING trans_id INTO v_trans_id;

      UPDATE finance.pluggy_transaction
      SET trans_id = v_trans_id
      WHERE pluggy_transaction_id = r.id;

      IF r.category_id IS NOT NULL THEN
        INSERT INTO finance.re_category_transaction (trans_id, category_id)
        VALUES (v_trans_id, r.category_id);
      END IF;

      inserted := inserted + 1;
    ELSE
      UPDATE finance.transaction t
      SET date = r.date, description = r.description, amount = r.amount
      FROM finance.pluggy_transaction pt
      WHERE pt.pluggy_transaction_id = r.id
        AND pt.pluggy_account_id = p_pluggy_account_id
        AND pt.trans_id = t.trans_id
        AND t.is_provisional
        AND (t.date::date, t.description, t.amount)
            IS DISTINCT FROM (r.date, r.description, r.amount);

      IF FOUND THEN
        updated := updated + 1;
      END IF;
    END IF;
  END LOOP;

  UPDATE finance.pluggy_account
  SET last_synced_at = now()
  WHERE pluggy_account_id = p_pluggy_account_id;

  RETURN NEXT;
END;
$$;

-- transactions/deleted: o banco apagou a transação. Remove só o que ainda não
-- foi confirmado.
CREATE FUNCTION finance.discard_pluggy_transactions(p_pluggy_account_id uuid, p_ids uuid[])
RETURNS int
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH removed AS (
    DELETE FROM finance.transaction t
    USING finance.pluggy_transaction pt
    WHERE pt.pluggy_account_id = p_pluggy_account_id
      AND pt.pluggy_transaction_id = ANY (p_ids)
      AND pt.trans_id = t.trans_id
      AND t.is_provisional
    RETURNING t.trans_id
  )
  SELECT count(*)::int FROM removed;
$$;

REVOKE ALL ON FUNCTION finance.stage_pluggy_transactions(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION finance.discard_pluggy_transactions(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION finance.stage_pluggy_transactions(uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION finance.discard_pluggy_transactions(uuid, uuid[]) TO service_role;
