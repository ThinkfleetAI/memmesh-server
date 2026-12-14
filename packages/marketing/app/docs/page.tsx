import { redirect } from "next/navigation";
import { SITE } from "@/lib/content";

/**
 * /docs is an external redirect placeholder. Docs live on the engine site
 * (memory.thinkfleet.ai/docs). If docs ever move in-repo, replace this with
 * a real docs route.
 *
 * TODO: point SITE.docsUrl at the final docs home before launch.
 */
export default function DocsPage() {
  redirect(SITE.docsUrl);
}
