import { createFileRoute } from "@tanstack/react-router";

import { DashboardShell } from "@/components/DashboardShell";
import { ExplorePage } from "@/components/explore/ExplorePage";

/**
 * Área do cliente: Privora como classificado.
 * Grade de anúncios + mapa por proximidade. O contato é direto com a anunciante
 * (WhatsApp); não há chamado, proposta, chat nem pagamento pelo app.
 */
export const Route = createFileRoute("/cliente")({
  head: () => ({
    meta: [
      { title: "Explorar anúncios — Privora" },
      { name: "description", content: "Anúncios verificados perto de você, com avaliações de quem foi atendido." },
    ],
  }),
  component: () => <DashboardShell role="cliente"><ExplorePage /></DashboardShell>,
});
