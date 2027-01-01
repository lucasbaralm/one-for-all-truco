import { routePartykitRequest } from "partyserver";
import AdedonhaRoom from "../party/adedonha";
import BotaoRoom from "../party/botao";
import CaraRoom from "../party/cara";
import ConchavoRoom from "../party/conchavo";
import DamasRoom from "../party/damas";
import DobbleRoom from "../party/dobble";
import DominoRoom from "../party/domino";
import FodinhaRoom from "../party/server";
import ForcaRoom from "../party/forca";
import LudoRoom from "../party/ludo";
import MemoriaRoom from "../party/memoria";
import MimicaRoom from "../party/mimica";
import MinasRoom from "../party/minas";
import MinigolfeRoom from "../party/minigolfe";
import { BancoRoom, MonopolyRoom } from "../party/monopoly";
import RabiscoRoom from "../party/rabisco";
import SinucaRoom from "../party/sinuca";
import TriviaRoom from "../party/trivia";
import UnoRoom from "../party/uno";
import VinteumRoom from "../party/vinteum";
import { keepSupabaseAwake } from "../party/keepalive";
import { handleWakeRequest, wakeSupabase } from "../party/supabaseWake";
import { handleRoomsRequest } from "../party/directory";
import { partyServer } from "./adapter";
import { Directory, directoryOf } from "./directory";

// Entry point of the Worker that hosts ALL the room servers (one Durable Object per game; each room is
// an instance, named by the code in the URL). The classes exported here are the ones
// wrangler.jsonc binds to the bindings: the binding name is the URL segment:
//   /parties/main/<sala>   Fodinha        /parties/ludo/<sala>    Ludo
//   /parties/dobble/<sala> Dobble         /parties/uno/<sala>     Uno
//   /parties/forca/<sala>  Forca         /parties/mimica/<sala> Mímica
//   /parties/monopoly/<sala> Monopoly     /parties/banco/<sala>   Banco Imobiliário
//   /parties/domino/<sala> Dominó         /parties/adedonha/<sala> Adedonha
//   /parties/cara/<sala>   Cara a Cara    /parties/rabisco/<sala> Rabisco
//   /parties/conchavo/<sala> Conchavo     /parties/memoria/<sala> Memória
//   /parties/damas/<sala>  Damas          /parties/minas/<sala>   Campo Minado
//   /parties/vinteum/<sala> Vinte e Um    /parties/botao/<sala>   Futebol de Botão
//   /parties/sinuca/<sala> Sinuca         /parties/minigolfe/<sala> Minigolfe
//   /parties/trivia/<sala> Trivia
export const Main = partyServer(FodinhaRoom, "fodinha");
export const Ludo = partyServer(LudoRoom, "ludo");
export const Dobble = partyServer(DobbleRoom, "dobble");
export const Uno = partyServer(UnoRoom, "uno");
export const Forca = partyServer(ForcaRoom, "forca");
export const Mimica = partyServer(MimicaRoom, "mimica");
export const Monopoly = partyServer(MonopolyRoom, "monopoly");
export const Banco = partyServer(BancoRoom, "banco");
export const Domino = partyServer(DominoRoom, "domino");
export const Adedonha = partyServer(AdedonhaRoom, "adedonha");
export const Cara = partyServer(CaraRoom, "cara");
export const Rabisco = partyServer(RabiscoRoom, "rabisco");
export const Conchavo = partyServer(ConchavoRoom, "conchavo");
export const Memoria = partyServer(MemoriaRoom, "memoria");
export const Damas = partyServer(DamasRoom, "damas");
export const Minas = partyServer(MinasRoom, "minas");
export const Vinteum = partyServer(VinteumRoom, "vinteum");
export const Botao = partyServer(BotaoRoom, "botao");
export const Sinuca = partyServer(SinucaRoom, "sinuca");
export const Minigolfe = partyServer(MinigolfeRoom, "minigolfe");
export const Trivia = partyServer(TriviaRoom, "trivia");

// Not a game: the live room list of the home page (GET /rooms).
export { Directory };

export default {
  async fetch(request, env) {
    // The site calls this when it sees Supabase down: restores a paused project (party/supabaseWake.ts).
    const { pathname } = new URL(request.url);
    if (pathname === "/wake-supabase") return handleWakeRequest(request, env);
    // The rooms with people in them right now, for whoever is logged in (party/directory.ts).
    if (pathname === "/rooms") return handleRoomsRequest(request, (token) => directoryOf(env).listFor(token));
    // Any other path (including the "/" the menu uses to know whether the server is up)
    // answers 404: the browser only needs ANY HTTP response.
    return (await routePartykitRequest(request, env)) ?? new Response("Not found", { status: 404 });
  },
  // Daily Cron Trigger (wrangler.jsonc): a heartbeat write so the free Supabase doesn't pause for inactivity.
  // If it fails, the project may already be paused: ask for a restore, then still fail the run (the alarm in the logs).
  async scheduled(_controller, env) {
    try {
      await keepSupabaseAwake(env);
    } catch (e) {
      await wakeSupabase(env, { force: true });
      throw e;
    }
  },
} satisfies ExportedHandler<Cloudflare.Env>;
