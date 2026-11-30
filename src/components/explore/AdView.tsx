import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft, BadgeCheck, Camera, ChevronLeft, ChevronRight, Clock, ExternalLink, Loader2,
  MapPin, MessageCircle, Phone, ShieldCheck, Star, Check, X as XIcon,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ReportButton } from "@/components/ReportButton";
import { SecureImg } from "@/lib/media";
import { useBackClose } from "@/lib/back";
import { useServiceOptions } from "@/lib/options";
import { supabase } from "@/lib/supabase";
import {
  type AdDetail, TIPOS_MASSAGEM, atualizadoTexto, brlCurto, linkWhatsApp, mesAno,
  registrarContato, rotuloCategoria, tempoNoAr, trocasTexto, anuncioParado, atendeAgora, textoAgenda,
} from "@/lib/ads";

interface Review { stars: number; comment: string | null; created_at: string }

export function AdView({ adId, distanciaKm, onClose }: { adId: string; distanciaKm?: number | null; onClose: () => void }) {
  useBackClose(true, onClose);
  const opcoes = useServiceOptions();
  const [ad, setAd] = useState<AdDetail | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [foto, setFoto] = useState(0);
  const [reviews, setReviews] = useState<Review[]>([]);

  const carregar = useCallback(async () => {
    const [{ data, error }, rv] = await Promise.all([
      supabase.rpc("ad_detail", { p_id: adId }),
      supabase.rpc("ad_reviews_list", { p_id: adId }),
    ]);
    if (error) { setErro(error.message); return; }
    if (!data) { setErro("Este anúncio não está mais disponível."); return; }
    setAd(data as AdDetail);
    setReviews((rv.data as Review[]) ?? []);
  }, [adId]);

  useEffect(() => { carregar(); }, [carregar]);
  // conta a visita (1 por pessoa por dia) para as estatísticas da anunciante
  useEffect(() => { supabase.rpc("log_profile_view", { p_provider_id: adId }).then(() => undefined, () => undefined); }, [adId]);

  if (erro) {
    return (
      <Tela onClose={onClose}>
        <div className="px-6 py-20 text-center">
          <p className="font-semibold">Não foi possível abrir o anúncio.</p>
          <p className="mt-1 text-sm text-muted-foreground">{erro}</p>
        </div>
      </Tela>
    );
  }
  if (!ad) {
    return <Tela onClose={onClose}><div className="flex justify-center py-24"><Loader2 className="size-8 animate-spin text-primary" /></div></Tela>;
  }

  const fotos = ad.photos ?? [];
  const parado = anuncioParado(ad);
  const tipo = TIPOS_MASSAGEM.find((t) => t.value === ad.massage_type);
  const rot = (v: string) => opcoes.rotulo(v) || v;
  const tracos = [
    ad.traits.height_cm ? `${(ad.traits.height_cm / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} m` : null,
    ad.traits.ethnicity ? rot(ad.traits.ethnicity) : null,
    ad.traits.hair ? `Cabelo ${rot(ad.traits.hair).toLowerCase()}` : null,
    ad.traits.body_type ? rot(ad.traits.body_type) : null,
    ad.traits.languages?.length ? ad.traits.languages.map(rot).join(" · ") : null,
    ad.traits.smoker === false ? "Não fumante" : ad.traits.smoker ? "Fumante" : null,
  ].filter(Boolean) as string[];
  const links = ([
    ["instagram", "Instagram"], ["privacy", "Privacy"], ["site", "Site próprio"],
  ] as const).filter(([k]) => !!ad.links?.[k]);

  return (
    <Tela onClose={onClose} reportId={ad.id}>
      {/* Galeria */}
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-secondary">
        {fotos.length > 0 ? (
          <SecureImg src={fotos[foto]} alt={`Foto ${foto + 1} de ${ad.name}`} className="size-full object-cover" />
        ) : (
          <div className="flex size-full items-center justify-center"><Camera className="size-16 text-muted-foreground/30" /></div>
        )}
        {fotos.length > 1 && (
          <>
            <button type="button" aria-label="Foto anterior" onClick={() => setFoto((f) => (f - 1 + fotos.length) % fotos.length)}
              className="absolute left-3 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-background/80 backdrop-blur-sm">
              <ChevronLeft className="size-5" />
            </button>
            <button type="button" aria-label="Próxima foto" onClick={() => setFoto((f) => (f + 1) % fotos.length)}
              className="absolute right-3 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-background/80 backdrop-blur-sm">
              <ChevronRight className="size-5" />
            </button>
          </>
        )}
        <div className="absolute inset-x-3 bottom-3 flex items-center justify-between">
          {ad.online ? (
            <span className="flex items-center gap-1.5 rounded-lg bg-background/85 px-2.5 py-1 text-xs font-bold text-green-400 backdrop-blur-sm">
              <span className="size-1.5 rounded-full bg-green-400" />Online agora
            </span>
          ) : <span />}
          {fotos.length > 0 && (
            <span className="rounded-lg bg-background/85 px-2.5 py-1 text-xs font-semibold backdrop-blur-sm">{foto + 1} / {fotos.length}</span>
          )}
        </div>
      </div>
      {fotos.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto px-4 pt-3 [scrollbar-width:none]">
          {fotos.map((u, i) => (
            <button key={u + i} type="button" aria-label={`Ver foto ${i + 1}`} onClick={() => setFoto(i)}
              className={`size-14 shrink-0 overflow-hidden rounded-lg border-2 ${i === foto ? "border-primary" : "border-transparent opacity-70"}`}>
              <SecureImg src={u} alt="" loading="lazy" className="size-full object-cover" />
            </button>
          ))}
        </div>
      )}

      <div className="space-y-5 px-4 pb-10 pt-4">
        {/* Cabeçalho */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-[28px] font-semibold leading-tight">{ad.name}{ad.age ? `, ${ad.age}` : ""}</h1>
            {ad.verified && (
              <span className="flex items-center gap-1 rounded-lg bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground">
                <BadgeCheck className="size-3.5" aria-hidden="true" />Verificada
              </span>
            )}
          </div>
          <p className="flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="size-3.5" aria-hidden="true" />
            {ad.area ?? "Região não informada"}{distanciaKm != null ? ` · ≈ ${distanciaKm.toLocaleString("pt-BR")} km de você` : ""}
          </p>
          {ad.rating_count > 0 ? (
            <p className="flex items-center gap-1 text-sm font-bold text-primary">
              <Star className="size-4 fill-current" aria-hidden="true" />
              {Number(ad.rating_avg).toLocaleString("pt-BR", { minimumFractionDigits: 1 })} · {ad.rating_count} avaliações de clientes atendidos
            </p>
          ) : <p className="text-sm text-muted-foreground">Ainda sem avaliações</p>}
          {parado && (
            <p className="rounded-xl border border-yellow-500/40 bg-yellow-500/10 px-3 py-2 text-xs font-semibold text-yellow-500">
              Este anúncio não é atualizado há mais de 30 dias. Confirme as informações antes de combinar.
            </p>
          )}
        </div>

        {/* Contato */}
        {ad.whatsapp ? (
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <a href={linkWhatsApp(ad.whatsapp, ad.name)} target="_blank" rel="noopener noreferrer"
              onClick={() => registrarContato(ad.id, "whatsapp")}
              className="flex h-12 items-center justify-center gap-2 rounded-xl bg-[#25D366] text-[15px] font-bold text-[#0b2b17]">
              <MessageCircle className="size-5" aria-hidden="true" />Abrir WhatsApp
            </a>
            <a href={`tel:+${ad.whatsapp.length <= 11 ? `55${ad.whatsapp}` : ad.whatsapp}`} onClick={() => registrarContato(ad.id, "ligar")}
              className="flex h-12 items-center justify-center gap-2 rounded-xl border border-primary px-4 text-[15px] font-bold text-primary">
              <Phone className="size-4" aria-hidden="true" />Ligar
            </a>
          </div>
        ) : (
          <p className="rounded-xl border border-border p-3 text-sm text-muted-foreground">Contato indisponível no momento.</p>
        )}

        {/* O que oferece */}
        <Secao titulo="O que ela oferece" destaque extra={<span className="rounded-lg bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground">{rotuloCategoria(ad.category)}</span>}>
          {tipo && (
            <div className="rounded-xl bg-background/60 p-3">
              <p className="text-sm font-bold">{tipo.label}</p>
              <p className="text-xs text-muted-foreground">{tipo.desc}</p>
            </div>
          )}
          {ad.does.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-green-400">Faz</p>
              <div className="flex flex-wrap gap-1.5">
                {ad.does.map((v) => (
                  <span key={v} className="flex items-center gap-1 rounded-full border border-green-500/40 px-2.5 py-1 text-xs"><Check className="size-3 text-green-400" aria-hidden="true" />{rot(v)}</span>
                ))}
              </div>
            </div>
          )}
          {ad.does_not.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-red-400">Não faz</p>
              <div className="flex flex-wrap gap-1.5">
                {ad.does_not.map((v) => (
                  <span key={v} className="flex items-center gap-1 rounded-full border border-red-500/40 px-2.5 py-1 text-xs"><XIcon className="size-3 text-red-400" aria-hidden="true" />{rot(v)}</span>
                ))}
              </div>
            </div>
          )}
          {!tipo && ad.does.length === 0 && ad.does_not.length === 0 && (
            <p className="text-sm text-muted-foreground">A anunciante ainda não detalhou o atendimento. Pergunte antes de combinar.</p>
          )}
        </Secao>

        {/* Confiança */}
        <div className="space-y-2">
          <h2 className="font-display text-lg font-semibold">Confiança</h2>
          <div className="grid grid-cols-2 gap-2">
            <Dado titulo="Trocas de telefone" valor={trocasTexto(ad.phone_changes)} nota={`mesmo número desde ${mesAno(ad.phone_since)}`} alerta={ad.phone_changes > 0} />
            <Dado titulo="Anúncio no ar" valor={tempoNoAr(ad.published_at)} nota={ad.published_at ? `desde ${mesAno(ad.published_at)}` : ""} />
            <Dado titulo="Última atualização" valor={atualizadoTexto(ad.confirmed_at ?? ad.published_at)} nota="ela confirmou fotos, texto e valores" alerta={parado} />
            <Dado titulo="Avaliações" valor={`${ad.rating_count} ${ad.rating_count === 1 ? "avaliação" : "avaliações"}`} nota="só de quem foi atendido" />
            <Dado titulo="Identidade" valor={ad.verified ? "Conferida" : "Em análise"} nota={ad.verified ? "documento e rosto conferidos" : "ainda não concluída"} alerta={!ad.verified} />
            <Dado titulo="Disponível" valor={ad.online ? "Online agora" : atendeAgora(ad.schedule) ? "Atende agora" : "Fora do horário"}
              nota={textoAgenda(ad.schedule) ?? (ad.local_active ? "tem local próprio" : "atende onde combinar")} />
          </div>
        </div>

        {(ad.headline || ad.bio) && (
          <Secao titulo="Sobre">
            {ad.headline && <p className="text-[15px] font-semibold">{ad.headline}</p>}
            {ad.bio && <p className="whitespace-pre-line text-sm leading-relaxed">{ad.bio}</p>}
          </Secao>
        )}

        {tracos.length > 0 && (
          <div className="space-y-2">
            <h2 className="font-display text-lg font-semibold">Características</h2>
            <div className="flex flex-wrap gap-2">
              {tracos.map((t) => <span key={t} className="rounded-full border border-border px-3 py-1.5 text-[13px]">{t}</span>)}
            </div>
          </div>
        )}

        <Secao titulo="Onde e quando">
          <p className="text-sm leading-relaxed">
            {ad.local_active
              ? "Tem local próprio. O mapa mostra só a área aproximada; o endereço ela combina direto com você."
              : "Não informou local próprio. Combine o lugar direto com ela."}
          </p>
          {(textoAgenda(ad.schedule) ?? ad.hours) && (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Clock className="size-3.5" aria-hidden="true" />{textoAgenda(ad.schedule) ?? ad.hours}
              {atendeAgora(ad.schedule) && <span className="ml-1 rounded-md bg-primary/15 px-1.5 py-0.5 text-[11px] font-bold text-primary">Atende agora</span>}
            </p>
          )}
        </Secao>

        {ad.prices.length > 0 && (
          <Secao titulo="Valores informados por ela">
            {ad.prices.map((p, i) => (
              <div key={i} className="flex justify-between text-sm"><span>{p.label}</span><span className="font-bold">{brlCurto(p.value)}</span></div>
            ))}
            <p className="text-xs leading-relaxed text-muted-foreground">O pagamento é feito direto à anunciante. O Privora não recebe nem repassa valores de atendimento.</p>
          </Secao>
        )}

        {links.length > 0 && (
          <div className="space-y-2">
            <h2 className="font-display text-lg font-semibold">Outros canais dela</h2>
            <div className="flex flex-wrap gap-2">
              {links.map(([k, rotulo]) => (
                <a key={k} href={ad.links[k]} target="_blank" rel="noopener noreferrer nofollow"
                  onClick={() => registrarContato(ad.id, k)}
                  className="flex h-11 items-center gap-1.5 rounded-full border border-border px-4 text-[13px] font-bold">
                  {rotulo}<ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Links externos. Você sai do Privora ao abrir.</p>
          </div>
        )}

        <Avaliacoes ad={ad} reviews={reviews} onNova={carregar} />

        <footer className="space-y-2 border-t border-border pt-4">
          <p className="flex gap-2 text-xs leading-relaxed text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            O Privora é um espaço de anúncios para maiores de 18 anos. Contato e combinação acontecem direto com a anunciante, fora da plataforma.
          </p>
        </footer>
      </div>
    </Tela>
  );
}

/* ─── Avaliações com código de uso único ─────────────────────────────── */

function Avaliacoes({ ad, reviews, onNova }: { ad: AdDetail; reviews: Review[]; onNova: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [estrelas, setEstrelas] = useState(0);
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function enviar(): Promise<void> {
    if (!codigo.trim()) { toast.error("Digite o código que a anunciante te passou."); return; }
    if (estrelas < 1) { toast.error("Escolha de 1 a 5 estrelas."); return; }
    setEnviando(true);
    const { error } = await supabase.rpc("ad_submit_review", {
      p_provider_id: ad.id, p_code: codigo, p_stars: estrelas, p_comment: comentario || null,
    });
    setEnviando(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Avaliação publicada. Obrigado!");
    setAberto(false); setCodigo(""); setEstrelas(0); setComentario("");
    onNova();
  }

  return (
    <div className="space-y-2.5">
      <h2 className="font-display text-lg font-semibold">Avaliações</h2>
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Só avalia quem foi atendido: depois do encontro, a anunciante entrega um código de uso único.
      </p>
      {reviews.length === 0 && <p className="text-sm text-muted-foreground">Nenhum comentário ainda.</p>}
      {reviews.map((r, i) => (
        <div key={i} className="space-y-1 rounded-xl bg-card p-3">
          <p className="text-[13px] font-bold text-primary">
            {"★".repeat(r.stars)}<span className="text-muted-foreground/50">{"★".repeat(5 - r.stars)}</span>
            <span className="ml-1.5 font-medium text-muted-foreground">· Cliente atendido · {mesAno(r.created_at)}</span>
          </p>
          {r.comment && <p className="text-sm leading-relaxed">{r.comment}</p>}
        </div>
      ))}
      {!aberto ? (
        <Button variant="outline" className="h-12 w-full" onClick={() => setAberto(true)}>Tenho um código de avaliação</Button>
      ) : (
        <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
          <label className="block space-y-1 text-xs text-muted-foreground">
            Código recebido
            <input value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} placeholder="Ex.: PRV-7K2M9Q"
              autoCapitalize="characters" autoComplete="off"
              className="notranslate h-12 w-full rounded-xl border border-input bg-background px-3 text-base font-semibold tracking-wider text-foreground outline-none focus:border-primary" />
          </label>
          <div>
            <p className="mb-1 text-xs text-muted-foreground">Sua nota</p>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" aria-label={`${n} estrela${n > 1 ? "s" : ""}`} aria-pressed={estrelas >= n}
                  onClick={() => setEstrelas(n)} className="flex size-11 items-center justify-center">
                  <Star className={`size-7 ${estrelas >= n ? "fill-primary text-primary" : "text-muted-foreground"}`} />
                </button>
              ))}
            </div>
          </div>
          <label className="block space-y-1 text-xs text-muted-foreground">
            Comentário (opcional)
            <Textarea value={comentario} onChange={(e) => setComentario(e.target.value.slice(0, 500))} rows={3}
              placeholder="Como foi o atendimento? Sem dados pessoais." className="text-sm" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="ghost" onClick={() => setAberto(false)}>Cancelar</Button>
            <Button onClick={enviar} disabled={enviando}>{enviando ? <Loader2 className="size-4 animate-spin" /> : "Publicar"}</Button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Peças ──────────────────────────────────────────────────────────── */

function Tela({ children, onClose, reportId }: { children: React.ReactNode; onClose: () => void; reportId?: string }) {
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-background">
      <div className="mx-auto max-w-xl">
        <div className="sticky top-0 z-10 flex items-center justify-between bg-background/90 px-2 py-2 backdrop-blur-md" style={{ paddingTop: "calc(0.5rem + var(--safe-t))" }}>
          <Button variant="ghost" size="icon" aria-label="Voltar" className="size-11" onClick={onClose}><ArrowLeft className="size-5" /></Button>
          {reportId && <ReportButton reportedId={reportId} />}
        </div>
        {children}
      </div>
    </div>
  );
}

function Secao({ titulo, children, destaque = false, extra }: { titulo: string; children: React.ReactNode; destaque?: boolean; extra?: React.ReactNode }) {
  return (
    <section className={`space-y-2.5 rounded-2xl border bg-card p-4 ${destaque ? "border-primary" : "border-border"}`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-lg font-semibold">{titulo}</h2>
        {extra}
      </div>
      {children}
    </section>
  );
}

function Dado({ titulo, valor, nota, alerta = false }: { titulo: string; valor: string; nota?: string; alerta?: boolean }) {
  return (
    <div className={`rounded-xl border bg-card p-3 ${alerta ? "border-yellow-500/50" : "border-border"}`}>
      <p className="text-xs text-muted-foreground">{titulo}</p>
      <p className={`text-base font-bold ${alerta ? "text-yellow-500" : ""}`}>{valor}</p>
      {nota && <p className="text-[11px] leading-snug text-muted-foreground">{nota}</p>}
    </div>
  );
}
