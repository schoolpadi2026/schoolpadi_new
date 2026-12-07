import Image from 'next/image'
import Link from 'next/link'
import { Navbar } from '@/components/landing/navbar'
import { Footer } from '@/components/landing/footer'
import { Container } from '@/components/layouts/container'
import { Section } from '@/components/layouts/section'
import { FadeIn, SlideIn, Stagger, StaggerItem, HoverLift } from '@/components/ui/animate'
import { Button } from '@/components/ui/button'
import { Sparkles, ShieldCheck, MapPin, Eye, HandHeart, Target, Quote, ArrowRight } from 'lucide-react'

export const metadata = {
  title: 'About SchoolPadi — Built in Nigeria, for Nigerian Schools',
  description: 'Why SchoolPadi exists: our story, mission, vision and values as we digitise school management for Nigerian schools.',
}

const values = [
  { icon: Sparkles, title: 'Simplicity', text: 'If a busy proprietor cannot use it in minutes, we have not finished building it.' },
  { icon: ShieldCheck, title: 'Reliability', text: 'Your records are safe, backed up daily and ready whenever you need them.' },
  { icon: MapPin, title: 'Local First', text: 'Designed around Nigerian terms, classes, assessments and the Naira.' },
  { icon: Eye, title: 'Transparency', text: 'Honest pricing and clear data. No hidden charges, no surprises.' },
  { icon: HandHeart, title: 'Empowerment', text: 'We hand school owners the tools that used to be reserved for the big players.' },
]

const stats = [
  { value: '60,000+', label: 'Registered schools in Nigeria' },
  { value: '1,000', label: 'Schools — our Year-1 target' },
  { value: '₦2B+', label: 'Revenue potential, Year 1' },
  { value: 'Nursery–SSS', label: 'Every level, covered' },
]

export default function AboutPage() {
  return (
    <main className="relative overflow-hidden bg-background">
      <Navbar />

      {/* Hero — asymmetric, image to the right */}
      <section className="pt-28 sm:pt-36 pb-16">
        <Container size="xl">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            <SlideIn from="left">
              <span className="inline-block px-4 py-1.5 rounded-full bg-green-50 text-green-700 text-sm font-semibold mb-5">
                Our Story
              </span>
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-display font-extrabold tracking-tight text-foreground leading-[1.05]">
                Built in Nigeria,<br />
                <span className="text-gradient">for Nigerian schools.</span>
              </h1>
              <p className="mt-6 text-lg text-muted-foreground max-w-xl">
                SchoolPadi started with a simple frustration: brilliant Nigerian schools still chasing fees with cash, exercise-book records and endless resumption-week queues. We decided to change that &mdash; with one simple way for parents to pay and for schools to get paid, straight to the bank.
              </p>
              <div className="mt-8 flex flex-wrap gap-4">
                <Button asChild size="lg" className="rounded-full bg-primary hover:bg-primary/90 px-8">
                  <Link href="/enquiry">Partner With Us <ArrowRight className="w-5 h-5 ml-2" /></Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="rounded-full px-8">
                  <Link href="/pricing">See Pricing</Link>
                </Button>
              </div>
            </SlideIn>
            <SlideIn from="right">
              <div className="relative aspect-[16/11] rounded-3xl overflow-hidden shadow-2xl ring-1 ring-primary/10">
                <Image src="https://cdn.abacus.ai/images/33266f2e-9864-43f8-bb11-22a9f0ae3706.png" alt="Nigerian students collaborating with laptops in a bright classroom" fill className="object-cover" />
              </div>
            </SlideIn>
          </div>
        </Container>
      </section>

      {/* Stats strip */}
      <Section className="py-10">
        <Container size="xl">
          <Stagger className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {stats.map((s) => (
              <StaggerItem key={s.label}>
                <div className="rounded-2xl bg-white border border-primary/10 shadow-sm p-6 text-center h-full">
                  <p className="text-3xl sm:text-4xl font-display font-extrabold text-primary">{s.value}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{s.label}</p>
                </div>
              </StaggerItem>
            ))}
          </Stagger>
        </Container>
      </Section>

      {/* Mission + Vision */}
      <Section className="bg-gradient-to-b from-green-50/40 to-transparent">
        <Container size="lg">
          <div className="grid md:grid-cols-2 gap-6">
            <FadeIn>
              <div className="h-full rounded-3xl bg-white border border-primary/10 shadow-sm p-8">
                <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mb-5">
                  <Target className="w-6 h-6 text-primary" />
                </div>
                <h2 className="text-2xl font-display font-bold text-foreground mb-3">Our Mission</h2>
                <p className="text-muted-foreground leading-relaxed">
                  To make school fee payments effortless for every Nigerian school and parent &mdash; schools get paid directly, parents pay with ease, regardless of size or budget.
                </p>
              </div>
            </FadeIn>
            <FadeIn delay={0.1}>
              <div className="h-full rounded-3xl bg-foreground text-white shadow-lg p-8">
                <div className="w-12 h-12 rounded-xl bg-amber-500/20 flex items-center justify-center mb-5">
                  <Eye className="w-6 h-6 text-amber-400" />
                </div>
                <h2 className="text-2xl font-display font-bold mb-3">Our Vision</h2>
                <p className="text-white/70 leading-relaxed">
                  To become the most trusted way Nigerian schools collect fees and connect with parents &mdash; starting right here at home, across the country's 60,000+ schools.
                </p>
              </div>
            </FadeIn>
          </div>
        </Container>
      </Section>

      {/* Values */}
      <Section>
        <Container size="xl">
          <FadeIn>
            <div className="max-w-2xl mb-14">
              <span className="inline-block px-4 py-1.5 rounded-full bg-amber-50 text-amber-700 text-sm font-semibold mb-4">What We Stand For</span>
              <h2 className="text-3xl sm:text-4xl font-display font-extrabold text-foreground">Five values guide every decision we make.</h2>
            </div>
          </FadeIn>
          <Stagger className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {values.map((v) => (
              <StaggerItem key={v.title}>
                <HoverLift>
                  <div className="h-full rounded-2xl bg-white border border-primary/10 shadow-sm p-7">
                    <div className="w-12 h-12 rounded-xl bg-green-50 flex items-center justify-center mb-5">
                      <v.icon className="w-6 h-6 text-primary" />
                    </div>
                    <h3 className="text-lg font-bold text-foreground mb-2">{v.title}</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">{v.text}</p>
                  </div>
                </HoverLift>
              </StaggerItem>
            ))}
          </Stagger>
        </Container>
      </Section>

      {/* Proprietor quote band */}
      <Section className="bg-gradient-to-br from-primary to-green-800 text-white">
        <Container size="xl">
          <div className="grid lg:grid-cols-5 gap-10 items-center">
            <SlideIn from="left" className="lg:col-span-2">
              <div className="relative aspect-[4/3] rounded-3xl overflow-hidden shadow-2xl ring-4 ring-white/10">
                <Image src="https://cdn.abacus.ai/images/a54abb6b-8e47-463f-ac56-aae5426950bb.png" alt="Nigerian school proprietor holding a tablet in a modern office" fill className="object-cover" />
              </div>
            </SlideIn>
            <SlideIn from="right" className="lg:col-span-3">
              <Quote className="w-12 h-12 text-amber-400 mb-4" />
              <p className="text-2xl sm:text-3xl font-display font-semibold leading-snug">
                &ldquo;Running a school should feel like leading, not drowning in paperwork. We build SchoolPadi so proprietors can spend their energy where it matters &mdash; the children.&rdquo;
              </p>
              <p className="mt-6 text-white/70">&mdash; The SchoolPadi Team</p>
            </SlideIn>
          </div>
        </Container>
      </Section>

      {/* CTA */}
      <Section>
        <Container size="md">
          <FadeIn>
            <div className="rounded-3xl bg-white border border-primary/10 shadow-lg p-10 text-center">
              <h2 className="text-3xl font-display font-extrabold text-foreground">Ready to run your school the smart way?</h2>
              <p className="mt-3 text-muted-foreground">Tell us about your school and our team will set you up.</p>
              <Button asChild size="lg" className="mt-7 rounded-full bg-primary hover:bg-primary/90 px-10">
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
