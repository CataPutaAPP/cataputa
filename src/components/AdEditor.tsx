import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Crosshair, Loader2, MapPin, Plus, RefreshCw, Trash2, X as XIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { PlaceSearch } from "@/components/PlaceSearch";
import { posicaoAtual, regiaoDe } from "@/lib/geo";
import { supabase } from "@/lib/supabase";
import { useServiceOptions } from "@/lib/options";
import {
  type AdCategory, type AdLinks, type AdPrice, type Agenda, type MassageType, type MyAd,
  CATEGORIAS, DIAS_CURTOS, TIPOS_MASSAGEM, atualizadoTexto, mesAno, tempoNoAr, textoAgenda, trocasTexto, diasDesde,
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

export function AdEditor({ coords, onSaved }: { coords: { lat: number; lng: number } | null; onSaved?: () => void }) {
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
  const [agenda, setAgenda] = useState<Agenda>({ days: [1, 2, 3, 4, 5, 6], start: "10:00", end: "22:00" });
  const [temAgenda, setTemAgenda] = useState(true);
  const [mostrarOffline, setMostrarOffline] = useState(true);
  const [links, setLinks] = useState<AdLinks>({});
  const [buscandoRegiao, setBuscandoRegiao] = useState(false);
  const [trocarRegiao, setTrocarRegiao] = useState(false);
  const [escolhendoLocal, setEscolhendoLocal] = useState(false);
  const [marcandoLocal, setMarcandoLocal] = useState(false);
  const [nomeLocal, setNomeLocal] = useState<string | null>(null);

  /**
   * hidratar = true só na abertura: preenche o formulário com o que está salvo.
   * Nas outras ações (local, pausar, confirmar) atualiza só a situação, sem apagar
   * o que ela digitou e ainda não salvou.
   */
  const carregar = useCallback(async (hidratar = true) => {
    const { data, error } = await supabase.rpc("ad_mine");
    if (error) { toast.error(`Não consegui abrir seu anúncio: ${error.message}`); return; }
    const m = data as MyAd;
    setMeu(m);
    // avisa a tela do mapa para marcar o local da anunciante
    window.dispatchEvent(new CustomEvent("privora:meu-anuncio", { detail: m }));
    if (m.fixed_lat != null && m.fixed_lng != null) regiaoDe(m.fixed_lat, m.fixed_lng).then(setNomeLocal);
    else setNomeLocal(null);
    if (!hidratar) return;
    // nome do anúncio: se ainda não escolheu, começa com o login
    setNome(m.name ?? m.username ?? ""); setCat(m.category); setTipo(m.massage_type);
    setFrase(m.headline ?? ""); setArea(m.area ?? "");
    if (m.schedule) { setAgenda(m.schedule); setTemAgenda(true); } else setTemAgenda(!m.published_at);
    setMostrarOffline(m.show_offline ?? true);
    setPrecos(Array.isArray(m.prices) ? m.prices : []);
    setLinks(m.links ?? {});
    const mk: Record<string, Marca> = {};
    (m.does ?? []).forEach((v) => { mk[v] = "faz"; });
    (m.does_not ?? []).forEach((v) => { mk[v] = "nao"; });
    setMarcas(mk);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  // região vazia: preenche sozinha pela localização (ela pode trocar)
  const usarMinhaRegiao = useCallback(async (silencioso = false) => {
    setBuscandoRegiao(true);
    try {
      const c = coords ?? (await posicaoAtual());
      const r = await regiaoDe(c.lat, c.lng);
      if (r) { setArea(r); if (!silencioso) toast.success(`Região: ${r}`); }
      else if (!silencioso) toast.error("Não consegui achar o nome da região. Busque pelo campo.");
    } catch (e) {
      if (!silencioso) toast.error(e instanceof Error ? e.message : "Não consegui pegar sua localização.");
    } finally { setBuscandoRegiao(false); }
  }, [coords]);
  const jaTentouRegiao = useRef(false);
  useEffect(() => {
    if (meu && !meu.area && !area && !jaTentouRegiao.current) { jaTentouRegiao.current = true; usarMinhaRegiao(true); }
  }, [meu, area, usarMinhaRegiao]);

  async function salvar() {
    if (!cat) { toast.error("Escolha se o anúncio é de acompanhante ou de massagista."); return; }
    if (cat === "massagista" && !tipo) { toast.error("Escolha o tipo de massagem. O cliente vê isso antes de chamar."); return; }
    const validos = precos.filter((p) => p.label.trim() && Number(p.value) > 0);
    if (temAgenda && agenda.days.length === 0) { toast.error("Marque pelo menos um dia de atendimento."); return; }
    setSalvando(true);
    const { error } = await supabase.rpc("ad_save", {
      p: {
        name: nome, category: cat, massage_type: tipo, headline: frase, area,
        schedule: temAgenda ? agenda : null,
        hours: temAgenda ? textoAgenda(agenda) : null,
        show_offline: mostrarOffline,
        does: Object.keys(marcas).filter((k) => marcas[k] === "faz"),
        does_not: Object.keys(marcas).filter((k) => marcas[k] === "nao"),
        prices: validos.map((p) => ({ label: p.label.trim(), value: Number(p.value) })),
        links,
      },
    });
    setSalvando(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Anúncio salvo e no ar.");
    await carregar(false);
    onSaved?.();
  }

  async function confirmar() {
    const { error } = await supabase.rpc("ad_confirm");
    if (error) { toast.error(error.message); return; }
    toast.success("Pronto. Seu anúncio aparece como atualizado hoje.");
    carregar(false);
  }

  async function pausar(v: boolean) {
    const { error } = await supabase.rpc("ad_set_paused", { p_paused: v });
    if (error) { toast.error(error.message); return; }
    toast.success(v ? "Anúncio pausado. Ele sai da busca e do mapa." : "Anúncio de volta ao ar.");
    carregar(false);
  }

  async function localAtivo(v: boolean) {
    // ligar sem ponto marcado: abre a escolha (onde estou / buscar endereço)
    if (v && !meu?.has_fixed_point) { setEscolhendoLocal(true); return; }
    const { error } = await supabase.rpc("ad_set_local", { p_active: v });
    if (error) { toast.error(error.message); return; }
    toast.success(v ? "Local ativo: você aparece no mapa (área aproximada)." : "Local desativado. Você sai do mapa quando estiver offline.");
    carregar(false);
  }

  async function gravarLocal(lat: number, lng: number, rotulo?: string) {
    setMarcandoLocal(true);
    const { error } = await supabase.rpc("ad_set_local", { p_active: true, p_lat: lat, p_lng: lng });
    setMarcandoLocal(false);
    if (error) { toast.error(error.message); return; }
    setEscolhendoLocal(false);
    if (!area) { const r = rotulo ?? (await regiaoDe(lat, lng)); if (r) setArea(r); }
    toast.success("Local ativo. No mapa aparece só a área aproximada, nunca o endereço.");
    carregar(false);
  }

  async function localOndeEstou() {
    setMarcandoLocal(true);
    try {
      // o mapa já tem a posição ao vivo do aparelho: usa na hora.
      // Só pergunta ao aparelho se o mapa ainda não tiver posição (máx. 8 s).
      const c = coords ?? await Promise.race([
        posicaoAtual(false),
        new Promise<never>((_, falha) => setTimeout(() => falha(new Error("demorou")), 8000)),
      ]);
      await gravarLocal(c.lat, c.lng);
    } catch {
      setMarcandoLocal(false);
      toast.error("Não consegui pegar sua localização. Libere a Localização no ícone ao lado do endereço do site, ou digite o endereço do local.");
    }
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
        <div className="space-y-1.5">
          <span className="block text-sm font-semibold">Região do anúncio</span>
          <span className="block text-[11px] text-muted-foreground">Aparece no card. Nunca o endereço.</span>
          <div className="flex items-center gap-2 rounded-xl border border-border bg-background/40 px-3 py-2.5">
            <MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span className={`min-w-0 flex-1 truncate text-sm ${area ? "font-semibold" : "text-muted-foreground"}`}>
              {buscandoRegiao ? "Buscando sua região…" : area || "Ainda sem região"}
            </span>
          </div>
          {trocarRegiao ? (
            <PlaceSearch autoFocus perto={coords} placeholder="Digite o bairro ou a cidade"
              onPick={(l) => { setArea(l.rotulo); setTrocarRegiao(false); }} onCancel={() => setTrocarRegiao(false)} />
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="secondary" className="h-10 text-xs" onClick={() => usarMinhaRegiao(false)} disabled={buscandoRegiao}>
                <Crosshair className="mr-1.5 size-3.5" />Onde estou agora
              </Button>
              <Button type="button" variant="outline" className="h-10 text-xs" onClick={() => setTrocarRegiao(true)}>Escolher outra</Button>
            </div>
          )}
        </div>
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
      </Bloco>

      {/* ── Agenda ───────────────────────────────────────────────── */}
      <Bloco titulo="Dias e horários" dica="O cliente vê 'Atende agora' quando estiver dentro do seu horário (horário de Brasília).">
        <label className="flex items-center justify-between text-sm">
          Informar dias e horários
          <Switch checked={temAgenda} onCheckedChange={setTemAgenda} aria-label="Informar dias e horários" />
        </label>
        {temAgenda && (
          <>
            <div className="grid grid-cols-7 gap-1">
              {DIAS_CURTOS.map((d, i) => {
                const on = agenda.days.includes(i);
                return (
                  <button key={d} type="button" aria-pressed={on} aria-label={d}
                    onClick={() => setAgenda({ ...agenda, days: on ? agenda.days.filter((x) => x !== i) : [...agenda.days, i].sort() })}
                    className={`h-11 rounded-lg border text-xs font-bold ${on ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground"}`}>
                    {d}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Campo rotulo="Começa">
                <SeletorHora valor={agenda.start} onChange={(v) => setAgenda({ ...agenda, start: v })} rotulo="Horário de início" />
              </Campo>
              <Campo rotulo="Termina">
                <SeletorHora valor={agenda.end} onChange={(v) => setAgenda({ ...agenda, end: v })} rotulo="Horário de fim" />
              </Campo>
            </div>
            <div className="flex flex-wrap gap-2">
              {([["Comercial", "09:00", "18:00"], ["Tarde e noite", "14:00", "23:00"], ["Madrugada", "20:00", "04:00"], ["24 horas", "00:00", "00:00"]] as const).map(([r, a, b]) => (
                <button key={r} type="button" onClick={() => setAgenda({ ...agenda, start: a, end: b })}
                  className={`h-9 rounded-full border px-3 text-xs font-semibold ${agenda.start === a && agenda.end === b ? "border-primary text-primary" : "border-border text-muted-foreground"}`}>
                  {r}
                </button>
              ))}
            </div>
            <p className="text-xs font-semibold text-primary">{textoAgenda(agenda) ?? "Marque os dias"}</p>
            {agenda.end < agenda.start && <p className="text-[11px] text-muted-foreground">Termina no dia seguinte (vira a noite).</p>}
          </>
        )}
      </Bloco>

      {/* ── Visibilidade ─────────────────────────────────────────── */}
      <Bloco titulo="Quando estiver offline">
        <label className="flex items-center justify-between gap-3">
          <span>
            <span className="block text-sm font-semibold">Manter meu anúncio na busca</span>
            <span className="block text-xs text-muted-foreground">
              {mostrarOffline ? "Clientes acham seu anúncio e seu WhatsApp mesmo com você offline." : "Seu anúncio só aparece enquanto você estiver Online."}
            </span>
          </span>
          <Switch checked={mostrarOffline} onCheckedChange={setMostrarOffline} aria-label="Manter anúncio na busca quando offline" />
        </label>
        <p className="text-[11px] text-muted-foreground">No mapa, offline, você só aparece se tiver local próprio ativo.</p>
      </Bloco>

      {/* ── Local ────────────────────────────────────────────────── */}
      <Bloco titulo="Local de atendimento" dica="Com local ativo você aparece no mapa mesmo offline. O endereço não aparece para ninguém: no mapa vai só uma área aproximada, de 200 a 500 m do ponto real.">
        <div className="flex items-center justify-between rounded-xl border border-border p-3">
          <div>
            <p className="text-sm font-semibold">Tenho local próprio</p>
            <p className="text-xs text-muted-foreground">{meu.local_active ? "Ativo no mapa" : meu.has_fixed_point ? "Local marcado, desativado" : "Ative e marque onde fica"}</p>
          </div>
          <Switch checked={meu.local_active || escolhendoLocal} onCheckedChange={(v) => (escolhendoLocal && !v ? setEscolhendoLocal(false) : localAtivo(v))} aria-label="Local próprio ativo" />
        </div>
        {meu.has_fixed_point && (
          <div className="flex items-start gap-2 rounded-xl border border-green-500/30 bg-green-500/5 p-3">
            <Check className="mt-0.5 size-4 shrink-0 text-green-400" aria-hidden="true" />
            <div className="text-xs leading-relaxed">
              <p className="font-semibold text-green-400">Local gravado{nomeLocal ? `: ${nomeLocal}` : ""}</p>
              <p className="text-muted-foreground">
                No seu mapa aparecem dois pontos: <b>L</b> é o local exato (só você vê) e <b>≈</b> é onde o cliente vê você.
                {!meu.local_active && " O local está desativado: ligue a chave para aparecer no mapa."}
              </p>
            </div>
          </div>
        )}
        {(escolhendoLocal || meu.has_fixed_point) && (
          <div className="space-y-2">
            <p className="text-xs font-semibold">{meu.has_fixed_point && !escolhendoLocal ? "Mudou de local?" : "Onde fica seu local?"}</p>
            <Button variant="secondary" className="h-11 w-full" onClick={localOndeEstou} disabled={marcandoLocal}>
              {marcandoLocal ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Crosshair className="mr-2 size-4" />}Estou no local agora
            </Button>
            <PlaceSearch perto={coords} placeholder="Ou digite o endereço do local"
              onPick={(l) => gravarLocal(l.lat, l.lng, area ? undefined : [l.detalhe.split(", ")[0], l.detalhe.split(", ")[1]].filter(Boolean).join(", "))} />
            {escolhendoLocal && <Button variant="ghost" className="h-10 w-full text-xs" onClick={() => setEscolhendoLocal(false)}>Cancelar</Button>}
          </div>
        )}
        <p className="text-[11px] text-muted-foreground">Sem local: você aparece no mapa só quando estiver Online (botão no topo da tela), também com a área aproximada.</p>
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

const HORAS = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

function SeletorHora({ valor, onChange, rotulo }: { valor: string; onChange: (v: string) => void; rotulo: string }) {
  const lista = HORAS.includes(valor) ? HORAS : [...HORAS, valor].sort();
  return (
    <select value={valor} onChange={(e) => onChange(e.target.value)} aria-label={rotulo}
      className="h-11 w-full rounded-md border border-input bg-background px-3 text-base text-foreground outline-none focus:border-primary">
      {lista.map((h) => <option key={h} value={h} className="bg-card">{h.replace(":", "h")}</option>)}
    </select>
  );
}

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
      <span className="block text-sm font-semibold">{rotulo}</span>
      {ajuda && <span className="block text-[11px] text-muted-foreground">{ajuda}</span>}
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
