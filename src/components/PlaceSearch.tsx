import { useEffect, useRef, useState } from "react";
import { Loader2, MapPin, Search, X } from "lucide-react";

import { type Lugar, buscarLugares } from "@/lib/geo";

/**
 * Campo de busca de lugar com sugestões, no estilo do Maps.
 * Digite cidade, bairro ou endereço e escolha na lista.
 */
export function PlaceSearch({
  placeholder = "Buscar cidade ou bairro",
  perto,
  autoFocus = false,
  onPick,
  onCancel,
}: {
  placeholder?: string;
  perto?: { lat: number; lng: number } | null;
  autoFocus?: boolean;
  onPick: (l: Lugar) => void;
  onCancel?: () => void;
}) {
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<Lugar[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [nada, setNada] = useState(false);
  const pertoRef = useRef(perto);
  pertoRef.current = perto;

  useEffect(() => {
    if (q.trim().length < 3) { setLista([]); setNada(false); return; }
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      setBuscando(true);
      try {
        const r = await buscarLugares(q, pertoRef.current, ctl.signal);
        setLista(r); setNada(r.length === 0);
      } catch {
        if (!ctl.signal.aborted) { setLista([]); setNada(true); }
      } finally {
        if (!ctl.signal.aborted) setBuscando(false);
      }
    }, 350);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q]);

  return (
    <div className="relative">
      <div className="flex h-11 items-center gap-2 rounded-xl border border-primary bg-card px-3">
        <Search className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={placeholder}
          autoFocus={autoFocus}
          aria-label={placeholder}
          className="h-full min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
        />
        {buscando && <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />}
        {onCancel && (
          <button type="button" aria-label="Cancelar busca" onClick={onCancel} className="flex size-9 shrink-0 items-center justify-center text-muted-foreground">
            <X className="size-4" />
          </button>
        )}
      </div>
      {(lista.length > 0 || nada) && (
        <ul className="absolute inset-x-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-xl border border-border bg-card shadow-2xl">
          {nada && <li className="px-3 py-3 text-sm text-muted-foreground">Nada encontrado. Tente outro nome.</li>}
          {lista.map((l) => (
            <li key={l.id}>
              <button
                type="button"
                onClick={() => { onPick(l); setQ(""); setLista([]); }}
                className="flex min-h-12 w-full items-start gap-2.5 px-3 py-2.5 text-left hover:bg-secondary"
              >
                <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{l.nome}</span>
                  <span className="block truncate text-xs text-muted-foreground">{l.detalhe}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
