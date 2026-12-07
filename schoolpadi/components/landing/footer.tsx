'use client'

import Link from 'next/link'
import { GraduationCap, Heart, Mail, Phone, MapPin } from 'lucide-react'

const linkColumns = {
  Explore: [
    { label: 'About Us', href: '/about' },
    { label: 'Features', href: '/#features' },
    { label: 'Pricing', href: '/pricing' },
    { label: 'Contact', href: '/contact' },
  ],
  'Get Started': [
    { label: 'Request a Demo', href: '/enquiry' },
    { label: 'Admin Login', href: '/admin/login' },
    { label: 'Student Login', href: '/student/login' },
  ],
}

export function Footer() {
  return (
    <footer className="bg-foreground text-white/70">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="py-16 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
          <div className="lg:col-span-2">
            <Link href="/" className="flex items-center gap-2 mb-4">
              <div className="w-9 h-9 rounded-lg bg-primary flex items-center justify-center">
                <GraduationCap className="w-5 h-5 text-white" />
              </div>
              <span className="text-xl font-display font-bold text-white">
                School<span className="text-amber-400">Padi</span>
              </span>
            </Link>
            <p className="text-sm leading-relaxed max-w-sm mb-6">
              Your school's smartest data partner. Built in Nigeria, for Nigerian schools &mdash; making school management simple, smart and stress-free.
            </p>
            <div className="space-y-2.5 text-sm">
              <a href="tel:+2349016210154" className="flex items-center gap-2 hover:text-white transition-colors">
                <Phone className="w-4 h-4 text-primary" />
                <span suppressHydrationWarning>+234 901 621 0154</span>
              </a>
              <a href="mailto:hello@schoolpadi.ng" className="flex items-center gap-2 hover:text-white transition-colors">
                <Mail className="w-4 h-4 text-primary" />
                <span suppressHydrationWarning>hello@schoolpadi.ng</span>
              </a>
              <span className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-primary" />
                Lagos, Nigeria
              </span>
            </div>
          </div>

          {Object.entries(linkColumns).map(([title, links]) => (
            <div key={title}>
              <h4 className="text-sm font-bold text-white mb-4 uppercase tracking-wide">{title}</h4>
              <ul className="space-y-3">
                {links.map((link) => (
                  <li key={link.label}>
                    <Link href={link.href} className="text-sm hover:text-white transition-colors">{link.label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="border-t border-white/10 py-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-xs">
            &copy; 2026 SchoolPadi. All rights reserved.
          </p>
          <p className="text-xs flex items-center gap-1">
            Made with <Heart className="w-3 h-3 fill-red-500 text-red-500" /> for Nigerian Schools
          </p>
        </div>
      </div>
    </footer>
  )
}
