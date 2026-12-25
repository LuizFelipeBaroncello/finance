"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  ChevronRight,
  History,
  House,
  Landmark,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Shapes,
  Wallet,
  Wand2,
} from "lucide-react";
import { logout } from "@/app/(auth)/actions";
import { addPluggyItem, linkPluggyAccount } from "@/app/(app)/accounts/pluggy-actions";
import { useCurrencyVisibility } from "@/lib/currency";
import { todayInAppTz } from "@/lib/dates";
import { normalizeText } from "@/lib/transactions/rules";
import { db } from "../_data/db";
import { deleteRow, saveRow, saveRule, updateRule, useSave } from "../_data/mutations";
import {
  keys,
  pluggyQuery,
  useInstitutions,
  useLookups,
  useProfile,
  useProvisionalCount,
  useRules,
} from "../_data/queries";
import { addDays } from "../_lib/periods";
import type { Account, Category, Kind, Rule } from "../_lib/types";
import { CategoryTile, macroColor } from "../_ui/category";
import { CategoryPicker } from "../_ui/category-picker";
import {
  Button,
  Card,
  Chip,
  ConfirmButton,
  Empty,
  Field,
  Gate,
  Row,
  Segmented,
  Select,
  Skeleton,
  Tag,
  TextInput,
  Toggle,
} from "../_ui/kit";
import { ThemePicker } from "../_ui/nav";
import { PageHeader } from "../_ui/page";
import { go, useRoute } from "../_ui/router";
import { Sheet, useSheet } from "../_ui/sheet";
import { toast } from "../_ui/toast";
import { categoryColor } from "../_ui/tx-row";

export default function SettingsScreen() {
  const { sub } = useRoute();
  return (
    <div className="mx-auto max-w-3xl">
      {sub === "contas" ? (
        <Accounts />
      ) : sub === "categorias" ? (
        <Categories />
      ) : sub === "regras" ? (
        <Rules />
      ) : sub === "instituicoes" ? (
        <Institutions />
      ) : (
        <Main />
      )}
    </div>
  );
}

const plural = (n: number | undefined, one: string, many: string) =>
  n === undefined ? "" : `${n} ${n === 1 ? one : many}`;

function Icon({ children }: { children: React.ReactNode }) {
  return <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-n-sunk">{children}</span>;
}

function Main() {
  const profile = useProfile();
  const lookups = useLookups();
  const rules = useRules();
  const institutions = useInstitutions();
  const { hidden, toggle } = useCurrencyVisibility();
  const linkClass =
    "-mx-2.5 flex min-h-[60px] items-center gap-3 rounded-2xl px-2.5 py-2 text-[16px] font-medium transition hover:bg-n-sunk";
  return (
    <>
      <PageHeader title="Ajustes" sub={profile.data?.email} back="/new" />
      <div className="space-y-3 lg:space-y-4">
        <Card className="py-3">
          <Row
            icon={<Icon><Landmark className="size-5" /></Icon>}
            title="Patrimônio"
            detail="Investimentos, bens e dívidas"
            chevron
            onClick={() => go("/new/patrimonio")}
          />
        </Card>
        <Card className="py-3">
          <Row
            icon={<Icon><Wallet className="size-5" /></Icon>}
            title="Contas e bancos conectados"
            detail={plural(lookups.accounts.length, "conta", "contas")}
            chevron
            onClick={() => go("/new/ajustes/contas")}
          />
          <Row
            icon={<Icon><Shapes className="size-5" /></Icon>}
            title="Categorias"
            detail={plural(lookups.categories.length, "categoria", "categorias")}
            chevron
            onClick={() => go("/new/ajustes/categorias")}
          />
          <Row
            icon={<Icon><Wand2 className="size-5" /></Icon>}
            title="Regras automáticas"
            detail={plural(rules.data?.length, "regra", "regras")}
            chevron
            onClick={() => go("/new/ajustes/regras")}
          />
          <Row
            icon={<Icon><Building2 className="size-5" /></Icon>}
            title="Instituições"
            detail={plural(institutions.data?.length, "instituição", "instituições")}
            chevron
            onClick={() => go("/new/ajustes/instituicoes")}
          />
        </Card>
        <Card className="space-y-2 pb-3">
          <ThemePicker />
          <Toggle
            label="Esconder valores"
            hint="Vale para todas as telas deste aparelho"
            checked={hidden}
            onChange={toggle}
          />
        </Card>
        <Card className="py-3">
          <Link href="/next-home" className={linkClass}>
            <Icon><House className="size-5" /></Icon>
            <span className="flex-1">Próximo imóvel</span>
            <span className="text-[13px] font-normal text-n-ink-2">versão antiga</span>
          </Link>
          <Link href="/dashboard" className={linkClass}>
            <Icon><History className="size-5" /></Icon>
            <span className="flex-1">Abrir a versão antiga</span>
            <ChevronRight className="-mr-1 size-4 text-n-ink-3" />
          </Link>
          <form action={logout}>
            <button type="submit" className={`${linkClass} w-[calc(100%+1.25rem)] text-n-bad`}>
              <Icon><LogOut className="size-5" /></Icon> Sair
            </button>
          </form>
        </Card>
      </div>
    </>
  );
}

/* ── Peças comuns dos cadastros ─────────────────────────────────────────── */

function AddButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <Button size="lg" onClick={onClick}>
      <Plus className="size-5" /> {children}
    </Button>
  );
}

function Footer({
  problem,
  pending,
  onSave,
  onDelete,
}: {
  problem: string | null;
  pending: boolean;
  onSave: () => void;
  onDelete?: () => void;
}) {
  return (
    <div className="flex gap-2">
      {onDelete && (
        <ConfirmButton className="h-13" confirm="Excluir mesmo?" disabled={pending} onConfirm={onDelete}>
          Excluir
        </ConfirmButton>
      )}
      <Button size="lg" tone="accent" className="min-w-0 flex-1" disabled={!!problem || pending} onClick={onSave}>
        {problem ?? "Salvar"}
      </Button>
    </div>
  );
}

function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-n-ink-2" />
      <TextInput
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={label}
        aria-label={label}
        className="rounded-full bg-n-card pl-11"
      />
    </div>
  );
}

type SheetProps = { open: boolean; onClose: () => void };

/* ── Contas ─────────────────────────────────────────────────────────────── */

function Accounts() {
  const lookups = useLookups();
  const institutions = useInstitutions();
  const edit = useSheet<{ account: Account | null }>();
  const institution = new Map((institutions.data ?? []).map((i) => [i.institution_id, i.name]));
  return (
    <>
      <PageHeader title="Contas" back="/new/ajustes" />
      <div className="space-y-3 lg:space-y-4">
        <Gate on={[...lookups.queries, institutions]}>
          <Card className="py-3">
            {lookups.accounts.length === 0 ? (
              <Empty title="Nenhuma conta">
                {institutions.data?.length === 0
                  ? "Cadastre primeiro a instituição, em Ajustes."
                  : "Cadastre a conta ou o cartão onde as transações acontecem."}
              </Empty>
            ) : (
              lookups.accounts.map((a) => (
                <Row
                  key={a.id}
                  icon={<Icon><Wallet className="size-5" /></Icon>}
                  title={a.name}
                  detail={[institution.get(a.institutionId), a.description].filter(Boolean).join(" · ")}
                  chevron
                  onClick={() => edit.show({ account: a })}
                />
              ))
            )}
          </Card>
          <AddButton onClick={() => edit.show({ account: null })}>Nova conta</AddButton>
          <Connections accounts={lookups.accounts} />
        </Gate>
      </div>
      {edit.value && (
        <AccountSheet key={edit.key} open={edit.open} onClose={edit.close} account={edit.value.account} />
      )}
    </>
  );
}

function AccountSheet({ open, onClose, account }: SheetProps & { account: Account | null }) {
  const institutions = useInstitutions();
  const { run, pending } = useSave();
  const [draft, setDraft] = useState({
    account_name: account?.name ?? "",
    description: account?.description ?? "",
    institution_id: account ? String(account.institutionId) : "",
  });

  async function save() {
    const saved = await run(
      (qc) =>
        saveRow(qc, "account", account?.id ?? null, {
          account_name: draft.account_name.trim(),
          description: draft.description.trim(),
          institution_id: Number(draft.institution_id),
        }),
      { invalidate: [keys.accounts], done: "Conta salva" },
    );
    if (saved) onClose();
  }

  async function remove() {
    if (!account) return;
    const removed = await run(
      async () => {
        // Excluir a conta levaria junto o histórico dela; melhor barrar aqui.
        const { count, error } = await db()
          .from("transaction")
          .select("trans_id", { count: "exact", head: true })
          .eq("account_id", account.id);
        if (error) throw new Error(error.message);
        if (count) {
          throw new Error(`Esta conta tem ${plural(count, "transação", "transações")}. Mova ou exclua antes.`);
        }
        await deleteRow("account", account.id);
      },
      { invalidate: [keys.accounts], done: "Conta excluída" },
    );
    if (removed) onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={account ? "Editar conta" : "Nova conta"}
      footer={
        <Footer
          problem={!draft.account_name.trim() ? "Informe o nome" : !draft.institution_id ? "Escolha a instituição" : null}
          pending={pending}
          onSave={save}
          onDelete={account ? remove : undefined}
        />
      }
    >
      <div className="space-y-5">
        <Field label="Nome">
          {(id) => (
            <TextInput
              id={id}
              value={draft.account_name}
              onChange={(e) => setDraft({ ...draft, account_name: e.target.value })}
              placeholder="Ex.: Cartão de crédito"
            />
          )}
        </Field>
        <Field label="Instituição">
          {(id) => (
            <Select
              id={id}
              placeholder="Escolha"
              value={draft.institution_id}
              onChange={(e) => setDraft({ ...draft, institution_id: e.target.value })}
              options={(institutions.data ?? []).map((i) => ({ value: String(i.institution_id), label: i.name }))}
            />
          )}
        </Field>
        <Field label="Descrição">
          {(id) => (
            <TextInput
              id={id}
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              placeholder="Opcional"
            />
          )}
        </Field>
      </div>
    </Sheet>
  );
}

function Connections({ accounts }: { accounts: Account[] }) {
  const qc = useQueryClient();
  const links = useQuery(pluggyQuery);
  const review = useProvisionalCount();
  const add = useSheet();
  const [busy, setBusy] = useState<string | null>(null);

  async function link(id: string, accountId: number | null) {
    setBusy(id);
    try {
      const result = await linkPluggyAccount(id, accountId);
      if (result.error) toast(result.error, "error");
      else if (accountId === null) toast("Essa conta não será mais importada");
      else toast(result.staged ? `${plural(result.staged, "transação nova", "transações novas")} para revisar` : "Nenhuma transação nova");
    } catch (e) {
      toast(e instanceof Error ? e.message : "O Pluggy não respondeu.", "error");
    } finally {
      setBusy(null);
      void qc.invalidateQueries({ queryKey: keys.pluggy });
      void qc.invalidateQueries({ queryKey: keys.provisional });
    }
  }

  return (
    <Gate on={[links]} fallback={<Skeleton className="h-40" />}>
      <Card
        title="Bancos conectados"
        action={
          <Button tone="soft" size="sm" onClick={() => add.show(true)}>
            <Plus className="size-4" /> Conectar
          </Button>
        }
      >
        {links.data?.length === 0 ? (
          <p className="text-[15px] text-n-ink-2">
            Com o Meu Pluggy, o que o banco enviar entra sozinho na revisão.
          </p>
        ) : (
          <ul className="space-y-5">
            {links.data?.map((c) => (
              <li key={c.pluggy_account_id} className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 truncate text-[16px] font-medium">
                    {c.name}
                    {c.number && ` final ${c.number.slice(-4)}`}
                  </span>
                  <Tag>{c.type === "CREDIT" ? "Cartão" : "Conta"}</Tag>
                </div>
                <div className="flex gap-2">
                  <Select
                    className="min-w-0 flex-1"
                    aria-label={`Conta de destino de ${c.name}`}
                    value={c.account_id === null ? "" : String(c.account_id)}
                    placeholder="Não importar"
                    disabled={busy !== null}
                    onChange={(e) =>
                      void link(c.pluggy_account_id, e.target.value ? Number(e.target.value) : null)
                    }
                    options={accounts.map((a) => ({ value: String(a.id), label: a.name }))}
                  />
                  <Button
                    tone="soft"
                    className="h-12"
                    disabled={busy !== null || c.account_id === null}
                    onClick={() => void link(c.pluggy_account_id, c.account_id)}
                  >
                    <RefreshCw className={busy === c.pluggy_account_id ? "size-4 animate-spin" : "size-4"} /> Buscar
                  </Button>
                </div>
                <p className="text-[13px] text-n-ink-2">
                  {c.last_synced_at
                    ? `Última importação: ${new Date(c.last_synced_at).toLocaleString("pt-BR", {
                        timeZone: "America/Sao_Paulo",
                        dateStyle: "short",
                        timeStyle: "short",
                      })}`
                    : "Nada importado ainda"}
                </p>
              </li>
            ))}
          </ul>
        )}
        {!!review.data && (
          <Button className="mt-5 w-full" onClick={() => go("/new/revisar")}>
            Revisar {plural(review.data, "transação", "transações")}
          </Button>
        )}
      </Card>
      {add.key > 0 && <ConnectSheet key={add.key} open={add.open} onClose={add.close} />}
    </Gate>
  );
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function ConnectSheet({ open, onClose }: SheetProps) {
  const { run, pending } = useSave();
  const [itemId, setItemId] = useState("");
  const [from, setFrom] = useState(() => addDays(todayInAppTz(), -30));

  async function save() {
    const saved = await run(
      async () => {
        const result = await addPluggyItem(itemId.trim(), from);
        if (result.error) throw new Error(result.error);
      },
      { invalidate: [keys.pluggy, keys.provisional], done: "Banco conectado. Escolha a conta de destino." },
    );
    if (saved) onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Conectar banco"
      description="Conecte o banco no Meu Pluggy e cole aqui o Item ID."
      footer={
        <Footer
          problem={!UUID.test(itemId.trim()) ? "Cole o Item ID" : !from ? "Informe a data" : null}
          pending={pending}
          onSave={save}
        />
      }
    >
      <div className="space-y-5">
        <Field label="Item ID">
          {(id) => (
            <TextInput
              id={id}
              value={itemId}
              onChange={(e) => setItemId(e.target.value)}
              placeholder="00000000-0000-0000-0000-000000000000"
              autoCapitalize="none"
              spellCheck={false}
            />
          )}
        </Field>
        <Field label="Importar a partir de">
          {(id) => <TextInput id={id} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}
        </Field>
      </div>
    </Sheet>
  );
}

/* ── Categorias ─────────────────────────────────────────────────────────── */

const KINDS: { value: Kind; label: string }[] = [
  { value: "debit", label: "Despesas" },
  { value: "credit", label: "Receitas" },
  { value: "transfer", label: "Transf." },
];

function Categories() {
  const lookups = useLookups();
  const [kind, setKind] = useState<Kind>("debit");
  const [search, setSearch] = useState("");
  const edit = useSheet<{ category: Category | null }>();

  const groups = useMemo(() => {
    const text = normalizeText(search);
    const list = lookups.categories.filter(
      (c) => c.type === kind && (!text || normalizeText(c.name).includes(text)),
    );
    return [
      ...lookups.macros.map((m, i) => ({
        name: m.name,
        color: macroColor(i),
        items: list.filter((c) => c.macroId === m.id),
      })),
      { name: "Sem macro", color: macroColor(undefined), items: list.filter((c) => c.macroId === null) },
    ].filter((g) => g.items.length > 0);
  }, [lookups, kind, search]);

  return (
    <>
      <PageHeader title="Categorias" back="/new/ajustes" />
      <div className="space-y-3 lg:space-y-4">
        <Segmented label="Tipo" value={kind} onChange={setKind} options={KINDS} />
        <SearchBox value={search} onChange={setSearch} label="Buscar categoria" />
        <Gate on={lookups.queries}>
          {groups.length === 0 && (
            <Card>
              <Empty title="Nenhuma categoria encontrada" />
            </Card>
          )}
          {groups.map((g) => (
            <Card key={g.name} title={g.name} className="pb-2">
              <div className="-mt-3">
                {g.items.map((c) => (
                  <Row
                    key={c.id}
                    icon={<CategoryTile name={c.name} color={g.color} />}
                    title={c.name}
                    detail={c.parentId !== null ? `dentro de ${lookups.category.get(c.parentId)?.name ?? "outra"}` : undefined}
                    chevron
                    onClick={() => edit.show({ category: c })}
                  />
                ))}
              </div>
            </Card>
          ))}
          <AddButton onClick={() => edit.show({ category: null })}>Nova categoria</AddButton>
        </Gate>
      </div>
      {edit.value && (
        <CategorySheet
          key={edit.key}
          open={edit.open}
          onClose={edit.close}
          category={edit.value.category}
          kind={kind}
        />
      )}
    </>
  );
}

function CategorySheet({
  open,
  onClose,
  category,
  kind,
}: SheetProps & { category: Category | null; kind: Kind }) {
  const lookups = useLookups();
  const { run, pending } = useSave();
  const [draft, setDraft] = useState({
    name: category?.name ?? "",
    type: category?.type ?? kind,
    macroId: category?.macroId ?? null,
    parentId: category?.parentId ?? null,
  });
  const patch = (p: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...p }));

  async function save() {
    const saved = await run(
      (qc) =>
        saveRow(qc, "category", category?.id ?? null, {
          category_name: draft.name.trim(),
          type: draft.type,
          macro_category_id: draft.macroId,
          parent_category_id: draft.parentId,
        }),
      { invalidate: [keys.categories], done: "Categoria salva" },
    );
    if (saved) onClose();
  }

  async function remove() {
    if (!category) return;
    const removed = await run(() => deleteRow("category", category.id), {
      invalidate: [keys.categories, keys.tx, keys.rules],
      done: "Categoria excluída",
    });
    if (removed) onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={category ? "Editar categoria" : "Nova categoria"}
      footer={
        <Footer
          problem={draft.name.trim() ? null : "Informe o nome"}
          pending={pending}
          onSave={save}
          onDelete={category ? remove : undefined}
        />
      }
    >
      <div className="space-y-5">
        <Segmented
          onCard
          label="Tipo"
          value={draft.type}
          onChange={(type) => patch({ type, parentId: null })}
          options={KINDS}
        />
        <Field label="Nome">
          {(id) => <TextInput id={id} value={draft.name} onChange={(e) => patch({ name: e.target.value })} />}
        </Field>
        <div className="space-y-1.5">
          <p className="text-[14px] font-medium text-n-ink-2">Macro, usada nas metas e nos gráficos</p>
          <div className="flex flex-wrap gap-2">
            {lookups.macros.map((m) => (
              <Chip
                key={m.id}
                active={draft.macroId === m.id}
                onClick={() => patch({ macroId: draft.macroId === m.id ? null : m.id })}
              >
                {m.name}
              </Chip>
            ))}
          </div>
        </div>
        <Field label="Dentro de">
          {(id) => (
            <Select
              id={id}
              placeholder="Nenhuma"
              value={draft.parentId === null ? "" : String(draft.parentId)}
              onChange={(e) => patch({ parentId: e.target.value ? Number(e.target.value) : null })}
              options={lookups.categories
                .filter((c) => c.type === draft.type && c.id !== category?.id)
                .map((c) => ({ value: String(c.id), label: c.name }))}
            />
          )}
        </Field>
      </div>
    </Sheet>
  );
}

/* ── Regras ─────────────────────────────────────────────────────────────── */

function Rules() {
  const lookups = useLookups();
  const rules = useRules();
  const [search, setSearch] = useState("");
  const edit = useSheet<{ rule: Rule | null }>();
  const text = normalizeText(search);
  const list = (rules.data ?? []).filter(
    (r) =>
      !text ||
      normalizeText(`${r.pattern} ${lookups.category.get(r.category_id)?.name ?? ""}`).includes(text),
  );
  return (
    <>
      <PageHeader title="Regras" sub="Categoria automática pela descrição" back="/new/ajustes" />
      <div className="space-y-3 lg:space-y-4">
        <SearchBox value={search} onChange={setSearch} label="Buscar texto ou categoria" />
        <Gate on={[rules, ...lookups.queries]}>
          <Card className="py-3">
            {list.length === 0 ? (
              <Empty title={search ? "Nenhuma regra encontrada" : "Nenhuma regra ainda"}>
                {!search && "Crie aqui ou ao revisar uma transação."}
              </Empty>
            ) : (
              list.map((r) => {
                const name = lookups.category.get(r.category_id)?.name ?? "Categoria removida";
                return (
                  <Row
                    key={r.rule_id}
                    icon={<CategoryTile name={name} color={categoryColor(lookups, r.category_id)} />}
                    title={r.pattern}
                    detail={`${name}${r.priority ? ` · prioridade ${r.priority}` : ""}`}
                    chevron
                    onClick={() => edit.show({ rule: r })}
                    className="[contain-intrinsic-size:auto_60px] [content-visibility:auto]"
                  />
                );
              })
            )}
          </Card>
          <AddButton onClick={() => edit.show({ rule: null })}>Nova regra</AddButton>
        </Gate>
      </div>
      {edit.value && <RuleSheet key={edit.key} open={edit.open} onClose={edit.close} rule={edit.value.rule} />}
    </>
  );
}

function RuleSheet({ open, onClose, rule }: SheetProps & { rule: Rule | null }) {
  const lookups = useLookups();
  const picker = useSheet();
  const { run, pending } = useSave();
  const [draft, setDraft] = useState({
    pattern: rule?.pattern ?? "",
    categoryId: rule?.category_id ?? null,
    priority: String(rule?.priority ?? 0),
  });
  const { categoryId } = draft;

  async function save() {
    if (categoryId === null) return;
    const input = { pattern: draft.pattern.trim(), categoryId, priority: Number(draft.priority) || 0 };
    const saved = await run((qc) => (rule ? updateRule(rule.rule_id, input) : saveRule(qc, input)), {
      invalidate: [keys.rules, keys.provisionalRows],
      done: "Regra salva",
    });
    if (saved) onClose();
  }

  async function remove() {
    if (!rule) return;
    const removed = await run(() => deleteRow("classification_rule", rule.rule_id), {
      invalidate: [keys.rules, keys.provisionalRows],
      done: "Regra excluída",
    });
    if (removed) onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={rule ? "Editar regra" : "Nova regra"}
      footer={
        <Footer
          problem={!draft.pattern.trim() ? "Informe o texto" : categoryId === null ? "Escolha a categoria" : null}
          pending={pending}
          onSave={save}
          onDelete={rule ? remove : undefined}
        />
      }
    >
      <div className="space-y-5">
        <Field label="Quando a descrição tiver" hint="Maiúsculas e acentos não fazem diferença.">
          {(id) => (
            <TextInput
              id={id}
              value={draft.pattern}
              onChange={(e) => setDraft({ ...draft, pattern: e.target.value })}
              placeholder="Ex.: padaria"
            />
          )}
        </Field>
        <div className="space-y-1.5">
          <p className="text-[14px] font-medium text-n-ink-2">Usar a categoria</p>
          <button
            type="button"
            onClick={() => picker.show(true)}
            className="flex h-12 w-full items-center justify-between rounded-2xl bg-n-sunk px-4 text-left text-[16px]"
          >
            {categoryId === null ? "Escolher" : (lookups.category.get(categoryId)?.name ?? "Categoria removida")}
            <ChevronRight className="size-4 text-n-ink-2" />
          </button>
        </div>
        <Field label="Prioridade" hint="Se duas regras servirem, vale a de número maior.">
          {(id) => (
            <TextInput
              id={id}
              inputMode="numeric"
              value={draft.priority}
              onChange={(e) => setDraft({ ...draft, priority: e.target.value.replace(/\D/g, "").slice(0, 4) })}
            />
          )}
        </Field>
      </div>
      <CategoryPicker
        key={picker.key}
        open={picker.open}
        onClose={picker.close}
        selected={categoryId === null ? [] : [categoryId]}
        onChange={([id]) => setDraft((d) => ({ ...d, categoryId: id }))}
      />
    </Sheet>
  );
}

/* ── Instituições ───────────────────────────────────────────────────────── */

const INSTITUTION_TYPES = [
  { value: "bank", label: "Banco" },
  { value: "broker", label: "Corretora" },
  { value: "fintech", label: "Fintech" },
  { value: "other", label: "Outro" },
];

type Institution = { institution_id: number; name: string; type: string; notes: string | null };

function Institutions() {
  const institutions = useInstitutions();
  const edit = useSheet<{ institution: Institution | null }>();
  return (
    <>
      <PageHeader title="Instituições" back="/new/ajustes" />
      <div className="space-y-3 lg:space-y-4">
        <Gate on={[institutions]}>
          <Card className="py-3">
            {institutions.data?.length === 0 ? (
              <Empty title="Nenhuma instituição">Bancos e corretoras onde estão suas contas.</Empty>
            ) : (
              institutions.data?.map((i) => (
                <Row
                  key={i.institution_id}
                  icon={<Icon><Building2 className="size-5" /></Icon>}
                  title={i.name}
                  detail={[INSTITUTION_TYPES.find((t) => t.value === i.type)?.label, i.notes].filter(Boolean).join(" · ")}
                  chevron
                  onClick={() => edit.show({ institution: i })}
                />
              ))
            )}
          </Card>
          <AddButton onClick={() => edit.show({ institution: null })}>Nova instituição</AddButton>
        </Gate>
      </div>
      {edit.value && (
        <InstitutionSheet
          key={edit.key}
          open={edit.open}
          onClose={edit.close}
          institution={edit.value.institution}
        />
      )}
    </>
  );
}

function InstitutionSheet({ open, onClose, institution }: SheetProps & { institution: Institution | null }) {
  const { accounts } = useLookups();
  const { run, pending } = useSave();
  const [draft, setDraft] = useState({
    name: institution?.name ?? "",
    type: institution?.type ?? "bank",
    notes: institution?.notes ?? "",
  });

  async function save() {
    const saved = await run(
      (qc) =>
        saveRow(qc, "institution", institution?.institution_id ?? null, {
          name: draft.name.trim(),
          type: draft.type,
          notes: draft.notes.trim() || null,
        }),
      { invalidate: [keys.institutions], done: "Instituição salva" },
    );
    if (saved) onClose();
  }

  async function remove() {
    if (!institution) return;
    const removed = await run(
      async () => {
        const used = accounts.filter((a) => a.institutionId === institution.institution_id).length;
        if (used) throw new Error(`Usada por ${plural(used, "conta", "contas")}. Troque a instituição antes.`);
        await deleteRow("institution", institution.institution_id);
      },
      { invalidate: [keys.institutions], done: "Instituição excluída" },
    );
    if (removed) onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={institution ? "Editar instituição" : "Nova instituição"}
      footer={
        <Footer
          problem={draft.name.trim() ? null : "Informe o nome"}
          pending={pending}
          onSave={save}
          onDelete={institution ? remove : undefined}
        />
      }
    >
      <div className="space-y-5">
        <Field label="Nome">
          {(id) => <TextInput id={id} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />}
        </Field>
        <Segmented
          onCard
          label="Tipo"
          value={draft.type}
          onChange={(type) => setDraft({ ...draft, type })}
          options={INSTITUTION_TYPES}
        />
        <Field label="Observações">
          {(id) => (
            <TextInput
              id={id}
              value={draft.notes}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              placeholder="Opcional"
            />
          )}
        </Field>
      </div>
    </Sheet>
  );
}
