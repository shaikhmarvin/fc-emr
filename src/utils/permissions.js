export function canStartIntake(role) {
  return role === "leadership" || role === "undergraduate";
}

export function canManageRoomBoard(role) {
  return role === "leadership";
}

export function canEditFormulary(role) {
  return role === "leadership" || role === "pharmacy";
}

export function canUseLabQueue(role) {
  return role === "leadership" || role === "lab";
}

export function canPrescribe(role) {
  return (
    role === "student" ||
    role === "upper_level" ||
    role === "resident" ||
    role === "attending" ||
    role === "leadership"
  );
}

export function canChart(role) {
  return (
    role === "student" ||
    role === "upper_level" ||
    role === "resident" ||
    role === "attending" ||
    role === "leadership" ||
    role === "social_work" ||
    role === "physical_therapy" || role === "counseling"
  );
}

export function canRefill(role, profile) {
  return (
    role === "attending" ||
    role === "leadership" ||
    profile?.can_refill === true
  );
}

export function getRoleFromClassification(classification) {
  if (!classification) return null;

  const value = classification.toLowerCase();

  if (value === "ms1" || value === "ms2") return "student";
  if (value === "ms3" || value === "ms4") return "upper_level";

  return null;
}

export function isUndergraduate(role) {
  return role === "undergraduate";
}
