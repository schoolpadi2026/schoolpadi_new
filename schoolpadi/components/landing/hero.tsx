'use client'

import { motion } from 'framer-motion'
import { ArrowRight, Play, CheckCircle2, Users, BookOpen, LayoutDashboard, Landmark, PenSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'

const stats = [
  { icon: LayoutDashboard, value: 'All-in-one', label: 'Records, results, fees & attendance' },
  { icon: Users, value: '3 Portals', label: 'Admin, parent & student access' },
  { icon: PenSquare, value: 'Online CBT', label: 'Run exams on the portal' },
]

export function Hero() {
  const handleScroll = (href: string) => {
    const el = document.querySelector(href)
    el?.scrollIntoView({ behavior: 'smooth' })
  }

  return (
    <section className="relative min-h-screen flex items-center hero-gradient overflow-hidden">
      {/* Animated background elements */}
      <div className="absolute inset-0 overflow-hidden">
        <motion.div
          animate={{ x: [0, 30, 0], y: [0, -20, 0] }}
          transition={{ duration: 20, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -top-32 -right-32 w-96 h-96 rounded-full bg-amber-500/10 blur-3xl"
        />
        <motion.div
          animate={{ x: [0, -20, 0], y: [0, 30, 0] }}
          transition={{ duration: 25, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -bottom-32 -left-32 w-96 h-96 rounded-full bg-green-300/10 blur-3xl"
        />
        {/* Grid pattern */}
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:60px_60px]" />
      </div>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-32 sm:py-40">
        <div className="grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
          {/* Left column — copy */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7 }}
            className="text-center lg:text-left"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.2 }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 border border-white/20 text-white/90 text-sm font-medium mb-6"
            >
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              For School Owners, Proprietors &amp; Partners
            </motion.div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-display font-extrabold text-white leading-[1.1] tracking-tight">
              Run Your School
              <br />
              Like a Pro —
              {' '}
              <span className="text-amber-400">From Anywhere</span>
            </h1>

            <p className="mt-6 text-lg sm:text-xl text-white/70 max-w-lg mx-auto lg:mx-0 leading-relaxed">
              One platform for records, results, fees, attendance and parents. Built for Nigerian schools, priced per student, per term.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row gap-4 justify-center lg:justify-start">
              <Button
                size="lg"
                className="bg-amber-500 hover:bg-amber-600 text-white rounded-full px-8 text-base font-semibold shadow-lg shadow-amber-500/25"
                onClick={() => handleScroll('#cta')}
              >
                Get Started Today
                <ArrowRight className="w-5 h-5 ml-2" />
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="border-white/30 bg-white/10 text-white hover:bg-white/20 rounded-full px-8 text-base"
                onClick={() => handleScroll('#features')}
              >
                <Play className="w-5 h-5 mr-2 fill-white" />
                Watch Demo
              </Button>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-4 justify-center lg:justify-start text-sm text-white/90">
              {['Admin dashboard', 'Parent & student portals', 'Online CBT exams'].map((txt) => (
                <span key={txt} className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-amber-300" />
                  {txt}
                </span>
              ))}
            </div>
          </motion.div>

          {/* Right column — dashboard mockup */}
          <motion.div
            initial={{ opacity: 0, x: 40 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.8, delay: 0.3 }}
            className="relative hidden lg:block"
          >
            <div className="relative animate-float">
              {/* Main card */}
              <div className="rounded-2xl bg-white/10 backdrop-blur-lg border border-white/20 p-6 shadow-2xl">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-3 h-3 rounded-full bg-red-400" />
                  <div className="w-3 h-3 rounded-full bg-amber-400" />
                  <div className="w-3 h-3 rounded-full bg-green-400" />
                  <span className="ml-auto text-xs text-white/50 font-mono">SchoolPadi Dashboard</span>
                </div>
                {/* Mock dashboard grid */}
                <div className="grid grid-cols-3 gap-3 mb-4">
                  {[
                    { label: 'Students', val: '1,247', color: 'bg-green-400/20 text-green-300' },
                    { label: 'Fees Paid', val: '₦8.4M', color: 'bg-amber-400/20 text-amber-300' },
                    { label: 'Attendance', val: '94.2%', color: 'bg-blue-400/20 text-blue-300' },
                  ].map((s) => (
                    <div key={s.label} className={`rounded-xl p-4 ${s.color}`}>
                      <p className="text-xs text-white/90">{s.label}</p>
                      <p className="text-xl font-bold mt-1">{s.val}</p>
                    </div>
                  ))}
                </div>
                {/* Chart mockup */}
                <div className="rounded-xl bg-white/5 p-4">
                  <p className="text-xs text-white/40 mb-3">Fee Collection — This Term</p>
                  <div className="flex items-end gap-2 h-24">
                    {[40, 65, 50, 80, 70, 90, 85, 95, 75, 88, 92, 78].map((h, i) => (
                      <motion.div
                        key={i}
                        initial={{ height: 0 }}
                        animate={{ height: `${h}%` }}
                        transition={{ delay: 0.8 + i * 0.05, duration: 0.5 }}
                        className="flex-1 rounded-t bg-gradient-to-t from-green-500/60 to-amber-400/60"
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Floating notification card */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 1.2 }}
                className="absolute -bottom-6 -left-8 rounded-xl bg-white shadow-xl p-4 border border-green-100 max-w-[220px]"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-green-100 flex items-center justify-center">
                    <CheckCircle2 className="w-5 h-5 text-green-600" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-gray-900">Fee Paid!</p>
                    <p className="text-xs text-gray-500">Adaeze O. — ₦45,000</p>
                  </div>
                </div>
              </motion.div>

              {/* Floating report card */}
              <motion.div
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 1.5 }}
                className="absolute -top-4 -right-4 rounded-xl bg-white shadow-xl p-3 border border-amber-100"
              >
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-amber-100 flex items-center justify-center">
                    <BookOpen className="w-4 h-4 text-amber-600" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-gray-900">Report Cards</p>
                    <p className="text-[10px] text-gray-500">245 generated</p>
                  </div>
                </div>
              </motion.div>
            </div>
          </motion.div>
        </div>

        {/* Stats bar */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.8 }}
          className="mt-20 grid grid-cols-1 sm:grid-cols-3 gap-4"
        >
          {stats.map((s) => (
            <div
              key={s.label}
              className="flex items-center gap-4 rounded-2xl bg-white/5 backdrop-blur border border-white/10 p-5"
            >
              <div className="w-12 h-12 rounded-xl bg-amber-500/20 flex items-center justify-center">
                <s.icon className="w-6 h-6 text-amber-400" />
              </div>
              <div>
                <p className="text-2xl font-bold text-white">{s?.value}</p>
                <p className="text-sm text-white/80">{s.label}</p>
              </div>
            </div>
          ))}
        </motion.div>
      </div>
    </section>
  )
}
