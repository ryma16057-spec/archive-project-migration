import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/worker")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleWorker } = await import("@/lib/api.server");
        return handleWorker(request);
      },
    },
  },
});
