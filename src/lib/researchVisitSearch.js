import { isGeneralClinicEncounter } from "../constants.js";
import { ageOnDate, normalizeDate } from "../researchAnalytics.js";
import { isWomensHealthEncounter, WOMENS_HEALTH_DAY } from "../utils/clinicEvents.js";
import { IN_HOUSE_LAB_CONFIG } from "./inHouseLabConfig.js";
import { findLabByAlias, findLabByKey, getPanelLabDefinitions } from "./labCatalog.js";
import { patientLabSources } from "./labSaveTarget.js";
import { labDateForTrend } from "./labTrends.js";

const normalizeText = value => String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const termsFor = query => query.split(",").map(normalizeText).filter(Boolean);
const matches = (text, terms) => terms.some(term => ` ${normalizeText(text)} `.includes(` ${term} `));
const visitDate = encounter => normalizeDate(encounter.clinicDate || encounter.clinic_date);

function hasResult(entry) {
  const value = entry && typeof entry === "object" ? entry.value : entry;
  return value != null && !/^(?:\s*|[-–—]+|n\/?a|pending|cancelled|canceled|not (?:done|performed|collected))$/i.test(String(value).trim());
}

export function searchResearchVisits(patients, { startDate, endDate, clinicEvent, eventDate, complaintQuery, labQuery, labPanel = "", socialWorkStatus = "" }) {
  const complaintTerms = termsFor(complaintQuery);
  const labTerms = termsFor(labQuery);
  const panel = labPanel ? getPanelLabDefinitions(labPanel) : [];
  const panelKeys = new Set(panel.map(test => test.key));
  const matchesLab = (definition, names) =>
    panelKeys.has(definition?.key) || names.some(name => matches(name, labTerms));
  const rows = [];
  for (const patient of patients) {
    if (patient.fired) continue;
    const visits = (patient.encounters || []).filter(encounter => encounter.status !== "cancelled");
    const eligible = visits.filter(encounter => {
      const date = visitDate(encounter);
      return (socialWorkStatus || isGeneralClinicEncounter(encounter)) && date &&
        (!startDate || date >= startDate) && (!endDate || date <= endDate) &&
        isWomensHealthEncounter(encounter, eventDate) === (clinicEvent === WOMENS_HEALTH_DAY);
    });
    if (!eligible.length) continue;

    const labMatches = new Map();
    if (labTerms.length || panelKeys.size) {
      const eligibleVisits = new Set(eligible);
      for (const { encounter, labs } of patientLabSources(patient)) {
        if (encounter.id != null && !eligibleVisits.has(encounter)) continue;
        for (const lab of labs) {
          if (!hasResult(lab.value)) continue;
          const name = lab.displayName || lab.normalizedName || lab.testName || lab.name || lab.key;
          const definition = findLabByKey(lab.key) || findLabByAlias(name);
          const names = [name, lab.key, definition?.displayName, ...(definition?.aliases || [])];
          if (!matchesLab(definition, names)) continue;
          const collected = labDateForTrend(lab, encounter);
          const date = normalizeDate(collected.value);
          const sameDayVisits = encounter.id == null && date ? visits.filter(visit => visitDate(visit) === date) : [];
          const sameDayTarget = sameDayVisits.length === 1 ||
            (panelKeys.size > 0 && sameDayVisits.every(visit => eligibleVisits.has(visit)));
          const target = encounter.id != null ? encounter : sameDayTarget ? sameDayVisits[0] : null;
          if (!eligibleVisits.has(target)) continue;
          const results = labMatches.get(target) || [];
          results.push({
            label: `${name} (${date || visitDate(target)}${collected.source === "visit" ? "; visit date" : ""})`,
            sameDay: collected.source === "collection" && date === visitDate(target),
          });
          labMatches.set(target, results);
        }
      }
    }

    const patientDays = new Map();
    for (const encounter of eligible) {
      const date = visitDate(encounter);
      const intake = encounter.intakeData || encounter.intake_data;
      const socialWorkSeenAt = encounter.socialWorkSeenAt || encounter.social_work_seen_at ||
        intake?.socialWorkSeenAt || intake?.social_work_seen_at;
      const validSeenTime = socialWorkSeenAt && Number.isFinite(Date.parse(socialWorkSeenAt));
      const socialWorkSeen = Boolean(validSeenTime) || [
        encounter.socialWorkSeen, encounter.social_work_seen, intake?.socialWorkSeen, intake?.social_work_seen,
      ].some(value => value === true || value === "true");
      if ((socialWorkStatus === "seen" && !socialWorkSeen) ||
          (socialWorkStatus === "unrecorded" && socialWorkSeen)) continue;
      const chiefComplaint = encounter.chiefComplaint || encounter.chief_complaint || "";
      const age = ageOnDate(patient.dob, date);
      const sex = String(patient.sex || "").trim().toLowerCase();
      const labs = labMatches.get(encounter) || [];
      for (const { label, path } of (labTerms.length || panelKeys.size ? IN_HOUSE_LAB_CONFIG : [])) {
        if (path.length < 2 || !matchesLab(findLabByAlias(label), [label])) continue;
        const value = path.reduce((data, key) => data?.[key], encounter.inHouseLabs || encounter.in_house_labs);
        if (hasResult(value)) labs.push({ label: `${label} (in-house)`, sameDay: true });
      }
      const row = {
        patientId: String(patient.id),
        patient: [patient.first_name || patient.firstName, patient.last_name || patient.lastName].filter(Boolean).join(" ") || patient.name || `Patient ${patient.id}`,
        encounterId: encounter.id,
        date,
        age: age !== null && age >= 0 ? age : null,
        sex: sex === "female" ? "Female" : sex === "male" ? "Male" : "Other / unrecorded",
        chiefComplaint,
        socialWorkSeen,
        socialWorkSeenAt: validSeenTime ? socialWorkSeenAt : null,
        complaintMatch: matches(chiefComplaint, complaintTerms),
        labs: [...new Set(labs.map(result => result.label))],
        sameDayLab: labs.some(result => result.sameDay),
      };
      if (!panelKeys.size) {
        rows.push(row);
        continue;
      }
      const day = patientDays.get(date);
      if (!day) {
        patientDays.set(date, { ...row, encounterIds: [row.encounterId] });
        continue;
      }
      day.encounterIds.push(row.encounterId);
      day.chiefComplaint = [...new Set([day.chiefComplaint, row.chiefComplaint].filter(Boolean))].join(" / ");
      day.complaintMatch ||= row.complaintMatch;
      day.socialWorkSeen ||= row.socialWorkSeen;
      day.socialWorkSeenAt ||= row.socialWorkSeenAt;
      day.labs = [...new Set([...day.labs, ...row.labs])];
      day.sameDayLab ||= row.sameDayLab;
    }
    rows.push(...patientDays.values());
  }
  return rows;
}
