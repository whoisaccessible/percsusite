import { createFileRoute } from "@tanstack/react-router";
import Dashboard from "@/components/Dashboard";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard - perc.su" },
      { name: "description", content: "Manage your perc.su license" },
    ],
  }),
  component: DashboardRoute,
});

function DashboardRoute() {
  // Mock discord user data for the dashboard since there is no authentication set up yet
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4 pt-24">
      <Dashboard discordId="1234567890" username="PercUser" />
    </div>
  );
}
