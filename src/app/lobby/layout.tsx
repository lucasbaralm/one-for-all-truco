import { ServiceStatusBanner, ServiceStatusProvider } from "@/components/ServiceStatus";

// Warning for game server/Supabase down applies to the menu and to the lobbies of all games
// (and the menu marks the game cards with the same result).
export default function LobbyLayout({ children }: { children: React.ReactNode }) {
  return (
    <ServiceStatusProvider>
      <ServiceStatusBanner />
      {children}
    </ServiceStatusProvider>
  );
}
