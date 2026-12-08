import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { SATISFACTION_QUESTIONS } from "../lib/satisfactionSurvey.js";
import { useSatisfactionCollection } from "./useSatisfactionCollection.js";
import { minutesBetween } from "../researchAnalytics.js";

const PAGE_SIZE = 50;
const WORKFLOW_TIMES = [
  ["Check-in", "createdAt"],
  ["Undergrad intake completed", "undergradCompletedAt"],
  ["Leadership intake completed", "leadershipIntakeCompletedAt"],
  ["Student assigned", "studentAssignedAt"],
  ["Roomed", "roomedAt"],
  ["Upper level assigned", "upperLevelAssignedAt"],
  ["Visit completed", "visitCompletedAt"],
  ["Medication picked up", "pharmacyPickedUpAt"],
];
const WORKFLOW_INTERVALS = [
  ["Check-in to undergrad intake", "createdAt", "undergradCompletedAt"],
  ["Undergrad to leadership intake", "undergradCompletedAt", "leadershipIntakeCompletedAt"],
  ["Leadership intake to student assignment", "leadershipIntakeCompletedAt", "studentAssignedAt"],
  ["Student to upper-level assignment", "studentAssignedAt", "upperLevelAssignedAt"],
  ["Student assignment to visit completion", "studentAssignedAt", "visitCompletedAt"],
  ["Check-in to visit completion", "createdAt", "visitCompletedAt"],
  ["Visit completion to medication pickup", "visitCompletedAt", "pharmacyPickedUpAt"],
];

const timeFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  hour: "numeric",
  minute: "2-digit",
});

export default function SatisfactionResearch({ startDate, endDate, readOnly = false }) {
  const [collection, setCollection] = useSatisfactionCollection();
  const [savingCollection, setSavingCollection] = useState(false);
  const [collectionError, setCollectionError] = useState("");
  const [page, setPage] = useState(0);
  const [result, setResult] = useState(null);
  const [reload, setReload] = useState(0);
  const queryKey = `${page}:${reload}`;
  const current = result?.queryKey === queryKey ? result : null;

  useEffect(() => {
    let active = true;
    let query = supabase.from("patient_satisfaction_surveys")
      .select("patient_id,survey_date,finalized_at,prior_visit_date,overall,listening,clarity,comfort,feedback,prior_workflow,patient:patients!patient_id(name,mrn)", { count: "exact" })
      .order("survey_date", { ascending: false })
      .order("patient_id")
      .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
    if (startDate) query = query.gte("survey_date", startDate);
    if (endDate) query = query.lte("survey_date", endDate);
    query.then(({ data, count, error }) => {
      if (active) setResult({ queryKey, rows: data || [], count: count || 0, error });
    });
    return () => { active = false; };
  }, [startDate, endDate, page, queryKey]);

  async function toggleCollection() {
    setSavingCollection(true);
    setCollectionError("");
    try {
      const { data, error } = await supabase.from("satisfaction_collection_settings")
        .update({ enabled: !collection.enabled }).eq("id", true).select("enabled").single();
      if (error) throw error;
      setCollection({ enabled: data.enabled, error: null });
    } catch {
      setCollectionError("Could not update survey collection. Try again.");
    } finally {
      setSavingCollection(false);
    }
  }

  return (
    <section aria-label="Patient satisfaction surveys" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold text-slate-900">Satisfaction Survey</h3>
        {!readOnly && <button type="button" role="switch" aria-label="Allow new survey responses"
          aria-checked={collection?.enabled === true}
          disabled={typeof collection?.enabled !== "boolean" || savingCollection}
          data-help="survey-collection" onClick={toggleCollection}
          className={`rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50 ${collection?.enabled
            ? "border-emerald-300 bg-emerald-50 text-emerald-800"
            : "border-slate-300 bg-white text-slate-700"}`}>
          {savingCollection ? "Saving…" : collection?.error ? "Setting unavailable" : collection ? (collection.enabled ? "New responses: On" : "New responses: Off") : "Loading setting..."}
        </button>}
      </div>
      {!readOnly && (collectionError || collection?.error) && (
        <p role="alert" className="text-sm text-red-800">
          {collectionError || "Could not load the survey collection setting."}
        </p>
      )}
      <p className="text-sm text-slate-600">From and Through filter by the date patients completed the survey. Staff assignments and workflow times come from the previous completed general visit.</p>
      {!current && <p role="status" className="text-sm text-slate-600">Loading surveys…</p>}
      {current?.error && (
        <p role="alert" className="text-sm text-red-800">Surveys could not be loaded.{" "}
          <button type="button" onClick={() => setReload(reload + 1)} className="font-semibold underline">Retry</button>
        </p>
      )}
      {current && !current.error && (
        <>
          <p className="text-sm font-medium text-slate-700">{current.count} completed {current.count === 1 ? "survey" : "surveys"}</p>
          {current.rows.length > 0 && <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-700">
                <tr>{["Patient name", "MRN", "Previous visit", "Survey completed", "Medical student", "Upper level",
                  ...SATISFACTION_QUESTIONS.map(question => question.label), "Visit timing & feedback",
                ].map(label => <th key={label} scope="col" className="px-3 py-3 align-bottom">{label}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {current.rows.map(row => {
                  const workflow = row.prior_workflow;
                  return (
                    <tr key={`${row.patient_id}:${row.survey_date}`} className="align-top">
                      <td className="whitespace-nowrap px-3 py-3">{row.patient?.name || "-"}</td>
                      <td className="whitespace-nowrap px-3 py-3">{row.patient?.mrn || "-"}</td>
                      <td className="whitespace-nowrap px-3 py-3">{row.prior_visit_date}</td>
                      <td className="whitespace-nowrap px-3 py-3">{row.survey_date}<br />{timeFormat.format(new Date(row.finalized_at))}</td>
                      <td className="px-3 py-3">{workflow.student || "—"}</td>
                      <td className="px-3 py-3">{workflow.upperLevel || "—"}</td>
                      {SATISFACTION_QUESTIONS.map(({ key, options }) => <td key={key} className="px-3 py-3">{options[row[key] - 1]}</td>)}
                      <td className="min-w-56 px-3 py-3">
                        <details>
                          <summary className="cursor-pointer font-medium text-blue-700">View details</summary>
                          <dl className="mt-2 space-y-1 text-xs">
                            <div><dt className="inline font-medium">Room </dt><dd className="inline">{workflow.room || "—"}</dd></div>
                            {WORKFLOW_TIMES.map(([label, key]) => (
                              <div key={key}><dt className="inline font-medium">{label} </dt><dd className="inline">{workflow[key] ? timeFormat.format(new Date(workflow[key])) : "—"}</dd></div>
                            ))}
                            {WORKFLOW_INTERVALS.map(([label, start, end]) => {
                              const minutes = minutesBetween(workflow[start], workflow[end]);
                              return <div key={label}><dt className="inline font-medium">{label} </dt><dd className="inline">{minutes == null ? "—" : `${minutes} min`}</dd></div>;
                            })}
                          </dl>
                          <p className="mt-3 font-medium">Patient feedback</p>
                          <p className="mt-1 whitespace-pre-wrap break-words">{row.feedback || "No written feedback."}</p>
                        </details>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>}
          {current.count > PAGE_SIZE && <div className="flex items-center gap-3 text-sm">
            <button type="button" disabled={!page} onClick={() => setPage(page - 1)} className="rounded border px-3 py-1 disabled:opacity-50">Previous</button>
            <span>Page {page + 1} of {Math.ceil(current.count / PAGE_SIZE)}</span>
            <button type="button" disabled={(page + 1) * PAGE_SIZE >= current.count} onClick={() => setPage(page + 1)} className="rounded border px-3 py-1 disabled:opacity-50">Next</button>
          </div>}
        </>
      )}
    </section>
  );
}
