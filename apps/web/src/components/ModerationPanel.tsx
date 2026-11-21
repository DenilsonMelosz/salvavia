import { SALVADOR_MAP } from "@salvavia/shared";
import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import {
  ApiClientError,
  applyModerationAction,
  createOfficialReport,
  fetchModerationQueue,
} from "../lib/api.js";

interface ModerationPanelProps {
  accessToken: string;
}

export function ModerationPanel({ accessToken }: ModerationPanelProps) {
  const [feedback, setFeedback] = useState<string | null>(null);
  const [officialSource, setOfficialSource] = useState("codesal");
  const [officialUrl, setOfficialUrl] = useState("");
  const [officialBody, setOfficialBody] = useState("");

  const queueQuery = useQuery({
    queryKey: ["moderation-queue", accessToken],
    queryFn: () => fetchModerationQueue(accessToken),
  });

  async function handleAction(
    queueId: string,
    action: "manter" | "publicar" | "ocultar" | "remover" | "restringir",
  ) {
    setFeedback(null);
    try {
      await applyModerationAction(accessToken, queueId, action);
      setFeedback(`Ação "${action}" registrada.`);
      await queueQuery.refetch();
    } catch (err) {
      setFeedback(err instanceof ApiClientError ? err.message : "Erro ao aplicar decisão.");
    }
  }

  async function handleOfficialSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      await createOfficialReport(accessToken, {
        category: "alagamento",
        subtype: "rua",
        severity: "media",
        lat: SALVADOR_MAP.center[1],
        lng: SALVADOR_MAP.center[0],
        body: officialBody,
        source: officialSource,
        sourceUrl: officialUrl,
      });
      setOfficialBody("");
      setFeedback("Alerta oficial publicado no mapa.");
    } catch (err) {
      setFeedback(err instanceof ApiClientError ? err.message : "Erro ao publicar alerta oficial.");
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-ink">Fila de moderação</h2>
          <p className="text-xs text-muted">
            Moderadores veem apenas o conteúdo, motivo e prazo — nunca quem publicou.
          </p>
        </div>

        {feedback && <div className="rounded-lg bg-ok-bg p-3 text-xs text-ok">{feedback}</div>}

        {queueQuery.isLoading && <p className="text-sm text-muted">Carregando fila...</p>}
        {queueQuery.data && queueQuery.data.length === 0 && (
          <p className="text-sm text-muted">Nenhum item pendente na fila.</p>
        )}

        <ul className="space-y-3">
          {queueQuery.data?.map((item) => (
            <li key={item.id} className="rounded-lg border border-border bg-bg p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <span className="font-semibold text-ink">
                  {item.targetType} · {item.origin} ({item.reason})
                </span>
                <span>
                  Prazo consumido: {Math.round(item.slaFractionConsumed * 100)}% · Denúncias:{" "}
                  {item.flagCount}
                </span>
              </div>
              <p className="text-sm text-text">{item.contentPreview || "(sem texto)"}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                {item.origin === "revisao_seguranca" ? (
                  <button
                    type="button"
                    onClick={() => handleAction(item.id, "publicar")}
                    className="rounded-lg bg-ok px-3 py-1 text-xs font-medium text-card"
                  >
                    Publicar
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleAction(item.id, "manter")}
                    className="rounded-lg bg-ok px-3 py-1 text-xs font-medium text-card"
                  >
                    Manter
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleAction(item.id, "ocultar")}
                  className="rounded-lg border border-border bg-card px-3 py-1 text-xs text-ink"
                >
                  Ocultar
                </button>
                <button
                  type="button"
                  onClick={() => handleAction(item.id, "remover")}
                  className="rounded-lg bg-danger px-3 py-1 text-xs font-medium text-card"
                >
                  Remover
                </button>
                <button
                  type="button"
                  onClick={() => handleAction(item.id, "restringir")}
                  className="rounded-lg border border-danger px-3 py-1 text-xs text-danger"
                >
                  Remover e restringir 7d
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-border bg-card p-5 space-y-3">
        <h3 className="font-display text-base font-semibold text-ink">
          Lançar fonte oficial (Codesal / INMET)
        </h3>
        <form onSubmit={handleOfficialSubmit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              value={officialSource}
              onChange={(e) => setOfficialSource(e.target.value)}
              className="rounded-lg border border-border bg-bg px-3 py-1.5 text-sm text-text"
            >
              <option value="codesal">Codesal</option>
              <option value="inmet">INMET</option>
            </select>
            <input
              type="url"
              required
              value={officialUrl}
              onChange={(e) => setOfficialUrl(e.target.value)}
              placeholder="URL do comunicado oficial"
              className="rounded-lg border border-border bg-bg px-3 py-1.5 text-sm text-text"
            />
          </div>
          <input
            type="text"
            required
            value={officialBody}
            onChange={(e) => setOfficialBody(e.target.value)}
            placeholder="Ex.: Codesal em nível de atenção para chuvas nas próximas horas."
            className="w-full rounded-lg border border-border bg-bg px-3 py-1.5 text-sm text-text"
          />
          <button
            type="submit"
            className="rounded-lg bg-ink px-4 py-1.5 text-xs font-medium text-bg"
          >
            Publicar fonte oficial
          </button>
        </form>
      </section>
    </div>
  );
}
