import { useState } from "react";
import { canCompletePresentation } from "../utils";

export default function PresentationButton({ encounter, patientName, onChange }) {
  const [saving, setSaving] = useState(false);
  if (!onChange || !canCompletePresentation(encounter)) return null;
  const completedAt = encounter.presentationCompletedAt;

  return (
    <button
      type="button"
      data-help={completedAt ? "undo-presentation" : "complete-presentation"}
      aria-label={completedAt ? `Undo presentation for ${patientName}` : `Mark ${patientName} as presented`}
      disabled={saving}
      className="rounded-lg border border-indigo-300 bg-white px-3 py-2 text-sm font-semibold text-indigo-800 hover:bg-indigo-50 disabled:opacity-60"
      onClick={async () => {
        setSaving(true);
        try {
          await onChange(encounter.id, completedAt);
        } finally {
          setSaving(false);
        }
      }}
    >
      {saving ? "Saving…" : completedAt ? "Undo Presentation" : "Patient Has Been Presented"}
    </button>
  );
}
