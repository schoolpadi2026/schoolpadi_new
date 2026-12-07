'use client'

import { Container } from '@/components/layouts/container'
import { Section } from '@/components/layouts/section'
import { FadeIn, Stagger, StaggerItem, HoverLift } from '@/components/ui/animate'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { Check, Wallet, Building2 } from 'lucide-react'

const included = [
  'Your own Paystack subaccount',
  'Money settled straight to your bank (T+1)',
  'Parents pay by card, transfer or USSD',
  'Instalment payments supported',
  'Live payment dashboard',
  'Automatic fee reminders to parents',
  'Student portal — results, timetable, attendance',
]

const plans = [
  {
    name: 'Standard',
    price: '₦2,000',
    period: 'per student / term',
    icon: Wallet,
    tagline: 'For schools with up to 500 students.',
    note: 'Up to 500 students',
    popular: true,
  },
  {
    name: 'Volume',
    price: '₦1,800',
    period: 'per student / term',
    icon: Building2,
    tagline: 'A discounted rate for larger schools.',
    note: 'For 500+ students',
    popular: false,
  },
]

export function Pricing() {
  return (
    <Section id="pricing">
      <Container size="xl">
        <FadeIn>
          <div className="text-center max-w-2xl mx-auto mb-16">
            <span className="inline-block px-4 py-1.5 rounded-full bg-green-50 text-green-700 text-sm font-semibold mb-4">
              Pricing
            </span>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-display font-extrabold tracking-tight text-foreground">
              Simple, Fair{' '}
              <span className="text-gradient">Pricing</span>
            </h2>
            <p className="mt-4 text-lg text-muted-foreground">
              ₦2,000 per student, per term — or just ₦1,800 once you pass 500 students. Nothing upfront; the fee is only taken at payment time.
            </p>
          </div>
        </FadeIn>

        <Stagger className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8 max-w-4xl mx-auto items-stretch">
          {plans.map((plan) => (
            <StaggerItem key={plan.name}>
              <HoverLift>
                <div className={`relative h-full rounded-2xl p-8 flex flex-col border ${
                  plan.popular
                    ? 'bg-gradient-to-b from-green-50 to-emerald-50 border-green-200 ring-2 ring-primary shadow-xl shadow-primary/10'
                    : 'bg-gradient-to-b from-amber-50 to-orange-50 border-amber-200'
                }`}>
                  {plan.popular && (
                    <div className="absolute -top-4 left-1/2 -translate-x-1/2">
                      <span className="px-4 py-1.5 rounded-full bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wide shadow-lg">
                        Most Popular
                      </span>
                    </div>
                  )}
                  <div className="mb-6">
                    <div className="w-12 h-12 rounded-xl bg-white/80 shadow-sm flex items-center justify-center mb-4">
                      <plan.icon className={`w-6 h-6 ${plan.popular ? 'text-primary' : 'text-amber-600'}`} />
                    </div>
                    <h3 className="text-xl font-bold text-foreground">{plan.name}</h3>
                    <p className="text-sm text-muted-foreground mt-1">{plan.tagline}</p>
                  </div>

                  <div className="mb-6">
                    <span className="text-5xl font-display font-extrabold text-foreground">{plan.price}</span>
                    <span className="text-muted-foreground text-sm ml-1">{plan.period}</span>
                    <p className={`text-sm font-semibold mt-2 ${plan.popular ? 'text-primary' : 'text-amber-700'}`}>{plan.note} &bull; no upfront cost</p>
                  </div>

                  <ul className="space-y-3 mb-8 flex-1">
                    {included.map((f) => (
                      <li key={f} className="flex items-start gap-3 text-sm">
                        <Check className={`w-5 h-5 mt-0.5 flex-shrink-0 ${plan.popular ? 'text-primary' : 'text-amber-600'}`} />
                        <span className="text-foreground/80">{f}</span>
                      </li>
                    ))}
                  </ul>

                  <Button
                    asChild
                    className={`w-full rounded-full font-semibold ${
                      plan.popular
                        ? 'bg-primary hover:bg-primary/90 text-primary-foreground shadow-lg shadow-primary/20'
                        : 'bg-foreground hover:bg-foreground/90 text-white'
                    }`}
                    size="lg"
                  >
                    <Link href="/enquiry">Register Your School</Link>
                  </Button>
                </div>
              </HoverLift>
            </StaggerItem>
          ))}
        </Stagger>

        <FadeIn>
          <p className="mt-8 text-center text-sm text-muted-foreground">
            Unlimited students on both plans. No subscription, no setup fee — the fee is deducted automatically via Paystack on the first payment per student, per term.
          </p>
        </FadeIn>
      </Container>
    </Section>
  )
}
