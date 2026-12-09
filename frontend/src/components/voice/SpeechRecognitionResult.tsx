import React, { useId } from 'react';
import { AlertCircle, CheckSquare } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { VoiceParsedStepProposal } from '../../services/voice/voiceTypes';

interface SpeechRecognitionResultProps {
  transcript: string;
  isEditing: boolean;
  onTranscriptChange: (value: string) => void;
  parsedProposal: VoiceParsedStepProposal;
}

export const SpeechRecognitionResult: React.FC<SpeechRecognitionResultProps> = ({
  transcript,
  isEditing,
  onTranscriptChange,
  parsedProposal,
}) => {
  const { t } = useKiosk();
  const editInputId = useId();

  const renderSuggestedLabels = (): string | null => {
    if (
      parsedProposal.selectedCategories &&
      parsedProposal.selectedCategories.length > 0
    ) {
      return parsedProposal.selectedCategories
        .map((c) => t.symptomAssessment.categories[c])
        .join(', ');
    }
    if (parsedProposal.duration) {
      return t.symptomAssessment.durations[parsedProposal.duration];
    }
    if (parsedProposal.severity) {
      return t.symptomAssessment.severities[parsedProposal.severity];
    }
    if (parsedProposal.progression) {
      return t.symptomAssessment.progressions[parsedProposal.progression];
    }
    if (parsedProposal.followUpAnswers) {
      const entries = Object.entries(parsedProposal.followUpAnswers);
      if (entries.length > 0) {
        const [qKey, ans] = entries[0];
        return `${
          t.symptomAssessment.followUps[qKey as keyof typeof t.symptomAssessment.followUps]
        } → ${
          t.symptomAssessment.followUpAnswers[
            ans as keyof typeof t.symptomAssessment.followUpAnswers
          ]
        }`;
      }
    }
    return null;
  };

  const suggested = renderSuggestedLabels();

  return (
    <div className="space-y-3 rounded-xl border-2 border-teal-600 bg-white p-4">
      <div className="text-xs font-bold tracking-wide text-teal-900 uppercase">
        {t.voiceAssistant.recognizedHeading}
      </div>

      {isEditing ? (
        <div className="space-y-1">
          <label htmlFor={editInputId} className="block text-sm font-bold text-slate-900">
            {t.voiceAssistant.editTextLabel}
          </label>
          <input
            id={editInputId}
            type="text"
            maxLength={500}
            value={transcript}
            onChange={(e) => onTranscriptChange(e.target.value)}
            className="w-full rounded-xl border-2 border-teal-700 bg-white px-3.5 py-2.5 text-base font-medium text-slate-900"
          />
        </div>
      ) : (
        <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base font-bold text-slate-900">
          “{transcript}”
        </p>
      )}

      {suggested && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-950">
          <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>
            {t.voiceAssistant.suggestedMappingLabel}: {suggested}
          </span>
        </div>
      )}

      {parsedProposal.ambiguous && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-amber-400 bg-amber-50 px-3.5 py-2 text-sm font-semibold text-amber-950"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" aria-hidden="true" />
          <span>{t.voiceAssistant.ambiguousWarning}</span>
        </div>
      )}
    </div>
  );
};
