"use client";

import { useRouter } from "next/navigation";
import { Loader2, ServerCrash } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  PARTY_DOWN_TITLE,
  SUPABASE_DOWN_TITLE,
  SUPABASE_PAUSING_DETAIL,
  SUPABASE_PAUSING_TITLE,
  SUPABASE_WAKING_DETAIL,
  SUPABASE_WAKING_TITLE,
  WakeProgress,
  useServiceStatus,
} from "@/components/ServiceStatus";
import type { RoomStatus } from "@/lib/party/usePartyRoom";

/**
 * Panel that appears when a room doesn't connect: finds out WHICH service is
 * down (game server or Supabase) instead of leaving the person staring at an endless
 * "conectando" screen.
 */
export function ConnectionProblem({
  roomLabel,
  status,
  backHref,
  backLabel,
}: {
  /** E.g.: "sala ABCD". */
  roomLabel: string;
  status: RoomStatus;
  backHref: string;
  backLabel: string;
}) {
  const router = useRouter();
  const { party, supabase, rechecking, wake } = useServiceStatus();
  const checking = party === "checking" || supabase === "checking";
  // Supabase down and the room server already asked for the paused project to come back: show the progress.
  const waking = !checking && party !== "down" && supabase === "down" && wake !== null && wake.phase !== "unavailable";

  let title: string;
  let detail: string;
  if (checking) {
    title = `Conectando à ${roomLabel}...`;
    detail = "Verificando os servidores.";
  } else if (party === "down") {
    title = PARTY_DOWN_TITLE;
    detail =
      process.env.NODE_ENV !== "production"
        ? "Não consegui falar com o servidor de jogo. Rode `npm run party:dev` no terminal. Esta tela conecta sozinha quando ele voltar."
        : "Não consegui falar com o servidor de jogo. Esta tela conecta sozinha quando ele voltar.";
  } else if (waking) {
    title = wake.phase === "waking" ? SUPABASE_WAKING_TITLE : SUPABASE_PAUSING_TITLE;
    detail = wake.phase === "waking" ? SUPABASE_WAKING_DETAIL : SUPABASE_PAUSING_DETAIL;
  } else if (supabase === "down") {
    title = SUPABASE_DOWN_TITLE;
    detail = "Sem o Supabase o servidor de jogo não consegue validar o seu login. Tente de novo em instantes.";
  } else if (status === "auth_unavailable") {
    title = "O servidor de jogo não consegue falar com o Supabase";
    detail =
      "O seu navegador alcança o Supabase, mas o servidor de jogo não. Confira o SUPABASE_URL dele (secret do Worker; em dev, o .dev.vars). Esta tela tenta de novo sozinha.";
  } else if (status === "unauthorized") {
    title = "O servidor de jogo não aceitou o seu login";
    detail = "A sessão pode ter vencido. Entre de novo para continuar.";
  } else {
    title = `Ainda conectando à ${roomLabel}...`;
    detail = "Os servidores respondem, mas a sala ainda não abriu. Tentando de novo.";
  }

  const failing = !waking && (party === "down" || supabase === "down" || status === "unauthorized" || status === "auth_unavailable");
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 text-center">
      {failing ? (
        <ServerCrash className="h-12 w-12 text-amber-400" />
      ) : (
        <Loader2 className={`h-10 w-10 animate-spin ${waking ? "text-amber-400" : "text-red-500"}`} />
      )}
      <div className="space-y-1">
        <p className="text-xl font-black text-white">{title}</p>
        <p className="max-w-sm text-sm text-zinc-400">{detail}</p>
      </div>
      {waking && (
        <div className="w-full max-w-xs">
          <WakeProgress since={wake.since} tone="zinc" />
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        {status === "unauthorized" ? (
          <Button onClick={() => router.push("/")}>Entrar de novo</Button>
        ) : (
          <Button onClick={() => window.location.reload()} disabled={rechecking}>
            Tentar de novo
          </Button>
        )}
        <Button variant="secondary" onClick={() => router.push(backHref)}>
          {backLabel}
        </Button>
      </div>
    </div>
  );
}
