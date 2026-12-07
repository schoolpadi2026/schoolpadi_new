import Link from 'next/link'
import { Navbar } from '@/components/landing/navbar'
import { Footer } from '@/components/landing/footer'
import { Container } from '@/components/layouts/container'
import { Section } from '@/components/layouts/section'
import { FadeIn, Stagger, StaggerItem, HoverLift } from '@/components/ui/animate'
import { Button } from '@/components/ui/button'
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from '@/components/ui/accordion'
import { Check, Wallet, Building2, Landmark, Smartphone, UserPlus, Settings, ArrowRight } from 'lucide-react'

export const metadata = {
  title: 'Pricing — SchoolPadi',
  description: 'Simple pricing: ₦2,000 per student, per term — or ₦1,800 for schools with 500+ students. Unlimited students, no upfront cost; the fee is deducted automatically at payment time via Paystack.',
}

const included = [
  'Unlimited students — no per-seat charge',
  'Your own Paystack subaccount',
  'Money settled straight to your bank (T+1)',
  'Parents pay by card, transfer or USSD',
  'Instalment payments supported',
  'Live payment dashboard',
  'Automatic fee reminders to parents',
  'Student portal — results, timetable, attendance',
  'Unique School Code for easy parent linking',
  'Dedicated support',
]

const plans = [
  { name: 'Standard', price: '₦2,000', note: 'Up to 500 students', icon: Wallet, popular: true },
  { name: 'Volume', price: '₦1,800', note: 'For 500+ students — discounted', icon: Building2, popular: false },
]

const flow = [
  { icon: Smartphone, title: 'A parent pays', text: 'The parent enters your School Code and pays your fee by card, bank transfer or USSD — from anywhere.' },
  { icon: Wallet, title: 'Paystack splits it', text: 'On the first payment per student each term, ₦2,000 goes to SchoolPadi. There is no extra charge to the parent.' },
  { icon: Landmark, title: 'You get the rest', text: 'The remaining balance settles directly to your school’s bank account, T+1. SchoolPadi never holds your money.' },
]

const steps = [
  { icon: UserPlus, title: 'Register your school', text: 'Sign up and get your unique School Code instantly.' },
  { icon: Landmark, title: 'Add your bank account', text: 'We create a Paystack subaccount linked to your bank.' },
  { icon: Settings, title: 'Set up', text: 'Set your fees, add students and share your School Code.' },
  { icon: Smartphone, title: 'Parents start paying', text: 'Money goes straight to your bank as parents pay.' },
]

const faqs = [
  { q: 'How much does SchoolPadi cost?', a: 'A flat ₦2,000 per student, per term — with unlimited students. There is no subscription, no setup fee and no hidden charges.' },
  { q: 'Do schools pay anything upfront?', a: 'No. Schools pay nothing upfront. The ₦2,000 is deducted automatically at payment time, only on the first payment per student each term.' },
  { q: 'Does SchoolPadi hold our money?', a: 'Never. Paystack splits every payment automatically and settles your school’s share directly to your bank account, usually the next day (T+1).' },
  { q: 'Is there any extra charge to parents?', a: 'No. Parents pay your school fee only. The ₦2,000 comes out of the collected amount on the school side, not as an added charge to the parent.' },
  { q: 'Can parents pay in instalments?', a: 'Yes. Parents can pay fees in parts across the term, and you can track every payment on your live dashboard.' },
  { q: 'How do parents find our school?', a: 'Every school gets a unique School Code. Parents simply enter it, link their child, and start paying in seconds.' },
]

export default function PricingPage() {
  return (
    <main className="relative overflow-hidden bg-background">
      <Navbar />

      {/* Hero */}
      <section className="pt-28 sm:pt-36 pb-10 text-center">
        <Container size="md">
          <FadeIn>
            <span className="inline-block px-4 py-1.5 rounded-full bg-green-50 text-green-700 text-sm font-semibold mb-4">Pricing</span>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-display font-extrabold tracking-tight text-foreground">
              Simple pricing. <span className="text-gradient">Unlimited students.</span>
            </h1>
            <p className="mt-5 text-lg text-muted-foreground">
              ₦2,000 per student, per term — or just ₦1,800 once you pass 500 students. No subscription, no setup fee, nothing upfront.
            </p>
          </FadeIn>
        </Container>
      </section>

      {/* Two price cards */}
      <Section className="pt-6">
        <Container size="lg">
          <Stagger className="grid md:grid-cols-2 gap-6 lg:gap-8 items-stretch max-w-4xl mx-auto">
            {plans.map((plan) => (
              <StaggerItem key={plan.name}>
                <HoverLift>
                  <div className={`relative h-full rounded-3xl p-8 flex flex-col border ${plan.popular ? 'bg-gradient-to-b from-green-50 to-white border-green-200 ring-2 ring-primary shadow-xl shadow-primary/10' : 'bg-gradient-to-b from-amber-50 to-white border-amber-200'}`}>
                    {plan.popular && (
                      <div className="absolute -top-4 left-1/2 -translate-x-1/2">
                        <span className="px-4 py-1.5 rounded-full bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wide shadow-lg">Most Popular</span>
                      </div>
                    )}
                    <div className="w-14 h-14 rounded-2xl bg-white shadow-sm flex items-center justify-center mb-5">
                      <plan.icon className={`w-7 h-7 ${plan.popular ? 'text-primary' : 'text-amber-600'}`} />
                    </div>
                    <h3 className="text-xl font-bold text-foreground">{plan.name}</h3>
                    <div className="mt-4 mb-2">
                      <span className="text-5xl font-display font-extrabold text-foreground">{plan.price}</span>
                      <span className="text-muted-foreground text-sm ml-1">per student / term</span>
                    </div>
                    <p className={`text-sm font-semibold mb-6 ${plan.popular ? 'text-primary' : 'text-amber-700'}`}>{plan.note} &bull; no upfront cost</p>
                    <ul className="space-y-3 mb-8 flex-1">
                      {included.map((p) => (
                        <li key={p} className="flex items-start gap-3 text-sm">
                          <Check className={`w-5 h-5 mt-0.5 flex-shrink-0 ${plan.popular ? 'text-primary' : 'text-amber-600'}`} />
                          <span className="text-foreground/80">{p}</span>
                        </li>
                      ))}
                    </ul>
                    <Button asChild size="lg" className={`w-full rounded-full font-semibold ${plan.popular ? 'bg-primary hover:bg-primary/90 text-primary-foreground' : 'bg-foreground hover:bg-foreground/90 text-white'}`}>
                      <Link href="/enquiry">Register Your School <ArrowRight className="w-5 h-5 ml-2" /></Link>
                    </Button>
                  </div>
                </HoverLift>
              </StaggerItem>
            ))}
          </Stagger>
        </Container>
      </Section>

      {/* How the money flows */}
      <Section className="bg-gradient-to-b from-green-50/40 to-transparent">
        <Container size="lg">
          <FadeIn>
            <div className="text-center max-w-2xl mx-auto mb-12">
              <h2 className="text-3xl sm:text-4xl font-display font-extrabold text-foreground">How the money flows</h2>
              <p className="mt-3 text-muted-foreground">Powered by Paystack. Your school’s money never passes through SchoolPadi.</p>
            </div>
          </FadeIn>
          <Stagger className="grid sm:grid-cols-3 gap-6">
            {flow.map((f) => (
              <StaggerItem key={f.title}>
                <HoverLift>
                  <div className="h-full rounded-2xl bg-white border border-primary/10 shadow-sm p-7">
                    <div className="w-12 h-12 rounded-xl bg-green-50 flex items-center justify-center mb-5">
                      <f.icon className="w-6 h-6 text-primary" />
                    </div>
                    <h3 className="text-lg font-bold text-foreground mb-2">{f.title}</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">{f.text}</p>
                  </div>
                </HoverLift>
              </StaggerItem>
            ))}
          </Stagger>
        </Container>
      </Section>

      {/* Get started steps */}
      <Section>
        <Container size="xl">
          <FadeIn>
            <div className="max-w-2xl mb-12">
              <span className="inline-block px-4 py-1.5 rounded-full bg-amber-50 text-amber-700 text-sm font-semibold mb-4">Getting Started</span>
              <h2 className="text-3xl sm:text-4xl font-display font-extrabold text-foreground">Go live in four easy steps.</h2>
            </div>
          </FadeIn>
          <Stagger className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {steps.map((s, i) => (
              <StaggerItem key={s.title}>
                <HoverLift>
                  <div className="h-full rounded-2xl bg-white border border-primary/10 shadow-sm p-7">
                    <div className="flex items-center justify-between mb-5">
                      <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
                        <s.icon className="w-6 h-6 text-primary" />
                      </div>
                      <span className="text-4xl font-display font-black text-muted-foreground/10">{`0${i + 1}`}</span>
                    </div>
                    <h3 className="text-base font-bold text-foreground mb-2">{s.title}</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">{s.text}</p>
                  </div>
                </HoverLift>
              </StaggerItem>
            ))}
          </Stagger>
        </Container>
      </Section>

      {/* FAQ */}
      <Section className="bg-gradient-to-b from-transparent to-green-50/40">
        <Container size="md">
          <FadeIn>
            <div className="text-center mb-10">
              <h2 className="text-3xl sm:text-4xl font-display font-extrabold text-foreground">Questions, answered</h2>
            </div>
          </FadeIn>
          <FadeIn>
            <Accordion type="single" collapsible className="rounded-2xl bg-white border border-primary/10 shadow-sm px-6">
              {faqs.map((f, i) => (
                <AccordionItem key={f.q} value={`item-${i}`}>
                  <AccordionTrigger className="text-left text-base font-semibold text-foreground hover:no-underline">{f.q}</AccordionTrigger>
                  <AccordionContent className="text-muted-foreground leading-relaxed">{f.a}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </FadeIn>
          <FadeIn>
            <div className="mt-10 text-center">
              <Button asChild size="lg" className="rounded-full bg-primary hover:bg-primary/90 px-10">
                <Link href="/enquiry">Get Started Today <ArrowRight className="w-5 h-5 ml-2" /></Link>
              </Button>
            </div>
          </FadeIn>
        </Container>
      </Section>

      <Footer />
    </main>
  )
}
