import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/state")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleState } = await import("@/lib/api.server");
        return handleState(request);
      },
    },
  },
});
