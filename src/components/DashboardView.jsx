import { specialtyProgram, matchesSpecialtyFilter as encounterMatchesSpecialtyFilter } from "../utils/specialtyTracker.js";
import { patientHasPriorDiagnosis } from "../utils/patientDiagnoses.js";
import { downloadCompletedRecordsPdf, printCompletedRecordsPdf } from "../utils/pdfGenerator.js";
import { isWomensHealthEncounter } from "../utils/clinicEvents.js";
import { isCompletedRecordForExport, RECORD_TYPE_OPTIONS, filterRecordTypes } from "../utils/completedRecords.js";
import { useEffect, useState } from "react";
import { fetchAttendingArrivals } from "../api/clinicStaffRoster.js";
import { supabase } from "../lib/supabase";
import PatientSearch from "./PatientSearch";
import PatientTable from "./PatientTable";
import logo from "../assets/free-clinic-logo.png";
import { formatDate, getStatusLabel } from "../utils";
import { getEncounterTypeCounts, getEncounterTypesForPatient } from "../utils/visitPools";
import {
  VISIT_TYPE_BADGE_STYLES,
  VISIT_TYPE_FILTERS,
  getEncounterVisitTypeKey,
} from "../constants";

export default function DashboardView({
  isLeadershipView,
  canViewAnalytics,
  canEditMrn,
  canEditUndergradFields,
  canEditAllPatientFields,
  canEditPatient,
  canDeletePatient,
  onCancelVisit,
  openPatientEditModal,
  dashboardSelectedPatient,
  duplicateMrnPatientsForSelected = [],
  mergePatientRecordsByMrn,
  wideMergeCandidateCount = 0,
  onOpenWideMergeReview,
  selectedClinicDate,
  setSelectedClinicDate,
  filteredVisiblePatients,
  visibleEncounterRows,
  allEncounterRows,
  searchForm,
  setSearchForm,
  patientRecordsTitle,
  openPatientFromFilteredView,
  getFullPatientName,
  finalizeClinicDay,
  profiles = [],
  canRefillAccess = false,
}) {

  const [cancellingVisitId, setCancellingVisitId] = useState(null);

  const todayClinicDate = (() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  })();

  function getPatientTodayContext(patient) {
    const todayEncounters = (patient?.encounters || []).filter((encounter) =>
      String(encounter?.clinicDate || "").slice(0, 10) === todayClinicDate &&
      encounter?.status !== "cancelled"
    );

    if (!todayEncounters.length) {
      return { inClinic: false };
    }

    const assignments = Array.from(new Set(todayEncounters.flatMap((encounter) => [
      encounter.assignedStudent,
      encounter.assignedUpperLevel,
    ]).map((value) => String(value || "").trim()).filter(Boolean)));

    const reasons = Array.from(new Set(todayEncounters.map((encounter) => {
      const directReason = String(
        encounter.chiefComplaint || encounter.refillMedicationRequest || ""
      ).trim();
      if (directReason) return directReason;
      if (encounter.specialtyType) return `${encounter.specialtyType} visit`;
      if (getEncounterVisitTypeKey(encounter) === "refill_only") return "Medication refill";
      if (getEncounterVisitTypeKey(encounter) === "specialty_only") return "Specialty visit";
      return "General clinic visit";
    })));

    const statuses = Array.from(new Set(todayEncounters.map((encounter) =>
      getStatusLabel(encounter.status) || encounter.status || "Checked in"
    )));

    return {
      inClinic: true,
      assignment: assignments.length ? assignments.join(" / ") : "Not assigned yet",
      reason: reasons.join(" • "),
      status: statuses.join(" • "),
    };
  }

  const pendingLabEncounters = allEncounterRows.filter(
    ({ encounter }) =>
      encounter.sendOutLabs?.ordered &&
      !encounter.sendOutLabs?.received
  );

  const notifyPatientEncounters = allEncounterRows.filter(
    ({ encounter }) =>
      encounter.sendOutLabs?.received &&
      !encounter.sendOutLabs?.patientNotified
  );

  const [showLabFollowUp, setShowLabFollowUp] = useState(false);

  const [specialtyFilter, setSpecialtyFilter] = useState("");
  const [visitTypeFilter, setVisitTypeFilter] = useState("all");

  const [showAnalytics, setShowAnalytics] = useState(false);
  const [attendingArrivals, setAttendingArrivals] = useState({});
  const [arrivalError, setArrivalError] = useState("");
  useEffect(() => {
    if (!showAnalytics || !canViewAnalytics) return;
    let cancelled = false;
    async function loadArrivals() {
      try {
        const arrivals = await fetchAttendingArrivals(selectedClinicDate, selectedClinicDate);
        if (!cancelled) { setAttendingArrivals(arrivals); setArrivalError(""); }
      } catch (error) {
        if (!cancelled) { setAttendingArrivals({}); setArrivalError("Student Start Time could not be loaded. Timing uses recorded student assignment times."); }
        console.error("Failed to load attending arrivals:", error);
      }
    }
    loadArrivals();
    const channel = supabase.channel("dashboard-attending-arrivals")
      .on("postgres_changes", { event: "*", schema: "public", table: "clinic_staff_roster" }, loadArrivals).subscribe();
    return () => { cancelled = true; supabase.removeChannel(channel); };
  }, [showAnalytics, canViewAnalytics, selectedClinicDate]);

  const [showFinalizeReview, setShowFinalizeReview] = useState(false);

  const [finalizingClinicDay, setFinalizingClinicDay] = useState(false);

  const [finalizeMessage, setFinalizeMessage] = useState("");

  const [exportingRecords, setExportingRecords] = useState(false);
  const [recordOutputMode, setRecordOutputMode] = useState(null);
  const [selectedRecordTypes, setSelectedRecordTypes] = useState(RECORD_TYPE_OPTIONS.map(option => option.value));

  async function handleExportSignedRecords(mode = "download") {
    if (exportingRecords || !selectedRecordTypes.length) return;
    // Open during the click so the browser does not block the print tab.
    const printWindow = mode === "print" ? window.open("", "_blank") : null;
    if (mode === "print" && !printWindow) {
      alert("Allow pop-ups for this site to print completed records.");
      return;
    }
    if (printWindow) {
      printWindow.opener = null;
      printWindow.document.title = "Preparing completed records";
      printWindow.document.body.textContent = "Preparing records for printing...";
    }
    try {
      setExportingRecords(true);

      const toLocalDateKey = (value) => {
        if (!value) return "";
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, "0");
        const day = String(date.getDate()).padStart(2, "0");
        return `${year}-${month}-${day}`;
      };

      const signedEncounterRows = allEncounterRows.filter(({ encounter }) => {
        return isCompletedRecordForExport(encounter, selectedClinicDate);
      }).map((row) => ({
        ...row,
        soapAuthorName: profiles.find((profile) => profile.id === row.encounter?.soapAuthorId)?.full_name || row.encounter?.soapAuthorName || "",
        attendingSignatureData: profiles.find((profile) => profile.id === row.encounter?.attendingSignedBy)?.signature_data_url || "",
      }));

      const uniquePatients = new Map();
      allEncounterRows.forEach(({ patient }) => {
        if (patient?.id && !uniquePatients.has(patient.id)) uniquePatients.set(patient.id, patient);
      });

      const completedSocialWorkRows = [...uniquePatients.values()].flatMap((patient) =>
        (patient.socialWorkNotes || [])
          .filter((note) => {
            if (note.status !== "completed") return false;
            if (!selectedClinicDate) return true;
            return toLocalDateKey(note.completedAt || note.createdAt) === selectedClinicDate;
          })
          .map((note) => ({
            patient,
            encounter: {
              id: `social-${note.id}`,
              clinicDate: toLocalDateKey(note.completedAt || note.createdAt),
              createdAt: note.createdAt,
              noteType: "social_work",
              groupNote: note.noteText,
              disciplineNoteStatus: "completed",
              disciplineSignedAt: note.completedAt || note.updatedAt || note.createdAt,
            },
            sortedMedications: [],
          }))
      );

      const rowsForExport = filterRecordTypes([...signedEncounterRows, ...completedSocialWorkRows], selectedRecordTypes);


      const outputRecords = mode === "print" ? printCompletedRecordsPdf : downloadCompletedRecordsPdf;
      await outputRecords({
        rows: rowsForExport,
        clinicDate: selectedClinicDate,
        logoSrc: logo,
        getFullPatientName,
        printWindow,
      });
      setRecordOutputMode(null);
    } catch (error) {
      printWindow?.close();
      console.error("Failed to export signed records:", error);
      alert(error.message || "Failed to prepare completed records.");
    } finally {
      setExportingRecords(false);
    }
  }

  const labFollowUpCount =
    pendingLabEncounters.length + notifyPatientEncounters.length;

  function formatPhone(phone) {
    if (!phone) return "No phone on file";
    const cleaned = phone.replace(/\D/g, "");
    if (cleaned.length !== 10) return phone;

    return `(${cleaned.slice(0, 3)}) ${cleaned.slice(3, 6)}-${cleaned.slice(6)}`;
  }

  function toTime(value) {
    if (!value) return null;
    const time = new Date(value).getTime();
    return Number.isNaN(time) ? null : time;
  }

  function minutesBetween(start, end) {
    const startTime = toTime(start);
    const endTime = toTime(end);

    if (!startTime || !endTime || endTime < startTime) return null;

    return Math.round((endTime - startTime) / 60000);
  }

  function formatMinutes(minutes) {
    if (minutes === null || minutes === undefined) return "—";

    if (minutes < 60) return `${minutes} min`;

    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;

    if (remainingMinutes === 0) return `${hours} hr`;

    return `${hours} hr ${remainingMinutes} min`;
  }

  function averageMinutes(values) {
    const usableValues = values.filter(
      (value) => value !== null && value !== undefined && !Number.isNaN(value)
    );

    if (usableValues.length === 0) return null;

    return Math.round(
      usableValues.reduce((sum, value) => sum + value, 0) / usableValues.length
    );
  }

  function formatTime(value) {
    if (!value) return "—";

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";

    return date.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    });
  }

  function getAnalyticsRows() {
    const rows = selectedClinicDate ? visibleEncounterRows : allEncounterRows;

    return rows.filter(({ encounter }) => {
      if (!encounter || isWomensHealthEncounter(encounter)) return false;
      if (!selectedClinicDate) return true;
      return encounter.clinicDate === selectedClinicDate;
    });
  }

  function getUniquePatientCount(rows) {
    return new Set(
      rows
        .map(({ patient }) => patient?.id)
        .filter(Boolean)
    ).size;
  }

  function getAverageFor(rows, startField, endField) {
    return averageMinutes(
      rows.map(({ encounter }) =>
        minutesBetween(encounter?.[startField], encounter?.[endField])
      )
    );
  }

  function getEncounterCompletionTime(encounter) {
    if (!encounter) return null;

    const visitType = getEncounterVisitTypeKey(encounter);

    if (visitType === "refill_only") {
      return encounter.pharmacyPickedUpAt || encounter.pharmacy_picked_up_at || null;
    }

    return (
      encounter.pharmacyPickedUpAt ||
      encounter.pharmacy_picked_up_at ||
      encounter.visitCompletedAt ||
      encounter.visit_completed_at ||
      encounter.doneAt ||
      encounter.done_at ||
      null
    );
  }

  function isEncounterComplete(encounter) {
    if (!encounter) return false;

    if (getEncounterVisitTypeKey(encounter) === "refill_only") {
      const pharmacyStatus =
        encounter.pharmacyStatus || encounter.pharmacy_status;

      return Boolean(
        encounter.pharmacyPickedUpAt ||
        encounter.pharmacy_picked_up_at ||
        ["picked_up", "no_meds_needed", "meds_not_picked_up"].includes(
          pharmacyStatus
        )
      );
    }

    if (encounter.status === "done" || encounter.soapStatus === "signed") return true;
    return Boolean(getEncounterCompletionTime(encounter));
  }

  function getAverageToCompletion(rows, startField) {
    return averageMinutes(
      rows.map(({ encounter }) =>
        minutesBetween(encounter?.[startField], getEncounterCompletionTime(encounter))
      )
    );
  }

  function getLastCompletionTime(rows) {
    const times = rows
      .map(({ encounter }) => toTime(getEncounterCompletionTime(encounter)))
      .filter(Boolean);

    if (times.length === 0) return null;

    return new Date(Math.max(...times)).toISOString();
  }

  function getFirstMeaningfulStartTime(encounter) {
    return (
      encounter?.undergradCompletedAt ||
      encounter?.undergrad_completed_at ||
      encounter?.createdAt ||
      encounter?.created_at ||
      null
    );
  }

  function getAverageFromStartToCompletion(rows) {
    return averageMinutes(
      rows.map(({ encounter }) =>
        minutesBetween(getFirstMeaningfulStartTime(encounter), getEncounterCompletionTime(encounter))
      )
    );
  }

  function getFirstTime(rows, field) {
    const times = rows
      .map(({ encounter }) => toTime(encounter?.[field]))
      .filter(Boolean);

    if (times.length === 0) return null;

    return new Date(Math.min(...times)).toISOString();
  }

  function getLastTime(rows, field) {
    const times = rows
      .map(({ encounter }) => toTime(encounter?.[field]))
      .filter(Boolean);

    if (times.length === 0) return null;

    return new Date(Math.max(...times)).toISOString();
  }

  function getLastLabUpdate(rows) {
    const times = rows
      .flatMap(({ encounter }) => [
        toTime(encounter?.labCollectedAt),
        toTime(encounter?.labUnableAt),
      ])
      .filter(Boolean);

    if (times.length === 0) return null;

    return new Date(Math.max(...times)).toISOString();
  }

  function AnalyticsMetric({ label, value, subtext }) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {label}
        </p>
        <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
        {subtext ? <p className="mt-1 text-xs text-slate-500">{subtext}</p> : null}
      </div>
    );
  }

  function getVisitType(encounter) {
    return getEncounterVisitTypeKey(encounter);
  }

  function getRowsForPatient(patient) {
    return visibleEncounterRows.filter(
      ({ patient: rowPatient }) => rowPatient?.id === patient?.id
    );
  }

  function getPatientEncounterTypes(patient) {
    return getEncounterTypesForPatient(visibleEncounterRows, patient?.id);
  }

  function getPatientVisitTypeSummary(patient) {
    // Keep every same-day visit visible, even while filtering the patient list.
    if (selectedClinicDate) {
      const types = getPatientEncounterTypes(patient);
      return VISIT_TYPE_FILTERS.filter(({ key }) => types.has(key)).map(({ key }) => key);
    }
    if (visitTypeFilter !== "all" && getPatientEncounterTypes(patient).has(visitTypeFilter)) {
      return visitTypeFilter;
    }
    const rows = getRowsForPatient(patient).filter(({ encounter }) => matchesSpecialtyFilter(encounter));
    const latest = [...rows].sort((a, b) =>
      new Date(b.encounter?.createdAt || b.encounter?.created_at || b.encounter?.clinicDate || 0) -
      new Date(a.encounter?.createdAt || a.encounter?.created_at || a.encounter?.clinicDate || 0)
    )[0];
    return getEncounterVisitTypeKey(latest?.encounter);
  }

  const visitTypeCounts = getEncounterTypeCounts(visibleEncounterRows);

  const specialtyNames = { dermatology: 'Dermatology', pt: 'Physical Therapy', mental_health: 'Mental Health', addiction: 'Addiction Medicine', ophthalmology: 'Ophthalmology' };
  const matchesSpecialtyFilter = encounter => encounterMatchesSpecialtyFilter(encounter, specialtyNames[specialtyFilter] || specialtyFilter);
  const visitTypeFilteredPatients = visitTypeFilter === "all" && !specialtyFilter ? filteredVisiblePatients : filteredVisiblePatients.filter(patient => visibleEncounterRows.some(row => String(row.patient?.id) === String(patient.id) && matchesSpecialtyFilter(row.encounter) && (visitTypeFilter === 'all' || getVisitType(row.encounter) === visitTypeFilter)));
  function getPatientSpecialtySummary(patient) {
    return [...new Set(getRowsForPatient(patient).filter(({ encounter }) => matchesSpecialtyFilter(encounter) && (visitTypeFilter === 'all' || getVisitType(encounter) === visitTypeFilter)).map(({ encounter }) => specialtyProgram(encounter)).filter(Boolean))].join(', ');
  }

  function isGeneralClinicEncounter(encounter) {
    const visitType = getVisitType(encounter);
    return visitType === "general" || visitType === "both" || !visitType;
  }

  function isRefillOnlyEncounter(encounter) {
    return getVisitType(encounter) === "refill_only";
  }

  function getRefillCheckInStart(encounter) {
    return (
      encounter?.undergradCompletedAt ||
      encounter?.undergrad_completed_at ||
      encounter?.createdAt ||
      encounter?.created_at ||
      null
    );
  }

  const finalizeCandidateRows = visibleEncounterRows.filter(
    ({ encounter }) =>
      encounter &&
      encounter.status !== "cancelled" &&
      !isEncounterComplete(encounter)
  );

  const canOpenAnalyticsForSelectedDate =
    Boolean(selectedClinicDate) && finalizeCandidateRows.length === 0;

  const analyticsRows = showAnalytics ? getAnalyticsRows().map(row => ({ ...row, encounter: {
    ...row.encounter,
    studentStartAt: attendingArrivals[String(row.encounter.clinicDate || "").slice(0, 10)] || row.encounter.studentAssignedAt || row.encounter.student_assigned_at || null,
  } })) : [];

  const generalAnalyticsRows = showAnalytics
    ? analyticsRows.filter(({ encounter }) => isGeneralClinicEncounter(encounter))
    : [];

  const refillOnlyAnalyticsRows = showAnalytics
    ? analyticsRows.filter(({ encounter }) => isRefillOnlyEncounter(encounter))
    : [];

  const completedRows = showAnalytics
    ? analyticsRows.filter(({ encounter }) => isEncounterComplete(encounter))
    : [];

  const activeRows = showAnalytics
    ? analyticsRows.filter(
      ({ encounter }) =>
        !isEncounterComplete(encounter) && encounter?.status !== "cancelled"
    )
    : [];

  const clinicFlowComplete = showAnalytics ? activeRows.length === 0 : false;

  const cancelledRows = showAnalytics
    ? analyticsRows.filter(({ encounter }) => encounter?.status === "cancelled")
    : [];

  const pharmacyRows = showAnalytics
    ? analyticsRows.filter(
      ({ encounter }) =>
        encounter?.pharmacyReadyAt || encounter?.pharmacyPickedUpAt
    )
    : [];

  const avgUndergradIntakeToLeadershipComplete = showAnalytics
    ? getAverageFor(generalAnalyticsRows, "createdAt", "leadershipIntakeCompletedAt")
    : null;

  const avgLeadershipCompleteToStudentAssigned = showAnalytics
    ? getAverageFor(
      generalAnalyticsRows,
      "leadershipIntakeCompletedAt",
      "studentStartAt"
    )
    : null;

  const avgAssignedToUpperLevelAssigned = showAnalytics
    ? getAverageFor(generalAnalyticsRows, "studentStartAt", "upperLevelAssignedAt")
    : null;

  const avgUpperLevelAssignedToComplete = showAnalytics
    ? getAverageToCompletion(generalAnalyticsRows, "upperLevelAssignedAt")
    : null;

  const avgStudentStartToComplete = showAnalytics
    ? getAverageToCompletion(generalAnalyticsRows, "studentStartAt")
    : null;

  const avgRefillOnlyCheckInToPickup = showAnalytics
    ? averageMinutes(
      refillOnlyAnalyticsRows.map(({ encounter }) =>
        minutesBetween(getRefillCheckInStart(encounter), getEncounterCompletionTime(encounter))
      )
    )
    : null;

  const avgPharmacyReadyToPickup = showAnalytics
    ? getAverageFor(pharmacyRows, "pharmacyReadyAt", "pharmacyPickedUpAt")
    : null;

  const avgGeneralTotalClinicTime = showAnalytics
    ? averageMinutes(
      generalAnalyticsRows.map(({ encounter }) =>
        minutesBetween(
          encounter?.undergradCompletedAt,
          getEncounterCompletionTime(encounter)
        )
      )
    )
    : null;

  const avgGeneralVisitCompleteToMedsPickedUp = showAnalytics
    ? averageMinutes(
      generalAnalyticsRows.map(({ encounter }) =>
        minutesBetween(
          encounter?.visitCompletedAt,
          encounter?.pharmacyPickedUpAt
        )
      )
    )
    : null;

  const firstPatientStartedAt = showAnalytics
    ? getFirstTime(analyticsRows, "createdAt")
    : null;
  const lastVisitCompletedAt = showAnalytics
    ? getLastCompletionTime(analyticsRows)
    : null;
  const lastPharmacyPickupAt = showAnalytics
    ? getLastTime(analyticsRows, "pharmacyPickedUpAt")
    : null;
  const lastLabUpdateAt = showAnalytics ? getLastLabUpdate(analyticsRows) : null;

  async function handleFinalizeClinicDay() {
    if (!selectedClinicDate) {
      alert("Select a clinic date before finalizing the day.");
      return;
    }

    if (!finalizeClinicDay || finalizeCandidateRows.length === 0) return;

    const confirmed = window.confirm(
      `This will close ${finalizeCandidateRows.length} active encounter${finalizeCandidateRows.length === 1 ? "" : "s"
      } for ${formatDate(selectedClinicDate)} and then calculate the final analytics. Continue?`
    );

    if (!confirmed) return;

    try {
      setFinalizingClinicDay(true);
      setFinalizeMessage("");

      await finalizeClinicDay(finalizeCandidateRows);

      setShowFinalizeReview(false);
      setFinalizeMessage(
        `Finalized ${finalizeCandidateRows.length} active encounter${finalizeCandidateRows.length === 1 ? "" : "s"
        } for ${formatDate(selectedClinicDate)}.`
      );
      setShowAnalytics(true);
    } catch (error) {
      console.error("Failed to finalize clinic day:", error);
      alert(error.message || "Failed to finalize clinic day.");
    } finally {
      setFinalizingClinicDay(false);
    }
  }
  return (
    <div className="space-y-4 p-3 sm:p-4 lg:space-y-6 lg:p-6">
      {isLeadershipView && recordOutputMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3">
          <div role="dialog" aria-modal="true" aria-labelledby="record-output-title" onKeyDown={event => { if (event.key === "Escape" && !exportingRecords) setRecordOutputMode(null); }} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 id="record-output-title" className="text-xl font-bold text-slate-900">Choose notes to {recordOutputMode === "print" ? "print" : "download"}</h2>
            <p className="mt-2 text-sm text-slate-600">{selectedClinicDate ? `Clinic date: ${formatDate(selectedClinicDate)}.` : "All clinic dates."} Only completed or final notes are included.</p>
            <fieldset disabled={exportingRecords} className="mt-4 space-y-3">
              <legend className="sr-only">Note types</legend>
              {RECORD_TYPE_OPTIONS.map(option => (
                <label key={option.value} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3">
                  <input autoFocus={option.value === "ophthalmology"} type="checkbox" checked={selectedRecordTypes.includes(option.value)} onChange={event => setSelectedRecordTypes(current => event.target.checked ? [...current, option.value] : current.filter(type => type !== option.value))} className="h-4 w-4" />
                  <span>{option.label}</span>
                </label>
              ))}
              <button type="button" onClick={() => setSelectedRecordTypes(["ophthalmology"])} className="text-sm font-semibold text-violet-700 underline">Ophthalmology only</button>
            </fieldset>
            {!selectedRecordTypes.length && <p className="mt-3 text-sm text-amber-800">Choose at least one note type.</p>}
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" disabled={exportingRecords} onClick={() => setRecordOutputMode(null)} className="rounded-lg border border-slate-300 px-4 py-2 disabled:opacity-50">Cancel</button>
              <button type="button" disabled={exportingRecords || !selectedRecordTypes.length} onClick={() => handleExportSignedRecords(recordOutputMode)} className="rounded-lg bg-slate-700 px-4 py-2 font-semibold text-white disabled:opacity-50">{exportingRecords ? "Preparing..." : recordOutputMode === "print" ? "Print selected notes" : "Download selected notes"}</button>
            </div>
          </div>
        </div>
      )}
      {isLeadershipView && showFinalizeReview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3">
          <div className="max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-4 shadow-xl sm:p-6">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  Finalize Clinic Day
                </h2>
                <p className="text-sm text-slate-500">
                  Review active encounters before closing {formatDate(selectedClinicDate)}.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowFinalizeReview(false)}
                className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200"
              >
                Close
              </button>
            </div>

            {finalizeCandidateRows.length === 0 ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
                No active encounters need to be closed for this date. You can open analytics now.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  This will set these encounters to complete for end-of-clinic reporting. Cancelled/LWOBS encounters are left unchanged.
                </div>

                <div className="max-h-80 divide-y overflow-y-auto rounded-xl border border-slate-200">
                  {finalizeCandidateRows.map(({ patient, encounter }) => (
                    <div
                      key={encounter.id}
                      className="flex flex-col gap-1 p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">
                          {getFullPatientName(patient)}
                        </p>
                        <p className="text-xs text-slate-500">
                          DOB: {formatDate(patient?.dob)} · Visit: {encounter?.visitType || "general"} · Status: {encounter?.status || "unknown"}
                        </p>
                      </div>

                      <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">
                        Will close
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setShowFinalizeReview(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleFinalizeClinicDay}
                disabled={finalizingClinicDay || finalizeCandidateRows.length === 0}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {finalizingClinicDay ? "Finalizing..." : "Finalize and Calculate Analytics"}
              </button>
            </div>
          </div>
        </div>
      )}
      {canViewAnalytics && showAnalytics && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3">
          <div className="max-h-[88vh] w-full max-w-6xl overflow-y-auto rounded-2xl bg-white p-4 shadow-xl sm:p-6">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  📈 Analytics
                </h2>
                <p className="text-sm text-slate-500">
                  {selectedClinicDate
                    ? `Clinic date: ${formatDate(selectedClinicDate)}`
                    : "All clinic dates"}
                </p>
              </div>

              <button
                onClick={() => setShowAnalytics(false)}
                className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <AnalyticsMetric
                label="Unique Patients"
                value={getUniquePatientCount(analyticsRows)}
              />
              <AnalyticsMetric
                label="Completed Visits"
                value={completedRows.length}
              />
              <AnalyticsMetric
                label="Active Visits"
                value={activeRows.length}
              />
              <AnalyticsMetric
                label="LWOBS / Cancelled"
                value={cancelledRows.length}
              />
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="font-semibold text-slate-900">
                    Clinic Flow Status
                  </h3>
                  <p className="text-sm text-slate-500">
                    Flow is complete when no same-day encounters are still active.
                  </p>
                </div>

                <span
                  className={`rounded-full px-3 py-1 text-sm font-semibold ${clinicFlowComplete
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-amber-100 text-amber-700"
                    }`}
                >
                  {clinicFlowComplete ? "Complete" : "Still Active"}
                </span>
              </div>
            </div>

            <div className="mt-4">
              <h3 className="mb-2 font-semibold text-slate-900">
                Average Wait / Flow Times
              </h3>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <AnalyticsMetric
                  label="Total Clinic Time"
                  value={formatMinutes(avgGeneralTotalClinicTime)}
                  subtext="General clinic: undergrad complete → visit complete or meds picked up"
                />
                <AnalyticsMetric
                  label="Patient Checked In → Leadership Registration Complete"
                  value={formatMinutes(avgUndergradIntakeToLeadershipComplete)}
                />
                <AnalyticsMetric
                  label="Leadership Registration Complete → Student Start Time"
                  value={formatMinutes(avgLeadershipCompleteToStudentAssigned)}
                />
                <AnalyticsMetric
                  label="Student Start Time → Upper-Level Assigned"
                  value={formatMinutes(avgAssignedToUpperLevelAssigned)}
                />
                <AnalyticsMetric
                  label="Upper-Level Assigned → Complete"
                  value={formatMinutes(avgUpperLevelAssignedToComplete)}
                />
                <AnalyticsMetric
                  label="Student Start Time → Complete"
                  value={formatMinutes(avgStudentStartToComplete)}
                  subtext={arrivalError || "First attending arrival → completion. Dates without arrival use recorded student assignment time."}
                />
                <AnalyticsMetric
                  label="Refill Check-In → Meds Picked Up"
                  value={formatMinutes(avgRefillOnlyCheckInToPickup)}
                  subtext="Refill-only wait time"
                />
                <AnalyticsMetric
                  label="Visit Complete → Meds Picked Up"
                  value={formatMinutes(avgGeneralVisitCompleteToMedsPickedUp)}
                  subtext="General clinic pharmacy delay after visit completion"
                />
              </div>
            </div>

            <div className="mt-4">
              <h3 className="mb-2 font-semibold text-slate-900">
                Clinic Milestones
              </h3>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <AnalyticsMetric
                  label="First Patient Started"
                  value={formatTime(firstPatientStartedAt)}
                />
                <AnalyticsMetric
                  label="Last Visit Complete"
                  value={formatTime(lastVisitCompletedAt)}
                />
                <AnalyticsMetric
                  label="Last Pharmacy Pickup"
                  value={formatTime(lastPharmacyPickupAt)}
                />
                <AnalyticsMetric
                  label="Last Lab Update"
                  value={formatTime(lastLabUpdateAt)}
                />
              </div>
            </div>

            <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
              Analytics only open after the selected clinic day has no active encounters. General clinic timing uses student assignment through completion as total visit time. Refill-only wait time uses check-in through medications picked up.
            </div>
          </div>
        </div>
      )}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-2">
          <div className="rounded-xl bg-white p-3 shadow">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <button
                onClick={() => setSelectedClinicDate("")}
                className={`w-full rounded-lg border px-4 py-2 text-sm sm:w-auto ${selectedClinicDate === ""
                  ? "border-blue-600 bg-blue-600 text-white"
                  : "border-gray-300 bg-white text-gray-700"
                  }`}
              >
                All Dates
              </button>

              <div className="flex w-full flex-col gap-2 sm:w-auto">
                <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Clinic Date
                </label>

                <input
                  type="date"
                  value={selectedClinicDate || ""}
                  onChange={(e) => setSelectedClinicDate(e.target.value)}
                  className="min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
                />
              </div>
            </div>
          </div>

          <p className="text-sm text-slate-500">
            Showing:{" "}
            {selectedClinicDate
              ? `Clinic Date (${formatDate(selectedClinicDate)})`
              : "All Encounters"}
          </p>
        </div>

        <div className="flex flex-col gap-2 rounded-xl bg-white p-3 shadow sm:flex-row sm:items-center">
          {canViewAnalytics && canOpenAnalyticsForSelectedDate && (
            <button
              type="button"
              onClick={() => setShowAnalytics(true)}
              className="w-full rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100 sm:w-auto"
            >
              📊 Analytics
            </button>
          )}

          {isLeadershipView && selectedClinicDate && (
            <button
              type="button"
              onClick={() => {
                setFinalizeMessage("");
                setShowFinalizeReview(true);
              }}
              className="w-full rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 sm:w-auto"
            >
              End Clinic / Finalize Day
            </button>
          )}

          {isLeadershipView && (
            <button
              type="button"
              onClick={() => setRecordOutputMode("download")}
              disabled={exportingRecords}
              className="inline-flex w-full items-center justify-center whitespace-nowrap rounded-lg bg-slate-700 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              {exportingRecords
                ? "Exporting..."
                : selectedClinicDate
                  ? "Export PDF for Selected Date"
                  : "Export Completed Records PDF"}
            </button>
          )}
          {isLeadershipView && (
            <button
              type="button"
              onClick={() => setRecordOutputMode("print")}
              disabled={exportingRecords}
              className="inline-flex w-full items-center justify-center whitespace-nowrap rounded-lg border border-slate-400 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              {exportingRecords ? "Preparing..." : selectedClinicDate ? "Print Records for Selected Date" : "Print Completed Records"}
            </button>
          )}
        </div>
      </div>

      {finalizeMessage ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
          {finalizeMessage}
        </div>
      ) : null}

      <div className="rounded-2xl bg-white p-4 shadow sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Today&apos;s Clinic Snapshot
            </p>

            <div className="mt-2 flex items-end gap-3">
              <p className="text-5xl font-extrabold tracking-tight text-slate-900">
                {visitTypeFilter === "all" ? filteredVisiblePatients.length : visitTypeCounts[visitTypeFilter]}
              </p>
              <p className="pb-2 text-lg font-semibold text-slate-600">
                {visitTypeFilter === "all" ? "Total Patients" : "Matching Encounters"}
              </p>
            </div>

            <p className="mt-1 text-sm text-slate-500">
              {selectedClinicDate ? formatDate(selectedClinicDate) : "All selected clinic dates"}
            </p>
          </div>

          <div className="grid w-full gap-2 sm:grid-cols-2 lg:w-auto lg:min-w-[420px]">
            {["general", "both", "specialty_only", "refill_only"].map((key) => {
              const style = VISIT_TYPE_BADGE_STYLES[key];

              return (
                <div
                  key={key}
                  className={`rounded-xl border px-3 py-2 ${style.cardClass}`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className={`text-sm font-medium ${style.labelClass}`}>
                      {style.label} visits
                    </span>
                    <span className={`text-xl font-bold ${style.countClass}`}>
                      {visitTypeCounts[key]}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-4 border-t border-slate-200 pt-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Filter Patients
          </p>

          <div className="flex flex-wrap gap-2">
            {VISIT_TYPE_FILTERS.map((filter) => {
              const isActive = visitTypeFilter === filter.key;
              const style =
                filter.key === "all"
                  ? null
                  : VISIT_TYPE_BADGE_STYLES[filter.key];

              return (
                <button
                  key={filter.key}
                  type="button"
                  onClick={() => setVisitTypeFilter(filter.key)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${isActive
                      ? filter.key === "all"
                        ? "border-slate-400 bg-slate-800 text-white"
                        : style.activeFilterClass
                      : filter.key === "all"
                        ? "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        : `${style.badgeClass} hover:opacity-80`
                    }`}
                >
                  {filter.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 border-t border-slate-200 pt-4">
          <div className="flex flex-wrap gap-2">
            {[
              ["Derm", "dermatology"],
              ["PT", "pt"],
              ["MH", "mental_health"],
              ["Addiction", "addiction"],
              ["Ophtho", "ophthalmology"],
            ].map(([label, key]) => {
              const count = visibleEncounterRows.filter(({ encounter }) => {
                const specialty = specialtyProgram(encounter);
                return specialty === specialtyNames[key];
              }).length;

              return (
                <button
                  type="button"
                  key={key}
                  aria-pressed={specialtyFilter === key}
                  onClick={() => setSpecialtyFilter(specialtyFilter === key ? "" : key)}
                  className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${specialtyFilter === key ? "border-blue-400 bg-blue-100 text-blue-900" : "border-slate-200 bg-white text-slate-700"}`}
                >
                  {label} {count}
                </button>
              );
            })}

            <button type="button" aria-pressed={specialtyFilter === "lwobs"} onClick={() => setSpecialtyFilter(specialtyFilter === "lwobs" ? "" : "lwobs")} className={`rounded-full border px-3 py-1.5 text-sm font-semibold text-red-700 ${specialtyFilter === "lwobs" ? "border-red-500 bg-red-100" : "border-red-200 bg-red-50"}`}>
              LWOBS{" "}
              {
                visibleEncounterRows.filter(
                  ({ encounter }) => encounter?.status === "cancelled"
                ).length
              }
            </button>
            {specialtyFilter && <button type="button" onClick={() => setSpecialtyFilter("")} className="px-2 text-sm text-blue-700">Clear specialty / LWOBS filter</button>}
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-white p-3 shadow sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">

          <PatientSearch searchForm={searchForm} setSearchForm={setSearchForm} />

          {(canEditUndergradFields || canEditAllPatientFields) && (
            <div className="flex flex-col gap-2 sm:flex-row">
              {canDeletePatient && (
                <button
                  type="button"
                  onClick={onOpenWideMergeReview}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                >
                  Review EMR Merges
                  {wideMergeCandidateCount > 0 ? ` (${wideMergeCandidateCount})` : ""}
                </button>
              )}

              <button
                onClick={openPatientEditModal}
                className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-900"
              >
                Edit Patient Info
              </button>

              {canDeletePatient && dashboardSelectedPatient && duplicateMrnPatientsForSelected.length > 0 && (
                <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2 sm:flex-row sm:items-center">
                  <span className="text-xs font-semibold text-amber-900">
                    Same MRN duplicate found
                  </span>
                  {duplicateMrnPatientsForSelected.map((duplicatePatient) => (
                    <button
                      key={duplicatePatient.id}
                      type="button"
                      onClick={() =>
                        mergePatientRecordsByMrn?.(
                          duplicatePatient.id,
                          dashboardSelectedPatient.id
                        )
                      }
                      className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                      title={`Merge ${getFullPatientName(duplicatePatient)} into the selected patient`}
                    >
                      Merge {getFullPatientName(duplicatePatient)} into selected
                    </button>
                  ))}
                </div>
              )}

              {isLeadershipView && dashboardSelectedPatient && selectedClinicDate && (
                <div data-help="cancel-visit" className="space-y-2 rounded-xl border border-slate-200 p-3">
                  <p className="text-xs text-slate-600">Cancel an individual visit. The patient chart and previous visits are kept.</p>
                  {dashboardSelectedPatient.encounters
                    .filter((visit) => String(visit.clinicDate || "").slice(0, 10) === selectedClinicDate)
                    .map((visit) => (
                      <div key={visit.id} className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold">{getFullPatientName(dashboardSelectedPatient)} · {formatDate(visit.clinicDate)} · {visit.specialtyType || VISIT_TYPE_BADGE_STYLES[getEncounterVisitTypeKey(visit)]?.label || "General"}</span>
                        {["cancelled", "done"].includes(visit.status) ? (
                          <span className="text-xs text-slate-500">{visit.status === "cancelled" ? "Cancelled / LWOBS" : "Completed"}</span>
                        ) : (
                          <button type="button" disabled={cancellingVisitId !== null}
                            onClick={async () => {
                              if (cancellingVisitId !== null) return;
                              setCancellingVisitId(visit.id);
                              try { await onCancelVisit(dashboardSelectedPatient.id, visit.id); }
                              finally { setCancellingVisitId(null); }
                            }}
                            className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm font-medium text-amber-900 hover:bg-amber-50 disabled:opacity-50">
                            {cancellingVisitId === visit.id ? "Saving..." : "Cancel this visit"}
                          </button>
                        )}
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>


      <PatientTable
        renderPatientBadges={patient => [ ["htn", "HTN", "bg-rose-100 text-rose-700"], ["dm", "DM", "bg-orange-100 text-orange-700"] ].map(([key, label, color]) => {
          const positive = patientHasPriorDiagnosis(patient, key);
          return positive ? <span key={key} className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${color}`}>{label}</span> : null;
        })}
        title={patientRecordsTitle}
        patients={visitTypeFilteredPatients}
        getPatientVisitTypeSummary={getPatientVisitTypeSummary}
        getPatientSpecialtySummary={getPatientSpecialtySummary}
        getPatientClinicContext={canRefillAccess ? getPatientTodayContext : null}
        onSelectPatient={patientId => openPatientFromFilteredView(patientId, visitTypeFilter, specialtyNames[specialtyFilter] || specialtyFilter)}
        getFullPatientName={getFullPatientName}
        canEditMrn={canEditMrn}
        canEditPatient={canEditPatient}
        selectedPatientId={dashboardSelectedPatient?.id}
      />
    </div>
  );


}
