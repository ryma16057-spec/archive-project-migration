import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/archive")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleArchive } = await import("@/lib/api.server");
        return handleArchive(request);
      },
    },
  },
});
