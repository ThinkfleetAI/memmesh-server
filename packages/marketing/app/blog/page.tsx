import type { Metadata } from "next";
import { PageShell, DetailHero } from "../components/PageShell";
import { BlogIndex } from "../components/BlogIndex";

export const metadata: Metadata = {
  title: "Blog",
  description:
    "Insights & research on AI memory: what it is, how it differs from RAG and vector search, why agents forget, and why memory that predicts beats memory that only recalls.",
};

export default function BlogPage() {
  return (
    <PageShell>
      <DetailHero
        eyebrow="Blog"
        title="Insights & research on AI memory."
        intro="Deep dives on persistent memory for agents — the pain of forgetting, the difference between memory and RAG, and the case for memory that predicts, not just recalls."
      />
      <section className="border-b border-ink/10">
        <BlogIndex />
      </section>
    </PageShell>
  );
}
