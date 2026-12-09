import React, { useId, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Search,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';
import {
  normalizeMobileNumber,
  patientService,
  PatientServiceError,
} from '../../services/patientService';
import { PatientRecord, PatientSearchOutcome } from '../../types/patient';

interface ReturningPatientSearchProps {
  onSelectPatient: (patient: PatientRecord) => void;
  onSwitchToNewPatient: () => void;
}

export const ReturningPatientSearch: React.FC<ReturningPatientSearchProps> = ({
  onSelectPatient,
  onSwitchToNewPatient,
}) => {
  const { t, language } = useKiosk();
  const searchId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState<string>('');
  const [queryError, setQueryError] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [outcome, setOutcome] = useState<PatientSearchOutcome | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);

  const validateQuery = (raw: string): boolean => {
    const trimmed = raw.trim();
    if (!trimmed) return false;
    const digits = normalizeMobileNumber(trimmed);
    // Either a 10-digit mobile number or an ID/code with at least 4 characters
    if (/^\d+$/.test(trimmed.replace(/[\s\-+]/g, ''))) {
      return digits.length === 10;
    }
    return trimmed.length >= 4 && /^[a-zA-Z0-9-]+$/.test(trimmed);
  };

  const executeSearch = async (raw: string) => {
    setQueryError(null);
    setStorageError(null);
    setOutcome(null);
    setSelectedMatchId(null);

    if (!validateQuery(raw)) {
      setQueryError(t.returningPatient.invalidQueryError);
      inputRef.current?.focus();
      return;
    }

    setIsSearching(true);
    try {
      // Brief microtask await so loading state and async repository contract behave uniformly
      const result = await patientService.searchPatients(raw);
      setOutcome(result);
      if (result.kind === 'single' && result.matches[0]) {
        setSelectedMatchId(result.matches[0].id);
      }
    } catch (err) {
      if (err instanceof PatientServiceError) {
        if (err.code === 'BACKEND_UNAVAILABLE') {
          setStorageError(t.returningPatient.backendUnavailableError);
        } else {
          setStorageError(err.message);
        }
      } else {
        setStorageError(t.returningPatient.storageErrorTitle);
      }
    } finally {
      setIsSearching(false);
    }
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void executeSearch(query);
  };

  const handleClear = () => {
    setQuery('');
    setQueryError(null);
    setStorageError(null);
    setOutcome(null);
    setSelectedMatchId(null);
    inputRef.current?.focus();
  };

  const formatDate = (iso: string): string => {
    try {
      const locale = language === 'kn' ? 'kn-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
      return new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  const selectedPatient =
    outcome?.matches.find((m) => m.id === selectedMatchId) ?? null;

  return (
    <div className="kiosk-card rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
      <div className="border-b border-slate-200 pb-5">
        <h2 className="text-2xl font-bold text-slate-900">{t.returningPatient.heading}</h2>
        <p className="mt-1.5 text-base text-slate-700">{t.returningPatient.subheading}</p>
      </div>

      <div role="search">
        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${searchId}-query`} className="text-base font-bold text-slate-900">
              {t.returningPatient.queryLabel}
            </label>
            <span id={`${searchId}-hint`} className="text-sm text-slate-600">
              {t.returningPatient.queryHint}
            </span>
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                ref={inputRef}
                id={`${searchId}-query`}
                name="patientLookupQuery"
                type="text"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (queryError) setQueryError(null);
                }}
                aria-invalid={queryError ? 'true' : 'false'}
                aria-describedby={
                  queryError ? `${searchId}-hint ${searchId}-err` : `${searchId}-hint`
                }
                className={`kiosk-touch-target flex-1 rounded-xl border-2 bg-white px-4 py-3 text-slate-900 ${
                  queryError ? 'border-red-700 bg-red-50/40' : 'border-slate-400'
                }`}
              />
              <div className="flex gap-2.5">
                <button
                  type="submit"
                  disabled={isSearching}
                  className="kiosk-touch-target inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-6 py-3 text-base font-bold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {isSearching ? (
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Search className="h-5 w-5" aria-hidden="true" />
                  )}
                  <span>
                    {isSearching ? t.returningPatient.searchingLabel : t.returningPatient.searchCta}
                  </span>
                </button>

                {query && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="kiosk-touch-target inline-flex items-center justify-center rounded-xl border-2 border-slate-300 bg-white px-4 py-3 text-base font-bold text-slate-800 hover:bg-slate-100"
                  >
                    {t.returningPatient.clearSearchCta}
                  </button>
                )}
              </div>
            </div>
            {queryError && (
              <p
                id={`${searchId}-err`}
                role="alert"
                className="flex items-center gap-1.5 text-sm font-semibold text-red-700"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{queryError}</span>
              </p>
            )}
          </div>
        </form>
      </div>

      {/* Storage Error State */}
      {storageError && (
        <div
          role="alert"
          className="mt-6 rounded-2xl border-2 border-red-300 bg-red-50 p-5 text-red-950"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-6 w-6 shrink-0 text-red-700" aria-hidden="true" />
            <div className="space-y-3">
              <div>
                <h3 className="text-lg font-bold">{t.returningPatient.storageErrorTitle}</h3>
                <p className="mt-1 text-sm font-medium">{storageError}</p>
              </div>
              <button
                type="button"
                onClick={() => void executeSearch(query)}
                className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl border border-red-400 bg-white px-4 py-2.5 text-sm font-bold text-red-900 hover:bg-red-100"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>{t.returningPatient.retrySearchCta}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* No Match State */}
      {outcome?.kind === 'none' && (
        <div
          role="status"
          className="mt-6 rounded-2xl border-2 border-amber-300 bg-amber-50 p-5 text-slate-900"
        >
          <h3 className="text-lg font-bold text-amber-950">{t.returningPatient.noMatchTitle}</h3>
          <p className="mt-1.5 text-base text-slate-800">{t.returningPatient.noMatchBody}</p>
          <button
            type="button"
            onClick={onSwitchToNewPatient}
            className="kiosk-touch-target mt-4 inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-base font-bold text-white hover:bg-teal-800"
          >
            <UserPlus className="h-5 w-5" aria-hidden="true" />
            <span>{t.returningPatient.switchToNewCta}</span>
          </button>
        </div>
      )}

      {/* Multiple Matches State */}
      {outcome?.kind === 'multiple' && (
        <div className="mt-6 space-y-4">
          <div className="rounded-2xl border border-sky-300 bg-sky-50 p-4">
            <div className="flex items-center gap-2 text-lg font-bold text-sky-950">
              <Users className="h-5 w-5 text-sky-700" aria-hidden="true" />
              <h3>{t.returningPatient.multipleMatchTitle}</h3>
            </div>
            <p className="mt-1 text-base text-slate-800">{t.returningPatient.multipleMatchBody}</p>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {outcome.matches.map((match) => {
              const isSelected = selectedMatchId === match.id;
              return (
                <button
                  key={match.id}
                  type="button"
                  onClick={() => setSelectedMatchId(match.id)}
                  aria-pressed={isSelected}
                  className={`kiosk-touch-target flex flex-col justify-between rounded-2xl border-2 p-5 text-start transition-colors ${
                    isSelected
                      ? 'border-teal-700 bg-teal-50'
                      : 'border-slate-300 bg-white hover:border-teal-600'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xl font-bold text-slate-900">{match.fullName}</span>
                      {isSelected && (
                        <CheckCircle2 className="h-6 w-6 shrink-0 text-teal-700" aria-hidden="true" />
                      )}
                    </div>
                    <p className="mt-1 text-sm font-semibold text-teal-900">
                      {t.returningPatient.patientIdLabel}: {match.patientCode}
                    </p>
                  </div>

                  <dl className="mt-3 grid grid-cols-2 gap-2 text-sm text-slate-700">
                    <div>
                      <dt className="font-semibold">{t.returningPatient.villageLabel}</dt>
                      <dd>{match.villageLocation}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold">{t.returningPatient.registeredOnLabel}</dt>
                      <dd>{formatDate(match.createdAt)}</dd>
                    </div>
                  </dl>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Single Match Preview */}
      {outcome?.kind === 'single' && selectedPatient && (
        <div className="mt-6 rounded-2xl border-2 border-emerald-600 bg-emerald-50/70 p-5">
          <div className="flex items-center gap-2 text-lg font-bold text-emerald-950">
            <UserCheck className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <h3>{t.returningPatient.singleMatchTitle}</h3>
          </div>

          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="font-semibold text-slate-600">{t.registrationForm.fullNameLabel}</dt>
              <dd className="mt-0.5 text-lg font-bold text-slate-900">
                {selectedPatient.fullName}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-600">{t.returningPatient.patientIdLabel}</dt>
              <dd className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                {selectedPatient.patientCode}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-600">{t.returningPatient.villageLabel}</dt>
              <dd className="mt-0.5 text-base font-semibold text-slate-900">
                {selectedPatient.villageLocation}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-600">{t.returningPatient.mobileLabel}</dt>
              <dd className="mt-0.5 text-base font-semibold text-slate-900">
                {selectedPatient.mobileNumber ?? t.returningPatient.notProvided}
              </dd>
            </div>
          </dl>
        </div>
      )}

      {/* Confirm & Open Dashboard */}
      {selectedPatient && (
        <div className="mt-6 flex justify-end border-t border-slate-200 pt-5">
          <button
            type="button"
            onClick={() => onSelectPatient(selectedPatient)}
            className="kiosk-touch-target inline-flex items-center gap-2 rounded-xl bg-teal-700 px-6 py-3.5 text-base font-bold text-white hover:bg-teal-800"
          >
            <span>{t.returningPatient.confirmProceedCta}</span>
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
};
