
import { jsPDF } from "jspdf";
import JSZip from "jszip";
import { isOphthoEncounter } from "./ophthalmology.js";

// Leave room for binder holes along the left and top edges on every page.
const PDF_LEFT_MARGIN = 25.4;
const PDF_TOP_MARGIN = 22;
const PDF_RIGHT_MARGIN = 14;

function normalizeText(value) {
  if (value === null || value === undefined) return "—";
  const text = String(value).trim();
  return text ? text : "—";
}

function cleanFilePart(value) {
  return (
    String(value || "")
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "") || "Unknown"
  );
}

function formatDate(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toISOString().slice(0, 10);
}

function formatDisplayDate(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString();
}

function fullNameFromPatient(patient, getFullPatientName) {
  if (typeof getFullPatientName === "function") {
    const v = getFullPatientName(patient);
    if (v) return v;
  }
  const parts = [patient?.firstName, patient?.middleName, patient?.lastName]
    .map((v) => String(v || "").trim())
    .filter(Boolean);
  return parts.join(" ") || patient?.name || "Unknown Patient";
}

function condensedMedicationList(medications) {
  if (!Array.isArray(medications) || medications.length === 0) {
    return "No medications on file";
  }
  return medications
    .map((med) => {
      const parts = [med?.name, med?.dosage, med?.frequency, med?.route]
        .map((v) => String(v || "").trim())
        .filter(Boolean);
      return parts.join(" • ") || "Unnamed medication";
    })
    .join("  |  ");
}

function condensedAllergyList(allergies) {
  if (!Array.isArray(allergies) || allergies.length === 0) {
    return "No allergies on file";
  }
  return allergies
    .map((allergy) => {
      const parts = [allergy?.name || allergy?.allergen, allergy?.reaction]
        .map((v) => String(v || "").trim())
        .filter(Boolean);
      return parts.join(" — ") || "Unnamed allergy";
    })
    .join("  |  ");
}

function latestVitalsSummary(encounter) {
  const vitalsHistory = Array.isArray(encounter?.vitalsHistory)
    ? encounter.vitalsHistory
    : [];
  const latest = vitalsHistory[0] || vitalsHistory[vitalsHistory.length - 1] || null;
  if (!latest) return "No vitals on file";

  const fields = [
    latest.bp && `BP ${latest.bp}`,
    latest.hr && `HR ${latest.hr}`,
    latest.temp && `Temp ${latest.temp}`,
    latest.rr && `RR ${latest.rr}`,
    latest.spo2 && `SpO2 ${latest.spo2}`,
    latest.weight && `Wt ${latest.weight}`,
    latest.height && `Ht ${latest.height}`,
    latest.bmi && `BMI ${latest.bmi}`,
    latest.pain && `Pain ${latest.pain}`,
  ].filter(Boolean);

  return fields.length ? fields.join(" | ") : "No vitals on file";
}

function getEncounterNarrative(encounter) {
  return {
    chiefComplaint: normalizeText(encounter?.chiefComplaint),
    subjective: normalizeText(encounter?.soapSubjective),
    objective: normalizeText(encounter?.soapObjective),
    assessment: normalizeText(encounter?.soapAssessment),
    plan: normalizeText(encounter?.soapPlan),
  };
}

const IN_HOUSE_LAB_EXPORT_CONFIG = [
  { section: "iSTAT", sectionKey: "istat", fieldKey: "na", label: "Na", reference: "138-146 mEq/L", type: "numeric", low: 138, high: 146 },
  { section: "iSTAT", sectionKey: "istat", fieldKey: "k", label: "K", reference: "3.5-4.9 mEq/L", type: "numeric", low: 3.5, high: 4.9 },
  { section: "iSTAT", sectionKey: "istat", fieldKey: "cl", label: "Cl", reference: "98-109 mEq/L", type: "numeric", low: 98, high: 109 },
  { section: "iSTAT", sectionKey: "istat", fieldKey: "iCa", label: "iCa", reference: "1.2-1.32 mEq/L", type: "numeric", low: 1.2, high: 1.32 },
  { section: "iSTAT", sectionKey: "istat", fieldKey: "glucose", label: "Glucose", reference: "Fast: 70-110 | 2-h post: <120", type: "numeric", low: 70, high: 110 },
  { section: "iSTAT", sectionKey: "istat", fieldKey: "tco2", label: "TCO2", reference: "", type: "text" },
  { section: "iSTAT", sectionKey: "istat", fieldKey: "bun", label: "BUN", reference: "8-26 mg/dL", type: "numeric", low: 8, high: 26 },
  { section: "iSTAT", sectionKey: "istat", fieldKey: "creatinine", label: "Creatinine", reference: "0.6-1.3 mg/dL", type: "numeric", low: 0.6, high: 1.3 },
  { section: "iSTAT", sectionKey: "istat", fieldKey: "hct", label: "HCT", reference: "M: 41-53% | F: 36-46%", type: "text" },
  { section: "iSTAT", sectionKey: "istat", fieldKey: "hgb", label: "Hgb", reference: "M: >14 mg/dL | F: >12 mg/dL", type: "text" },
  { section: "iSTAT", sectionKey: "istat", fieldKey: "anGap", label: "AnGap", reference: "", type: "text" },

  { section: "Core", sectionKey: "core", fieldKey: "bloodGlucose", label: "Blood Glucose", reference: "", type: "text" },
  { section: "Core", sectionKey: "core", fieldKey: "a1c", label: "HbA1C", reference: "<5.7%", type: "numeric", high: 5.7 },
  { section: "Core", sectionKey: "core", fieldKey: "hiv", label: "HIV", reference: "", type: "categorical" },

  { section: "Microalbumin / Creatinine", sectionKey: "microalbumin", fieldKey: "albumin", label: "Albumin", reference: "", type: "text" },
  { section: "Microalbumin / Creatinine", sectionKey: "microalbumin", fieldKey: "creatinine", label: "Creatinine", reference: "", type: "text" },
  { section: "Microalbumin / Creatinine", sectionKey: "microalbumin", fieldKey: "acRatio", label: "A/C Ratio", reference: "", type: "text" },

  { section: "Lipids", sectionKey: "lipids", fieldKey: "hdl", label: "HDL", reference: "N: >40", type: "numeric", low: 40, high: null, invert: true },
  { section: "Lipids", sectionKey: "lipids", fieldKey: "triglycerides", label: "Triglycerides", reference: "N: <150", type: "numeric", low: null, high: 150 },
  { section: "Lipids", sectionKey: "lipids", fieldKey: "ldl", label: "LDL", reference: "N: <130", type: "numeric", low: null, high: 130 },
  { section: "Lipids", sectionKey: "lipids", fieldKey: "tcHdl", label: "TC/HDL", reference: "", type: "text" },
  { section: "Lipids", sectionKey: "lipids", fieldKey: "totalCholesterol", label: "Total Cholesterol", reference: "N: <200", type: "numeric", low: null, high: 200 },

  { section: "Antigen Testing", sectionKey: "rapid", fieldKey: "flu", label: "Flu", reference: "", type: "categorical" },
  { section: "Antigen Testing", sectionKey: "rapid", fieldKey: "strep", label: "Strep", reference: "", type: "categorical" },
  { section: "Antigen Testing", sectionKey: "rapid", fieldKey: "guaiac", label: "Guaiac", reference: "", type: "categorical" },
  { section: "Antigen Testing", sectionKey: "rapid", fieldKey: "hcg", label: "HCG", reference: "", type: "categorical" },
  { section: "Antigen Testing", sectionKey: "rapid", fieldKey: "mono", label: "Mono", reference: "", type: "categorical" },
];

function normalizeInHouseLabValue(result) {
  if (result && typeof result === "object" && !Array.isArray(result)) {
    return {
      value: result.value ?? "",
      flag: result.flag ?? "",
      referenceRange: result.referenceRange || result.reference || result.range || "",
    };
  }

  return {
    value: result ?? "",
    flag: "",
    referenceRange: "",
  };
}

function normalizeCategoricalLabValue(value) {
  const text = String(value || "").trim().toLowerCase();
  if (!text) return "";
  if (["positive", "+", "pos", "reactive", "detected"].includes(text)) return "Positive";
  if (["negative", "-", "neg", "non-reactive", "not detected"].includes(text)) return "Negative";
  if (text === "indeterminate") return "Indeterminate";
  return String(value).trim();
}

function automaticInHouseFlag(config, value, storedFlag = "") {
  if (storedFlag) return storedFlag;
  const raw = String(value ?? "").trim();
  if (!raw) return "";

  if (config.type === "categorical") {
    const normalized = normalizeCategoricalLabValue(raw);
    return normalized === "Positive" ? "H" : "";
  }

  const numeric = Number(raw);
  if (!Number.isFinite(numeric)) return "";

  if (config.invert) {
    if (config.low != null && numeric <= config.low) return "L";
    return "";
  }

  if (config.low != null && numeric < config.low) return "L";
  if (config.high != null && numeric >= config.high) return "H";
  return "";
}

function inHouseLabRows(encounter) {
  const labs = encounter?.inHouseLabs || {};
  const rows = [];

  IN_HOUSE_LAB_EXPORT_CONFIG.forEach((config) => {
    const section = labs?.[config.sectionKey];
    if (!section || typeof section !== "object") return;

    const entry = normalizeInHouseLabValue(section?.[config.fieldKey]);
    const rawValue = entry.value;
    if (rawValue === null || rawValue === undefined || String(rawValue).trim() === "") return;

    const displayValue =
      config.type === "categorical"
        ? normalizeCategoricalLabValue(rawValue)
        : normalizeText(rawValue);

    rows.push([
      config.label,
      displayValue,
      normalizeText(automaticInHouseFlag(config, rawValue, entry.flag)),
      normalizeText(config.fieldKey === "a1c" ? config.reference : entry.referenceRange || config.reference),
    ]);
  });

  return rows;
}

function inHouseNursingNotes(encounter) {
  const notes = encounter?.inHouseLabs?.nursingNotes;
  const text = String(notes || "").trim();
  return text || "";
}

function getDosesPerDay(frequency) {
  const freq = String(frequency || "").trim().toLowerCase();
  switch (freq) {
    case "daily":
    case "qd":
      return 1;
    case "bid":
    case "twice daily":
      return 2;
    case "tid":
    case "three times daily":
      return 3;
    case "qid":
    case "four times daily":
      return 4;
    case "weekly":
      return 1 / 7;
    default:
      return null;
  }
}

function getMedicationSupplyInfo(med) {
  const dispense = Number(med?.dispenseAmount ?? med?.dispense_amount);
  const dosesPerDay = getDosesPerDay(med?.frequency);
  const refillCount = Number(med?.refillCount ?? med?.refill_count);

  if (!dispense || !dosesPerDay || dosesPerDay <= 0) {
    return {
      daysUntilRefill: "",
      refillDueDate: "",
      totalDaysCovered: "",
      runoutDate: "",
    };
  }

  const daysUntilRefill = Math.floor(dispense / dosesPerDay);
  if (!daysUntilRefill || daysUntilRefill < 1) {
    return {
      daysUntilRefill: "",
      refillDueDate: "",
      totalDaysCovered: "",
      runoutDate: "",
    };
  }

  const safeRefills = Number.isFinite(refillCount) && refillCount >= 0 ? refillCount : 0;
  const totalDaysCovered = daysUntilRefill * (safeRefills + 1);

  const today = new Date();
  const refillDue = new Date();
  refillDue.setDate(today.getDate() + daysUntilRefill);

  const runout = new Date();
  runout.setDate(today.getDate() + totalDaysCovered);

  return {
    daysUntilRefill,
    refillDueDate: refillDue.toLocaleDateString(),
    totalDaysCovered,
    runoutDate: runout.toLocaleDateString(),
  };
}

function medicationOrigin(med, encounter) {
  const currentEncounterId = encounter?.id;
  const sourceEncounterId = med?.lastUpdatedEncounterId ?? med?.last_updated_encounter_id ?? med?.encounterId ?? med?.encounter_id;
  if (currentEncounterId && sourceEncounterId && String(currentEncounterId) === String(sourceEncounterId)) {
    return "This Encounter";
  }
  return sourceEncounterId ? "Previous Encounter" : "—";
}

function medicationAddedDate(med) {
  return formatDisplayDate(med?.createdAt || med?.created_at || med?.addedAt || med?.added_at);
}

function loadImageDimensions(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => resolve({ width: img.width, height: img.height, src });
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function addLogo(doc, logoSrc, margin) {
  const meta = await loadImageDimensions(logoSrc);
  if (!meta) return PDF_TOP_MARGIN + 8;

  const maxWidth = 74;
  const maxHeight = 18;
  const scale = Math.min(maxWidth / meta.width, maxHeight / meta.height);
  const width = meta.width * scale;
  const height = meta.height * scale;

  doc.addImage(meta.src, "PNG", margin, PDF_TOP_MARGIN, width, height, undefined, "FAST");
  return PDF_TOP_MARGIN + height + 4;
}

function ensurePageSpace(doc, y, needed, marginBottom = 15) {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (y + needed > pageHeight - marginBottom) {
    doc.addPage();
    return PDF_TOP_MARGIN;
  }
  return y;
}

function drawWrappedLine(doc, label, text, x, y, width, opts = {}) {
  const labelWidth = opts.labelWidth || 24;
  const fontSize = opts.fontSize || 10;
  const lineHeight = opts.lineHeight || 4.5;
  doc.setFontSize(fontSize);
  doc.setFont("helvetica", "bold");
  doc.text(label, x, y);
  doc.setFont("helvetica", "normal");
  const lines = doc.splitTextToSize(String(text || "—"), width - labelWidth);
  doc.text(lines, x + labelWidth, y);
  return y + Math.max(1, lines.length) * lineHeight;
}

function drawSection(doc, title, text, startY, opts = {}) {
  const margin = opts.margin || PDF_LEFT_MARGIN;
  const width = doc.internal.pageSize.getWidth() - margin - PDF_RIGHT_MARGIN;
  let y = ensurePageSpace(doc, startY, 18);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  doc.text(title, margin, y);
  y += 5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  const lines = doc.splitTextToSize(text, width);
  for (const line of lines) {
    if (y > doc.internal.pageSize.getHeight() - 15) {
      doc.addPage();
      y = PDF_TOP_MARGIN;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11.5);
      doc.text(`${title} (continued)`, margin, y);
      y += 6;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
    }
    doc.text(line, margin, y);
    y += 4.5;
  }
  return y + 3;
}

function drawGridTable(doc, title, headers, rows, startY, opts = {}) {
  const margin = opts.margin || PDF_LEFT_MARGIN;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const tableWidth = pageWidth - margin - PDF_RIGHT_MARGIN;
  const colWidths = opts.colWidths || headers.map(() => tableWidth / headers.length);
  const lineHeight = 4;
  const padding = 2;
  let y = startY;

  const drawHeader = () => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11.5);
    doc.text(title, margin, y);
    y += 4;

    const headerHeight = 8;
    let x = margin;
    doc.setFillColor(245, 247, 250);
    doc.rect(margin, y, tableWidth, headerHeight, "F");
    headers.forEach((header, idx) => {
      doc.rect(x, y, colWidths[idx], headerHeight);
      doc.text(String(header), x + padding, y + 5);
      x += colWidths[idx];
    });
    y += headerHeight;
  };

  drawHeader();

  rows.forEach((row) => {
    const wrappedCells = row.map((cell, idx) => doc.splitTextToSize(String(cell), colWidths[idx] - padding * 2));
    const rowLineCount = Math.max(...wrappedCells.map((lines) => Math.max(lines.length, 1)));
    const rowHeight = Math.max(8, rowLineCount * lineHeight + padding * 2);

    if (y + rowHeight > pageHeight - 15) {
      doc.addPage();
      y = PDF_TOP_MARGIN;
      drawHeader();
    }

    let x = margin;
    row.forEach((_, idx) => {
      doc.rect(x, y, colWidths[idx], rowHeight);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.text(wrappedCells[idx], x + padding, y + 5);
      x += colWidths[idx];
    });
    y += rowHeight;
  });

  return y + 4;
}

function drawMedicationReconciliationPage(doc, medications, encounter, patientName, startY, margin) {
  let y = startY;
  const width = doc.internal.pageSize.getWidth() - margin - PDF_RIGHT_MARGIN;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(`${patientName} — Medication Reconciliation`, margin, y + 2);
  y += 10;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  doc.text("Medication Reconciliation", margin, y);
  y += 6;

  if (!Array.isArray(medications) || medications.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text("No medications on file", margin, y);
    return y + 6;
  }

  medications.forEach((med) => {
    const supply = getMedicationSupplyInfo(med);
    const row1 = [
      normalizeText(med?.name),
      normalizeText(med?.dosage),
      normalizeText(med?.frequency),
      normalizeText(med?.route),
      med?.isActive === false ? "Inactive" : "Active",
    ].join(" — ");

    const detail1 = [
      `Disp: ${normalizeText(med?.dispenseAmount ?? med?.dispense_amount)}`,
      `Refills: ${normalizeText(med?.refillCount ?? med?.refill_count)}`,
      `Added: ${medicationAddedDate(med)}`,
      `Origin: ${medicationOrigin(med, encounter)}`,
    ].join(" | ");

    const detail2 = [
      `Days Until Refill: ${normalizeText(supply.daysUntilRefill)}`,
      `Refill Due: ${normalizeText(supply.refillDueDate)}`,
      `Total Coverage: ${normalizeText(supply.totalDaysCovered)}${supply.totalDaysCovered ? " days" : ""}`,
      `Runout: ${normalizeText(supply.runoutDate)}`,
    ].join(" | ");

    const instructionText = med?.instructions ? `Instructions: ${String(med.instructions).trim()}` : "";

    const estimateHeight = 8 +
      Math.max(1, doc.splitTextToSize(row1, width - 6).length) * 4.5 +
      Math.max(1, doc.splitTextToSize(detail1, width - 6).length) * 4 +
      Math.max(1, doc.splitTextToSize(detail2, width - 6).length) * 4 +
      (instructionText ? Math.max(1, doc.splitTextToSize(instructionText, width - 6).length) * 4 : 0) +
      8;

    y = ensurePageSpace(doc, y, estimateHeight);

    doc.setDrawColor(210, 214, 220);
    doc.setLineWidth(0.2);
    doc.roundedRect(margin, y, width, estimateHeight - 2, 2, 2);

    let innerY = y + 5;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    const row1Lines = doc.splitTextToSize(row1, width - 6);
    doc.text(row1Lines, margin + 3, innerY);
    innerY += row1Lines.length * 4.5 + 1;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.25);
    const detail1Lines = doc.splitTextToSize(detail1, width - 6);
    doc.text(detail1Lines, margin + 3, innerY);
    innerY += detail1Lines.length * 4 + 1;

    const detail2Lines = doc.splitTextToSize(detail2, width - 6);
    doc.text(detail2Lines, margin + 3, innerY);
    innerY += detail2Lines.length * 4 + 1;

    if (instructionText) {
      const instructionLines = doc.splitTextToSize(instructionText, width - 6);
      doc.text(instructionLines, margin + 3, innerY);
      innerY += instructionLines.length * 4;
    }

    y += estimateHeight + 2;
  });

  return y;
}

async function buildEncounterPdfDoc({
  patient,
  encounter,
  sortedMedications = [],
  logoSrc,
  getFullPatientName,
  soapAuthorName,
  upperLevelSignerName,
  attendingSignerName,
  attendingSignatureData,
  document,
}) {
  const doc = document || new jsPDF({ unit: "mm", format: "letter" });
  if (document) doc.addPage();
  const margin = PDF_LEFT_MARGIN;
  const contentWidth = doc.internal.pageSize.getWidth() - margin - PDF_RIGHT_MARGIN;
  const patientName = fullNameFromPatient(patient, getFullPatientName);
  const narrative = getEncounterNarrative(encounter);
  const isPhysicalTherapyNote = encounter?.noteType === "physical_therapy";
  const isSocialWorkNote = encounter?.noteType === "social_work";
  const isOphtho = isOphthoEncounter(encounter);
  const isPhysicalTherapySigned =
    isPhysicalTherapyNote && encounter?.disciplineNoteStatus === "completed";
  const isSocialWorkCompleted =
    isSocialWorkNote && encounter?.disciplineNoteStatus === "completed";
  const isSigned =
    encounter?.soapStatus === "signed" ||
    isPhysicalTherapySigned ||
    isSocialWorkCompleted;

  let y = await addLogo(doc, logoSrc, margin);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(patientName, margin, y + 2);
  y += 8;

  if (!isSigned && !(isOphtho && encounter?.soapStatus === "completed")) {
    doc.setTextColor(200, 0, 0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("UNSIGNED DRAFT – NOT YET SIGNED", margin, y);
    doc.setTextColor(0, 0, 0);
    y += 6;
  }

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(
    `DOB ${normalizeText(formatDate(patient?.dob))}   MRN ${normalizeText(patient?.mrn)}   Clinic Date ${normalizeText(formatDate(encounter?.clinicDate || encounter?.createdAt))}`,
    margin,
    y
  );
  y += 6;

  const isGroupNote = ["social_work", "physical_therapy"].includes(encounter?.noteType);
  if (isOphtho) {
    const note = encounter.ophthalmologyNote || {};
    y = drawSection(doc, "Ophthalmology Note", `Status: ${["completed", "signed"].includes(encounter.soapStatus) ? "Final" : "Draft"}`, y, { margin });
    y = drawSection(doc, "Chief Complaint & HPI", normalizeText(note.hpi || encounter.soapSubjective), y, { margin });
    if (Object.values(note).some(value => String(value || '').trim())) {
      y = drawSection(doc, "Medical / Ocular History", normalizeText(note.ocularHistory), y, { margin });
      for (const [label, od, os] of [["VA Distant", "vaOd", "vaOs"], ["PH", "phOd", "phOs"], ["IOP", "iopOd", "iopOs"], ["External", "externalOd", "externalOs"], ["Slit Lamp", "slitLampOd", "slitLampOs"], ["Dilated Fundus Exam", "fundusOd", "fundusOs"]]) {
        y = drawSection(doc, label, `OD: ${normalizeText(note[od])}\nOS: ${normalizeText(note[os])}`, y, { margin });
      }
    } else {
      y = drawSection(doc, "Examination & History", normalizeText(encounter.soapObjective), y, { margin });
    }
    y = drawSection(doc, "Assessment", normalizeText(note.assessment || encounter.soapAssessment), y, { margin });
    y = drawSection(doc, "Plan", normalizeText(note.plan || encounter.soapPlan), y, { margin });
    if (encounter.notes) y = drawSection(doc, "Additional Notes", encounter.notes, y, { margin });
  } else if (isGroupNote) {
    const noteLabel = encounter.noteType === "social_work" ? "Social Work Note" : "Physical Therapy Note";
    y = drawSection(doc, noteLabel, normalizeText(encounter?.groupNote), y, { margin });
  } else {
    y = drawWrappedLine(doc, "Medications", condensedMedicationList(sortedMedications), margin, y, contentWidth, { labelWidth: 24, fontSize: 10, lineHeight: 4.5 });
    y = drawWrappedLine(doc, "Allergies", condensedAllergyList(patient?.allergies || []), margin, y, contentWidth, { labelWidth: 24, fontSize: 10, lineHeight: 4.5 });
    y = drawWrappedLine(doc, "Vitals", latestVitalsSummary(encounter), margin, y, contentWidth, { labelWidth: 24, fontSize: 10, lineHeight: 4.5 });
    y += 2;

    y = drawSection(doc, "Chief Complaint", narrative.chiefComplaint, y, { margin });
    y = drawSection(doc, "Subjective", narrative.subjective, y, { margin });
    y = drawSection(doc, "Objective", narrative.objective, y, { margin });
    y = drawSection(doc, "Assessment", narrative.assessment, y, { margin });
    y = drawSection(doc, "Plan", narrative.plan, y, { margin });
  }

  if (isOphtho) y = ensurePageSpace(doc, y, 20);
  const signaturesLine = isOphtho
    ? `Author: ${normalizeText(soapAuthorName)} | Signature: ____________________  Date: __________`
    : isPhysicalTherapyNote
    ? `Physical Therapist: ${normalizeText(encounter?.disciplineSignerName || soapAuthorName)} | Electronically signed: ${normalizeText(encounter?.disciplineSignedAt ? new Date(encounter.disciplineSignedAt).toLocaleString() : "Pending")}`
    : isSocialWorkNote
      ? `Completed: ${normalizeText(encounter?.disciplineSignedAt ? new Date(encounter.disciplineSignedAt).toLocaleString() : "Completed")}`
      : `Author: ${normalizeText(soapAuthorName)} | Upper Level: ${normalizeText(upperLevelSignerName || "Pending")} | Resident: ${normalizeText(encounter?.residentSignedBy ? (encounter.residentSignerName || "Signed") : "Pending")} | Attending: ${isSigned ? normalizeText(attendingSignerName) : "Pending"}`;
  y = drawWrappedLine(
    doc,
    isPhysicalTherapyNote ? "Electronic Signature" : (isSocialWorkNote ? "Note Status" : "Signatures"),
    signaturesLine,
    margin,
    y,
    contentWidth,
    { labelWidth: isPhysicalTherapyNote ? 34 : 20, fontSize: 10, lineHeight: 4.5 }
  );

  if (isPhysicalTherapySigned && encounter?.disciplineSignatureData) {
    try {
      if (y > 245) {
        doc.addPage();
        y = PDF_TOP_MARGIN;
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.text("Physical therapist drawn signature", margin, y + 4);
      doc.addImage(encounter.disciplineSignatureData, "PNG", margin, y + 7, 52, 20, undefined, "FAST");
      y += 30;
    } catch (error) {
      console.error("Unable to add Physical Therapy signature to PDF:", error);
    }
  }

  if (!isPhysicalTherapyNote && isSigned && attendingSignatureData) {
    try {
      if (y > 245) {
        doc.addPage();
        y = PDF_TOP_MARGIN;
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.text("Attending electronic signature", margin, y + 4);
      doc.addImage(attendingSignatureData, "PNG", margin, y + 7, 52, 20, undefined, "FAST");
      y += 30;
    } catch (error) {
      console.error("Unable to add attending signature to PDF:", error);
    }
  }

  const labRows = inHouseLabRows(encounter);
  const nursingNotes = inHouseNursingNotes(encounter);
  if (!isGroupNote && !isOphtho && (labRows.length || nursingNotes)) {
    doc.addPage();
    y = await addLogo(doc, logoSrc, margin);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text(`${patientName} — In-House Labs`, margin, y + 2);
    y += 8;

    if (labRows.length) {
      y = drawGridTable(doc, "In-House Labs", ["Test", "Value", "Flag", "Reference"], labRows, y, {
        margin,
        colWidths: [58, 28, 16, 84].map(width => width / 186 * contentWidth),
      });
    }

    if (nursingNotes) {
      y = drawSection(doc, "Nursing Notes", nursingNotes, y + 2, { margin });
    }
  }

  if (!isGroupNote && !isOphtho) {
    doc.addPage();
    y = await addLogo(doc, logoSrc, margin);
    drawMedicationReconciliationPage(doc, sortedMedications, encounter, patientName, y, margin);
  }

  return doc;
}

export async function downloadEncounterPdf(args) {
  const doc = await buildEncounterPdfDoc(args);
  const patientName = fullNameFromPatient(args.patient, args.getFullPatientName).split(/\s+/);
  const firstName = cleanFilePart(patientName.slice(0, -1).join("_") || patientName[0]);
  const lastName = cleanFilePart(patientName[patientName.length - 1]);
  const clinicDate = cleanFilePart(formatDate(args.encounter?.clinicDate || args.encounter?.createdAt));
  const recordType = args.encounter?.noteType === "social_work"
    ? "Social_Work"
    : args.encounter?.noteType === "physical_therapy"
      ? "Physical_Therapy"
      : isOphthoEncounter(args.encounter) ? "Ophthalmology" : "Medical";
  const filename = `${clinicDate}_${lastName}_${firstName}_${recordType}.pdf`;
  doc.save(filename);
}

export async function buildCompletedRecordsPdf({ rows, logoSrc, getFullPatientName }) {
  if (!rows?.length) throw new Error("There are no completed notes to export for this date.");
  let doc;
  for (const row of rows) {
    doc = await buildEncounterPdfDoc({
      ...row,
      sortedMedications: row.sortedMedications || row.medications || row.patient?.medications || [],
      logoSrc,
      getFullPatientName,
      document: doc,
    });
  }
  return doc;
}

export async function downloadCompletedRecordsPdf(args) {
  const doc = await buildCompletedRecordsPdf(args);
  doc.save(`completed_records_${cleanFilePart(args.clinicDate || 'all_dates')}.pdf`);
}

export async function printCompletedRecordsPdf(args) {
  const doc = await buildCompletedRecordsPdf(args);
  if (!args.printWindow || args.printWindow.closed) {
    throw new Error("The print window was closed. Click Print to try again.");
  }
  // Ask the PDF viewer to open its print dialog without saving a download.
  doc.autoPrint();
  const url = URL.createObjectURL(doc.output("blob"));
  args.printWindow.location.replace(url);
  // Keep the PDF available while its preview is open, then release it.
  const cleanup = setInterval(() => {
    if (args.printWindow.closed) {
      URL.revokeObjectURL(url);
      clearInterval(cleanup);
    }
  }, 1000);
}

export async function downloadSignedEncountersZip({ rows, logoSrc, getFullPatientName }) {
  const zip = new JSZip();

  for (const row of rows || []) {
    const patient = row?.patient || {};
    const encounter = row?.encounter || {};
    const sortedMedications = row?.sortedMedications || row?.medications || patient?.medications || [];
    const soapAuthorName = row?.soapAuthorName || row?.studentName || encounter?.soapAuthorName || "—";
    const upperLevelSignerName = row?.upperLevelSignerName || encounter?.upperLevelSignerName || "—";
    const attendingSignerName = row?.attendingSignerName || encounter?.attendingSignerName || "—";

    const attendingSignatureData = row?.attendingSignatureData || encounter?.attendingSignatureData || "";

    const doc = await buildEncounterPdfDoc({
      patient,
      encounter,
      sortedMedications,
      logoSrc,
      getFullPatientName,
      soapAuthorName,
      upperLevelSignerName,
      attendingSignerName,
      attendingSignatureData,
    });

    const patientName = fullNameFromPatient(patient, getFullPatientName).split(/\s+/);
    const firstName = cleanFilePart(patientName.slice(0, -1).join("_") || patientName[0]);
    const lastName = cleanFilePart(patientName[patientName.length - 1]);
    const clinicDate = cleanFilePart(formatDate(encounter?.clinicDate || encounter?.createdAt));
    const recordType = encounter?.noteType === "social_work"
      ? "Social_Work"
      : encounter?.noteType === "physical_therapy"
        ? "Physical_Therapy"
        : "Medical";
    const recordId = cleanFilePart(String(encounter?.id || "record").slice(-8));
    const filename = `${clinicDate}_${lastName}_${firstName}_${recordType}_${recordId}.pdf`;

    zip.file(filename, doc.output("arraybuffer"));
  }

  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `signed_records_${formatDate(new Date())}.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
