import { BadgeCheck, Camera, Star } from "lucide-react";
import { SecureImg } from "@/lib/media";
import { type AdCardData, anuncioParado, atendeAgora, atualizadoTexto, rotuloOferta, tempoNoAr } from "@/lib/ads";

/**
 * Card da grade. Tudo o que pesa na decisão fica visível sem abrir o anúncio:
 * o que ela oferece, nota com número de avaliações, quando atualizou e há
 * quanto tempo está no ar, e se trocou de telefone.
 */
export function AdCard({ ad, destaque = false, onOpen }: { ad: AdCardData; destaque?: boolean; onOpen: () => void }) {
  const parado = anuncioParado(ad);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`group flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card text-left transition-transform active:scale-[0.98] ${destaque ? "border-primary" : "border-border"} ${parado ? "opacity-70" : ""}`}
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-secondary">
        {ad.cover_url ? (
          <SecureImg src={ad.cover_url} alt={`Foto de ${ad.name}`} loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
        ) : (
          <div className="flex size-full items-center justify-center"><Camera className="size-10 text-muted-foreground/40" /></div>
        )}
        <div className="absolute inset-x-2 top-2 flex items-start justify-between gap-1">
          {destaque ? (
            <span className="rounded-lg bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground">Destaque</span>
          ) : ad.online ? (
            <span className="flex items-center gap-1 rounded-lg bg-background/85 px-2 py-0.5 text-[11px] font-bold text-green-400 backdrop-blur-sm">
              <span className="size-1.5 rounded-full bg-green-400" />Online
            </span>
          ) : atendeAgora(ad.schedule) ? (
            <span className="rounded-lg bg-background/85 px-2 py-0.5 text-[11px] font-bold text-primary backdrop-blur-sm">Atende agora</span>
          ) : <span />}
          {ad.verified && (
            <span role="img" aria-label="Perfil verificado" className="flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <BadgeCheck className="size-4" aria-hidden="true" />
            </span>
          )}
        </div>
        <div className="absolute inset-x-2 bottom-2 flex flex-wrap items-end gap-1">
          <span className="rounded-lg bg-background/85 px-2 py-0.5 text-[11px] font-semibold backdrop-blur-sm">
            {rotuloOferta(ad.category, ad.massage_type)}
          </span>
          {ad.local_active && (
            <span className="rounded-lg bg-background/85 px-1.5 py-0.5 text-[10px] font-semibold backdrop-blur-sm">Com local</span>
          )}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1 p-2.5">
        <p className="truncate text-[15px] font-bold">
          {ad.name}{ad.age ? `, ${ad.age}` : ""}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {ad.area ? `${ad.area} · ` : ""}≈ {ad.distance_km.toLocaleString("pt-BR")} km
        </p>
        {ad.rating_count > 0 ? (
          <p className="flex items-center gap-1 whitespace-nowrap text-xs font-bold text-primary">
            <Star className="size-3 shrink-0 fill-current" aria-hidden="true" />
            {ad.rating_avg.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
            <span className="truncate font-medium text-muted-foreground">({ad.rating_count} {ad.rating_count === 1 ? "avaliação" : "avaliações"})</span>
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">Sem avaliações</p>
        )}
        <div className="mt-auto space-y-0.5 border-t border-border pt-1.5 text-[11px] leading-tight text-muted-foreground">
          <p className={`truncate ${parado ? "font-semibold text-yellow-500" : ""}`}>
            {parado ? "Sem atualização recente" : `Atualizado ${atualizadoTexto(ad.confirmed_at ?? ad.published_at)}`}
          </p>
          <p className="truncate">No ar {tempoNoAr(ad.published_at)}</p>
          <p className={`truncate ${ad.phone_changes > 0 ? "font-semibold text-yellow-500" : ""}`}>
            {ad.phone_changes === 0 ? "Mesmo telefone" : `Trocou de telefone ${ad.phone_changes}x`}
          </p>
        </div>
      </div>
    </button>
  );
}
