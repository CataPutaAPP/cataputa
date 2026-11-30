/**
 * Busca de lugares e nome da região a partir da posição.
 * Usa o Photon (OpenStreetMap), gratuito e sem chave, feito para
 * sugestões enquanto a pessoa digita.
 */

export interface Lugar {
  id: string;
  nome: string;        // "Pinheiros"
  detalhe: string;     // "São Paulo, SP, Brasil"
  rotulo: string;      // "Pinheiros, São Paulo" — o que vai para o anúncio
  lat: number;
  lng: number;
  tipo: string;        // city, district, street, house...
}

interface PhotonProps {
  osm_id?: number; osm_type?: string; type?: string; name?: string; street?: string; housenumber?: string;
  district?: string; locality?: string; city?: string; county?: string; state?: string; country?: string; countrycode?: string; postcode?: string;
}
interface PhotonFeature { geometry: { coordinates: [number, number] }; properties: PhotonProps }

const BASE = "https://photon.komoot.io";

const SIGLAS: Record<string, string> = {
  "São Paulo": "SP", "Rio de Janeiro": "RJ", "Minas Gerais": "MG", "Paraná": "PR", "Santa Catarina": "SC", "Rio Grande do Sul": "RS",
  "Bahia": "BA", "Pernambuco": "PE", "Ceará": "CE", "Goiás": "GO", "Distrito Federal": "DF", "Espírito Santo": "ES", "Pará": "PA",
  "Amazonas": "AM", "Mato Grosso": "MT", "Mato Grosso do Sul": "MS", "Paraíba": "PB", "Rio Grande do Norte": "RN", "Alagoas": "AL",
  "Sergipe": "SE", "Piauí": "PI", "Maranhão": "MA", "Tocantins": "TO", "Rondônia": "RO", "Acre": "AC", "Amapá": "AP", "Roraima": "RR",
};

function paraLugar(f: PhotonFeature): Lugar {
  const p = f.properties;
  const [lng, lat] = f.geometry.coordinates;
  const ruaOuNome = p.street ? `${p.street}${p.housenumber ? `, ${p.housenumber}` : ""}` : (p.name ?? "");
  const nome = p.type === "street" || p.type === "house" ? ruaOuNome : (p.name ?? ruaOuNome);
  const bairro = p.district ?? p.locality;
  const cidade = p.city ?? p.county;
  const uf = p.state ? (p.countrycode === "BR" ? (SIGLAS[p.state] ?? p.state) : p.state) : undefined;
  const detalhe = [bairro && bairro !== nome ? bairro : null, cidade && cidade !== nome ? cidade : null, uf, p.country]
    .filter(Boolean).join(", ");
  const rotulo = p.type === "city" || p.type === "county" || p.type === "state"
    ? [nome, uf].filter(Boolean).join(", ")
    : [bairro ?? nome, cidade].filter((x, i, a) => x && a.indexOf(x) === i).join(", ");
  return { id: `${p.osm_type ?? ""}${p.osm_id ?? `${lat},${lng}`}`, nome, detalhe, rotulo, lat, lng, tipo: p.type ?? "" };
}

/** Sugestões enquanto digita. `perto` dá preferência a lugares próximos. */
export async function buscarLugares(q: string, perto?: { lat: number; lng: number } | null, signal?: AbortSignal): Promise<Lugar[]> {
  const termo = q.trim();
  if (termo.length < 3) return [];
  const url = new URL(`${BASE}/api/`);
  url.searchParams.set("q", termo);
  url.searchParams.set("limit", "7");
  if (perto) { url.searchParams.set("lat", String(perto.lat)); url.searchParams.set("lon", String(perto.lng)); }
  const r = await fetch(url, signal ? { signal } : undefined);
  if (!r.ok) return [];
  const j = (await r.json()) as { features?: PhotonFeature[] };
  const vistos = new Set<string>();
  return (j.features ?? []).map(paraLugar).filter((l) => {
    const k = `${l.nome}|${l.detalhe}`;
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
}

/** "Pinheiros, São Paulo" a partir da posição. */
export async function regiaoDe(lat: number, lng: number): Promise<string | null> {
  try {
    const r = await fetch(`${BASE}/reverse?lat=${lat}&lon=${lng}&limit=1`);
    if (!r.ok) return null;
    const j = (await r.json()) as { features?: PhotonFeature[] };
    const p = j.features?.[0]?.properties;
    if (!p) return null;
    const bairro = p.district ?? p.locality ?? (p.type === "district" ? p.name : undefined);
    const cidade = p.city ?? p.county;
    return [bairro, cidade].filter(Boolean).join(", ") || null;
  } catch {
    return null;
  }
}

/** Posição do aparelho (uma vez). */
export function posicaoAtual(precisa = false): Promise<{ lat: number; lng: number }> {
  return new Promise((ok, falha) => {
    if (!navigator.geolocation) { falha(new Error("Este aparelho não informa a localização.")); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => falha(new Error("Libere a localização do aparelho para continuar.")),
      { enableHighAccuracy: precisa, timeout: 12000, maximumAge: precisa ? 0 : 300000 },
    );
  });
}
