"use client";

import { Car, House } from "lucide-react";
import { cn } from "@/lib/utils";
import { PageHeader } from "../_ui/page";
import { NavLink, useRoute } from "../_ui/router";
import { CarView } from "./next-car";
import { HomeView } from "./next-home";
import { PlanningTabs } from "./planning";

const KINDS = [
  { sub: "", href: "/new/proximo", label: "Imóvel", icon: House },
  { sub: "carro", href: "/new/proximo/carro", label: "Carro", icon: Car },
];

export default function NextScreen() {
  const { sub } = useRoute();
  const car = sub === "carro";
  return (
    <>
      <PageHeader title="Planejar" />
      <PlanningTabs current="/new/proximo" />
      <nav aria-label="O que comprar" className="mb-3 flex gap-2 lg:mb-4">
        {KINDS.map(({ sub: key, href, label, icon: Icon }) => {
          const active = (key === "carro") === car;
          return (
            <NavLink
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-12 flex-1 items-center justify-center gap-2 rounded-full text-[15px] font-semibold transition lg:flex-none lg:px-8",
                active ? "bg-n-lilac text-n-ink" : "bg-n-card text-n-ink-2 hover:text-n-ink",
              )}
            >
              <Icon className="size-5" strokeWidth={1.9} /> {label}
            </NavLink>
          );
        })}
      </nav>
      {car ? <CarView /> : <HomeView />}
    </>
  );
}
