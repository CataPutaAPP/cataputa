import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Clapperboard, LayoutGrid, Loader2, Map as MapIcon, MapPin, Navigation, SlidersHorizontal, X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { LeafletMap, type MapCoords, type MapMarker } from "@/components/LeafletMap";
import { PartnerSheet } from "@/components/PartnerSheet";
import { PlaceSearch } from "@/components/PlaceSearch";
import { ShortsFeed } from "@/components/ShortsFeed";
import { AdCard } from "@/components/explore/AdCard";
import { AdView } from "@/components/explore/AdView";
import { useAuth } from "@/context/AuthContext";
import { useBackClose } from "@/lib/back";
import { useFlags } from "@/lib/flags";
import { useServiceOptions } from "@/lib/options";
import { partnerIcon, partnerLabel } from "@/lib/partner-types";
import { supabase } from "@/lib/supabase";
import {
  type AdCardData, type MassageType, TIPOS_MASSAGEM, anuncioParado, atendeAgora, atualizadoTexto, buscarAnuncios,
  diasDesde, rotuloOferta,
} from "@/lib/ads";

/* ─── Filtros ────────────────────────────────────────────────────────── */

type Rapido = "online" | "agora" | "local" | "verif" | "semana" | "aval" | "fone" | "antigo";
type Ordem = "perto" | "nota" | "recente" | "antigo";
type Categoria = "todos" | "acompanhante" | "massagista";
type CampoTraco = "ethnicity" | "hair" | "body_type";

const RAPIDOS: { key: Rapido; label: string; teste: (a: AdCardData) => boolean }[] = [
  { key: "online", label: "Online agora", teste: (a) => a.online },
  { key: "agora", label: "Atende agora", teste: (a) => a.online || atendeAgora(a.schedule) },
  { key: "local", label: "Com local", teste: (a) => a.local_active },
  { key: "verif", label: "Verificadas", teste: (a) => a.verified },
  { key: "semana", label: "Atualizados na semana", teste: (a) => (diasDesde(a.confirmed_at ?? a.published_at) ?? 999) <= 7 },
  { key: "aval", label: "Com avaliações", teste: (a) => a.rating_count > 0 },
  { key: "fone", label: "Sem troca de telefone", teste: (a) => a.phone_changes === 0 },
  { key: "antigo", label: "No ar há + de 6 meses", teste: (a) => (diasDesde(a.published_at) ?? 0) >= 182 },
];

const ORDENS: { key: Ordem; label: string }[] = [
  { key: "perto", label: "Mais perto" },
  { key: "nota", label: "Mais bem avaliadas" },
  { key: "recente", label: "Atualizadas há menos tempo" },
  { key: "antigo", label: "Há mais tempo no ar" },
];

const RAIOS = [5, 10, 20, 50];
const TRACOS: { campo: CampoTraco; titulo: string }[] = [
  { campo: "ethnicity", titulo: "Etnia" },
  { campo: "hair", titulo: "Cabelo" },
  { campo: "body_type", titulo: "Corpo" },
];

interface PontoParceiro {
  partner_id: string; partner_name: string | null; local_type: string | null;
  lat: number; lng: number; distance_km: number;
}

const CENTRO_PADRAO: MapCoords = { lat: -23.5505, lng: -46.6333 };   // São Paulo, enquanto não há localização

export function ExplorePage() {
  const { user } = useAuth();
  const flags = useFlags();
  const opcoes = useServiceOptions();

  const [modo, setModo] = useState<"grade" | "mapa">("grade");
  const [coords, setCoords] = useState<MapCoords | null>(null);
  const [semLocal, setSemLocal] = useState(false);
  // lugar digitado pelo cliente (cidade/bairro); null = perto do aparelho
  const [lugar, setLugar] = useState<{ rotulo: string; lat: number; lng: number } | null>(null);
  const [buscandoLugar, setBuscandoLugar] = useState(false);
  const [raio, setRaio] = useState(10);
  const [ads, setAds] = useState<AdCardData[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [destaques, setDestaques] = useState<Set<string>>(new Set());
  const [parceiros, setParceiros] = useState<PontoParceiro[]>([]);

  const [cat, setCat] = useState<Categoria>("todos");
  const [rapidos, setRapidos] = useState<Set<Rapido>>(new Set());
  const [generos, setGeneros] = useState<string[]>([]);
  const [massagens, setMassagens] = useState<MassageType[]>([]);
  const [tracos, setTracos] = useState<Partial<Record<CampoTraco, string[]>>>({});
  const [ordem, setOrdem] = useState<Ordem>("perto");
  const [painelFiltros, setPainelFiltros] = useState(false);

  const [aberto, setAberto] = useState<AdCardData | { id: string; distance_km?: number } | null>(null);
  const [noMapa, setNoMapa] = useState<AdCardData | null>(null);
  const [parceiroNoMapa, setParceiroNoMapa] = useState<PontoParceiro | null>(null);
  const [localAberto, setLocalAberto] = useState<string | null>(null);
  const [videos, setVideos] = useState(false);

  useBackClose(painelFiltros, () => setPainelFiltros(false));
  useBackClose(!!noMapa, () => setNoMapa(null));
  useBackClose(!!parceiroNoMapa, () => setParceiroNoMapa(null));

  /* Localização: aparelho → última conhecida → centro padrão */
  const localizar = useCallback(() => {
    setLugar(null);
    if (!navigator.geolocation) { setSemLocal(true); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => { setCoords({ lat: p.coords.latitude, lng: p.coords.longitude }); setSemLocal(false); },
      () => setSemLocal(true),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  }, []);
  useEffect(() => { localizar(); }, [localizar]);
  useEffect(() => {
    if (coords || !semLocal) return;
    if (lugar) return;
    const u = user as unknown as { lat?: number | null; lng?: number | null } | null;
    setCoords(u?.lat != null && u?.lng != null ? { lat: u.lat, lng: u.lng } : CENTRO_PADRAO);
  }, [semLocal, coords, user, lugar]);

  const carregar = useCallback(async () => {
    if (!coords) return;
    try {
      const lista = await buscarAnuncios(coords.lat, coords.lng, raio);
      setAds(lista); setErro(null);
      if (lista.length) {
        const { data } = await supabase.rpc("highlighted_providers", { p_ids: lista.map((a) => a.id) });
        setDestaques(new Set((data as string[]) ?? []));
      } else setDestaques(new Set());
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui carregar os anúncios.");
      setAds([]);
    }
  }, [coords, raio]);

  useEffect(() => {
    carregar();
    const t = setInterval(carregar, 60000);   // quem ficou online agora aparece sozinho
    return () => clearInterval(t);
  }, [carregar]);

  useEffect(() => {
    if (!coords) return;
    supabase.rpc("partners_map_points", { p_lat: coords.lat, p_lng: coords.lng, p_radius_km: raio })
      .then(({ data, error }) => setParceiros(error ? [] : ((data as PontoParceiro[]) ?? [])));
  }, [coords, raio]);

  /* Aplicar filtros e ordem */
  const filtrados = useMemo(() => {
    const lista = (ads ?? []).filter((a) => {
      if (cat !== "todos" && a.category !== cat) return false;
      for (const r of RAPIDOS) if (rapidos.has(r.key) && !r.teste(a)) return false;
      if (generos.length && (!a.gender || !generos.includes(a.gender))) return false;
      if (massagens.length && (a.category !== "massagista" || !a.massage_type || !massagens.includes(a.massage_type))) return false;
      for (const { campo } of TRACOS) {
        const quero = tracos[campo];
        if (quero?.length && (!a[campo] || !quero.includes(a[campo] as string))) return false;
      }
      return true;
    });
    const t = (iso: string | null) => (iso ? new Date(iso).getTime() : 0);
    const porOrdem: Record<Ordem, (a: AdCardData, b: AdCardData) => number> = {
      perto: (a, b) => a.distance_km - b.distance_km,
      nota: (a, b) => b.rating_avg - a.rating_avg || b.rating_count - a.rating_count,
      recente: (a, b) => t(b.confirmed_at ?? b.published_at) - t(a.confirmed_at ?? a.published_at),
      antigo: (a, b) => t(a.published_at) - t(b.published_at),
    };
    // anúncio parado sempre vai para o fim, qualquer que seja a ordem
    return lista.sort((a, b) => Number(anuncioParado(a)) - Number(anuncioParado(b)) || porOrdem[ordem](a, b));
  }, [ads, cat, rapidos, generos, massagens, tracos, ordem]);

  const vitrine = filtrados.filter((a) => destaques.has(a.id)).slice(0, 8);
  const totalFiltros = rapidos.size + generos.length + massagens.length
    + Object.values(tracos).reduce((n, v) => n + (v?.length ?? 0), 0) + (ordem !== "perto" ? 1 : 0);

  const limpar = () => { setRapidos(new Set()); setGeneros([]); setMassagens([]); setTracos({}); setOrdem("perto"); setCat("todos"); };
  const alternar = <T,>(lista: T[], v: T) => (lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]);

  const marcadores: MapMarker[] = useMemo(() => [
    ...filtrados.filter((a) => a.on_map && a.map_lat != null && a.map_lng != null).map((a) => ({
      id: `ad-${a.id}`, lat: a.map_lat as number, lng: a.map_lng as number,
      color: destaques.has(a.id) ? "#D8B890" : a.online ? "#4CAF7A" : "#B17078",
      size: destaques.has(a.id) ? 30 : 24,
      label: (a.name || "?").charAt(0).toUpperCase(),
      onClick: () => { setParceiroNoMapa(null); setNoMapa(a); },
    })),
    ...parceiros.map((p) => ({
      id: `parceiro-${p.partner_id}`, lat: p.lat, lng: p.lng, color: "#3F1D36", size: 26,
      label: partnerIcon(p.local_type),
      onClick: () => { setNoMapa(null); setParceiroNoMapa(p); },
    })),
  ], [filtrados, parceiros, destaques]);

  const noMapaCount = filtrados.filter((a) => a.on_map).length;

  return (
    <main className="relative min-h-dvh pt-[var(--header-h)]">
      {/* ── Barra de controles ─────────────────────────────────────── */}
      <div className="sticky top-header z-20 space-y-2.5 border-b border-border bg-background/95 px-4 pb-3 pt-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center gap-2">
          {buscandoLugar ? (
            <div className="min-w-0 flex-1">
              <PlaceSearch autoFocus perto={coords} placeholder="Digite a cidade ou o bairro"
                onPick={(l) => { setLugar({ rotulo: l.rotulo, lat: l.lat, lng: l.lng }); setCoords({ lat: l.lat, lng: l.lng }); setBuscandoLugar(false); setAds(null); }}
                onCancel={() => setBuscandoLugar(false)} />
            </div>
          ) : (
            <div className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-border bg-card pl-3 pr-1 text-sm font-semibold">
              <button type="button" onClick={() => setBuscandoLugar(true)} className="flex h-full min-w-0 flex-1 items-center gap-2 text-left" aria-label="Buscar em outra cidade">
                <MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="truncate">{lugar ? lugar.rotulo : semLocal ? "Região aproximada" : "Perto de você"}</span>
                <span className="shrink-0 text-xs font-medium text-muted-foreground">· trocar</span>
              </button>
              <select value={raio} onChange={(e) => setRaio(Number(e.target.value))} aria-label="Distância máxima"
                className="h-9 shrink-0 rounded-lg bg-transparent text-sm font-bold text-primary outline-none">
                {RAIOS.map((r) => <option key={r} value={r} className="bg-card text-foreground">até {r} km</option>)}
              </select>
            </div>
          )}
          <Button variant={lugar ? "default" : "outline"} size="icon" className="size-11 shrink-0" aria-label="Voltar para perto de mim" onClick={localizar}>
            <Navigation className="size-4" />
          </Button>
          {flags.shorts && (
            <Button variant="outline" size="icon" className="size-11 shrink-0" aria-label="Vídeos" onClick={() => setVideos(true)}>
              <Clapperboard className="size-4" />
            </Button>
          )}
        </div>

        <div className="mx-auto grid max-w-5xl grid-cols-2 gap-1 rounded-2xl bg-card p-1">
          {([["grade", "Anúncios", LayoutGrid], ["mapa", "Mapa", MapIcon]] as const).map(([k, rotulo, Icone]) => (
            <button key={k} type="button" aria-pressed={modo === k} onClick={() => setModo(k)}
              className={`flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-bold transition-colors ${modo === k ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-secondary"}`}>
              <Icone className="size-4" aria-hidden="true" />{rotulo}
              {k === "mapa" && noMapaCount > 0 && <span className="text-xs opacity-80">({noMapaCount})</span>}
            </button>
          ))}
        </div>

        <div className="mx-auto flex max-w-5xl items-center gap-2 overflow-x-auto [scrollbar-width:none] *:shrink-0">
          <button type="button" onClick={() => setPainelFiltros(true)}
            className={`flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-bold ${totalFiltros ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>
            <SlidersHorizontal className="size-4" aria-hidden="true" />Filtros{totalFiltros ? ` · ${totalFiltros}` : ""}
          </button>
          {([["todos", "Todos"], ["acompanhante", "Acompanhantes"], ["massagista", "Massagistas"]] as const).map(([k, rotulo]) => (
            <Pilula key={k} ativo={cat === k} onClick={() => setCat(k)}>{rotulo}</Pilula>
          ))}
          <span className="h-6 w-px bg-border" aria-hidden="true" />
          {RAPIDOS.map((r) => (
            <Pilula key={r.key} ativo={rapidos.has(r.key)} onClick={() => {
              const n = new Set(rapidos); if (n.has(r.key)) n.delete(r.key); else n.add(r.key); setRapidos(n);
            }}>{r.label}</Pilula>
          ))}
        </div>
      </div>

      {/* ── Grade ──────────────────────────────────────────────────── */}
      {modo === "grade" && (
        <div className="mx-auto max-w-5xl space-y-6 px-4 pb-16 pt-4">
          {ads === null ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 6 }).map((_, i) => <div key={i} className="aspect-[3/5] animate-pulse rounded-2xl bg-card" />)}
            </div>
          ) : erro ? (
            <Vazio titulo="Não consegui carregar os anúncios." texto={erro} acao="Tentar de novo" onAcao={carregar} />
          ) : filtrados.length === 0 ? (
            ads.length === 0
              ? <Vazio titulo={`Nenhum anúncio em até ${raio} km.`} texto={lugar ? `Ainda não há anúncios perto de ${lugar.rotulo}. Aumente a distância ou busque outra cidade.` : "Aumente a distância para ver mais anúncios."}
                  acao={raio < 50 ? `Buscar em até ${RAIOS.find((r) => r > raio)} km` : undefined}
                  onAcao={() => setRaio(RAIOS.find((r) => r > raio) ?? raio)} />
              : <Vazio titulo="Nenhum anúncio com esses filtros." texto={`${ads.length} anúncios na região. Tire algum filtro para ver.`} acao="Limpar filtros" onAcao={limpar} />
          ) : (
            <>
              {vitrine.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-baseline justify-between">
                    <h2 className="font-display text-xl font-semibold">Destaques</h2>
                    <span className="text-xs text-muted-foreground">Anúncio patrocinado</span>
                  </div>
                  <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
                    {vitrine.map((a) => (
                      <div key={a.id} className="w-[44%] shrink-0 sm:w-[30%] lg:w-[22%]">
                        <AdCard ad={a} destaque onOpen={() => setAberto(a)} />
                      </div>
                    ))}
                  </div>
                </section>
              )}
              <section className="space-y-2.5">
                <div className="flex items-baseline justify-between">
                  <h2 className="font-display text-xl font-semibold">
                    {(cat === "massagista" ? "Massagistas" : cat === "acompanhante" ? "Acompanhantes" : "Anúncios") + (lugar ? ` em ${lugar.rotulo.split(",")[0]}` : " perto de você")}
                  </h2>
                  <span className="text-xs text-muted-foreground">{filtrados.length} {filtrados.length === 1 ? "anúncio" : "anúncios"}</span>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {filtrados.map((a) => <AdCard key={a.id} ad={a} onOpen={() => setAberto(a)} />)}
                </div>
              </section>
            </>
          )}
        </div>
      )}

      {/* ── Mapa ───────────────────────────────────────────────────── */}
      {modo === "mapa" && (
        <>
          <div className="fixed inset-x-0 bottom-0 z-0" style={{ top: "var(--header-h)" }}>
            <LeafletMap markers={marcadores} radiusKm={raio} center={coords}
              onCoordsChange={(c) => { if (lugar) return; if (!coords || Math.abs(c.lat - coords.lat) + Math.abs(c.lng - coords.lng) > 0.01) setCoords(c); }} />
          </div>
          <div className="pointer-events-none relative z-10 mx-auto max-w-5xl px-4 pt-3">
            <p className="rounded-xl border border-border bg-card/95 px-3 py-2 text-xs leading-relaxed backdrop-blur-md">
              Área aproximada, nunca o endereço exato. No mapa aparece só quem está online ou com local ativo.
            </p>
          </div>
        </>
      )}

      {noMapa && (
        <div className="fixed app-dock z-30 mx-auto max-w-md space-y-3 rounded-2xl border border-border bg-card p-3 shadow-2xl">
          <div className="flex gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-bold">{noMapa.name}{noMapa.age ? `, ${noMapa.age}` : ""}</p>
              <p className="truncate text-[13px] text-muted-foreground">{rotuloOferta(noMapa.category, noMapa.massage_type)} · ≈ {noMapa.distance_km.toLocaleString("pt-BR")} km</p>
              <p className="text-[13px] font-bold text-primary">
                {noMapa.rating_count > 0 ? `★ ${noMapa.rating_avg.toLocaleString("pt-BR", { minimumFractionDigits: 1 })} (${noMapa.rating_count} avaliações)` : "Sem avaliações"}
              </p>
              <p className="text-xs text-muted-foreground">
                Atualizado {atualizadoTexto(noMapa.confirmed_at ?? noMapa.published_at)} · {noMapa.phone_changes === 0 ? "0 trocas de telefone" : `${noMapa.phone_changes} troca(s) de telefone`}
              </p>
            </div>
            <button type="button" aria-label="Fechar" onClick={() => setNoMapa(null)} className="flex size-11 shrink-0 items-center justify-center text-muted-foreground">
              <X className="size-5" />
            </button>
          </div>
          <Button className="h-12 w-full" onClick={() => { setAberto(noMapa); setNoMapa(null); }}>Ver anúncio</Button>
        </div>
      )}

      {parceiroNoMapa && (
        <div className="fixed app-dock z-30 mx-auto max-w-md space-y-3 rounded-2xl border border-border bg-card p-3 shadow-2xl">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-primary text-lg font-bold text-primary">{partnerIcon(parceiroNoMapa.local_type)}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{parceiroNoMapa.partner_name ?? "Local parceiro"}</p>
              <p className="text-xs text-muted-foreground">{partnerLabel(parceiroNoMapa.local_type)} · {Number(parceiroNoMapa.distance_km).toFixed(1)} km</p>
            </div>
            <button type="button" aria-label="Fechar" onClick={() => setParceiroNoMapa(null)} className="flex size-11 shrink-0 items-center justify-center text-muted-foreground"><X className="size-5" /></button>
          </div>
          <Button className="h-12 w-full" onClick={() => { setLocalAberto(parceiroNoMapa.partner_id); setParceiroNoMapa(null); }}>Ver local</Button>
        </div>
      )}
      {localAberto && user && <PartnerSheet partnerId={localAberto} userId={user.id} onClose={() => setLocalAberto(null)} />}

      {/* ── Painel de filtros ──────────────────────────────────────── */}
      {painelFiltros && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 lg:items-center" onClick={() => setPainelFiltros(false)}>
          <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-border bg-card lg:rounded-3xl" onClick={(e) => e.stopPropagation()}
            role="dialog" aria-label="Filtros">
            <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-3">
              <h2 className="font-display text-xl font-semibold">Filtros</h2>
              <button type="button" aria-label="Fechar" onClick={() => setPainelFiltros(false)} className="flex size-11 items-center justify-center"><X className="size-5" /></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4">

            <Grupo titulo="Ordenar por">
              {ORDENS.map((o) => <Pilula key={o.key} ativo={ordem === o.key} onClick={() => setOrdem(o.key)}>{o.label}</Pilula>)}
            </Grupo>
            <Grupo titulo="O que procura">
              {([["todos", "Todos"], ["acompanhante", "Acompanhantes"], ["massagista", "Massagistas"]] as const).map(([k, rotulo]) => (
                <Pilula key={k} ativo={cat === k} onClick={() => setCat(k)}>{rotulo}</Pilula>
              ))}
            </Grupo>
            {cat !== "acompanhante" && (
              <Grupo titulo="Tipo de massagem">
                {TIPOS_MASSAGEM.map((t) => <Pilula key={t.value} ativo={massagens.includes(t.value)} onClick={() => setMassagens(alternar(massagens, t.value))}>{t.label}</Pilula>)}
              </Grupo>
            )}
            {opcoes.generos.length > 0 && (
              <Grupo titulo="Quem">
                {opcoes.generos.map((g) => <Pilula key={g.value} ativo={generos.includes(g.value)} onClick={() => setGeneros(alternar(generos, g.value))}>{g.label}</Pilula>)}
              </Grupo>
            )}
            <Grupo titulo="Confiança">
              {RAPIDOS.map((r) => (
                <Pilula key={r.key} ativo={rapidos.has(r.key)} onClick={() => {
                  const n = new Set(rapidos); if (n.has(r.key)) n.delete(r.key); else n.add(r.key); setRapidos(n);
                }}>{r.label}</Pilula>
              ))}
            </Grupo>
            {TRACOS.map(({ campo, titulo }) => {
              const lista = opcoes.atributos(campo);
              if (!lista.length) return null;
              const marcados = tracos[campo] ?? [];
              return (
                <Grupo key={campo} titulo={titulo}>
                  {lista.map((o) => (
                    <Pilula key={o.value} ativo={marcados.includes(o.value)} onClick={() => setTracos({ ...tracos, [campo]: alternar(marcados, o.value) })}>{o.label}</Pilula>
                  ))}
                </Grupo>
              );
            })}

            </div>
            <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-border bg-card p-4" style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}>
              <Button variant="ghost" className="h-12" onClick={limpar}>Limpar</Button>
              <Button className="h-12" onClick={() => setPainelFiltros(false)}>
                {ads === null ? <Loader2 className="size-4 animate-spin" /> : `Ver ${filtrados.length} ${filtrados.length === 1 ? "anúncio" : "anúncios"}`}
              </Button>
            </div>
          </div>
        </div>
      )}

      {videos && (
        <ShortsFeed lat={coords?.lat ?? null} lng={coords?.lng ?? null} oculto={!!aberto}
          onClose={() => setVideos(false)} onViewProfile={(id) => setAberto({ id })} />
      )}

      {aberto && (
        <AdView adId={aberto.id} distanciaKm={"distance_km" in aberto ? aberto.distance_km ?? null : null} onClose={() => setAberto(null)} />
      )}
    </main>
  );
}

/* ─── Peças ──────────────────────────────────────────────────────────── */

function Pilula({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={ativo} onClick={onClick}
      className={`h-10 rounded-full border px-3.5 text-[13px] font-semibold transition-colors ${ativo ? "border-primary bg-primary text-primary-foreground" : "border-border text-foreground hover:bg-secondary"}`}>
      {children}
    </button>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="mb-5 space-y-2">
      <p className="text-sm font-bold">{titulo}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Vazio({ titulo, texto, acao, onAcao }: { titulo: string; texto: string; acao?: string | undefined; onAcao?: (() => void) | undefined }) {
  return (
    <div className="mx-auto max-w-sm py-16 text-center">
      <p className="font-display text-lg font-semibold">{titulo}</p>
      <p className="mt-1 text-sm text-muted-foreground">{texto}</p>
      {acao && onAcao && <Button className="mt-4 h-11" onClick={onAcao}>{acao}</Button>}
    </div>
  );
}
