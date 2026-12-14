import type { Metadata } from "next";
import { LegalPage } from "../LegalPage";

export const metadata: Metadata = {
  title: "Terms of Use — MemMesh",
};

// Section list mirrors TERMS_OF_USE.md in the repo.
const SECTIONS = [
  "Eligibility",
  "Description of Service",
  "Account Registration and Security",
  "Third-Party Service Connections",
  "AI Agents and Automated Actions",
  "Acceptable Use",
  "Your Data (ownership, processing, portability & deletion)",
  "Intellectual Property",
  "Subscription and Payment",
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Use"
      source="TERMS_OF_USE.md"
      updated="TODO"
      sections={SECTIONS}
    />
  );
}
