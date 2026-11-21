import { SALVADOR_MAP, type ReportCategory } from "@salvavia/shared";
import { useQuery } from "@tanstack/react-query";
import maplibregl from "maplibre-gl";
import { Protocol } from "pmtiles";
import { useEffect, useRef, useState } from "react";
import { fetchPublicReports, type PublicReport } from "../lib/api.js";
import { isSafeHttpUrl } from "../lib/image-sanitizer.js";

const PMTILES_URL = import.meta.env.VITE_PMTILES_URL ?? "/salvador.pmtiles";

const LAYER_OPTIONS: Array<{ id: ReportCategory; label: string; icon: string }> = [
  { id: "alagamento", label: "Alagamento", icon: "≈" },
  { id: "transito", label: "Trânsito", icon: "▲" },
  { id: "infraestrutura", label: "Infraestrutura", icon: "■" },
];

function cssVar(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

function reportsToGeoJson(reports: PublicReport[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: reports.map((r) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [r.lng, r.lat] },
      properties: {
        id: r.id,
        category: r.category,
        subtype: r.subtype,
        body: r.body,
        status: r.status,
      },
    })),
  };
}

export function SalvadorMap() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [mapStatus, setMapStatus] = useState<"loading" | "pmtiles" | "fallback">("loading");
  const [selectedReport, setSelectedReport] = useState<PublicReport | null>(null);
  const [activeLayers, setActiveLayers] = useState<ReportCategory[]>([
    "alagamento",
    "transito",
    "infraestrutura",
  ]);

  const reportsQuery = useQuery({
    queryKey: ["public-reports", activeLayers],
    queryFn: () => fetchPublicReports(activeLayers),
  });

  function toggleLayer(id: ReportCategory) {
    setActiveLayers((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const protocol = new Protocol();
    maplibregl.addProtocol("pmtiles", protocol.tile);

    const cBg = cssVar("--bg", "Canvas");
    const cBorder = cssVar("--border", "GrayText");
    const cMuted = cssVar("--muted", "GrayText");
    const cInk = cssVar("--ink", "CanvasText");
    const cCard = cssVar("--card", "Canvas");
    const cAlagamento = cssVar("--layer-alagamento", "Highlight");
    const cTransito = cssVar("--layer-transito", "Highlight");
    const cInfra = cssVar("--layer-infra", "GrayText");
    const cOkBg = cssVar("--ok-bg", "Canvas");

    let cancelled = false;

    async function init() {
      let hasLocalPmtiles = false;
      try {
        const head = await fetch(PMTILES_URL, { method: "HEAD" });
        const contentType = head.headers.get("content-type") ?? "";
        hasLocalPmtiles = head.ok && !contentType.includes("text/html");
      } catch {
        hasLocalPmtiles = false;
      }

      if (cancelled || !container) return;

      const baseLayers: maplibregl.LayerSpecification[] = hasLocalPmtiles
        ? [
            { id: "background", type: "background", paint: { "background-color": cBg } },
            {
              id: "water",
              type: "fill",
              source: "salvador",
              "source-layer": "water",
              paint: { "fill-color": cOkBg },
            },
            {
              id: "landuse-park",
              type: "fill",
              source: "salvador",
              "source-layer": "landuse",
              filter: ["in", "kind", "park", "forest", "garden", "wood"],
              paint: { "fill-color": cOkBg, "fill-opacity": 0.6 },
            },
            {
              id: "buildings",
              type: "fill",
              source: "salvador",
              "source-layer": "buildings",
              minzoom: 14,
              paint: { "fill-color": cBorder, "fill-opacity": 0.45 },
            },
            {
              id: "roads-minor",
              type: "line",
              source: "salvador",
              "source-layer": "roads",
              filter: ["in", "kind", "minor_road", "other", "path"],
              paint: { "line-color": cCard, "line-width": 1.2 },
            },
            {
              id: "roads-major",
              type: "line",
              source: "salvador",
              "source-layer": "roads",
              filter: ["in", "kind", "major_road", "highway"],
              paint: { "line-color": cMuted, "line-width": 2 },
            },
          ]
        : [{ id: "background", type: "background", paint: { "background-color": cBg } }];

      const style: maplibregl.StyleSpecification = {
        version: 8,
        sources: hasLocalPmtiles
          ? {
              salvador: {
                type: "vector",
                url: `pmtiles://${PMTILES_URL}`,
                attribution: "© colaboradores do OpenStreetMap",
              },
            }
          : {},
        layers: baseLayers,
      };

      const map = new maplibregl.Map({
        container,
        style,
        center: [SALVADOR_MAP.center[0], SALVADOR_MAP.center[1]],
        zoom: SALVADOR_MAP.zoom,
        minZoom: SALVADOR_MAP.minZoom,
        maxZoom: SALVADOR_MAP.maxZoom,
        maxBounds: [
          [SALVADOR_MAP.bounds[0][0], SALVADOR_MAP.bounds[0][1]],
          [SALVADOR_MAP.bounds[1][0], SALVADOR_MAP.bounds[1][1]],
        ],
      });

      map.on("load", () => {
        map.addSource("reports-source", {
          type: "geojson",
          data: reportsToGeoJson(reportsQuery.data ?? []),
        });
        map.addLayer({
          id: "reports-pins",
          type: "circle",
          source: "reports-source",
          paint: {
            "circle-radius": 8,
            "circle-stroke-width": 2,
            "circle-stroke-color": cInk,
            "circle-color": [
              "match",
              ["get", "category"],
              "alagamento",
              cAlagamento,
              "transito",
              cTransito,
              "infraestrutura",
              cInfra,
              cInk,
            ],
          },
        });

        map.on("click", "reports-pins", (e) => {
          const id = e.features?.[0]?.properties?.id as string | undefined;
          const found = (reportsQuery.data ?? []).find((r) => r.id === id) ?? null;
          setSelectedReport(found);
        });
      });

      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      mapRef.current = map;
      setMapStatus(hasLocalPmtiles ? "pmtiles" : "fallback");
    }

    void init();

    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      maplibregl.removeProtocol("pmtiles");
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource("reports-source") as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(reportsToGeoJson(reportsQuery.data ?? []));
    }
  }, [reportsQuery.data]);

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {LAYER_OPTIONS.map((layer) => {
              const active = activeLayers.includes(layer.id);
              return (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => toggleLayer(layer.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium border ${
                    active ? "bg-ink text-bg border-ink" : "bg-bg text-muted border-border"
                  }`}
                >
                  <span aria-hidden="true">{layer.icon}</span>
                  {layer.label}
                </button>
              );
            })}
          </div>
          <span className="rounded-full bg-ok-bg px-3 py-1 text-xs font-medium text-ok">
            {mapStatus === "loading" && "Carregando mapa..."}
            {mapStatus === "pmtiles" && "PMTiles ativo"}
            {mapStatus === "fallback" && "Base local"}
          </span>
        </div>

        <div
          ref={containerRef}
          className="h-[380px] w-full bg-bg"
          aria-label="Mapa interativo de Salvador"
        />

        {selectedReport && (
          <div className="border-t border-border bg-bg px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
            <div>
              <strong className="uppercase text-ink">
                {selectedReport.category} · {selectedReport.subtype}
              </strong>{" "}
              <span className="text-muted">({selectedReport.status})</span>
              {selectedReport.body && <p className="text-text mt-0.5">{selectedReport.body}</p>}
            </div>
            <button
              type="button"
              onClick={() => setSelectedReport(null)}
              className="rounded border border-border px-2 py-1 text-ink"
            >
              Fechar
            </button>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <h3 className="font-display text-base font-semibold text-ink">
          Relatos ativos ({reportsQuery.data?.length ?? 0})
        </h3>
        {reportsQuery.isLoading && <p className="text-sm text-muted">Buscando relatos...</p>}
        {reportsQuery.isError && (
          <p className="text-sm text-danger">Não foi possível carregar os relatos agora.</p>
        )}
        {reportsQuery.data && reportsQuery.data.length === 0 && (
          <p className="text-sm text-muted">Nenhum relato ativo nas camadas selecionadas.</p>
        )}
        {reportsQuery.data && reportsQuery.data.length > 0 && (
          <ul className="grid gap-3 sm:grid-cols-2">
            {reportsQuery.data.map((r) => (
              <li key={r.id} className="rounded-lg border border-border bg-bg p-3 space-y-1">
                <div className="flex items-center justify-between text-xs text-muted">
                  <strong className="uppercase text-ink">
                    {r.category} · {r.subtype}
                  </strong>
                  <span>{r.status}</span>
                </div>
                {r.body && <p className="text-sm text-text">{r.body}</p>}
                <div className="text-xs text-muted flex flex-wrap items-center gap-2">
                  <span>
                    Fonte: {r.source} {r.neighborhood ? `· ${r.neighborhood}` : ""}
                  </span>
                  {isSafeHttpUrl(r.sourceUrl) && (
                    <a
                      href={r.sourceUrl!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-ink underline"
                    >
                      Ver comunicado
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
