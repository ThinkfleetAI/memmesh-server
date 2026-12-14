import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { PageShell } from "../../components/PageShell";
import { PostCard } from "../../components/BlogIndex";
import { POSTS, getPost, fmtDate, type Block } from "@/lib/posts";
import { SITE } from "@/lib/content";

type Params = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return POSTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const post = getPost(slug);
  if (!post) return {};
  return { title: post.title, description: post.excerpt };
}

export default async function PostPage({ params }: Params) {
  const { slug } = await params;
  const post = getPost(slug);
  if (!post) notFound();

  const more = POSTS.filter((p) => p.slug !== post.slug).slice(0, 3);

  return (
    <PageShell>
      <article className="border-b border-ink/10">
        <div className="mx-auto max-w-3xl px-6 py-20">
          <Link
            href="/blog"
            className="font-mono text-xs text-ink/45 hover:text-ink"
          >
            ← Blog
          </Link>

          <div className="mt-6 flex items-center gap-2 font-mono text-[11px] text-ink/45">
            <span className="rounded bg-brand-50 px-2 py-0.5 uppercase tracking-wider text-brand-600">
              {post.category}
            </span>
            <span>{fmtDate(post.date)}</span>
            <span>·</span>
            <span>{post.readMin} min read</span>
          </div>

          <h1 className="display-lg mt-5 text-ink">{post.title}</h1>
          <p className="mt-5 text-lg leading-relaxed text-ink/60">{post.excerpt}</p>

          <div className="mt-12 space-y-6">
            {post.body.map((block, i) => (
              <BlockView key={i} block={block} />
            ))}
          </div>

          <div className="mt-16 rounded-xl border border-ink/10 bg-paper-100 p-6">
            <p className="font-display text-lg font-semibold tracking-tight text-ink">
              Give your agent memory that predicts.
            </p>
            <p className="mt-2 text-sm text-ink/60">
              Wire MemMesh into Claude Code, Cursor, or your own app in one command.
            </p>
            <a
              href={`${SITE.appUrl}/sign-up`}
              target="_blank"
              rel="noreferrer noopener"
              className="mt-4 inline-flex rounded-md bg-brand-500 px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-600"
            >
              Get started
            </a>
          </div>
        </div>
      </article>

      <section className="bg-paper-100">
        <div className="mx-auto max-w-6xl px-6 py-16">
          <p className="eyebrow text-ink/45">More from the blog</p>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {more.map((p) => (
              <PostCard key={p.slug} post={p} />
            ))}
          </div>
        </div>
      </section>
    </PageShell>
  );
}

function BlockView({ block }: { block: Block }) {
  switch (block.type) {
    case "h":
      return (
        <h2 className="font-display text-xl font-semibold tracking-tight text-ink">
          {block.text}
        </h2>
      );
    case "p":
      return <p className="text-[17px] leading-relaxed text-ink/75">{block.text}</p>;
    case "ul":
      return (
        <ul className="space-y-2 pl-1">
          {block.items.map((it, i) => (
            <li key={i} className="flex gap-3 text-[17px] leading-relaxed text-ink/75">
              <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
              <span>{it}</span>
            </li>
          ))}
        </ul>
      );
    case "ol":
      return (
        <ol className="space-y-2 pl-1">
          {block.items.map((it, i) => (
            <li key={i} className="flex gap-3 text-[17px] leading-relaxed text-ink/75">
              <span className="font-mono text-sm text-brand-500">{i + 1}.</span>
              <span>{it}</span>
            </li>
          ))}
        </ol>
      );
    case "code":
      return (
        <pre className="overflow-x-auto rounded-xl border border-ink/10 bg-ink-900 p-4 text-sm text-paper-100">
          <code className="font-mono">{block.code}</code>
        </pre>
      );
    case "quote":
      return (
        <blockquote className="border-l-2 border-brand-400 pl-5 font-display text-lg italic leading-relaxed text-ink/80">
          {block.text}
        </blockquote>
      );
  }
}
