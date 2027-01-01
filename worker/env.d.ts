// The bindings and variables that wrangler.jsonc hands to the Worker (and the `this.env` of the room servers).
declare namespace Cloudflare {
  interface Env {
    Main: DurableObjectNamespace;
    Ludo: DurableObjectNamespace;
    Dobble: DurableObjectNamespace;
    Uno: DurableObjectNamespace;
    Forca: DurableObjectNamespace;
    Mimica: DurableObjectNamespace;
    Monopoly: DurableObjectNamespace;
    Banco: DurableObjectNamespace;
    Domino: DurableObjectNamespace;
    Adedonha: DurableObjectNamespace;
    Cara: DurableObjectNamespace;
    Rabisco: DurableObjectNamespace;
    Conchavo: DurableObjectNamespace;
    Memoria: DurableObjectNamespace;
    Damas: DurableObjectNamespace;
    Minas: DurableObjectNamespace;
    Vinteum: DurableObjectNamespace;
    Botao: DurableObjectNamespace;
    Sinuca: DurableObjectNamespace;
    Minigolfe: DurableObjectNamespace;
    Trivia: DurableObjectNamespace;
    // Not a game: the live list of rooms (worker/directory.ts).
    Directory: DurableObjectNamespace<import("./directory").Directory>;
    SUPABASE_URL: string;
    SUPABASE_ANON_KEY: string;
    // Optional: lets the Worker restore a paused Supabase project (party/supabaseWake.ts). A personal access token
    // scoped to this project with "Project Settings: Read-write" (`wrangler secret put SUPABASE_ACCESS_TOKEN`).
    SUPABASE_ACCESS_TOKEN?: string;
    SUPABASE_PROJECT_REF?: string;
    // The project's secret key (service_role or sb_secret_...): the room servers write match_history with it
    // (party/supabaseAdmin.ts), so the public key needs no INSERT permission there.
    SUPABASE_SERVICE_ROLE_KEY?: string;
    // Only the end-to-end tests define these (wrangler dev --var UNO_SPEED:8): they divide the bots' waits.
    LUDO_SPEED?: string;
    DOBBLE_SPEED?: string;
    UNO_SPEED?: string;
    FORCA_SPEED?: string;
    MIMICA_SPEED?: string;
    // Banco Imobiliário reads BANCO_SPEED and, without it, MONOPOLY_SPEED (it is the same game).
    MONOPOLY_SPEED?: string;
    BANCO_SPEED?: string;
    DOMINO_SPEED?: string;
    ADEDONHA_SPEED?: string;
    CARA_SPEED?: string;
    RABISCO_SPEED?: string;
    CONCHAVO_SPEED?: string;
    MEMORIA_SPEED?: string;
    DAMAS_SPEED?: string;
    MINAS_SPEED?: string;
    VINTEUM_SPEED?: string;
    BOTAO_SPEED?: string;
    SINUCA_SPEED?: string;
    MINIGOLFE_SPEED?: string;
    TRIVIA_SPEED?: string;
  }
}
