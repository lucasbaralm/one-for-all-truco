"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "./client";

export interface AuthUser {
  id: string;
  name: string;
  avatarUrl: string | null;
}

/**
 * Logged-in user (name and photo come from user_metadata, as in the rest of the app).
 * With `required`, someone without a session is sent back to login; without it
 * (e.g. a local match against bots) the hook just returns `user = null`.
 */
export function useAuthUser(required = true) {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      const session = data.session;
      if (!session) {
        if (required) router.push("/");
        setUser(null);
      } else {
        setUser({
          id: session.user.id,
          name: session.user.user_metadata.username || "Jogador",
          avatarUrl: session.user.user_metadata.avatar_url ?? null,
        });
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [required, router]);

  return { user, loading };
}
