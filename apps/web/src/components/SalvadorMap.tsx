import {
  PRIVACY_EMERGENCY_NOTICE,
  SALVADOR_MAP,
  SALVADOR_NEIGHBORHOODS,
  haversineMeters,
  type ReportCategory,
} from "@salvavia/shared";
import { useQuery } from "@tanstack/react-query";
import maplibregl from "maplibre-gl";
import { PMTiles, Protocol, type RangeResponse, type Source } from "pmtiles";
import { useEffect, useRef, useState } from "react";
import { fetchPublicReports, type PublicReport } from "../lib/api.js";
import { isSafeHttpUrl } from "../lib/image-sanitizer.js";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  CloseIcon,
  CrosshairIcon,
  FloodIcon,
  InfraIcon,
  MoonIcon,
  NoiseIcon,
  PlusIcon,
  SunIcon,
  TrafficIcon,
} from "./Icons.js";

const PMTILES_URL = import.meta.env.VITE_PMTILES_URL || "/salvador.pmtiles";

/**
 * Suporta tanto servidores com HTTP 206 Range (R2/dev) quanto ativos estáticos
 * que respondem 200 OK com o arquivo completo (Cloudflare Workers Static Assets).
 */
class HybridRangeSource implements Source {
  private fullBufferPromise: Promise<ArrayBuffer> | null = null;
  constructor(private readonly url: string) {}

  getKey(): string {
    return this.url;
  }

  async getBytes(offset: number, length: number, signal?: AbortSignal): Promise<RangeResponse> {
    if (this.fullBufferPromise) {
      const buf = await this.fullBufferPromise;
      return { data: buf.slice(offset, offset + length) };
    }
    const res = await fetch(this.url, {
      headers: { Range: `bytes=${offset}-${offset + length - 1}` },
      ...(signal ? { signal } : {}),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ao carregar mapa.`);
    }
    if (res.status === 206) {
      return { data: await res.arrayBuffer() };
    }
    this.fullBufferPromise = res.arrayBuffer();
    const buf = await this.fullBufferPromise;
    return { data: buf.slice(offset, offset + length) };
  }
}

const LAYER_OPTIONS: Array<{
  id: ReportCategory;
  label: string;
  activeBg: string;
  Icon: typeof FloodIcon;
}> = [
  { id: "alagamento", label: "Alagamento", activeBg: "bg-layer-alagamento text-card border-layer-alagamento", Icon: FloodIcon },
  { id: "transito", label: "Trânsito", activeBg: "bg-layer-transito text-card border-layer-transito", Icon: TrafficIcon },
  { id: "infraestrutura", label: "Infra", activeBg: "bg-layer-infra text-card border-layer-infra", Icon: InfraIcon },
  { id: "ruido", label: "Ruído / Paredão", activeBg: "bg-layer-ruido text-card border-layer-ruido", Icon: NoiseIcon },
];

export interface PickedPlaceInfo {
  lat: number;
  lng: number;
  street?: string;
  neighborhood: string;
  city: string;
}

function cssVar(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

function findNearestNeighborhood(lat: number, lng: number): string {
  let nearest = SALVADOR_NEIGHBORHOODS[0]?.name ?? "Salvador";
  let bestDist = Infinity;
  for (const n of SALVADOR_NEIGHBORHOODS) {
    const d = haversineMeters(lat, lng, n.lat, n.lng);
    if (d < bestDist) {
      bestDist = d;
      nearest = n.name;
    }
  }
  return nearest;
}

function resolvePlaceFromMap(
  map: maplibregl.Map | null,
  lat: number,
  lng: number,
): PickedPlaceInfo {
  const neighborhood = findNearestNeighborhood(lat, lng);
  let street: string | undefined;

  if (map) {
    try {
      const pt = map.project([lng, lat]);
      const box: [maplibregl.PointLike, maplibregl.PointLike] = [
        [pt.x - 18, pt.y - 18],
        [pt.x + 18, pt.y + 18],
      ];
      const roadFeatures = map.queryRenderedFeatures(box, {
        layers: ["roads-minor", "roads-major"].filter((id) => Boolean(map.getLayer(id))),
      });
      const roadName = roadFeatures.find((f) => typeof f.properties?.name === "string")?.properties
        ?.name as string | undefined;
      if (roadName) street = roadName;
    } catch {
      // ignora se camada ainda não carregou
    }
  }

  return {
    lat,
    lng,
    ...(street ? { street } : {}),
    neighborhood,
    city: "Salvador, BA",
  };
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

function pointToGeoJson(coords: { lat: number; lng: number } | null): GeoJSON.FeatureCollection {
  if (!coords) return { type: "FeatureCollection", features: [] };
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [coords.lng, coords.lat] },
        properties: {},
      },
    ],
  };
}

function statusBadgeClass(status: string): string {
  if (status === "confirmado") return "bg-ok-bg text-ok";
  if (status === "em_verificacao") return "bg-warn-bg text-warn";
  return "bg-bg text-muted border border-border";
}

interface SalvadorMapProps {
  dark: boolean;
  onToggleDark: () => void;
  showSheet: boolean;
  pickingLocation: boolean;
  mapPickConfirmMode: boolean;
  pickedPlace: PickedPlaceInfo;
  userCoords: { lat: number; lng: number } | null;
  onUpdateUserCoords: (coords: { lat: number; lng: number }) => void;
  onPickPlace: (place: PickedPlaceInfo) => void;
  onOpenReport: () => void;
  onConfirmMapPick: () => void;
}

export function SalvadorMap({
  dark,
  onToggleDark,
  showSheet,
  pickingLocation,
  mapPickConfirmMode,
  pickedPlace,
  userCoords,
  onUpdateUserCoords,
  onPickPlace,
  onOpenReport,
  onConfirmMapPick,
}: SalvadorMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [mapStatus, setMapStatus] = useState<"loading" | "pmtiles" | "fallback" | "error">("loading");
  const [selectedReport, setSelectedReport] = useState<PublicReport | null>(null);
  const [selectedNeighborhood, setSelectedNeighborhood] = useState<string>("");
  const [sheetExpanded, setSheetExpanded] = useState(false);

  const [activeLayers, setActiveLayers] = useState<ReportCategory[]>([
    "alagamento",
    "transito",
    "infraestrutura",
    "ruido",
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

  function recenterOnUser() {
    if (!navigator.geolocation || !mapRef.current) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      const lng = Number(pos.coords.longitude.toFixed(5));
      const lat = Number(pos.coords.latitude.toFixed(5));
      onUpdateUserCoords({ lat, lng });
      mapRef.current?.flyTo({ center: [lng, lat], zoom: 15.5, duration: 700 });
      const resolved = resolvePlaceFromMap(mapRef.current, lat, lng);
      if (pickingLocation) {
        onPickPlace(resolved);
      } else {
        setSelectedNeighborhood(resolved.neighborhood);
      }
    });
  }

  function focusReport(r: PublicReport) {
    setSelectedReport(r);
    setSheetExpanded(false);
    mapRef.current?.flyTo({ center: [r.lng, r.lat], zoom: 15.5, duration: 600 });
  }

  function handleNeighborhoodChange(name: string) {
    setSelectedNeighborhood(name);
    if (!name) {
      mapRef.current?.flyTo({
        center: [SALVADOR_MAP.center[0], SALVADOR_MAP.center[1]],
        zoom: SALVADOR_MAP.zoom,
        duration: 700,
      });
      return;
    }
    const found = SALVADOR_NEIGHBORHOODS.find((n) => n.name === name);
    if (found) {
      mapRef.current?.flyTo({ center: [found.lng, found.lat], zoom: 14.5, duration: 700 });
    }
  }

  const visibleReports = (reportsQuery.data ?? []).filter((r) =>
    selectedNeighborhood
      ? r.neighborhood?.toLowerCase() === selectedNeighborhood.toLowerCase()
      : true,
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const protocol = new Protocol();
    const resolvedPmtilesUrl = PMTILES_URL.startsWith("http")
      ? PMTILES_URL
      : `${window.location.origin}${PMTILES_URL}`;
    protocol.add(new PMTiles(new HybridRangeSource(resolvedPmtilesUrl)));
    maplibregl.addProtocol("pmtiles", protocol.tile);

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

      const cBg = cssVar("--bg", "Canvas");
      const cBorder = cssVar("--border", "GrayText");
      const cMuted = cssVar("--muted", "GrayText");
      const cInk = cssVar("--ink", "CanvasText");
      const cText = cssVar("--text", "CanvasText");
      const cCard = cssVar("--card", "Canvas");
      const cAccent = cssVar("--accent", "Highlight");
      const cAlagamento = cssVar("--layer-alagamento", "Highlight");
      const cTransito = cssVar("--layer-transito", "Highlight");
      const cInfra = cssVar("--layer-infra", "GrayText");
      const cRuido = cssVar("--layer-ruido", "Highlight");
      const cOkBg = cssVar("--ok-bg", "Canvas");
      const cAccentInk = cssVar("--accent-ink", "GrayText");

      const baseLayers: maplibregl.LayerSpecification[] = hasLocalPmtiles
        ? [
            { id: "background", type: "background", paint: { "background-color": cBg } },
            {
              id: "earth",
              type: "fill",
              source: "salvador",
              "source-layer": "earth",
              paint: { "fill-color": cBg },
            },
            {
              id: "water",
              type: "fill",
              source: "salvador",
              "source-layer": "water",
              paint: { "fill-color": cAlagamento, "fill-opacity": 0.24 },
            },
            {
              id: "landuse-park",
              type: "fill",
              source: "salvador",
              "source-layer": "landuse",
              filter: ["in", ["get", "kind"], ["literal", ["park", "forest", "garden", "wood"]]],
              paint: { "fill-color": cOkBg, "fill-opacity": 0.7 },
            },
            {
              id: "buildings",
              type: "fill",
              source: "salvador",
              "source-layer": "buildings",
              minzoom: 13,
              paint: { "fill-color": cBorder, "fill-opacity": 0.6 },
            },
            {
              id: "roads-minor",
              type: "line",
              source: "salvador",
              "source-layer": "roads",
              filter: ["in", ["get", "kind"], ["literal", ["minor_road", "other", "path"]]],
              paint: { "line-color": cMuted, "line-opacity": 0.45, "line-width": 1.1 },
            },
            {
              id: "roads-major",
              type: "line",
              source: "salvador",
              "source-layer": "roads",
              filter: ["in", ["get", "kind"], ["literal", ["medium_road", "major_road", "highway"]]],
              paint: { "line-color": cAccentInk, "line-width": 2.2 },
            },
            {
              id: "roads-labels",
              type: "symbol",
              source: "salvador",
              "source-layer": "roads",
              minzoom: 13,
              layout: {
                "symbol-placement": "line",
                "text-field": ["coalesce", ["get", "name:pt"], ["get", "name"]],
                "text-font": ["Noto Sans Regular"],
                "text-size": 11,
                "text-max-angle": 30,
              },
              paint: {
                "text-color": cText,
                "text-halo-color": cCard,
                "text-halo-width": 1.6,
              },
            },
            {
              id: "places-labels",
              type: "symbol",
              source: "salvador",
              "source-layer": "places",
              minzoom: 10,
              layout: {
                "text-field": ["coalesce", ["get", "name:pt"], ["get", "name"]],
                "text-font": ["Noto Sans Regular"],
                "text-size": ["interpolate", ["linear"], ["zoom"], 10, 11, 14, 14],
              },
              paint: {
                "text-color": cInk,
                "text-halo-color": cCard,
                "text-halo-width": 2,
              },
            },
          ]
        : [{ id: "background", type: "background", paint: { "background-color": cBg } }];

      const style: maplibregl.StyleSpecification = {
        version: 8,
        ...(hasLocalPmtiles
          ? { glyphs: `${window.location.origin}/fonts/{fontstack}/{range}.pbf` }
          : {}),
        sources: hasLocalPmtiles
          ? {
              salvador: {
                type: "vector",
                url: `pmtiles://${resolvedPmtilesUrl}`,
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

      let mapLoaded = false;
      map.on("load", () => {
        mapLoaded = true;
        map.addSource("reports-source", {
          type: "geojson",
          data: reportsToGeoJson(reportsQuery.data ?? []),
        });
        map.addLayer({
          id: "reports-pins",
          type: "circle",
          source: "reports-source",
          paint: {
            "circle-radius": 9,
            "circle-stroke-width": 2.5,
            "circle-stroke-color": cCard,
            "circle-color": [
              "match",
              ["get", "category"],
              "alagamento",
              cAlagamento,
              "transito",
              cTransito,
              "infraestrutura",
              cInfra,
              "ruido",
              cRuido,
              cInk,
            ],
          },
        });

        // Indicador da posição GPS do usuário
        map.addSource("user-gps-source", {
          type: "geojson",
          data: pointToGeoJson(userCoords),
        });
        map.addLayer({
          id: "user-gps-halo",
          type: "circle",
          source: "user-gps-source",
          paint: {
            "circle-radius": 16,
            "circle-color": cAlagamento,
            "circle-opacity": 0.25,
          },
        });
        map.addLayer({
          id: "user-gps-dot",
          type: "circle",
          source: "user-gps-source",
          paint: {
            "circle-radius": 7,
            "circle-color": cAlagamento,
            "circle-stroke-width": 2.5,
            "circle-stroke-color": cCard,
          },
        });

        // Pino de marcação ao relatar no mapa
        map.addSource("picked-location-source", {
          type: "geojson",
          data: pointToGeoJson(pickingLocation ? pickedPlace : null),
        });
        map.addLayer({
          id: "picked-location-halo",
          type: "circle",
          source: "picked-location-source",
          paint: {
            "circle-radius": 18,
            "circle-color": cAccent,
            "circle-opacity": 0.28,
          },
        });
        map.addLayer({
          id: "picked-location-pin",
          type: "circle",
          source: "picked-location-source",
          paint: {
            "circle-radius": 9,
            "circle-color": cAccent,
            "circle-stroke-width": 3,
            "circle-stroke-color": cInk,
          },
        });

        map.on("click", "reports-pins", (e) => {
          const id = e.features?.[0]?.properties?.id as string | undefined;
          const found = (reportsQuery.data ?? []).find((r) => r.id === id) ?? null;
          if (found) setSelectedReport(found);
        });
      });

      map.on("error", (e) => {
        if (mapLoaded) return;
        const msg = e?.error?.message ?? "";
        if (msg.includes("fonts/")) return;
        setMapStatus("error");
      });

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
  }, [dark]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const onClick = (e: maplibregl.MapMouseEvent) => {
      if (!pickingLocation) return;
      const lat = Number(e.lngLat.lat.toFixed(5));
      const lng = Number(e.lngLat.lng.toFixed(5));
      onPickPlace(resolvePlaceFromMap(map, lat, lng));
    };
    map.on("click", onClick);
    return () => {
      map.off("click", onClick);
    };
  }, [pickingLocation, onPickPlace]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource("reports-source") as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(reportsToGeoJson(reportsQuery.data ?? []));
  }, [reportsQuery.data]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const gpsSrc = map.getSource("user-gps-source") as maplibregl.GeoJSONSource | undefined;
    if (gpsSrc) gpsSrc.setData(pointToGeoJson(userCoords));
  }, [userCoords]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const pickSrc = map.getSource("picked-location-source") as maplibregl.GeoJSONSource | undefined;
    if (pickSrc) pickSrc.setData(pointToGeoJson(pickingLocation ? pickedPlace : null));
  }, [pickingLocation, pickedPlace]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-bg">
      {/* Canvas do mapa em tela cheia */}
      <div
        ref={containerRef}
        className={`absolute inset-0 h-full w-full ${pickingLocation ? "cursor-crosshair" : ""}`}
        aria-label="Mapa interativo de Salvador"
      />

      {/* Barra superior flutuante: marca, filtro de bairro, camadas e tema */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2 md:left-24">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-2xl border border-border bg-card px-2.5 py-1.5 shadow-md">
          <span className="font-display text-base font-semibold text-ink px-1.5">SalvaVia</span>
          <select
            aria-label="Filtrar por bairro de Salvador"
            value={selectedNeighborhood}
            onChange={(e) => handleNeighborhoodChange(e.target.value)}
            className="rounded-full border border-border bg-bg px-2.5 py-1 text-xs font-medium text-ink focus:outline-none focus:ring-2 focus:ring-accent"
          >
            <option value="">Salvador · Todos os bairros</option>
            {SALVADOR_NEIGHBORHOODS.map((b) => (
              <option key={b.name} value={b.name}>
                {b.name}
              </option>
            ))}
          </select>
          <div className="h-4 w-px bg-border mx-0.5 hidden sm:block" />
          {LAYER_OPTIONS.map(({ id, label, activeBg, Icon }) => {
            const active = activeLayers.includes(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => toggleLayer(id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  active ? activeBg : "border-border bg-bg text-muted hover:text-ink"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <span className="hidden sm:inline-flex items-center rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-ok shadow-sm">
            {mapStatus === "loading" && "Carregando mapa..."}
            {mapStatus === "pmtiles" && "Mapa vetorial ativo"}
            {mapStatus === "fallback" && "Base local"}
            {mapStatus === "error" && "Erro ao ler PMTiles (Range)"}
          </span>
          <button
            type="button"
            onClick={onToggleDark}
            aria-label={dark ? "Ativar tema claro" : "Ativar tema escuro"}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-ink shadow-md hover:bg-bg"
          >
            {dark ? <SunIcon className="h-4 w-4" /> : <MoonIcon className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Banner de seleção de ponto no mapa (mostra rua e bairro, nunca coordenadas cruas) */}
      {pickingLocation && (
        <div className="pointer-events-none absolute top-20 left-1/2 z-20 -translate-x-1/2 w-[90%] max-w-md flex flex-col items-center gap-2">
          <div className="rounded-2xl bg-ink px-4 py-2 text-center text-xs font-medium text-bg shadow-lg">
            Toque no mapa para marcar:{" "}
            <strong>
              {pickedPlace.street ? `${pickedPlace.street} · ` : ""}
              {pickedPlace.neighborhood}, {pickedPlace.city}
            </strong>
          </div>
          {mapPickConfirmMode && (
            <button
              type="button"
              onClick={onConfirmMapPick}
              className="pointer-events-auto rounded-full bg-accent px-5 py-2 text-xs font-semibold text-card shadow-lg"
            >
              Confirmar este ponto
            </button>
          )}
        </div>
      )}

      {/* Pilha flutuante na zona do polegar (direita) */}
      {showSheet && (
        <div className="absolute right-4 bottom-28 md:bottom-8 z-20 flex flex-col items-end gap-2.5">
          <button
            type="button"
            onClick={recenterOnUser}
            aria-label="Centralizar na minha localização"
            className="flex h-12 w-12 items-center justify-center rounded-full border border-border bg-card text-ink shadow-lg hover:bg-bg"
          >
            <CrosshairIcon className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onOpenReport}
            className="inline-flex h-12 items-center gap-2 rounded-full bg-accent px-5 text-sm font-semibold text-card shadow-lg hover:opacity-95"
          >
            <PlusIcon className="h-4 w-4" />
            Relatar
          </button>
        </div>
      )}

      {/* Card flutuante do pin selecionado */}
      {showSheet && selectedReport && (
        <div className="absolute left-3 right-3 bottom-28 z-20 mx-auto max-w-md rounded-2xl border border-border bg-card p-4 shadow-xl md:left-24 md:right-auto md:bottom-8 md:w-96">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${statusBadgeClass(selectedReport.status)}`}>
                {selectedReport.status}
              </span>
              <h3 className="mt-1 font-display text-base font-semibold capitalize text-ink">
                {selectedReport.category} · {selectedReport.subtype}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedReport(null)}
              aria-label="Fechar detalhe"
              className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-bg hover:text-ink"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>
          {selectedReport.body && <p className="mt-2 text-sm text-text">{selectedReport.body}</p>}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted">
            <span>
              Fonte: {selectedReport.source}
              {selectedReport.neighborhood ? ` · ${selectedReport.neighborhood}` : ""}
            </span>
            {isSafeHttpUrl(selectedReport.sourceUrl) && (
              <a
                href={selectedReport.sourceUrl!}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-ink underline"
              >
                Ver comunicado
              </a>
            )}
          </div>
        </div>
      )}

      {/* Bottom Sheet (mobile) / Painel flutuante (desktop) de relatos ativos */}
      {showSheet && !selectedReport && (
        <aside
          className={`absolute left-3 right-3 bottom-20 z-10 rounded-2xl border border-border bg-card shadow-xl transition-all md:left-24 md:right-auto md:bottom-6 md:w-96 ${
            sheetExpanded ? "max-h-[58dvh]" : "max-h-24"
          } flex flex-col overflow-hidden`}
        >
          <button
            type="button"
            onClick={() => setSheetExpanded((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3 text-left"
          >
            <div>
              <div className="mx-auto mb-1.5 h-1 w-10 rounded-full bg-border md:hidden" />
              <div className="flex items-center gap-2">
                <span className="font-display text-sm font-semibold text-ink">
                  {selectedNeighborhood ? `Relatos em ${selectedNeighborhood}` : "Relatos ativos em Salvador"}
                </span>
                <span className="rounded-full bg-accent-bg px-2 py-0.5 text-xs font-semibold text-accent-ink">
                  {visibleReports.length}
                </span>
              </div>
              <p className="text-xs text-muted">
                {reportsQuery.isLoading
                  ? "Atualizando camadas..."
                  : visibleReports.length
                    ? "Toque para ver no mapa"
                    : "Nenhum relato ativo nesta área"}
              </p>
            </div>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-bg text-ink">
              {sheetExpanded ? (
                <ChevronDownIcon className="h-4 w-4" />
              ) : (
                <ChevronUpIcon className="h-4 w-4" />
              )}
            </span>
          </button>

          {sheetExpanded && (
            <div className="flex-1 overflow-y-auto border-t border-border px-4 py-3 space-y-2.5">
              {reportsQuery.isError && (
                <p className="rounded-lg bg-danger-bg p-3 text-xs text-danger">
                  Não foi possível carregar os relatos agora.
                </p>
              )}
              {reportsQuery.data && visibleReports.length === 0 && (
                <p className="text-xs text-muted">
                  Estado vazio: quando moradores ou fontes oficiais publicarem, os relatos aparecem
                  aqui.
                </p>
              )}
              {visibleReports.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => focusReport(r)}
                  className="w-full rounded-xl border border-border bg-bg p-3 text-left transition hover:border-ink-3"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <strong className="capitalize text-ink">
                      {r.category} · {r.subtype}
                    </strong>
                    <span className={`rounded-full px-2 py-0.5 font-medium ${statusBadgeClass(r.status)}`}>
                      {r.status}
                    </span>
                  </div>
                  {r.body && <p className="mt-1 text-xs text-text line-clamp-2">{r.body}</p>}
                </button>
              ))}
              <p className="pt-2 text-[11px] leading-relaxed text-muted">
                {PRIVACY_EMERGENCY_NOTICE}
              </p>
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
