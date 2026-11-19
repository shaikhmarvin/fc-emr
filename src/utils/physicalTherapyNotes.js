// PT encounters can use either the explicit note type or a legacy specialty alias.
export function getPhysicalTherapyNotes(patient) {
  return (patient?.encounters || []).filter((encounter) =>
    encounter.noteType === "physical_therapy" || (
      ["pt", "physical_therapy", "physical therapy"].includes(String(encounter.specialtyType || "").trim().toLowerCase()) &&
      (Boolean(encounter.groupNote?.trim()) || encounter.disciplineNoteStatus === "completed")
    )
  ).sort((a, b) => String(b.clinicDate || "").localeCompare(String(a.clinicDate || "")) ||
    String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
}
