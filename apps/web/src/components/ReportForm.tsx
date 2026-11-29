import {
  PRIVACY_EMERGENCY_NOTICE,
  REPORT_FORMS,
  suggestReportSeverity,
  type ReportCategory,
  type Severity,
} from "@salvavia/shared";
import { useEffect, useState, type FormEvent } from "react";
import { ApiClientError, createReport } from "../lib/api.js";
import { CrosshairIcon, FloodIcon, InfraIcon, MapIcon, NoiseIcon, TrafficIcon } from "./Icons.js";
import type { PickedPlaceInfo } from "./SalvadorMap.js";

interface ReportFormProps {
  accessToken: string | null;
  pickedPlace: PickedPlaceInfo;
  onUseGps: () => void;
  onStartMapPick: () => void;
  onRequireLogin: () => void;
  onCreated: () => void;
}

const CATEGORY_CARDS: Array<{
  id: ReportCategory;
  label: string;
  desc: string;
  Icon: typeof FloodIcon;
}> = [
  { id: "alagamento", label: "Alagamento", desc: "Chuva, bueiro, encosta", Icon: FloodIcon },
  { id: "transito", label: "Trânsito", desc: "Acidente, via parada", Icon: TrafficIcon },
  { id: "infraestrutura", label: "Infra", desc: "Buraco, luz, fio caído", Icon: InfraIcon },
  { id: "ruido", label: "Paredão / Ruído", desc: "Som, festa, aglomeração", Icon: NoiseIcon },
];

export function ReportForm({
  accessToken,
  pickedPlace,
  onUseGps,
  onStartMapPick,
  onRequireLogin,
  onCreated,
}: ReportFormProps) {
  const [category, setCategory] = useState<ReportCategory>("alagamento");
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [severity, setSeverity] = useState<Severity | null>(null);
  const [neighborhood, setNeighborhood] = useState(pickedPlace.neighborhood);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setNeighborhood(pickedPlace.neighborhood);
  }, [pickedPlace.neighborhood]);

  const form = REPORT_FORMS[category];
  const primarySubtype = selectedTypes[0] ?? "";
  const suggested = primarySubtype
    ? suggestReportSeverity(category, primarySubtype, selected)
    : "media";
  const effectiveSeverity = severity ?? suggested;

  function handleCategoryChange(next: ReportCategory) {
    setCategory(next);
    setSelectedTypes([]);
    setSelected({});
    setSeverity(null);
  }

  function toggleType(typeId: string) {
    setSelectedTypes((prev) => {
      if (form.multiType) {
        return prev.includes(typeId) ? prev.filter((x) => x !== typeId) : [...prev, typeId];
      }
      return prev.includes(typeId) ? [] : [typeId];
    });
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
    if (!primarySubtype) {
      setErrorMsg("Escolha o que houve antes de enviar.");
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const detailsPayload: Record<string, string | string[]> = { ...selected };
      if (selectedTypes.length > 1) {
        detailsPayload.extras = selectedTypes.slice(1);
      }
      await createReport(accessToken, {
        category,
        subtype: primarySubtype,
        details: detailsPayload,
        severity: effectiveSeverity,
        lat: pickedPlace.lat,
        lng: pickedPlace.lng,
        neighborhood: neighborhood || undefined,
        body,
      });
      setBody("");
      setSelectedTypes([]);
      setSelected({});
      setSeverity(null);
      setSuccessMsg("Relato enviado! Ele entra no mapa após o atraso de proteção (1 a 4 min).");
      onCreated();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Erro ao enviar relato.");
    } finally {
      setBusy(false);
    }
  }

  const placeLine = [pickedPlace.street, neighborhood || pickedPlace.neighborhood, pickedPlace.city]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-display text-xl font-semibold text-ink">Relatar ocorrência</h2>
        <p className="text-xs text-muted">
          Toque no mapa ao fundo ou use o GPS para marcar a rua exata.
        </p>
      </div>

      {/* Cards visuais de categoria */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {CATEGORY_CARDS.map(({ id, label, desc, Icon }) => {
          const active = category === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleCategoryChange(id)}
              className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition ${
                active
                  ? "border-ink bg-ink text-bg shadow-sm"
                  : "border-border bg-bg text-ink hover:border-ink-3"
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span className="text-xs font-semibold">{label}</span>
              <span className={`text-[10px] leading-tight ${active ? "text-bg opacity-80" : "text-muted"}`}>
                {desc}
              </span>
            </button>
          );
        })}
      </div>

      {/* Localização legível (Rua, Bairro, Cidade) — nunca coordenadas cruas */}
      <div className="rounded-xl border border-border bg-bg p-3 space-y-2.5">
        <div className="text-xs">
          <span className="block text-muted">Local marcado</span>
          <strong className="text-sm text-ink">{placeLine}</strong>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onStartMapPick}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-ink hover:bg-bg"
          >
            <MapIcon className="h-3.5 w-3.5" />
            Marcar no mapa
          </button>
          <button
            type="button"
            onClick={onUseGps}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-ink hover:bg-bg"
          >
            <CrosshairIcon className="h-3.5 w-3.5" />
            Meu GPS
          </button>
        </div>
      </div>

      {form.alerts
        .filter((a) => !a.when || selectedTypes.some((st) => a.when!.includes(st)))
        .map((a, idx) => (
          <div key={idx} className="rounded-xl bg-warn-bg p-3 text-xs text-warn">
            {a.text}
          </div>
        ))}

      {errorMsg && (
        <div role="alert" className="rounded-xl bg-danger-bg p-3 text-xs text-danger">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl bg-ok-bg p-3 text-xs text-ok">{successMsg}</div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <span className="block text-xs font-semibold text-ink mb-2">
            {form.question}{" "}
            {form.multiType && (
              <span className="font-normal text-muted">(pode marcar vários)</span>
            )}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {form.types.map((t) => {
              const active = selectedTypes.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => toggleType(t.id)}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium border transition ${
                    active
                      ? "bg-accent text-card border-accent"
                      : "bg-bg text-text border-border hover:border-ink-3"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {form.groups
          .filter((g) => !g.when || selectedTypes.some((st) => g.when!.includes(st)))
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
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-medium border transition ${
                        active
                          ? "bg-ink text-bg border-ink"
                          : "bg-bg text-text border-border hover:border-ink-3"
                      }`}
                    >
                      {o.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

        <label className="block text-xs font-medium text-ink">
          Bairro
          <input
            type="text"
            value={neighborhood}
            onChange={(e) => setNeighborhood(e.target.value)}
            placeholder="Ex.: Barra, Rio Vermelho, Pituba..."
            className="mt-1 w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-text focus:outline-none focus:ring-2 focus:ring-accent"
          />
        </label>

        <label className="block text-xs font-medium text-ink">
          Descrição curta (opcional, máx. 280 caracteres)
          <textarea
            rows={2}
            maxLength={280}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={form.descriptionPlaceholder}
            className="mt-1 w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-text focus:outline-none focus:ring-2 focus:ring-accent"
          />
        </label>

        <div className="rounded-xl border border-border bg-bg p-3 flex items-center justify-between gap-2 text-xs">
          <span className="text-muted">Gravidade sugerida</span>
          <strong className="text-ink">
            {effectiveSeverity} · {form.severityLegend[effectiveSeverity]}
          </strong>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="w-full h-11 rounded-xl bg-ink px-4 text-sm font-semibold text-bg hover:bg-ink-2 disabled:opacity-60"
        >
          {busy ? "Enviando..." : accessToken ? "Publicar relato" : "Entrar para relatar"}
        </button>

        <p className="text-[11px] leading-relaxed text-muted">{PRIVACY_EMERGENCY_NOTICE}</p>
      </form>
    </section>
  );
}
