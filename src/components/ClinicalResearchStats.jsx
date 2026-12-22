import ResearchCalculations from "./ResearchCalculations.jsx";
import { useEffect, useRef, useState } from 'react';
import { buildClinicalResearchStats, filterClinicalPatients } from '../lib/clinicalResearchStats.js';
import ResearchDetailSort from './ResearchDetailSort.jsx';
import { sortResearchDetails } from '../lib/researchDetailSort.js';
const number = value => value === null ? '—' : value.toFixed(1);
export default function ClinicalResearchStats({ isActive = true, groups, patients = [], dateRange, onOpenPatientChart, onSaveHistoricalA1c }) {
  const [detail, setDetail] = useState(null);
  const inspect = (cohort, key, stats, filter = 'all') => setDetail({ cohortLabel: cohort.label, measure: key, title: cohort.label + ': ' + (key === 'a1c' ? 'A1C' : key === 'systolic' ? 'Systolic BP' : 'Diastolic BP'), stats, filter });
  const cohorts = buildClinicalResearchStats(groups, patients, dateRange);
  const currentDetail = detail && { ...detail, stats: cohorts.find(cohort => cohort.label === detail.cohortLabel)?.measures[detail.measure] || detail.stats };
  return <section className="mt-6 space-y-4" aria-label="BP and A1C research summaries">
    {detail && <OutcomeDetails isActive={isActive} detail={currentDetail} patients={patients} onOpenPatientChart={onOpenPatientChart} onSaveHistoricalA1c={onSaveHistoricalA1c} onClose={() => setDetail(null)} />}
    <div><h3 className="text-lg font-semibold text-slate-900">BP and A1C Outcomes</h3>
      <p className="mt-1 text-sm text-slate-600">Uses patients from the selected general-clinic visits and filters. A1C also includes results saved directly to their charts by collection date within the selected dates. BP includes patients with HTN; A1C includes patients with DM.</p></div>
    <ResearchCalculations section="clinical" />
    {cohorts.map(cohort => <div key={cohort.label} className="rounded-xl border border-slate-200 p-4">
      <h4 className="font-semibold text-slate-900">{cohort.label}</h4>
      <div className="mt-3 overflow-x-auto"><table className="research-table"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>
        {['Measure', 'Patients with data', 'Visits missing reading', 'Average without follow-up', 'Total clinic average', 'Follow-up latest value', 'Follow-up latest range', 'Patients with follow-up', 'Paired first → latest', 'Average change', 'Lower / same / higher', 'Average follow-up'].map(label => <th key={label} className="px-3 py-3">{label}</th>)}
      </tr></thead><tbody>{Object.entries(cohort.measures).map(([key, stats]) => {
        const label = key === 'a1c' ? 'A1C' : key === 'systolic' ? 'Systolic BP' : 'Diastolic BP';
        const link = (value, filter = 'available') => <button type="button" className="text-blue-700 hover:underline" onClick={() => inspect(cohort, key, stats, filter)}>{value}</button>;
        const unit = key === 'a1c' ? '%' : 'mmHg';
        const followup = stats.followupComparison.withFollowup;
        const withoutFollowup = stats.followupComparison.withoutFollowup;
        return <tr key={key} className="border-t border-slate-200">
          <td data-label="Measure" className="px-3 py-3 font-medium">{link(`${label} (${unit})`, 'all')}</td>
          <td data-label="Patients with data" className="px-3 py-3">{link(stats.available)} / {link(stats.total, 'all')}<span className="block text-xs text-slate-500">{link(`${stats.missing} with no readings`, 'noReadings')}</span></td>
          <td data-label="Visits missing reading" className="px-3 py-3">{link(`${stats.missingVisits} / ${stats.totalVisits} visits`, 'missing')}</td>
          <td data-label="Average without follow-up" className="px-3 py-3">{withoutFollowup.count ? link(number(withoutFollowup.mean), 'single') : '—'}<span className="block text-xs text-slate-500">{withoutFollowup.count} patients with one reading date</span></td>
          <td data-label="Total clinic average" className="px-3 py-3">{stats.available ? link(number(stats.mean), 'available') : '—'}<span className="block text-xs text-slate-500">{stats.available} patients · latest reading per patient</span></td>
          <td data-label="Follow-up latest value" className="px-3 py-3">{stats.paired ? link(number(followup.mean), 'paired') : '—'}<span className="block text-xs text-slate-500">{stats.paired > 1 ? `Average across ${stats.paired} patients` : stats.paired === 1 ? 'One patient with follow-up' : 'Needs two reading dates'}</span></td>
          <td data-label="Follow-up latest range" className="px-3 py-3">{stats.paired > 1 ? link(`${number(followup.min)} – ${number(followup.max)}`, 'paired') : '—'}</td>
          <td data-label="Patients with follow-up" className="px-3 py-3">{link(stats.paired, 'paired')}</td>
          <td data-label="Paired first → latest" className="px-3 py-3">{stats.paired ? link(`${number(stats.baseline)} → ${number(stats.followup)}`, 'paired') : '—'}</td>
          <td data-label="Average change" className="px-3 py-3">{stats.paired ? link(`${stats.change > 0 ? '+' : ''}${number(stats.change)}${key === 'a1c' ? ' percentage points' : ' mmHg'}`, 'paired') : 'Needs two reading dates'}</td>
          <td data-label="Lower / same / higher" className="px-3 py-3">{link(stats.lower, 'lower')} / {link(stats.unchanged, 'unchanged')} / {link(stats.higher, 'higher')}</td>
          <td data-label="Average follow-up" className="px-3 py-3">{stats.paired ? link(`${number(stats.followupDays)} days`, 'paired') : '—'}</td>
        </tr>;
      })}</tbody></table></div>

    </div>)}
    <p className="text-xs text-slate-500">Patients with one dated reading remain available in the patient list, but are excluded from follow-up averages, ranges, and changes. Each patient with follow-up contributes one latest dated value. Multiple distinct readings on the same day are averaged; identical values on that day count once. Changes compare each patient's first and latest dates within the filter, using only patients with at least two distinct dates. A1C uses collection date when available. Missing and nonnumeric values are excluded. Lower values describe observed change, not confirmed clinical improvement or an effect of clinic care. Retrospective entry and incomplete follow-up may affect these summaries.</p>
  </section>;
}

function OutcomeDetails({ isActive, detail, patients, onOpenPatientChart, onSaveHistoricalA1c, onClose }) {
  const dialogRef = useRef(null);
  const detailScrollRef = useRef(0);
  const [filter, setFilter] = useState(detail.filter);
  const [sort, setSort] = useState('newest');
  const [entry, setEntry] = useState(null);
  const [saving, setSaving] = useState(false);
  const dateInput = useRef(null);
  useEffect(() => { if (entry) dateInput.current?.focus(); }, [entry]);

  function addA1cButton(patient, name, date = '') {
    if (detail.measure !== 'a1c' || !patient || !onSaveHistoricalA1c) return null;
    return <button type="button" data-help="historical-a1c" disabled={saving}
      className="rounded-lg border border-teal-700 px-3 py-2 text-teal-800 disabled:opacity-50"
      onClick={() => setEntry({ patientId: patient.id, name, mrn: patient.mrn, date })}>
      Add A1c
    </button>;
  }
  useEffect(() => {
    if (!isActive) return;
    const previousFocus = document.activeElement;
    const dialog = dialogRef.current;
    dialog.showModal();
    dialog.querySelector(".research-dialog-body").scrollTop = detailScrollRef.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { detailScrollRef.current = dialog.querySelector(".research-dialog-body").scrollTop; dialog.close(); document.body.style.overflow = overflow; previousFocus?.focus(); };
  }, [isActive]);
  const visitMode = filter === "missing" || filter === "visits" || filter === "visitReadings";
  const visitRows = sortResearchDetails((detail.stats.visits || []).filter(visit => filter === "missing" ? visit.value === null : filter === "visitReadings" ? visit.value !== null : true), sort, visit => visit.date, visit => visit.patientName);
  const rows = sortResearchDetails(filterClinicalPatients(detail.stats.series, filter === "noReadings" ? "missing" : filter), sort,
    item => item.days.at(-1)?.date || item.rows.reduce((latest, row) => row.date > latest ? row.date : latest, ''),
    item => item.patientName || patients.find(patient => String(patient.id) === String(item.patientId))?.name || item.patientId);
  return <dialog ref={dialogRef} aria-labelledby="outcome-detail-title" className="research-dialog" onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="research-dialog-content">
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-4">
        <div><h2 id="outcome-detail-title" className="text-lg font-bold text-slate-900">{detail.title}</h2><p className="text-sm text-slate-500">{visitMode ? `${visitRows.length} of ${detail.stats.totalVisits} visits` : `${rows.length} of ${detail.stats.total} patients`}</p></div>
        <button type="button" onClick={onClose} className="rounded-lg bg-slate-100 px-3 py-2">Close</button>
      </div>
      <div className="px-4 pt-4"><ResearchDetailSort value={sort} onChange={setSort} /><p className="mt-2 text-xs text-slate-500">Visit lists show the date of each individual visit. Patient summaries use the latest reading or latest clinic visit.</p></div>
      <div className="p-4"><label className="text-sm font-semibold">Reading status <select className="ml-2 rounded-lg border p-2" value={filter} onChange={event => setFilter(event.target.value)}>
        {[['all', 'All patients'], ['missing', 'Visits missing reading'], ['visits', 'All visits'], ['visitReadings', 'Visits with reading'], ['noReadings', 'Patients with no readings'], ['available', 'With reading'], ['paired', 'With follow-up'], ['single', 'One dated reading; no follow-up'], ['noFollowup', 'Missing follow-up (fewer than 2 dates)'], ['lower', 'Lower'], ['unchanged', 'Same'], ['higher', 'Higher']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label><p className="mt-2 text-xs text-slate-500">Visits missing reading checks each general-clinic encounter separately. A reading from another visit does not fill the gap. A1C chart results match by collection date. Refill-only visits are excluded.</p></div>
      {entry && <HistoricalA1cForm key={entry.patientId + ':' + entry.date} entry={entry} dateInput={dateInput}
        saving={saving} setSaving={setSaving} onSave={onSaveHistoricalA1c} onClose={() => setEntry(null)} />}
      <div className="research-dialog-body">{visitMode ? <table className="research-table">
        <thead><tr>{['Patient', 'MRN', 'Visit date', 'Reading', 'Chart'].map(label => <th key={label} className="p-3">{label}</th>)}</tr></thead>
        <tbody>{visitRows.map(visit => {
          const patient = patients.find(candidate => String(candidate.id) === String(visit.patientId));
          return <tr key={visit.encounterId} className="border-t border-slate-200">
            <td data-label="Patient" className="p-3">{visit.patientName || patient?.name || visit.patientId}</td>
            <td data-label="MRN" className="p-3">{patient?.mrn || '—'}</td>
            <td data-label="Visit date" className="whitespace-nowrap p-3">{visit.date}</td>
            <td data-label="Reading" className="p-3">{visit.value === null ? 'Missing reading' : number(visit.value)}</td>
            <td data-label="Chart" className="space-x-2 p-3"><button type="button" disabled={!patient || !onOpenPatientChart} className="rounded-lg bg-blue-600 px-3 py-2 text-white disabled:opacity-50" onClick={() => onOpenPatientChart?.(patient.id, visit.encounterId)}>Open visit</button>{addA1cButton(patient, visit.patientName || patient?.name, visit.date)}</td>
          </tr>;
        })}{!visitRows.length && <tr><td colSpan={5} className="p-4 text-slate-500">No visits match this reading status.</td></tr>}</tbody>
      </table> : <table className="research-table">
        <thead><tr>{['Patient', 'MRN', 'Visit date', 'Reading status', 'First / only reading', 'Latest follow-up reading', 'Change', 'Chart'].map(label => <th key={label} className="p-3">{label}</th>)}</tr></thead>
        <tbody>{rows.map(item => {
          const patient = patients.find(candidate => String(candidate.id) === String(item.patientId));
          const first = item.days[0], latest = item.days.at(-1);
          const source = [...item.rows].sort((a, b) => b.date.localeCompare(a.date)).find(row => row.date === latest?.date) || [...item.rows].sort((a, b) => b.date.localeCompare(a.date))[0];
          const reading = value => value ? number(value.value) + ' on ' + value.date : 'Missing';
          return <tr key={item.patientId} className="border-t border-slate-200">
            <td data-label="Patient" className="p-3">{item.patientName || patient?.name || item.patientId}</td>
            <td data-label="MRN" className="p-3">{patient?.mrn || '—'}</td>
            <td data-label="Visit date" className="whitespace-nowrap p-3">{source?.date || "—"}</td>
            <td data-label="Reading status" className="p-3">{!first ? 'Missing reading' : item.days.length < 2 ? 'One dated reading' : 'With follow-up'}</td>
            <td data-label="First / only reading" className="p-3">{reading(first)}</td>
            <td data-label="Latest follow-up reading" className="p-3">{item.days.length >= 2 ? reading(latest) : '—'}</td>
            <td data-label="Change" className="p-3">{item.days.length >= 2 ? number(latest.value - first.value) : first ? 'Needs another dated reading' : '—'}</td>
            <td data-label="Chart" className="space-x-2 p-3"><button type="button" disabled={!patient || !onOpenPatientChart} className="rounded-lg bg-blue-600 px-3 py-2 text-white disabled:opacity-50" onClick={() => { onOpenPatientChart?.(patient.id, source?.encounter?.id); }}>Open visit</button>{addA1cButton(patient, item.patientName || patient?.name)}</td>
          </tr>;
        })}{!rows.length && <tr><td colSpan={8} className="p-4 text-slate-500">No patients match this reading status.</td></tr>}</tbody>
      </table>}</div>
    </div>
  </dialog>;
}

function HistoricalA1cForm({ entry, dateInput, saving, setSaving, onSave, onClose }) {
  const [date, setDate] = useState(entry.date);
  const [value, setValue] = useState('');
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setSaved('');
    setError('');
    try {
      await onSave(entry.patientId, date, value);
      setSaved(`Saved ${value}% for ${date}.`);
      setDate('');
      setValue('');
    } catch (failure) {
      setError(failure.message || 'Could not save the A1c. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return <form onSubmit={submit} className="border-y border-teal-200 bg-teal-50 px-4 py-3">
    <h3 className="text-sm font-semibold">Historical A1c for {entry.name}{entry.mrn && ` (MRN ${entry.mrn})`}</h3>
    <fieldset disabled={saving} className="mt-2 flex flex-wrap items-end gap-2">
      <label className="text-sm">Collection date
        <input ref={dateInput} required type="date" value={date} onChange={event => setDate(event.target.value)}
          className="block rounded-lg border border-slate-300 bg-white p-2" />
      </label>
      <label className="text-sm">A1c (%)
        <input required type="number" inputMode="decimal" step="any" max="100" value={value} onChange={event => setValue(event.target.value)}
          className="block w-24 rounded-lg border border-slate-300 bg-white p-2" />
      </label>
      <button type="submit" className="rounded-lg bg-teal-700 px-3 py-2 text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save A1c'}</button>
      <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-slate-700">Close entry</button>
    </fieldset>
    {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    {saved && <p role="status" className="mt-2 text-sm text-teal-800">{saved}</p>}
  </form>;
}
