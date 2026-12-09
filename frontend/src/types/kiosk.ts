export type LanguageCode = 'en' | 'kn' | 'hi';

export type ScreenId =
  | 'welcome'
  | 'language'
  | 'registration'
  | 'dashboard'
  | 'symptoms'
  | 'vitals'
  | 'assessment'
  | 'report'
  | 'consultation'
  | 'admin';

export interface ScreenMeta {
  id: ScreenId;
  milestone: number;
  implementedInM1: boolean;
}

export interface LanguageOption {
  code: LanguageCode;
  nativeName: string;
  englishName: string;
  regionLabel: string;
  sampleGreeting: string;
}

export interface ConnectivityState {
  isOnline: boolean;
  lastCheckedAt: string;
  overrideMode: 'auto' | 'force-offline';
}
