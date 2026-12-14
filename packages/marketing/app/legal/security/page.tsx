import type { Metadata } from "next";
import { LegalPage } from "../LegalPage";

export const metadata: Metadata = {
  title: "Security — MemMesh",
};

// Mirrors SECURITY.md in the repo. Keep claims hedged — see Enterprise section.
const SECTIONS = [
  "Reporting a vulnerability",
  "Supported versions",
  "Data handling & encryption",
  "On-device & private-by-default posture",
  "Compliance roadmap (SOC 2-aligned)",
];

export default function SecurityPage() {
  return (
    <LegalPage
      title="Security"
      source="SECURITY.md"
      updated="TODO"
      sections={SECTIONS}
    />
  );
}
