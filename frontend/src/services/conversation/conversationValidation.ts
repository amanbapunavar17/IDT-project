import { FollowUpQuestionKey } from '../../types/symptoms';
import { ConversationalIntakeDraft } from './conversationTypes';

const BASE_RED_FLAG_KEYS: FollowUpQuestionKey[] = [
  'has_difficulty_breathing',
  'has_chest_discomfort',
  'lost_consciousness',
  'repeated_vomiting',
  'severe_weakness',
];

/**
 * Compute dynamically which follow-up safety questions remain necessary,
 * avoiding repeating questions for symptoms already directly reported.
 */
export function computeRemainingFollowUpKeys(
  draft: ConversationalIntakeDraft
): FollowUpQuestionKey[] {
  const remaining: FollowUpQuestionKey[] = [];
  for (const key of BASE_RED_FLAG_KEYS) {
    if (draft.additionalAnswers[key] !== undefined) {
      continue;
    }
    if (key === 'has_difficulty_breathing' && draft.selectedCategories.includes('difficulty_breathing')) {
      continue;
    }
    if (key === 'has_chest_discomfort' && draft.selectedCategories.includes('chest_discomfort')) {
      continue;
    }
    if (key === 'repeated_vomiting' && draft.selectedCategories.includes('vomiting')) {
      continue;
    }
    if (key === 'severe_weakness' && draft.selectedCategories.includes('weakness')) {
      continue;
    }
    remaining.push(key);
  }
  return remaining;
}

export function validateConversationalRegistration(draft: ConversationalIntakeDraft): string | null {
  if (draft.fullName.trim().length < 2) {
    return 'Patient name must be at least 2 characters.';
  }
  if (draft.ageYears === null || draft.ageYears < 0 || draft.ageYears > 125) {
    return 'Age must be between 0 and 125 years.';
  }
  if (!draft.gender) {
    return 'Gender selection is required.';
  }
  if (draft.villageLocation.trim().length < 2) {
    return 'Village or town name must be at least 2 characters.';
  }
  if (draft.mobileNumber.trim()) {
    const cleanMob = draft.mobileNumber.replace(/\D/g, '');
    if (cleanMob.length !== 10 || !/^[6-9]/.test(cleanMob)) {
      return 'Optional mobile number must be 10 digits starting with 6-9.';
    }
  }
  if (!draft.consentAccepted) {
    return 'Explicit patient consent is mandatory before saving records.';
  }
  return null;
}
