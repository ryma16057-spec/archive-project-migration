import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/foreman")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleForeman } = await import("@/lib/api.server");
        return handleForeman(request);
      },
    },
  },
});
