import { findLabByKey } from './labCatalog.js';
import { validateLabDestination, patientLabSources } from './labSaveTarget.js';
import { trendNumber } from './labTrends.js';

export function paperChartA1cDraft(collectedDate, value) {
  const result = trendNumber(value);
  if (result === null || result <= 0 || result > 100) {
    throw new Error('Enter an A1c percentage greater than 0 and up to 100.');
  }
  return {
    key: 'a1c', collectedDate, value: String(result), units: findLabByKey('a1c').unit,
    source: 'Paper chart', referenceRange: '', flag: '',
  };
}

export function prepareHistoricalLab(draft, { today, actorId, id, enteredAt }) {
  const definition = findLabByKey(draft.key);
  if (!definition) throw new Error('Choose a lab test.');
  validateLabDestination([{ collectedDate: draft.collectedDate }]);
  if (draft.collectedDate > today) throw new Error('Collection date cannot be in the future.');
  const value = String(draft.value || '').trim();
  if (!value) throw new Error('Enter the lab result.');
  if (definition.resultType === 'numeric' && trendNumber(value) === null) throw new Error('Enter a numeric result for this test.');
  if (!draft.source.trim()) throw new Error('Enter the source of the historical result.');
  return {
    id, key: definition.key, displayName: definition.displayName, group: definition.group,
    value, units: draft.units.trim(), collectedDate: draft.collectedDate,
    referenceRangeText: draft.referenceRange.trim(), reportedFlag: draft.flag || '',
    sourceType: 'historical_manual', sourceFileName: draft.source.trim(),
    enteredBy: actorId, enteredAt,
  };
}

export function hasHistoricalLabDuplicate(patient, lab) {
  const percentage = lab.key === 'a1c' && lab.units === '%';
  if (percentage && patient.encounters?.some(encounter =>
    encounter.status !== 'cancelled' && encounter.clinic_date === lab.collectedDate &&
    trendNumber(encounter.in_house_labs?.core?.a1c) === trendNumber(lab.value))) return true;

  return patientLabSources(patient).some(({ labs }) => labs.some(existing => {
    if (existing.key !== lab.key || existing.collectedDate !== lab.collectedDate ||
      String(existing.units || existing.unit || '').trim() !== lab.units) return false;
    return percentage
      ? trendNumber(existing.value) === trendNumber(lab.value)
      : String(existing.value?.value ?? existing.value).trim() === lab.value;
  }));
}
