import { createAPIFileRoute } from "@tanstack/react-start/api";
import { mockDb } from "@/lib/db";

export const Route = createAPIFileRoute("/api/user-status/$id")({
  GET: ({ request, params }) => {
    const { id } = params;
    
    let user = mockDb.users[id];
    
    if (!user) {
      user = {
        status: "free",
        key: undefined,
        duration: undefined,
        expiresAt: null,
        linkedAt: null,
      };
      mockDb.users[id] = user;
    }

    return new Response(JSON.stringify(user), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  },
});
