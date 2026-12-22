import SatisfactionResearch from "./SatisfactionResearch.jsx";
import ResearchVisitSearch from "./ResearchVisitSearch.jsx";
import SpecialtyAnalytics from "./SpecialtyAnalytics.jsx";
import { patientsForClinicEvent } from "../utils/clinicEvents.js";
import { fetchAttendingArrivals } from "../api/clinicStaffRoster.js";
import { supabase } from "../lib/supabase";
import ResearchCalculations from "./ResearchCalculations.jsx";
import ClinicalResearchStats from "./ClinicalResearchStats.jsx";
import ResearchDetailSort from "./ResearchDetailSort.jsx";
import { sortResearchDetails } from "../lib/researchDetailSort.js";
import { researchClinicalStatus } from "../lib/researchClinicalStatus.js";
import { useEffect, useMemo, useRef, useState } from "react";
import "./ResearchView.css";
import ResearchStudies from "./ResearchStudies.jsx";
import { buildResearchReport, buildTransportationReturnStats, normalizeDate, minutesBetween, completionTime, isComplete, percent } from "../researchAnalytics.js";

function Metric({ label, value, helper, onClick }) {
  const Component = onClick ? "button" : "div";
  return (
    <Component type={onClick ? "button" : undefined} onClick={onClick} className={`research-metric min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3 text-left sm:p-4 ${onClick ? "transition hover:border-blue-300 hover:bg-blue-50" : ""}`}>
      <p className="text-sm font-medium text-slate-600">{label}</p>
      <p className="mt-1 break-words text-xl font-bold text-slate-900 sm:text-2xl">{value}</p>
      {helper ? <p className="mt-1 break-words text-xs text-slate-500">{helper}</p> : null}
    </Component>
  );
}

function Breakdown({ title, values, total, onSelect }) {
  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <h3 className="font-semibold text-slate-900">{title}</h3>
      <div className="mt-3 space-y-2">
        {values.length ? values.map(([label, count]) => (
          <button type="button" onClick={() => onSelect?.(label)} key={label} className="flex w-full flex-col items-start justify-between gap-1 rounded-lg px-1 py-1 text-left text-sm hover:bg-blue-50 sm:flex-row sm:items-center sm:gap-3">
            <span className="break-words text-slate-600">{label}</span>
            <span className="shrink-0 font-semibold text-slate-900">{count} <span className="font-normal text-slate-400">({percent(count, total)})</span></span>
          </button>
        )) : <p className="text-sm text-slate-500">No recorded responses.</p>}
      </div>
    </div>
  );
}

export default function ResearchView({ isActive = true, patients = [], programEntries = [], womensHealthEventDate = "", isResearchOwner = false, leadershipAccessEnabled = false, onLeadershipAccessChange, onOpenPatientChart, onSaveHistoricalA1c, readOnly = false }) {
  const today = new Date().toISOString().slice(0, 10);
  const [startDate, setStartDate] = useState(`${today.slice(0, 4)}-01-01`);
  const [endDate, setEndDate] = useState(today);
  const [drilldown, setDrilldown] = useState(null);
  const [socialWorkNotePopup, setSocialWorkNotePopup] = useState(null);
  const socialWorkNoteDialogRef = useRef(null);
  const [detailSort, setDetailSort] = useState('newest');
  const sortedDetailRows = useMemo(() => sortResearchDetails(drilldown?.rows || [], detailSort), [drilldown, detailSort]);
  const patientsById = useMemo(() => new Map(patients.map(patient => [String(patient.id), patient])), [patients]);

  function renderVisitLinks(row) {
    const patient = patientsById.get(String(row.patientId));
    const ids = new Set((row.encounterIds || [row.encounterId]).filter(id => id != null).map(String));
    const visits = (patient?.encounters || []).filter(encounter => ids.has(String(encounter.id)));
    if (!onOpenPatientChart || !visits.length) return "Visit unavailable";
    return <div className="flex flex-col items-start gap-1">
      {visits.map((visit, index) => (
        <button key={visit.id} type="button"
          className="font-semibold text-blue-700 hover:underline"
          aria-label={`Open ${row.patient}'s visit on ${row.date}${visits.length > 1 ? `, visit ${index + 1}` : ""}`}
          onClick={() => onOpenPatientChart(patient.id, visit.id)}
        >{visits.length > 1 ? `Open visit ${index + 1}` : "Open visit"}</button>
      ))}
    </div>;
  }

  function renderSocialWork(row) {
    const patient = patientsById.get(String(row.patientId));
    const ids = new Set((row.encounterIds || [row.encounterId]).filter(id => id != null).map(String));
    const notes = (patient?.socialWorkNotes || []).filter(note =>
      note.encounterId != null && ids.has(String(note.encounterId)) && note.noteText?.trim()
    );
    const status = row.socialWorkSeenAt
      ? new Date(row.socialWorkSeenAt).toLocaleString([], {
        timeZone: "America/Chicago", dateStyle: "medium", timeStyle: "short",
      })
      : row.socialWorkSeen ? "Seen (time unrecorded)" : "No seen status recorded";

    return <div className="space-y-2">
      <div>{status}</div>
      {notes.length > 0 && (
        <button type="button" className="font-semibold text-blue-700 hover:underline"
          onClick={() => setSocialWorkNotePopup({ patient: row.patient, date: row.date, notes })}
        >
          {notes.length === 1 ? "View social work note" : `View social work notes (${notes.length})`}
        </button>
      )}
    </div>;
  }

  const detailColumns = [
    ["Patient", row => row.patient],
    ["Clinic date", row => drilldown?.visitSearch ? (
      <div className="space-y-1">
        <div>{row.date || "-"}</div>
        {renderVisitLinks(row)}
      </div>
    ) : row.date || "-"],
    ["MRN", row => {
      const patient = patientsById.get(String(row.patientId)) ||
        (row.encounterId != null && patients.find(item =>
          item.encounters?.some(encounter => String(encounter.id) === String(row.encounterId))
        ));
      return patient?.mrn || "-";
    }],
    ...(drilldown?.visitSearch ? [
      ["Recorded sex", row => row.sex || "Unknown"],
      ["Age at visit", row => row.age ?? "Unknown"],
      ...(drilldown.showSocialWork ? [["Social work", renderSocialWork]] : []),
      ["Chief complaint", row => row.value],
      ["Matching lab results", row => row.source],
    ] : [
      ["Recorded value", row => row.value],
      ["How recorded", row => row.source],
    ]),
  ];
  const [clinicEvent, setClinicEvent] = useState("");
  const [study, setStudy] = useState("patients");
  const [transportDiagnosis, setTransportDiagnosis] = useState("");
  const [dailyPage, setDailyPage] = useState(0);
  const dialogRef = useRef(null);
  const detailScrollRef = useRef(0);
  useEffect(() => {
    if (!drilldown || !isActive) return;
    const previousFocus = document.activeElement;
    const dialog = dialogRef.current;
    dialog.showModal();
    dialog.querySelector(".research-dialog-body").scrollTop = detailScrollRef.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      detailScrollRef.current = dialog.querySelector(".research-dialog-body").scrollTop;
      dialog.close();
      document.body.style.overflow = overflow;
      previousFocus?.focus({ preventScroll: true });
    };
  }, [drilldown, isActive]);

  useEffect(() => {
    const dialog = socialWorkNoteDialogRef.current;
    if (!dialog || !drilldown || !isActive) return;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      trigger?.focus({ preventScroll: true });
    };
  }, [socialWorkNotePopup, drilldown, isActive]);

  const [attendingArrivals, setAttendingArrivals] = useState({});
  const [arrivalError, setArrivalError] = useState("");
  useEffect(() => {
    if (!isActive) return;
    let cancelled = false;
    async function loadArrivals() {
      try {
        const arrivals = await fetchAttendingArrivals(startDate, endDate);
        if (!cancelled) { setAttendingArrivals(arrivals); setArrivalError(""); }
      } catch (error) {
        if (!cancelled) { setAttendingArrivals({}); setArrivalError("Attending arrival times could not be loaded. Student timing is using recorded assignment times."); }
        console.error("Failed to load attending arrivals:", error);
      }
    }
    loadArrivals();
    const channel = supabase.channel("research-attending-arrivals")
      .on("postgres_changes", { event: "*", schema: "public", table: "clinic_staff_roster" }, loadArrivals).subscribe();
    return () => { cancelled = true; supabase.removeChannel(channel); };
  }, [startDate, endDate, isActive]);

  const report = useMemo(() => buildResearchReport(patients, startDate, endDate, clinicEvent, womensHealthEventDate, attendingArrivals), [patients, startDate, endDate, clinicEvent, womensHealthEventDate, attendingArrivals]);
  const transportGroup = report.groups.find(group => group.label === transportDiagnosis);
  const transportStats = useMemo(() => transportGroup ? buildTransportationReturnStats(transportGroup.rows) : report.transportationReturnStats, [report, transportGroup]);
  const transportVisitCount = (transportGroup?.rows ?? report.rows).length;

  function showRows(title, sourceRows, recordedField = "Encounter included") {
    detailScrollRef.current = 0;
    setDrilldown({
      title,
      clinical: ["HTN+ only", "DM+ only", "HTN+ and DM+"].includes(recordedField) ? recordedField : null,
      rows: sourceRows.map((row) => ({
        patient: row.patientName,
        patientId: row.patientId,
        date: row.date || normalizeDate(row.encounter?.clinicDate),
        encounterId: row.encounter?.id,
        value: recordedField === "Pharmacy outcome" ? (row.encounter.pharmacyPickedUpAt || row.encounter.pharmacy_picked_up_at ? "picked up" : (row.encounter.pharmacyStatus || row.encounter.pharmacy_status || "Not recorded").replaceAll("_", " ")) : recordedField === "Language" ? row.language : recordedField === "Transportation" ? row.transportation : recordedField === "PAP smear" ? row.pap : recordedField === "Mammogram" ? row.mammogram : recordedField,
        source: recordedField.startsWith("HTN")
          ? `${row.chronic?.htnSource || "Historical general-clinic intake"}${row.chronic?.htnDate ? ` on ${row.chronic.htnDate}` : ""}`
          : recordedField.startsWith("DM")
            ? `${row.chronic?.dmSource || "Historical general-clinic intake"}${row.chronic?.dmDate ? ` on ${row.chronic.dmDate}` : ""}`
            : ["Language", "Transportation", "PAP smear", "Mammogram"].includes(recordedField)
              ? "Saved encounter intake"
              : "Encounter workflow timestamps/status",
      })),
    });
  }

  function showTiming(title, sourceRows, startField, endSelector = completionTime) {
    detailScrollRef.current = 0;
    setDrilldown({
      title,
      rows: sourceRows.map((row) => {
        const start = typeof startField === "function" ? startField(row.encounter) : row.encounter?.[startField];
        const end = typeof endSelector === "function" ? endSelector(row.encounter) : row.encounter?.[endSelector];
        const minutes = minutesBetween(start, end);
        return { patient: row.patientName, date: row.date, encounterId: row.encounter?.id, value: minutes === null ? "Not calculable" : `${minutes} minutes`, source: `${start ? new Date(start).toLocaleString() : "Missing start"} → ${end ? new Date(end).toLocaleString() : "missing end"}${minutes === null && start && end ? " · outside valid 1–480 minute range" : ""}` };
      }),
    });
  }

  return (
    <div className="research-view min-w-0 p-2 sm:p-4 lg:p-5">
      {drilldown ? (
        <dialog ref={dialogRef} aria-labelledby="research-detail-title" className="research-dialog" onCancel={() => setDrilldown(null)} onClick={(event) => { if (event.target === event.currentTarget) setDrilldown(null); }}>
          <div className="research-dialog-content" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-4">
              <div><h2 id="research-detail-title" className="text-lg font-bold text-slate-900">{drilldown.title}</h2><p className="text-sm text-slate-500">{drilldown.visitSearch ? drilldown.summary : `${drilldown.rows.length} contributing data point(s).`}</p></div>
              <button type="button" onClick={() => setDrilldown(null)} className="shrink-0 rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700">Close</button>
            </div>
            <div className="border-b border-slate-200 p-4"><ResearchDetailSort value={detailSort} onChange={setDetailSort} /></div>
            <div className="research-dialog-body">
              {drilldown.clinical ? (
                <table className="research-table">
                  <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500"><tr>
                    {['Patient', 'MRN', 'Clinic date', ...(drilldown.clinical.includes('HTN') ? ['BP entered'] : []), ...(drilldown.clinical.includes('DM') ? ['A1C entered'] : []), 'Chart'].map(label => <th key={label} className="px-4 py-3">{label}</th>)}
                  </tr></thead>
                  <tbody className="divide-y divide-slate-200">{sortedDetailRows.map((row, index) => {
                    const patient = patients.find(item => String(item.id) === row.patientId);
                    const status = researchClinicalStatus(patient, row.date);
                    const openChart = () => { onOpenPatientChart?.(patient.id, row.encounterId); };
                    return <tr key={row.encounterId + '-' + index}>
                      <td data-label="Patient" className="px-4 py-3 font-medium">{row.patient}</td>
                      <td data-label="MRN" className="px-4 py-3">{patient?.mrn || '—'}</td>
                      <td data-label="Clinic date" className="px-4 py-3">{row.date}</td>
                      {(drilldown.clinical.includes('HTN') ? ['bp'] : []).concat(drilldown.clinical.includes('DM') ? ['a1c'] : []).map(key => <td key={key} data-label={key === 'bp' ? 'BP entered' : 'A1C entered'} className="px-4 py-3">
                        <label className="flex items-center gap-2"><input type="checkbox" checked={status[key].length > 0} readOnly aria-label={(key === 'bp' ? 'BP' : 'A1C') + ' saved for ' + row.patient + ' on ' + row.date} /><span>{status[key].join(', ') || 'Missing'}</span></label>
                      </td>)}
                      <td data-label="Chart" className="px-4 py-3"><button type="button" disabled={!patient || !onOpenPatientChart} onClick={openChart} className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Open visit</button></td>
                    </tr>;
                  })}</tbody>
                </table>
              ) : (
                <table className="research-table">
                  <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500"><tr>
                    {detailColumns.map(([label]) => <th key={label} scope="col" className="px-4 py-3">{label}</th>)}
                  </tr></thead>
                  <tbody className="divide-y divide-slate-200">
                    {sortedDetailRows.map((row, index) => (
                      <tr key={`${row.encounterId}-${index}`}>
                        {detailColumns.map(([label, display]) => (
                          <td key={label} data-label={label} className="break-words px-4 py-3">{display(row)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
          {socialWorkNotePopup && (
            <dialog
              ref={socialWorkNoteDialogRef}
              aria-labelledby="research-social-work-note-title"
              className="m-auto w-[calc(100%_-_2rem)] max-w-lg overflow-hidden rounded-xl bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/40"
              onCancel={event => {
                event.preventDefault();
                event.stopPropagation();
                setSocialWorkNotePopup(null);
              }}
              onClick={event => {
                event.stopPropagation();
                if (event.target === event.currentTarget) setSocialWorkNotePopup(null);
              }}
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3">
                <div>
                  <h3 id="research-social-work-note-title" className="text-base font-bold">
                    {socialWorkNotePopup.notes.length === 1 ? "Social work note" : "Social work notes"}
                  </h3>
                  <p className="text-sm text-slate-600">{socialWorkNotePopup.patient} · {socialWorkNotePopup.date}</p>
                </div>
                <button type="button" onClick={() => setSocialWorkNotePopup(null)}
                  className="shrink-0 rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700"
                >Close</button>
              </div>
              <div className="max-h-[60dvh] space-y-3 overflow-y-auto px-4 py-3" tabIndex={0} role="region" aria-label="Social work note text">
                {socialWorkNotePopup.notes.map(note => (
                  <article key={note.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <p className="text-xs font-semibold text-slate-600">
                      {note.status === "completed" ? "Completed" : "Draft"}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-800">{note.noteText}</p>
                  </article>
                ))}
              </div>
            </dialog>
          )}
        </dialog>
      ) : null}
      <div className="min-w-0 rounded-2xl bg-white p-3 shadow sm:p-4 lg:p-5">
        <div className="research-header">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">Research</h2>
            {study !== "satisfaction" && <p className="mt-1 max-w-3xl text-sm text-slate-600">Language, disease, transportation, screening, and return analyses include general-clinic visits only. Refill visits appear separately in pharmacy use and wait-time comparisons. Currently fired patients are excluded from every tracker tab and included again when their fired status is cleared. HTN+ and DM+ carry forward from the patient chronic-condition profile or general-clinic intakes.</p>}
          </div>
          <div className="research-filters">
            {study !== "satisfaction" && <label className="text-xs font-semibold text-slate-600">Clinic statistics
              <select value={clinicEvent} onChange={(event) => { setClinicEvent(event.target.value); setDailyPage(0); setDrilldown(null); }} className="mt-1 block w-full rounded-lg border p-2">
                <option value="">Regular clinic</option>
                <option value="womens_health_day">Women's Health Day</option>
              </select>
            </label>}
            {isResearchOwner ? (
              <button type="button" onClick={() => onLeadershipAccessChange?.(!leadershipAccessEnabled)} className={`rounded-lg border px-3 py-2 text-sm font-semibold sm:col-span-2 ${leadershipAccessEnabled ? "border-amber-300 bg-amber-50 text-amber-800" : "border-blue-300 bg-blue-50 text-blue-800"}`}>
                {leadershipAccessEnabled ? "Make Private to Me" : "Make Public to Leadership"}
              </button>
            ) : null}
            <label className="min-w-0 text-xs font-semibold text-slate-600">From<input type="date" value={startDate} onChange={(event) => { setStartDate(event.target.value); setDailyPage(0); }} className="mt-1 block w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" /></label>
            <label className="min-w-0 text-xs font-semibold text-slate-600">Through<input type="date" value={endDate} onChange={(event) => { setEndDate(event.target.value); setDailyPage(0); }} className="mt-1 block w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" /></label>
          </div>
        </div>

        {startDate && endDate && startDate > endDate && <p role="alert" className="text-sm text-red-700">Choose a From date on or before the Through date.</p>}
        <nav aria-label="Research studies" className="research-navigation">
          {[["patients", "Patients & returns"], ["chronic", "Chronic conditions management"], ["access", "Language & access"], ["times", "Visit times"], ["pharmacy", "Pharmacy & refills"], ["screening", "Screening"], ["visit-search", "Visit search"], ["specialty", "Specialty tracker"], ["satisfaction", "Satisfaction Survey"]].map(([key, label]) => (
            <button data-help={`research-${key}`} key={key} type="button" aria-current={study === key ? "page" : undefined} aria-controls="research-study-panel" onClick={() => { setStudy(key); setDailyPage(0); }} className={study === key ? "research-nav-active" : ""}>{label}</button>
          ))}
        </nav>
        <div id="research-study-panel" className="research-study-panel">
        {isActive && study === "satisfaction" && (!startDate || !endDate || startDate <= endDate) && (
          <SatisfactionResearch key={`${startDate}:${endDate}`} startDate={startDate} endDate={endDate} readOnly={readOnly} />
        )}
        <div hidden={study !== "visit-search"}>
          <ResearchVisitSearch patients={patients} startDate={startDate} endDate={endDate} clinicEvent={clinicEvent} eventDate={womensHealthEventDate} onInspect={setDrilldown} />
        </div>
        <ResearchStudies key={`${clinicEvent}-${startDate}-${endDate}`} report={report} study={study} onInspect={setDrilldown}>
          {study === "patients" && (
            <div className="mt-6 min-w-0 rounded-xl border border-slate-200 p-4">
              <h3 className="font-semibold text-slate-900">Transportation and return visits</h3>
              <label className="mt-3 flex flex-wrap items-center gap-2 text-sm font-medium">
                Diagnosis group
                <select className="rounded-lg border border-slate-300 bg-white p-2" value={transportDiagnosis} onChange={event => setTransportDiagnosis(event.target.value)}>
                  <option value="">All patients</option>
                  {report.groups.map(group => <option key={group.label} value={group.label}>{group.label}</option>)}
                </select>
              </label>
              <p className="mt-1 text-xs text-slate-600">Visit share uses all general-clinic visits in the selected diagnosis group. Each visit counts under the mode recorded that day. Patients can appear in more than one mode. Returns are counted after a patient’s first visit using that mode, and later visits may use a different mode.</p>
              <div className="mt-3 rounded-lg border border-slate-200">
                <table className="research-table">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>
                    {["Transportation", "Visits", "Visit share", "Unique patients", "Patients who returned", "Return rate", "1 return visit", "2 return visits", "3 return visits", "4+ return visits", "Avg days between general visits"].map(label => <th scope="col" key={label} className="px-4 py-3">{label}</th>)}
                  </tr></thead>
                  <tbody className="divide-y divide-slate-200">{transportStats.map(mode => <tr key={mode.label} onClick={() => showRows(`Transportation return data: ${mode.label}`, mode.rows, "Transportation")} tabIndex={0} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); event.currentTarget.click(); } }} className="cursor-pointer hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500">
                      <td data-label="Transportation" className="px-4 py-3 font-semibold text-slate-900">{mode.label}</td>
                      <td data-label="Visits" className="px-4 py-3">{mode.visits}</td>
                      <td data-label="Visit share" className="px-4 py-3">{percent(mode.visits, transportVisitCount)}</td>
                      <td data-label="Unique patients" className="px-4 py-3">{mode.patients}</td>
                      <td data-label="Patients who returned" className="px-4 py-3">{mode.returnedPatients}</td>
                      <td data-label="Return rate" className="px-4 py-3">{mode.rate}</td>
                      {mode.returnBreakdown.map(bucket => <td key={bucket.label} data-label={bucket.label} className="px-4 py-3"><button type="button" className="text-blue-700 hover:underline" onClick={(event) => { event.stopPropagation(); setDrilldown({ title: mode.label + ': ' + bucket.label, rows: bucket.rows.map(row => ({ patient: row.patientName, patientId: row.patientId, date: row.date, encounterId: row.encounter.id, value: row.returnCount + ' return visits', source: 'Distinct general-visit dates after ' + row.date + ' in the selected period' })) }); }}>{bucket.rows.length}</button></td>)}
                      <td data-label="Avg days between general visits" className="px-4 py-3"><button type="button" className="text-blue-700 hover:underline" onClick={(event) => { event.stopPropagation(); setDrilldown({ title: mode.label + ': days between general visits', rows: mode.visitIntervals.map(row => ({ patient: row.patientName, patientId: row.patientId, date: row.date, encounterId: row.encounter.id, value: row.daysBetween + ' days', source: row.previousDate + ' → ' + row.date + ' (transportation at earlier visit: ' + mode.label + ')' })) }); }}>{mode.averageDaysBetweenVisits}</button></td>
                    </tr>)}</tbody>
                </table>
              </div>
              {transportStats.length === 0 && <p className="mt-2 text-sm text-slate-500">No general-clinic visits for this diagnosis group in the selected period.</p>}
              <p className="mt-2 text-xs text-slate-500">Return counts use distinct clinic dates. Average days uses the gap to the next general-clinic date, grouped by the mode at the earlier visit.</p>
            </div>
          )}
        </ResearchStudies>
        {study === "specialty" && <SpecialtyAnalytics patients={patientsForClinicEvent(patients, clinicEvent, womensHealthEventDate)} historyPatients={patients} programEntries={programEntries} startDate={startDate} endDate={endDate} onInspect={setDrilldown} />}
        {study === "patients" && <section aria-label="Patients and return visits"><ResearchCalculations section="patients" />
<h2 className="text-lg font-semibold text-slate-900">Patients and return visits</h2>
<p className="mt-1 text-sm text-slate-600">Disease groups and follow-up patterns for general-clinic visits.</p>
        <div className="research-metrics mt-5">
          <Metric label="Patients" value={report.uniquePatients} helper={`${report.rows.length} general visits`} onClick={() => showRows("General-clinic patients and visits", report.rows)} />
          <Metric label="Chronic-disease patients" value={report.chronicPatients} helper="HTN+ or DM+" onClick={() => showRows("Chronic-disease data points", report.chronicRows, "HTN/DM historical flag")} />
          <Metric label="Chronic-disease visits" value={report.chronicRows.length} onClick={() => showRows("Chronic-disease general visits", report.chronicRows)} />
          <Metric label="Chronic return visits" value={report.chronicReturns} onClick={() => showRows("Chronic return visits", report.chronicRows.filter((row) => row.returning), "Returning visit")} />
          <Metric label="Chronic return rate" value={percent(report.chronicReturns, report.chronicRows.length)} helper="Return visits ÷ chronic visits" onClick={() => showRows("Chronic return-rate denominator", report.chronicRows, "Prior saved general-clinic visit")} />
        </div>

        <div className="mt-6 rounded-xl border border-slate-200">
          <table className="research-table">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Disease group</th><th className="px-4 py-3">Patients</th><th className="px-4 py-3">General visits</th><th className="px-4 py-3">Patients with refill-only visit</th><th className="px-4 py-3">General return visits</th><th className="px-4 py-3">Return rate</th><th className="px-4 py-3">Avg visit minutes</th><th className="px-4 py-3">Avg days between general visits</th></tr></thead>
            <tbody className="divide-y divide-slate-200">{report.groups.map((group) => <tr key={group.label} onClick={() => showRows(group.label, group.rows, group.label)} tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.currentTarget.click(); } }} className="cursor-pointer hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500"><td data-label="Disease group" className="px-4 py-3 font-semibold text-slate-900">{group.label}</td><td data-label="Patients" className="px-4 py-3">{group.patients}</td><td data-label="General visits" className="px-4 py-3">{group.visits}</td><td data-label="Patients with refill-only visit" className="px-4 py-3"><button type="button" className="text-blue-700 hover:underline" onClick={(event) => { event.stopPropagation(); showRows(`${group.label}: patients with refill-only visits`, group.refillRows, "Refill-only visit"); }}>{group.refillPatients}</button></td><td data-label="General return visits" className="px-4 py-3">{group.returns}</td><td data-label="Return rate" className="px-4 py-3">{percent(group.returns, group.visits)}</td><td data-label="Avg visit minutes" className="px-4 py-3">{group.duration}</td><td data-label="Avg days between general visits" className="px-4 py-3"><button type="button" className="text-blue-700 hover:underline" onClick={(event) => { event.stopPropagation(); setDrilldown({ title: group.label + ': days between general visits', rows: group.visitIntervals.map(row => ({ patient: row.patientName, patientId: row.patientId, date: row.date, encounterId: row.encounter.id, value: row.daysBetween + ' days', source: row.previousDate + ' → ' + row.date + ' (consecutive general-clinic dates)' })) }); }}>{group.averageDaysBetweenVisits}</button></td></tr>)}</tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-500">Patients with a refill-only visit are unique patients with at least one non-cancelled refill encounter in the selected date range. General return visits require an earlier non-cancelled general-clinic visit in saved history; refill and specialty visits do not qualify. Average days between general visits uses consecutive distinct general-clinic dates per patient within the selected dates and clinic event, then averages all intervals. Same-day visits count as one date; patients with fewer than two dates do not contribute. Visit-time comparisons are operational measures and not validated measures of clinical complexity.</p>
        </section>}
        {study === "chronic" && <section aria-label="Chronic conditions management">
          <h2 className="text-lg font-semibold text-slate-900">Chronic conditions management</h2>
          <p className="mt-1 text-sm text-slate-600">BP and A1C outcomes for the selected dates and clinic event. Click an outcome to inspect patients or find missing readings.</p>
        <ClinicalResearchStats isActive={isActive} key={`${clinicEvent}-${startDate}-${endDate}-`} groups={report.groups} patients={patients} dateRange={{ startDate, endDate, clinicEvent }} onOpenPatientChart={onOpenPatientChart} onSaveHistoricalA1c={readOnly ? undefined : onSaveHistoricalA1c} />


        </section>}
        {study === "access" && <section aria-label="Language and access"><ResearchCalculations section="access" />
          <h2 className="text-lg font-semibold text-slate-900">Language and access</h2>
          <p className="mt-1 text-sm text-slate-600">Recorded language and visit duration for general-clinic visits.</p>
          <div className="rounded-xl border border-slate-200 p-4">
            <h3 className="font-semibold text-slate-900">Language and average visit time</h3>
            <p className="mt-1 text-xs text-slate-500">General clinic only: Undergrad Registration Complete → Visit Complete.</p>
            <div className="mt-3 space-y-2">{!report.languageStats.length && <p className="text-sm text-slate-500">No general-clinic visits in this date range.</p>}{report.languageStats.map(([label, count, avgMinutes]) => <button type="button" key={label} onClick={() => showTiming(`${label} general-clinic visit times`, report.rows.filter((row) => row.language === label), "undergradCompletedAt")} className="grid w-full grid-cols-1 gap-1 rounded-lg px-1 py-2 text-left text-sm hover:bg-blue-50 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:gap-3"><span className="break-words text-slate-600">{label}</span><span className="font-semibold text-slate-900">{count} <span className="font-normal text-slate-400">({percent(count, report.rows.length)})</span></span><span className="font-semibold text-blue-700 sm:min-w-20 sm:text-right">{avgMinutes === "—" ? "—" : `${avgMinutes} min avg`}</span></button>)}</div>
          </div>
        </section>}
        {study === "times" && <section aria-label="Visit times"><ResearchCalculations section="times" />
<h2 className="text-lg font-semibold text-slate-900">Visit times</h2>
<div className="research-time-comparisons">          <div className="min-w-0 rounded-xl border border-indigo-200 bg-indigo-50 p-4">
            <h3 className="font-semibold text-indigo-950">General vs. refill patient wait times</h3>
            <p className="mt-1 text-sm text-indigo-800">Kept separate so refill encounters never affect general-clinic averages.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Metric label="General clinic average" value={report.flow.totalClinic === "—" ? "—" : `${report.flow.totalClinic} min`} helper={`Undergrad Registration Complete → Visit Complete · Range: ${report.flow.totalClinicRange}`} onClick={() => showTiming("General clinic wait-time data", report.generalAnalyticsRows, "undergradCompletedAt")} />
              <Metric label="Refill patient average" value={report.refillFlow.refillPickup === "—" ? "—" : `${report.refillFlow.refillPickup} min`} helper={`${report.refillFlow.visits} refill encounter(s) · Range: ${report.refillFlow.refillPickupRange}`} onClick={() => showTiming("Refill wait-time data", report.refillAnalyticsRows, (encounter) => encounter.undergradCompletedAt || encounter.createdAt)} />
            </div>
          </div>

</div>        <div className="mt-6 min-w-0">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Clinic Flow Analytics</h2>{arrivalError && <p role="alert" className="text-sm text-amber-800">{arrivalError}</p>}
            <p className="mt-1 text-sm text-slate-600">General-clinic workflow times across the selected period, followed by a clinic-date comparison. Patient Checked In is the recorded check-in time. Leadership Registration Complete marks the end of registration. Student Start Time is recorded when the first attending is saved on the room board when students are allowed to begin seeing patients. Dates without recorded arrival use the saved student assignment time.</p>
            <p className="mt-1 text-xs text-slate-500">Timing values must be between 1 minute and 8 hours. Values outside that range are marked Not calculable and excluded from averages and ranges.</p>
          </div>
          <div className="research-metrics mt-4">
            <Metric label="Unique patients" value={report.flow.patients} helper={`${report.flow.visits} general encounters`} onClick={() => showRows("General flow encounters", report.generalAnalyticsRows)} />
            <Metric label="Completed visits" value={report.flow.completed} onClick={() => showRows("Completed general visits", report.generalAnalyticsRows.filter((row) => isComplete(row.encounter)), "Completed workflow status")} />
            <Metric label="LWOBS / cancelled" value={report.flow.cancelled} onClick={() => showRows("Cancelled general visits", report.generalAnalyticsRows.filter((row) => row.encounter.status === "cancelled"), "Cancelled status")} />
            <Metric label="Average total clinic time" value={report.flow.totalClinic === "—" ? "—" : `${report.flow.totalClinic} min`} helper={`Range: ${report.flow.totalClinicRange}`} onClick={() => showTiming("General total clinic time", report.generalAnalyticsRows, "undergradCompletedAt")} />
            <Metric label="Patient Checked In → Leadership Registration Complete" value={report.flow.startedToLeadership === "—" ? "—" : `${report.flow.startedToLeadership} min`} helper={`Range: ${report.flow.startedToLeadershipRange}`} onClick={() => showTiming("Patient Checked In to Leadership Registration Complete", report.generalAnalyticsRows, "createdAt", "leadershipIntakeCompletedAt")} />
            <Metric label="Leadership Registration Complete → Student Start Time" value={report.flow.leadershipToStudent === "—" ? "—" : `${report.flow.leadershipToStudent} min`} helper={`Range: ${report.flow.leadershipToStudentRange}`} onClick={() => showTiming("Leadership Registration Complete to Student Start Time", report.generalAnalyticsRows, "leadershipIntakeCompletedAt", "studentStartAt")} />
            <Metric label="Student Start Time → Upper-Level Assigned" value={report.flow.studentToUpper === "—" ? "—" : `${report.flow.studentToUpper} min`} helper={`Range: ${report.flow.studentToUpperRange}`} onClick={() => showTiming("Student Start Time to Upper-Level Assigned", report.generalAnalyticsRows, "studentStartAt", "upperLevelAssignedAt")} />
            <Metric label="Student Start Time → Complete" value={report.flow.assignedToComplete === "—" ? "—" : `${report.flow.assignedToComplete} min`} helper={`Range: ${report.flow.assignedToCompleteRange}`} onClick={() => showTiming("Student Start Time to Complete", report.generalAnalyticsRows, "studentStartAt")} />
            <Metric label="Visit complete → pickup" value={report.flow.pharmacyDelay === "—" ? "—" : `${report.flow.pharmacyDelay} min`} helper={`Range: ${report.flow.pharmacyDelayRange}`} onClick={() => showTiming("Visit complete to medication pickup", report.generalAnalyticsRows, "visitCompletedAt", "pharmacyPickedUpAt")} />
          </div>

          <div className="research-pagination mt-6 mb-3">
            <div><h3 className="font-semibold text-slate-900">Clinic times by date</h3><p className="text-xs text-slate-500">{report.dailyFlow.length} clinic dates · 10 per page</p></div>
            <div className="flex items-center gap-2">
              <button type="button" disabled={dailyPage === 0} onClick={() => setDailyPage((page) => page - 1)}>Previous</button>
              <span className="text-sm text-slate-600">{dailyPage + 1} / {Math.max(1, Math.ceil(report.dailyFlow.length / 10))}</span>
              <button type="button" disabled={(dailyPage + 1) * 10 >= report.dailyFlow.length} onClick={() => setDailyPage((page) => page + 1)}>Next</button>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200">
            <table className="research-table">
              <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-3">Clinic date</th><th className="px-3 py-3">Student Start Time</th><th className="px-3 py-3">Patients</th><th className="px-3 py-3">Complete</th><th className="px-3 py-3">LWOBS</th><th className="px-3 py-3">Total clinic</th><th className="px-3 py-3">Patient Checked In → Leadership Registration Complete</th><th className="px-3 py-3">Leadership Registration Complete → Student Start Time</th><th className="px-3 py-3">Student Start Time → Complete</th></tr></thead>
              <tbody className="divide-y divide-slate-200">{report.dailyFlow.slice(dailyPage * 10, (dailyPage + 1) * 10).map((day) => <tr key={day.date} onClick={() => showRows(`General clinic encounters: ${day.date}`, report.generalAnalyticsRows.filter((row) => row.date === day.date))} tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.currentTarget.click(); } }} className="cursor-pointer hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500"><td data-label="Clinic date" className="whitespace-nowrap px-3 py-3 font-semibold text-slate-900">{day.date}</td><td data-label="Student Start Time" className="px-3 py-3">{attendingArrivals[day.date] ? new Date(attendingArrivals[day.date]).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" }) : "—"}</td><td data-label="Patients" className="px-3 py-3">{day.patients}</td><td data-label="Complete" className="px-3 py-3">{day.completed}</td><td data-label="LWOBS" className="px-3 py-3">{day.cancelled}</td><td data-label="Total clinic" className="px-3 py-3">{day.totalClinic === "—" ? "—" : `${day.totalClinic}m`}</td><td data-label="Patient Checked In → Leadership Registration Complete" className="px-3 py-3">{day.startedToLeadership === "—" ? "—" : `${day.startedToLeadership}m`}</td><td data-label="Leadership Registration Complete → Student Start Time" className="px-3 py-3">{day.leadershipToStudent === "—" ? "—" : `${day.leadershipToStudent}m`}</td><td data-label="Student Start Time → Complete" className="px-3 py-3">{day.assignedToComplete === "—" ? "—" : `${day.assignedToComplete}m`}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
        </section>}
        {study === "pharmacy" && <>
        <section className="min-w-0">
          <h2 className="text-lg font-semibold text-slate-900">In-house pharmacy use</h2>
          <p className="mt-1 text-sm text-slate-600">Compare recorded medication pickups and refill use for patients with and without a recorded chronic condition. General visits and refill visits stay separate; cancelled and specialty-only visits are excluded.</p>
          <p className="mt-2 text-xs text-slate-500">Chronic status uses the patient’s current chronic-condition list and HTN/DM flags recorded through the end date. No recorded condition does not confirm absence of disease. These are observed use rates, not an estimate of the pharmacy’s causal benefit.</p>
          <div className="mt-4 space-y-4">
            {["Chronic condition recorded", "No chronic condition recorded"].map((cohort) => {
              const groups = report.pharmacyGroups.filter((group) => group.cohort === cohort);
              const summary = groups[0];
              return (
                <div key={cohort} className="rounded-xl border border-slate-200 p-4">
                  <h3 className="font-semibold text-slate-900">{cohort}</h3>
                  <p className="mt-1 text-sm text-slate-600">Patients with a refill visit: <strong>{summary.refillPatients} / {summary.patients} ({percent(summary.refillPatients, summary.patients)})</strong> of patients with a general or refill visit in the selected period.</p>
                  <div className="mt-3 min-w-0">
                    <table className="research-table">
                      <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>
                        {["Visit type", "Visits / cohort visits", "Picked up / resolved", "Not picked up", "Pending", "No meds needed", "Not recorded"].map((label) => <th key={label} className="px-3 py-3">{label}</th>)}
                      </tr></thead>
                      <tbody className="divide-y divide-slate-200">{groups.map((group) => {
                        const label = group.visitType === "general" ? "General clinic" : "Refill only";
                        return <tr key={group.visitType}>
                          <td data-label="Visit type" className="px-3 py-3 font-semibold text-slate-900">{label}</td>
                          <td data-label="Visits / cohort visits" className="px-3 py-3"><button type="button" className="text-blue-700 hover:underline" onClick={() => showRows(`${cohort}: ${label}`, group.rows)}>{group.rows.length} / {group.cohortVisits} ({percent(group.rows.length, group.cohortVisits)})</button></td>
                          <td data-label="Picked up / resolved" className="px-3 py-3"><button type="button" className="text-blue-700 hover:underline" onClick={() => showRows(`${cohort}: ${label} pickup outcomes`, [...group.pickedUp, ...group.notPickedUp], "Pharmacy outcome")}>{group.pickedUp.length} / {group.resolved} ({percent(group.pickedUp.length, group.resolved)})</button></td>
                          {[["Not picked up", group.notPickedUp], ["Pending", group.pending], ["No meds needed", group.noMeds], ["Not recorded", group.unrecorded]].map(([outcome, source]) => <td data-label={outcome} key={outcome} className="px-3 py-3"><button type="button" className="text-blue-700 hover:underline" onClick={() => showRows(`${cohort}: ${label} — ${outcome}`, source, "Pharmacy outcome")}>{source.length}</button></td>)}
                        </tr>;
                      })}</tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-slate-500">Pickup rate = encounters marked picked up ÷ encounters with a resolved pickup outcome (picked up or not picked up). Pending, unrecorded, and no-medication visits are shown separately and excluded from that denominator. Counts describe visits, not individual medications. Click a count to inspect its source visits.</p>
        </section>

        </>}
        {study === "screening" && <section aria-label="Screening"><ResearchCalculations section="screening" />
<h2 className="text-lg font-semibold text-slate-900">Preventive screening</h2>
<p className="mt-1 text-sm text-slate-600">Recorded screening responses from eligible general-clinic visits.</p>
<div className="research-screening-grid">          <Breakdown title="PAP smear response — females ages 21–65" values={report.pap} total={report.papEligibleRows.length} onSelect={(value) => showRows(`PAP smear: ${value} (females ages 21–65)`, report.papEligibleRows.filter((row) => row.pap === value), "PAP smear")} />
          <Breakdown title="Mammogram response — females ages 45+" values={report.mammogram} total={report.mammogramEligibleRows.length} onSelect={(value) => showRows(`Mammogram: ${value} (females ages 45+)`, report.mammogramEligibleRows.filter((row) => row.mammogram === value), "Mammogram")} />
</div></section>}
</div>
      </div>
    </div>
  );
}


