import { STATIC_SLUGS } from "../_lib/routes";

// Casca estática: o servidor entrega só o HTML do esqueleto. Dados e navegação
// ficam no cliente, então trocar de tela não faz nenhuma ida ao servidor.
export const dynamic = "force-static";

export function generateStaticParams() {
  return STATIC_SLUGS.map((slug) => ({ slug }));
}

/** Só define os endereços que existem; quem desenha a tela é o layout. */
export default function NewPage() {
  return null;
}
