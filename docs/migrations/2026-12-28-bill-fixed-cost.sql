-- "Contar como custo fixo" na conta planejada. Desde 01/01/2027 o uso livre desconta
-- toda despesa que não for o pagamento de uma conta fixa; as macros do plano só valem
-- para os meses anteriores. As contas que já existem começam como fixas.

ALTER TABLE finance.planned_bill
  ADD COLUMN is_fixed boolean NOT NULL DEFAULT true;
