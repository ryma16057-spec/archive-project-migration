import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/push")({
  server: {
    handlers: {
      GET: async () => {
        const { handlePushKey } = await import("@/lib/api.server");
        return handlePushKey();
      },
      POST: async ({ request }) => {
        const { handlePushSubscribe } = await import("@/lib/api.server");
        return handlePushSubscribe(request);
      },
    },
  },
});
