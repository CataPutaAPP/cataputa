import { StepFlow, ChoiceCard, ChoiceChip, ReviewRow, type FlowStep } from "@/components/StepFlow";
import { useBackClose } from "@/lib/back";
import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect, useCallback, useRef } from "react";
import {
  Plus,
  X,
  Navigation,
  Radar,
  Eye,
  Check,
  XCircle,
  Loader2,
  Star,
  Home,
  Users,
  DollarSign,
  Clock,
  MapPin,
  Sparkles,
  Send,
  Car,
  MessageCircle,
  UserCircle, Heart, Building2,
} from "lucide-react";
import { toast } from "sonner";

import { DashboardShell } from "@/components/DashboardShell";
import { LeafletMap, type MapCoords, type MapMarker } from "@/components/LeafletMap";
import { MatchView, type ActiveService } from "@/components/MatchView";
import { PhotoManager } from "@/components/ProviderProfile";
import { ChatPanel, useUnreadChats } from "@/components/ChatPanel";
import { CheckoutSheet, type CheckoutItem } from "@/components/CheckoutSheet";
import { ProviderStats } from "@/components/ProviderStats";
import { ProviderVideoManager } from "@/components/ProviderVideo";
import { ProviderAboutEditor } from "@/components/ProviderAbout";
import { AdEditor } from "@/components/AdEditor";
import { HistorySheet } from "@/components/HistorySheet";
import { useMyPlan } from "@/lib/plans";
import { useFlags } from "@/lib/flags";
import { useRealtime } from "@/lib/realtime";
import { useServiceOptions } from "@/lib/options";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/lib/supabase";
import {
  type ServiceType,
  type LocalOption,
  serviceSubTypes,
  serviceFlags,
  genderOptions,
  radiusOptions,
  providerLocalOptions,
  getSubLabel,
  getLocalLabel,
  isCarro,
} from "@/lib/service-options";
import { brl } from "@/lib/fees";

export const Route = createFileRoute("/prestador")({
  head: () => ({
    meta: [
      { title: "Painel do prestador — Privora" },
      {
        name: "description",
        content: "Publique seu anúncio e receba contatos direto no WhatsApp.",
      },
    ],
  }),
  component: PrestadorDashboard,
});

/* ─── Types ─────────────────────────────────────────────────────────── */

interface NearbyRequest {
  id: string;
  client_id: string;
  service_type: ServiceType;
  sub_type: string;
  flags: string[];
  gender_pref: string[];
  local_option: LocalOption;
  lat: number;
  lng: number;
  status: string;
  created_at: string;
  distance_km: number;
}

interface MyProposal {
  id: string;
  request_id: string;
  price: number;
  client_price: number;
  status: string;
  created_at: string;
  message: string | null;
}

/* ─── Component ─────────────────────────────────────────────────────── */

function PrestadorDashboard() {
  return (
    <DashboardShell role="prestador">
      <PrestadorContent />
    </DashboardShell>
  );
}

function PrestadorContent() {
  const { user, updateLocation } = useAuth();
  const flags = useFlags();

  const [coords, setCoords] = useState<MapCoords | null>(null);
  // posição ao vivo para o sinal de "online" (vai para a tabela privada; o mapa só mostra a área aproximada)
  const coordsRef = useRef<MapCoords | null>(null);
  useEffect(() => { coordsRef.current = coords; }, [coords]);
  const [view, setView] = useState<"map" | "offer" | "details" | "match" | "perfil">("map");
  const [radius, setRadius] = useState(10);
  const [available, setAvailable] = useState(true);

  // "Online" fica salvo no banco e manda sinal de vida — e o que alimenta o
  // radar do cliente. Sem sinal por alguns minutos, o perfil sai do radar.
  //
  // CORRIGIDO: antes havia dois efeitos brigando. Um lia my_availability() e o
  // outro gravava set_availability() ja no mount com o valor inicial "true",
  // sobrescrevendo o que estava no banco antes mesmo da leitura voltar.
  // Agora a leitura acontece uma vez, a gravacao so acontece quando VOCE
  // alterna o botao, e o sinal de vida bate a cada 60s.
  const disponibilidadeLida = useRef(false);

  useEffect(() => {
    if (!user || disponibilidadeLida.current) return;
    disponibilidadeLida.current = true;
    supabase.rpc("my_availability").then(({ data, error }) => {
      if (error) { console.error("my_availability", error); return; }
      if (data != null) setAvailable(!!data);
    });
  }, [user]);

  // Alternar o botao: grava e confirma com o banco.
  const alternarDisponibilidade = useCallback(async (novo: boolean) => {
    setAvailable(novo);
    const c = coordsRef.current;
    supabase.rpc("ad_set_online", { p_online: novo, p_lat: c?.lat ?? null, p_lng: c?.lng ?? null }).then(() => undefined, () => undefined);
    const { error } = await supabase.rpc("set_availability", { p_available: novo });
    if (error) {
      console.error("set_availability", error);
      toast.error(`Nao consegui salvar: ${error.message}`);
      setAvailable(!novo); // volta o botao, para a tela nao mentir
      return;
    }
    toast.success(novo
      ? "Você está online e aparece no mapa dos clientes (área aproximada)."
      : "Você está offline. Seu anúncio continua na busca.");
  }, []);

  // Sinal de vida: 60s enquanto online. Tambem bate ao voltar para a aba,
  // porque o navegador congela timers em aba de fundo.
  useEffect(() => {
    if (!user || !available) return;
    const bater = () => {
      supabase.rpc("set_availability", { p_available: true });
      const c = coordsRef.current;
      supabase.rpc("ad_set_online", { p_online: true, p_lat: c?.lat ?? null, p_lng: c?.lng ?? null }).then(() => undefined, () => undefined);
    };
    bater();
    const beat = setInterval(bater, 60000);
    const aoVoltar = () => { if (document.visibilityState === "visible") bater(); };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => { clearInterval(beat); document.removeEventListener("visibilitychange", aoVoltar); };
  }, [user, available]);

  // Requests from clients
  const [requests, setRequests] = useState<NearbyRequest[]>([]);
  const [selectedRequest, setSelectedRequest] = useState<NearbyRequest | null>(null);
  const [loadingRequests, setLoadingRequests] = useState(false);

  // Proposal form
  const [proposalPrice, setProposalPrice] = useState("");
  const [proposalMessage, setProposalMessage] = useState("");
  const [proposalLocal, setProposalLocal] = useState<LocalOption>("local_atendente");
  const [sendingProposal, setSendingProposal] = useState(false);

  // My proposals
  const [myProposals, setMyProposals] = useState<MyProposal[]>([]);

  // Active service (post-accept)
  const [activeService, setActiveService] = useState<ActiveService | null>(null);

  // Offer form
  const [offerType, setOfferType] = useState<ServiceType | "">("");
  const [offerSubType, setOfferSubType] = useState("");
  const [offerFlags, setOfferFlags] = useState<string[]>([]);
  const [offerPrice, setOfferPrice] = useState("");
  const [offerLocal, setOfferLocal] = useState<LocalOption>("local_atendente");
  const [offerDesc, setOfferDesc] = useState("");
  const [submittingOffer, setSubmittingOffer] = useState(false);

  const [chatProposalId, setChatProposalId] = useState<string | null>(null);
  // não deixa propor "Parceiro" onde não existe nenhum cadastrado
  const [quartosPerto, setQuartosPerto] = useState<number | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const opcoes = useServiceOptions();
  const [offerAudience, setOfferAudience] = useState<string[]>([]);
  const [minhasOfertas, setMinhasOfertas] = useState<{ offer_id: string; service_type: string; sub_type: string; price: number; local_option: string; ativa: boolean }[]>([]);
  const [acaoOferta, setAcaoOferta] = useState<string | null>(null);

  const fetchMinhasOfertas = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase.rpc("my_offers");
    setMinhasOfertas((data as typeof minhasOfertas) ?? []);
  }, [user]);
  useEffect(() => { fetchMinhasOfertas(); }, [fetchMinhasOfertas]);

  async function retirarProposta(id: string) {
    if (!window.confirm("Retirar esta proposta? O cliente deixa de vê-la.")) return;
    const { error } = await supabase.rpc("withdraw_proposal", { p_proposal_id: id });
    if (error) return toast.error(error.message);
    toast.success("Proposta retirada.");
    fetchMyProposals();
  }

  async function pausarOferta(id: string, ativa: boolean) {
    setAcaoOferta(id);
    const { error } = await supabase.rpc("toggle_offer", { p_offer_id: id, p_active: !ativa });
    setAcaoOferta(null);
    if (error) return toast.error(error.message);
    toast.success(ativa ? "Oferta pausada." : "Oferta reativada.");
    fetchMinhasOfertas();
  }

  async function apagarOferta(id: string) {
    if (!window.confirm("Apagar esta oferta? Não dá para desfazer.")) return;
    setAcaoOferta(id);
    const { error } = await supabase.rpc("delete_offer", { p_offer_id: id });
    setAcaoOferta(null);
    if (error) return toast.error(error.message);
    toast.success("Oferta apagada.");
    fetchMinhasOfertas();
  }
  useEffect(() => {
    if (!coords) return;
    supabase.rpc("nearby_partner_rooms", { p_lat: coords.lat, p_lng: coords.lng, p_radius_km: radius })
      .then(({ data }) => setQuartosPerto(((data as unknown[]) ?? []).length));
  }, [coords, radius]);
  const [vips, setVips] = useState<Set<string>>(new Set());
  const [prioritarios, setPrioritarios] = useState<Set<string>>(new Set());
  const { plan: myPlan, refresh: refreshPlan } = useMyPlan();
  const [boostCheckout, setBoostCheckout] = useState<CheckoutItem | null>(null);
  const [boostProduct, setBoostProduct] = useState<{ code: string; name: string; price: number; duration_hours: number } | null>(null);
  useEffect(() => {
    supabase.from("billing_products").select("code, name, price, duration_hours").eq("code", "impulso_24h").eq("is_active", true).maybeSingle()
      .then(({ data }) => setBoostProduct(data as typeof boostProduct));
  }, []);
  const boostActive = !!myPlan?.boost_until && new Date(myPlan.boost_until).getTime() > Date.now();
  const { counts: unread } = useUnreadChats(user?.id);

  // Fotos do perfil: mínimo obrigatório para propor e ofertar
  const MIN_PHOTOS = 3;
  const [photoCount, setPhotoCount] = useState<number | null>(null);
  // CORRIGIDO: antes usava { count: "exact", head: true } e fazia
  // setPhotoCount(count ?? 0) sem olhar o erro. Qualquer falha momentanea
  // (renovacao de token, RLS piscando) virava "0 fotos" e ressuscitava o
  // aviso de "Perfil incompleto 0/3" mesmo com as fotos salvas.
  // Agora le as linhas de verdade e, em caso de erro, MANTEM o valor anterior.
  const fetchPhotoCount = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase.from("provider_photos")
      .select("id").eq("user_id", user.id);
    if (error) { console.error("provider_photos count", error); return; }
    setPhotoCount(data?.length ?? 0);
  }, [user]);
  useEffect(() => { fetchPhotoCount(); }, [fetchPhotoCount]);
  const needsPhotos = photoCount !== null && photoCount < MIN_PHOTOS;
  function requirePhotos(): boolean {
    if (!needsPhotos) return true;
    toast.error(`Complete seu perfil: mínimo de ${MIN_PHOTOS} fotos para publicar o anúncio.`);
    setView("perfil");
    return false;
  }


  // Proposta começa com o local que o cliente pediu; "no carro" é fixo
  useEffect(() => {
    if (!selectedRequest) return;
    setProposalLocal(isCarro(selectedRequest.sub_type) ? "carro" : selectedRequest.local_option);
  }, [selectedRequest]);
  useEffect(() => { if (isCarro(offerSubType)) setOfferLocal("carro"); else if (offerLocal === "carro") setOfferLocal("local_atendente"); }, [offerSubType]);

  const handleCoordsChange = useCallback((c: MapCoords) => {
    setCoords(c);
    if (user) updateLocation(c.lat, c.lng);
  }, [user, updateLocation]);

  // Fetch nearby requests
  const fetchRequests = useCallback(async () => {
    if (!coords) return;
    // chamados desligados no Admin: não busca nem mostra pedidos de clientes
    if (!flags.requests) { setRequests([]); setLoadingRequests(false); return; }
    setLoadingRequests(true);

    const { data, error } = await supabase.rpc("nearby_requests", {
      p_lat: coords.lat,
      p_lng: coords.lng,
      p_radius_km: radius,
    });

    if (!error && data) {
      setRequests(data as NearbyRequest[]);
    }
    setLoadingRequests(false);
  }, [coords, radius, flags.requests]);

  // Fetch my proposals
  const fetchMyProposals = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from("proposals")
      .select("*")
      .eq("provider_id", user.id)
      .in("status", ["pendente", "aceita"])
      .order("created_at", { ascending: false })
      .limit(10);

    if (!data) return;
    let lista = data as MyProposal[];
    // A proposta continua "aceita"/"pendente" no banco mesmo depois de o atendimento
    // terminar. Confere a situação do pedido e tira da tela o que já acabou.
    const ids = [...new Set(lista.map((p) => p.request_id))];
    if (ids.length > 0) {
      const { data: reqs } = await supabase.from("service_requests").select("id, status").in("id", ids);
      const situacao = new Map((reqs ?? []).map((r) => [r.id as string, r.status as string]));
      lista = lista.filter((p) => {
        const st = situacao.get(p.request_id);
        if (!st) return true; // pedido não visível: mantém como estava
        if (p.status === "aceita") return !["concluida", "cancelada"].includes(st);
        return ["aberta", "com_propostas"].includes(st);
      });
    }
    setMyProposals(lista);
  }, [user]);

  // Fetch active service (where I'm the accepted provider)
  const activeIdRef = useRef<string | null>(null);
  const fetchActiveService = useCallback(async () => {
    if (!user) return;
    try {
      // Se ja existe um atendimento aberto na tela, recarrega ELE pelo id —
      // sem filtro de status. Senao a conclusao some com o registro e a
      // avaliacao nunca chega a aparecer.
      const { data, error } = activeIdRef.current
        ? await supabase
            .from("service_requests")
            .select("*")
            .eq("id", activeIdRef.current)
            .maybeSingle()
        : await supabase
            .from("service_requests")
            .select("*")
            .eq("accepted_provider_id", user.id)
            .in("status", ["aceita", "a_caminho", "em_andamento"])
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
      if (error) { console.error("fetchActiveService", error); setActiveService(null); return; }
      if (data) {
        // Fetch proposal and client separately to avoid join issues
        const [{ data: prop }, { data: cli }] = await Promise.all([
          data.accepted_proposal_id
            ? supabase.from("proposals").select("price, client_price, message, local_option").eq("id", data.accepted_proposal_id).single()
            : Promise.resolve({ data: null }),
          supabase.from("profiles").select("full_name, avatar_url, gender, rating_avg, rating_count").eq("id", data.client_id).single(),
        ]);
        activeIdRef.current = data.id;
        setActiveService({
          ...data,
          proposal: prop ?? undefined,
          client: cli ?? undefined,
        } as ActiveService);
        setView("match");
      } else {
        activeIdRef.current = null;
        setActiveService(null);
      }
    } catch (e) {
      console.error("fetchActiveService catch", e);
      setActiveService(null);
    }
  }, [user]);

  useEffect(() => {
    if (!coords || !available) return;
    fetchRequests();
    fetchMyProposals();
    fetchActiveService();
  }, [coords, available, fetchRequests, fetchMyProposals, fetchActiveService]);

  // Tempo real: chamados novos na região e respostas às minhas propostas
  useRealtime(
    `prestador-${user?.id ?? "anon"}`,
    [
      { table: "service_requests" },
      { table: "proposals", filter: `provider_id=eq.${user?.id}` },
      // chamados de terceiros não chegam mais por tempo real (são privados);
      // o aviso de "novo chamado" chega, e é ele que atualiza a lista
      { table: "notifications", event: "INSERT", filter: `user_id=eq.${user?.id}` },
    ],
    () => { fetchRequests(); fetchMyProposals(); fetchActiveService(); },
    { enabled: !!user && !!coords && available, fallbackMs: 30000 },
  );

  // Reset offer form when type changes
  useEffect(() => { setOfferSubType(""); setOfferFlags([]); }, [offerType]);

  // Clientes VIP (plano Black) aparecem sinalizados na lista de chamados
  const clientKey = requests.map((r) => r.client_id).join(",");
  useEffect(() => {
    const ids = [...new Set(requests.map((r) => r.client_id))];
    if (!ids.length) { setVips(new Set()); return; }
    supabase.rpc("vip_clients", { p_ids: ids }).then(({ data }) => setVips(new Set((data as string[]) ?? [])));
    supabase.rpc("priority_clients", { p_ids: ids }).then(({ data }) => setPrioritarios(new Set((data as string[]) ?? [])));
  }, [clientKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Map markers from client requests
  // chamado de quem tem prioridade (Pass Black) aparece primeiro
  const requestsOrdenados = [...requests].sort((a, b) =>
    Number(prioritarios.has(b.client_id)) - Number(prioritarios.has(a.client_id)));

  // local da anunciante: L = ponto exato (só ela vê), ≈ = como o cliente vê
  const [meuLocal, setMeuLocal] = useState<{ f: [number, number] | null; a: [number, number] | null; ativo: boolean }>({ f: null, a: null, ativo: false });
  useEffect(() => {
    const aplicar = (m: { fixed_lat?: number | null; fixed_lng?: number | null; map_lat?: number | null; map_lng?: number | null; local_active?: boolean } | null) => {
      if (!m) return;
      setMeuLocal({
        f: m.fixed_lat != null && m.fixed_lng != null ? [m.fixed_lat, m.fixed_lng] : null,
        a: m.map_lat != null && m.map_lng != null ? [m.map_lat, m.map_lng] : null,
        ativo: !!m.local_active,
      });
    };
    supabase.rpc("ad_mine").then(({ data }) => aplicar(data as Parameters<typeof aplicar>[0]));
    const h = (e: Event) => aplicar((e as CustomEvent).detail);
    window.addEventListener("privora:meu-anuncio", h);
    return () => window.removeEventListener("privora:meu-anuncio", h);
  }, []);

  const mapMarkers: MapMarker[] = [
    ...(flags.requests ? requests.map((r) => ({
      id: r.id,
      lat: r.lat,
      lng: r.lng,
      color: r.service_type === "massagem" ? "#22c55e" : "#eab308",
      size: 20,
      onClick: () => { setSelectedRequest(r); setView("details"); },
    })) : []),
    ...(meuLocal.f ? [{ id: "meu-local", lat: meuLocal.f[0], lng: meuLocal.f[1], color: "#D8B890", size: 26, label: "L",
      onClick: () => toast("Seu local exato. Só você vê este ponto.") }] : []),
    ...(meuLocal.a && meuLocal.ativo ? [{ id: "meu-local-cliente", lat: meuLocal.a[0], lng: meuLocal.a[1], color: "#B17078", size: 26, label: "≈",
      onClick: () => toast("É aqui que o cliente vê você no mapa (área aproximada).") }] : []),
  ];

  function toggleFlag(val: string) {
    setOfferFlags((arr) =>
      arr.includes(val) ? arr.filter((v) => v !== val) : [...arr, val],
    );
  }

  // Send proposal for a client request
  async function handleSendProposal() {
    if (!selectedRequest || !user) return;
    const price = parseFloat(proposalPrice.replace(",", "."));
    if (!price || price <= 0) return toast.error("Informe um valor válido.");
    if (!requirePhotos()) return;
    // P4: Verificar lock
    const { data: locked } = await supabase.rpc("is_user_locked", { p_user_id: user.id });
    if (locked) return toast.error("Você já está em um atendimento ativo. Conclua antes de enviar propostas.");

    setSendingProposal(true);

    const { error } = await supabase.from("proposals").insert({
      request_id: selectedRequest.id,
      provider_id: user.id,
      price,
      local_option: proposalLocal,
      message: proposalMessage || null,
    });

    setSendingProposal(false);

    if (error) {
      if (error.code === "23505") {
        toast.error("Você já enviou uma proposta para esta solicitação.");
      } else {
        toast.error("Erro ao enviar proposta.");
        console.error(error);
      }
      return;
    }

    toast.success(`Proposta enviada! Você recebe ${brl(price)} integral, direto do cliente.`);
    setProposalPrice("");
    setProposalMessage("");
    setSelectedRequest(null);
    setView("map");
    fetchMyProposals();
  }

  // Create service offer
  async function handleCreateOffer() {
    if (!offerType || !offerSubType) return toast.error("Selecione tipo e subtipo.");
    const price = parseFloat(offerPrice.replace(",", "."));
    if (!price || price <= 0) return toast.error("Informe um valor válido.");
    if (!user || !coords) return;
    if (!requirePhotos()) return;
    // P4: Verificar lock
    const { data: locked } = await supabase.rpc("is_user_locked", { p_user_id: user.id });
    if (locked) return toast.error("Você já está em um atendimento ativo. Conclua antes de criar ofertas.");

    setSubmittingOffer(true);

    const { error } = await supabase.from("service_offers").insert({
      provider_id: user.id,
      service_type: offerType,
      sub_type: offerSubType,
      duration: opcoes.detalheDoTipo(offerType) === "duracao" ? offerSubType : null,
      audience: offerAudience.length ? offerAudience : null,
      flags: offerFlags,
      gender: user.gender ?? "mulheres",
      price,
      local_option: offerLocal,
      lat: coords.lat,
      lng: coords.lng,
      radius_km: radius,
      description: offerDesc || null,
    });

    setSubmittingOffer(false);

    if (error) {
      console.error("service_offers insert", error);
      toast.error(`Nao publicou: ${error.message}`);
      return;
    }

    toast.success(`Oferta publicada! Você recebe ${brl(price)} integral por atendimento.`);
    setOfferType("");
    setOfferSubType("");
    setOfferFlags([]);
    setOfferAudience([]);
    setOfferPrice("");
    setOfferDesc("");
    setView("map");
  }

  const providerNet = (val: string) => {
    const n = parseFloat(val.replace(",", "."));
    return isNaN(n) || n <= 0 ? null : n.toFixed(2);
  };

  // "Voltar" do aparelho fecha oferta / detalhes / perfil e volta ao mapa
  // Toque num aviso do sino: abre o atendimento (e a avaliação, se já concluiu) ou o histórico
  useEffect(() => {
    const abrir = (e: Event) => {
      const { requestId, type } = (e as CustomEvent<{ requestId: string | null; type: string }>).detail;
      if (requestId) { activeIdRef.current = requestId; fetchActiveService(); }
      else if (type === "servico_concluido" || type === "avaliacao_recebida" || type === "servico_cancelado") setShowHistory(true);
      else fetchActiveService();
    };
    window.addEventListener("privora:aviso", abrir);
    return () => window.removeEventListener("privora:aviso", abrir);
  }, [fetchActiveService]);

  useBackClose(view !== "map" && view !== "match", () => {
    if (view === "perfil") fetchPhotoCount();
    setSelectedRequest(null);
    setView("map");
  });

  return (
    <main className="relative min-h-dvh">
      <div style={{ position: "fixed", inset: 0, zIndex: 0 }}>
        <LeafletMap onCoordsChange={handleCoordsChange} markers={mapMarkers} radiusKm={radius} />
      </div>

      {/* ── Top controls ───────────────────────────────────────── */}
      <div className="fixed inset-x-0 top-header z-20 flex items-center gap-2 overflow-x-auto whitespace-nowrap px-4 py-3 [scrollbar-width:none] *:shrink-0">
        {/* Availability toggle */}
        <div className="flex items-center gap-2 rounded-full border border-border bg-background/80 px-3 py-1.5 backdrop-blur-md">
          <div className={`size-2 rounded-full ${available ? "bg-green-500" : "bg-red-500"}`} />
          <span className="text-xs font-medium">{available ? "Online" : "Offline"}</span>
          <Switch checked={available} onCheckedChange={alternarDisponibilidade} className="scale-75" />
        </div>

        {/* Meu perfil */}
        <button onClick={() => setView("perfil")}
          className={`relative flex items-center gap-1.5 rounded-full border bg-background/80 px-3 py-1.5 text-xs font-medium backdrop-blur-md ${needsPhotos ? "border-yellow-500/60 text-yellow-400" : "border-border"}`}>
          <UserCircle className="size-4" /> Meu anúncio
          {needsPhotos && <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-yellow-500" />}
        </button>

        {/* Radius */}
        <div className="flex items-center gap-1 rounded-full border border-border bg-background/80 px-3 py-1.5 backdrop-blur-md">
          <Radar className="size-3.5 text-primary" />
          {radiusOptions.map((r) => (
            <button key={r.value} onClick={() => setRadius(r.value)} className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${radius === r.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
              {r.label}
            </button>
          ))}
        </div>

        {coords && (
          <button onClick={() => window.dispatchEvent(new CustomEvent("map:center"))} className="flex size-9 items-center justify-center rounded-full border border-border bg-background/80 backdrop-blur-md hover:bg-secondary">
            <Navigation className="size-4 text-primary" />
          </button>
        )}
      </div>

      {/* ── Request count badge ────────────────────────────────── */}
      {view === "map" && available && flags.requests && (
        <div className={`fixed left-4 z-20 ${needsPhotos ? "top-[calc(var(--header-h)+8.5rem)]" : "top-[calc(var(--header-h)+4.25rem)]"}`}>
          <Badge variant="secondary" className="backdrop-blur-md">
            {loadingRequests ? <Loader2 className="mr-1 size-3 animate-spin" /> : <MapPin className="mr-1 size-3" />}
            {requests.length} solicitações no raio
          </Badge>
        </div>
      )}

      {/* ── Active service card (floating) ─────────────────────── */}
      {view === "map" && activeService && ["aceita", "a_caminho", "em_andamento"].includes(activeService.status) && (
        <button onClick={() => setView("match")}
          className="fixed app-dock z-20 rounded-xl border border-primary/40 bg-card/90 p-4 text-left backdrop-blur-sm animate-pulse">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="size-5 text-primary" />
              <p className="text-sm font-semibold">Serviço ativo</p>
            </div>
            <Badge variant="secondary" className="bg-green-500/20 text-green-400 text-[10px]">
              {activeService.status === "aceita" ? "Aceito" : activeService.status === "a_caminho" ? "A caminho" : "Em andamento"}
            </Badge>
          </div>
          <p className="mt-1.5 text-xs font-medium text-primary">Toque para acompanhar →</p>
        </button>
      )}

      {/* ── Floating cards: proposals OU requests (sem sobreposição) ── */}
      {view === "map" && flags.requests && !activeService && !selectedRequest && (
        <div className="fixed app-dock z-20 max-h-48 space-y-2 overflow-y-auto">
          {/* Propostas pendentes/aceitas primeiro */}
          {myProposals.map((p) => {
            const isAccepted = p.status === "aceita";
            return (
              <div key={p.id} onClick={isAccepted ? () => fetchActiveService() : undefined}
                className={`rounded-xl border bg-card/90 p-3 backdrop-blur-sm ${isAccepted ? "border-green-500/40 cursor-pointer" : "border-border"}`}>
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold">Proposta R$ {Number(p.price).toFixed(2)}</p>
                  <Badge variant="secondary" className={`text-[10px] ${isAccepted ? "bg-green-500/20 text-green-400" : ""}`}>
                    {p.status === "pendente" ? "Aguardando cliente" : isAccepted ? "Aceita! Toque →" : p.status}
                  </Badge>
                </div>
                <div className="mt-1 flex items-center justify-between">
                  <p className="text-xs text-muted-foreground">Você recebe {brl(p.price)} integral</p>
                  {p.status === "pendente" && (
                    <button onClick={(e) => { e.stopPropagation(); retirarProposta(p.id); }}
                      className="rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground hover:border-destructive hover:text-destructive">
                      Retirar
                    </button>
                  )}
                  <button onClick={(e) => { e.stopPropagation(); setChatProposalId(p.id); }}
                    className="flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[11px] font-medium hover:bg-secondary">
                    <MessageCircle className="size-3.5" /> Chat
                    {unread[p.id] ? <span className="rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground">{unread[p.id]}</span> : null}
                  </button>
                </div>
              </div>
            );
          })}
          {/* Solicitações disponíveis (só se não tem propostas) */}
          {myProposals.length === 0 && requests.slice(0, 5).map((r) => (
            <button key={r.id} onClick={() => { setSelectedRequest(r); setView("details"); }}
              className="w-full rounded-xl border border-border bg-card/90 p-3 text-left backdrop-blur-sm transition-all hover:bg-card active:scale-[0.98]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold">{getSubLabel(r.service_type, r.sub_type)}</p>
                  <Badge variant="secondary" className="text-[10px]">{r.service_type === "massagem" ? "Massagem" : "Acompanhante"}</Badge>
                </div>
                <span className="text-xs text-muted-foreground">{r.distance_km} km</span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {vips.has(r.client_id) && <span className="mr-1 rounded-full bg-yellow-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-yellow-400">★ VIP</span>}
                {r.gender_pref.join(", ")} · {getLocalLabel(isCarro(r.sub_type) ? "carro" : r.local_option, "prestador")}
              </p>
              <p className="mt-1 text-xs font-medium text-primary">Toque para enviar proposta →</p>
            </button>
          ))}
        </div>
      )}

      {/* ── Match / Service view ───────────────────────────── */}
      {view === "match" && activeService && user && (
        <MatchView
          service={activeService}
          role="prestador"
          userId={user.id}
          onClose={() => { activeIdRef.current = null; setView("map"); setActiveService(null); }}
          onRefresh={fetchActiveService}
        />
      )}

      {/* ── Request detail + proposal form ─────────────────────── */}
      {view === "details" && selectedRequest && (
        <div className="fixed app-sheet z-40 overflow-y-auto rounded-t-3xl border-t border-border bg-card p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl lg:rounded-none lg:border-r lg:border-t-0">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold">Solicitação de cliente</h2>
            <Button variant="ghost" size="icon" onClick={() => { setView("map"); setSelectedRequest(null); }}>
              <X className="size-5" />
            </Button>
          </div>

          {/* Request details */}
          <div className="space-y-3 rounded-xl border border-border bg-secondary/30 p-4">
            <div className="flex items-center justify-between">
              <Badge>{selectedRequest.service_type === "massagem" ? "Massagem" : "Acompanhante"}</Badge>
              <span className="text-xs text-muted-foreground">{selectedRequest.distance_km} km</span>
            </div>
            <p className="font-semibold">{getSubLabel(selectedRequest.service_type, selectedRequest.sub_type)}</p>

            {selectedRequest.flags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedRequest.flags.map((f) => (
                  <span key={f} className="rounded-full bg-secondary px-2.5 py-1 text-[10px] font-medium text-muted-foreground">
                    {serviceFlags.find((x) => x.value === f)?.label ?? f}
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
              <span>Gênero: {selectedRequest.gender_pref.join(", ")}</span>
              <span>Local pedido: {getLocalLabel(isCarro(selectedRequest.sub_type) ? "carro" : selectedRequest.local_option, "prestador")}</span>
            </div>
            <p className="text-xs text-muted-foreground">
              <Clock className="mr-1 inline size-3" />
              {new Date(selectedRequest.created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}
            </p>
          </div>

          {/* Proposal form */}
          <div className="mt-5 space-y-4">
            <h3 className="text-sm font-semibold">Enviar proposta</h3>

            <div className="space-y-1.5">
              <Label>Seu valor (R$)</Label>
              <Input
                value={proposalPrice}
                onChange={(e) => setProposalPrice(e.target.value)}
                placeholder="300,00"
                inputMode="decimal"
              />
              {providerNet(proposalPrice) && (
                <p className="text-xs text-muted-foreground">
                  Você recebe: <span className="font-semibold text-green-400">R$ {providerNet(proposalPrice)}</span>
                  <span className="ml-1">(valor integral, pago direto pelo cliente — sem comissão)</span>
                </p>
              )}
              <p className="text-[11px] text-muted-foreground">
                Inclua deslocamento e todos os custos — você recebe só o valor combinado, nada por fora.
                {proposalLocal === "parceiro" && " O quarto do parceiro é pago pelo cliente, no local."}
              </p>
            </div>

            <div className="space-y-1.5">
              <Label>Local do atendimento</Label>
              {isCarro(selectedRequest.sub_type) ? (
                <div className="flex items-center gap-2 rounded-xl border border-primary bg-primary/10 p-3 text-xs text-primary">
                  <Car className="size-4" /> No carro — o ponto de encontro é a sua localização
                </div>
              ) : (
                <div className="flex gap-2">
                  {providerLocalOptions.map((opt) => {
                    const semParceiro = opt.value === "parceiro" && quartosPerto === 0;
                    return (
                      <button
                        key={opt.value}
                        disabled={semParceiro}
                        title={semParceiro ? `Nenhum parceiro em ${radius} km` : undefined}
                        onClick={() => setProposalLocal(opt.value)}
                        className={`flex-1 rounded-xl border p-2.5 text-center text-xs font-medium transition-all ${
                          semParceiro ? "cursor-not-allowed border-border opacity-40"
                            : proposalLocal === opt.value
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border text-muted-foreground hover:bg-secondary"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Mensagem (opcional)</Label>
              <Textarea
                rows={2}
                value={proposalMessage}
                onChange={(e) => setProposalMessage(e.target.value)}
                placeholder="Estou a 5 min, posso atender agora..."
              />
            </div>

            <Button className="h-12 w-full" disabled={sendingProposal} onClick={handleSendProposal}>
              {sendingProposal ? <Loader2 className="mr-2 size-5 animate-spin" /> : <Send className="mr-2 size-5" />}
              {sendingProposal ? "Enviando..." : "Enviar proposta"}
            </Button>
          </div>
        </div>
      )}

      {/* ── Aviso de perfil incompleto ─────────────────────────── */}
      {view === "map" && needsPhotos && (
        <button onClick={() => setView("perfil")}
          className="fixed inset-x-4 top-[calc(var(--header-h)+4rem)] lg:right-auto lg:w-[26rem] z-20 rounded-xl border border-yellow-500/40 bg-card/95 p-3 text-left text-xs backdrop-blur">
          <span className="font-semibold text-yellow-400">Perfil incompleto:</span>{" "}
          {`adicione pelo menos ${MIN_PHOTOS} fotos (${photoCount}/${MIN_PHOTOS}) para publicar seu anúncio. Toque aqui →`}
        </button>
      )}

      {/* ── Meu perfil (fotos) ─────────────────────────────────── */}
      {view === "perfil" && user && (
        <div className="fixed app-sheet z-40 overflow-y-auto rounded-t-3xl border-t border-border bg-card p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl lg:rounded-none lg:border-r lg:border-t-0">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold">Meu anúncio</h2>
              <p className="text-xs text-muted-foreground">Tudo o que o cliente vê antes de te chamar no WhatsApp.</p>
            </div>
            <Button variant="ghost" size="icon" onClick={() => { fetchPhotoCount(); setView("map"); }}><X className="size-5" /></Button>
          </div>
          <div className={`mb-4 rounded-xl border p-3 text-xs ${needsPhotos ? "border-yellow-500/40 bg-yellow-500/5 text-yellow-300" : "border-green-500/30 bg-green-500/5 text-green-400"}`}>
            {needsPhotos
              ? `Mínimo obrigatório: ${MIN_PHOTOS} fotos (você tem ${photoCount}).`
              : "Fotos ok. Preencha o anúncio abaixo e publique."}
          </div>

          {/* 1º fotos (obrigatórias), 2º o anúncio com o botão Publicar, 3º Sobre mim e vídeo */}
          <PhotoManager userId={user.id} onDone={fetchPhotoCount} />

          <div className="mb-5 mt-5">
            <AdEditor coords={coords} onSaved={() => { fetchPhotoCount(); setView("map"); }} />
          </div>

          {flags.requests && (
            <>
              <Button variant="secondary" className="mb-4 w-full" onClick={() => setShowHistory(true)}>
                Histórico de atendimentos
              </Button>
              <div className="mb-5">
                <ProviderStats />
              </div>
            </>
          )}

          {flags.requests && minhasOfertas.length > 0 && (
            <div className="mb-5 rounded-2xl border border-border bg-card p-4">
              <p className="mb-2 font-semibold">Minhas ofertas publicadas</p>
              <div className="space-y-2">
                {minhasOfertas.map((o) => (
                  <div key={o.offer_id} className={`flex items-center gap-2 rounded-xl border border-border p-2.5 ${o.ativa ? "" : "opacity-50"}`}>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {getSubLabel(o.service_type as ServiceType, o.sub_type)} · {brl(o.price)}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {getLocalLabel(o.local_option, "prestador")} · {o.ativa ? "no ar" : "pausada"}
                      </p>
                    </div>
                    <Button size="sm" variant="secondary" className="h-8 px-2 text-xs" disabled={acaoOferta === o.offer_id}
                      onClick={() => pausarOferta(o.offer_id, o.ativa)}>
                      {o.ativa ? "Pausar" : "Reativar"}
                    </Button>
                    <Button size="sm" variant="ghost" className="h-8 px-2 text-xs text-destructive" disabled={acaoOferta === o.offer_id}
                      onClick={() => apagarOferta(o.offer_id)}>
                      Apagar
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mt-5">
            <ProviderAboutEditor userId={user.id} />
          </div>

          <div className="mt-5">
            <ProviderVideoManager userId={user.id} />
          </div>

          {boostProduct && (
            <div className="mt-5 rounded-2xl border border-primary/30 bg-primary/5 p-4">
              <p className="font-semibold">⚡ {boostProduct.name}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Seu anúncio aparece em destaque no topo da busca por {boostProduct.duration_hours}h.</p>
              {boostActive && (
                <p className="mt-2 text-xs font-medium text-green-400">
                  Ativo até {new Date(myPlan!.boost_until!).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                </p>
              )}
              <Button className="mt-3 h-10 w-full" disabled={!myPlan?.can_buy}
                onClick={() => setBoostCheckout({ type: "impulso", code: boostProduct.code, name: boostProduct.name, price: Number(boostProduct.price) })}>
                {!myPlan?.can_buy ? "Disponível em breve" : `${boostActive ? "Somar mais " + boostProduct.duration_hours + "h" : "Impulsionar"} · ${brl(boostProduct.price)}`}
              </Button>
            </div>
          )}
          <Button className="mt-5 h-12 w-full" onClick={() => { fetchPhotoCount(); setView("map"); }}>Concluir</Button>
        </div>
      )}

      {showHistory && <HistorySheet onClose={() => setShowHistory(false)} />}

      {chatProposalId && <ChatPanel proposalId={chatProposalId} onClose={() => setChatProposalId(null)} />}
      {boostCheckout && (
        <CheckoutSheet item={boostCheckout} cardBlocked={!!myPlan?.card_blocked} isAdmin={!!myPlan?.is_admin}
          onClose={() => setBoostCheckout(null)} onPaid={() => refreshPlan()} />
      )}

      {/* ── FAB ─────────────────────────────────────────────────── */}
      {view === "map" && !selectedRequest && (
        flags.requests ? (
          <Button size="lg" onClick={() => setView("offer")} className="fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-1/2 z-30 h-14 -translate-x-1/2 rounded-full px-7 text-base shadow-glow">
            <Plus className="mr-1 size-5" /> Ofertar Serviço
          </Button>
        ) : (
          <Button size="lg" onClick={() => setView("perfil")} className="fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-1/2 z-30 h-14 -translate-x-1/2 rounded-full px-7 text-base shadow-glow">
            <UserCircle className="mr-1 size-5" /> Meu anúncio
          </Button>
        )
      )}

      {/* ── Offer bottom sheet ─────────────────────────────────── */}
      {view === "offer" && (() => {
        const detalhe = offerType ? opcoes.detalheDoTipo(offerType) : "nenhum";
        const rot = (v: string) => opcoes.tipos.find((t) => t.value === v)?.label || opcoes.rotulo(v) || v;
        const locais = providerLocalOptions.filter((opt) => !(opt.value === "parceiro" && quartosPerto === 0));
        const localTexto = isCarro(offerSubType) ? "No carro" : (providerLocalOptions.find((o) => o.value === offerLocal)?.label ?? "");
        const valor = parseFloat(String(offerPrice).replace(",", "."));
        const passos: FlowStep[] = [
          {
            key: "tipo", titulo: "O que você vai oferecer?", dica: "Sua oferta aparece no mapa para clientes próximos.",
            pronto: !!offerType, resumo: offerType ? rot(offerType) : null,
            conteudo: (avancar) => (
              <div className="grid gap-3">
                {opcoes.tipos.map((t) => (
                  <ChoiceCard key={t.value} icon={t.value === "massagem" ? Sparkles : Heart} titulo={t.label}
                    desc={t.value === "massagem" ? "Você escolhe a técnica na próxima etapa" : "Você escolhe a duração na próxima etapa"}
                    ativo={offerType === t.value}
                    onClick={() => { setOfferType(t.value as ServiceType); setOfferSubType(""); avancar(); }} />
                ))}
              </div>
            ),
          },
          ...(offerType && detalhe !== "nenhum" ? [{
            key: "detalhe", titulo: detalhe === "estilo" ? "Qual técnica?" : "Qual a duração?", dica: "Uma oferta por opção. Você pode publicar várias.",
            pronto: !!offerSubType, resumo: offerSubType ? getSubLabel(offerType, offerSubType) : null,
            conteudo: (avancar: () => void) => (
              <div className="flex flex-wrap gap-2">
                {(detalhe === "estilo" ? opcoes.estilos : opcoes.duracoes(offerType)).map((o) => (
                  <ChoiceChip key={o.value} ativo={offerSubType === o.value} onClick={() => { setOfferSubType(o.value); avancar(); }}>{o.label}</ChoiceChip>
                ))}
              </div>
            ),
          } as FlowStep] : []),
          ...(offerType && opcoes.publicos.length > 0 ? [{
            key: "publico", titulo: "Quem você atende?", dica: "Opcional. Sem marcar nada, a oferta aparece para todos.",
            pronto: true, resumo: offerAudience.length ? offerAudience.map(rot).join(", ") : "Todos os públicos",
            conteudo: () => (
              <div className="flex flex-wrap gap-2">
                {opcoes.publicos.map((pb) => (
                  <ChoiceChip key={pb.value} ativo={offerAudience.includes(pb.value)}
                    onClick={() => setOfferAudience((v) => v.includes(pb.value) ? v.filter((x) => x !== pb.value) : [...v, pb.value])}>{pb.label}</ChoiceChip>
                ))}
              </div>
            ),
          } as FlowStep] : []),
          ...(offerType && offerType !== "massagem" ? [{
            key: "servicos", titulo: "O que está incluído?", dica: "Marque o que você oferece. O cliente filtra por isso.",
            pronto: true, resumo: offerFlags.length ? `${offerFlags.length} serviço(s)` : null,
            conteudo: () => (
              <div className="flex flex-wrap gap-2">
                {opcoes.praticas.map((f) => (
                  <ChoiceChip key={f.value} ativo={offerFlags.includes(f.value)} onClick={() => toggleFlag(f.value)}>{f.label}</ChoiceChip>
                ))}
              </div>
            ),
          } as FlowStep] : []),
          {
            key: "local", titulo: "Onde você atende?", dica: isCarro(offerSubType) ? undefined : "No mapa aparece só uma posição aproximada, nunca o ponto exato.",
            pronto: true, resumo: localTexto || null,
            conteudo: (avancar) => isCarro(offerSubType) ? (
              <ChoiceCard icon={Car} titulo="No carro" desc="O ponto de encontro é a sua localização." ativo onClick={() => {}} />
            ) : (
              <div className="grid gap-3">
                {locais.map((opt) => (
                  <ChoiceCard key={opt.value} icon={opt.value === "parceiro" ? Building2 : opt.value === "local_atendente" ? Home : MapPin}
                    titulo={opt.label}
                    desc={opt.value === "parceiro" ? "O cliente reserva um quarto de parceiro e paga no local" : opt.value === "local_atendente" ? "O cliente vai até você" : "Você se desloca; inclua o deslocamento no valor"}
                    ativo={offerLocal === opt.value} onClick={() => { setOfferLocal(opt.value); avancar(); }} />
                ))}
              </div>
            ),
          },
          {
            key: "valor", titulo: "Qual o seu valor?", dica: "Valor total do atendimento, sem nada por fora.",
            pronto: valor > 0, resumo: valor > 0 ? brl(valor) : null,
            conteudo: () => (
              <div className="space-y-5">
                <div className="rounded-2xl border border-border bg-background/40 p-5 text-center">
                  <div className="flex items-baseline justify-center gap-2">
                    <span className="text-xl font-semibold text-muted-foreground">R$</span>
                    <input value={offerPrice} onChange={(e) => setOfferPrice(e.target.value.replace(/[^0-9.,]/g, ""))}
                      placeholder="250" inputMode="decimal" aria-label="Seu valor em reais" data-grande
                      className="w-40 bg-transparent text-center font-display text-5xl font-bold text-primary outline-none placeholder:text-muted-foreground/30" />
                  </div>
                  <p className="mt-3 text-xs text-muted-foreground">
                    {valor > 0
                      ? <>Você recebe <span className="font-semibold text-green-400">{brl(valor)}</span> — valor integral, sem comissão.</>
                      : "Você recebe o valor integral, sem comissão."}
                  </p>
                </div>
                <div>
                  <p className="mb-2 text-sm font-semibold">Descrição <span className="font-normal text-muted-foreground">(opcional)</span></p>
                  <Textarea rows={3} value={offerDesc} onChange={(e) => setOfferDesc(e.target.value)}
                    placeholder="Atendo em apartamento próprio, sigilo total..." />
                  <p className="mt-1.5 text-[11px] text-muted-foreground">Telefone, redes sociais e links são ocultados automaticamente.</p>
                </div>
              </div>
            ),
          },
          {
            key: "revisao", titulo: "Pronto para publicar?", dica: "A oferta fica no ar por 4 horas e você pode pausar quando quiser.",
            pronto: valor > 0 && !!offerSubType,
            conteudo: () => (
              <div className="space-y-4">
                <div className="rounded-2xl border border-primary/30 bg-primary/5 p-5 text-center">
                  <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Sua oferta</p>
                  <p className="mt-1 font-display text-4xl font-bold text-primary">{valor > 0 ? brl(valor) : "—"}</p>
                  <p className="mt-1 text-sm">{offerType ? rot(offerType) : ""}{offerSubType && offerType ? ` · ${getSubLabel(offerType, offerSubType)}` : ""}</p>
                </div>
                <div className="divide-y divide-border rounded-2xl border border-border bg-background/40 px-4">
                  <ReviewRow rotulo="Local" valor={localTexto} />
                  <ReviewRow rotulo="Público" valor={offerAudience.length ? offerAudience.map(rot).join(", ") : "Todos"} />
                  {offerType && offerType !== "massagem" && <ReviewRow rotulo="Incluído" valor={offerFlags.length ? offerFlags.map(rot).join(", ") : "Não informado"} />}
                  <ReviewRow rotulo="Alcance" valor={`${radius} km`} />
                  {offerDesc && <ReviewRow rotulo="Descrição" valor={offerDesc} />}
                </div>
              </div>
            ),
          },
        ];
        return (
          <StepFlow titulo="Ofertar serviço" passos={passos} onClose={() => setView("map")}
            finalLabel="Publicar oferta" finalIcon={Sparkles} enviando={submittingOffer} onEnviar={handleCreateOffer} />
        );
      })()}
    </main>
  );
}

/* ─── UI helpers ────────────────────────────────────────────────────── */

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-2"><p className="text-sm font-semibold">{label}</p>{children}</div>;
}

function Chip({ active, onClick, children, className = "" }: { active: boolean; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button onClick={onClick} className={`flex-1 rounded-xl border py-2.5 text-sm font-medium transition-all ${active ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-secondary"} ${className}`}>
      {children}
    </button>
  );
}

function Pill({ active, onClick, children, showCheck = false, small = false }: { active: boolean; onClick: () => void; children: React.ReactNode; showCheck?: boolean; small?: boolean }) {
  return (
    <button onClick={onClick} className={`flex items-center gap-1.5 rounded-full border font-medium transition-all ${small ? "px-3 py-1.5 text-xs" : "px-4 py-2 text-sm"} ${active ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-secondary"}`}>
      {showCheck && active && <Check className={small ? "size-3" : "size-3.5"} />}
      {children}
    </button>
  );
}
