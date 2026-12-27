-- O aviso no dia da conta passou a ser só dentro do app (sino com contador). Saem
-- as tabelas do push, criadas em 2026-12-26-2 e nunca usadas, e o acesso do cron.

DROP TABLE finance.bill_notice;
DROP TABLE finance.push_subscription;

REVOKE SELECT ON finance.planned_bill FROM service_role;
REVOKE SELECT ON finance.planned_bill_month FROM service_role;
