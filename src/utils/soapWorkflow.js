import { isOphthoEncounter } from "./ophthalmology.js";

function isMedicalSoapVisit(encounter) {
  return Boolean(encounter && !isOphthoEncounter(encounter) &&
    !encounter.cancelledAt && encounter.status !== "cancelled" &&
    !["social_work", "physical_therapy", "counseling"].includes(encounter.noteType));
}

export function canUpperLevelSignSoap(role, encounter) {
  if (!isMedicalSoapVisit(encounter)) return false;
  if (role === "resident") {
    return !encounter?.attendingSignedAt && !encounter?.residentSignedAt &&
      ["awaiting_upper", "awaiting_attending"].includes(encounter?.soapStatus) &&
      ["student", "upper_level", "leadership"].includes(encounter?.soapAuthorRole);
  }
  if (role !== "upper_level") return false;
  return encounter?.soapStatus === "awaiting_upper";
}

export function canSubmitSoapForUpperLevel(role, encounter) {
  if (!isMedicalSoapVisit(encounter)) return false;
  return (
    (role === "student" || role === "leadership") &&
    (encounter.soapStatus === "draft" || !encounter.soapStatus)
  );
}

export function canSubmitSoapForAttending(role, encounter) {
  if (!isMedicalSoapVisit(encounter)) return false;

  const isDraft = encounter.soapStatus === "draft" || !encounter.soapStatus;
  const skipUpperApproved = !!encounter.skipUpperLevel;

  return (
    (["upper_level", "resident"].includes(role) && isDraft) ||
    ((role === "student" || role === "leadership") && isDraft && skipUpperApproved)
  );
}

export function canAttendingSignSoap(role, encounter) {
  if (!isMedicalSoapVisit(encounter)) return false;

  if (role !== "attending" || !!encounter.attendingSignedAt) return false;

  return encounter.soapStatus === "awaiting_attending" ||
    ((!encounter.soapStatus || encounter.soapStatus === "draft") &&
      (!encounter.soapAuthorRole || encounter.soapAuthorRole === "attending"));
}

export function canUseAttendingPin(role, encounter) {
  if (!isMedicalSoapVisit(encounter)) return false;
  if (encounter.attendingSignedAt) return false;
  if (!["student", "upper_level", "resident", "leadership"].includes(role)) return false;
  return encounter.soapStatus === "awaiting_attending";
}
