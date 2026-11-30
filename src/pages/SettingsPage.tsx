import React, { useEffect, useState } from 'react';
import { Building2, Check, Globe, Plus, Volume2 } from 'lucide-react';
import type { Business, GeminiVoiceName, Language, UserProfile } from '../types/business';
import {
  seedDemoDataForBusiness,
  updateBusinessProfile,
  updateUserPreferences,
} from '../lib/firestoreService';
import { LANGUAGE_LABELS } from '../lib/translations';
import { useToast } from '../components/ToastProvider';
import { PWAInstallButton } from '../components/PWAInstallButton';

const VOICE_OPTIONS: Array<{ name: GeminiVoiceName; style: string }> = [
  { name: 'Zephyr', style: 'Bright & clear' },
  { name: 'Kore', style: 'Warm & steady' },
  { name: 'Puck', style: 'Upbeat & friendly' },
  { name: 'Charon', style: 'Calm & grounded' },
  { name: 'Fenrir', style: 'Crisp & direct' },
];

interface SettingsPageProps {
  profile: UserProfile;
  business: Business;
  businesses: Business[];
  language: Language;
  voiceEnabled: boolean;
  voiceName: GeminiVoiceName;
  volume: number;
  onChangeVoiceName: (name: GeminiVoiceName) => void;
  onChangeVolume: (val: number) => void;
  onChangeLanguage: (lang: Language) => void;
  onToggleVoice: () => void;
  onTestVoice: (text: string, lang?: Language, force?: boolean) => void;
  onSwitchBusiness: (businessId: string) => void;
  onOpenCreateBusiness: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  profile,
  business,
  businesses,
  language,
  voiceEnabled,
  voiceName,
  volume,
  onChangeVoiceName,
  onChangeVolume,
  onChangeLanguage,
  onToggleVoice,
  onTestVoice,
  onSwitchBusiness,
  onOpenCreateBusiness,
}) => {
  const { showToast } = useToast();
  const [bizName, setBizName] = useState(business.name);
  const [bizType, setBizType] = useState(business.businessType);
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    setBizName(business.name);
    setBizType(business.businessType);
    setDisplayName(profile.displayName);
  }, [business.id, business.name, business.businessType, profile.displayName]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateBusinessProfile(business.id, {
        name: bizName,
        businessType: bizType,
        defaultLanguage: language,
      });
      await updateUserPreferences(profile.uid, {
        displayName,
        preferredLanguage: language,
        voiceResponseEnabled: voiceEnabled,
      });
      showToast('Business settings saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleLoadSampleData = async () => {
    setSeeding(true);
    try {
      await seedDemoDataForBusiness(business.id, profile.uid);
      showToast('Sample products, customers, and sales loaded into Firestore.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not seed sample data.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      {/* Language & Voice Preferences */}
      <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <Globe className="w-5 h-5 text-[#315C46]" />
          <h2 className="font-display text-base font-bold text-[#292B27]">
            Language &amp; Voice Preferences
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(['en', 'te', 'hi'] as Language[]).map((lang) => {
            const selected = language === lang;
            return (
              <button
                key={lang}
                type="button"
                onClick={() => onChangeLanguage(lang)}
                className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                  selected
                    ? 'border-[#315C46] bg-[#E6EFE6]/70 text-[#292B27]'
                    : 'border-[#EAE5DA] bg-[#FAF8F2] text-[#5C5F58] hover:border-[#315C46]/40'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-sm">{LANGUAGE_LABELS[lang].native}</span>
                  {selected && <Check className="w-4 h-4 text-[#315C46]" />}
                </div>
                <p className="text-xs text-[#6F726B] mt-1">
                  {LANGUAGE_LABELS[lang].name} ({LANGUAGE_LABELS[lang].bcp47})
                </p>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#EAE5DA]">
          <div>
            <p className="text-sm font-medium text-[#292B27]">Spoken Voice Responses (TTS)</p>
            <p className="text-xs text-[#6F726B]">
              Speak transaction confirmations and business reports aloud
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleVoice}
              className={`px-4 py-2 rounded-xl border text-xs font-medium cursor-pointer ${
                voiceEnabled
                  ? 'bg-[#315C46] border-[#315C46] text-white'
                  : 'bg-[#FAF8F2] border-[#EAE5DA] text-[#5C5F58]'
              }`}
            >
              {voiceEnabled ? 'Enabled' : 'Muted'}
            </button>
            <button
              type="button"
              onClick={() =>
                onTestVoice(
                  language === 'te'
                    ? 'నమస్కారం! వాయిస్ ఏజెంట్ తెలుగులో సహాయం చేయడానికి సిద్ధంగా ఉంది.'
                    : language === 'hi'
                      ? 'नमस्ते! वॉइस एजेंट हिंदी में आपकी सहायता के लिए तैयार है।'
                      : 'Hello! VOICE AGENT is ready to assist your business.',
                  language,
                  true
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#EAE5DA] bg-white text-xs font-medium text-[#292B27] hover:bg-[#FAF8F2] cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5 text-[#315C46]" />
              Test Voice
            </button>
          </div>
        </div>

        {/* Assistant Speaker Voice & Volume */}
        <div className="pt-3 border-t border-[#EAE5DA] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-medium text-[#292B27]">Assistant Voice &amp; Volume</p>
              <p className="text-xs text-[#6F726B]">
                Choose the real-time Gemini Live voice and playback volume
              </p>
            </div>
            <div className="flex items-center gap-2 min-w-[180px]">
              <Volume2 className="w-4 h-4 text-[#315C46]" />
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                onChange={(e) => onChangeVolume(Number(e.target.value))}
                aria-label="Speaker volume"
                className="flex-1 accent-[#315C46] cursor-pointer"
              />
              <span className="text-xs font-mono-tabular text-[#5C5F58] w-9 text-right">
                {Math.round(volume * 100)}%
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {VOICE_OPTIONS.map((v) => {
              const selected = voiceName === v.name;
              return (
                <button
                  key={v.name}
                  type="button"
                  onClick={() => onChangeVoiceName(v.name)}
                  className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#315C46] bg-[#E6EFE6]/70 text-[#292B27]'
                      : 'border-[#EAE5DA] bg-[#FAF8F2] text-[#5C5F58] hover:border-[#315C46]/40'
                  }`}
                >
                  <p className="text-xs font-semibold">{v.name}</p>
                  <p className="text-[10px] text-[#6F726B] mt-0.5">{v.style}</p>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Business & Profile Form */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white border border-[#EAE5DA] rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center gap-2.5">
          <Building2 className="w-5 h-5 text-[#315C46]" />
          <h2 className="font-display text-base font-bold text-[#292B27]">
            Business &amp; Owner Profile
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#5C5F58] mb-1">
              Business Name
            </label>
            <input
              type="text"
              required
              value={bizName}
              onChange={(e) => setBizName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm focus:outline-none focus:border-[#315C46] focus:bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5C5F58] mb-1">
              Business Category
            </label>
            <input
              type="text"
              required
              value={bizType}
              onChange={(e) => setBizType(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm focus:outline-none focus:border-[#315C46] focus:bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5C5F58] mb-1">
              Owner Display Name
            </label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm focus:outline-none focus:border-[#315C46] focus:bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5C5F58] mb-1">
              Account Email
            </label>
            <input
              type="text"
              disabled
              value={profile.email}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm text-[#6F726B]"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-[#315C46] text-white text-sm font-medium hover:bg-[#274A38] cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>

      {/* Business Switcher & Sample Data */}
      <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#292B27]">
              Business Workspaces ({businesses.length})
            </h2>
            <p className="text-xs text-[#6F726B]">
              Each business maintains strictly isolated Firestore collections
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCreateBusiness}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-xs font-medium text-[#315C46] hover:bg-[#E6EFE6] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Business
          </button>
        </div>

        <div className="space-y-2">
          {businesses.map((b) => (
            <div
              key={b.id}
              className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border ${
                b.id === business.id
                  ? 'border-[#315C46] bg-[#E6EFE6]/50'
                  : 'border-[#EAE5DA] bg-[#FAF8F2]'
              }`}
            >
              <div>
                <p className="text-sm font-semibold text-[#292B27]">{b.name}</p>
                <p className="text-xs text-[#6F726B]">
                  {b.businessType} {b.isDemo ? '· Sample Business' : ''}
                </p>
              </div>
              {b.id === business.id ? (
                <span className="text-xs font-semibold text-[#315C46]">Active</span>
              ) : (
                <button
                  type="button"
                  onClick={() => onSwitchBusiness(b.id)}
                  className="px-3 py-1.5 rounded-lg bg-white border border-[#EAE5DA] text-xs font-medium text-[#292B27] hover:bg-[#FAF8F2] cursor-pointer"
                >
                  Switch
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="pt-3 border-t border-[#EAE5DA] flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#292B27]">Add Sample Store Records</p>
            <p className="text-[11px] text-[#6F726B]">
              Populates sample products, customers, and sales in Firestore for testing.
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={handleLoadSampleData}
            className="px-4 py-2 rounded-xl border border-[#EAE5DA] bg-white text-xs font-medium text-[#292B27] hover:bg-[#FAF8F2] cursor-pointer disabled:opacity-50"
          >
            {seeding ? 'Seeding...' : 'Seed Sample Records'}
          </button>
        </div>
      </div>

      {/* PWA App Install & Voice Hardware Note */}
      <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5 sm:p-6 space-y-3">
        <h2 className="font-display text-base font-bold text-[#292B27]">
          PWA Installation &amp; Microphone Permissions
        </h2>
        <p className="text-xs text-[#5C5F58] leading-relaxed">
          VOICE AGENT works as an installable Progressive Web App. For privacy and OS security, web browsers only permit microphone capture while the app is open in the foreground when you tap Start Listening.
        </p>
        <div className="max-w-xs pt-1">
          <PWAInstallButton />
        </div>
      </div>
    </div>
  );
};
