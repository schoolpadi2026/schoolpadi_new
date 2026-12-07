'use client'

import { Container } from '@/components/layouts/container'
import { Section } from '@/components/layouts/section'
import { FadeIn, Stagger, StaggerItem } from '@/components/ui/animate'
import { Banknote, Calculator, Clock, Receipt, AlertTriangle, EyeOff } from 'lucide-react'

const painPoints = [
  {
    icon: Banknote,
    title: 'Cash at the Gate',
    description: 'Long queues every resumption week, cash changing hands, and the risk of money going missing before it reaches the bank.',
    color: 'bg-red-50 text-red-500 border-red-100',
  },
  {
    icon: Calculator,
    title: 'Manual Fee Tracking',
    description: 'Exercise books tracking who paid and who hasn\'t. Money gets lost. Parents deny paying. Your bursar is overwhelmed.',
    color: 'bg-orange-50 text-orange-500 border-orange-100',
  },
  {
    icon: Clock,
    title: 'Late Payments & Defaulters',
    description: 'Parents forget deadlines, fees come in late, and chasing every balance by phone eats up your whole term.',
    color: 'bg-yellow-50 text-yellow-600 border-yellow-100',
  },
  {
    icon: Receipt,
    title: 'Lost Receipts & Disputes',
    description: 'Handwritten receipts go missing and arguments start over who paid what. No clear record, no easy answer.',
    color: 'bg-purple-50 text-purple-500 border-purple-100',
  },
  {
    icon: AlertTriangle,
    title: 'Resumption-Week Chaos',
    description: 'The bursar drowns in payments, reconciliation drags on for days, and the bank statement never quite matches.',
    color: 'bg-pink-50 text-pink-500 border-pink-100',
  },
  {
    icon: EyeOff,
    title: 'No Visibility',
    description: 'No live picture of how much has been collected, who is owing, or when the money actually hits your account.',
    color: 'bg-blue-50 text-blue-500 border-blue-100',
  },
]

export function Problems() {
  return (
    <Section id="problems" className="bg-card">
      <Container size="xl">
        <FadeIn>
          <div className="text-center max-w-2xl mx-auto mb-16">
            <span className="inline-block px-4 py-1.5 rounded-full bg-red-50 text-red-600 text-sm font-semibold mb-4">
              The Problem
            </span>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-display font-extrabold tracking-tight text-foreground">
              Sound <span className="text-red-500">Familiar</span>?
            </h2>
            <p className="mt-4 text-lg text-muted-foreground">
Every term, Nigerian schools face the same fee-collection headaches. It doesn't have to be this way.
            </p>
          </div>
        </FadeIn>

        <Stagger className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {painPoints.map((pain) => (
            <StaggerItem key={pain.title}>
              <div className="group relative rounded-2xl bg-card border p-6 hover:shadow-lg transition-all duration-300 hover:-translate-y-1 h-full">
                <div className={`w-14 h-14 rounded-xl ${pain.color} border flex items-center justify-center mb-5`}>
                  <pain.icon className="w-7 h-7" />
                </div>
                <h3 className="text-lg font-bold text-foreground mb-2">{pain.title}</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">{pain.description}</p>
              </div>
            </StaggerItem>
          ))}
        </Stagger>
      </Container>
    </Section>
  )
}
