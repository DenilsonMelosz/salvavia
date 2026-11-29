import { useQuery } from "@tanstack/react-query";
import { fetchPublicMetrics, fetchTeamMetrics } from "../lib/api.js";

interface MetricsPanelProps {
  accessToken: string | null;
  isModerator: boolean;
}

export function MetricsPanel({ accessToken, isModerator }: MetricsPanelProps) {
  const query = useQuery({
    queryKey: ["metrics", isModerator, accessToken],
    queryFn: () =>
      isModerator && accessToken ? fetchTeamMetrics(accessToken) : fetchPublicMetrics(),
  });

  return (
    <section className="rounded-xl border border-border bg-card p-5 space-y-5">
      <div>
        <h2 className="font-display text-lg font-semibold text-ink">Métricas da rede</h2>
        <p className="text-xs text-muted">
          Contadores agregados. Bairros só aparecem quando atingem 5 relatos ou mais.
        </p>
      </div>

      {query.isLoading && <p className="text-sm text-muted">Carregando métricas...</p>}
      {query.isError && (
        <div className="rounded-lg bg-danger-bg p-3 text-sm text-danger">
          Não foi possível carregar as métricas agora.
        </div>
      )}

      {query.data && (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-border bg-bg p-3">
              <div className="text-xs text-muted">Alagamento</div>
              <div className="text-xl font-semibold text-ink">
                {query.data.totalsByCategory.alagamento}
              </div>
            </div>
            <div className="rounded-lg border border-border bg-bg p-3">
              <div className="text-xs text-muted">Trânsito</div>
              <div className="text-xl font-semibold text-ink">
                {query.data.totalsByCategory.transito}
              </div>
            </div>
            <div className="rounded-lg border border-border bg-bg p-3">
              <div className="text-xs text-muted">Infraestrutura</div>
              <div className="text-xl font-semibold text-ink">
                {query.data.totalsByCategory.infraestrutura}
              </div>
            </div>
            <div className="rounded-lg border border-border bg-bg p-3">
              <div className="text-xs text-muted">Paredão / Ruído</div>
              <div className="text-xl font-semibold text-ink">
                {query.data.totalsByCategory.ruido}
              </div>
            </div>
          </div>

          {query.data.moderation && (
            <div className="rounded-lg border border-border bg-bg p-4 space-y-2">
              <h3 className="text-sm font-semibold text-ink">Fila de moderação (equipe)</h3>
              <div className="grid gap-3 sm:grid-cols-4 text-xs">
                <div>
                  <span className="text-muted block">Abertos</span>
                  <strong className="text-base text-ink">
                    {query.data.moderation.openCount}
                  </strong>
                </div>
                <div>
                  <span className="text-muted block">Mais antigo</span>
                  <strong className="text-base text-ink">
                    {query.data.moderation.oldestMinutes} min
                  </strong>
                </div>
                <div>
                  <span className="text-muted block">Mediana de resposta</span>
                  <strong className="text-base text-ink">
                    {query.data.moderation.medianResponseMinutes} min
                  </strong>
                </div>
                <div>
                  <span className="text-muted block">Dentro do prazo</span>
                  <strong className="text-base text-ink">
                    {query.data.moderation.withinDuePercent}%
                  </strong>
                </div>
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-border bg-bg p-3 space-y-1.5">
              <h3 className="text-xs font-semibold text-ink">Por fonte</h3>
              {query.data.reportsBySource.length === 0 ? (
                <p className="text-xs text-muted">Sem relatos registrados.</p>
              ) : (
                <ul className="space-y-1 text-xs text-text">
                  {query.data.reportsBySource.map((s) => (
                    <li key={s.source} className="flex justify-between">
                      <span>{s.source}</span>
                      <strong>{s.count}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border border-border bg-bg p-3 space-y-1.5">
              <h3 className="text-xs font-semibold text-ink">Bairros (≥ 5 relatos)</h3>
              {query.data.neighborhoods.length === 0 ? (
                <p className="text-xs text-muted">Nenhum bairro atingiu 5 relatos ainda.</p>
              ) : (
                <ul className="space-y-1 text-xs text-text">
                  {query.data.neighborhoods.map((n) => (
                    <li key={n.neighborhood} className="flex justify-between">
                      <span>{n.neighborhood}</span>
                      <strong>{n.count}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
