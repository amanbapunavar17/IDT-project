import React, { useEffect, useRef } from 'react';
import { AlertTriangle, PhoneCall, ShieldAlert, X } from 'lucide-react';
import { useKiosk } from '../../context/KioskContext';

export const EmergencyDialog: React.FC = () => {
  const {
    t,
    emergencyOpen,
    closeEmergencyDialog,
    acknowledgeEmergencyPreview,
    lastEmergencyAckAt,
  } = useKiosk();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (emergencyOpen && !dialog.open) {
      dialog.showModal();
    } else if (!emergencyOpen && dialog.open) {
      dialog.close();
    }
  }, [emergencyOpen]);

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (dialog) {
      if (dialog.returnValue === 'confirm') {
        acknowledgeEmergencyPreview();
      }
      dialog.returnValue = '';
    }
    closeEmergencyDialog();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="emergency-dialog-title"
      onClose={handleClose}
      className="w-full"
    >
      <div className="p-6 sm:p-7">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700">
              <AlertTriangle className="h-7 w-7" aria-hidden="true" />
            </div>
            <div>
              <h1
                id="emergency-dialog-title"
                className="text-xl font-bold text-slate-900 sm:text-2xl"
              >
                {t.emergencyDialog.title}
              </h1>
              <p className="text-sm font-medium text-slate-600">{t.emergencyDialog.deviceInfo}</p>
            </div>
          </div>

          <div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close('cancel')}
              aria-label={t.common.close}
              className="kiosk-touch-target inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white p-2.5 text-slate-700 hover:bg-slate-100"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="mt-5 space-y-4">
          <p className="text-base leading-relaxed text-slate-800">{t.emergencyDialog.description}</p>

          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
              <p>{t.emergencyDialog.callNotice}</p>
            </div>
          </div>

          {lastEmergencyAckAt && (
            <div
              role="status"
              className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-sm font-medium text-emerald-900"
            >
              {t.emergencyDialog.recordedNote}
            </div>
          )}
        </div>

        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => dialogRef.current?.close('cancel')}
            autoFocus
            className="kiosk-touch-target inline-flex items-center justify-center rounded-xl border-2 border-slate-400 bg-white px-5 py-3 text-base font-semibold text-slate-900 hover:bg-slate-100"
          >
            {t.emergencyDialog.cancel}
          </button>
          <button
            type="button"
            onClick={() => dialogRef.current?.close('confirm')}
            className="kiosk-touch-target inline-flex items-center justify-center gap-2 rounded-xl bg-red-700 px-5 py-3 text-base font-semibold text-white hover:bg-red-800"
          >
            <PhoneCall className="h-5 w-5" aria-hidden="true" />
            <span>{t.emergencyDialog.confirmTrigger}</span>
          </button>
        </div>
      </div>
    </dialog>
  );
};
