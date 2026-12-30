import HeroSection from "@/components/home/hero-section";
import FeaturesSection from "@/components/home/features-section";
import BenefitsSection from "@/components/home/benefits-section";
import HowItWorksSection from "@/components/home/how-it-works-section";
import CTASection from "@/components/home/cta-section";
import WhoItsForSection from "@/components/home/who-its-for-section";
import TestimonialsSection from "@/components/home/testimonials-section";
import FaqSection from "@/components/home/faq-section";
import PricingSection from "@/components/home/pricing-section";

export default function Home() {
  return (
    <div className="relative w-full">
      <HeroSection />
      <FeaturesSection />
      <BenefitsSection />
      <HowItWorksSection />
      <WhoItsForSection />
      <TestimonialsSection />
      <PricingSection />
      <FaqSection />
      <CTASection />
    </div>
  );
}
