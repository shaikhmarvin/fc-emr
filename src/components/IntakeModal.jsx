import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { isGeneralClinicEncounter } from "../constants.js";
import { useSatisfactionCollection } from "./useSatisfactionCollection.js";
import SatisfactionIntake, { SatisfactionLock } from "./SatisfactionIntake.jsx";
import { intakeClinicalHistory } from "../lib/intakeClinicalHistory.js";
import { mentalHealthRegistrationEnabled } from "../utils/mentalHealthAvailability.js";
import { latestPapHistory } from "../lib/papResults.js";
import { isClinicResourceAvailable } from "../utils/clinicResourceEligibility";

function openSurveyDialog(dialog) {
  if (dialog && !dialog.open) dialog.showModal();
}

export default function IntakeModal({
  showIntakeModal,
  setShowIntakeModal,
  intakeTab,
  setIntakeTab,
  intakeForm,
  updateIntakeField,
  submitPatient,
  isSubmittingIntake = false,
  isEditingIntake,
  intakeMatchPatientId,
  intakeMatchedPatient,
  autoFilledMatchPatientId,
  applyMatchedPatientToIntake,
  clinicResourceSettings = [],
  programEntries = [],
  chartHistoryPatient = null,
  surveyClinicDate,
  canCollectSatisfaction = false,
}) {
  const [surveyIndicator, setSurveyIndicator] = useState(null);
  const surveyPatientId = chartHistoryPatient?.id;
  const surveyKey = `${surveyPatientId}:${surveyClinicDate}`;
  const [collection] = useSatisfactionCollection(canCollectSatisfaction);
  const canShowSurvey = collection?.enabled === true && canCollectSatisfaction && surveyPatientId && surveyClinicDate
    && intakeForm.newReturning === "Returning" && isGeneralClinicEncounter({ visitType: intakeForm.visitType })
    && (!intakeForm.visitLocation || intakeForm.visitLocation === "In Clinic");
  const surveyStatus = surveyIndicator?.key === surveyKey ? surveyIndicator.status : "ready";
  const setSurveyStatus = useCallback(status => {
    setSurveyIndicator({ key: surveyKey, status });
  }, [surveyKey]);
  const surveyTab = 5;
  const showingSurvey = canShowSurvey && intakeTab === surveyTab;
  useEffect(() => {
    if (showIntakeModal && intakeTab === surveyTab && !canShowSurvey) setIntakeTab(4);
  }, [showIntakeModal, intakeTab, canShowSurvey, setIntakeTab]);
  useEffect(() => {
    if (!showIntakeModal || !canShowSurvey || showingSurvey || surveyStatus === "complete") return;
    let active = true;
    supabase.rpc("patient_satisfaction_intake", {
      target_patient_id: surveyPatientId,
      collection_date: surveyClinicDate,
    }).then(({ data }) => {
      if (!active || !data) return;
      if (data.complete) setSurveyStatus("complete");
      else if (!data.priorVisitDate) setSurveyStatus("missing");
    });
    return () => { active = false; };
  }, [showIntakeModal, canShowSurvey, showingSurvey, surveyStatus, surveyPatientId, surveyClinicDate, setSurveyStatus]);

  const surveyColor = {
    complete: "bg-emerald-100 text-emerald-900 border-emerald-300",
    missing: "bg-red-100 text-red-900 border-red-300",
    ready: "bg-slate-100 text-slate-700 border-slate-300",
  }[surveyStatus];
  const SEX_OPTIONS = ["Male", "Female", "Other", "Prefer not to say"];

  const TABS = [
    "Patient Info",
    "Visit Info",
    "Screenings",
    "Services",
    "Logistics",
  ];

  function formatPhoneNumber(value) {
    const digits = value.replace(/\D/g, "").slice(0, 10);

    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }

  function closeModal() {
    setShowIntakeModal(false);
    setIntakeTab(0);
  }

  if (!showIntakeModal) return null;

  const showNicotineDetails =
    intakeForm.nicotineUse === "Yes" || intakeForm.nicotineUse === "Former";

  const showSubstanceNotes =
    intakeForm.substanceUseConcern === "Yes" ||
    intakeForm.substanceUseTreatment === "Yes" ||
    intakeForm.substanceUseTreatment === "Maybe";

function isResourceAvailable(resourceKey) {
  return isClinicResourceAvailable(resourceKey, clinicResourceSettings, intakeForm);
}

const savedPap = latestPapHistory(chartHistoryPatient);
const priorClinical = intakeClinicalHistory(chartHistoryPatient);
const showPapScreening = isResourceAvailable("pap") || !!savedPap;
const showMammogramScreening = isResourceAvailable("mammogram");
const showFluShotScreening = isResourceAvailable("flu_shot");
const showCounselingService = isResourceAvailable("counseling");
const showColonoscopyScreening = isResourceAvailable("colonoscopy");
const showWomensHealthDayService = isResourceAvailable("womens_health_day");

function isCompletedProgramEntry(entry) {
  return String(entry?.status || "").trim().toLowerCase() === "completed";
}

function getOpenProgramEntry(programType) {
  const intakeFullName = `${intakeForm.firstName || ""} ${intakeForm.lastName || ""}`
    .trim()
    .toLowerCase();

  return (programEntries || []).find((entry) => {
    const entryFullName = String(entry.patientName || "").trim().toLowerCase();

    const samePatientById =
      intakeForm.patientId &&
      entry.patientId &&
      String(entry.patientId) === String(intakeForm.patientId);

    const samePatientByMrn =
      intakeForm.mrn &&
      entry.mrn &&
      String(entry.mrn).trim().toLowerCase() ===
        String(intakeForm.mrn).trim().toLowerCase();

    const samePatientByNameDob =
      intakeFullName &&
      entryFullName &&
      intakeForm.dob &&
      entry.dob &&
      intakeFullName === entryFullName &&
      String(intakeForm.dob) === String(entry.dob);

    return (
      entry.programType === programType &&
      !isCompletedProgramEntry(entry) &&
      (samePatientById || samePatientByMrn || samePatientByNameDob)
    );
  });
}

function renderExistingProgramWarning(programType) {
  const entry = getOpenProgramEntry(programType);
  if (!entry) return null;

  return (
    <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
      <div className="font-semibold">
        Already on {programType === "Mammogram" ? "Mammogram/Breast Exam" : programType} tracker
      </div>
      <div className="mt-1">
        Status: {entry.status || "—"} • Reason: {entry.reason || "—"}
      </div>
      {entry.notes && (
        <div className="mt-1">
          Notes: {entry.notes}
        </div>
      )}
      <div className="mt-1 font-medium">
        New issues entered here will be merged into the existing tracker entry instead of creating a duplicate.
      </div>
    </div>
  );
}

  if (showingSurvey) {
    return (
      <dialog ref={openSurveyDialog} key={surveyKey} aria-labelledby="patient-survey-title"
        onCancel={event => event.preventDefault()}
        className="fixed inset-0 m-auto max-h-[95dvh] w-11/12 max-w-4xl overflow-hidden rounded-2xl bg-white p-0 shadow-2xl backdrop:bg-black/40 open:flex open:flex-col">
        <div className="border-b px-6 py-4">
          <h2 id="patient-survey-title" className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold ${surveyColor}`}>
            <SatisfactionLock /> Satisfaction Survey
          </h2>
        </div>
        <SatisfactionIntake patientId={surveyPatientId} clinicDate={surveyClinicDate}
          onStatus={setSurveyStatus} onReturn={() => setIntakeTab(4)} />
      </dialog>
    );
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4 sm:p-6">
      <div className="flex max-h-[95vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b px-6 py-5">
          <div>
            <h3 className="text-xl font-semibold text-slate-900">
              {isEditingIntake ? "Edit Intake" : "New Wednesday Intake"}
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Move between tabs before submitting.
            </p>
          </div>

          <button
            onClick={closeModal}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
        </div>

        <div className="border-b bg-slate-50/70 px-6 py-4">
          <div className="flex flex-wrap gap-2">
            {TABS.map((tab, index) => (
              <button
                key={tab}
                onClick={() => setIntakeTab(index)}
                className={`rounded-full px-4 py-2 text-sm font-medium transition ${intakeTab === index
                    ? "bg-blue-600 text-white shadow-sm"
                    : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                  }`}
              >
                {tab}
              </button>
            ))}
            {canShowSurvey && (
              <button type="button" onClick={() => setIntakeTab(surveyTab)}
                className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium ${surveyColor}`}>
                <SatisfactionLock /> Satisfaction Survey
                {surveyStatus === "complete" && <span className="text-xs font-semibold">Complete</span>}
                {surveyStatus === "missing" && <span className="sr-only">Missing information</span>}
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {intakeMatchPatientId && !isEditingIntake && (
            <div className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-4">
              <p className="text-sm font-semibold text-amber-900">
                Possible existing patient found
              </p>

              <p className="mt-1 text-sm text-amber-800">
                A high-confidence match was found. Stable patient information was filled
                automatically; verify it before continuing.
              </p>

              <div className="mt-3 rounded-lg border border-amber-300 bg-amber-100 px-3 py-2">
                <p className="text-xs font-semibold text-amber-900">
                  Verify name, DOB, MRN, and phone before using the existing chart.
                </p>
              </div>

              {intakeMatchedPatient && (
                <div className="mt-3 rounded-xl border border-amber-200 bg-white/70 px-3 py-3 text-sm text-amber-900">
                  <p className="font-semibold">
                    {`${intakeMatchedPatient.firstName || ""} ${intakeMatchedPatient.lastName || ""}`.trim() || "Existing patient"}
                  </p>
                  <div className="mt-1 grid grid-cols-1 gap-1 sm:grid-cols-2">
                    <p>DOB: {intakeMatchedPatient.dob || "—"}</p>
                    <p>Phone: {intakeMatchedPatient.phone || "—"}</p>
                    <p>MRN: {intakeMatchedPatient.mrn || "—"}</p>
                    <p>Last 4 SSN: {intakeMatchedPatient.last4ssn || "—"}</p>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={applyMatchedPatientToIntake}
                      className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700"
                    >
                      {autoFilledMatchPatientId === intakeMatchPatientId
                        ? "Existing Patient Info Applied"
                        : "Use Existing Patient Info"}
                    </button>

                    {autoFilledMatchPatientId === intakeMatchPatientId && (
                      <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                        Stable patient fields have been applied. Continue entering today’s visit details.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {intakeTab === 0 && (
            <div className="space-y-4">
              <SectionCard title="Patient Information">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                  <Field label="First Name">
                    <input
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      value={intakeForm.firstName}
                      onChange={(e) =>
                        updateIntakeField("firstName", e.target.value)
                      }
                    />
                  </Field>

                  <Field label="Last Name">
                    <input
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      value={intakeForm.lastName}
                      onChange={(e) =>
                        updateIntakeField("lastName", e.target.value)
                      }
                    />
                  </Field>

                  <Field label="Preferred Name">
                    <input
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      value={intakeForm.preferredName}
                      onChange={(e) =>
                        updateIntakeField("preferredName", e.target.value)
                      }
                    />
                  </Field>

                  <Field label="Patient ID / MRN">
                    <input
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      placeholder="Leave blank if unknown"
                      value={intakeForm.mrn}
                      onChange={(e) => updateIntakeField("mrn", e.target.value)}
                    />
                  </Field>

                  <Field label="Date of Birth">
                    <input
                      type="date"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      value={intakeForm.dob}
                      onChange={(e) => updateIntakeField("dob", e.target.value)}
                    />
                  </Field>

                  <Field label="Age">
                    <input
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-600"
                      value={intakeForm.age}
                      readOnly
                    />
                  </Field>

                  <Field label="Phone Number">
                    <input
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      value={intakeForm.phone}
                      onChange={(e) =>
                        updateIntakeField(
                          "phone",
                          formatPhoneNumber(e.target.value)
                        )
                      }
                    />
                  </Field>

                  <Field label="Pronouns">
                    <input
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      value={intakeForm.pronouns}
                      onChange={(e) =>
                        updateIntakeField("pronouns", e.target.value)
                      }
                    />
                  </Field>

                  <Field label="Sex">
                    <select
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      value={intakeForm.sex}
                      onChange={(e) => updateIntakeField("sex", e.target.value)}
                    >
                      <option value="">Select sex</option>
                      {SEX_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Ethnicity">
                    <select
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      value={intakeForm.ethnicity}
                      onChange={(e) =>
                        updateIntakeField("ethnicity", e.target.value)
                      }
                    >
                      <option value="">Select ethnicity</option>
                      <option>Hispanic or Latino</option>
                      <option>Asian</option>
                      <option>Black or African American</option>
                      <option>White</option>
                      <option>Middle Eastern</option>
                    </select>
                  </Field>

                  <Field label="Language Preference">
                    <select
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      value={intakeForm.languagePreference || ""}
                      onChange={(e) => {
                        updateIntakeField("languagePreference", e.target.value);
                        updateIntakeField("spanishSpeaking", e.target.value === "Spanish");
                      }}
                    >
                      <option value="">Select language</option>
                      <option value="English">English</option>
                      <option value="Spanish">Spanish</option>
                      <option value="Other">Other</option>
                    </select>
                  </Field>
                </div>
              </SectionCard>

              <Field label="Patient Flags" className="xl:col-span-3">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <CheckboxCard
                    label="Patient is over 65"
                    checked={intakeForm.over65}
                    onChange={(checked) => updateIntakeField("over65", checked)}
                  />
                  <CheckboxCard
                    label="TTU Student"
                    checked={intakeForm.ttuStudent}
                    onChange={(checked) => updateIntakeField("ttuStudent", checked)}
                  />
                </div>
              </Field>

            </div>
          )}

          {intakeTab === 1 && (
            <div className="space-y-6">
              <SectionCard title="Visit Details">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <Field label="New or Returning">
                    <select
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      value={intakeForm.newReturning}
                      onChange={(e) =>
                        updateIntakeField("newReturning", e.target.value)
                      }
                    >
                      <option value="">Select status</option>
                      <option>New</option>
                      <option>Returning</option>
                    </select>
                  </Field>

                  <Field label="Visit Location">
                    <select
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      value={intakeForm.visitLocation}
                      onChange={(e) =>
                        updateIntakeField("visitLocation", e.target.value)
                      }
                    >
                      <option value="">Select location</option>
                      <option>In Clinic</option>
                      <option>Zoom</option>
                      <option>Phone</option>
                    </select>
                  </Field>

                  <ReadOnlyField
                    label="Visit Type"
                    value={intakeForm.visitType}
                  />

                  <ReadOnlyField
                    label="Specialty"
                    value={intakeForm.specialtyType || "—"}
                  />

                  <Field label="Chief Complaint" className="md:col-span-2">
                    <input
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      value={intakeForm.chiefComplaint}
                      onChange={(e) =>
                        updateIntakeField("chiefComplaint", e.target.value)
                      }
                    />
                  </Field>

                  <Field label="Notes" className="md:col-span-2">
                    <textarea
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      rows="4"
                      value={intakeForm.notes}
                      onChange={(e) => updateIntakeField("notes", e.target.value)}
                    />
                  </Field>
                </div>
              </SectionCard>
            </div>
          )}

          {intakeTab === 2 && (
            <div className="space-y-6">
              <SectionCard title="Screenings">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {showMammogramScreening && (
                    <Field label="Mammogram/Breast Exam">
                      <select
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                        value={intakeForm.mammogramStatus}
                        onChange={(e) =>
                          updateIntakeField("mammogramStatus", e.target.value)
                        }
                      >
                        <option value="">Select one</option>
                        <option>Interested</option>
                        <option>Not Interested</option>
                        <option>UTD</option>
                        <option>N/A</option>
                      </select>
                      {renderExistingProgramWarning("Mammogram")}
                    </Field>
                  )}

                  {showPapScreening && (
                    <Field label="Pap Smear">
                      {savedPap ? <div className="mb-3 rounded-xl border border-teal-200 bg-teal-50 p-3">
                        <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">Latest Pap in chart</p>
                        <p className="mt-1 font-semibold text-slate-900">{savedPap.date ? new Date(savedPap.date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : 'Date unavailable'}</p>
                        {savedPap.results.map(result => <p key={result} className="mt-1 text-sm text-slate-700">{result}</p>)}
                        <p className="mt-2 text-xs text-slate-500">{savedPap.dateSource === 'visit' ? 'Visit date used; collection date not recorded. ' : ''}Review screening history before choosing UTD or Interested.</p>
                      </div> : chartHistoryPatient ? <p className="mb-2 text-xs text-slate-500">No saved Pap result found in this chart.</p> : null}
                      <select
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                        value={intakeForm.papStatus}
                        onChange={(e) =>
                          updateIntakeField("papStatus", e.target.value)
                        }
                      >
                        <option value="">Select one</option>
                        <option>Interested</option>
                        <option>Not Interested</option>
                        <option>UTD</option>
                        <option>N/A</option>
                      </select>
                    </Field>
                  )}

                  {showFluShotScreening && (
                    <Field label="Flu Shot">
                      <select
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                        value={intakeForm.fluShot}
                        onChange={(e) =>
                          updateIntakeField("fluShot", e.target.value)
                        }
                      >
                        <option value="">Select one</option>
                        <option>Interested</option>
                        <option>Not Interested</option>
                        <option>UTD</option>
                      </select>
                    </Field>
                  )}

                  {showColonoscopyScreening && (
                    <Field label="Colonoscopy">
                      <select
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                        value={intakeForm.colonoscopyStatus || ""}
                        onChange={(e) =>
                          updateIntakeField("colonoscopyStatus", e.target.value)
                        }
                      >
                        <option value="">Select one</option>
                        <option>Interested</option>
                        <option>Not Interested</option>
                        <option>UTD</option>
                        <option>N/A</option>
                      </select>
                      {renderExistingProgramWarning("Colonoscopy")}
                    </Field>
                  )}

                  <Field label="Chronic Conditions" className="md:col-span-2">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                      <CheckboxCard
                        label="Hypertension (HTN)"
                        checked={!!intakeForm.htn}
                        onChange={(checked) => updateIntakeField("htn", checked)}
                        className="min-h-12 items-center"
                      />

                      {priorClinical.bp && <ClinicalHistoryReading label="Previous BP" reading={priorClinical.bp} unit="mmHg" />}
                      </div>

                      <div>
                      <CheckboxCard
                        label="Diabetes (DM)"
                        checked={!!intakeForm.dm}
                        onChange={(checked) => updateIntakeField("dm", checked)}
                        className="min-h-12 items-center"
                      />
                      {priorClinical.a1c && <ClinicalHistoryReading label="Previous A1C" reading={priorClinical.a1c} />}
                      </div>
                    </div>
                  </Field>

                  <Field label="HTN / DM + Labs in last 6 months" className="md:col-span-2">
                    <div>
                      <select
                        className={`w-full rounded-xl border px-3 py-2.5 text-sm ${intakeForm.htn || intakeForm.dm
                            ? "border-slate-200"
                            : "border-slate-200 bg-slate-50 text-slate-400"
                          }`}
                        value={intakeForm.labsLast6Months}
                        onChange={(e) =>
                          updateIntakeField("labsLast6Months", e.target.value)
                        }
                        disabled={!intakeForm.htn && !intakeForm.dm}
                      >
                        <option value="">Labs in last 6 months?</option>
                        <option>Yes</option>
                        <option>No</option>
                        <option>Not sure</option>
                      </select>
                    </div>
                  </Field>

                  <Field label="Nicotine Use">
                    <select
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      value={intakeForm.nicotineUse}
                      onChange={(e) =>
                        updateIntakeField("nicotineUse", e.target.value)
                      }
                    >
                      <option value="">Select one</option>
                      <option>No</option>
                      <option>Yes</option>
                      <option>Former</option>
                      <option>Unknown</option>
                    </select>
                  </Field>

                  {showNicotineDetails && (
                    <Field label="Nicotine Details">
                      <input
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                        placeholder="Type, amount, frequency"
                        value={intakeForm.nicotineDetails}
                        onChange={(e) =>
                          updateIntakeField("nicotineDetails", e.target.value)
                        }
                      />
                    </Field>
                  )}

                  <Field label="Substance Use Concern">
                    <select
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      value={intakeForm.substanceUseConcern}
                      onChange={(e) =>
                        updateIntakeField("substanceUseConcern", e.target.value)
                      }
                    >
                      <option value="">Select one</option>
                      <option>No</option>
                      <option>Yes</option>
                    </select>
                  </Field>

                  {mentalHealthRegistrationEnabled(clinicResourceSettings) && <Field label="Substance Use Treatment">
                    <select
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      value={intakeForm.substanceUseTreatment}
                      onChange={(e) =>
                        updateIntakeField(
                          "substanceUseTreatment",
                          e.target.value
                        )
                      }
                    >
                      <option value="">Select one</option>
                      <option>No</option>
                      <option>Yes</option>
                      <option>Maybe</option>
                    </select>
                  </Field>}

                  {mentalHealthRegistrationEnabled(clinicResourceSettings) && showSubstanceNotes && (
                    <Field label="Substance Use Notes" className="md:col-span-2">
                      <textarea
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                        rows="3"
                        placeholder="Relevant details"
                        value={intakeForm.substanceUseNotes}
                        onChange={(e) =>
                          updateIntakeField("substanceUseNotes", e.target.value)
                        }
                      />
                    </Field>
                  )}
                </div>
              </SectionCard>
            </div>
          )}

          {intakeTab === 3 && (
            <div className="space-y-6">
              <SectionCard title="Referral / Service Needs">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <Field label="Dermatology">
                    <input
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      placeholder="Reason or chief complaint"
                      value={
                        intakeForm.dermatology === "N/A"
                          ? ""
                          : intakeForm.dermatology
                      }
                      onChange={(e) =>
                        updateIntakeField(
                          "dermatology",
                          e.target.value.trim() === "" ? "N/A" : e.target.value
                        )
                      }
                    />
                    {renderExistingProgramWarning("Dermatology")}
                  </Field>

                  <Field label="Ophthalmology">
                    <input
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      placeholder="Reason or chief complaint"
                      value={
                        intakeForm.ophthalmology === "N/A"
                          ? ""
                          : intakeForm.ophthalmology
                      }
                      onChange={(e) =>
                        updateIntakeField(
                          "ophthalmology",
                          e.target.value.trim() === ""
                            ? "N/A"
                            : e.target.value
                        )
                      }
                    />
                    {renderExistingProgramWarning("Ophthalmology")}
                  </Field>

                  <Field label="Optometry">
                    <input
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      placeholder="Reason or chief complaint"
                      value={
                        intakeForm.optometry === "N/A"
                          ? ""
                          : intakeForm.optometry
                      }
                      onChange={(e) =>
                        updateIntakeField(
                          "optometry",
                          e.target.value.trim() === "" ? "N/A" : e.target.value
                        )
                      }
                    />
                    {renderExistingProgramWarning("Optometry")}
                  </Field>

                  <Field label="Diabetic Eye Exam in Past Year">
                    <select
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      value={intakeForm.diabeticEyeExamPastYear}
                      onChange={(e) =>
                        updateIntakeField(
                          "diabeticEyeExamPastYear",
                          e.target.value
                        )
                      }
                    >
                      <option value="">Select one</option>
                      <option>Yes</option>
                      <option>No</option>
                      <option>Not sure</option>
                      <option>N/A</option>
                    </select>
                  </Field>

                  <Field label="Physical Therapy">
                    <input
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      placeholder="Reason or chief complaint"
                      value={
                        intakeForm.physicalTherapy === "N/A"
                          ? ""
                          : intakeForm.physicalTherapy
                      }
                      onChange={(e) =>
                        updateIntakeField(
                          "physicalTherapy",
                          e.target.value.trim() === ""
                            ? "N/A"
                            : e.target.value
                        )
                      }
                    />
                    {renderExistingProgramWarning("Physical Therapy")}
                  </Field>

                  {mentalHealthRegistrationEnabled(clinicResourceSettings) && <Field label="Mental Health Screening / Medications">
                    <input
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      placeholder="Relevant details"
                      value={
                        intakeForm.mentalHealthCombined === "N/A"
                          ? ""
                          : intakeForm.mentalHealthCombined
                      }
                      onChange={(e) =>
                        updateIntakeField(
                          "mentalHealthCombined",
                          e.target.value.trim() === ""
                            ? "N/A"
                            : e.target.value
                        )
                      }
                    />
                    {renderExistingProgramWarning("Mental Health")}
                  </Field>}

                  {showCounselingService && (
                    <Field label="Counseling">
                      <input
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                        placeholder="Relevant details"
                        value={
                          intakeForm.counseling === "N/A"
                            ? ""
                            : intakeForm.counseling
                        }
                        onChange={(e) =>
                          updateIntakeField(
                            "counseling",
                            e.target.value.trim() === "" ? "N/A" : e.target.value
                          )
                        }
                      />
                      {renderExistingProgramWarning("Counseling")}
                    </Field>
                  )}

                  {showWomensHealthDayService && (
                    <Field label="Women's Health Day">
                      <input
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                        placeholder="Reason for interest, such as Pap smear, breast exam, or preventive care"
                        value={intakeForm.womenHealthDay === "N/A" ? "" : (intakeForm.womenHealthDay || "")}
                        onChange={(e) =>
                          updateIntakeField(
                            "womenHealthDay",
                            e.target.value.trim() === "" ? "N/A" : e.target.value
                          )
                        }
                      />
                      {renderExistingProgramWarning("Women's Health Day")}
                    </Field>
                  )}

                  <CheckboxCard
                    label="Any mental health screen positive"
                    checked={intakeForm.anyMentalHealthPositive}
                    onChange={(checked) =>
                      updateIntakeField("anyMentalHealthPositive", checked)
                    }
                  />
                </div>
              </SectionCard>
            </div>
          )}

          {intakeTab === 4 && (
            <div className="space-y-6">
              <SectionCard title="Logistics">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <Field label="Transportation">
                    <select
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                      value={intakeForm.transportation}
                      onChange={(e) =>
                        updateIntakeField("transportation", e.target.value)
                      }
                    >
                      <option value="">Select transportation</option>
                      <option>Drove Self</option>
                      <option>Someone Drove Pt</option>
                      <option>Bus/Public Transport</option>
                      <option>Walked/Bike</option>
                      <option>Uber/Cab</option>
                    </select>
                  </Field>

                  <div className="rounded-2xl border border-blue-100 bg-blue-50 px-4 py-4 text-sm text-blue-800">
                    Bus/Public Transport patients will be prioritized in the
                    queue.
                  </div>

                  <CheckboxCard
                    label="Needs Elevator"
                    checked={intakeForm.needsElevator}
                    onChange={(checked) =>
                      updateIntakeField("needsElevator", checked)
                    }
                  />

                  <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 text-sm text-slate-700">
                    Language preference: <span className="font-semibold">{intakeForm.languagePreference || "Not recorded"}</span>
                  </div>
                </div>
              </SectionCard>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t px-6 py-4">
          <div className="flex gap-2">
            <button
              onClick={() => setIntakeTab((prev) => Math.max(0, prev - 1))}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Back
            </button>

            <button
              onClick={() => setIntakeTab((prev) => Math.min(canShowSurvey ? surveyTab : 4, prev + 1))}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Next
            </button>
          </div>

          <button
            onClick={submitPatient}
            disabled={isSubmittingIntake}
            className={`rounded-lg px-5 py-2.5 text-sm font-semibold text-white ${
              isSubmittingIntake
                ? "cursor-not-allowed bg-slate-400"
                : "bg-blue-600 hover:bg-blue-700"
            }`}
          >
            {isSubmittingIntake ? "Completing..." : "Complete Intake"}
          </button>
        </div>
      </div>
    </div>
  );
}

function SectionCard({ title, children, className = "" }) {
  return (
    <div className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm ${className}`}>
      <h4 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
        {title}
      </h4>
      {children}
    </div>
  );
}

function Field({ label, children, className = "" }) {
  return (
    <div className={className}>
      <label className="mb-2 block text-sm font-medium text-slate-700">
        {label}
      </label>
      {children}
    </div>
  );
}

function ReadOnlyField({ label, value, className = "" }) {
  return (
    <div className={className}>
      <label className="mb-2 block text-sm font-medium text-slate-700">
        {label}
      </label>
      <div className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
        {value || "—"}
      </div>
    </div>
  );
}

function CheckboxCard({ label, checked, onChange, className = "" }) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 transition hover:border-slate-300 hover:bg-slate-50 ${className}`}
    >
      <input
        type="checkbox"
        className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
        checked={!!checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="text-sm font-medium text-slate-700">{label}</span>
    </label>
  );
}

function InlineCheckbox({ label, checked, onChange }) {
  return (
    <label className="flex items-center gap-2 text-sm text-slate-700">
      <input
        type="checkbox"
        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
        checked={!!checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

function ClinicalHistoryReading({ label, reading, unit = '' }) {
  const date = reading.date ? reading.date.slice(5, 7) + '/' + reading.date.slice(8, 10) + '/' + reading.date.slice(0, 4) : 'Date not recorded';
  return <div className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
    <p><span className="font-semibold">{label}: </span>{reading.values.join(', ')}{unit ? ' ' + unit : ''}</p>
    <p className="mt-1 text-xs text-slate-500">{date}{reading.date && label === 'Previous A1C' && reading.dateSource === 'visit' ? ' · Visit date; collection date not recorded' : ''}</p>
  </div>;
}
