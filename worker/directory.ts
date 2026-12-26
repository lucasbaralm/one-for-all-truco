import { DurableObject } from "cloudflare:workers";
import { RoomDirectory } from "../party/directory";
import type { RoomEntry } from "../src/lib/rooms";

// The Durable Object behind the live room list (party/directory.ts has the logic). One instance for the whole site. The
// rooms and the Worker talk to it by RPC; routePartykitRequest would also route /parties/directory/<x> here from the
// outside, so plain requests are refused.

export class Directory extends DurableObject<Cloudflare.Env> {
  private readonly rooms = new RoomDirectory(this.env);

  fetch() {
    return new Response("Not found", { status: 404 });
  }

  async report(entry: RoomEntry) {
    this.rooms.report(entry);
  }

  async remove(key: string) {
    this.rooms.remove(key);
  }

  async listFor(token: string | null) {
    return this.rooms.listFor(token);
  }
}

export const directoryOf = (env: Cloudflare.Env) => env.Directory.get(env.Directory.idFromName("site"));
