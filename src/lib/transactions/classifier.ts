import { createClient } from "@/lib/supabase/server";
import { findMatchingRule, normalizeText, sortRules, suggestTypeFromAmount } from "./rules";
import type {
  BankSource,
  ClassifiedRow,
  ParsedRow,
  ProvisionalRow,
  TransactionKind,
} from "./types";

type Rule = { rule_id: number; pattern: string; category_id: number; priority: number | null };
type AccountKeywords = { account_id: number; transfer_keywords: string[] };

export type ClassificationContext = {
  rules: Rule[];
  accounts: { account_id: number; transfer_keywords: string[] | null }[];
};

function matchesAnyKeyword(description: string, keywords: string[]): boolean {
  const text = normalizeText(description);
  return keywords.some((kw) => kw && text.includes(normalizeText(kw)));
}

export async function classifyRows(
  rows: ParsedRow[],
  source: BankSource,
  targetAccountId: number,
): Promise<ClassifiedRow[]> {
  const supabase = await createClient();

  const [{ data: rulesData }, { data: accountsData }] = await Promise.all([
    supabase
      .from("classification_rule")
      .select("rule_id, pattern, category_id, priority")
      .order("priority", { ascending: false }),
    supabase.from("account").select("account_id, transfer_keywords"),
  ]);

  return classifyRowsWith(rows, source, targetAccountId, {
    rules: rulesData ?? [],
    accounts: accountsData ?? [],
  });
}

export function classifyRowsWith<T extends ParsedRow>(
  rows: T[],
  source: BankSource,
  targetAccountId: number,
  context: ClassificationContext,
): (T & ClassifiedRow)[] {
  const rules = sortRules(context.rules);
  const otherAccounts: AccountKeywords[] = context.accounts
    .filter((a) => a.account_id !== targetAccountId)
    .map((a) => ({
      account_id: a.account_id,
      transfer_keywords: a.transfer_keywords ?? [],
    }));

  return rows.map((row): T & ClassifiedRow => {
    const isTransferToOwn = otherAccounts.some((a) =>
      matchesAnyKeyword(row.description, a.transfer_keywords),
    );

    if (isTransferToOwn) {
      return {
        ...row,
        suggestedType: "transfer",
        suggestedCategoryId: null,
        matchedRuleId: null,
        reason: "transfer-self",
      };
    }

    const suggestedType: TransactionKind = suggestTypeFromAmount(source, row.rawAmount);

    const rule = findMatchingRule(row.description, rules);
    if (rule) {
      return {
        ...row,
        suggestedType,
        suggestedCategoryId: rule.category_id,
        matchedRuleId: rule.rule_id,
        reason: "rule",
      };
    }

    return {
      ...row,
      suggestedType,
      suggestedCategoryId: null,
      matchedRuleId: null,
      reason: "unclassified",
    };
  });
}

export type ExistingRow = ParsedRow & {
  transId: number;
  accountId: number;
  existingType: TransactionKind;
};

export async function classifyExistingRows(
  rows: ExistingRow[],
): Promise<ProvisionalRow[]> {
  const supabase = await createClient();

  const [{ data: rulesData }, { data: accountsData }] = await Promise.all([
    supabase
      .from("classification_rule")
      .select("rule_id, pattern, category_id, priority")
      .order("priority", { ascending: false }),
    supabase.from("account").select("account_id, transfer_keywords"),
  ]);

  const rules: Rule[] = sortRules(rulesData ?? []);
  const allAccounts: AccountKeywords[] = (accountsData ?? []).map((a) => ({
    account_id: a.account_id,
    transfer_keywords: a.transfer_keywords ?? [],
  }));

  return rows.map((row) => {
    const otherAccounts = allAccounts.filter((a) => a.account_id !== row.accountId);
    const isTransferToOwn = otherAccounts.some((a) =>
      matchesAnyKeyword(row.description, a.transfer_keywords),
    );

    if (isTransferToOwn) {
      return {
        ...row,
        suggestedType: "transfer" as TransactionKind,
        suggestedCategoryId: null,
        matchedRuleId: null,
        reason: "transfer-self" as const,
      };
    }

    const rule = findMatchingRule(row.description, rules);
    if (rule) {
      return {
        ...row,
        suggestedType: row.existingType,
        suggestedCategoryId: rule.category_id,
        matchedRuleId: rule.rule_id,
        reason: "rule" as const,
      };
    }

    return {
      ...row,
      suggestedType: row.existingType,
      suggestedCategoryId: null,
      matchedRuleId: null,
      reason: "unclassified" as const,
    };
  });
}
