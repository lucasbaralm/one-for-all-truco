import type { Game } from "@/lib/games";

// The little notice about a change of game. It has to outlive the page that caused it (the old room unmounts, the new
// one opens), so it lives here, outside React; <MoveNotice> in the root layout shows it.

export type MoveNotice =
  | { id: number; kind: "moved"; game: Game; by: string; mine: boolean }
  | { id: number; kind: "failed"; error: string };

type NewNotice = Omit<Extract<MoveNotice, { kind: "moved" }>, "id"> | Omit<Extract<MoveNotice, { kind: "failed" }>, "id">;

let current: MoveNotice | null = null;
let lastId = 0;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());

export const moveNotice = {
  get: () => current,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  show(notice: NewNotice) {
    current = { id: ++lastId, ...notice } as MoveNotice;
    emit();
  },
  /** Hides that notice (and not a newer one). */
  hide(id: number) {
    if (current?.id !== id) return;
    current = null;
    emit();
  },
};

export const MOVE_ERROR_LABEL: Record<string, string> = {
  not_host: "Só o host pode trocar de jogo.",
  unknown_game: "Esse jogo ainda não está no servidor. Tente de novo em alguns minutos.",
  same_game: "A sala já está nesse jogo.",
  already_moving: "A troca já está acontecendo.",
  no_room: "Não deu pra abrir a sala nova. Tente de novo.",
};

export const moveErrorLabel = (error: string) => MOVE_ERROR_LABEL[error] ?? "Não deu pra trocar de jogo. Tente de novo.";
