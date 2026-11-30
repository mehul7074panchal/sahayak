import type { DocType, Lang, PaymentMethod } from '../api.types';

/**
 * Words the citizen may say, in any of our languages and scripts (DEVELOPMENT.md §7.6; extend freely).
 * Chrome writes English words in the recognition language's script (hi-IN hears "address" as
 * "एड्रेस"), so each English word also appears in Devanagari and Gujarati spellings.
 * Matching (nlu.ts): Latin words ≥ 4 letters and Indic words ≥ 3 letters also match as prefixes
 * ("बदल" matches "बदलना"); shorter ones must match exactly.
 */

export const ADDRESS_CHANGE = [
  // English / Hinglish
  'address', 'adress', 'addres', 'pata', 'patta', 'badalna', 'badalni', 'badlna', 'badal', 'badalvu', 'sarnamu', 'sarnama',
  // Hindi
  'पता', 'पते', 'बदल', 'बदलना', 'एड्रेस', 'ऐड्रेस', 'एड्रैस', 'चेंज',
  // Gujarati
  'સરનામું', 'સરનામા', 'સરનામુ', 'બદલ', 'એડ્રેસ', 'ચેન્જ',
  // Marathi
  'पत्ता',
];

export const STATUS = [
  'status', 'sthiti', 'slip', 'parchi', 'receipt',
  'स्थिति', 'स्टेटस', 'पर्ची', 'रसीद',
  'સ્થિતિ', 'સ્ટેટસ', 'રસીદ', 'પાવતી',
  'स्थिती',
];

export const STOP = [
  'stop', 'ruko', 'rukiye', 'rukie', 'ruk jao', 'band karo', 'cancel', 'thobho', 'thambo',
  'रुको', 'रुकिए', 'रुकिये', 'रुक जाओ', 'बंद', 'बंद करो', 'स्टॉप', 'स्टाप', 'कैंसल',
  'બંધ', 'થોભો', 'થોભી', 'રોકો', 'સ્ટોપ', 'કેન્સલ',
  'थांबा', 'थांब',
];

export const LANGUAGE_NAMES: Record<Lang, string[]> = {
  'hi-IN': ['hindi', 'हिंदी', 'हिन्दी', 'હિન્દી', 'હિંદી'],
  'gu-IN': ['gujarati', 'gujrati', 'ગુજરાતી', 'गुजराती'],
  'en-IN': ['english', 'angrezi', 'अंग्रेज़ी', 'अंग्रेजी', 'इंग्लिश', 'અંગ્રેજી', 'ઇંગ્લિશ', 'ઈંગ્લીશ'],
  'mr-IN': ['marathi', 'मराठी', 'મરાઠી'],
};

export const DOC_TYPES: Record<DocType, string[]> = {
  electricityBill: ['bijli', 'light bill', 'electricity', 'bill', 'बिजली', 'बिल', 'लाइट बिल', 'વીજળી', 'લાઇટ બિલ', 'બિલ', 'वीज'],
  voterId: ['voter', 'election', 'वोटर', 'मतदाता', 'મતદાર', 'ચૂંટણી', 'વોટર', 'मतदार'],
  rationCard: ['ration', 'राशन', 'રેશન', 'शिधा'],
  rentAgreement: ['rent', 'kiraya', 'किराया', 'करार', 'ભાડા', 'ભાડું', 'भाडे'],
};

export const PAYMENT: Record<PaymentMethod, string[]> = {
  later: ['baad mein', 'baad me', 'later', 'बाद में', 'बाद मे', 'પછી', 'नंतर'],
  cash: ['cash', 'nakad', 'nakd', 'नकद', 'नगद', 'कैश', 'રોકડા', 'રોકડ', 'કેશ', 'रोख'],
  upi: ['upi', 'phonepe', 'gpay', 'google pay', 'paytm', 'यूपीआई', 'फोनपे', 'पेटीएम', 'યુપીઆઈ', 'ફોનપે'],
};

/** "Go on" in the confirm step (EN / Hinglish / HI / GU / MR). */
/** Greetings and "how are you" in any language: answered politely, then Sahayak asks for the task again. */
export const GREETING = [
  'namaste', 'namaskar', 'namaskaram', 'pranam', 'hello', 'helo', 'hi', 'hey', 'hii', 'good morning', 'good afternoon',
  'good evening', 'ram ram', 'jai shri krishna', 'jai shree krishna', 'jai jinendra', 'kem cho', 'kaise ho', 'kaisi ho',
  'kaise hain', 'sat sri akal', 'sat shri akal', 'salaam', 'salam', 'adab', 'kasa aahat', 'how are you',
  'नमस्ते', 'नमस्कार', 'प्रणाम', 'हेलो', 'हैलो', 'हाय', 'राम राम', 'जय श्री कृष्ण', 'कैसे हो', 'कैसी हो', 'कैसे हैं',
  'सत श्री अकाल', 'सलाम', 'आदाब', 'कसे आहात', 'નમસ્તે', 'નમસ્કાર', 'પ્રણામ', 'હેલો', 'હાય',
  'રામ રામ', 'જય શ્રી કૃષ્ણ', 'કેમ છો', 'જય જિનેન્દ્ર',
];

export const CONTINUE = ['aage', 'age', 'aage chalo', 'chalo', 'continue', 'next', 'proceed', 'आगे', 'चलो', 'આગળ', 'ચાલો', 'पुढे'];
/** "I want to change it" (without saying the new address yet). */
export const CHANGE = ['badalna', 'badalni', 'change', 'galat', 'बदलना', 'बदलनी', 'गलत', 'बदलो', 'બદલવું', 'બદલો', 'ખોટું', 'बदलायचा'];

export const YES = ['haan', 'han', 'ha', 'yes', 'ok', 'okay', 'theek', 'thik', 'sahi', 'हाँ', 'हां', 'ठीक', 'सही', 'जी', 'હા', 'બરાબર', 'હાં', 'होय', 'हो', 'बरोबर'];
export const NO = ['nahi', 'nahin', 'no', 'na', 'नहीं', 'नही', 'ना', 'ના', 'નહીં', 'નથી', 'नाही'];

/**
 * Grammar words that give a language away even when Chrome wrote the speech in another script
 * (mock mode recognises in the kiosk language, so Hindi said to a Gujarati recogniser arrives as
 * "મુજે એડ્રેસ બદલના હૈ"). Indic markers are written in Devanagari: Gujarati text is folded to
 * Devanagari before matching. Avoid words shared by two languages (e.g. "में"/"મેં", "हे").
 */
export const LANGUAGE_MARKERS: Record<Lang, string[]> = {
  'hi-IN': [
    'है', 'हैं', 'मुझे', 'मुजे', 'मुझको', 'मेरा', 'मेरी', 'मेरे', 'करना', 'करनी', 'करवाना', 'बदलना', 'बदलनी', 'बदलवाना',
    'चाहिए', 'चाहता', 'चाहती', 'क्या', 'नहीं', 'कैसे', 'हमें', 'आपका',
    'hai', 'hain', 'mujhe', 'mujhko', 'mera', 'meri', 'mere', 'karna', 'karni', 'badalna', 'badalni', 'chahiye', 'kya', 'nahi', 'nahin',
  ],
  'gu-IN': [
    'छे', 'छुं', 'मारे', 'मने', 'मारुं', 'मारु', 'तमे', 'करवुं', 'करवु', 'बदलवुं', 'बदलवु', 'शुं', 'नथी', 'जोईए', 'जोइए', 'सरनामुं', 'आधारमां',
    'che', 'chhe', 'mare', 'mane', 'karvu', 'badalvu', 'joie', 'saranamu',
  ],
  'mr-IN': [
    'आहे', 'आहेत', 'मला', 'पाहिजे', 'करायचा', 'करायचे', 'करायची', 'बदलायचा', 'बदलायचे', 'नाही', 'माझा', 'माझे', 'माझी', 'पत्ता',
    'aahe', 'ahe', 'mala', 'pahije', 'majha', 'maza', 'karaycha',
  ],
  'en-IN': [
    'i', 'want', 'my', 'please', 'need', 'would', 'like', 'the', 'to',
    'आई', 'वोन्ट', 'वॉन्ट', 'माय', 'प्लीज', 'नीड', 'टु', 'टू',
  ],
};
