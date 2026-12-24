import { findMatchingRule, normalizeText, sortRules, type MatchableRule } from "./rules";
import type { ParsedRow, ProvisionalRow, TransactionKind } from "./types";

export type ExistingRow = ParsedRow & {
  transId: number;
  accountId: number;
  existingType: TransactionKind;
};

export function matchesAnyKeyword(description: string, keywords: string[]): boolean {
  const text = normalizeText(description);
  return keywords.some((kw) => kw && text.includes(normalizeText(kw)));
}

/** Parte pura da classificação de provisórias; roda no servidor e no navegador. */
export function classifyExistingRowsWith(
  rows: ExistingRow[],
  context: {
    rules: MatchableRule[];
    accounts: { account_id: number; transfer_keywords: string[] | null }[];
  },
): ProvisionalRow[] {
  const rules = sortRules(context.rules);

  return rows.map((row) => {
    const isTransferToOwn = context.accounts.some(
      (a) =>
        a.account_id !== row.accountId &&
        matchesAnyKeyword(row.description, a.transfer_keywords ?? []),
    );
    if (isTransferToOwn) {
      return {
        ...row,
        suggestedType: "transfer" as const,
        suggestedCategoryId: null,
        matchedRuleId: null,
        reason: "transfer-self" as const,
      };
    }

    const rule = findMatchingRule(row.description, rules);
    return {
      ...row,
      suggestedType: row.existingType,
      suggestedCategoryId: rule?.category_id ?? null,
      matchedRuleId: rule?.rule_id ?? null,
      reason: rule ? ("rule" as const) : ("unclassified" as const),
    };
  });
}
