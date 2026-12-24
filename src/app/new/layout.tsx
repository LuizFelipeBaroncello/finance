import type { Metadata, Viewport } from "next";
import { Onest } from "next/font/google";
import { DataProvider } from "./_data/provider";
import { NewApp } from "./_ui/app";

const onest = Onest({ variable: "--font-onest", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Feed Level",
  // Abre em tela cheia quando adicionado à Tela de Início do iPhone.
  appleWebApp: { capable: true, title: "Feed Level", statusBarStyle: "default" },
  formatDetection: { telephone: false, date: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#e8eaf2",
};

export default function NewLayout({ children }: { children: React.ReactNode }) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return (
    <div className={`fl-new min-h-dvh ${onest.variable}`}>
      {supabaseUrl && <link rel="preconnect" href={supabaseUrl} crossOrigin="anonymous" />}
      {/* O app fica no layout, não na página: o slug faz parte da chave da página,
          e uma ação de servidor que revalida a rota a remontaria, apagando o que
          estivesse aberto (um arquivo em conferência, por exemplo). */}
      <DataProvider>
        <NewApp />
        {children}
      </DataProvider>
      <div id="new-portal" />
    </div>
  );
}
