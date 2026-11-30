import type { Language } from '../types/business';

export const LANGUAGE_LABELS: Record<Language, { name: string; native: string; bcp47: string }> = {
  en: { name: 'English', native: 'English', bcp47: 'en-IN' },
  te: { name: 'Telugu', native: 'తెలుగు', bcp47: 'te-IN' },
  hi: { name: 'Hindi', native: 'हिन्दी', bcp47: 'hi-IN' },
};

export const SAMPLE_COMMANDS: Record<Language, string[]> = {
  en: [
    "Record today's sales as 2500 rupees.",
    "Add 500 rupees to Ramesh's credit.",
    'Add 20 rice packets to inventory.',
    'How much did I sell today?',
    'Remind me to order groceries tomorrow at 9 AM.',
  ],
  te: [
    'ఈరోజు అమ్మకాలు 2500 రూపాయలుగా నమోదు చేయి.',
    'రమేష్ క్రెడిట్లో 500 రూపాయలు జోడించు.',
    'స్టాక్లో 20 రైస్ ప్యాకెట్లు జోడించు.',
    'ఈరోజు అమ్మకాలు ఎంత?',
    'రేపు ఉదయం 9 గంటలకు కిరాణా ఆర్డర్ చేయమని గుర్తు చేయి.',
  ],
  hi: [
    'आज की बिक्री 2500 रुपये दर्ज करो।',
    'रमेश के खाते में 500 रुपये जोड़ो।',
    'स्टॉक में 20 चावल के पैकेट जोड़ो।',
    'आज की कुल बिक्री कितनी है?',
    'कल सुबह 9 बजे किराना ऑर्डर करने की याद दिलाओ।',
  ],
};

export const VOICE_MESSAGES: Record<
  Language,
  {
    speechFailed: string;
    cancelled: string;
    saleSaved: (amount: number) => string;
    creditSaved: (amount: number, customer: string) => string;
    repaymentSaved: (amount: number, customer: string) => string;
    stockAdded: (qty: number, unit: string, product: string) => string;
    stockRemoved: (qty: number, unit: string, product: string) => string;
    reminderSaved: (title: string, date: string, time: string) => string;
    duplicateBlocked: string;
    askTime: (title: string) => string;
  }
> = {
  en: {
    speechFailed: "Sorry, I couldn't understand. Please try again.",
    cancelled: 'Transaction cancelled. Nothing was saved.',
    saleSaved: (amount) => `Your sales of ₹${amount.toLocaleString('en-IN')} have been recorded successfully.`,
    creditSaved: (amount, customer) =>
      `₹${amount.toLocaleString('en-IN')} credit has been added to ${customer}'s ledger.`,
    repaymentSaved: (amount, customer) =>
      `₹${amount.toLocaleString('en-IN')} repayment from ${customer} has been recorded.`,
    stockAdded: (qty, unit, product) =>
      `${qty} ${unit} of ${product} added to inventory successfully.`,
    stockRemoved: (qty, unit, product) =>
      `${qty} ${unit} of ${product} removed from inventory successfully.`,
    reminderSaved: (title, date, time) =>
      `Reminder set for "${title}" on ${date}${time ? ` at ${time}` : ''}.`,
    duplicateBlocked: 'This transaction was already processed. Duplicate entry prevented.',
    askTime: (title) => `What time should I set the reminder for "${title}"?`,
  },
  te: {
    speechFailed: 'క్షమించండి, నాకు అర్థం కాలేదు. దయచేసి మళ్ళీ ప్రయత్నించండి.',
    cancelled: 'లావాదేవీ రద్దు చేయబడింది. ఏమీ సేవ్ కాలేదు.',
    saleSaved: (amount) => `₹${amount.toLocaleString('en-IN')} అమ్మకాలు విజయవంతంగా నమోదు చేయబడ్డాయి.`,
    creditSaved: (amount, customer) =>
      `${customer} ఖాతాలో ₹${amount.toLocaleString('en-IN')} క్రెడిట్ విజయవంతంగా జోడించబడింది.`,
    repaymentSaved: (amount, customer) =>
      `${customer} నుండి ₹${amount.toLocaleString('en-IN')} చెల్లింపు నమోదు చేయబడింది.`,
    stockAdded: (qty, unit, product) =>
      `${product} స్టాక్‌లో ${qty} ${unit} విజయవంతంగా జోడించబడ్డాయి.`,
    stockRemoved: (qty, unit, product) =>
      `${product} స్టాక్ నుండి ${qty} ${unit} విజయవంతంగా తీసివేయబడ్డాయి.`,
    reminderSaved: (title, date, time) =>
      `"${title}" కోసం ${date}${time ? ` ${time} కు` : ''} రిమైండర్ సెట్ చేయబడింది.`,
    duplicateBlocked: 'ఈ లావాదేవీ ఇప్పటికే సేవ్ చేయబడింది. డూప్లికేట్ నిరోధించబడింది.',
    askTime: (title) => `"${title}" రిమైండర్ ఏ సమయానికి సెట్ చేయాలి?`,
  },
  hi: {
    speechFailed: 'माफ़ कीजिए, मैं समझ नहीं पाया। कृपया फिर से प्रयास करें।',
    cancelled: 'लेन-देन रद्द कर दिया गया। कुछ भी सहेजा नहीं गया।',
    saleSaved: (amount) => `₹${amount.toLocaleString('en-IN')} की बिक्री सफलतापूर्वक दर्ज हो गई है।`,
    creditSaved: (amount, customer) =>
      `${customer} के खाते में ₹${amount.toLocaleString('en-IN')} उधार सफलतापूर्वक जोड़ दिया गया है।`,
    repaymentSaved: (amount, customer) =>
      `${customer} से ₹${amount.toLocaleString('en-IN')} का भुगतान दर्ज हो गया है।`,
    stockAdded: (qty, unit, product) =>
      `स्टॉक में ${product} के ${qty} ${unit} सफलतापूर्वक जोड़ दिए गए हैं।`,
    stockRemoved: (qty, unit, product) =>
      `स्टॉक से ${product} के ${qty} ${unit} सफलतापूर्वक घटा दिए गए हैं।`,
    reminderSaved: (title, date, time) =>
      `"${title}" के लिए ${date}${time ? ` को ${time} बजे` : ''} रिमाइंडर सेट हो गया है।`,
    duplicateBlocked: 'यह लेन-देन पहले ही दर्ज हो चुका है। डुप्लिकेट रोक दिया गया।',
    askTime: (title) => `"${title}" के लिए किस समय का रिमाइंडर सेट करूँ?`,
  },
};

export function formatINR(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getOffsetIsoDate(offsetDays: number): string {
  const now = new Date();
  now.setDate(now.getDate() + offsetDays);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
