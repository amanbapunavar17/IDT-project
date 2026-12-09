import React from 'react';
import {
  Activity,
  ClipboardCheck,
  FileText,
  Globe,
  Home,
  LayoutDashboard,
  Mic,
  Settings,
  Stethoscope,
  UserPlus,
} from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import { ScreenId } from '../../types/kiosk';

export const SCREEN_ORDER: {
  id: ScreenId;
  implementedInMilestone: number;
  pendingTag: string | null;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}[] = [
  { id: 'welcome', implementedInMilestone: 1, pendingTag: null, icon: Home },
  { id: 'language', implementedInMilestone: 1, pendingTag: null, icon: Globe },
  { id: 'registration', implementedInMilestone: 2, pendingTag: null, icon: UserPlus },
  { id: 'dashboard', implementedInMilestone: 2, pendingTag: null, icon: LayoutDashboard },
  { id: 'symptoms', implementedInMilestone: 6, pendingTag: null, icon: Mic },
  { id: 'vitals', implementedInMilestone: 5, pendingTag: null, icon: Activity },
  { id: 'assessment', implementedInMilestone: 6, pendingTag: null, icon: ClipboardCheck },
  { id: 'report', implementedInMilestone: 8, pendingTag: null, icon: FileText },
  { id: 'consultation', implementedInMilestone: 9, pendingTag: 'M9', icon: Stethoscope },
  { id: 'admin', implementedInMilestone: 4, pendingTag: null, icon: Settings },
];

export const KioskNav: React.FC = () => {
  const { activeScreen, setActiveScreen, t } = useKiosk();

  return (
    <nav aria-label="Kiosk workflow" className="border-b border-slate-200 bg-slate-50/90">
      <div className="mx-auto max-w-7xl px-4 py-2.5 sm:px-6">
        <ul className="flex flex-wrap items-center gap-2">
          {SCREEN_ORDER.map((item) => {
            const Icon = item.icon;
            const isCurrent = activeScreen === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setActiveScreen(item.id)}
                  aria-current={isCurrent ? 'page' : undefined}
                  className={`kiosk-touch-target inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition-colors ${
                    isCurrent
                      ? 'border-teal-800 bg-teal-700 text-white shadow-xs'
                      : 'border-slate-300 bg-white text-slate-800 hover:border-teal-600 hover:bg-teal-50'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden={true} />
                  <span>{t.nav[item.id]}</span>
                  {item.pendingTag && (
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-xs font-bold ${
                        isCurrent
                          ? 'bg-teal-900/60 text-teal-50'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {item.pendingTag}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
};
