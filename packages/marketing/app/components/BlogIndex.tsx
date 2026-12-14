"use client";

import { useState } from "react";
import Link from "next/link";
import { POSTS, CATEGORIES, fmtDate, type Post } from "@/lib/posts";

export function BlogIndex() {
  const [filter, setFilter] = useState<string>("All");

  const posts = [...POSTS].sort((a, b) => (a.date < b.date ? 1 : -1));
  const shown = filter === "All" ? posts : posts.filter((p) => p.category === filter);

  return (
    <div className="mx-auto max-w-6xl px-6 py-20">
      {/* Filter tags */}
      <div className="flex flex-wrap gap-2">
        {["All", ...CATEGORIES].map((c) => (
          <button
            key={c}
            onClick={() => setFilter(c)}
            className={`rounded-full px-3 py-1.5 text-sm transition-colors ${
              filter === c
                ? "bg-ink text-paper"
                : "border border-ink/15 text-ink/60 hover:border-ink/40 hover:text-ink"
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {/* Post grid */}
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((p) => (
          <PostCard key={p.slug} post={p} />
        ))}
      </div>
    </div>
  );
}

export function PostCard({ post }: { post: Post }) {
  return (
    <Link
      href={`/blog/${post.slug}`}
      className="group flex flex-col rounded-xl border border-ink/10 bg-paper-50 p-6 transition-colors hover:border-brand-300 hover:bg-paper-100"
    >
      <div className="flex items-center gap-2">
        <span className="rounded bg-brand-50 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-brand-600">
          {post.category}
        </span>
      </div>
      <h3 className="mt-4 flex-1 font-display text-lg font-semibold leading-snug tracking-tight text-ink group-hover:text-brand-700">
        {post.title}
      </h3>
      <p className="mt-2 text-sm leading-relaxed text-ink/55">{post.excerpt}</p>
      <div className="mt-4 flex items-center gap-2 font-mono text-[11px] text-ink/40">
        <span>{fmtDate(post.date)}</span>
        <span>·</span>
        <span>{post.readMin} min</span>
      </div>
    </Link>
  );
}
