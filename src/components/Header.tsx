import React from 'react';
import { Globe, Menu, Volume2, VolumeX } from 'lucide-react';
import type { Language, PageRoute } from '../types/business';
import { LANGUAGE_LABELS } from '../lib/translations';

const ROUTE_TITLES: Record<PageRoute, string> = {
  landing: 'Welcome',
  auth: 'Account',
  dashboard: 'Main Business Dashboard',
  'voice-workspace': 'Voice Assistant Workspace',
  sales: 'Sales Management',
  customers: 'Customer Credit Management',
  inventory: 'Inventory Management',
  reports: 'Business Reports & Analytics',
  reminders: 'Reminders',
  transactions: 'Transaction History',
  settings: 'Settings & Language',
};

interface HeaderProps {
  currentRoute: PageRoute;
  businessName: string;
  language: Language;
  onChangeLanguage: (lang: Language) => void;
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  onOpenMobileMenu: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentRoute,
  businessName,
  language,
  onChangeLanguage,
  voiceEnabled,
  onToggleVoice,
  onOpenMobileMenu,
}) => {
  return (
    <header className="sticky top-0 z-30 bg-[#FAF8F2]/95 backdrop-blur-sm border-b border-[#EAE5DA] px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 rounded-xl border border-[#EAE5DA] bg-white text-[#292B27] hover:bg-[#FAF8F2] cursor-pointer"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-[#6F726B] truncate">
            <span className="truncate">{businessName}</span>
            <span aria-hidden="true">/</span>
            <span className="text-[#315C46] font-medium truncate">
              {ROUTE_TITLES[currentRoute]}
            </span>
          </div>
          <h1 className="text-base sm:text-lg font-semibold text-[#292B27] truncate">
            {ROUTE_TITLES[currentRoute]}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {/* Language Segmented Selector */}
        <div className="flex items-center gap-1 p-1 bg-white border border-[#EAE5DA] rounded-xl">
          <Globe className="w-3.5 h-3.5 text-[#6F726B] ml-2 hidden sm:block" />
          {(['en', 'te', 'hi'] as Language[]).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => onChangeLanguage(lang)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                language === lang
                  ? 'bg-[#315C46] text-white'
                  : 'text-[#5C5F58] hover:text-[#292B27]'
              }`}
            >
              {LANGUAGE_LABELS[lang].native}
            </button>
          ))}
        </div>

        {/* Mute / Unmute Voice Response */}
        <button
          type="button"
          onClick={onToggleVoice}
          title={voiceEnabled ? 'Mute spoken responses' : 'Unmute spoken responses'}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            voiceEnabled
              ? 'bg-[#E6EFE6] border-[#315C46]/25 text-[#315C46]'
              : 'bg-white border-[#EAE5DA] text-[#6F726B]'
          }`}
        >
          {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          <span className="hidden sm:inline">{voiceEnabled ? 'Voice On' : 'Muted'}</span>
        </button>
      </div>
    </header>
  );
};
