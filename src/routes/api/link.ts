import { createAPIFileRoute } from "@tanstack/react-start/api";
import { mockDb } from "@/lib/db";

export const Route = createAPIFileRoute("/api/link")({
  POST: async ({ request }) => {
    // Check API secret
    const secret = request.headers.get("X-API-Secret");
    if (secret !== "percocetmeow123") {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    try {
      const body = await request.json();
      const { discordId, key } = body;

      if (!discordId || !key) {
        return new Response(JSON.stringify({ error: "Missing discordId or key" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      const keyData = mockDb.keys[key];

      if (!keyData || !keyData.valid) {
        return new Response(JSON.stringify({ error: "Invalid key" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (keyData.used) {
        return new Response(JSON.stringify({ error: "Key already used" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      // Mark key as used
      keyData.used = true;

      // Link to user
      let expiresAt = null;
      if (keyData.duration === "30d") {
        const d = new Date();
        d.setDate(d.getDate() + 30);
        expiresAt = d.toISOString();
      }

      mockDb.users[discordId] = {
        status: "paid",
        key: key,
        duration: keyData.duration,
        expiresAt,
        linkedAt: new Date().toISOString(),
      };

      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    } catch (err) {
      return new Response(JSON.stringify({ error: "Bad request" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
  },
});
