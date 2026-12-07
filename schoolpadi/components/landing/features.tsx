'use client'

import { Container } from '@/components/layouts/container'
import { Section } from '@/components/layouts/section'
import { FadeIn, Stagger, StaggerItem } from '@/components/ui/animate'
import {
  Users, ClipboardList, PenSquare, CalendarCheck,
  Wallet, GraduationCap, BarChart3, ShieldCheck,
} from 'lucide-react'

const features = [
  {
    icon: Users,
    title: 'Student Records',
    description: 'Keep every student\'s profile, class and admission details in one secure place. No more dusty files or lost registers.',
    gradient: 'from-green-500 to-emerald-600',
  },
  {
    icon: ClipboardList,
    title: 'Results & Report Cards',
    description: 'Enter scores once and SchoolPadi computes grades, positions and term report cards — ready for parents to view.',
    gradient: 'from-blue-500 to-indigo-600',
  },
  {
    icon: PenSquare,
    title: 'Online CBT Exams',
    description: 'Run computer-based tests right on the student portal. Students answer objective questions and get scored instantly.',
    gradient: 'from-purple-500 to-violet-600',
  },
  {
    icon: CalendarCheck,
    title: 'Attendance Tracking',
    description: 'Mark daily attendance per class in seconds and watch attendance rates across the whole school at a glance.',
    gradient: 'from-teal-500 to-cyan-600',
  },
  {
    icon: Wallet,
    title: 'School Fees Made Easy',
    description: 'Parents pay fees by card, transfer or USSD. Paystack settles the money straight to your school\'s bank, T+1.',
    gradient: 'from-amber-500 to-orange-600',
  },
  {
    icon: GraduationCap,
    title: 'Parent & Student Portals',
    description: 'Parents and students log in to see results, bills, timetables, attendance and exams — all in one clean portal.',
    gradient: 'from-pink-500 to-rose-600',
  },
  {
    icon: BarChart3,
    title: 'Live Admin Dashboard',
    description: 'See enrolment, fees collected, exam performance and attendance update in real time from any device, anywhere.',
    gradient: 'from-orange-500 to-red-500',
  },
  {
    icon: ShieldCheck,
    title: 'Secure & Trusted',
    description: 'Bank-grade security with Paystack-powered payments. Your school\'s data and your parents\' money stay safe.',
    gradient: 'from-green-600 to-lime-500',
  },
]

export function Features() {
  return (
    <Section id="features">
      <Container size="xl">
        <FadeIn>
          <div className="text-center max-w-2xl mx-auto mb-16">
            <span className="inline-block px-4 py-1.5 rounded-full bg-primary/10 text-primary text-sm font-semibold mb-4">
              Features
            </span>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-display font-extrabold tracking-tight text-foreground">
              Everything Your School Needs,{' '}
              <span className="text-gradient">In One Place</span>
            </h2>
            <p className="mt-4 text-lg text-muted-foreground">
              From records and results to online exams, attendance and fees &mdash; SchoolPadi digitalizes the whole administrative side of your school.
            </p>
          </div>
        </FadeIn>

        <Stagger className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {features.map((feature) => (
            <StaggerItem key={feature.title}>
              <div className="group relative rounded-2xl bg-card border p-6 hover:shadow-xl transition-all duration-300 hover:-translate-y-1.5 h-full overflow-hidden">
                {/* Gradient overlay on hover */}
                <div className={`absolute inset-0 bg-gradient-to-br ${feature.gradient} opacity-0 group-hover:opacity-[0.03] transition-opacity duration-500`} />
                <div className="relative">
                  <div className={`w-12 h-12 rounded-xl bg-gradient-to-br ${feature.gradient} flex items-center justify-center mb-5 shadow-lg group-hover:scale-110 transition-transform duration-300`}>
                    <feature.icon className="w-6 h-6 text-white" />
                  </div>
                  <h3 className="text-base font-bold text-foreground mb-2">{feature.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{feature.description}</p>
                </div>
              </div>
            </StaggerItem>
          ))}
        </Stagger>
      </Container>
    </Section>
  )
}
