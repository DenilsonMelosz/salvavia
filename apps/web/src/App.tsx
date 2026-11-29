import { SALVADOR_MAP } from "@salvavia/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { AuthPanel } from "./components/AuthPanel.js";
import {
  ChartIcon,
  ChatIcon,
  CheckNearIcon,
  CloseIcon,
  MapIcon,
  PlusIcon,
  ShieldIcon,
  UserIcon,
} from "./components/Icons.js";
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
  const [pickedCoords, setPickedCoords] = useState<{ lat: number; lng: number }>({
    lat: SALVADOR_MAP.center[1],
    lng: SALVADOR_MAP.center[0],
  });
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

  const navItems: Array<{ id: Tab; label: string; Icon: typeof MapIcon }> = [
    { id: "mapa", label: "Mapa", Icon: MapIcon },
    { id: "validar", label: "Validar", Icon: CheckNearIcon },
    { id: "perguntas", label: "Bairro", Icon: ChatIcon },
    { id: "metricas", label: "Métricas", Icon: ChartIcon },
    ...(isModerator ? [{ id: "moderacao" as const, label: "Moderar", Icon: ShieldIcon }] : []),
    { id: "conta", label: accessToken ? "Conta" : "Entrar", Icon: UserIcon },
  ];

  const isDrawerOpen = tab !== "mapa";

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-bg text-text">
      {/* Banner de offline discreto no topo */}
      {!online && (
        <div className="absolute top-0 inset-x-0 z-40 bg-warn-bg px-4 py-1.5 text-center text-xs font-medium text-warn shadow">
          Sem conexão com a internet. Algumas ações exigem rede.
        </div>
      )}

      {/* Rail de navegação fixa à esquerda (Desktop) */}
      <aside className="hidden md:flex fixed inset-y-0 left-0 z-30 w-20 flex-col items-center justify-between border-r border-border bg-card/95 py-4 backdrop-blur-md">
        <div className="flex flex-col items-center gap-2 w-full px-2">
          <button
            type="button"
            onClick={() => setTab("mapa")}
            className="mb-2 flex h-11 w-11 items-center justify-center rounded-2xl bg-ink font-display text-lg font-semibold text-bg shadow-sm"
            aria-label="SalvaVia início"
          >
            S
          </button>

          <button
            type="button"
            onClick={() => setTab("relatar")}
            className={`mb-2 flex w-full flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-semibold transition ${
              tab === "relatar"
                ? "bg-accent text-card shadow-sm"
                : "bg-accent-bg text-accent-ink hover:opacity-90"
            }`}
          >
            <PlusIcon className="h-5 w-5" />
            Relatar
          </button>

          {navItems.map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`flex w-full flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-medium transition ${
                  active ? "bg-ink text-bg" : "text-muted hover:bg-bg hover:text-ink"
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>
      </aside>

      {/* Mapa em tela cheia sempre vivo no fundo */}
      <main className="h-full w-full">
        <SalvadorMap
          dark={dark}
          onToggleDark={() => setDark((d) => !d)}
          showSheet={tab === "mapa"}
          pickingLocation={tab === "relatar"}
          pickedCoords={pickedCoords}
          onPickCoords={setPickedCoords}
          onOpenReport={() => setTab("relatar")}
        />
      </main>

      {/* Painel flutuante (Desktop à esquerda / Mobile Bottom Sheet elevado) para as demais telas */}
      {isDrawerOpen && (
        <section
          aria-label="Painel de conteúdo"
          className="fixed inset-x-0 bottom-16 top-16 z-30 flex flex-col rounded-t-3xl border-t border-border bg-card/98 shadow-2xl backdrop-blur-md md:inset-y-4 md:left-24 md:right-auto md:w-[440px] md:rounded-2xl md:border"
        >
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <div className="flex items-center gap-2">
              <div className="h-1 w-8 rounded-full bg-border md:hidden" />
              <span className="text-xs font-semibold uppercase tracking-wide text-muted">
                {tab === "relatar" && "Novo relato"}
                {tab === "validar" && "Validação no local"}
                {tab === "perguntas" && "Perguntas do bairro"}
                {tab === "metricas" && "Métricas da rede"}
                {tab === "moderacao" && "Moderação"}
                {tab === "conta" && (accessToken ? "Sua conta" : "Acesso")}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setTab("mapa")}
              aria-label="Voltar para o mapa"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-bg text-ink hover:bg-border/50"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-4">
            {tab === "relatar" && (
              <ReportForm
                accessToken={accessToken}
                pickedCoords={pickedCoords}
                onPickCoords={setPickedCoords}
                onRequireLogin={() => setTab("conta")}
                onCreated={() =>
                  void queryClient.invalidateQueries({ queryKey: ["public-reports"] })
                }
              />
            )}
            {tab === "validar" && (
              <ValidateNearPanel
                accessToken={accessToken}
                onRequireLogin={() => setTab("conta")}
              />
            )}
            {tab === "perguntas" && (
              <QuestionsPanel
                accessToken={accessToken}
                onRequireLogin={() => setTab("conta")}
              />
            )}
            {tab === "metricas" && (
              <MetricsPanel accessToken={accessToken} isModerator={isModerator} />
            )}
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
          </div>
        </section>
      )}

      {/* Barra de navegação inferior fixa (Mobile — zona do polegar, alvos >= 44px) */}
      <nav
        aria-label="Navegação inferior"
        className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-border bg-card/95 px-2 backdrop-blur-md md:hidden"
      >
        {navItems.map(({ id, label, Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[11px] font-medium transition ${
                active ? "text-ink font-semibold" : "text-muted"
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
