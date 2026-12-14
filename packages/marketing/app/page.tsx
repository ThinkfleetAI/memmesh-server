import { Nav } from "./components/Nav";
import { Hero } from "./components/Hero";
import { ProofStrip } from "./components/ProofStrip";
import { LocomoHeadToHead } from "./components/LocomoHeadToHead";
import { MeshKeyDemo } from "./components/MeshKeyDemo";
import { Benefits } from "./components/Benefits";
import { ProductsGrid } from "./components/ProductsGrid";
import { GroundedBrains } from "./components/GroundedBrains";
import { CodeSample } from "./components/CodeSample";
import { HowItWorks } from "./components/HowItWorks";
import { SolutionsStrip } from "./components/SolutionsStrip";
import { UseCases } from "./components/UseCases";
import { Differentiation } from "./components/Differentiation";
import { Enterprise } from "./components/Enterprise";
import { PricingTeaser } from "./components/PricingTeaser";
import { Footer } from "./components/Footer";

export default function Home() {
  return (
    <>
      <Nav />
      <main>
        <Hero />
        <ProofStrip />
        <LocomoHeadToHead compact />
        <MeshKeyDemo />
        <GroundedBrains />
        <Benefits />
        <ProductsGrid />
        <CodeSample />
        <HowItWorks />
        <SolutionsStrip />
        <UseCases />
        <Differentiation />
        <Enterprise />
        <PricingTeaser />
      </main>
      <Footer />
    </>
  );
}
