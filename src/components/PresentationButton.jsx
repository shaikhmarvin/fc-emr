import { useState } from "react";
import { canCompletePresentation } from "../utils";

export default function PresentationButton({ encounter, patientName, onComplete }) {
  const [saving, setSaving] = useState(false);
  if (!onComplete || !canCompletePresentation(encounter) || encounter.presentationCompletedAt) return null;

  return (
    <button
      type="button"
      data-help="complete-presentation"
      aria-label={`Mark ${patientName} as presented`}
      disabled={saving}
      className="rounded-lg border border-indigo-300 bg-white px-3 py-2 text-sm font-semibold text-indigo-800 hover:bg-indigo-50 disabled:opacity-60"
      onClick={async () => {
        setSaving(true);
        try {
          await onComplete(encounter.id);
        } finally {
          setSaving(false);
        }
      }}
    >
      {saving ? "Saving…" : "Patient Has Been Presented"}
    </button>
  );
}
