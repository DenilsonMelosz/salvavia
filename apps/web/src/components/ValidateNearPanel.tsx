import { PRIVACY_GPS_HINT, SALVADOR_MAP } from "@salvavia/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ApiClientError, fetchNearReports, voteReport } from "../lib/api.js";

interface ValidateNearPanelProps {
  accessToken: string | null;
  onRequireLogin: () => void;
}

export function ValidateNearPanel({ accessToken, onRequireLogin }: ValidateNearPanelProps) {
  const [lat, setLat] = useState<number>(SALVADOR_MAP.center[1]);
  const [lng, setLng] = useState<number>(SALVADOR_MAP.center[0]);
  const [feedback, setFeedback] = useState<string | null>(null);

  const nearQuery = useQuery({
    queryKey: ["near-reports", accessToken, lat, lng],
    queryFn: () => fetchNearReports(accessToken!, lat, lng),
    enabled: Boolean(accessToken),
  });

  function useBrowserGps() {
    if (!navigator.geolocation) {
      setFeedback("Seu navegador não suporta geolocalização.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(5)));
        setLng(Number(pos.coords.longitude.toFixed(5)));
        setFeedback(null);
      },
      () => setFeedback("Não foi possível obter a localização do aparelho."),
    );
  }

  async function handleVote(reportId: string, kind: "confirm" | "refute") {
    if (!accessToken) {
      onRequireLogin();
      return;
    }
    setFeedback(null);
    try {
      const updated = await voteReport(accessToken, reportId, {
        kind,
        deviceLat: lat,
        deviceLng: lng,
      });
      setFeedback(`Voto registrado! Estado atual do relato: ${updated.status}.`);
      await nearQuery.refetch();
    } catch (err) {
      setFeedback(err instanceof ApiClientError ? err.message : "Erro ao registrar voto.");
    }
  }

  return (
    <section className="rounded-xl border border-border bg-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-semibold text-ink">Validar relatos próximos</h2>
          <p className="text-xs text-muted">
            Relatos a até 300 m da sua posição atual têm peso 1,5× na confirmação.
          </p>
        </div>
        <button
          type="button"
          onClick={useBrowserGps}
          className="rounded-lg border border-border bg-bg px-3 py-1.5 text-xs font-medium text-ink hover:bg-card"
        >
          Usar GPS do aparelho
        </button>
      </div>

      <div className="rounded-lg bg-accent-bg p-3 text-xs text-accent-ink">{PRIVACY_GPS_HINT}</div>

      {!accessToken && (
        <div className="rounded-lg border border-border bg-bg p-4 text-sm text-muted flex items-center justify-between gap-3">
          <span>Entre com seu e-mail para confirmar ou refutar relatos próximos.</span>
          <button
            type="button"
            onClick={onRequireLogin}
            className="rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-bg"
          >
            Entrar
          </button>
        </div>
      )}

      {feedback && <div className="rounded-lg bg-ok-bg p-3 text-xs text-ok">{feedback}</div>}

      {accessToken && nearQuery.isLoading && (
        <p className="text-sm text-muted">Buscando relatos a até 300 m...</p>
      )}

      {accessToken && nearQuery.data && nearQuery.data.length === 0 && (
        <p className="text-sm text-muted">Nenhum relato pendente encontrado a até 300 m.</p>
      )}

      {accessToken && nearQuery.data && nearQuery.data.length > 0 && (
        <ul className="space-y-3">
          {nearQuery.data.map((r) => (
            <li key={r.id} className="rounded-lg border border-border bg-bg p-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-muted">
                <span className="font-semibold uppercase text-ink">
                  {r.category} · {r.subtype}
                </span>
                <span>Estado: {r.status}</span>
              </div>
              {r.body && <p className="text-sm text-text">{r.body}</p>}
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleVote(r.id, "confirm")}
                  className="rounded-lg bg-ok px-3 py-1.5 text-xs font-medium text-card"
                >
                  Confirmar no local
                </button>
                <button
                  type="button"
                  onClick={() => handleVote(r.id, "refute")}
                  className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-danger"
                >
                  Não procede
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
