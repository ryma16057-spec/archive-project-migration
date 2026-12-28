import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/auth")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleAuth } = await import("@/lib/api.server");
        return handleAuth(request);
      },
    },
  },
});
