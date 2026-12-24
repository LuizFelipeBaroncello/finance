import type { TransactionKind } from "@/lib/transactions/types";

export type Kind = TransactionKind;

export type Tx = {
  id: number;
  accountId: number;
  /** YYYY-MM-DD */
  date: string;
  description: string;
  /** Sempre positivo; o sentido vem de `type`. */
  amount: number;
  /** Valor como está no banco (transferências importadas podem ser negativas). */
  signed: number;
  type: Kind;
  categoryIds: number[];
};

export type Account = {
  id: number;
  name: string;
  description: string;
  institutionId: number;
  transferKeywords: string[];
};

export type Category = {
  id: number;
  name: string;
  type: Kind;
  macroId: number | null;
  parentId: number | null;
};

export type Macro = { id: number; name: string };

export type Rule = {
  rule_id: number;
  pattern: string;
  category_id: number;
  priority: number;
};
