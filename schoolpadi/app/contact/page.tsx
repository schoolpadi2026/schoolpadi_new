'use client'

import { useState } from 'react'
import Image from 'next/image'
import { Navbar } from '@/components/landing/navbar'
import { Footer } from '@/components/landing/footer'
import { Container } from '@/components/layouts/container'
import { Section } from '@/components/layouts/section'
import { FadeIn, SlideIn } from '@/components/ui/animate'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import { Phone, Mail, MapPin, Clock, Send, MessageCircle } from 'lucide-react'

export default function ContactPage() {
  const [form, setForm] = useState({ name: '', school: '', email: '', phone: '', message: '' })
  const [submitting, setSubmitting] = useState(false)

  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }))

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name || !form.email || !form.message) {
      toast.error('Please fill in your name, email and message.')
      return
    }
    setSubmitting(true)
    setTimeout(() => {
      setSubmitting(false)
      toast.success('Message sent! Our team will get back to you shortly.')
      setForm({ name: '', school: '', email: '', phone: '', message: '' })
    }, 900)
  }

  const contactCards = [
    { icon: Phone, label: 'Call or WhatsApp', value: '+234 901 621 0154', href: 'tel:+2349016210154' },
    { icon: Mail, label: 'Email us', value: 'hello@schoolpadi.ng', href: 'mailto:hello@schoolpadi.ng' },
    { icon: MapPin, label: 'Head office', value: 'Lagos, Nigeria', href: undefined },
    { icon: Clock, label: 'Support hours', value: 'Mon – Fri, 8am – 5pm', href: undefined },
  ]

  return (
    <main className="relative overflow-hidden bg-background">
      <Navbar />

      {/* Hero banner */}
      <section className="relative pt-16">
        <div className="relative h-64 sm:h-80">
          <Image src="https://cdn.abacus.ai/images/33266f2e-9864-43f8-bb11-22a9f0ae3706.png" alt="Happy Nigerian students in a classroom" fill className="object-cover" />
          <div className="absolute inset-0 bg-gradient-to-r from-green-900/85 to-green-800/60" />
          <div className="absolute inset-0 flex items-center">
            <Container size="xl">
              <FadeIn>
                <span className="inline-block px-4 py-1.5 rounded-full bg-white/15 text-white text-sm font-semibold mb-4 backdrop-blur">We&rsquo;d love to hear from you</span>
                <h1 className="text-4xl sm:text-5xl font-display font-extrabold text-white">Let&rsquo;s talk about your school</h1>
                <p className="mt-3 text-white/85 max-w-xl">Questions, a demo request, or just saying hello &mdash; reach us any way you like. We usually reply within 2 hours during school hours.</p>
              </FadeIn>
            </Container>
          </div>
        </div>
      </section>

      <Section>
        <Container size="xl">
          <div className="grid lg:grid-cols-[0.9fr_1.1fr] gap-10">
            {/* Left: contact info */}
            <SlideIn from="left">
              <div className="grid sm:grid-cols-2 gap-4">
                {contactCards.map((c) => {
                  const inner = (
                    <div className="h-full rounded-2xl bg-white border border-primary/10 shadow-sm p-6 transition-colors hover:border-primary/30">
                      <div className="w-11 h-11 rounded-xl bg-green-50 flex items-center justify-center mb-4">
                        <c.icon className="w-5 h-5 text-primary" />
                      </div>
                      <p className="text-xs uppercase tracking-wide text-muted-foreground font-semibold">{c.label}</p>
                      <p className="mt-1 font-semibold text-foreground" suppressHydrationWarning>{c.value}</p>
                    </div>
                  )
                  return c.href ? <a key={c.label} href={c.href}>{inner}</a> : <div key={c.label}>{inner}</div>
                })}
              </div>
              <div className="mt-4 rounded-2xl bg-gradient-to-br from-primary to-green-800 text-white p-6 flex items-start gap-4">
                <MessageCircle className="w-8 h-8 text-amber-300 flex-shrink-0" />
                <div>
                  <p className="font-bold">Prefer WhatsApp?</p>
                  <p className="text-sm text-white/80 mt-1">Chat with us directly on +234 901 621 0154 for the fastest response during school hours.</p>
                </div>
              </div>
            </SlideIn>

            {/* Right: form */}
            <SlideIn from="right">
              <div className="rounded-3xl bg-white border border-primary/10 shadow-lg p-8">
                <h2 className="text-2xl font-display font-bold text-foreground mb-6">Send us a message</h2>
                <form onSubmit={handleSubmit} className="space-y-5">
                  <div className="grid sm:grid-cols-2 gap-5">
                    <div className="space-y-2">
                      <Label htmlFor="name">Your name *</Label>
                      <Input id="name" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Mrs. Adaeze Okonkwo" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="school">School name</Label>
                      <Input id="school" value={form.school} onChange={(e) => set('school', e.target.value)} placeholder="e.g. Bright Futures Academy" />
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-5">
                    <div className="space-y-2">
                      <Label htmlFor="email">Email *</Label>
                      <Input id="email" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="you@school.com" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="phone">Phone</Label>
                      <Input id="phone" value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+234 ..." />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="message">Message *</Label>
                    <Textarea id="message" rows={5} value={form.message} onChange={(e) => set('message', e.target.value)} placeholder="Tell us how we can help..." />
                  </div>
                  <Button type="submit" size="lg" disabled={submitting} className="w-full rounded-full bg-primary hover:bg-primary/90">
                    {submitting ? 'Sending...' : <>Send Message <Send className="w-4 h-4 ml-2" /></>}
                  </Button>
                </form>
              </div>
            </SlideIn>
          </div>
        </Container>
      </Section>

      <Footer />
    </main>
  )
}
