"use client";

import { UserRound } from "lucide-react";

// Player avatar reused in the waiting room and at the game table: shows the
// uploaded photo (avatarUrl) or falls back to the name's initial in a colored
// circle (and to the generic icon only if there is no name either). Size via className (classes
// w-*/h-*, responsive or not) instead of a numeric prop, easier to
// combine with sm: breakpoints as the rest of the layout already does.
export function PlayerAvatar({
  avatarUrl,
  name,
  className = "w-10 h-10",
}: {
  avatarUrl?: string | null;
  name: string;
  className?: string;
}) {
  if (avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- URL comes from Supabase Storage, no fixed domain to configure in next/image
      <img
        src={avatarUrl}
        alt={name}
        className={`rounded-full object-cover shrink-0 bg-zinc-800 ${className}`}
      />
    );
  }

  return (
    <div className={`rounded-full bg-zinc-800 flex items-center justify-center font-bold text-white shrink-0 ${className}`}>
      {name ? name.charAt(0).toUpperCase() : <UserRound className="w-1/2 h-1/2" />}
    </div>
  );
}
