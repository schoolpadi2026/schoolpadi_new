'use client'

import Link from 'next/link'
import { Navbar } from '@/components/landing/navbar'
import { Footer } from '@/components/landing/footer'
import { Container } from '@/components/layouts/container'
import { FadeIn, Stagger, StaggerItem, HoverLift } from '@/components/ui/animate'
import { Shield, User, ArrowRight } from 'lucide-react'

export default function LoginChooserPage() {
  const options = [
    {
      icon: Shield,
      title: "I'm a School Admin",
      sub: 'Proprietors, principals & staff',
      desc: 'Manage students, results, fees, attendance and your whole school from one dashboard.',
      href: '/admin/login',
      accent: 'bg-primary/10 text-primary',
      btn: 'bg-primary hover:bg-primary/90 text-primary-foreground',
    },
    {
      icon: User,
      title: "I'm a Student",
      sub: 'Learners & their parents',
      desc: 'Check your results, timetable, attendance and current bill anytime, anywhere.',
      href: '/student/login',
      accent: 'bg-amber-100 text-amber-600',
      btn: 'bg-amber-500 hover:bg-amber-600 text-white',
    },
  ]

  return (
    <main className="relative min-h-screen flex flex-col bg-gradient-to-b from-green-50/60 to-background">
      <Navbar />
      <section className="flex-1 flex items-center pt-28 pb-16">
        <Container size="lg">
          <FadeIn>
            <div className="text-center max-w-xl mx-auto mb-12">
              <h1 className="text-4xl sm:text-5xl font-display font-extrabold text-foreground">Welcome back 👋</h1>
              <p className="mt-4 text-lg text-muted-foreground">Who&rsquo;s signing in today? Choose how you&rsquo;d like to continue.</p>
            </div>
          </FadeIn>
          <Stagger className="grid sm:grid-cols-2 gap-6 max-w-3xl mx-auto">
            {options.map((o) => (
              <StaggerItem key={o.title}>
                <HoverLift>
                  <Link href={o.href} className="block h-full">
                    <div className="h-full rounded-3xl bg-white border border-primary/10 shadow-sm hover:shadow-xl transition-shadow p-8 flex flex-col">
                      <div className={`w-14 h-14 rounded-2xl ${o.accent} flex items-center justify-center mb-6`}>
                        <o.icon className="w-7 h-7" />
                      </div>
                      <h2 className="text-xl font-bold text-foreground">{o.title}</h2>
                      <p className="text-sm font-medium text-primary mt-1">{o.sub}</p>
                      <p className="text-sm text-muted-foreground mt-3 flex-1 leading-relaxed">{o.desc}</p>
                      <span className={`mt-6 inline-flex items-center justify-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold ${o.btn}`}>
                        Continue <ArrowRight className="w-4 h-4" />
                      </span>
                    </div>
                  </Link>
                </HoverLift>
              </StaggerItem>
            ))}
          </Stagger>
          <FadeIn>
            <p className="text-center mt-10 text-sm text-muted-foreground">
              New school? <Link href="/enquiry" className="text-primary font-semibold hover:underline">Start an enquiry</Link>
            </p>
          </FadeIn>
        </Container>
      </section>
      <Footer />
    </main>
  )
}
