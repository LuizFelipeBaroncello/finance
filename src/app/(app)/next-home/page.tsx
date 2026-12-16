import { PageHeader } from "@/components/page-header"
import { loadNextHomeData } from "./data"
import { NextHomeClient } from "./components/next-home-client"

export default async function NextHomePage() {
  const data = await loadNextHomeData()
  return (
    <div className="space-y-6">
      <PageHeader
        title="Próximo imóvel"
        description="Maior preço que cumpre as 4 regras: aporte não cai, investido ≥ meta, quitação no prazo e reserva."
      />
      <NextHomeClient data={data} />
    </div>
  )
}
