import React from 'react';

interface VoiceControlButtonProps {
  label: string;
  onClick: () => void;
  icon: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  pressed?: boolean;
}

export const VoiceControlButton: React.FC<VoiceControlButtonProps> = ({
  label,
  onClick,
  icon,
  variant = 'secondary',
  disabled = false,
  pressed,
}) => {
  const variantClasses =
    variant === 'primary'
      ? 'border-teal-800 bg-teal-700 text-white hover:bg-teal-800'
      : variant === 'danger'
      ? 'border-red-700 bg-red-700 text-white hover:bg-red-800'
      : 'border-slate-300 bg-white text-slate-900 hover:border-teal-600 hover:bg-slate-50';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      className={`kiosk-touch-target inline-flex items-center gap-2 rounded-xl border-2 px-4 py-2.5 text-sm font-bold shadow-xs transition-colors disabled:opacity-50 ${variantClasses}`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
};
