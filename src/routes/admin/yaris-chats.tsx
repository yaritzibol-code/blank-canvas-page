import { createFileRoute } from "@tanstack/react-router";
import { redirectOldAdminRoute } from "@/components/admin/admin-redirect-route";

// URL vieja: redirige a /admin/yaris (ver admin-redirects.ts).
export const Route = createFileRoute("/admin/yaris-chats")({
  beforeLoad: redirectOldAdminRoute("/admin/yaris-chats"),
});
