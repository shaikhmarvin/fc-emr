import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import AppSuggestions from "./AppSuggestions";
import ResearchView from "./ResearchView";

const PAGE_SIZE = 25;
const DATASETS = [
  { table: "patients", label: "Patients", columns: "id,name,mrn", order: "name" },
  { table: "encounters", label: "Visits and clinical notes", columns: "id,clinic_date,status,visit_type", order: "clinic_date", patient: true },
  { table: "social_work_notes", label: "Social Work notes", patient: true },
  { table: "allergies", label: "Allergies", patient: true },
  { table: "medications", label: "Medications", patient: true },
  { table: "refill_requests", label: "Refill requests", patient: true },
  { table: "formulary_items", label: "Formulary", order: "id" },
  { table: "program_entries", label: "Specialty programs", patient: true },
  { table: "pap_entries", label: "Patient Assistance Program", patient: true },
  { table: "lab_import_batches", label: "Lab import batches" },
  { table: "lab_import_packets", label: "Lab import packets" },
  { table: "lab_import_audit_items", label: "Lab import audit" },
  { table: "audit_log", label: "Clinic audit log" },
  { table: "clinic_staff_roster", label: "Clinic staff roster", key: "clinic_date" },
  { table: "clinic_board_messages", label: "Room board messages" },
  { table: "program_settings", label: "Specialty program settings", key: "program_type" },
  { table: "clinic_resource_settings", label: "Clinic resources", key: "resource_key" },
  { table: "clinic_charting_settings", label: "Charting settings" },
  { table: "womens_health_day_settings", label: "Women’s Health Day settings" },
];
const buttonClass = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 disabled:opacity-50";

function labelFor(key) {
  return key.replaceAll("_", " ").replace(/^./, character => character.toUpperCase());
}

function displayValue(value) {
  return typeof value === "object" ? JSON.stringify(value, null, 2) : String(value);
}

function ReadOnlyRecord({ table, recordKey = "id", id, onClose }) {
  const [result, setResult] = useState(null);

  useEffect(() => {
    let active = true;
    supabase.from(table).select("*").eq(recordKey, id).maybeSingle().then(response => {
      if (active) setResult(response);
    });
    return () => { active = false; };
  }, [table, recordKey, id]);

  return (
    <section className="space-y-3 rounded-xl border bg-white p-4">
      <button type="button" className={buttonClass} onClick={onClose}>Back</button>
      {!result && <p role="status">Loading record…</p>}
      {result && (result.error || !result.data) && <p role="alert">This record could not be opened.</p>}
      {result?.data && (
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {Object.entries(result.data).filter(([, value]) => value !== null && value !== "").map(([key, value]) => (
            <div key={key} className="min-w-0 border-t border-slate-100 py-2">
              <dt className="text-sm font-semibold text-slate-700">{labelFor(key)}</dt>
              <dd className="mt-1 whitespace-pre-wrap break-words text-sm">{displayValue(value)}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

function RecordsList({ dataset, search, patient, onOpen, onBrowsePatient }) {
  const [page, setPage] = useState(0);
  const [result, setResult] = useState(null);
  const current = result?.page === page ? result : null;

  useEffect(() => {
    let active = true;
    const key = dataset.key || "id";
    const order = dataset.order || key;
    let query = supabase.from(dataset.table).select(dataset.columns || "*")
      .order(order, { ascending: order === "name" });
    if (order !== key) query = query.order(key);
    query = query.range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    if (patient && dataset.patient) query = query.eq("patient_id", patient.id);
    if (search && dataset.table === "patients") {
      const field = /\d/.test(search) ? "mrn" : "name";
      query = query.ilike(field, `%${search.replace(/[\\%_]/g, "\\$&")}%`);
    }
    query.then(response => {
      if (active) setResult({ ...response, page });
    });
    return () => { active = false; };
  }, [dataset, search, patient, page]);

  if (!current) return <p role="status">Loading records…</p>;
  if (current.error) return <p role="alert">These records could not be loaded.</p>;
  if (!current.data.length) return <p>No records found.</p>;

  const columns = Object.keys(current.data[0])
    .filter(key => key !== "id" && current.data.some(row =>
      row[key] != null && typeof row[key] !== "object" && String(row[key]).length <= 120))
    .slice(0, 6);

  return (
    <>
      <div className="overflow-x-auto rounded-xl border bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-100">
            <tr>{columns.map(key => <th key={key} scope="col" className="p-3">{labelFor(key)}</th>)}
              <th scope="col" className="p-3">Record</th></tr>
          </thead>
          <tbody>
            {current.data.slice(0, PAGE_SIZE).map(row => (
              <tr key={String(row[dataset.key || "id"])} className="border-t">
                {columns.map(key => <td key={key} className="max-w-64 break-words p-3">{row[key] == null ? "—" : displayValue(row[key]).slice(0, 120)}</td>)}
                <td className="space-x-2 p-3">
                  <button type="button" className={buttonClass} onClick={() => onOpen(row[dataset.key || "id"])}>View details</button>
                  {dataset.table === "patients" && <button type="button" className={buttonClass}
                    onClick={() => onBrowsePatient(row)}>Browse patient records</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-3">
        <button type="button" className={buttonClass} disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
        <span className="text-sm">Page {page + 1}</span>
        <button type="button" className={buttonClass} disabled={current.data.length <= PAGE_SIZE}
          onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </>
  );
}

export default function FormerLeadershipWorkspace({ user, onSignOut, patients, programEntries, womensHealthEventDate }) {
  const [workspace, setWorkspace] = useState("records");
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [dataset, setDataset] = useState(DATASETS[0]);
  const [record, setRecord] = useState(null);
  const [patient, setPatient] = useState(null);
  const [search, setSearch] = useState("");

  const openVisit = (_patientId, encounterId) => {
    if (encounterId) setRecord({ table: "encounters", id: encounterId });
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="border-b bg-white px-4 py-4">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold">Former Leadership</h1>
            <p className="text-sm text-slate-600">Read-only access to clinic records</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={buttonClass} onClick={() => setSuggestionsOpen(true)}>App Suggestions</button>
            <button type="button" className={buttonClass} onClick={onSignOut}>Sign Out</button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl space-y-4 p-4">
        <nav aria-label="Read-only workspace" className="flex gap-2">
          {[["records", "Clinic Records"], ["research", "Clinic Tracker"]].map(([value, label]) => (
            <button type="button" key={value} className={buttonClass} aria-pressed={workspace === value}
              onClick={() => { setRecord(null); setWorkspace(value); }}>{label}</button>
          ))}
        </nav>
        {record && <ReadOnlyRecord key={`${record.table}:${record.id}`} {...record} onClose={() => setRecord(null)} />}
        <div hidden={Boolean(record) || workspace !== "research"}>
          <ResearchView isActive={workspace === "research" && !record} readOnly patients={patients}
            programEntries={programEntries} womensHealthEventDate={womensHealthEventDate} onOpenPatientChart={openVisit} />
        </div>
        <div hidden={Boolean(record) || workspace !== "records"} className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Record type
              <select className="rounded-lg border border-slate-300 bg-white px-3 py-2" value={dataset.table}
                onChange={event => {
                  const next = DATASETS.find(item => item.table === event.target.value);
                  setDataset(next);
                  if (!next.patient) setPatient(null);
                }}>
                {DATASETS.map(item => <option key={item.table} value={item.table}>{item.label}</option>)}
              </select>
            </label>
            {dataset.table === "patients" && <label className="flex flex-col gap-1 text-sm font-semibold">
              Search by name or MRN
              <input className="rounded-lg border border-slate-300 px-3 py-2" value={search}
                onChange={event => setSearch(event.target.value)} />
            </label>}
            {patient && <button type="button" className={buttonClass} onClick={() => setPatient(null)}>
              Clear patient filter ({patient.name || patient.mrn})
            </button>}
          </div>
          <RecordsList key={`${dataset.table}:${search}:${patient?.id || ""}`} dataset={dataset}
            search={search.trim()} patient={patient} onOpen={id => setRecord({ table: dataset.table, recordKey: dataset.key, id })}
            onBrowsePatient={row => { setPatient(row); setDataset(DATASETS[1]); }} />
        </div>
      </main>
      {suggestionsOpen && <AppSuggestions authorId={user.id} onClose={() => setSuggestionsOpen(false)} />}
    </div>
  );
}
