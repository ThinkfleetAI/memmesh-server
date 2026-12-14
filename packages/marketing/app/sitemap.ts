import type { MetadataRoute } from "next";
import { ALL_OFFERINGS, SOLUTIONS, USE_CASES } from "@/lib/content";
import { POSTS } from "@/lib/posts";

const BASE = "https://memmesh.ai";

type Freq = "weekly" | "monthly";

// Keep in sync with the app's routes. Homepage + the money/comparison pages get
// higher priority; legal pages lower.
const STATIC_ROUTES: { path: string; priority: number; changeFrequency: Freq }[] = [
  { path: "", priority: 1.0, changeFrequency: "weekly" },
  { path: "/products", priority: 0.9, changeFrequency: "monthly" },
  { path: "/solutions", priority: 0.9, changeFrequency: "monthly" },
  { path: "/use-cases", priority: 0.9, changeFrequency: "monthly" },
  { path: "/blog", priority: 0.9, changeFrequency: "weekly" },
  { path: "/compare", priority: 0.9, changeFrequency: "monthly" },
  { path: "/benchmarks", priority: 0.9, changeFrequency: "weekly" },
  { path: "/examples", priority: 0.9, changeFrequency: "weekly" },
  { path: "/pricing", priority: 0.9, changeFrequency: "monthly" },
  { path: "/docs", priority: 0.7, changeFrequency: "monthly" },
  { path: "/legal/privacy", priority: 0.3, changeFrequency: "monthly" },
  { path: "/legal/terms", priority: 0.3, changeFrequency: "monthly" },
  { path: "/legal/security", priority: 0.4, changeFrequency: "monthly" },
];

// Detail pages, generated from the content model so the sitemap never drifts.
const DYNAMIC_ROUTES: { path: string; priority: number; changeFrequency: Freq }[] = [
  ...ALL_OFFERINGS.map((o) => ({ path: `/products/${o.slug}`, priority: 0.8, changeFrequency: "monthly" as Freq })),
  ...SOLUTIONS.map((s) => ({ path: `/solutions/${s.slug}`, priority: 0.8, changeFrequency: "monthly" as Freq })),
  ...USE_CASES.map((u) => ({ path: `/use-cases/${u.slug}`, priority: 0.8, changeFrequency: "monthly" as Freq })),
  ...POSTS.map((p) => ({ path: `/blog/${p.slug}`, priority: 0.7, changeFrequency: "monthly" as Freq })),
];

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return [...STATIC_ROUTES, ...DYNAMIC_ROUTES].map((r) => ({
    url: `${BASE}${r.path}`,
    lastModified,
    changeFrequency: r.changeFrequency,
    priority: r.priority,
  }));
}
