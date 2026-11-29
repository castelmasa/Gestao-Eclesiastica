import React, { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import {
  MapPin,
  Search,
  Building2,
  Users,
  Navigation,
  RefreshCw,
  Edit,
  MessageCircle,
  LocateFixed,
  Compass,
  Filter,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";

// Corrige caminho padrão de ícones do Leaflet caso algum marcador padrão seja usado
try {
  delete (L.Icon.Default.prototype as any)._getIconUrl;
  L.Icon.Default.mergeOptions({
    iconRetinaUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png",
    iconUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png",
    shadowUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png",
  });
} catch {
  // Ignore em ambientes SSR/headless
}

interface GeoCacheEntry {
  lat: number;
  lng: number;
  precision: "exact" | "bairro" | "cidade";
  displayName?: string;
  updatedAt: number;
}

const GEOCODE_CACHE_KEY = "obpc_geocode_cache_v1";
const DEFAULT_CENTER: [number, number] = [-21.2281, -50.8683]; // Valparaíso - SP

function loadGeocodeCache(): Record<string, GeoCacheEntry> {
  try {
    const raw = localStorage.getItem(GEOCODE_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveGeocodeCache(cache: Record<string, GeoCacheEntry>) {
  try {
    localStorage.setItem(GEOCODE_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota errors
  }
}

function normalizeQueryKey(parts: string[]): string {
  return parts
    .map((p) => p.trim().toLowerCase().replace(/\s+/g, " "))
    .filter(Boolean)
    .join("|");
}

function hashOffset(seed: string): [number, number] {
  let h1 = 0;
  let h2 = 0;
  for (let i = 0; i < seed.length; i++) {
    h1 = (h1 * 31 + seed.charCodeAt(i)) % 10000;
    h2 = (h2 * 37 + seed.charCodeAt(i)) % 10000;
  }
  const latOffset = ((h1 / 10000) - 0.5) * 0.0014;
  const lngOffset = ((h2 / 10000) - 0.5) * 0.0014;
  return [latOffset, lngOffset];
}

async function queryNominatim(q: string): Promise<{ lat: number; lng: number; displayName: string } | null> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, {
    headers: {
      Accept: "application/json",
    },
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (!Array.isArray(data) || data.length === 0) return null;
  const lat = Number(data[0].lat);
  const lng = Number(data[0].lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return {
    lat,
    lng,
    displayName: String(data[0].display_name || q),
  };
}

function createPinIcon(type: "church" | "exact" | "approx" | "selected") {
  const styles = {
    church: {
      bg: "#d97706",
      border: "#fef3c7",
      size: 36,
      html: `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 22H6"/><path d="M12 11v11"/><path d="M12 2v4"/><path d="M10 4h4"/><path d="M6 22V10l6-4 6 4v12"/></svg>`,
    },
    exact: {
      bg: "#2563eb",
      border: "#ffffff",
      size: 28,
      html: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`,
    },
    approx: {
      bg: "#059669",
      border: "#ffffff",
      size: 26,
      html: `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/></svg>`,
    },
    selected: {
      bg: "#7c3aed",
      border: "#fef08a",
      size: 34,
      html: `<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`,
    },
  }[type];

  return L.divIcon({
    className: "custom-obpc-map-marker",
    html: `<div style="width:${styles.size}px;height:${styles.size}px;border-radius:9999px;background:${styles.bg};border:2.5px solid ${styles.border};box-shadow:0 4px 12px rgba(15,23,42,0.35);display:flex;align-items:center;justify-content:center;">${styles.html}</div>`,
    iconSize: [styles.size, styles.size],
    iconAnchor: [styles.size / 2, styles.size / 2],
    popupAnchor: [0, -(styles.size / 2)],
  });
}

function MapViewportController({
  targetCenter,
  targetZoom,
}: {
  targetCenter: [number, number] | null;
  targetZoom: number;
}) {
  const map = useMap();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 120);

    const container = map.getContainer();
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            map.invalidateSize();
          })
        : null;
    if (observer && container) observer.observe(container);

    return () => {
      window.clearTimeout(timer);
      observer?.disconnect();
    };
  }, [map]);

  useEffect(() => {
    if (targetCenter) {
      map.flyTo(targetCenter, targetZoom, { duration: 0.7 });
    }
  }, [map, targetCenter, targetZoom]);

  return null;
}

interface MembrosMapTabProps {
  members: any[];
  churchData: any;
  activeBranchName?: string;
  activeBranchObj?: any;
  onEditMember: (member: any) => void;
  onOpenWhatsApp?: (member: any) => void;
}

export function MembrosMapTab({
  members,
  churchData,
  activeBranchName,
  activeBranchObj,
  onEditMember,
  onOpenWhatsApp,
}: MembrosMapTabProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [bairroFilter, setBairroFilter] = useState("todos");
  const [statusFilter, setStatusFilter] = useState("todos");
  const [onlyPinned, setOnlyPinned] = useState(false);

  const [geoCache, setGeoCache] = useState<Record<string, GeoCacheEntry>>(() => loadGeocodeCache());
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [mapCenterTarget, setMapCenterTarget] = useState<[number, number] | null>(null);
  const [mapZoomTarget, setMapZoomTarget] = useState<number>(14);

  const [isBatchGeocoding, setIsBatchGeocoding] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ current: 0, total: 0 });
  const [geocodingMemberId, setGeocodingMemberId] = useState<string | null>(null);
  const cancelBatchRef = useRef(false);

  const churchName = activeBranchObj?.name || activeBranchName || churchData?.nome || "Igreja Sede OBPC";
  const churchEndereco = activeBranchObj?.address || churchData?.endereco || "Rua Bartolomeu Bueno, 629";
  const churchBairro = activeBranchObj?.bairro || churchData?.bairro || "Santa Casa";
  const churchCidade = activeBranchObj?.cidade || churchData?.cidade || "Valparaíso";
  const churchUf = activeBranchObj?.uf || churchData?.uf || "SP";
  const churchCacheKey = useMemo(
    () => normalizeQueryKey(["church", churchEndereco, churchBairro, churchCidade, churchUf]),
    [churchEndereco, churchBairro, churchCidade, churchUf]
  );

  // Coordenadas da igreja (usa cache ou centro padrão da cidade)
  const churchCoords: [number, number] = useMemo(() => {
    const cached = geoCache[churchCacheKey];
    if (cached) return [cached.lat, cached.lng];
    return DEFAULT_CENTER;
  }, [geoCache, churchCacheKey]);

  // Geocodifica o endereço da igreja silenciosamente se não estiver em cache
  useEffect(() => {
    if (geoCache[churchCacheKey]) return;
    let active = true;
    const locateChurch = async () => {
      try {
        const queries = [
          `${churchEndereco}, ${churchBairro}, ${churchCidade} - ${churchUf}, Brasil`,
          `${churchCidade} - ${churchUf}, Brasil`,
        ];
        for (let i = 0; i < queries.length; i++) {
          if (!active) return;
          const res = await queryNominatim(queries[i]);
          if (res) {
            setGeoCache((prev) => {
              const next: Record<string, GeoCacheEntry> = {
                ...prev,
                [churchCacheKey]: {
                  lat: res.lat,
                  lng: res.lng,
                  precision: i === 0 ? "exact" : "cidade",
                  displayName: res.displayName,
                  updatedAt: Date.now(),
                },
              };
              saveGeocodeCache(next);
              return next;
            });
            setMapCenterTarget([res.lat, res.lng]);
            setMapZoomTarget(14);
            break;
          }
        }
      } catch {
        // Fallback silencioso para DEFAULT_CENTER
      }
    };
    locateChurch();
    return () => {
      active = false;
    };
  }, [churchCacheKey, churchEndereco, churchBairro, churchCidade, churchUf, geoCache]);

  const enrichedMembers = useMemo(() => {
    return members.map((m, idx) => {
      const id = String(m.id || `mem_${idx}`);
      const name = String(m.name || m.nome || "Membro sem nome");
      const endereco = String(m.endereco || m.address || "").trim();
      const bairro = String(m.bairro || m.neighborhood || "").trim();
      const cidade = String(m.cidade || m.city || churchCidade || "").trim();
      const cep = String(m.cep || "").trim();
      const status = String(m.status || "Ativo").trim();
      const role = String(m.role || m.cargo || "Membro").trim();
      const phone = String(m.phone || m.telefone || m.celular || "").trim();

      const hasAddress = Boolean(endereco || bairro || cidade || cep);
      const cacheKey = normalizeQueryKey([endereco, bairro, cidade, cep]);

      let lat: number | null = null;
      let lng: number | null = null;
      let precision: "exact" | "bairro" | "cidade" | null = null;

      if (typeof m.lat === "number" && typeof m.lng === "number" && Number.isFinite(m.lat) && Number.isFinite(m.lng)) {
        lat = m.lat;
        lng = m.lng;
        precision = "exact";
      } else if (cacheKey && geoCache[cacheKey]) {
        const entry = geoCache[cacheKey];
        precision = entry.precision;
        if (entry.precision === "exact") {
          lat = entry.lat;
          lng = entry.lng;
        } else {
          // Deslocamento determinístico leve para pins aproximados do mesmo bairro/cidade não se sobreporem totalmente
          const [dLat, dLng] = hashOffset(`${id}_${name}`);
          lat = entry.lat + dLat;
          lng = entry.lng + dLng;
        }
      }

      const fullAddressText = [endereco, bairro, cidade, cep].filter(Boolean).join(" • ");
      const mapsSearchQuery = [endereco, bairro, cidade, churchUf, "Brasil"].filter(Boolean).join(", ");

      return {
        raw: m,
        id,
        name,
        endereco,
        bairro,
        cidade,
        cep,
        status,
        role,
        phone,
        hasAddress,
        cacheKey,
        lat,
        lng,
        precision,
        fullAddressText,
        mapsSearchQuery,
      };
    });
  }, [members, geoCache, churchCidade, churchUf]);

  const bairroStats = useMemo(() => {
    const map = new Map<string, number>();
    enrichedMembers.forEach((m) => {
      const b = m.bairro || "Não informado";
      map.set(b, (map.get(b) || 0) + 1);
    });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [enrichedMembers]);

  const statusOptions = useMemo(() => {
    const set = new Set<string>();
    enrichedMembers.forEach((m) => {
      if (m.status) set.add(m.status);
    });
    return Array.from(set).sort();
  }, [enrichedMembers]);

  const filteredMembers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return enrichedMembers.filter((m) => {
      if (bairroFilter !== "todos") {
        const b = m.bairro || "Não informado";
        if (b !== bairroFilter) return false;
      }
      if (statusFilter !== "todos" && m.status !== statusFilter) return false;
      if (onlyPinned && (m.lat === null || m.lng === null)) return false;
      if (q) {
        const hay = `${m.name} ${m.role} ${m.endereco} ${m.bairro} ${m.cidade} ${m.cep}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enrichedMembers, bairroFilter, statusFilter, onlyPinned, searchTerm]);

  const pinnedMembers = useMemo(
    () => filteredMembers.filter((m) => m.lat !== null && m.lng !== null) as Array<(typeof filteredMembers)[number] & { lat: number; lng: number }>,
    [filteredMembers]
  );

  const totalWithAddress = useMemo(
    () => enrichedMembers.filter((m) => m.hasAddress).length,
    [enrichedMembers]
  );

  const totalPinnedAll = useMemo(
    () => enrichedMembers.filter((m) => m.lat !== null && m.lng !== null).length,
    [enrichedMembers]
  );

  const distinctCitiesCount = useMemo(() => {
    const set = new Set(enrichedMembers.map((m) => m.cidade).filter(Boolean));
    return set.size;
  }, [enrichedMembers]);

  const geocodeSingleMember = async (
    item: (typeof enrichedMembers)[number],
    focusMap = false
  ): Promise<boolean> => {
    if (!item.hasAddress || !item.cacheKey) {
      if (focusMap) toast.warning("Este membro ainda não possui endereço cadastrado.");
      return false;
    }

    const attempts: Array<{ query: string; precision: "exact" | "bairro" | "cidade" }> = [];
    if (item.endereco && item.cidade) {
      attempts.push({
        query: [item.endereco, item.bairro, item.cidade, churchUf, "Brasil"].filter(Boolean).join(", "),
        precision: "exact",
      });
    } else if (item.endereco && item.cep) {
      attempts.push({
        query: `${item.endereco}, ${item.cep}, Brasil`,
        precision: "exact",
      });
    }
    if (item.bairro && item.cidade) {
      attempts.push({
        query: `${item.bairro}, ${item.cidade}, ${churchUf}, Brasil`,
        precision: "bairro",
      });
    }
    if (item.cidade) {
      attempts.push({
        query: `${item.cidade}, ${churchUf}, Brasil`,
        precision: "cidade",
      });
    }

    for (const attempt of attempts) {
      try {
        const result = await queryNominatim(attempt.query);
        if (result) {
          const entry: GeoCacheEntry = {
            lat: result.lat,
            lng: result.lng,
            precision: attempt.precision,
            displayName: result.displayName,
            updatedAt: Date.now(),
          };
          setGeoCache((prev) => {
            const next = { ...prev, [item.cacheKey]: entry };
            saveGeocodeCache(next);
            return next;
          });
          if (focusMap) {
            setSelectedMemberId(item.id);
            setMapCenterTarget([result.lat, result.lng]);
            setMapZoomTarget(attempt.precision === "exact" ? 16 : 14);
          }
          return true;
        }
      } catch {
        // tenta próximo nível de precisão
      }
    }

    if (focusMap) {
      toast.warning(`Não foi possível localizar o endereço de ${item.name}. Verifique rua e cidade na ficha.`);
    }
    return false;
  };

  const handleLocateSingle = async (item: (typeof enrichedMembers)[number]) => {
    if (item.lat !== null && item.lng !== null) {
      setSelectedMemberId(item.id);
      setMapCenterTarget([item.lat, item.lng]);
      setMapZoomTarget(16);
      return;
    }
    setGeocodingMemberId(item.id);
    try {
      await geocodeSingleMember(item, true);
    } finally {
      setGeocodingMemberId(null);
    }
  };

  const handleBatchLocate = async () => {
    const missing = enrichedMembers.filter((m) => m.hasAddress && m.lat === null);
    if (missing.length === 0) {
      toast.success("Todos os membros com endereço já estão posicionados no mapa!");
      return;
    }

    cancelBatchRef.current = false;
    setIsBatchGeocoding(true);
    setBatchProgress({ current: 0, total: missing.length });

    let locatedCount = 0;
    try {
      for (let i = 0; i < missing.length; i++) {
        if (cancelBatchRef.current) break;
        setBatchProgress({ current: i + 1, total: missing.length });
        const ok = await geocodeSingleMember(missing[i], false);
        if (ok) locatedCount++;
        // Respeita intervalo cortês do OpenStreetMap Nominatim
        if (i < missing.length - 1 && !cancelBatchRef.current) {
          await new Promise((resolve) => setTimeout(resolve, 1050));
        }
      }
      if (cancelBatchRef.current) {
        toast.info(`Localização interrompida (${locatedCount} endereço(s) adicionado(s)).`);
      } else {
        toast.success(`Mapeamento concluído! ${locatedCount} de ${missing.length} endereço(s) localizado(s) no mapa.`);
      }
    } finally {
      setIsBatchGeocoding(false);
    }
  };

  const churchIcon = useMemo(() => createPinIcon("church"), []);
  const exactIcon = useMemo(() => createPinIcon("exact"), []);
  const approxIcon = useMemo(() => createPinIcon("approx"), []);
  const selectedIcon = useMemo(() => createPinIcon("selected"), []);

  return (
    <div className="space-y-5">
      {/* Cabeçalho explicativo + Resumo */}
      <Card className="border-indigo-200/70 dark:border-indigo-900/60 bg-gradient-to-br from-indigo-50/60 via-white to-sky-50/50 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/30">
        <CardHeader className="pb-3">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2 text-lg sm:text-xl text-slate-900 dark:text-slate-100">
                <MapPin className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                Mapa de Membros & Distribuição Geográfica
              </CardTitle>
              <CardDescription className="text-sm text-slate-600 dark:text-slate-400">
                Visualize onde os membros residem por rua, bairro e cidade para planejar visitações pastorais, células e atendimento social.
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSelectedMemberId(null);
                  setMapCenterTarget(churchCoords);
                  setMapZoomTarget(14);
                }}
                className="gap-1.5"
              >
                <Building2 className="w-4 h-4 text-amber-600" />
                Centralizar na Igreja
              </Button>

              {isBatchGeocoding ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    cancelBatchRef.current = true;
                  }}
                  className="gap-1.5"
                >
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Parar ({batchProgress.current}/{batchProgress.total})
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  onClick={handleBatchLocate}
                  className="gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  <LocateFixed className="w-4 h-4" />
                  Localizar Endereços no Mapa
                </Button>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-0">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border bg-white/80 dark:bg-slate-900/70 p-3 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-indigo-100 dark:bg-indigo-950 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-muted-foreground">Total de Membros</p>
                <p className="text-lg font-bold text-slate-900 dark:text-slate-100">{members.length}</p>
              </div>
            </div>

            <div className="rounded-xl border bg-white/80 dark:bg-slate-900/70 p-3 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-emerald-100 dark:bg-emerald-950 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                <MapPin className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-muted-foreground">Pinos no Mapa</p>
                <p className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {totalPinnedAll} <span className="text-xs font-normal text-muted-foreground">/ {totalWithAddress} end.</span>
                </p>
              </div>
            </div>

            <div className="rounded-xl border bg-white/80 dark:bg-slate-900/70 p-3 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-amber-100 dark:bg-amber-950 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                <Compass className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-muted-foreground">Bairros Mapeados</p>
                <p className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {bairroStats.filter(([name]) => name !== "Não informado").length}
                </p>
              </div>
            </div>

            <div className="rounded-xl border bg-white/80 dark:bg-slate-900/70 p-3 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-sky-100 dark:bg-sky-950 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
                <Navigation className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-muted-foreground">Cidades</p>
                <p className="text-lg font-bold text-slate-900 dark:text-slate-100">{distinctCitiesCount || 1}</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Barra de Filtros */}
      <Card>
        <CardContent className="p-3 sm:p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-center">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar nome, rua, bairro ou cidade..."
                className="pl-9 pr-8 h-9"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="Limpar busca"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <Select value={bairroFilter} onValueChange={setBairroFilter}>
              <SelectTrigger className="h-9">
                <SelectValue placeholder="Filtrar por Bairro" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os Bairros ({members.length})</SelectItem>
                {bairroStats.map(([b, count]) => (
                  <SelectItem key={b} value={b}>
                    {b} ({count})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-9">
                <SelectValue placeholder="Filtrar por Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os Status</SelectItem>
                {statusOptions.map((st) => (
                  <SelectItem key={st} value={st}>
                    {st}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              type="button"
              variant={onlyPinned ? "default" : "outline"}
              size="sm"
              onClick={() => setOnlyPinned((v) => !v)}
              className="h-9 gap-1.5 justify-center"
            >
              <Filter className="w-3.5 h-3.5" />
              {onlyPinned ? "Mostrando só com pino" : "Mostrar todos na lista"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Grid Principal: Mapa à Esquerda + Bairros e Lista à Direita */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Mapa Interativo */}
        <Card className="lg:col-span-7 overflow-hidden">
          <div className="relative h-[440px] sm:h-[540px] w-full isolate z-0 bg-slate-100 dark:bg-slate-900">
            <MapContainer
              center={churchCoords}
              zoom={14}
              scrollWheelZoom={true}
              className="h-full w-full z-0"
            >
              <MapViewportController targetCenter={mapCenterTarget} targetZoom={mapZoomTarget} />
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />

              {/* Pino da Igreja */}
              <Marker position={churchCoords} icon={churchIcon}>
                <Popup>
                  <div className="space-y-1 min-w-[200px]">
                    <div className="font-bold text-amber-700 flex items-center gap-1.5 text-sm">
                      <Building2 className="w-4 h-4 shrink-0" />
                      <span>{churchName}</span>
                    </div>
                    <p className="text-xs text-slate-600 m-0">
                      {[churchEndereco, churchBairro, `${churchCidade} - ${churchUf}`].filter(Boolean).join(", ")}
                    </p>
                  </div>
                </Popup>
              </Marker>

              {/* Pinos dos Membros */}
              {pinnedMembers.map((m) => {
                const isSelected = selectedMemberId === m.id;
                const icon = isSelected ? selectedIcon : m.precision === "exact" ? exactIcon : approxIcon;
                return (
                  <Marker
                    key={m.id}
                    position={[m.lat, m.lng]}
                    icon={icon}
                    eventHandlers={{
                      click: () => setSelectedMemberId(m.id),
                    }}
                  >
                    <Popup>
                      <div className="space-y-2 min-w-[215px]">
                        <div>
                          <div className="font-bold text-slate-900 text-sm">{m.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {m.role} • {m.status}
                          </div>
                        </div>

                        <div className="text-xs text-slate-700 border-t pt-1.5 space-y-0.5">
                          <div>{m.fullAddressText || "Endereço não informado"}</div>
                          {m.precision !== "exact" && (
                            <div className="text-[10px] text-emerald-700 font-medium">
                              Localização aproximada ({m.precision === "bairro" ? "por bairro" : "por cidade"})
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => onEditMember(m.raw)}
                            className="px-2 py-1 rounded bg-slate-900 text-white text-[11px] font-medium hover:bg-slate-700"
                          >
                            Editar Ficha
                          </button>
                          {onOpenWhatsApp && m.phone && (
                            <button
                              type="button"
                              onClick={() => onOpenWhatsApp(m.raw)}
                              className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-medium hover:bg-emerald-700"
                            >
                              WhatsApp
                            </button>
                          )}
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(m.mapsSearchQuery || churchCidade)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2 py-1 rounded bg-blue-600 text-white text-[11px] font-medium hover:bg-blue-700 no-underline"
                          >
                            Rota GPS
                          </a>
                        </div>
                      </div>
                    </Popup>
                  </Marker>
                );
              })}
            </MapContainer>

            {/* Legenda flutuante do mapa */}
            <div className="absolute bottom-3 left-3 z-[400] bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border rounded-lg px-3 py-2 shadow-md flex flex-wrap items-center gap-3 text-[11px] font-medium">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-amber-600 inline-block border border-amber-100" />
                Igreja
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-blue-600 inline-block border border-white" />
                Endereço Exato
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-emerald-600 inline-block border border-white" />
                Aprox. Bairro/Cidade
              </span>
            </div>
          </div>
        </Card>

        {/* Coluna Direita: Distribuição por Bairro + Lista de Membros */}
        <div className="lg:col-span-5 space-y-4">
          {/* Distribuição por Bairro */}
          <Card>
            <CardHeader className="pb-2.5">
              <CardTitle className="text-sm font-bold flex items-center justify-between">
                <span>Bairros com Mais Membros</span>
                {bairroFilter !== "todos" && (
                  <button
                    type="button"
                    onClick={() => setBairroFilter("todos")}
                    className="text-xs font-medium text-indigo-600 hover:underline"
                  >
                    Limpar filtro
                  </button>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              {bairroStats.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nenhum membro cadastrado.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                  {bairroStats.map(([b, count]) => {
                    const active = bairroFilter === b;
                    return (
                      <button
                        key={b}
                        type="button"
                        onClick={() => setBairroFilter(active ? "todos" : b)}
                        className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-colors flex items-center gap-1.5 ${
                          active
                            ? "bg-indigo-600 text-white border-indigo-600"
                            : "bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
                        }`}
                      >
                        <span>{b}</span>
                        <span
                          className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                            active ? "bg-white/20 text-white" : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Lista de Membros Filtrados */}
          <Card>
            <CardHeader className="pb-2.5">
              <CardTitle className="text-sm font-bold flex items-center justify-between">
                <span>Endereços & Ações Rápidas ({filteredMembers.length})</span>
                <span className="text-[11px] font-normal text-muted-foreground">
                  {pinnedMembers.length} no mapa
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              {filteredMembers.length === 0 ? (
                <div className="py-8 text-center text-sm text-muted-foreground">
                  Nenhum membro encontrado com os filtros selecionados.
                </div>
              ) : (
                <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                  {filteredMembers.map((m) => {
                    const isSelected = selectedMemberId === m.id;
                    const isPinned = m.lat !== null && m.lng !== null;
                    const isLoadingThis = geocodingMemberId === m.id;

                    return (
                      <div
                        key={m.id}
                        className={`p-2.5 rounded-lg border transition-colors ${
                          isSelected
                            ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30"
                            : "bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-900"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                                {m.name}
                              </span>
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">
                                {m.role}
                              </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground mt-0.5 break-words">
                              {m.fullAddressText || "Sem endereço cadastrado na ficha"}
                            </p>
                          </div>

                          <div className="shrink-0">
                            {isPinned ? (
                              <span
                                className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400"
                                title={m.precision === "exact" ? "Localização exata" : "Localização aproximada"}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                No mapa
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                                <AlertCircle className="w-3.5 h-3.5" />
                                Sem pino
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 mt-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isLoadingThis || !m.hasAddress}
                            onClick={() => handleLocateSingle(m)}
                            className="h-7 px-2 text-[11px] gap-1"
                          >
                            {isLoadingThis ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : isPinned ? (
                              <MapPin className="w-3 h-3 text-indigo-600" />
                            ) : (
                              <RefreshCw className="w-3 h-3 text-indigo-600" />
                            )}
                            {isPinned ? "Ver no Mapa" : "Localizar"}
                          </Button>

                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onEditMember(m.raw)}
                            className="h-7 px-2 text-[11px] gap-1"
                          >
                            <Edit className="w-3 h-3" />
                            Editar
                          </Button>

                          {onOpenWhatsApp && m.phone && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => onOpenWhatsApp(m.raw)}
                              className="h-7 px-2 text-[11px] gap-1 text-emerald-700 dark:text-emerald-400"
                            >
                              <MessageCircle className="w-3 h-3" />
                              WhatsApp
                            </Button>
                          )}

                          {m.hasAddress && (
                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(m.mapsSearchQuery || churchCidade)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 h-7 px-2 rounded-md border text-[11px] font-medium hover:bg-accent hover:text-accent-foreground"
                            >
                              <Navigation className="w-3 h-3 text-blue-600" />
                              Rota
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
