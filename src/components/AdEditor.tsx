import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Loader2, MapPin, Plus, RefreshCw, Trash2, X as XIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/lib/supabase";
import { useServiceOptions } from "@/lib/options";
import {
  type AdCategory, type AdLinks, type AdPrice, type MassageType, type MyAd,
  CATEGORIAS, TIPOS_MASSAGEM, atualizadoTexto, mesAno, tempoNoAr, trocasTexto, diasDesde,
} from "@/lib/ads";

/**
 * Editor do anúncio (lado da anunciante).
 * Tudo o que o cliente vê antes de entrar em contato: categoria, tipo de massagem,
 * o que faz e não faz, valores, horários, local, links e a confirmação de que
 * continua tudo valendo (que alimenta o "atualizado há X dias").
 */

type Marca = "faz" | "nao";
const PRESETS = ["30 minutos", "1 hora", "2 horas", "Pernoite"];

interface Codigo { code: string; created_at: string; expires_at: string; used: boolean }

export function AdEditor({ coords }: { coords: { lat: number; lng: number } | null }) {
  const opcoes = useServiceOptions();
  const [meu, setMeu] = useState<MyAd | null>(null);
  const [salvando, setSalvando] = useState(false);

  const [nome, setNome] = useState("");
  const [cat, setCat] = useState<AdCategory | null>(null);
  const [tipo, setTipo] = useState<MassageType | null>(null);
  const [frase, setFrase] = useState("");
  const [area, setArea] = useState("");
  const [marcas, setMarcas] = useState<Record<string, Marca>>({});
  const [precos, setPrecos] = useState<AdPrice[]>([]);
  const [horas, setHoras] = useState("");
  const [links, setLinks] = useState<AdLinks>({});

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc("ad_mine");
    if (error) { toast.error(`Não consegui abrir seu anúncio: ${error.message}`); return; }
    const m = data as MyAd;
    setMeu(m);
    setNome(m.name ?? ""); setCat(m.category); setTipo(m.massage_type);
    setFrase(m.headline ?? ""); setArea(m.area ?? ""); setHoras(m.hours ?? "");
    setPrecos(Array.isArray(m.prices) ? m.prices : []);
    setLinks(m.links ?? {});
    const mk: Record<string, Marca> = {};
    (m.does ?? []).forEach((v) => { mk[v] = "faz"; });
    (m.does_not ?? []).forEach((v) => { mk[v] = "nao"; });
    setMarcas(mk);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function salvar() {
    if (!cat) { toast.error("Escolha se o anúncio é de acompanhante ou de massagista."); return; }
    if (cat === "massagista" && !tipo) { toast.error("Escolha o tipo de massagem. O cliente vê isso antes de chamar."); return; }
    const validos = precos.filter((p) => p.label.trim() && Number(p.value) > 0);
    setSalvando(true);
    const { error } = await supabase.rpc("ad_save", {
      p: {
        name: nome, category: cat, massage_type: tipo, headline: frase, area, hours: horas,
        does: Object.keys(marcas).filter((k) => marcas[k] === "faz"),
        does_not: Object.keys(marcas).filter((k) => marcas[k] === "nao"),
        prices: validos.map((p) => ({ label: p.label.trim(), value: Number(p.value) })),
        links,
      },
    });
    setSalvando(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Anúncio salvo e no ar.");
    carregar();
  }

  async function confirmar() {
    const { error } = await supabase.rpc("ad_confirm");
    if (error) { toast.error(error.message); return; }
    toast.success("Pronto. Seu anúncio aparece como atualizado hoje.");
    carregar();
  }

  async function pausar(v: boolean) {
    const { error } = await supabase.rpc("ad_set_paused", { p_paused: v });
    if (error) { toast.error(error.message); return; }
    toast.success(v ? "Anúncio pausado. Ele sai da busca e do mapa." : "Anúncio de volta ao ar.");
    carregar();
  }

  async function localAtivo(v: boolean) {
    const { error } = await supabase.rpc("ad_set_local", { p_active: v });
    if (error) { toast.error(error.message); return; }
    toast.success(v ? "Local ativo: você aparece no mapa (área aproximada)." : "Local desativado. Você sai do mapa quando estiver offline.");
    carregar();
  }

  async function marcarLocal() {
    const usar = async (lat: number, lng: number) => {
      const { error } = await supabase.rpc("ad_set_local", { p_active: true, p_lat: lat, p_lng: lng });
      if (error) { toast.error(error.message); return; }
      toast.success("Local marcado. No mapa aparece só a área aproximada, nunca o endereço.");
      carregar();
    };
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (p) => usar(p.coords.latitude, p.coords.longitude),
        () => (coords ? usar(coords.lat, coords.lng) : toast.error("Libere a localização do aparelho para marcar o local.")),
        { enableHighAccuracy: true, timeout: 10000 },
      );
    } else if (coords) usar(coords.lat, coords.lng);
  }

  const ciclar = (v: string) => setMarcas((m) => {
    const n = { ...m };
    if (!n[v]) n[v] = "faz"; else if (n[v] === "faz") n[v] = "nao"; else delete n[v];
    return n;
  });

  if (!meu) return <div className="flex justify-center py-8"><Loader2 className="size-6 animate-spin text-primary" /></div>;

  const publicado = !!meu.published_at;
  const dias = diasDesde(meu.confirmed_at ?? meu.published_at);

  return (
    <div className="space-y-5">
      {/* ── Situação ─────────────────────────────────────────────── */}
      <div className={`space-y-3 rounded-2xl border p-4 ${publicado && !meu.paused ? "border-primary/50 bg-primary/5" : "border-border bg-background/40"}`}>
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="font-semibold">{!publicado ? "Anúncio ainda não publicado" : meu.paused ? "Anúncio pausado" : "Anúncio no ar"}</p>
            <p className="text-xs text-muted-foreground">
              {publicado ? `No ar ${tempoNoAr(meu.published_at)} · atualizado ${atualizadoTexto(meu.confirmed_at ?? meu.published_at)}` : "Preencha abaixo e toque em Salvar anúncio."}
            </p>
          </div>
          {publicado && (
            <label className="flex items-center gap-2 text-xs font-medium">
              {meu.paused ? "Pausado" : "No ar"}
              <Switch checked={!meu.paused} onCheckedChange={(v) => pausar(!v)} aria-label="Anúncio no ar" />
            </label>
          )}
        </div>
        {publicado && (
          <>
            <div className="grid grid-cols-3 gap-2 text-center">
              <Mini rotulo="Cliques em contato" valor={`${meu.clicks_30d}`} nota="30 dias" />
              <Mini rotulo="Avaliações" valor={`${meu.reviews}`} nota="com código" />
              <Mini rotulo="Telefone" valor={trocasTexto(meu.phone_changes)} nota={`desde ${mesAno(meu.phone_since)}`} />
            </div>
            <Button variant={dias !== null && dias >= 7 ? "default" : "secondary"} className="h-11 w-full" onClick={confirmar}>
              <RefreshCw className="mr-2 size-4" />Continua tudo valendo
            </Button>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Toque quando conferir que fotos, texto e valores estão certos. O cliente vê "atualizado hoje" e você sobe na busca.
              Sem confirmação por 30 dias o anúncio cai para o fim da lista; com 60 dias sai do mapa.
            </p>
          </>
        )}
      </div>

      {/* ── Categoria ────────────────────────────────────────────── */}
      <Bloco titulo="O que você anuncia" dica="Aparece no card, antes de o cliente abrir o anúncio.">
        <div className="grid grid-cols-2 gap-2">
          {CATEGORIAS.map((c) => (
            <Opcao key={c.value} ativo={cat === c.value} onClick={() => { setCat(c.value); if (c.value === "acompanhante") setTipo(null); }}>
              {c.label}
            </Opcao>
          ))}
        </div>
        {cat === "massagista" && (
          <div className="mt-3 space-y-2">
            <p className="text-sm font-semibold">Tipo de massagem <span className="text-destructive">*</span></p>
            {TIPOS_MASSAGEM.map((t) => (
              <button key={t.value} type="button" onClick={() => setTipo(t.value)} aria-pressed={tipo === t.value}
                className={`w-full rounded-xl border p-3 text-left ${tipo === t.value ? "border-primary bg-primary/10" : "border-border"}`}>
                <p className="text-sm font-bold">{t.label}</p>
                <p className="text-xs text-muted-foreground">{t.desc}</p>
              </button>
            ))}
          </div>
        )}
      </Bloco>

      {/* ── Texto ────────────────────────────────────────────────── */}
      <Bloco titulo="Apresentação">
        <Campo rotulo="Nome do anúncio" ajuda="Nome artístico. Não use seu nome completo.">
          <Input value={nome} maxLength={40} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Marina" />
        </Campo>
        <Campo rotulo="Frase de destaque" ajuda={`${frase.length}/90`}>
          <Input value={frase} maxLength={90} onChange={(e) => setFrase(e.target.value)} placeholder="Ex.: Atendimento tranquilo, com local discreto em Pinheiros" />
        </Campo>
        <Campo rotulo="Bairro ou região" ajuda="Aparece no card. Nunca coloque o endereço.">
          <Input value={area} maxLength={60} onChange={(e) => setArea(e.target.value)} placeholder="Ex.: Pinheiros, São Paulo" />
        </Campo>
        <p className="text-[11px] text-muted-foreground">O texto "Sobre" e as características (altura, cabelo, idiomas) ficam na parte de baixo desta tela.</p>
      </Bloco>

      {/* ── Faz / não faz ────────────────────────────────────────── */}
      {opcoes.praticas.length > 0 && (
        <Bloco titulo="O que você faz e não faz" dica="Toque uma vez: faz. Duas vezes: não faz. Três: some do anúncio.">
          <div className="flex flex-wrap gap-2">
            {opcoes.praticas.map((p) => {
              const m = marcas[p.value];
              return (
                <button key={p.value} type="button" onClick={() => ciclar(p.value)}
                  className={`flex h-10 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold ${m === "faz" ? "border-green-500/60 bg-green-500/10 text-green-400" : m === "nao" ? "border-red-500/60 bg-red-500/10 text-red-400" : "border-border text-muted-foreground"}`}>
                  {m === "faz" && <Check className="size-3.5" aria-hidden="true" />}
                  {m === "nao" && <XIcon className="size-3.5" aria-hidden="true" />}
                  {p.label}
                </button>
              );
            })}
          </div>
        </Bloco>
      )}

      {/* ── Valores ──────────────────────────────────────────────── */}
      <Bloco titulo="Valores" dica="Informados por você. O pagamento é direto com o cliente; o Privora não recebe nada do atendimento.">
        {precos.map((p, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input value={p.label} maxLength={30} aria-label="Duração" onChange={(e) => setPrecos(precos.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} className="flex-1" />
            <div className="relative w-28">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">R$</span>
              <Input inputMode="numeric" aria-label="Valor" value={p.value ? String(p.value) : ""} className="pl-9"
                onChange={(e) => setPrecos(precos.map((x, j) => (j === i ? { ...x, value: Number(e.target.value.replace(/\D/g, "")) } : x)))} />
            </div>
            <Button variant="ghost" size="icon" aria-label="Remover valor" onClick={() => setPrecos(precos.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>
          </div>
        ))}
        {precos.length < 6 && (
          <div className="flex flex-wrap gap-2">
            {PRESETS.filter((l) => !precos.some((p) => p.label === l)).map((l) => (
              <button key={l} type="button" onClick={() => setPrecos([...precos, { label: l, value: 0 }])}
                className="flex h-9 items-center gap-1 rounded-full border border-dashed border-border px-3 text-xs font-semibold">
                <Plus className="size-3.5" />{l}
              </button>
            ))}
          </div>
        )}
        <Campo rotulo="Dias e horários">
          <Input value={horas} maxLength={120} onChange={(e) => setHoras(e.target.value)} placeholder="Ex.: Segunda a sábado, das 10h às 22h" />
        </Campo>
      </Bloco>

      {/* ── Local ────────────────────────────────────────────────── */}
      <Bloco titulo="Local de atendimento" dica="Com local ativo você aparece no mapa mesmo offline. No mapa vai só a área aproximada (~400 m).">
        <div className="flex items-center justify-between rounded-xl border border-border p-3">
          <div>
            <p className="text-sm font-semibold">Tenho local próprio</p>
            <p className="text-xs text-muted-foreground">{meu.has_fixed_point ? "Ponto marcado" : "Marque o ponto antes de ativar"}</p>
          </div>
          <Switch checked={meu.local_active} disabled={!meu.has_fixed_point} onCheckedChange={localAtivo} aria-label="Local próprio ativo" />
        </div>
        <Button variant="secondary" className="h-11 w-full" onClick={marcarLocal}>
          <MapPin className="mr-2 size-4" />{meu.has_fixed_point ? "Atualizar o ponto para onde estou agora" : "Estou no meu local: marcar aqui"}
        </Button>
        <p className="text-[11px] text-muted-foreground">Sem local: você aparece no mapa só quando estiver Online (botão no topo da tela).</p>
      </Bloco>

      {/* ── Links ────────────────────────────────────────────────── */}
      <Bloco titulo="Seus outros canais" dica="Aparecem no anúncio depois que sua identidade for conferida. O WhatsApp continua sendo o contato principal.">
        {([["instagram", "Instagram", "https://instagram.com/seu.perfil"], ["privacy", "Privacy", "https://privacy.com.br/profile/seu-perfil"], ["site", "Site próprio", "https://"]] as const).map(([k, rotulo, ph]) => (
          <Campo key={k} rotulo={rotulo}>
            <Input value={links[k] ?? ""} inputMode="url" autoCapitalize="none" placeholder={ph}
              onChange={(e) => setLinks({ ...links, [k]: e.target.value.trim() })} />
          </Campo>
        ))}
      </Bloco>

      <Button className="h-12 w-full text-base" onClick={salvar} disabled={salvando}>
        {salvando ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Check className="mr-2 size-4" />}
        {publicado ? "Salvar anúncio" : "Publicar anúncio"}
      </Button>

      {publicado && <CodigosAvaliacao />}
    </div>
  );
}

/* ─── Códigos de avaliação ───────────────────────────────────────────── */

function CodigosAvaliacao() {
  const [lista, setLista] = useState<Codigo[]>([]);
  const [gerando, setGerando] = useState(false);
  const [novo, setNovo] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const { data } = await supabase.rpc("ad_my_review_codes");
    setLista((data as Codigo[]) ?? []);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function gerar() {
    setGerando(true);
    const { data, error } = await supabase.rpc("ad_new_review_code");
    setGerando(false);
    if (error) { toast.error(error.message); return; }
    setNovo(data as string);
    carregar();
  }

  async function copiar(c: string) {
    try { await navigator.clipboard.writeText(c); toast.success("Código copiado."); }
    catch { toast.error("Não consegui copiar. Anote o código."); }
  }

  return (
    <Bloco titulo="Código de avaliação" dica="Depois do atendimento, gere um código e passe para o cliente. Só com ele dá para avaliar você. Vale 7 dias e uma única vez.">
      <Button variant="secondary" className="h-11 w-full" onClick={gerar} disabled={gerando}>
        {gerando ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Plus className="mr-2 size-4" />}Gerar código para cliente atendido
      </Button>
      {novo && (
        <div className="flex items-center justify-between rounded-xl border border-primary bg-primary/10 p-3">
          <span className="notranslate font-mono text-xl font-bold tracking-widest">{novo}</span>
          <Button size="sm" variant="ghost" onClick={() => copiar(novo)}><Copy className="mr-1 size-4" />Copiar</Button>
        </div>
      )}
      {lista.length > 0 && (
        <div className="space-y-1">
          {lista.map((c) => {
            const vencido = !c.used && new Date(c.expires_at).getTime() < Date.now();
            return (
              <div key={c.code} className="flex items-center justify-between text-xs">
                <span className="notranslate font-mono">{c.code}</span>
                <span className={c.used ? "text-green-400" : vencido ? "text-muted-foreground" : "text-primary"}>
                  {c.used ? "usado" : vencido ? "vencido" : `vale até ${new Date(c.expires_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </Bloco>
  );
}

/* ─── Peças ──────────────────────────────────────────────────────────── */

function Bloco({ titulo, dica, children }: { titulo: string; dica?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <div>
        <h3 className="font-semibold">{titulo}</h3>
        {dica && <p className="text-xs leading-relaxed text-muted-foreground">{dica}</p>}
      </div>
      {children}
    </section>
  );
}

function Campo({ rotulo, ajuda, children }: { rotulo: string; ajuda?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="flex items-baseline justify-between text-sm font-semibold">{rotulo}{ajuda && <span className="text-[11px] font-normal text-muted-foreground">{ajuda}</span>}</span>
      {children}
    </label>
  );
}

function Opcao({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={ativo} onClick={onClick}
      className={`h-12 rounded-xl border text-sm font-bold ${ativo ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>
      {children}
    </button>
  );
}

function Mini({ rotulo, valor, nota }: { rotulo: string; valor: string; nota: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-2">
      <p className="text-[10px] text-muted-foreground">{rotulo}</p>
      <p className="text-sm font-bold">{valor}</p>
      <p className="text-[10px] text-muted-foreground">{nota}</p>
    </div>
  );
}
