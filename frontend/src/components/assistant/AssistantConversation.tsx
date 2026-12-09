import React from 'react';
import { MessageSquare } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { ConversationMessage } from '../../services/conversation/conversationTypes';

interface AssistantConversationProps {
  messages: ConversationMessage[];
}

export const AssistantConversation: React.FC<AssistantConversationProps> = ({ messages }) => {
  const { t } = useKiosk();

  if (messages.length === 0) return null;

  const recent = messages.slice(-6);

  return (
    <section
      aria-label={t.voiceKiosk.conversationLogTitle}
      className="rounded-2xl border border-slate-200 bg-slate-50/90 p-3.5 sm:p-4"
    >
      <div className="mb-2 flex items-center gap-1.5 text-xs font-bold tracking-wide text-slate-600 uppercase">
        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t.voiceKiosk.conversationLogTitle}</span>
      </div>
      <ul className="max-h-44 space-y-2 overflow-y-auto pr-1 text-sm">
        {recent.map((msg) => (
          <li
            key={msg.id}
            className={`flex ${msg.sender === 'patient' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-3.5 py-2 font-medium ${
                msg.sender === 'patient'
                  ? 'bg-teal-700 text-white'
                  : 'border border-slate-200 bg-white text-slate-900'
              }`}
            >
              {msg.text}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
};
