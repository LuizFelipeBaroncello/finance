"use client";

import { usePathname } from "next/navigation";

/**
 * Navegação sem servidor: o Next sincroniza pushState com usePathname, então o
 * botão voltar e os links diretos funcionam e nenhuma troca de tela espera rede.
 */
export function go(href: string, { replace = false } = {}) {
  if (href === window.location.pathname) {
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  window.history[replace ? "replaceState" : "pushState"](null, "", href);
  if (!replace) window.scrollTo(0, 0);
}

export function useRoute(): { section: string; sub: string } {
  const [section = "", sub = ""] = usePathname().replace(/^\/new\/?/, "").split("/");
  return { section, sub };
}

export function NavLink({ href, onClick, ...props }: { href: string } & React.ComponentProps<"a">) {
  return (
    <a
      href={href}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        go(href);
      }}
      {...props}
    />
  );
}
