import { createAPIFileRoute } from "@tanstack/react-start/api";
import { mockDb } from "@/lib/db";

export const Route = createAPIFileRoute("/api/key/$key")({
  GET: ({ request, params }) => {
    const { key } = params;
    
    const keyData = mockDb.keys[key];
    
    if (!keyData) {
      return new Response(JSON.stringify({ error: "Invalid license key" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify(keyData), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  },
});
