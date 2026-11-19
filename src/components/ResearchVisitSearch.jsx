import { LAB_PANELS } from "../lib/labCatalog.js";
import { useMemo, useState } from "react";
import { percent } from "../researchAnalytics.js";
import { searchResearchVisits } from "../lib/researchVisitSearch.js";
import { WOMENS_HEALTH_DAY } from "../utils/clinicEvents.js";

const inputClass = "mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal";
const sexGroups = ["Female", "Male", "Other / unrecorded"];
const ageGroups = [
  ["Under 18", 0, 17],
  ["18–24", 18, 24],
  ["25–34", 25, 34],
  ["35–44", 35, 44],
  ["45–54", 45, 54],
  ["55–64", 55, 64],
  ["65+", 65, Infinity],
  ["Age unknown", null, null],
];
const outcomes = [
  ["Either match", row => row.complaintMatch || row.labs.length > 0],
  ["Chief complaint match", row => row.complaintMatch],
  ["Saved lab match", row => row.labs.length > 0],
  ["Same-day lab match", row => row.sameDayLab],
];

export default function ResearchVisitSearch({ patients, startDate, endDate, clinicEvent, eventDate, onInspect }) {
  const [complaintQuery, setComplaintQuery] = useState("");
  const [labQuery, setLabQuery] = useState("");
  const [labPanel, setLabPanel] = useState("");
  const [socialWorkStatus, setSocialWorkStatus] = useState("");
  const [minAge, setMinAge] = useState("");
  const [maxAge, setMaxAge] = useState("");
  const [outcome, setOutcome] = useState(outcomes[0][0]);
  const hasLabQuery = Boolean(labPanel) || /[a-z0-9]/i.test(labQuery);
  const hasTextOrLabQuery = hasLabQuery || /[a-z0-9]/i.test(complaintQuery);
  const hasQuery = hasTextOrLabQuery || Boolean(socialWorkStatus);
  const countUnit = labPanel ? "visit days" : "visits";
  const allRows = useMemo(() => hasQuery ? searchResearchVisits(patients, { startDate, endDate, clinicEvent, eventDate, complaintQuery, labQuery, labPanel, socialWorkStatus }) : [],
    [patients, startDate, endDate, clinicEvent, eventDate, complaintQuery, labQuery, labPanel, socialWorkStatus, hasQuery]);
  const firstAge = minAge === "" ? 0 : Number(minAge);
  const lastAge = maxAge === "" ? Infinity : Number(maxAge);
  const invalidAgeRange = !Number.isInteger(firstAge) || firstAge < 0 ||
    (maxAge !== "" && (!Number.isInteger(lastAge) || lastAge < firstAge));
  const rows = minAge === "" && maxAge === "" ? allRows : allRows.filter(
    row => row.age !== null && row.age >= firstAge && row.age <= lastAge
  );
  const outcomeMatches = outcomes.find(([label]) => label === outcome)[1];
  const matching = hasTextOrLabQuery ? rows.filter(row => row.complaintMatch || row.labs.length) : rows;
  const womensHealth = clinicEvent === WOMENS_HEALTH_DAY;
  const women = rows.filter(row => row.sex === "Female");
  const testedWomen = women.filter(row => row.sameDayLab);
  const uniquePatients = visits => new Set(visits.map(visit => visit.patientId)).size;

  function inspect(title, visits) {
    onInspect({
      title,
      visitSearch: true,
      showSocialWork: Boolean(socialWorkStatus),
      summary: `${visits.length} ${countUnit} · ${uniquePatients(visits)} unique patients`,
      rows: visits.map(row => ({
        ...row,
        value: row.chiefComplaint || "No complaint recorded",
        source: row.labs.join(", ") || "No matching lab result",
      })),
    });
  }

  function countLink(title, visits, label = visits.length) {
    return visits.length ? <button type="button" className="font-semibold text-blue-700 hover:underline" onClick={() => inspect(title, visits)}>{label}</button> : label;
  }

  function comparisonCounts(title, matches, eligible) {
    const patientMatches = uniquePatients(matches);
    const eligiblePatients = uniquePatients(eligible);
    return countLink(title, matches, <>
      <span className="block">{matches.length} / {eligible.length} {countUnit} ({percent(matches.length, eligible.length)})</span>
      <span className="block">{patientMatches} / {eligiblePatients} patients ({percent(patientMatches, eligiblePatients)})</span>
    </>);
  }

  return (
    <section aria-labelledby="research-visit-search-title" className="space-y-4">
      <h2 id="research-visit-search-title" className="text-lg font-semibold text-slate-900">Visit search</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm font-semibold text-slate-700">Chief complaint
          <input type="search" value={complaintQuery} onChange={event => setComplaintQuery(event.target.value)} placeholder="e.g. STI, STD, exposure" className={inputClass} />
        </label>
        <label className="text-sm font-semibold text-slate-700">Lab test name
          <input type="search" value={labQuery} onChange={event => setLabQuery(event.target.value)} placeholder="e.g. chlamydia, gonorrhea, HIV" className={inputClass} />
        </label>
        <label className="text-sm font-semibold text-slate-700">Lab group
          <select value={labPanel} onChange={event => setLabPanel(event.target.value)} className={inputClass}>
            <option value="">No lab group selected</option>
            {Object.keys(LAB_PANELS).map(panel => <option key={panel} value={panel}>{panel === "STD Panel" ? "STI panel" : panel}</option>)}
          </select>
        </label>
      </div>
      <label className="block max-w-xs text-sm font-semibold text-slate-700">Social work
        <select value={socialWorkStatus} onChange={event => setSocialWorkStatus(event.target.value)} className={inputClass}>
          <option value="">Any status</option>
          <option value="seen">Seen by social work</option>
          <option value="unrecorded">No social work visit recorded</option>
        </select>
      </label>
      {socialWorkStatus && <p className="text-sm text-slate-600">Use From and Through to filter clinic visit dates. Social work status is based on the recorded visit flag or timestamp. This filter includes all non-cancelled visit types.</p>}
      {labPanel && <p className="text-sm text-slate-600">
        Grouped rates count each patient once per visit date. Any saved result for a test in the selected group counts as a match. Individual lab search terms can add tests to the search.
      </p>}
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-slate-600">Separate terms with commas. A patient can match through the complaint, a lab name, or a lab group.</p>
        <button type="button" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700" onClick={() => {
          setComplaintQuery("STI, STIs, STD, STDs, sexually transmitted, chlamydia, gonorrhea, syphilis, trichomonas, HIV");
          setLabQuery("");
          setLabPanel("STD Panel");
        }}>Load STI search terms</button>
      </div>
      {hasQuery && <>
        <fieldset className="flex flex-wrap gap-3">
          <legend className="mb-1 text-sm font-semibold text-slate-700">Filter by age at visit</legend>
          <label className="w-32 text-sm text-slate-700">Minimum age
            <input type="number" min="0" step="1" value={minAge} onChange={event => setMinAge(event.target.value)} className={inputClass} />
          </label>
          <label className="w-32 text-sm text-slate-700">Maximum age
            <input type="number" min="0" step="1" value={maxAge} onChange={event => setMaxAge(event.target.value)} className={inputClass} />
          </label>
        </fieldset>
        {invalidAgeRange && <p role="alert" className="text-sm text-red-700">Enter whole ages of zero or more, with the minimum on or below the maximum.</p>}
      </>}
      {hasQuery && !hasTextOrLabQuery && !invalidAgeRange && (
        <p aria-live="polite" className="text-sm text-slate-700">
          {matching.length ? countLink("Social work search results", matching, `View ${matching.length} ${countUnit} · ${uniquePatients(matching)} unique patients`) : "No visits match the selected social work filters."}
        </p>
      )}
      {hasTextOrLabQuery && !invalidAgeRange && <>
        <p className="text-sm text-slate-600">Rates use non-cancelled {socialWorkStatus ? "visits matching the social work filter" : "general visits"} in the selected clinic and date range, grouped by recorded sex. Complaint matches are based on the saved text. Lab matches include saved in-house results, results linked to the visit, and chart results collected on a date that can be attributed to the selected clinic.</p>
        <div className="rounded-xl border border-slate-200">
          <table className="research-table">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>
              {["Recorded sex", `Eligible ${countUnit}`, "Eligible patients", "Complaint matches", "Lab matches", "Either match"].map(label => <th key={label} scope="col" className="px-3 py-3">{label}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-slate-200">{sexGroups.map(sex => {
              const visits = rows.filter(row => row.sex === sex);
              const counts = [
                ["Complaint matches", visits.filter(row => row.complaintMatch)],
                ["Lab matches", visits.filter(row => row.labs.length)],
                ["Either match", matching.filter(row => row.sex === sex)],
              ];
              return <tr key={sex}>
                <td data-label="Recorded sex" className="px-3 py-3 font-semibold">{sex}</td>
                <td data-label={`Eligible ${countUnit}`} className="px-3 py-3">{visits.length}</td>
                <td data-label="Eligible patients" className="px-3 py-3">{uniquePatients(visits)}</td>
                {counts.map(([label, matches]) => <td key={label} data-label={label} className="px-3 py-3">
                  {comparisonCounts(`${sex} · ${label}`, matches, visits)}
                </td>)}
              </tr>;
            })}</tbody>
          </table>
        </div>
        <div className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="font-semibold text-slate-900">Compare by age and recorded sex</h3>
              <p className="text-xs text-slate-600">Each cell shows separate rates for {countUnit} and unique patients within that group. Age is calculated on the visit date. Visits with unknown age are excluded when an age limit is set.</p>
            </div>
            <label className="text-sm text-slate-700">Compare
              <select value={outcome} onChange={event => setOutcome(event.target.value)} className={inputClass}>
                {outcomes.map(([label]) => <option key={label}>{label}</option>)}
              </select>
            </label>
          </div>
          {rows.length > 0 ? <div className="rounded-xl border border-slate-200">
            <table className="research-table">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>
                <th scope="col" className="px-3 py-3">Age at visit</th>
                {sexGroups.map(sex => <th key={sex} scope="col" className="px-3 py-3">{sex}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-slate-200">{ageGroups.map(([label, min, max]) => {
                const ageVisits = rows.filter(row => min === null ? row.age === null : row.age !== null && row.age >= min && row.age <= max);
                if (!ageVisits.length) return null;
                return <tr key={label}>
                  <th scope="row" data-label="Age at visit" className="px-3 py-3 text-left font-semibold">{label}</th>
                  {sexGroups.map(sex => {
                    const visits = ageVisits.filter(row => row.sex === sex);
                    const matches = visits.filter(outcomeMatches);
                    return <td key={sex} data-label={sex} className="px-3 py-3">
                      {visits.length ? comparisonCounts(`${label} / ${sex} / ${outcome}`, matches, visits) : "—"}
                    </td>;
                  })}
                </tr>;
              })}</tbody>
            </table>
          </div> : <p className="text-sm text-slate-600">No eligible visits for the selected filters.</p>}
        </div>
        {womensHealth && hasLabQuery && <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <h3 className="font-semibold text-slate-900">Women's Health Day testing</h3>
          <p className="mt-1 text-sm text-slate-700">
            {countLink("Women with a matching same-day lab result", testedWomen, `${uniquePatients(testedWomen)} / ${uniquePatients(women)} (${percent(uniquePatients(testedWomen), uniquePatients(women))})`)}
            {" unique patients recorded as female had a matching same-day lab result."}
          </p>
          <p className="mt-1 text-xs text-slate-600">Includes in-house results and imported results with a recorded collection date matching the visit date.</p>
        </div>}
        <p aria-live="polite" className="text-sm text-slate-700">{matching.length ? countLink(`Matching ${countUnit}`, matching, `View all ${matching.length} matching ${countUnit}`) : "No matching visits for the selected filters."}</p>
      </>}
    </section>
  );
}
