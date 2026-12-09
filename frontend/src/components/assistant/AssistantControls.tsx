import React, { useState } from 'react';
import {
  Check,
  Edit3,
  Keyboard,
  Mic,
  RotateCcw,
  Send,
  Square,
  Volume2,
} from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { PendingConfirmationDraft } from '../../services/conversation/conversationTypes';

interface AssistantControlsProps {
  isListening: boolean;
  canSpeakInput: boolean;
  pendingConfirmation: PendingConfirmationDraft | null;
  showSkipOption?: boolean;
  onStartSpeak: () => void;
  onStopSpeak: () => void;
  onRepeatPrompt: () => void;
  onConfirmPending: () => void;
  onRetryPending: () => void;
  onCorrectPendingText: (editedText: string) => void;
  onSubmitTypedText: (text: string) => void;
  onSkipOptional?: () => void;
}

export const AssistantControls: React.FC<AssistantControlsProps> = ({
  isListening,
  canSpeakInput,
  pendingConfirmation,
  showSkipOption = false,
  onStartSpeak,
  onStopSpeak,
  onRepeatPrompt,
  onConfirmPending,
  onRetryPending,
  onCorrectPendingText,
  onSubmitTypedText,
  onSkipOptional,
}) => {
  const { t } = useKiosk();
  const [showTypeBox, setShowTypeBox] = useState(false);
  const [typedValue, setTypedValue] = useState('');
  const [editingPending, setEditingPending] = useState(false);
  const [editedText, setEditedText] = useState('');

  const handleTypedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!typedValue.trim()) return;
    onSubmitTypedText(typedValue.trim());
    setTypedValue('');
    setShowTypeBox(false);
  };

  if (pendingConfirmation) {
    return (
      <div className="space-y-3">
        {editingPending ? (
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={editedText}
              onChange={(e) => setEditedText(e.target.value)}
              className="min-w-[220px] flex-1 rounded-2xl border-2 border-teal-600 bg-white px-4 py-3 text-base font-semibold text-slate-900"
              aria-label={t.voiceKiosk.editTextCta}
            />
            <button
              type="button"
              onClick={() => {
                onCorrectPendingText(editedText);
                setEditingPending(false);
              }}
              className="kiosk-touch-target inline-flex items-center gap-2 rounded-2xl bg-teal-700 px-5 py-3 text-base font-bold text-white hover:bg-teal-800"
            >
              <Check className="h-5 w-5" aria-hidden="true" />
              <span>{t.voiceKiosk.confirmAnswerCta}</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-3">
            {!pendingConfirmation.ambiguous && (
              <button
                type="button"
                onClick={onConfirmPending}
                className="kiosk-touch-target inline-flex items-center gap-2 rounded-2xl bg-emerald-700 px-6 py-4 text-base font-bold text-white shadow-sm hover:bg-emerald-800"
              >
                <Check className="h-5 w-5" aria-hidden="true" />
                <span>{t.voiceKiosk.confirmAnswerCta}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setEditedText(pendingConfirmation.rawTranscript);
                setEditingPending(true);
              }}
              className="kiosk-touch-target inline-flex items-center gap-2 rounded-2xl border-2 border-teal-700 bg-white px-5 py-4 text-base font-bold text-teal-900 hover:bg-teal-50"
            >
              <Edit3 className="h-5 w-5" aria-hidden="true" />
              <span>{t.voiceKiosk.editTextCta}</span>
            </button>

            <button
              type="button"
              onClick={onRetryPending}
              className="kiosk-touch-target inline-flex items-center gap-2 rounded-2xl border border-slate-300 bg-white px-5 py-4 text-base font-bold text-slate-800 hover:bg-slate-100"
            >
              <RotateCcw className="h-5 w-5" aria-hidden="true" />
              <span>{t.voiceKiosk.tryAgainCta}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {isListening ? (
          <button
            type="button"
            onClick={onStopSpeak}
            className="kiosk-touch-target inline-flex items-center gap-3 rounded-2xl bg-red-700 px-7 py-4 text-lg font-bold text-white shadow-md hover:bg-red-800"
          >
            <Square className="h-6 w-6" aria-hidden="true" />
            <span>{t.voiceKiosk.stopListeningCta}</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={!canSpeakInput}
            onClick={onStartSpeak}
            className="kiosk-touch-target inline-flex items-center gap-3 rounded-2xl bg-teal-700 px-7 py-4 text-lg font-bold text-white shadow-md transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-400"
          >
            <Mic className="h-6 w-6" aria-hidden="true" />
            <span>{t.voiceKiosk.tapToSpeakCta}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onRepeatPrompt}
          className="kiosk-touch-target inline-flex items-center gap-2 rounded-2xl border-2 border-slate-300 bg-white px-5 py-4 text-base font-bold text-slate-900 hover:bg-slate-100"
        >
          <Volume2 className="h-5 w-5 text-teal-700" aria-hidden="true" />
          <span>{t.voiceKiosk.repeatPromptCta}</span>
        </button>

        <button
          type="button"
          onClick={() => setShowTypeBox((prev) => !prev)}
          className="kiosk-touch-target inline-flex items-center gap-2 rounded-2xl border-2 border-slate-300 bg-white px-5 py-4 text-base font-bold text-slate-900 hover:bg-slate-100"
        >
          <Keyboard className="h-5 w-5 text-slate-700" aria-hidden="true" />
          <span>{t.voiceKiosk.typeInsteadCta}</span>
        </button>

        {showSkipOption && onSkipOptional && (
          <button
            type="button"
            onClick={onSkipOptional}
            className="kiosk-touch-target inline-flex items-center gap-2 rounded-2xl border border-slate-300 bg-slate-50 px-5 py-4 text-base font-bold text-slate-800 hover:bg-slate-100"
          >
            <span>{t.voiceKiosk.skipOptionalCta}</span>
          </button>
        )}
      </div>

      {showTypeBox && (
        <form onSubmit={handleTypedSubmit} className="flex flex-wrap gap-2.5 pt-1">
          <input
            type="text"
            value={typedValue}
            onChange={(e) => setTypedValue(e.target.value)}
            placeholder={t.voiceKiosk.typePlaceholder}
            className="min-w-[240px] flex-1 rounded-2xl border-2 border-teal-600 bg-white px-4 py-3.5 text-base font-semibold text-slate-900"
            aria-label={t.voiceKiosk.typePlaceholder}
          />
          <button
            type="submit"
            className="kiosk-touch-target inline-flex items-center gap-2 rounded-2xl bg-teal-700 px-6 py-3.5 text-base font-bold text-white hover:bg-teal-800"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span>{t.voiceKiosk.sendTypedCta}</span>
          </button>
        </form>
      )}
    </div>
  );
};
