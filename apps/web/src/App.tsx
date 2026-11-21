import { PRIVACY_EMERGENCY_NOTICE } from "@salvavia/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { AuthPanel } from "./components/AuthPanel.js";
import { MetricsPanel } from "./components/MetricsPanel.js";
import { ModerationPanel } from "./components/ModerationPanel.js";
import { QuestionsPanel } from "./components/QuestionsPanel.js";
import { ReportForm } from "./components/ReportForm.js";
import { SalvadorMap } from "./components/SalvadorMap.js";
import { ValidateNearPanel } from "./components/ValidateNearPanel.js";
import { fetchMyProfile } from "./lib/api.js";

type Tab = "mapa" | "relatar" | "validar" | "perguntas" | "metricas" | "moderacao" | "conta";

export function App() {
  const [tab, setTab] = useState<Tab>("mapa");
  const [dark, setDark] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const profileQuery = useQuery({
    queryKey: ["me", accessToken],
    queryFn: () => fetchMyProfile(accessToken!),
    enabled: Boolean(accessToken),
    retry: false,
  });

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const isModerator = profileQuery.data?.role === "moderator";

  const navItems: Array<[Tab, string]> = [
    ["mapa", "Mapa"],
    ["relatar", "Relatar"],
    ["validar", "Validar"],
    ["perguntas", "Perguntas"],
    ["metricas", "Métricas"],
    ...(isModerator ? ([["moderacao", "Moderação"]] as Array<[Tab, string]>) : []),
    ["conta", accessToken ? "Conta" : "Entrar"],
  ];

  return (
    <div className="min-h-screen bg-bg text-text flex flex-col">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <h1 className="font-display text-xl font-semibold text-ink">SalvaVia</h1>
            <p className="text-xs text-muted">Mapa colaborativo de riscos urbanos · Salvador, BA</p>
          </div>

          <nav className="flex flex-wrap items-center gap-1.5" aria-label="Navegação principal">
            {navItems.map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  tab === id
                    ? "bg-ink text-bg"
                    : "border border-border bg-bg text-ink hover:bg-card"
                }`}
              >
                {label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              className="rounded-lg border border-border px-3 py-1.5 text-sm text-ink hover:bg-bg"
            >
              {dark ? "Claro" : "Escuro"}
            </button>
          </nav>
        </div>
      </header>

      {!online && (
        <div className="bg-warn-bg px-4 py-2 text-center text-xs font-medium text-warn">
          Sem conexão com a internet. Algumas ações exigem rede.
        </div>
      )}

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 space-y-6">
        <div className="rounded-lg border border-border bg-warn-bg px-4 py-2.5 text-xs text-warn">
          {PRIVACY_EMERGENCY_NOTICE}
        </div>

        {tab === "mapa" && <SalvadorMap />}
        {tab === "relatar" && (
          <ReportForm
            accessToken={accessToken}
            onRequireLogin={() => setTab("conta")}
            onCreated={() => void queryClient.invalidateQueries({ queryKey: ["public-reports"] })}
          />
        )}
        {tab === "validar" && (
          <ValidateNearPanel accessToken={accessToken} onRequireLogin={() => setTab("conta")} />
        )}
        {tab === "perguntas" && (
          <QuestionsPanel accessToken={accessToken} onRequireLogin={() => setTab("conta")} />
        )}
        {tab === "metricas" && <MetricsPanel accessToken={accessToken} isModerator={isModerator} />}
        {tab === "moderacao" && isModerator && accessToken && (
          <ModerationPanel accessToken={accessToken} />
        )}
        {tab === "conta" && (
          <AuthPanel
            accessToken={accessToken}
            profile={profileQuery.data ?? null}
            onTokenChange={setAccessToken}
            onRefreshProfile={() => void profileQuery.refetch()}
          />
        )}
      </main>
    </div>
  );
}
