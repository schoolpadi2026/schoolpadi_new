'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Navbar } from '@/components/landing/navbar'
import { Footer } from '@/components/landing/footer'
import { Container } from '@/components/layouts/container'
import { Section } from '@/components/layouts/section'
import { SlideIn, FadeIn } from '@/components/ui/animate'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select'
import { toast } from 'sonner'
import { Clock, ShieldCheck, Headphones, CheckCircle2, PartyPopper, ArrowRight } from 'lucide-react'
import { registerSchool } from '@/lib/registration-api'
import { SchoolPadiApiError } from '@/lib/schoolpadi-auth-api'

export default function EnquiryPage() {
  const [form, setForm] = useState({ school: '', contact: '', email: '', phone: '', level: '', students: '', source: '', message: '' })
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(false)
  const [emailPending, setEmailPending] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.school || !form.contact || !form.email || !form.phone) {
      toast.error('Please fill in school name, contact name, email and phone.')
      return
    }
    setSubmitting(true)
    setSubmitError(null)
    try {
      const result = await registerSchool(form)
      setEmailPending(result.emailStatus === 'pending')
      setDone(true)
      toast.success(result.emailStatus === 'sent' ? 'School registered. Login details were sent to your email.' : 'School registered. Login details are queued for email delivery.')
    } catch (error) {
      const message = error instanceof SchoolPadiApiError
        ? error.message
        : 'Unable to complete registration. Please try again.'
      setSubmitError(message)
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  const badges = [
    { icon: Clock, text: 'Setup in 15 minutes' },
    { icon: ShieldCheck, text: 'No long contracts' },
    { icon: Headphones, text: 'Local support team' },
  ]

  return (
    <main className="relative overflow-hidden bg-background">
      <Navbar />

      <Section className="pt-28 sm:pt-36">
        <Container size="xl">
          <div className="grid lg:grid-cols-2 gap-10 lg:gap-16 items-center">
            {/* Left: image + copy */}
            <SlideIn from="left">
              <span className="inline-block px-4 py-1.5 rounded-full bg-amber-50 text-amber-700 text-sm font-semibold mb-4">Get Started</span>
              <h1 className="text-4xl sm:text-5xl font-display font-extrabold tracking-tight text-foreground leading-[1.05]">
                Let&rsquo;s get your <span className="text-gradient">school online.</span>
              </h1>
              <p className="mt-5 text-lg text-muted-foreground max-w-lg">
                Fill in a few details to register your school. Administrator sign-in details will be sent to the email address you provide.
              </p>
              <div className="mt-8 relative aspect-square max-w-sm rounded-3xl overflow-hidden shadow-2xl ring-1 ring-primary/10">
                <Image src="https://cdn.abacus.ai/images/6f18420e-1b1b-4021-8383-35153b1fc954.png" alt="Cheerful Nigerian school boy with a backpack giving a thumbs up" fill className="object-cover" />
              </div>
              <div className="mt-6 flex flex-wrap gap-4">
                {badges.map((b) => (
                  <span key={b.text} className="flex items-center gap-2 text-sm font-medium text-foreground/80">
                    <b.icon className="w-4 h-4 text-primary" /> {b.text}
                  </span>
                ))}
              </div>
            </SlideIn>

            {/* Right: form or success */}
            <SlideIn from="right">
              {done ? (
                <FadeIn>
                  <div className="rounded-3xl bg-white border border-primary/10 shadow-lg p-10 text-center">
                    <div className="w-16 h-16 rounded-full bg-green-50 flex items-center justify-center mx-auto mb-5">
                      <PartyPopper className="w-8 h-8 text-primary" />
                    </div>
                    <h2 className="text-2xl font-display font-bold text-foreground">Thank you, {form.contact.split(' ')[0] || 'friend'}!</h2>
                    <p className="mt-3 text-muted-foreground">
                      {emailPending
                        ? <>Your school account for <span className="font-semibold text-foreground">{form.school}</span> has been created. Login details are queued and will be emailed to {form.email} shortly.</>
                        : <>Your school account for <span className="font-semibold text-foreground">{form.school}</span> is ready. Sign-in details have been emailed to {form.email}. You will be asked to change the temporary password at first login.</>}
                    </p>
                    <div className="mt-7 flex flex-col sm:flex-row gap-3 justify-center">
                      <Button asChild className="rounded-full bg-primary hover:bg-primary/90">
                        <Link href="/">Back to Home</Link>
                      </Button>
                      <Button asChild variant="outline" className="rounded-full">
                        <Link href="/admin/login">Preview the Admin Portal <ArrowRight className="w-4 h-4 ml-2" /></Link>
                      </Button>
                    </div>
                  </div>
                </FadeIn>
              ) : (
                <div className="rounded-3xl bg-white border border-primary/10 shadow-lg p-8">
                  <form onSubmit={handleSubmit} className="space-y-5">
                    <div className="grid sm:grid-cols-2 gap-5">
                      <div className="space-y-2">
                        <Label htmlFor="school">School name *</Label>
                        <Input id="school" value={form.school} onChange={(e) => set('school', e.target.value)} placeholder="Bright Futures Academy" />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="contact">Your name *</Label>
                        <Input id="contact" value={form.contact} onChange={(e) => set('contact', e.target.value)} placeholder="Proprietor / contact" />
                      </div>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-5">
                      <div className="space-y-2">
                        <Label htmlFor="email">Email *</Label>
                        <Input id="email" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="you@school.com" />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="phone">Phone *</Label>
                        <Input id="phone" value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+234 ..." />
                      </div>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-5">
                      <div className="space-y-2">
                        <Label>School level</Label>
                        <Select value={form.level} onValueChange={(v) => set('level', v)}>
                          <SelectTrigger><SelectValue placeholder="Select level" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="nursery">Nursery</SelectItem>
                            <SelectItem value="primary">Primary</SelectItem>
                            <SelectItem value="jss">Junior Secondary (JSS)</SelectItem>
                            <SelectItem value="sss">Senior Secondary (SSS)</SelectItem>
                            <SelectItem value="mixed">Mixed / All levels</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="students">Approx. students</Label>
                        <Input id="students" value={form.students} onChange={(e) => set('students', e.target.value)} placeholder="e.g. 250" />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label>How did you hear about us?</Label>
                      <Select value={form.source} onValueChange={(v) => set('source', v)}>
                        <SelectTrigger><SelectValue placeholder="Select one" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="whatsapp">WhatsApp group</SelectItem>
                          <SelectItem value="referral">Referral from another school</SelectItem>
                          <SelectItem value="social">Social media</SelectItem>
                          <SelectItem value="search">Google search</SelectItem>
                          <SelectItem value="other">Other</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="message">Anything else?</Label>
                      <Textarea id="message" rows={3} value={form.message} onChange={(e) => set('message', e.target.value)} placeholder="Optional" />
                    </div>
                    {submitError && <p role="alert" className="text-sm text-rose-600">{submitError}</p>}
                    <Button type="submit" size="lg" disabled={submitting} className="w-full rounded-full bg-primary hover:bg-primary/90">
                      {submitting ? 'Submitting...' : <>Submit Enquiry <CheckCircle2 className="w-4 h-4 ml-2" /></>}
                    </Button>
                  </form>
                </div>
              )}
            </SlideIn>
          </div>
        </Container>
      </Section>

      <Footer />
    </main>
  )
}
