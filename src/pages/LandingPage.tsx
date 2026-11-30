import React from 'react';
import {
  ArrowRight,
  BarChart3,
  Bell,
  Globe,
  Mic,
  Package,
  ReceiptIndianRupee,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { PWAInstallButton } from '../components/PWAInstallButton';

interface LandingPageProps {
  onGetStarted: () => void;
  onSignIn: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onGetStarted, onSignIn }) => {
  return (
    <div className="min-h-screen bg-[#FAF8F2] text-[#292B27] flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-[#FAF8F2]/95 backdrop-blur-sm border-b border-[#EAE5DA]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-xl font-bold tracking-tight text-[#292B27] whitespace-nowrap shrink-0"
          >
            VOICE AGENT
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#5C5F58]">
            <a href="#languages" className="hover:text-[#315C46] transition-colors whitespace-nowrap shrink-0">
              Languages
            </a>
            <a href="#features" className="hover:text-[#315C46] transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#workflow" className="hover:text-[#315C46] transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#security" className="hover:text-[#315C46] transition-colors whitespace-nowrap shrink-0">
              Data Safety
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2 rounded-xl bg-[#315C46] text-white text-sm font-medium hover:bg-[#274A38] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium text-[#315C46] tracking-wide">
                Telugu · Hindi · English · Real-Time Cloud Ledger
              </p>
              <h1 className="mt-3 font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#292B27] leading-[1.1] max-w-xl [text-wrap:balance]">
                Run your shop ledger by speaking naturally.
              </h1>
              <p className="mt-5 text-base sm:text-lg text-[#5C5F58] leading-relaxed max-w-xl">
                Record daily sales, track customer credit balances, manage stock quantities, and set supplier reminders in Telugu, Hindi, or English — with spoken confirmation before any entry is saved.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onGetStarted}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[#315C46] text-white text-sm font-semibold hover:bg-[#274A38] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Get Started Free
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl border border-[#EAE5DA] bg-white text-[#292B27] text-sm font-medium hover:bg-[#FAF8F2] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Open Existing Business
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[280px] rounded-2xl overflow-hidden border border-[#EAE5DA] bg-[#E6EFE6] relative">
                <img
                  src="/src/assets/images/hero_voice_ledger_1796037525803.jpg"
                  alt="Indian small business owner managing daily shop accounts with VOICE AGENT"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Multilingual Voice Examples */}
        <section id="languages" className="border-t border-[#EAE5DA] bg-white py-14 lg:py-18">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#292B27]">
                01. Understands natural Indian speech and mixed phrasing
              </h2>
              <p className="mt-2 text-sm sm:text-base text-[#5C5F58]">
                Speak in pure Telugu, pure Hindi, English, or everyday mixed commands like &ldquo;Today sales 2500 rupees record cheyyi&rdquo;.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="rounded-2xl border border-[#EAE5DA] bg-[#FAF8F2] p-6">
                <div className="flex items-center justify-between text-xs font-semibold text-[#315C46]">
                  <span>Telugu</span>
                  <span>తెలుగు</span>
                </div>
                <ul className="mt-4 space-y-3 text-sm text-[#292B27]">
                  <li>&ldquo;ఈరోజు అమ్మకాలు 2500 రూపాయలుగా నమోదు చేయి.&rdquo;</li>
                  <li>&ldquo;రమేష్ క్రెడిట్లో 500 రూపాయలు జోడించు.&rdquo;</li>
                  <li>&ldquo;ఈరోజు అమ్మకాలు ఎంత?&rdquo;</li>
                </ul>
              </div>

              <div className="rounded-2xl border border-[#EAE5DA] bg-[#FAF8F2] p-6">
                <div className="flex items-center justify-between text-xs font-semibold text-[#315C46]">
                  <span>Hindi</span>
                  <span>हिन्दी</span>
                </div>
                <ul className="mt-4 space-y-3 text-sm text-[#292B27]">
                  <li>&ldquo;आज की बिक्री 2500 रुपये दर्ज करो।&rdquo;</li>
                  <li>&ldquo;रमेश के खाते में 500 रुपये जोड़ो।&rdquo;</li>
                  <li>&ldquo;स्टॉक में 20 चावल के पैकेट जोड़ो।&rdquo;</li>
                </ul>
              </div>

              <div className="rounded-2xl border border-[#EAE5DA] bg-[#FAF8F2] p-6">
                <div className="flex items-center justify-between text-xs font-semibold text-[#315C46]">
                  <span>English &amp; Mixed</span>
                  <span>EN / IN</span>
                </div>
                <ul className="mt-4 space-y-3 text-sm text-[#292B27]">
                  <li>&ldquo;Record today&apos;s sales as 2500 rupees.&rdquo;</li>
                  <li>&ldquo;Add 500 rupees to Ramesh&apos;s credit.&rdquo;</li>
                  <li>&ldquo;Remind me to order groceries tomorrow.&rdquo;</li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Core Capabilities */}
        <section id="features" className="py-14 lg:py-18 max-w-6xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#292B27]">
              02. Five daily business workflows in one ledger
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#5C5F58]">
              Every voice confirmation writes directly to your isolated Firestore workspace and updates dashboard totals instantaneously.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              {
                icon: ReceiptIndianRupee,
                title: 'Sales Management',
                desc: 'Log daily totals or itemised sales by voice or form, filter by date, and track daily, weekly, and monthly revenue.',
              },
              {
                icon: Users,
                title: 'Customer Credit Ledger',
                desc: 'Track credit given and repayments received per customer with atomic running balances.',
              },
              {
                icon: Package,
                title: 'Inventory & Low-Stock Alerts',
                desc: 'Add or remove stock quantities, enforce minimum thresholds, and block negative stock counts.',
              },
              {
                icon: BarChart3,
                title: 'Voice Business Reports',
                desc: 'Ask how much you sold today, yesterday, or this month and hear real figures straight from your database.',
              },
              {
                icon: Bell,
                title: 'Smart Reminders',
                desc: 'Create supplier and restock reminders by voice with clear date and time prompts.',
              },
              {
                icon: Globe,
                title: 'Two-Way Spoken Replies',
                desc: 'Receive spoken answers and transaction confirmations in Telugu, Hindi, or English.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-[#EAE5DA] bg-white p-6"
                >
                  <div className="w-10 h-10 rounded-xl bg-[#E6EFE6] text-[#315C46] flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="mt-4 font-display text-lg font-semibold text-[#292B27]">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm text-[#5C5F58] leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Workflow & Safety */}
        <section id="workflow" className="border-t border-[#EAE5DA] bg-white py-14 lg:py-18">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-6">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#292B27]">
                03. Confirmation-first voice execution
              </h2>
              <p className="mt-3 text-sm sm:text-base text-[#5C5F58] leading-relaxed">
                Financial entries never save silently. VOICE AGENT states the parsed amount, customer, or product back to you and waits for your explicit confirmation before saving.
              </p>
              <div className="mt-6 flex flex-wrap gap-2 text-xs font-mono-tabular text-[#315C46]">
                <span>IDLE</span>
                <span>→</span>
                <span>LISTENING</span>
                <span>→</span>
                <span>PROCESSING</span>
                <span>→</span>
                <span>CONFIRMATION</span>
                <span>→</span>
                <span>EXECUTING</span>
                <span>→</span>
                <span>SUCCESS</span>
              </div>
            </div>

            <div id="security" className="lg:col-span-6 rounded-2xl border border-[#EAE5DA] bg-[#FAF8F2] p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#E6EFE6] text-[#315C46] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-semibold text-[#292B27]">
                    Business Isolation &amp; Duplicate Guard
                  </h3>
                  <p className="text-xs text-[#6F726B]">
                    Authenticated Firebase workspace with server-side Gemini validation
                  </p>
                </div>
              </div>
              <ul className="space-y-2 text-sm text-[#5C5F58]">
                <li>Each business account is strictly isolated to its verified owner UID.</li>
                <li>Unique request keys prevent duplicate entries from accidental double taps.</li>
                <li>Manual text entry remains available whenever a microphone is unavailable.</li>
              </ul>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#EAE5DA] bg-[#FAF8F2] py-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#6F726B]">
          <div className="flex items-center gap-2">
            <Mic className="w-4 h-4 text-[#315C46]" />
            <span className="font-semibold text-[#292B27]">VOICE AGENT</span>
            <span>·</span>
            <span>Multilingual AI Business Assistant</span>
          </div>
          <button
            type="button"
            onClick={onGetStarted}
            className="text-[#315C46] font-medium hover:underline cursor-pointer"
          >
            Launch Business Workspace
          </button>
        </div>
      </footer>
    </div>
  );
};
