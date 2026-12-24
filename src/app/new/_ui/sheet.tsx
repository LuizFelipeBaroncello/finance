"use client";

import { useEffect, useState } from "react";
import { Drawer } from "@base-ui/react/drawer";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * O teclado do iOS não encolhe a página: ele cobre o que está fixo embaixo.
 * Publica a altura dele em --kb para as folhas subirem junto.
 */
function useKeyboardInset(open: boolean) {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!open || !vv) return;
    const root = document.documentElement;
    const update = () => {
      const covered = window.innerHeight - vv.height - vv.offsetTop;
      // Diferenças pequenas são a barra do Safari, não o teclado.
      root.style.setProperty("--kb", covered > 120 && vv.scale === 1 ? `${covered}px` : "0px");
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      root.style.setProperty("--kb", "0px");
    };
  }, [open]);
}

/**
 * Estado de uma folha aberta sobre um item. `key` só muda ao abrir: o formulário
 * começa limpo e o conteúdo não some durante a animação de saída.
 */
export function useSheet<T = true>() {
  const [state, setState] = useState<{ open: boolean; key: number; value: T | null }>({
    open: false,
    key: 0,
    value: null,
  });
  return {
    ...state,
    show: (value: T) => setState((s) => ({ open: true, key: s.key + 1, value })),
    close: () => setState((s) => ({ ...s, open: false })),
  };
}

/** Montada já aberta, a folha apareceria sem animação; espera um instante. */
function useReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setReady(true), 0);
    return () => window.clearTimeout(id);
  }, []);
  return ready;
}

export function Sheet({
  open,
  onClose,
  title,
  description,
  footer,
  children,
  bodyClassName,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  bodyClassName?: string;
}) {
  useKeyboardInset(open);
  const ready = useReady();
  return (
    <Drawer.Root open={open && ready} onOpenChange={(next) => !next && onClose()}>
      <Drawer.Portal
        container={typeof document === "undefined" ? null : document.getElementById("new-portal")}
      >
        <Drawer.Backdrop className="n-backdrop" />
        <Drawer.Viewport className="n-viewport">
          {/* Foco no próprio painel: focar o 1º campo abriria o teclado sozinho. */}
          <Drawer.Popup className="n-sheet" initialFocus={false}>
            <div className="shrink-0 px-5 pb-3 pt-2.5">
              <div className="n-grip mx-auto mb-2 h-1.5 w-10 rounded-full bg-n-line" />
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 pt-1.5">
                  <Drawer.Title className="text-[21px] font-semibold leading-tight">
                    {title}
                  </Drawer.Title>
                  {description && (
                    <Drawer.Description className="mt-1 text-[14px] text-n-ink-2">
                      {description}
                    </Drawer.Description>
                  )}
                </div>
                <Drawer.Close
                  aria-label="Fechar"
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-n-sunk text-n-ink-2 transition hover:bg-n-line"
                >
                  <X className="size-5" />
                </Drawer.Close>
              </div>
            </div>
            <Drawer.Content className={cn("n-sheet-body", bodyClassName)}>{children}</Drawer.Content>
            {footer && <div className="n-sheet-foot shrink-0">{footer}</div>}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
