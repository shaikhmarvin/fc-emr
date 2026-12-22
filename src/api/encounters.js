import { getEncounterVisitTypeKey } from "../constants";
import { supabase } from "../lib/supabase";
import { preserveRegistrationProgress } from "../utils/encounterProgress.js";
import { encounterClinicEvent } from "../utils/clinicEvents.js";
import { fetchWomensHealthDaySettings } from "./womensHealthDaySettings";

const EMPTY_OPHTHO_NOTE = {
  hpi: "",
  ocularHistory: "",
  vaOd: "",
  vaOs: "",
  phOd: "",
  phOs: "",
  iopOd: "",
  iopOs: "",
  externalOd: "",
  externalOs: "",
  slitLampOd: "",
  slitLampOs: "",
  fundusOd: "",
  fundusOs: "",
  assessment: "",
  plan: "",
};

function mapEncounterRow(row) {
  const intake = row.intake_data || {};

  return {
    id: row.id,
    patientId: row.patient_id,
    specialtyTrackerId: intake.specialtyTrackerId || "",
    specialtyTrackerReason: intake.specialtyTrackerReason,
    clinicDate: row.clinic_date || "",
    createdAt: row.created_at || "",
    chiefComplaint: row.chief_complaint || "",
    status: mapDbStatusToUi(row.status),
    roomNumber: row.room || "",
    notes: row.notes || "",
    noteType: row.note_type || "medical",
    groupNote: row.group_note || "",
    undergradCompletedAt: row.undergrad_completed_at || null,
    leadershipIntakeCompletedAt:
  row.leadership_intake_completed_at || null,
    readyAt: row.ready_at || null,
    roomedAt: row.roomed_at || null,
    assignedAt: row.assigned_at || null,
    studentAssignedAt: row.student_assigned_at || null,
    upperLevelAssignedAt: row.upper_level_assigned_at || null,
    doneAt: row.done_at || null,
    visitCompletedAt: row.visit_completed_at || null,
    cancelledAt: row.cancelled_at || null,
    pharmacyPickedUpAt: row.pharmacy_picked_up_at || null,
    labType: row.lab_type || "",
    labStatus: row.lab_status || "none",
    labCollectedAt: row.lab_collected_at || null,
    labUnableAt: row.lab_unable_at || null,
    labNote: row.lab_note || "",

    dailyNumber: intake.dailyNumber ?? "",
    refillNumber: intake.refillNumber ?? "",
    newReturning: intake.newReturning ?? "Returning",
    visitLocation: intake.visitLocation ?? "In Clinic",
    transportation: intake.transportation ?? "",
    needsElevator: intake.needsElevator ?? false,
    spanishSpeaking: intake.spanishSpeaking ?? false,
    mammogramStatus: intake.mammogramStatus ?? "",
    papStatus: intake.papStatus ?? "",
    fluShot: intake.fluShot ?? "",
    colonoscopyStatus: intake.colonoscopyStatus ?? "",
    htn: intake.htn ?? false,
    dm: intake.dm ?? false,
    labsLast6Months: intake.labsLast6Months ?? "",
    nicotineUse: intake.nicotineUse ?? "",
    nicotineDetails: intake.nicotineDetails ?? "",
    substanceUseConcern: intake.substanceUseConcern ?? "",
    substanceUseTreatment: intake.substanceUseTreatment ?? "",
    substanceUseNotes: intake.substanceUseNotes ?? "",
    dermatology: intake.dermatology ?? "N/A",
    ophthalmology: intake.ophthalmology ?? "N/A",
    optometry: intake.optometry ?? "N/A",
    diabeticEyeExamPastYear: intake.diabeticEyeExamPastYear ?? "N/A",
    physicalTherapy: intake.physicalTherapy ?? "N/A",
    mentalHealthCombined: intake.mentalHealthCombined ?? "N/A",
    counseling: intake.counseling ?? "N/A",
    clinicEvent: encounterClinicEvent(row),
    womenHealthDay: intake.womenHealthDay ?? "N/A",
    anyMentalHealthPositive: intake.anyMentalHealthPositive ?? false,
    visitType: getEncounterVisitTypeKey(row),
    specialtyType: intake.specialtyType ?? "",
    refillMedicationRequest: intake.refillMedicationRequest ?? "",
    socialWorkSeen: intake.socialWorkSeen ?? false,
    socialWorkSeenAt: intake.socialWorkSeenAt ?? null,
    socialWorkSeenBy: intake.socialWorkSeenBy ?? null,

    leadershipIntakeComplete: row.leadership_intake_complete ?? false,

    pharmacyStatus: row.pharmacy_status || "",
    pharmacyReadyAt: row.pharmacy_ready_at || null,
    pharmacyReadyBy: row.pharmacy_ready_by || null,
    pharmacyNotifiedAt: row.pharmacy_notified_at || null,
    pharmacyNotifiedBy: row.pharmacy_notified_by || null,

    soapSubjective: row.hpi || "",
    soapObjective: row.objective || "",
    soapAssessment: row.assessment || "",
    soapPlan: row.plan || "",

    soapStatus: row.soap_status || "draft",
    soapStartedAt: row.soap_started_at || null,
    soapCompletedAt: row.soap_completed_at || null,
    soapAuthorId: row.soap_author_id || null,
    soapAuthorRole: row.soap_author_role || "",
    upperLevelSignedBy: row.upper_level_signed_by || null,
    upperLevelSignedAt: row.upper_level_signed_at || null,
      residentSignedBy: row.resident_signed_by || null,
      residentSignedAt: row.resident_signed_at || null,
    attendingSignedBy: row.attending_signed_by || null,
    attendingSignedAt: row.attending_signed_at || null,
    attendingSignatureData: row.attending_signature_data_url || "",
    disciplineNoteStatus: row.discipline_note_status || "draft",
    disciplineSignedBy: row.discipline_signed_by || null,
    disciplineSignedAt: row.discipline_signed_at || null,
    disciplineSignerName: row.discipline_signer_name || "",
    disciplineSignatureData: row.discipline_signature_data_url || "",
    workflowVersion: Number(row.workflow_version || 0),
    skipUpperLevel: row.skip_upper_level ?? false,
    skipUpperLevelBy: row.skip_upper_level_by || null,
    skipUpperLevelAt: row.skip_upper_level_at || null,

    vitalsHistory: row.vitals || [],
    inHouseLabs: row.in_house_labs || {},
    importedSendOutLabs: row.imported_send_out_labs || [],

    ophthalmologyNote: {
      ...EMPTY_OPHTHO_NOTE,
      ...(row.ophthalmology_note || {}),
    },
  };
}

export async function fetchEncounters() {
  const { data, error } = await supabase
    .from("encounters")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw error;

  return data ?? [];
}

// Dedicated display boards only need clinic-flow fields. Keeping chart notes,
// signatures, vitals, and lab payloads out of this query substantially reduces
// transfer and database work without changing the full chart query above.
export async function fetchClinicFlowEncounters() {
  const { data, error } = await supabase
    .from("encounters")
    .select(`
      id, patient_id, clinic_date, created_at, status,
      undergrad_completed_at, leadership_intake_completed_at, ready_at,
      roomed_at, assigned_at, student_assigned_at,
      upper_level_assigned_at, done_at, cancelled_at,
      pharmacy_picked_up_at, visit_completed_at, presentation_completed_at, soap_status,
      assigned_student, assigned_upper_level, room, notes,
      chief_complaint, intake_data, leadership_intake_complete,
      pharmacy_status, pharmacy_ready_at, pharmacy_ready_by,
      pharmacy_notified_at, pharmacy_notified_by
    `)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data ?? [];
}

export async function completePhysicalTherapyNoteInSupabase(encounterId) {
  const { data, error } = await supabase.rpc("complete_physical_therapy_note", {
    target_encounter_id: encounterId,
  });

  if (error) throw error;
  return mapEncounterRow(data);
}

export async function deletePhysicalTherapyNoteInSupabase(encounterId) {
  const { data, error } = await supabase.rpc("delete_physical_therapy_note", {
    target_encounter_id: encounterId,
  });

  if (error) throw error;
  return data === true;
}

function buildIntakeData(encounter) {
  return {
    dailyNumber: encounter.dailyNumber ?? "",
    refillNumber: encounter.refillNumber ?? "",
    newReturning: encounter.newReturning ?? "Returning",
    visitLocation: encounter.visitLocation ?? "In Clinic",
    transportation: encounter.transportation ?? "",
    needsElevator: encounter.needsElevator ?? false,
    spanishSpeaking: encounter.spanishSpeaking ?? false,
    mammogramStatus: encounter.mammogramStatus ?? encounter.mammogramPapSmear ?? "",
    papStatus: encounter.papStatus ?? "",
    fluShot: encounter.fluShot ?? "",
    colonoscopyStatus: encounter.colonoscopyStatus ?? "",
    htn: encounter.htn ?? false,
    dm: encounter.dm ?? false,
    labsLast6Months: encounter.labsLast6Months ?? "",
    nicotineUse: encounter.nicotineUse || "",
    nicotineDetails: encounter.nicotineDetails || "",
    substanceUseConcern: encounter.substanceUseConcern || "",
    substanceUseTreatment: encounter.substanceUseTreatment || "",
    substanceUseNotes: encounter.substanceUseNotes || "",
    dermatology: encounter.dermatology ?? "N/A",
    ophthalmology: encounter.ophthalmology ?? "N/A",
    optometry: encounter.optometry ?? "N/A",
    diabeticEyeExamPastYear: encounter.diabeticEyeExamPastYear ?? "N/A",
    physicalTherapy: encounter.physicalTherapy ?? "N/A",
    mentalHealthCombined: encounter.mentalHealthCombined ?? "N/A",
    counseling: encounter.counseling ?? "N/A",
    clinicEvent: encounterClinicEvent(encounter),
    womenHealthDay: encounter.womenHealthDay ?? "N/A",
    anyMentalHealthPositive: encounter.anyMentalHealthPositive ?? false,
    visitType: encounter.visitType ?? "general",
    specialtyType: encounter.specialtyType ?? "",
    refillMedicationRequest: encounter.refillMedicationRequest ?? "",
    socialWorkSeen: encounter.socialWorkSeen ?? false,
    socialWorkSeenAt: encounter.socialWorkSeenAt ?? null,
    socialWorkSeenBy: encounter.socialWorkSeenBy ?? null,
    dualVisit: encounter.dualVisit ?? false,
  };
}

export async function createEncounterInSupabase(patientId, encounter) {
  // Every creation path must persist event identity, including leadership intake
  // and visits started from a chart. Do not depend on an individual caller.
  let clinicEvent = encounterClinicEvent(encounter);
  if (!clinicEvent) {
    const settings = await fetchWomensHealthDaySettings();
    clinicEvent = encounterClinicEvent(encounter, settings.eventDate);
  }
  const row = {
    patient_id: patientId,
    clinic_date: encounter.clinicDate,
    chief_complaint: encounter.chiefComplaint || "",
    status: mapUiStatusToDb(encounter.status || "Waiting"),
    room: encounter.roomNumber || "",
    notes: encounter.notes || "",
    note_type: encounter.noteType || (encounter.specialtyType === "ophthalmology" ? "ophthalmology" : "medical"),
    group_note: encounter.groupNote || "",
    intake_data: buildIntakeData({ ...encounter, clinicEvent }),
    leadership_intake_complete: encounter.leadershipIntakeComplete ?? false,
    hpi: encounter.soapSubjective || "",
    objective: encounter.soapObjective || "",
    assessment: encounter.soapAssessment || "",
    plan: encounter.soapPlan || "",
    soap_status: encounter.soapStatus || "draft",
    pharmacy_status: encounter.pharmacyStatus || "",
    pharmacy_ready_at: encounter.pharmacyReadyAt || null,
    pharmacy_ready_by: encounter.pharmacyReadyBy || null,
    pharmacy_notified_at: encounter.pharmacyNotifiedAt || null,
    pharmacy_notified_by: encounter.pharmacyNotifiedBy || null,
    pharmacy_picked_up_at: encounter.pharmacyPickedUpAt || null,
    lab_type: encounter.labType || "",
    lab_status: encounter.labStatus || "none",
    lab_collected_at: encounter.labCollectedAt || null,
    lab_unable_at: encounter.labUnableAt || null,
    lab_note: encounter.labNote || "",
    ophthalmology_note: encounter.ophthalmologyNote || null,
    attending_signature_data_url: encounter.attendingSignatureData || null,
  };

  const { data, error } = await supabase
    .from("encounters")
    .insert([row])
    .select()
    .single();

  if (error) throw error;

  return data;
}

export async function assignNextRefillNumberInSupabase(encounterId, clinicDate) {
  const { data, error } = await supabase.rpc("assign_next_refill_number", {
    target_encounter_id: encounterId,
    target_clinic_date: clinicDate,
  });

  if (error) throw error;

  return data;
}

export async function updateEncounterInSupabase(encounterId, updates, conditions = {}) {
  if (["started", "undergrad_complete"].includes(updates.status)) {
    const { data: current, error } = await supabase.from("encounters")
      .select("status, leadership_intake_complete, leadership_intake_completed_at")
      .eq("id", encounterId).single();
    if (error) throw error;
    updates = preserveRegistrationProgress(updates, current);
  }
  const payload = {};

  if (updates.patientId !== undefined) {
    payload.patient_id = updates.patientId;
  }

  if (updates.chiefComplaint !== undefined) {
    payload.chief_complaint = updates.chiefComplaint;
  }

  if (updates.roomNumber !== undefined) {
    payload.room = updates.roomNumber || "";
  }

  if (updates.soapSubjective !== undefined) {
    payload.hpi = updates.soapSubjective;
  }

  if (updates.soapObjective !== undefined) {
    payload.objective = updates.soapObjective;
  }

  if (updates.soapAssessment !== undefined) {
    payload.assessment = updates.soapAssessment;
  }

  if (updates.soapPlan !== undefined) {
    payload.plan = updates.soapPlan;
  }

  if (updates.notes !== undefined) {
    payload.notes = updates.notes;
  }

  if (updates.noteType !== undefined) {
    payload.note_type = updates.noteType || "medical";
  }

  if (updates.groupNote !== undefined) {
    payload.group_note = updates.groupNote || "";
  }

  if (updates.undergradCompletedAt !== undefined) {
    payload.undergrad_completed_at = updates.undergradCompletedAt;
  }

  if (updates.leadershipIntakeComplete !== undefined) {
  payload.leadership_intake_complete = updates.leadershipIntakeComplete;

  if (
    updates.leadershipIntakeComplete === true &&
    updates.leadershipIntakeCompletedAt === undefined
  ) {
    payload.leadership_intake_completed_at =
      new Date().toISOString();
  }
}

  if (updates.vitalsHistory !== undefined) {
    payload.vitals = updates.vitalsHistory;
  }

  if (updates.inHouseLabs !== undefined) {
    payload.in_house_labs = updates.inHouseLabs;
  }

  if (updates.importedSendOutLabs !== undefined) {
    payload.imported_send_out_labs = updates.importedSendOutLabs;
  }

  if (updates.imported_send_out_labs !== undefined) {
    payload.imported_send_out_labs = updates.imported_send_out_labs;
  }

  if (updates.status !== undefined) {
    const nextStatus = mapUiStatusToDb(updates.status);
    payload.status = nextStatus;

    const now = new Date().toISOString();

    if (nextStatus === "undergrad_complete") {
      payload.undergrad_completed_at = updates.undergradCompletedAt ?? now;
    }

    if (nextStatus === "ready") {
      payload.ready_at = updates.readyAt ?? now;
    }

    if (nextStatus === "roomed") {
      payload.roomed_at = updates.roomedAt ?? now;
    }

    if (nextStatus === "done") {
      payload.done_at = updates.doneAt ?? now;
    }

    if (nextStatus === "cancelled") {
      payload.cancelled_at = updates.cancelledAt ?? now;
    }
  }

  if (updates.assignedStudent !== undefined) {
    payload.assigned_student = updates.assignedStudent;

    if (
      updates.assignedStudent &&
      !updates.assignedAt &&
      !updates.studentAssignedAt
    ) {
      payload.assigned_at = new Date().toISOString();
    }
  }

  if (updates.assignedUpperLevel !== undefined) {
    payload.assigned_upper_level = updates.assignedUpperLevel;
  }

  if (updates.soapStatus !== undefined) {
    payload.soap_status = updates.soapStatus;

    const now = new Date().toISOString();

    if (
      updates.soapStatus === "draft" &&
      updates.soapStartedAt === undefined
    ) {
      payload.soap_started_at = now;
    }

    if (
      ["awaiting_upper", "awaiting_attending", "signed", "completed"].includes(
        updates.soapStatus
      ) &&
      updates.soapCompletedAt === undefined
    ) {
      payload.soap_completed_at = now;
    }
  }

  if (updates.soapAuthorId !== undefined) {
    payload.soap_author_id = updates.soapAuthorId;
  }

  if (updates.soapAuthorRole !== undefined) {
    payload.soap_author_role = updates.soapAuthorRole;
  }

  if (updates.residentSignedBy !== undefined) payload.resident_signed_by = updates.residentSignedBy;
  if (updates.residentSignedAt !== undefined) payload.resident_signed_at = updates.residentSignedAt;

  if (updates.upperLevelSignedBy !== undefined) {
    payload.upper_level_signed_by = updates.upperLevelSignedBy;
  }

  if (updates.upperLevelSignedAt !== undefined) {
    payload.upper_level_signed_at = updates.upperLevelSignedAt;
  }

  if (updates.attendingSignedBy !== undefined) {
    payload.attending_signed_by = updates.attendingSignedBy;
  }

  if (updates.attendingSignedAt !== undefined) {
    payload.attending_signed_at = updates.attendingSignedAt;
  }

  if (updates.attendingSignatureData !== undefined) {
    payload.attending_signature_data_url = updates.attendingSignatureData || null;
  }

  if (updates.skipUpperLevel !== undefined) {
    payload.skip_upper_level = updates.skipUpperLevel;
  }

  if (updates.skipUpperLevelBy !== undefined) {
    payload.skip_upper_level_by = updates.skipUpperLevelBy;
  }

  if (updates.skipUpperLevelAt !== undefined) {
    payload.skip_upper_level_at = updates.skipUpperLevelAt;
  }

  if (updates.pharmacyStatus !== undefined) {
    payload.pharmacy_status = updates.pharmacyStatus;

    if (
      updates.pharmacyStatus === "picked_up" &&
      updates.pharmacyPickedUpAt === undefined
    ) {
      payload.pharmacy_picked_up_at = new Date().toISOString();
    }
  }

  if (updates.pharmacyReadyAt !== undefined) {
    payload.pharmacy_ready_at = updates.pharmacyReadyAt;
  }

  if (updates.pharmacyReadyBy !== undefined) {
    payload.pharmacy_ready_by = updates.pharmacyReadyBy;
  }

  if (updates.pharmacyNotifiedAt !== undefined) {
    payload.pharmacy_notified_at = updates.pharmacyNotifiedAt;
  }

  if (updates.pharmacyNotifiedBy !== undefined) {
    payload.pharmacy_notified_by = updates.pharmacyNotifiedBy;
  }

  if (updates.pharmacyPickedUpAt !== undefined) {
    payload.pharmacy_picked_up_at = updates.pharmacyPickedUpAt;
  }

  if (updates.labType !== undefined) {
    payload.lab_type = updates.labType || "";
  }

  if (updates.labStatus !== undefined) {
    payload.lab_status = updates.labStatus || "none";
  }

  if (updates.labCollectedAt !== undefined) {
    payload.lab_collected_at = updates.labCollectedAt;
  }

  if (updates.labUnableAt !== undefined) {
    payload.lab_unable_at = updates.labUnableAt;
  }

  if (updates.labNote !== undefined) {
    payload.lab_note = updates.labNote || "";
  }

  if (updates.assignedAt !== undefined) {
    payload.assigned_at = updates.assignedAt;
  }

  if (updates.studentAssignedAt !== undefined) {
    payload.student_assigned_at = updates.studentAssignedAt;
  }

  if (updates.upperLevelAssignedAt !== undefined) {
    payload.upper_level_assigned_at = updates.upperLevelAssignedAt;
  }

  if (updates.visitCompletedAt !== undefined) {
    payload.visit_completed_at = updates.visitCompletedAt;
  }

  if (updates.ophthalmologyNote !== undefined) {
    payload.ophthalmology_note = updates.ophthalmologyNote;
  }

  const intakeFields = [
    "dailyNumber",
    "refillNumber",
    "newReturning",
    "visitLocation",
    "transportation",
    "needsElevator",
    "spanishSpeaking",
    "mammogramStatus",
    "papStatus",
    "fluShot",
    "colonoscopyStatus",
    "htn",
    "dm",
    "labsLast6Months",
    "nicotineUse",
    "nicotineDetails",
    "substanceUseConcern",
    "substanceUseTreatment",
    "substanceUseNotes",
    "dermatology",
    "ophthalmology",
    "optometry",
    "diabeticEyeExamPastYear",
    "physicalTherapy",
    "mentalHealthCombined",
    "counseling",
    "clinicEvent",
    "womenHealthDay",
    "anyMentalHealthPositive",
    "visitType",
    "specialtyType",
    "refillMedicationRequest",
    "socialWorkSeen",
    "socialWorkSeenAt",
    "socialWorkSeenBy",
    "dualVisit",
  ];

  const hasIntakeUpdates = intakeFields.some(
    (field) => updates[field] !== undefined
  );

  if (hasIntakeUpdates) {
    const { data: existingEncounter, error: existingError } = await supabase
      .from("encounters")
      .select("intake_data")
      .eq("id", encounterId)
      .maybeSingle();

    if (existingError) throw existingError;

    const currentIntake = existingEncounter?.intake_data || {};

    payload.intake_data = {
      ...currentIntake,
      dailyNumber: updates.dailyNumber ?? currentIntake.dailyNumber ?? "",
      refillNumber: updates.refillNumber ?? currentIntake.refillNumber ?? "",
      newReturning: updates.newReturning ?? currentIntake.newReturning ?? "Returning",
      visitLocation: updates.visitLocation ?? currentIntake.visitLocation ?? "In Clinic",
      transportation: updates.transportation ?? currentIntake.transportation ?? "",
      needsElevator: updates.needsElevator ?? currentIntake.needsElevator ?? false,
      spanishSpeaking: updates.spanishSpeaking ?? currentIntake.spanishSpeaking ?? false,
      mammogramStatus: updates.mammogramStatus ?? currentIntake.mammogramStatus ?? "",
      papStatus: updates.papStatus ?? currentIntake.papStatus ?? "",
      fluShot: updates.fluShot ?? currentIntake.fluShot ?? "",
      colonoscopyStatus: updates.colonoscopyStatus ?? currentIntake.colonoscopyStatus ?? "",
      htn: updates.htn ?? currentIntake.htn ?? false,
      dm: updates.dm ?? currentIntake.dm ?? false,
      labsLast6Months: updates.labsLast6Months ?? currentIntake.labsLast6Months ?? "",
      nicotineUse: updates.nicotineUse ?? currentIntake.nicotineUse ?? "",
      nicotineDetails: updates.nicotineDetails ?? currentIntake.nicotineDetails ?? "",
      substanceUseConcern:
        updates.substanceUseConcern ?? currentIntake.substanceUseConcern ?? "",
      substanceUseTreatment:
        updates.substanceUseTreatment ?? currentIntake.substanceUseTreatment ?? "",
      substanceUseNotes:
        updates.substanceUseNotes ?? currentIntake.substanceUseNotes ?? "",
      dermatology: updates.dermatology ?? currentIntake.dermatology ?? "N/A",
      ophthalmology: updates.ophthalmology ?? currentIntake.ophthalmology ?? "N/A",
      optometry: updates.optometry ?? currentIntake.optometry ?? "N/A",
      diabeticEyeExamPastYear:
        updates.diabeticEyeExamPastYear ??
        currentIntake.diabeticEyeExamPastYear ??
        "N/A",
      physicalTherapy:
        updates.physicalTherapy ?? currentIntake.physicalTherapy ?? "N/A",
      mentalHealthCombined:
        updates.mentalHealthCombined ?? currentIntake.mentalHealthCombined ?? "N/A",
      counseling: updates.counseling ?? currentIntake.counseling ?? "N/A",
      clinicEvent: updates.clinicEvent || encounterClinicEvent({ intake_data: currentIntake }),
      womenHealthDay: updates.womenHealthDay ?? currentIntake.womenHealthDay ?? "N/A",
      anyMentalHealthPositive:
        updates.anyMentalHealthPositive ??
        currentIntake.anyMentalHealthPositive ??
        false,
      visitType: updates.visitType ?? currentIntake.visitType ?? "general",
      specialtyType: updates.specialtyType ?? currentIntake.specialtyType ?? "",
      refillMedicationRequest:
        updates.refillMedicationRequest ?? currentIntake.refillMedicationRequest ?? "",
      socialWorkSeen:
        updates.socialWorkSeen ?? currentIntake.socialWorkSeen ?? false,
      socialWorkSeenAt:
        updates.socialWorkSeenAt ?? currentIntake.socialWorkSeenAt ?? null,
      socialWorkSeenBy:
        updates.socialWorkSeenBy ?? currentIntake.socialWorkSeenBy ?? null,
      dualVisit: updates.dualVisit ?? currentIntake.dualVisit ?? false,
    };
  }

  if (Object.keys(payload).length === 0) {
    throw new Error("No encounter fields were provided for update.");
  }
  let query = supabase
    .from("encounters")
    .update(payload)
    .eq("id", encounterId);

  if (conditions.expectedWorkflowVersion !== undefined) {
    query = query.eq("workflow_version", conditions.expectedWorkflowVersion);
  }

  if (conditions.expectedSoapStatus !== undefined) {
    query = query.eq("soap_status", conditions.expectedSoapStatus);
  }

  if (conditions.expectedMedicalSoap) {
    const soapColumns = {
      hpi: "soapSubjective",
      objective: "soapObjective",
      assessment: "soapAssessment",
      plan: "soapPlan",
      notes: "notes",
    };
    for (const [column, field] of Object.entries(soapColumns)) {
      const savedValue = conditions.expectedMedicalSoap[field];
      query = savedValue === ""
        ? query.or(`${column}.is.null,${column}.eq.""`)
        : query.eq(column, savedValue);
    }
  }

  const { data, error } = await query.select().maybeSingle();

  if (error) throw error;

  if (!data) {
    if (
      conditions.expectedWorkflowVersion !== undefined ||
      conditions.expectedSoapStatus !== undefined
    ) {
      const conflict = new Error(
        "This chart changed on another device. It has been refreshed; review the current status before trying again."
      );
      conflict.code = "WORKFLOW_CONFLICT";
      throw conflict;
    }

    throw new Error("The encounter could not be updated. Refresh the chart and try again.");
  }

  return data;
}

function mapUiStatusToDb(status) {
  switch (status) {
    case "started":
      return "started";
    case "undergrad_complete":
      return "undergrad_complete";
    case "ready":
      return "ready";
    case "roomed":
    case "Assigned":
      return "roomed";
    case "in_visit":
    case "In Visit":
      return "in_visit";
    case "done":
    case "Completed":
      return "done";
    case "cancelled":
    case "Cancelled":
      return "cancelled";
    case "waiting":
    case "Waiting":
      return "started";
    default:
      return "started";
  }
}

function mapDbStatusToUi(status) {
  switch (status) {
    case "started":
      return "started";
    case "undergrad_complete":
      return "undergrad_complete";
    case "ready":
      return "ready";
    case "roomed":
      return "roomed";
    case "in_visit":
      return "in_visit";
    case "done":
      return "done";
    case "cancelled":
      return "cancelled";
    default:
      return "started";
  }
}

export async function fetchMedications(patientIds = null) {
  if (Array.isArray(patientIds) && patientIds.length === 0) {
    return [];
  }

  let query = supabase
    .from("medications")
    .select("id, patient_id, encounter_id, name, dosage, frequency, route, dispense_amount, refill_count, instructions, medication_started_at, is_active, created_at")
    .order("created_at", { ascending: false });

  if (Array.isArray(patientIds) && patientIds.length > 0) {
    query = query.in("patient_id", patientIds);
  }

  const { data, error } = await query;

  if (error) throw error;

  return data ?? [];
}

export async function createMedicationInSupabase(patientId, medication, encounterId = null) {
  const row = {
    patient_id: patientId,
    encounter_id: encounterId,
    last_updated_encounter_id: encounterId,
    name: medication.name || "",
    dosage: medication.dosage || "",
    frequency: medication.frequency || "",
    route: medication.route || "",
    dispense_amount:
      medication.dispenseAmount === "" || medication.dispenseAmount === null
        ? null
        : Number(medication.dispenseAmount),
    refill_count:
      medication.refillCount === "" || medication.refillCount === null
        ? null
        : Number(medication.refillCount),
    instructions: medication.instructions || "",
    medication_started_at:
      medication.medicationStartedAt ||
      medication.startedDate ||
      null,
    is_active: medication.isActive ?? true,
  };

  const { data, error } = await supabase
    .from("medications")
    .insert([row])
    .select()
    .single();

  if (error) throw error;
  return data;
}
export async function updateMedicationInSupabase(medicationId, updates) {
  const payload = {};

  if (updates.name !== undefined) payload.name = updates.name;
  if (updates.dosage !== undefined) payload.dosage = updates.dosage;
  if (updates.frequency !== undefined) payload.frequency = updates.frequency;
  if (updates.route !== undefined) payload.route = updates.route;
  if (updates.dispenseAmount !== undefined) {
    payload.dispense_amount =
      updates.dispenseAmount === "" || updates.dispenseAmount === null
        ? null
        : Number(updates.dispenseAmount);
  }
  if (updates.refillCount !== undefined) {
    payload.refill_count =
      updates.refillCount === "" || updates.refillCount === null
        ? null
        : Number(updates.refillCount);
  }
  if (updates.instructions !== undefined) payload.instructions = updates.instructions;

  if (
    updates.medicationStartedAt !== undefined ||
    updates.startedDate !== undefined ||
    updates.medication_started_at !== undefined
  ) {
    payload.medication_started_at =
      updates.medicationStartedAt ||
      updates.startedDate ||
      updates.medication_started_at ||
      null;
  }

  if (updates.isActive !== undefined) payload.is_active = updates.isActive;
  if (updates.lastUpdatedEncounterId !== undefined) {
    payload.last_updated_encounter_id = updates.lastUpdatedEncounterId;
  }

  const { data, error } = await supabase
    .from("medications")
    .update(payload)
    .eq("id", medicationId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteMedicationInSupabase(medicationId) {
  const { error } = await supabase
    .from("medications")
    .delete()
    .eq("id", medicationId);

  if (error) throw error;
}

export async function deleteEncounterInSupabase(encounterId) {
  const { error } = await supabase.rpc("delete_encounter_tree", {
    target_encounter_id: encounterId,
  });

  if (error) throw error;
}

export async function createRefillRequest(
  patientId,
  medicationId,
  userId,
  requestPayload = null
) {
  const { data, error } = await supabase
    .from("refill_requests")
    .insert([{
      patient_id: patientId,
      medication_id: medicationId,
      requested_by: userId,
      request_payload: requestPayload,
    }])
    .select()
    .single();

  if (error) throw error;
  return data;
}


export async function approveRefillRequestInSupabase(
  refillRequestId,
  approvedBy
) {
  const approvedAt = new Date().toISOString();

  const { data, error } = await supabase
    .from("refill_requests")
    .update({
      status: "approved",
      approved_by: approvedBy,
      approved_at: approvedAt,
    })
    .eq("id", refillRequestId)
    .select()
    .single();

  if (error) throw error;

  return data;
}

export async function deleteRefillRequestInSupabase(refillRequestId) {
  const { error } = await supabase
    .from("refill_requests")
    .delete()
    .eq("id", refillRequestId);

  if (error) throw error;
}

export async function deleteRefillRequestsForPatient(patientId) {
  const { error } = await supabase
    .from("refill_requests")
    .delete()
    .eq("patient_id", patientId);

  if (error) throw error;
}

export async function fetchRefillRequests() {
  const { data, error } = await supabase
    .from("refill_requests")
    .select("*")
    .order("requested_at", { ascending: false });

  if (error) throw error;

  return data ?? [];
}

export async function fetchEncountersByPatient(patientId) {
  const { data, error } = await supabase
    .from("encounters")
    .select("*")
    .eq("patient_id", patientId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data ?? [];
}
