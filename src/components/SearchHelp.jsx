import { useEffect, useRef, useState } from 'react';
import { HELP_GUIDES, availableHelpGuides, searchHelp } from '../help/catalog.js';
import './SearchHelp.css';

export default function SearchHelp({ open, onClose, access, onNavigate, hasPatient }) {
  const dialogRef = useRef(null);
  const inputRef = useRef(null);
  const openerRef = useRef(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [tour, setTour] = useState(null);
  const [minimized, setMinimized] = useState(false);
  const guides = availableHelpGuides(HELP_GUIDES, access);
  const results = searchHelp(guides, query, category);
  const selected = guides.find(item => item.id === selectedId);
  const tourGuide = guides.find(item => item.id === tour?.id);
  const step = tourGuide?.steps[tour?.index];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && !dialog.open) {
      openerRef.current = document.activeElement;
      dialog.showModal();
      inputRef.current?.focus();
    } else if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!step?.target || open || minimized) return;
    let target;
    const highlight = () => {
      const candidates = [...document.querySelectorAll(`[data-help="${step.target}"]`)]
        .filter(element => element.getClientRects().length && !element.closest('[inert]'));
      // Never point at an arbitrary patient when multiple matching controls exist.
      const next = candidates.length === 1 ? candidates[0] : null;
      if (!next || next === target) return;
      target?.classList.remove('help-target');
      target = next;
      target.classList.add('help-target');
      target.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    };
    highlight();
    const observer = new MutationObserver(highlight);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => { observer.disconnect(); target?.classList.remove('help-target'); };
  }, [step, open, minimized]);

  function dismiss() {
    onClose();
    openerRef.current?.focus();
  }
  function startTour(item) {
    setTour({ id: item.id, index: 0 });
    setMinimized(false);
    if (item.destination) onNavigate(item.destination);
    onClose();
  }
  const destinationLabel = item => item.destination === 'chart' && !hasPatient ? 'Find a patient first' : 'Open page';

  return <>
    <dialog ref={dialogRef} onCancel={dismiss} onClose={onClose} aria-labelledby="search-help-title"
      className="help-dialog m-auto max-h-[90dvh] w-[min(960px,95vw)] rounded-2xl bg-white p-0 text-slate-800 shadow-2xl">
      <div className="flex items-start justify-between gap-3 border-b p-4 sm:p-5">
        <div><h2 id="search-help-title" className="text-xl font-bold">Search &amp; Help</h2>
          <p className="mt-1 text-sm text-slate-500">Find a feature, read the steps, or follow a walkthrough.</p></div>
        <button type="button" onClick={dismiss} className="rounded-lg border px-3 py-2 text-sm">Close</button>
      </div>
      <div className="space-y-3 border-b p-4">
        <label className="block text-sm font-semibold" htmlFor="help-query">What would you like to do?</label>
        <input id="help-query" ref={inputRef} type="search" autoComplete="off" value={query}
          onChange={event => { setQuery(event.target.value); setSelectedId(null); }}
          placeholder="Try: patient left, import labs, PT notes, satisfaction survey"
          className="w-full rounded-xl border border-slate-300 p-3 focus:outline-none focus:ring-2 focus:ring-blue-500" />
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="help-category" className="text-sm">Topic</label>
          <select id="help-category" value={category} onChange={event => { setCategory(event.target.value); setSelectedId(null); }} className="rounded-lg border p-2 text-sm">
            <option value="">All topics</option>{[...new Set(guides.map(item => item.category))].sort().map(value => <option key={value}>{value}</option>)}
          </select>
          <p aria-live="polite" className="text-xs text-slate-500">{results.length} guides available for your access</p>
          {(query || category) && <button type="button" onClick={() => { setQuery(''); setCategory(''); setSelectedId(null); inputRef.current?.focus(); }} className="text-sm font-semibold text-blue-700">Clear filters</button>}
        </div>
      </div>
      <div className="grid min-h-0 md:grid-cols-[minmax(230px,1fr)_1.5fr]">
        <div className="max-h-[30dvh] overflow-y-auto border-b p-3 md:max-h-[48dvh] md:border-b-0 md:border-r">
          {!results.length && <div className="p-3 text-sm text-slate-600"><p>No matching guide. Try a shorter phrase, an abbreviation, or another topic.</p><p className="mt-2">For a missing feature, use Suggestions in the header so it can be added to the guide.</p></div>}
          {results.map(item => <button key={item.id} type="button" onClick={() => setSelectedId(item.id)} aria-pressed={selectedId === item.id}
            className={`mb-1 block w-full rounded-xl border p-3 text-left ${selectedId === item.id ? 'border-blue-300 bg-blue-50' : 'border-transparent hover:bg-slate-50'}`}>
            <span className="block text-xs font-semibold text-slate-500">{item.category}</span><span className="mt-1 block text-sm font-semibold">{item.title}</span>
          </button>)}
        </div>
        <article className="max-h-[42dvh] overflow-y-auto p-4 md:max-h-[48dvh] sm:p-5" aria-live="polite">
          {selected ? <>
            <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">{selected.category}</p>
            <h3 className="mt-1 text-lg font-bold">{selected.title}</h3>
            {selected.destination === 'chart' && !hasPatient && <p className="mt-3 rounded-lg bg-blue-50 p-3 text-sm">Open the correct patient first. The shortcut takes you to patient search or your queue.</p>}
            <ol className="mt-4 list-decimal space-y-3 pl-5 text-sm leading-6">{selected.steps.map((item, index) => <li key={index}>{item.text}</li>)}</ol>
            {selected.note && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{selected.note}</p>}
            <div className="mt-5 flex flex-wrap gap-2">
              {selected.destination && <button type="button" onClick={() => { setTour(null); onNavigate(selected.destination); onClose(); }} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">{destinationLabel(selected)}</button>}
              <button type="button" onClick={() => startTour(selected)} className="rounded-lg border border-blue-300 px-4 py-2 text-sm font-semibold text-blue-800">Show me how</button>
            </div>
            <p className="mt-3 text-xs text-slate-500">Walkthroughs explain each step. You control all changes and confirmations.</p>
          </> : <div className="py-5 text-sm leading-6 text-slate-600"><h3 className="text-lg font-bold text-slate-800">A guide for clinic night</h3><p className="mt-3">Search for a task or choose a guide. Shortcuts open the relevant page; patient-specific tasks explain what to select first.</p><p className="mt-3">Show me how keeps the instructions beside the app. Available controls are highlighted where possible. Use Next when you are ready, or exit at any time.</p></div>}
        </article>
      </div>
    </dialog>
    {!open && tourGuide && <aside aria-label="Help walkthrough" className="help-walkthrough fixed bottom-3 right-3 z-[80] max-h-[65dvh] w-[min(380px,calc(100vw-24px))] overflow-y-auto rounded-2xl border border-blue-200 bg-white p-4 shadow-2xl">
      <div className="flex items-start justify-between gap-3"><h2 className="text-sm font-bold">{tourGuide.title}</h2><button type="button" onClick={() => setTour(null)} className="text-sm font-semibold text-slate-600">Exit</button></div>
      <button type="button" onClick={() => setMinimized(value => !value)} aria-expanded={!minimized} className="mt-2 text-xs font-semibold text-blue-700">{minimized ? 'Expand steps' : 'Minimize guide'}</button>
      {!minimized && <>
        <div className="mt-3 flex gap-1" aria-hidden="true">{tourGuide.steps.map((_, index) => <span key={index} className={`h-1 flex-1 rounded ${index <= tour.index ? 'bg-blue-600' : 'bg-slate-200'}`} />)}</div>
        <div key={`${tour.id}-${tour.index}`} className="help-step mt-3" aria-live="polite"><p className="text-xs font-semibold text-blue-700">Step {tour.index + 1} of {tourGuide.steps.length}</p><p className="mt-2 text-sm leading-6">{step.text}</p></div>
        {tourGuide.destination === 'chart' && !hasPatient && <p className="mt-2 text-xs text-amber-800">Select the intended patient and visit first.</p>}
        <div className="mt-4 flex items-center justify-between gap-2"><button type="button" disabled={tour.index === 0} onClick={() => setTour(value => ({ ...value, index: value.index - 1 }))} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40">Back</button>
          <button type="button" onClick={() => tour.index === tourGuide.steps.length - 1 ? setTour(null) : setTour(value => ({ ...value, index: value.index + 1 }))} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white">{tour.index === tourGuide.steps.length - 1 ? 'Finish guide' : 'Next'}</button></div>
        <p className="mt-2 text-xs text-slate-500">Next advances instructions; it does not perform the action.</p>
      </>}
    </aside>}
  </>;
}
