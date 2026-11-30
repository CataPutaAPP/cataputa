import { supabase } from "@/lib/supabase";

/**
 * Privora como classificado: tipos e funções dos anúncios.
 * Tudo passa pelas funções do banco (M30). A localização que chega aqui
 * já vem aproximada (~400 m) e é sempre a mesma para cada anunciante.
 */

export type AdCategory = "acompanhante" | "massagista";
export type MassageType = "so_massagem" | "sensual" | "finalizacao";

export const CATEGORIAS: { value: AdCategory; label: string }[] = [
  { value: "acompanhante", label: "Acompanhante" },
  { value: "massagista", label: "Massagista" },
];

export const TIPOS_MASSAGEM: { value: MassageType; label: string; desc: string }[] = [
  { value: "so_massagem", label: "Só massagem", desc: "Relaxante ou terapêutica, sem contato íntimo." },
  { value: "sensual", label: "Massagem sensual (lingam)", desc: "Toque íntimo, sem relação sexual." },
  { value: "finalizacao", label: "Massagem com finalização", desc: "Inclui finalização. Combine os detalhes direto com ela." },
];

export const rotuloCategoria = (c: string | null | undefined) =>
  CATEGORIAS.find((x) => x.value === c)?.label ?? "Anúncio";

export const rotuloMassagem = (t: string | null | undefined) =>
  TIPOS_MASSAGEM.find((x) => x.value === t)?.label ?? null;

const CURTOS: Record<MassageType, string> = { so_massagem: "Só massagem", sensual: "Massagem sensual", finalizacao: "Com finalização" };

/** O que aparece no card: "Acompanhante" ou o tipo de massagem (versão curta). */
export const rotuloOferta = (c: string | null | undefined, t: string | null | undefined) =>
  c === "massagista" ? (t && t in CURTOS ? CURTOS[t as MassageType] : "Massagista") : rotuloCategoria(c);

export interface AdCardData {
  id: string;
  name: string;
  age: number | null;
  gender: string | null;
  category: AdCategory;
  massage_type: MassageType | null;
  headline: string | null;
  area: string | null;
  distance_km: number;
  online: boolean;
  local_active: boolean;
  verified: boolean;
  rating_avg: number;
  rating_count: number;
  published_at: string | null;
  confirmed_at: string | null;
  phone_changes: number;
  phone_since: string | null;
  cover_url: string | null;
  photo_count: number;
  on_map: boolean;
  map_lat: number | null;
  map_lng: number | null;
  ethnicity: string | null;
  hair: string | null;
  body_type: string | null;
  height_cm: number | null;
  schedule: Agenda | null;
}

/** Dias (0 = domingo) e horário. Fim menor que o início = vira a noite. */
export interface Agenda { days: number[]; start: string; end: string }

export interface AdPrice { label: string; value: number }
export interface AdLinks { instagram?: string; privacy?: string; site?: string }

export interface AdDetail {
  id: string;
  name: string;
  age: number | null;
  gender: string | null;
  category: AdCategory | null;
  massage_type: MassageType | null;
  headline: string | null;
  bio: string | null;
  area: string | null;
  does: string[];
  does_not: string[];
  prices: AdPrice[];
  hours: string | null;
  schedule: Agenda | null;
  links: AdLinks;
  verified: boolean;
  online: boolean;
  local_active: boolean;
  whatsapp: string | null;
  phone_changes: number;
  phone_since: string | null;
  published_at: string | null;
  confirmed_at: string | null;
  paused: boolean;
  rating_count: number;
  rating_avg: number;
  traits: { ethnicity: string | null; hair: string | null; body_type: string | null; height_cm: number | null; languages: string[] | null; smoker: boolean | null };
  photos: string[];
}

export interface MyAd {
  name: string | null;
  username: string | null;
  schedule: Agenda | null;
  show_offline: boolean;
  category: AdCategory | null;
  massage_type: MassageType | null;
  headline: string | null;
  does: string[];
  does_not: string[];
  prices: AdPrice[];
  hours: string | null;
  links: AdLinks;
  area: string | null;
  local_active: boolean;
  has_fixed_point: boolean;
  fixed_lat?: number | null;
  fixed_lng?: number | null;
  map_lat?: number | null;
  map_lng?: number | null;
  paused: boolean;
  published_at: string | null;
  confirmed_at: string | null;
  phone_changes: number;
  phone_since: string | null;
  clicks_30d: number;
  reviews: number;
}

export async function buscarAnuncios(lat: number, lng: number, raioKm: number) {
  const { data, error } = await supabase.rpc("explore_ads", { p_lat: lat, p_lng: lng, p_radius_km: raioKm });
  if (error) throw error;
  return ((data as AdCardData[]) ?? []).map((a) => ({
    ...a,
    distance_km: Number(a.distance_km),
    rating_avg: Number(a.rating_avg ?? 0),
    rating_count: Number(a.rating_count ?? 0),
    photo_count: Number(a.photo_count ?? 0),
    phone_changes: Number(a.phone_changes ?? 0),
  }));
}

/* ─── Tempo em palavras ─────────────────────────────────────────────── */

const DIA = 86400000;

export function diasDesde(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((Date.now() - t) / DIA));
}

/** "hoje", "ontem", "há 5 dias" */
export function atualizadoTexto(iso: string | null | undefined): string {
  const d = diasDesde(iso);
  if (d === null) return "sem atualização";
  if (d === 0) return "hoje";
  if (d === 1) return "ontem";
  return `há ${d} dias`;
}

/** "há 4 dias", "há 3 meses", "há 1 ano" */
export function tempoNoAr(iso: string | null | undefined): string {
  const d = diasDesde(iso);
  if (d === null) return "novo";
  if (d < 1) return "desde hoje";
  if (d < 31) return d === 1 ? "há 1 dia" : `há ${d} dias`;
  const meses = Math.floor(d / 30.4);
  if (meses < 12) return meses === 1 ? "há 1 mês" : `há ${meses} meses`;
  const anos = Math.floor(meses / 12);
  return anos === 1 ? "há 1 ano" : `há ${anos} anos`;
}

export function mesAno(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("pt-BR", { month: "short", year: "numeric", timeZone: "America/Sao_Paulo" }).replace(".", "");
}

export const trocasTexto = (n: number) => (n === 0 ? "0 trocas" : n === 1 ? "1 troca" : `${n} trocas`);

/** Anúncio sem confirmação há mais de 30 dias: aviso e fim da fila. */
export const anuncioParado = (a: { confirmed_at: string | null; published_at: string | null }) =>
  (diasDesde(a.confirmed_at ?? a.published_at) ?? 999) > 30;

/* ─── Contato ───────────────────────────────────────────────────────── */

export function linkWhatsApp(numero: string, nome: string): string {
  let n = numero.replace(/\D/g, "");
  if (n.length <= 11) n = `55${n}`;           // número brasileiro sem DDI
  const texto = `Olá, ${nome}! Vi seu anúncio no Privora.`;
  return `https://wa.me/${n}?text=${encodeURIComponent(texto)}`;
}

export function registrarContato(providerId: string, canal: "whatsapp" | "ligar" | "instagram" | "privacy" | "site") {
  supabase.rpc("ad_contact_click", { p_provider_id: providerId, p_channel: canal }).then(() => undefined, () => undefined);
}

export const brlCurto = (v: number) =>
  Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

/* ─── Agenda ────────────────────────────────────────────────────────── */

export const DIAS_CURTOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const hora = (h: string) => (h.endsWith(":00") ? `${Number(h.slice(0, 2))}h` : h.replace(":", "h"));

/** "Seg a Sáb · 20h às 4h" */
export function textoAgenda(a: Agenda | null | undefined): string | null {
  if (!a || !a.days?.length) return null;
  const d = [...a.days].sort((x, y) => x - y);
  let dias: string;
  if (d.length === 7) dias = "Todos os dias";
  else {
    // sequência contínua vira "Seg a Sex"
    const seguida = d.every((v, i) => i === 0 || v === (d[i - 1] ?? 0) + 1);
    dias = seguida && d.length >= 3
      ? `${DIAS_CURTOS[d[0] ?? 0]} a ${DIAS_CURTOS[d[d.length - 1] ?? 0]}`
      : d.map((x) => DIAS_CURTOS[x]).join(", ");
  }
  const horas = a.start === a.end ? "24 horas" : `${hora(a.start)} às ${hora(a.end)}`;
  return `${dias} · ${horas}`;
}

/** Está dentro do horário agora (horário de Brasília)? */
export function atendeAgora(a: Agenda | null | undefined, agora = new Date()): boolean {
  if (!a || !a.days?.length) return false;
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(agora);
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(partes.find((p) => p.type === "weekday")?.value ?? "");
  const hm = `${partes.find((p) => p.type === "hour")?.value ?? "00"}:${partes.find((p) => p.type === "minute")?.value ?? "00"}`;
  if (a.start === a.end) return a.days.includes(wd);                 // 24 horas
  if (a.start < a.end) return a.days.includes(wd) && hm >= a.start && hm < a.end;
  // vira a noite: começou hoje ou começou ontem
  const ontem = (wd + 6) % 7;
  return (a.days.includes(wd) && hm >= a.start) || (a.days.includes(ontem) && hm < a.end);
}
