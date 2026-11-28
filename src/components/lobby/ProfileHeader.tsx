"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { useAuthUser } from "@/lib/supabase/useAuthUser";
import { PlayerAvatar } from "@/components/game/PlayerAvatar";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
// The same limits the avatars bucket enforces (db-setup.js): no SVG (it can carry scripts) and nothing else.
const AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];

// Photo + welcome, shared by the game menu and by each game's
// lobby. The photo is "saved to the account": it goes to the Supabase "avatars"
// Storage bucket (must exist and have the right policies) under the user's own
// path, and the public URL goes to user_metadata.
export function ProfileHeader({ compact = false }: { compact?: boolean }) {
  const { user } = useAuthUser(true);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- copies the loaded user's photo into the editable state
    if (user) setAvatarUrl(user.avatarUrl);
  }, [user]);

  const handleChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // lets the same file be chosen again later
    if (!file || !user) return;

    setError("");
    if (!AVATAR_TYPES.includes(file.type)) {
      setError("Escolha uma foto em JPG, PNG, WebP, GIF ou AVIF.");
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setError("Imagem muito grande (máximo 5MB).");
      return;
    }

    setUploading(true);
    try {
      const ext = file.name.includes(".") ? file.name.split(".").pop() : "jpg";
      const path = `${user.id}/avatar.${ext}`;

      const { error: uploadError } = await supabase.storage.from("avatars").upload(path, file, { upsert: true });
      if (uploadError) {
        setError("Não foi possível enviar a foto. Tente novamente.");
        return;
      }

      const { data: publicUrlData } = supabase.storage.from("avatars").getPublicUrl(path);
      // Cache-bust: the path doesn't change on a re-upload (upsert), so without this the
      // browser (and other players) would keep seeing the old cached image.
      const publicUrl = `${publicUrlData.publicUrl}?v=${Date.now()}`;

      const { error: updateError } = await supabase.auth.updateUser({ data: { avatar_url: publicUrl } });
      if (updateError) {
        setError("Foto enviada, mas não deu pra salvar no perfil. Tente de novo.");
        return;
      }
      setAvatarUrl(publicUrl);
    } catch {
      setError("Ocorreu um erro ao enviar a foto.");
    } finally {
      setUploading(false);
    }
  };

  const name = user?.name ?? "Jogador";
  return (
    <div className={`flex items-center ${compact ? "flex-row gap-3" : "flex-col gap-2"}`}>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={uploading || !user}
        className="relative group rounded-full disabled:cursor-wait"
        title="Trocar foto de perfil"
      >
        <PlayerAvatar avatarUrl={avatarUrl} name={name} className={compact ? "w-12 h-12 text-lg" : "w-20 h-20 text-2xl"} />
        <div className="absolute inset-0 rounded-full bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
          {uploading ? <Loader2 className="w-5 h-5 text-white animate-spin" /> : <Camera className="w-5 h-5 text-white" />}
        </div>
      </button>
      <input ref={inputRef} type="file" accept={AVATAR_TYPES.join(",")} onChange={handleChange} className="hidden" />
      {error && <p className="text-red-500 text-xs font-bold max-w-xs">{error}</p>}
      <p className="text-zinc-400">
        Bem-vindo(a), <span className="text-red-500 font-bold">{name}</span>!
      </p>
    </div>
  );
}
