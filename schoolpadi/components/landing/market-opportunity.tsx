'use client'

import { Container } from '@/components/layouts/container'
import { Section } from '@/components/layouts/section'
import { FadeIn, SlideIn, Stagger, StaggerItem } from '@/components/ui/animate'
import { TrendingUp, Target, Megaphone, Banknote, MessageSquare, Users, Share2, MapPin } from 'lucide-react'

const metrics = [
  { value: '60,000+', label: 'Registered Schools in Nigeria', icon: Target },
  { value: 'Millions', label: 'Parents Paying Fees Manually', icon: Users },
  { value: '1,000', label: 'Target Schools — Year 1', icon: TrendingUp },
  { value: '₦2B+', label: 'Revenue Potential — Year 1', icon: Banknote },
]

const revenueStreams = [
  '₦2,000 per student, per term (platform fee)',
  'Unlimited students per school',
  'Deducted automatically at payment time',
  'Powered by Paystack split payments',
]

const goToMarket = [
  { icon: MessageSquare, text: 'School Owner WhatsApp Groups' },
  { icon: Share2, text: 'Referral Program — ₦5,000 per school referred' },
  { icon: MapPin, text: 'Direct Sales Reps in Lagos, Abuja & PH' },
  { icon: Megaphone, text: 'Facebook/Instagram Ads targeting school owners' },
]

export function MarketOpportunity() {
  return (
    <Section id="market" className="hero-gradient text-white">
      <Container size="xl">
        <FadeIn>
          <div className="text-center max-w-2xl mx-auto mb-16">
            <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/10 border border-white/20 text-white/90 text-sm font-semibold mb-4">
              <TrendingUp className="w-4 h-4" />
              Market Opportunity
            </span>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-display font-extrabold tracking-tight">
              A Massive, <span className="text-amber-400">Untapped</span> Market
            </h2>
            <p className="mt-4 text-lg text-white/60">
Nigeria has 60,000+ registered schools, and millions of parents still pay fees manually every term. The opportunity to make payments effortless is enormous.
            </p>
          </div>
        </FadeIn>

        {/* Key metrics */}
        <Stagger className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-16">
          {metrics.map((m) => (
            <StaggerItem key={m.label}>
              <div className="rounded-2xl bg-white/5 backdrop-blur border border-white/10 p-6 text-center hover:bg-white/10 transition-colors">
                <m.icon className="w-8 h-8 text-amber-400 mx-auto mb-3" />
                <p className="text-3xl font-display font-extrabold">{m.value}</p>
                <p className="text-sm text-white/80 mt-1">{m.label}</p>
              </div>
            </StaggerItem>
          ))}
        </Stagger>

        <div className="grid lg:grid-cols-2 gap-8">
          {/* Revenue streams */}
          <SlideIn from="left">
            <div className="rounded-2xl bg-white/5 backdrop-blur border border-white/10 p-8">
              <h3 className="text-xl font-bold mb-6 flex items-center gap-3">
                <Banknote className="w-6 h-6 text-amber-400" />
                Revenue Streams
              </h3>
              <ul className="space-y-4">
                {revenueStreams.map((r, i) => (
                  <li key={i} className="flex items-start gap-3">
                    <div className="w-7 h-7 rounded-lg bg-amber-500/20 flex items-center justify-center flex-shrink-0 mt-0.5">
                      <span className="text-xs font-bold text-amber-400">{i + 1}</span>
                    </div>
                    <span className="text-white/80">{r}</span>
                  </li>
                ))}
              </ul>
            </div>
          </SlideIn>

          {/* Go-to-market */}
          <SlideIn from="right">
            <div className="rounded-2xl bg-white/5 backdrop-blur border border-white/10 p-8">
              <h3 className="text-xl font-bold mb-6 flex items-center gap-3">
                <Megaphone className="w-6 h-6 text-amber-400" />
                Go-to-Market Strategy
              </h3>
              <ul className="space-y-4">
                {goToMarket.map((g, i) => (
                  <li key={i} className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center flex-shrink-0">
                      <g.icon className="w-5 h-5 text-white/70" />
                    </div>
                    <span className="text-white/80">{g.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          </SlideIn>
        </div>
      </Container>
    </Section>
  )
}
