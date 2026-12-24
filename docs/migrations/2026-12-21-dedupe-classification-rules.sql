-- Limpeza opcional das regras de classificação com padrão repetido.
-- NÃO aplicada. Rode primeiro o SELECT para conferir; o DELETE mantém, em cada
-- grupo de padrão igual (sem diferenciar caixa/espaços), a regra mais nova, que é
-- a mesma que o classificador passa a usar depois do fix de ordenação.
-- Em 21/12/2026 eram 26 grupos; só "savas" tinha categorias diferentes.

-- 1) Conferir
select lower(trim(pattern)) as padrao,
       count(*)              as regras,
       count(distinct category_id) as categorias,
       max(rule_id)          as fica
from finance.classification_rule
group by 1
having count(*) > 1
order by categorias desc, regras desc;

-- 2) Apagar as cópias antigas
-- delete from finance.classification_rule r
-- using (
--   select rule_id,
--          row_number() over (partition by client_id, lower(trim(pattern)) order by rule_id desc) as rn
--   from finance.classification_rule
-- ) d
-- where r.rule_id = d.rule_id and d.rn > 1;
