'use client'

import { Container } from '@/components/layouts/container'
import { Section } from '@/components/layouts/section'
import { FadeIn, Stagger, StaggerItem } from '@/components/ui/animate'
import { Star, Quote } from 'lucide-react'

const testimonials = [
  {
    name: 'Mrs. Funke Adeyemi',
    role: 'Principal',
    school: 'Greenleaf Academy, Lagos',
    text: 'Before SchoolPadi, our bursar was overwhelmed every resumption week. Now parents pay from home and we see every payment instantly — straight in our bank account.',
    initials: 'FA',
    color: 'bg-green-100 text-green-700',
  },
  {
    name: 'Mr. Chukwudi Okafor',
    role: 'Proprietor',
    school: 'Bright Stars College, Enugu',
    text: 'The parent portal reduced our defaulters by 60%. Reminders go out automatically, so parents never forget a deadline. It has transformed how we collect fees.',
    initials: 'CO',
    color: 'bg-amber-100 text-amber-700',
  },
]

export function Testimonials() {
  return (
    <Section id="testimonials" className="bg-card">
      <Container size="xl">
        <FadeIn>
          <div className="text-center max-w-2xl mx-auto mb-16">
            <span className="inline-block px-4 py-1.5 rounded-full bg-amber-50 text-amber-700 text-sm font-semibold mb-4">
              Testimonials
            </span>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-display font-extrabold tracking-tight text-foreground">
              Loved by <span className="text-amber-500">School Owners</span>
            </h2>
            <p className="mt-4 text-lg text-muted-foreground">
Join hundreds of Nigerian schools already collecting fees with SchoolPadi.
            </p>
          </div>
        </FadeIn>

        <Stagger className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
          {testimonials.map((t) => (
            <StaggerItem key={t.name}>
              <div className="relative rounded-2xl bg-card border p-8 hover:shadow-lg transition-all duration-300 h-full flex flex-col">
                <Quote className="w-10 h-10 text-primary/10 mb-4" />
                <div className="flex gap-1 mb-4">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star key={s} className="w-4 h-4 fill-amber-400 text-amber-400" />
                  ))}
                </div>
                <p className="text-foreground/80 text-sm leading-relaxed flex-1">
                  "{t.text}"
                </p>
                <div className="flex items-center gap-3 mt-6 pt-6 border-t">
                  <div className={`w-11 h-11 rounded-full ${t.color} flex items-center justify-center font-bold text-sm`}>
                    {t.initials}
                  </div>
                  <div>
                    <p className="font-semibold text-foreground text-sm">{t.name}</p>
                    <p className="text-xs text-muted-foreground">{t.role}, {t.school}</p>
                  </div>
                </div>
              </div>
            </StaggerItem>
          ))}
        </Stagger>
      </Container>
    </Section>
  )
}
