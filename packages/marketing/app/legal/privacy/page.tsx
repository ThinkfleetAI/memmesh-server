import type { Metadata } from "next";
import { LegalPage } from "../LegalPage";

export const metadata: Metadata = {
  title: "Privacy Policy — MemMesh",
};

// Section list mirrors PRIVACY_POLICY.md in the repo.
const SECTIONS = [
  "Information We Collect",
  "How We Use Your Information",
  "How We Share Your Information",
  "Data Storage and Security",
  "Data Retention",
  "Cookies and Tracking",
  "Your Rights (CCPA & GDPR)",
  "Children's Privacy",
  "International Data Transfers",
  "Changes to This Policy",
  "Contact Us",
];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      source="PRIVACY_POLICY.md"
      updated="TODO"
      sections={SECTIONS}
    />
  );
}
