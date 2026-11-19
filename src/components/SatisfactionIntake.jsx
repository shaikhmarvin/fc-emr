import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { SATISFACTION_FEEDBACK, SATISFACTION_QUESTIONS } from "../lib/satisfactionSurvey.js";

export function SatisfactionLock() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

export default function SatisfactionIntake({ patientId, clinicDate, onStatus, onReturn }) {
  const [status, setStatus] = useState(null);
  const [ratings, setRatings] = useState({});
  const [feedback, setFeedback] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const missing = SATISFACTION_QUESTIONS.some(({ key }) => !ratings[key]);

  useEffect(() => {
    let active = true;
    supabase.rpc("patient_satisfaction_intake", {
      target_patient_id: patientId,
      collection_date: clinicDate,
    }).then(({ data, error: loadError }) => {
      if (!active) return;
      if (loadError) {
        setError("The survey could not be loaded. Please try again.");
        return;
      }
      setStatus(data);
      if (data.complete) onStatus("complete");
      else if (!data.priorVisitDate) onStatus("missing");
    });
    return () => { active = false; };
  }, [patientId, clinicDate, onStatus, retry]);

  async function finalize(event) {
    event.preventDefault();
    if (busy || !status?.priorVisitDate || status.complete) return;
    setAttempted(true);
    if (missing) {
      onStatus("missing");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const { data, error: saveError } = await supabase.rpc("patient_satisfaction_intake", {
        target_patient_id: patientId,
        collection_date: clinicDate,
        ratings: SATISFACTION_QUESTIONS.map(({ key }) => ratings[key]),
        comments: feedback,
        expected_prior_encounter_id: status.priorEncounterId,
      });
      if (saveError || !data?.complete) throw new Error("Survey was not finalized");
      setRatings({});
      setFeedback("");
      setStatus(data);
      onStatus("complete");
    } catch {
      setError("Your survey could not be finalized. Please try again or ask clinic staff to reopen it.");
    } finally {
      setBusy(false);
    }
  }

  const canAnswer = status?.priorVisitDate && !status.complete;
  return (
    <form onSubmit={finalize} className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
        <h3 className="text-xl font-semibold text-slate-900">To Be Completed By Patient</h3>
        {status?.priorVisitDate && <p className="text-sm text-slate-700">Previous visit date <strong>{status.priorVisitDate}</strong></p>}
        {!status && !error && <p role="status">Loading survey…</p>}
        {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
        {!status && error && <button type="button" className="text-blue-700 underline" onClick={() => { setError(""); setRetry(retry + 1); }}>Retry</button>}
        {status && !status.priorVisitDate && <p className="text-sm text-red-800">No completed previous general visit was found.</p>}
        {status?.complete && (
          <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
            <p className="flex items-center gap-2 font-semibold"><SatisfactionLock /> Survey complete</p>
            <p className="mt-1 text-sm">Your responses are locked and hidden in intake. Please return the laptop to clinic staff.</p>
          </div>
        )}
        {canAnswer && (
          <div className="space-y-5">
            {attempted && missing && <p role="alert" className="text-sm font-medium text-red-800">Please answer all four rating questions.</p>}
            {SATISFACTION_QUESTIONS.map(({ key, prompt, options }, index) => (
              <fieldset key={key} disabled={busy} className={`rounded-xl border p-4 ${attempted && !ratings[key] ? "border-red-400" : "border-slate-200"}`}>
                <legend className="px-1 font-medium text-slate-900">{index + 1}. {prompt}</legend>
                <div className="flex flex-wrap gap-2">
                  {options.map((option, optionIndex) => (
                    <label key={option} className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm has-[:checked]:border-blue-500">
                      <input type="radio" name={key} checked={ratings[key] === optionIndex + 1}
                        onChange={() => {
                          const next = { ...ratings, [key]: optionIndex + 1 };
                          setRatings(next);
                          if (attempted && SATISFACTION_QUESTIONS.every(question => next[question.key])) onStatus("ready");
                        }} />
                      {option}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            <label className="block font-medium text-slate-900">
              5. {SATISFACTION_FEEDBACK} <span className="text-sm font-normal text-slate-500">(optional)</span>
              <textarea rows={4} maxLength={4000} value={feedback} disabled={busy}
                onChange={event => setFeedback(event.target.value)} className="mt-2 block w-full rounded-xl border border-slate-300 p-3 font-normal" />
            </label>
          </div>
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-3 border-t px-6 py-4">
        <button type="button" disabled={busy} onClick={onReturn} className="rounded-lg border px-4 py-2 text-sm font-medium text-slate-700">
          {canAnswer ? "Leave survey" : "Return to intake"}
        </button>
        {canAnswer && <button type="submit" disabled={busy} className="rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white disabled:opacity-60">
          {busy ? "Finalizing…" : "Finalize Survey"}
        </button>}
      </div>
    </form>
  );
}
