import {
  REPORT_FORMS,
  SALVADOR_MAP,
  suggestReportSeverity,
  type ReportCategory,
  type Severity,
} from "@salvavia/shared";
import { useState, type FormEvent } from "react";
import { ApiClientError, createReport } from "../lib/api.js";

interface ReportFormProps {
  accessToken: string | null;
  onRequireLogin: () => void;
  onCreated: () => void;
}

const CATEGORY_LABELS: Record<ReportCategory, { label: string; icon: string }> = {
  alagamento: { label: "Alagamento", icon: "≈" },
  transito: { label: "Trânsito", icon: "▲" },
  infraestrutura: { label: "Infraestrutura", icon: "■" },
};

export function ReportForm({ accessToken, onRequireLogin, onCreated }: ReportFormProps) {
  const [category, setCategory] = useState<ReportCategory>("alagamento");
  const [subtype, setSubtype] = useState<string>("");
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [severity, setSeverity] = useState<Severity | null>(null);
  const [neighborhood, setNeighborhood] = useState("");
  const [body, setBody] = useState("");
  const [lat, setLat] = useState<number>(SALVADOR_MAP.center[1]);
  const [lng, setLng] = useState<number>(SALVADOR_MAP.center[0]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const form = REPORT_FORMS[category];
  const suggested = subtype ? suggestReportSeverity(category, subtype, selected) : "media";
  const effectiveSeverity = severity ?? suggested;

  function handleCategoryChange(next: ReportCategory) {
    setCategory(next);
    setSubtype("");
    setSelected({});
    setSeverity(null);
  }

  function toggleOption(groupId: string, label: string, multi?: boolean) {
    setSelected((prev) => {
      const current = prev[groupId] ?? [];
      if (multi) {
        const next = current.includes(label)
          ? current.filter((x) => x !== label)
          : [...current, label];
        return { ...prev, [groupId]: next };
      }
      return { ...prev, [groupId]: current.includes(label) ? [] : [label] };
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) {
      onRequireLogin();
      return;
    }
    if (!subtype) {
      setErrorMsg("Escolha o que houve antes de enviar.");
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await createReport(accessToken, {
        category,
        subtype,
        details: selected,
        severity: effectiveSeverity,
        lat,
        lng,
        neighborhood: neighborhood || undefined,
        body,
      });
      setBody("");
      setSubtype("");
      setSelected({});
      setSeverity(null);
      setSuccessMsg("Relato enviado! Ele aparece no mapa após o atraso de proteção (1 a 4 min).");
      onCreated();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Erro ao enviar relato.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-border bg-card p-5 space-y-5 max-w-2xl">
      <div>
        <h2 className="font-display text-lg font-semibold text-ink">Relatar ocorrência</h2>
        <p className="text-xs text-muted">
          Escolha a categoria, o que houve e marque os detalhes visíveis no local.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {(Object.keys(CATEGORY_LABELS) as ReportCategory[]).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => handleCategoryChange(cat)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium border ${
              category === cat
                ? "bg-ink text-bg border-ink"
                : "bg-bg text-ink border-border hover:bg-card"
            }`}
          >
            <span aria-hidden="true">{CATEGORY_LABELS[cat].icon}</span>
            {CATEGORY_LABELS[cat].label}
          </button>
        ))}
      </div>

      {form.alerts
        .filter((a) => !a.when || (subtype && a.when.includes(subtype)))
        .map((a, idx) => (
          <div key={idx} className="rounded-lg bg-warn-bg p-3 text-xs text-warn">
            {a.text}
          </div>
        ))}

      {errorMsg && (
        <div role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="rounded-lg bg-ok-bg p-3 text-sm text-ok">{successMsg}</div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <span className="block text-sm font-medium text-ink mb-2">{form.question}</span>
          <div className="flex flex-wrap gap-2">
            {form.types.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubtype(t.id)}
                className={`rounded-full px-3 py-1 text-xs font-medium border ${
                  subtype === t.id
                    ? "bg-accent text-card border-accent"
                    : "bg-bg text-text border-border"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {form.groups
          .filter((g) => !g.when || (subtype && g.when.includes(subtype)))
          .map((g) => (
            <div key={g.id} className="space-y-1.5">
              <span className="block text-xs font-medium text-ink">{g.label}</span>
              <div className="flex flex-wrap gap-1.5">
                {g.options.map((o) => {
                  const active = (selected[g.id] ?? []).includes(o.label);
                  return (
                    <button
                      key={o.label}
                      type="button"
                      onClick={() => toggleOption(g.id, o.label, g.multi)}
                      className={`rounded-md px-2.5 py-1 text-xs border ${
                        active
                          ? "bg-ink-2 text-bg border-ink-2"
                          : "bg-bg text-text border-border"
                      }`}
                    >
                      {o.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-xs font-medium text-ink">
            Bairro (opcional)
            <input
              type="text"
              value={neighborhood}
              onChange={(e) => setNeighborhood(e.target.value)}
              placeholder="Ex.: Barra"
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-1.5 text-sm text-text"
            />
          </label>
          <label className="block text-xs font-medium text-ink">
            Latitude
            <input
              type="number"
              step="0.0001"
              value={lat}
              onChange={(e) => setLat(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-1.5 text-sm text-text"
            />
          </label>
          <label className="block text-xs font-medium text-ink">
            Longitude
            <input
              type="number"
              step="0.0001"
              value={lng}
              onChange={(e) => setLng(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-1.5 text-sm text-text"
            />
          </label>
        </div>

        <label className="block text-xs font-medium text-ink">
          Descrição curta (opcional, máx. 280 caracteres)
          <textarea
            rows={2}
            maxLength={280}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={form.descriptionPlaceholder}
            className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text"
          />
        </label>

        <div className="flex items-center justify-between gap-3 pt-1">
          <span className="text-xs text-muted">
            Gravidade sugerida: <strong className="text-ink">{effectiveSeverity}</strong> (
            {form.severityLegend[effectiveSeverity]})
          </span>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-bg hover:bg-ink-2 disabled:opacity-60"
          >
            {busy ? "Enviando..." : accessToken ? "Publicar relato" : "Entrar para relatar"}
          </button>
        </div>
      </form>
    </section>
  );
}
