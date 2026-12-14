import React from "react";
import { useConfig, type DocsThemeConfig } from "nextra-theme-docs";

const config: DocsThemeConfig = {
  logo: <img src="/logo.png" alt="MemMesh AI" style={{ height: 26 }} />,
  logoLink: "https://memmesh.ai",
  project: {
    link: "https://github.com/ThinkfleetAI/memmesh",
  },
  // No "Edit this page" link — the docs live in the private monorepo, not
  // the public OSS repo, so a docsRepositoryBase would 404.
  footer: {
    content: (
      <span>
        © {new Date().getFullYear()}{" "}
        <a href="https://memmesh.ai" style={{ color: "#3E75BA" }}>
          MemMesh
        </a>
      </span>
    ),
  },
  // MemMesh brand accent — steel blue (#3E75BA).
  color: {
    hue: 212,
    saturation: 100,
  },
  // Proper document <title> per page (Nextra v3): "<Page> – MemMesh Docs".
  head: function Head() {
    const { title } = useConfig();
    const pageTitle = title ? `${title} – MemMesh Docs` : "MemMesh Docs";
    return (
      <>
        <title>{pageTitle}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <meta name="theme-color" content="#3E75BA" />
        <meta
          property="og:title"
          content={title ? `${title} – MemMesh` : "MemMesh Docs"}
        />
        <link rel="icon" href="/favicon.ico" />
      </>
    );
  },
  banner: {
    dismissible: true,
    content: (
      <span>
        MemMesh — persistent, self-improving memory for AI agents.{" "}
        <a href="https://memmesh.ai" style={{ textDecoration: "underline" }}>
          Get started →
        </a>
      </span>
    ),
  },
};

export default config;
