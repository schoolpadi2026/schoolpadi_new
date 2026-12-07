'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { GraduationCap, Menu, X, LogIn, ChevronDown, Shield, User } from 'lucide-react'
import { Button } from '@/components/ui/button'

const navLinks = [
  { label: 'Home', href: '/' },
  { label: 'About', href: '/about' },
  { label: 'Features', href: '/#features' },
  { label: 'Pricing', href: '/pricing' },
  { label: 'Contact', href: '/contact' },
]

export function Navbar() {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)
  const pathname = usePathname()
  const isHome = pathname === '/'
  const solid = scrolled || !isHome

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20)
    window.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    setMobileOpen(false)
    setLoginOpen(false)
  }, [pathname])

  return (
    <>
      <motion.nav
        initial={{ y: -100 }}
        animate={{ y: 0 }}
        transition={{ duration: 0.5, ease: 'easeOut' }}
        className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
          solid
            ? 'bg-white/85 backdrop-blur-xl shadow-md border-b border-primary/5'
            : 'bg-transparent'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16 sm:h-20">
            <Link href="/" className="flex items-center gap-2 group">
              <div className="w-9 h-9 rounded-lg bg-primary flex items-center justify-center">
                <GraduationCap className="w-5 h-5 text-primary-foreground" />
              </div>
              <span className={`text-xl font-display font-bold tracking-tight transition-colors ${
                solid ? 'text-foreground' : 'text-white'
              }`}>
                School<span className="text-amber-500">Padi</span>
              </span>
            </Link>

            <div className="hidden md:flex items-center gap-7">
              {navLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`text-sm font-medium transition-colors hover:text-primary ${
                    solid ? 'text-foreground/70' : 'text-white/80 hover:text-white'
                  }`}
                >
                  {link.label}
                </Link>
              ))}

              {/* Login dropdown */}
              <div className="relative" onMouseEnter={() => setLoginOpen(true)} onMouseLeave={() => setLoginOpen(false)}>
                <button
                  className={`flex items-center gap-1 text-sm font-medium transition-colors hover:text-primary ${
                    solid ? 'text-foreground/70' : 'text-white/80 hover:text-white'
                  }`}
                >
                  <LogIn className="w-4 h-4" /> Log In <ChevronDown className="w-3.5 h-3.5" />
                </button>
                <AnimatePresence>
                  {loginOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 6 }}
                      className="absolute right-0 top-full pt-3 w-60"
                    >
                      <div className="rounded-2xl bg-white shadow-xl border border-primary/10 p-2">
                        <Link href="/admin/login" className="flex items-start gap-3 p-3 rounded-xl hover:bg-green-50 transition-colors">
                          <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                            <Shield className="w-4.5 h-4.5 text-primary" />
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-foreground">School Admin</p>
                            <p className="text-xs text-muted-foreground">Proprietors & staff</p>
                          </div>
                        </Link>
                        <Link href="/student/login" className="flex items-start gap-3 p-3 rounded-xl hover:bg-amber-50 transition-colors">
                          <div className="w-9 h-9 rounded-lg bg-amber-100 flex items-center justify-center flex-shrink-0">
                            <User className="w-4.5 h-4.5 text-amber-600" />
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-foreground">Student</p>
                            <p className="text-xs text-muted-foreground">Results, bills & timetable</p>
                          </div>
                        </Link>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <Button
                size="sm"
                asChild
                className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-full px-6"
              >
                <Link href="/enquiry">Get Started</Link>
              </Button>
            </div>

            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              className={`md:hidden p-2 rounded-lg transition-colors ${
                solid ? 'text-foreground' : 'text-white'
              }`}
              aria-label="Toggle menu"
            >
              {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </motion.nav>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="fixed inset-x-0 top-16 z-40 bg-white/97 backdrop-blur-xl border-b shadow-lg md:hidden"
          >
            <div className="px-4 py-6 space-y-2">
              {navLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="block w-full text-left text-base font-medium text-foreground/80 hover:text-primary py-2"
                >
                  {link.label}
                </Link>
              ))}
              <div className="grid grid-cols-2 gap-3 pt-2">
                <Button asChild variant="outline" className="rounded-full">
                  <Link href="/admin/login">Admin Login</Link>
                </Button>
                <Button asChild variant="outline" className="rounded-full">
                  <Link href="/student/login">Student Login</Link>
                </Button>
              </div>
              <Button asChild className="w-full bg-primary hover:bg-primary/90 text-primary-foreground rounded-full mt-2">
                <Link href="/enquiry">Get Started</Link>
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
