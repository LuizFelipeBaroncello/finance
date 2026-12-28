-- Divisão das contas da casa pelos salários (/new/planejar/dividir).
-- planned_bill.is_house: a conta entra na divisão.
-- house_split: os dois salários; uma linha por cliente.

ALTER TABLE finance.planned_bill
  ADD COLUMN is_house boolean NOT NULL DEFAULT false;

CREATE TABLE finance.house_split (
  client_id bigint PRIMARY KEY REFERENCES finance.client(client_id) ON DELETE CASCADE,
  my_salary      numeric(14,2) NOT NULL CHECK (my_salary > 0),
  partner_name   text NOT NULL CHECK (btrim(partner_name) <> ''),
  partner_salary numeric(14,2) NOT NULL CHECK (partner_salary > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_house_split_updated BEFORE UPDATE ON finance.house_split
  FOR EACH ROW EXECUTE FUNCTION finance.tg_touch_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON finance.house_split TO authenticated;

ALTER TABLE finance.house_split ENABLE ROW LEVEL SECURITY;

CREATE POLICY house_split_own ON finance.house_split
  FOR ALL TO authenticated
  USING (client_id = (SELECT finance.current_client_id()))
  WITH CHECK (client_id = (SELECT finance.current_client_id()));
