import { LanguageCode } from '../../types/kiosk';
import {
  DurationCode,
  FollowUpAnswer,
  FollowUpQuestionKey,
  ProgressionCode,
  SeverityCode,
  SymptomCategoryCode,
} from '../../types/symptoms';
import { VoiceParsedStepProposal } from './voiceTypes';

/**
 * Deterministic trilingual speech extractor for AarogyaPod.
 *
 * Safety rules:
 * - Never invents missing medical facts.
 * - Never classifies clinical risk or replaces M6 deterministic rules.
 * - Marks ambiguous transcripts (`ambiguous: true`) so the UI always confirms before accepting.
 */

export const SYMPTOM_SYNONYMS: Record<SymptomCategoryCode, string[]> = {
  fever: [
    'fever',
    'hot',
    'temperature',
    'pyrexia',
    'chills',
    'ಜ್ವರ',
    'ಜ್ವರ ಇದೆ',
    'ಬಿಸಿ',
    'ಮೈ ಬಿಸಿ',
    'ಚಳಿ ಜ್ವರ',
    'बुखार',
    'गरम',
    'तेज बुखार',
    'बदन गरम',
    'तप',
  ],
  cough: [
    'cough',
    'coughing',
    'dry cough',
    'ಕೆಮ್ಮು',
    'ಕೆಮ್ಮು ಇದೆ',
    'ಖಾಸಿ',
    'खांसी',
    'खाँसी',
    'कफ',
    'खोकला',
  ],
  difficulty_breathing: [
    'difficulty breathing',
    'shortness of breath',
    'breathless',
    'breathing problem',
    'cant breathe',
    'can not breathe',
    'hard to breathe',
    'ಉಸಿರಾಟ',
    'ಉಸಿರಾಡಲು',
    'ಉಸಿರಾಡಲು ಕಷ್ಟ',
    'ಉಸಿರು',
    'ದಮ್ಮು',
    'सांस',
    'साँस',
    'सांस लेने में तकलीफ',
    'सांस फूल',
    'दम',
  ],
  headache: [
    'headache',
    'head pain',
    'head ache',
    'migraine',
    'ತಲೆನೋವು',
    'ತಲೆ ನೋವು',
    'ತಲೆ ನೋಯ್ತಾ',
    'ತಲೆ ಸಿಡಿತ',
    'सिरदर्द',
    'सिर दर्द',
    'सिर में दर्द',
    'सर दर्द',
    'सर में दर्द',
  ],
  chest_discomfort: [
    'chest discomfort',
    'chest pain',
    'chest tightness',
    'chest pressure',
    'ಎದೆ ನೋವು',
    'ಎದೆನೋವು',
    'ಎದೆ',
    'ಎದೆಯಲ್ಲಿ ನೋವು',
    'सीने',
    'सीने में दर्द',
    'छाती',
    'छाती में दर्द',
  ],
  stomach_pain: [
    'stomach pain',
    'stomach ache',
    'abdominal pain',
    'belly pain',
    'tummy pain',
    'ಹೊಟ್ಟೆ ನೋವು',
    'ಹೊಟ್ಟೆನೋವು',
    'ಹೊಟ್ಟೆ',
    'ಹೊಟ್ಟೆಯಲ್ಲಿ ನೋವು',
    'पेट दर्द',
    'पेट में दर्द',
    'पेट',
  ],
  vomiting: [
    'vomiting',
    'vomit',
    'throwing up',
    'nausea',
    'ವಾಂತಿ',
    'ವಾಂತಿ ಆಗುತ್ತಿದೆ',
    'ವಾಂತಿ ಬರ್ತಿದೆ',
    'उल्टी',
    'उलटी',
    'जी मिचलाना',
  ],
  dizziness: [
    'dizziness',
    'dizzy',
    'spinning',
    'vertigo',
    'lightheaded',
    'ತಲೆತಿರುಗುವಿಕೆ',
    'ತಲೆ ಸುತ್ತು',
    'ತಲೆ ಸುತ್ತುತ್ತಿದೆ',
    'ಚಕ್ಕರ್',
    'चक्कर',
    'सिर घूमना',
  ],
  weakness: [
    'weakness',
    'weak',
    'tired',
    'tiredness',
    'fatigue',
    'ಬಲಹೀನತೆ',
    'ಸುಸ್ತು',
    'ನಿಶ್ಯಕ್ತಿ',
    'कमज़ोरी',
    'कमजोरी',
    'थकान',
    'सुस्ती',
  ],
  body_pain: [
    'body pain',
    'body ache',
    'muscle pain',
    'joint pain',
    'ಮೈಕೈ ನೋವು',
    'ಮೈ ನೋವು',
    'ಕೈಕಾಲು ನೋವು',
    'शरीर में दर्द',
    'शरीर दर्द',
    'बदन दर्द',
    'हाथ पैर दर्द',
  ],
  other: ['other', 'something else', 'ಇತರೆ', 'ಅನ್ಯ', 'ಬೇರೆ ತೊಂದರೆ', 'अन्य', 'दूसरा', 'कुछ और'],
};

export const DURATION_SYNONYMS: Record<DurationCode, string[]> = {
  today: [
    'today',
    'this morning',
    'started today',
    'just started',
    'ಇಂದು',
    'ಇವತ್ತು',
    'ಇಂದೇ',
    'ಬೆಳಿಗ್ಗೆಯಿಂದ',
    'आज',
    'आज सुबह',
    'अभी से',
  ],
  '1_2_days': [
    '1 day',
    '2 days',
    '1-2 days',
    'two days',
    'yesterday',
    'one day',
    'ಎರಡು ದಿನ',
    'ಒಂದು ದಿನ',
    'ನಿನ್ನೆ',
    'ನಿನ್ನೆಯಿಂದ',
    'एक दिन',
    'दो दिन',
    'कल से',
    'कल',
  ],
  '3_7_days': [
    '3 days',
    '4 days',
    '5 days',
    '6 days',
    '3-7 days',
    'few days',
    'three days',
    'four days',
    'five days',
    'ಮೂರು ದಿನ',
    'ನಾಲ್ಕು ದಿನ',
    'ಐದು ದಿನ',
    'ಕೆಲವು ದಿನ',
    'तीन दिन',
    'चार दिन',
    'पांच दिन',
    'कुछ दिन',
  ],
  more_than_week: [
    'more than a week',
    'over a week',
    'two weeks',
    '2 weeks',
    '10 days',
    'a week',
    'ಒಂದು ವಾರ',
    'ವಾರದಿಂದ',
    'ವಾರಕ್ಕಿಂತ ಹೆಚ್ಚು',
    'ಹತ್ತು ದಿನ',
    'एक हफ्ते',
    'सप्ताह से अधिक',
    'हफ्ते से ज्यादा',
    'दस दिन',
  ],
  more_than_month: [
    'more than a month',
    'over a month',
    'month',
    'months',
    'ಒಂದು ತಿಂಗಳು',
    'ತಿಂಗಳಿಂದ',
    'ತಿಂಗಳಿಗಿಂತ ಹೆಚ್ಚು',
    'ತಿಂಗಳು',
    'एक महीने',
    'महीने से अधिक',
    'महीना',
  ],
  not_sure: ['not sure', 'dont know', "don't know", 'unsure', 'ಖಚಿತವಿಲ್ಲ', 'ಗೊತ್ತಿಲ್ಲ', 'सुनिश्चित नहीं', 'पता नहीं'],
};

export const SEVERITY_SYNONYMS: Record<SeverityCode, string[]> = {
  mild: ['mild', 'little', 'slight', 'low', 'ಸೌಮ್ಯ', 'ಕಡಿಮೆ', 'ಸ್ವಲ್ಪ', 'हल्का', 'कम', 'थोड़ा'],
  moderate: ['moderate', 'medium', 'bearable', 'ಮಧ್ಯಮ', 'ಪರವಾಗಿಲ್ಲ', 'मध्यम', 'ठीक'],
  very_severe: [
    'very severe',
    'unbearable',
    'extreme',
    'ಅತಿ ತೀವ್ರ',
    'ತುಂಬಾ ತೀವ್ರ',
    'ತುಂಬಾ ಜಾಸ್ತಿ',
    'बहुत गंभीर',
    'बहुत ज्यादा',
    'असहनीय',
  ],
  severe: ['severe', 'bad', 'strong', 'high', 'ತೀವ್ರ', 'ಗಂಭೀರ', 'ಜಾಸ್ತಿ', 'गंभीर', 'तेज़', 'तेज', 'ज्यादा'],
  not_sure: ['not sure', 'unsure', 'dont know', "don't know", 'ಖಚಿತವಿಲ್ಲ', 'ಗೊತ್ತಿಲ್ಲ', 'सुनिश्चित नहीं', 'पता नहीं'],
};

export const PROGRESSION_SYNONYMS: Record<ProgressionCode, string[]> = {
  getting_better: [
    'getting better',
    'better',
    'improving',
    'ಸುಧಾರಿಸುತ್ತಿದೆ',
    'ಕಡಿಮೆಯಾಗುತ್ತಿದೆ',
    'ವಾಸಿಯಾಗುತ್ತಿದೆ',
    'सुधार',
    'बेहतर',
    'कम हो रहा',
  ],
  staying_same: [
    'staying the same',
    'same',
    'no change',
    'unchanged',
    'ಹಾಗೇ ಇದೆ',
    'ಅಷ್ಟೇ ಇದೆ',
    'पहले जैसा',
    'वही',
    'कोई बदलाव नहीं',
  ],
  getting_worse: [
    'getting worse',
    'worse',
    'worsening',
    'increasing',
    'ಹೆಚ್ಚಾಗುತ್ತಿದೆ',
    'ಜಾಸ್ತಿಯಾಗುತ್ತಿದೆ',
    'ಬಿಗ್',
    'बिगड़',
    'बढ़ रहा',
    'ज्यादा हो रहा',
  ],
  comes_and_goes: [
    'comes and goes',
    'on and off',
    'sometimes',
    'ಬಂದು ಹೋಗುತ್ತದೆ',
    'ಆಗಾಗ',
    'आता जाता',
    'आता-जाता',
    'कभी कभी',
  ],
  not_sure: ['not sure', 'unsure', 'dont know', "don't know", 'ಖಚಿತವಿಲ್ಲ', 'सुनिश्चित नहीं', 'पता नहीं'],
};

export const FOLLOWUP_ANSWER_SYNONYMS: Record<FollowUpAnswer, string[]> = {
  yes: [
    'yes',
    'yeah',
    'yep',
    'have it',
    'i agree',
    'agree',
    'correct',
    'ಹೌದು',
    'ಇದೆ',
    'ಸರಿ',
    'ಒಪ್ಪುತ್ತೇನೆ',
    'हाँ',
    'हां',
    'जी',
    'सही',
    'सहमत',
  ],
  no: [
    'no',
    'nope',
    'none',
    'not having',
    'do not',
    'disagree',
    'ಇಲ್ಲ',
    'ಬೇಡ',
    'नहीं',
    'ना',
    'मना',
  ],
  not_sure: ['not sure', 'unsure', 'maybe', 'ಖಚಿತವಿಲ್ಲ', 'ಗೊತ್ತಿಲ್ಲ', 'सुनिश्चित नहीं', 'पता नहीं'],
};

/**
 * Normalize Kannada (೦-೯) and Devanagari (०-९) numerals into ASCII digits before parsing age/mobile.
 */
export function normalizeIndicDigits(raw: string): string {
  return raw
    .replace(/[೦-೯]/g, (ch) => String(ch.charCodeAt(0) - 0x0ce6))
    .replace(/[०-९]/g, (ch) => String(ch.charCodeAt(0) - 0x0966));
}

export function extractLanguageChoice(rawTranscript: string): LanguageCode | null {
  const n = rawTranscript.trim().toLowerCase();
  if (!n) return null;
  if (n.includes('ಕನ್ನಡ') || n.includes('kannada') || n.includes('कन्नड़')) return 'kn';
  if (n.includes('हिन्दी') || n.includes('हिंदी') || n.includes('hindi') || n.includes('ಹಿಂದಿ')) {
    return 'hi';
  }
  if (n.includes('english') || n.includes('ಇಂಗ್ಲಿಷ್') || n.includes('अंग्रेजी')) return 'en';
  return null;
}

export function extractYesNoAnswer(rawTranscript: string): FollowUpAnswer | null {
  const normalized = normalizeIndicDigits(rawTranscript).trim().toLowerCase();
  if (!normalized) return null;
  const res = pickUniqueSingleMatch<FollowUpAnswer>(normalized, FOLLOWUP_ANSWER_SYNONYMS, [
    'not_sure',
    'yes',
    'no',
  ]);
  return res.match;
}

export function extractAgeFromSpeech(rawTranscript: string): number | null {
  const normalized = normalizeIndicDigits(rawTranscript);
  const match = normalized.match(/\b(\d{1,3})\b/);
  if (!match) return null;
  const val = Number.parseInt(match[1], 10);
  if (Number.isNaN(val) || val < 0 || val > 125) return null;
  return val;
}

export function extractGenderFromSpeech(
  rawTranscript: string
): 'female' | 'male' | 'other' | null {
  const n = rawTranscript.trim().toLowerCase();
  if (!n) return null;
  if (
    n.includes('female') ||
    n.includes('woman') ||
    n.includes('ಮಹಿಳೆ') ||
    n.includes('ಹೆಂಗಸು') ||
    n.includes('ಸ್ತ್ರೀ') ||
    n.includes('महिला') ||
    n.includes('औरत') ||
    n.includes('स्त्री')
  ) {
    return 'female';
  }
  if (
    n.includes('male') ||
    n.includes('man') ||
    n.includes('ಪುರುಷ') ||
    n.includes('ಗಂಡಸು') ||
    n.includes('पुरुष') ||
    n.includes('आदमी') ||
    n.includes('मर्द')
  ) {
    return 'male';
  }
  if (n.includes('other') || n.includes('ಇತರೆ') || n.includes('अन्य')) {
    return 'other';
  }
  return null;
}

export function extractAllSymptomsFromText(rawTranscript: string): SymptomCategoryCode[] {
  const normalized = normalizeIndicDigits(rawTranscript).trim().toLowerCase();
  const matched: SymptomCategoryCode[] = [];
  for (const cat of Object.keys(SYMPTOM_SYNONYMS) as SymptomCategoryCode[]) {
    if (matchesAnyKeyword(normalized, SYMPTOM_SYNONYMS[cat])) {
      matched.push(cat);
    }
  }
  return matched;
}

export function extractOptionalDurationFromText(rawTranscript: string): DurationCode | null {
  const normalized = normalizeIndicDigits(rawTranscript).trim().toLowerCase();
  return pickUniqueSingleMatch<DurationCode>(normalized, DURATION_SYNONYMS).match;
}

export function extractOptionalSeverityFromText(rawTranscript: string): SeverityCode | null {
  const normalized = normalizeIndicDigits(rawTranscript).trim().toLowerCase();
  return pickUniqueSingleMatch<SeverityCode>(normalized, SEVERITY_SYNONYMS, [
    'very_severe',
    'severe',
    'moderate',
    'mild',
    'not_sure',
  ]).match;
}

export function extractOptionalProgressionFromText(rawTranscript: string): ProgressionCode | null {
  const normalized = normalizeIndicDigits(rawTranscript).trim().toLowerCase();
  return pickUniqueSingleMatch<ProgressionCode>(normalized, PROGRESSION_SYNONYMS).match;
}

function matchesAnyKeyword(haystack: string, keywords: string[]): boolean {
  return keywords.some((kw) => haystack.includes(kw));
}

function pickUniqueSingleMatch<T extends string>(
  text: string,
  table: Record<T, string[]>,
  priorityOrder?: T[]
): { match: T | null; ambiguous: boolean } {
  const keys = priorityOrder ?? (Object.keys(table) as T[]);
  const matched: T[] = [];
  for (const key of keys) {
    if (matchesAnyKeyword(text, table[key])) {
      if (key === ('severe' as T) && matched.includes('very_severe' as T)) {
        continue;
      }
      matched.push(key);
    }
  }
  if (matched.length === 1) {
    return { match: matched[0], ambiguous: false };
  }
  return { match: null, ambiguous: true };
}

export function interpretSpokenAnswerForStep(
  step: number,
  rawTranscript: string,
  _language: LanguageCode,
  activeFollowUpKey?: FollowUpQuestionKey
): VoiceParsedStepProposal {
  const clean = rawTranscript.trim();
  const normalized = normalizeIndicDigits(clean).toLowerCase();

  if (!clean) {
    return { step, ambiguous: true };
  }

  if (step === 2) {
    const matchedCategories = extractAllSymptomsFromText(clean);
    return {
      step,
      selectedCategories: matchedCategories.length > 0 ? matchedCategories : undefined,
      freeText: clean,
      ambiguous: false,
    };
  }

  if (step === 3) {
    const res = pickUniqueSingleMatch<DurationCode>(normalized, DURATION_SYNONYMS);
    return res.match
      ? { step, duration: res.match, ambiguous: false }
      : { step, ambiguous: true };
  }

  if (step === 4) {
    const res = pickUniqueSingleMatch<SeverityCode>(normalized, SEVERITY_SYNONYMS, [
      'very_severe',
      'severe',
      'moderate',
      'mild',
      'not_sure',
    ]);
    return res.match
      ? { step, severity: res.match, ambiguous: false }
      : { step, ambiguous: true };
  }

  if (step === 5) {
    const res = pickUniqueSingleMatch<ProgressionCode>(normalized, PROGRESSION_SYNONYMS);
    return res.match
      ? { step, progression: res.match, ambiguous: false }
      : { step, ambiguous: true };
  }

  if (step === 6 && activeFollowUpKey) {
    const res = pickUniqueSingleMatch<FollowUpAnswer>(normalized, FOLLOWUP_ANSWER_SYNONYMS, [
      'not_sure',
      'yes',
      'no',
    ]);
    return res.match
      ? {
          step,
          followUpAnswers: { [activeFollowUpKey]: res.match },
          ambiguous: false,
        }
      : { step, ambiguous: true };
  }

  return { step, freeText: clean, ambiguous: false };
}
