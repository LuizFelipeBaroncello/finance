-- Criar categoria ou conta falhava com "permission denied for sequence": as tabelas
-- aceitavam INSERT de quem está logado, mas o id vem de uma sequência sem permissão.
-- As outras sequências já tinham sido liberadas em 2026-04-05.

GRANT USAGE, SELECT ON SEQUENCE
  finance.account_account_id_seq,
  finance.category_category_id_seq
TO authenticated;
