'use client'

import { Container } from '@/components/layouts/container'
import { Section } from '@/components/layouts/section'
import { FadeIn, ScaleIn } from '@/components/ui/animate'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { ArrowRight, CheckCircle2, GraduationCap } from 'lucide-react'

export function CallToAction() {
  return (
    <Section id="cta" className="relative overflow-hidden">
      <Container size="lg">
        <FadeIn>
          <div className="relative rounded-3xl hero-gradient p-10 sm:p-16 lg:p-20 text-center overflow-hidden">
            {/* Background effects */}
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_50%,rgba(217,119,6,0.15),transparent_50%)]" />
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_50%,rgba(255,255,255,0.05),transparent_50%)]" />

            <div className="relative">
              <ScaleIn>
                <div className="w-16 h-16 rounded-2xl bg-white/10 backdrop-blur border border-white/20 flex items-center justify-center mx-auto mb-8 animate-pulse-glow">
                  <GraduationCap className="w-8 h-8 text-white" />
                </div>
              </ScaleIn>

              <Link href="/enquiry" className="inline-block">
                <h2 className="text-3xl sm:text-4xl lg:text-5xl font-display font-extrabold text-white tracking-tight hover:opacity-90 transition">
                  Join Hundreds of Nigerian
                  <br />
                  Schools <span className="text-amber-400">Already Paid</span>
                </h2>
              </Link>

              <p className="mt-6 text-lg text-white/60 max-w-xl mx-auto">
                Register your school, link your bank, and let parents pay fees online. Money lands straight in your account — for just ₦2,000 per student, per term.
              </p>

              <div className="mt-8 flex flex-col sm:flex-row gap-4 justify-center">
                <Button
                  asChild
                  size="lg"
                  className="bg-amber-500 hover:bg-amber-600 text-white rounded-full px-10 text-base font-semibold shadow-lg shadow-amber-500/25"
                >
                  <Link href="/enquiry">
                    Register Your School
                    <ArrowRight className="w-5 h-5 ml-2" />
                  </Link>
                </Button>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-4 justify-center text-sm text-white/90">
                {['₦2,000 per student / term', 'Nothing upfront', 'Powered by Paystack'].map((txt) => (
                  <span key={txt} className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-amber-400" />
                    {txt}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </FadeIn>
      </Container>
    </Section>
  )
}
