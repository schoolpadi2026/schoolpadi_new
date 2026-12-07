'use client'

import { Container } from '@/components/layouts/container'
import { Section } from '@/components/layouts/section'
import { FadeIn, SlideIn } from '@/components/ui/animate'
import { UserPlus, Smartphone, Landmark } from 'lucide-react'

const steps = [
  {
    num: '01',
    icon: UserPlus,
    title: 'Register Your School',
    description: 'Sign up and get a unique School Code plus a Paystack subaccount linked to your school\'s bank. Set your fees, add students, and share your code.',
    color: 'bg-green-500',
  },
  {
    num: '02',
    icon: Smartphone,
    title: 'Parents Link & Pay',
    description: 'A parent enters your School Code, links their child, and pays by card, bank transfer or USSD — from anywhere. Instalments are supported.',
    color: 'bg-amber-500',
  },
  {
    num: '03',
    icon: Landmark,
    title: 'Money Goes Straight to Your Bank',
    description: 'Paystack splits each payment automatically: ₦2,000 to SchoolPadi, the rest settled directly to your school\'s bank account (T+1). We never hold your money.',
    color: 'bg-blue-500',
  },
]

export function HowItWorks() {
  return (
    <Section id="how-it-works" className="bg-card">
      <Container size="lg">
        <FadeIn>
          <div className="text-center max-w-2xl mx-auto mb-16">
            <span className="inline-block px-4 py-1.5 rounded-full bg-amber-50 text-amber-700 text-sm font-semibold mb-4">
              How It Works
            </span>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-display font-extrabold tracking-tight text-foreground">
Get Paid in{' '}
              <span className="text-amber-500">3 Simple Steps</span>
            </h2>
          </div>
        </FadeIn>

        <div className="relative">
          {/* Connecting line */}
          <div className="hidden lg:block absolute left-1/2 top-0 bottom-0 w-px bg-gradient-to-b from-green-200 via-amber-200 to-blue-200" />

          <div className="space-y-12 lg:space-y-24">
            {steps.map((step, i) => (
              <SlideIn key={step.num} from={i % 2 === 0 ? 'left' : 'right'} delay={i * 0.15}>
                <div className={`flex flex-col lg:flex-row items-center gap-8 ${
                  i % 2 === 1 ? 'lg:flex-row-reverse' : ''
                }`}>
                  {/* Content */}
                  <div className="flex-1 text-center lg:text-left">
                    <span className="text-6xl font-display font-black text-muted-foreground/10">{step.num}</span>
                    <h3 className="text-2xl font-bold text-foreground -mt-4">{step.title}</h3>
                    <p className="mt-3 text-muted-foreground text-lg leading-relaxed max-w-md mx-auto lg:mx-0">
                      {step.description}
                    </p>
                  </div>

                  {/* Icon circle */}
                  <div className="relative z-10">
                    <div className={`w-24 h-24 rounded-2xl ${step.color} flex items-center justify-center shadow-xl`}>
                      <step.icon className="w-10 h-10 text-white" />
                    </div>
                  </div>

                  {/* Spacer */}
                  <div className="flex-1 hidden lg:block" />
                </div>
              </SlideIn>
            ))}
          </div>
        </div>
      </Container>
    </Section>
  )
}
