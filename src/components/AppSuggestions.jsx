import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { clearSuggestionDraft, readSuggestionDraft, writeSuggestionDraft, readPendingSuggestion, storePendingSuggestion } from "../lib/suggestionDraftStorage";

import { submitAppSuggestion, suggestionSubmissionFailure } from "../lib/suggestionSubmission";

import { SUGGESTIONS_CHANGED } from "../hooks/useSuggestionCount";

const MAX_LENGTH = 12000;
const PAGE_SIZE = 25;
const buttonClass = "rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50";

export default function AppSuggestions({ authorId, isAdmin, newSuggestionCount = 0, onClose }) {
  const dialog = useRef(null);
  const busy = useRef(false);
  const edited = useRef(false);
  const draftRequest = useRef(null);
  const [pending, setPending] = useState(() => readPendingSuggestion(authorId));
  const [pendingStored, setPendingStored] = useState(Boolean(pending));
  const pendingSubmissionId = pending?.id;
  const [draft, setDraft] = useState(null);
  const [tabDraft, setTabDraft] = useState(() => readSuggestionDraft(authorId));
  const [text, setText] = useState(pending?.body ?? tabDraft ?? "");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [lookupFailed, setLookupFailed] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const [closing, setClosing] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [inbox, setInbox] = useState(false);
  const [foundDraft, setFoundDraft] = useState(null);
  const dirty = text !== (draft?.body ?? "") || (tabDraft !== null && text !== tabDraft);
  const needsTabSave = dirty && text !== tabDraft;

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    if (readPendingSuggestion(authorId)) return;
    const cachedText = readSuggestionDraft(authorId);
    let active = true;
    const request = new AbortController();
    draftRequest.current = request;
    const timeout = window.setTimeout(() => request.abort(), 8000);
    supabase.from("app_suggestion_drafts").select("body, revision")
      .eq("author_id", authorId).limit(1).abortSignal(request.signal).then(({ data, error }) => {
        window.clearTimeout(timeout);
        if (!active || draftRequest.current !== request) return;
        if (error) {
          setLookupFailed(true);
          return;
        }
        setLookupFailed(false);
        setConflict(false);
        const saved = data[0] || { body: "", revision: null };
        if ((edited.current || cachedText !== null) && saved.body && saved.body !== cachedText) {
          setFoundDraft(saved);
          return;
        }
        setDraft(saved);
        if (!edited.current && cachedText === null) setText(saved.body);
      });
    return () => {
      active = false;
      window.clearTimeout(timeout);
      request.abort();
    };
  }, [authorId, loadAttempt]);

  useEffect(() => {
    if (!needsTabSave && !saving) return;
    const warn = event => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [needsTabSave, saving]);

  const persist = useCallback(async ({ submit = false, close = false } = {}) => {
    if (busy.current || foundDraft || conflict) return;
    if (!submit && !dirty) {
      if (close) onClose();
      else setStatus("Draft saved.");
      return;
    }

    const request = draftRequest.current;
    draftRequest.current = null;
    request?.abort();
    busy.current = true;
    setSaving(true);
    setClosing(close);
    setError("");
    setStatus(submit ? "Submitting suggestion…" : "Saving draft…");
    const previousTabDraft = readSuggestionDraft(authorId);
    try {
      const signal = AbortSignal.timeout(12000);
      let revision;
      if (submit) {
        const submission = pending ?? {
          id: crypto.randomUUID(),
          body: text.trim(),
          revision: draft?.revision ?? null,
        };
        if (writeSuggestionDraft(authorId, text)) setTabDraft(text);
        setPendingStored(storePendingSuggestion(authorId, submission));
        setPending(submission);
        await submitAppSuggestion(supabase, submission, signal);
      } else {
        const result = await supabase.rpc("persist_app_suggestion", {
          suggestion_body: text,
          expected_revision: draft?.revision ?? null,
          submission_id: null,
        }).abortSignal(signal);
        if (result.error) throw result.error;
        revision = result.data;
      }
      clearSuggestionDraft(authorId, submit ? text : previousTabDraft);
      setTabDraft(null);
      setLookupFailed(false);

      if (submit) {
        storePendingSuggestion(authorId, null);
        setPending(null);
        setPendingStored(false);
        setDraft({ body: "", revision: null });
        setText("");
        edited.current = false;
        setStatus("Suggestion submitted.");
        window.dispatchEvent(new Event(SUGGESTIONS_CHANGED));
      } else {
        setDraft({ body: text, revision });
        setStatus("Draft saved.");
      }
      if (close) onClose();
    } catch (failure) {
      setStatus("");
      const reason = suggestionSubmissionFailure(failure);
      if (submit && reason !== "uncertain") {
        storePendingSuggestion(authorId, null);
        setPending(null);
        setPendingStored(false);
      }
      if (reason === "conflict") {
        setConflict(true);
        setError("The server has a different draft. Check it before saving or submitting.");
      } else if (submit) {
        setError(reason === "unavailable"
          ? "The submission endpoint is unavailable. Your text is still here."
          : reason === "rejected"
            ? failure.message || "The server rejected the suggestion."
            : "Submission is unconfirmed. Retry to check the same submission without sending a duplicate.");
      } else if (writeSuggestionDraft(authorId, text)) {
        setTabDraft(text);
        setStatus("Draft saved in this tab only. Keep this tab open to return to it.");
        if (close) onClose();
      } else {
        setError("The server and browser both failed to save the draft. Your text is still here.");
      }
    } finally {
      busy.current = false;
      setSaving(false);
      setClosing(false);
    }
  }, [authorId, conflict, dirty, draft, foundDraft, onClose, pending, text]);

  useEffect(() => {
    if (!needsTabSave || saving || error || pendingSubmissionId || foundDraft || conflict) return;
    const timer = window.setTimeout(() => void persist(), 800);
    return () => window.clearTimeout(timer);
  }, [conflict, needsTabSave, saving, error, foundDraft, pendingSubmissionId, persist]);

  function closeDialog() {
    if (busy.current) return;
    if (pendingSubmissionId) {
      if (pendingStored) onClose();
      return;
    }
    if (needsTabSave && !foundDraft && !conflict) void persist({ close: true });
    else if (!needsTabSave || window.confirm("Close and discard your unsaved text?")) onClose();
  }

  function reloadDraft() {
    setDraft(null);
    setFoundDraft(null);
    setError("");
    setLoadAttempt(attempt => attempt + 1);
  }

  return (
    <dialog ref={dialog} aria-labelledby="app-suggestions-title" onCancel={event => {
      event.preventDefault();
      closeDialog();
    }} className="max-h-[90vh] w-[min(42rem,calc(100%-2rem))] rounded-2xl border border-slate-200 bg-white p-5 shadow-xl backdrop:bg-slate-950/50 sm:p-6">
      <header className="mb-4 flex items-center justify-between gap-3">
        <h2 id="app-suggestions-title" className="text-xl font-semibold text-slate-900">App Suggestions</h2>
        <button type="button" className={buttonClass} disabled={saving || (!!pendingSubmissionId && !pendingStored)} onClick={closeDialog}>Close</button>
      </header>
      {isAdmin && (
        <div className="mb-4 flex gap-2">
          <button type="button" className={buttonClass} aria-pressed={!inbox} onClick={() => setInbox(false)}>Write a suggestion</button>
          <button type="button" className={buttonClass} aria-pressed={inbox} onClick={() => setInbox(true)}>Suggestion Inbox{newSuggestionCount > 0 && <span className="ml-2 rounded-full bg-red-600 px-2 py-0.5 text-xs text-white">{newSuggestionCount}</span>}</button>
        </div>
      )}
      {inbox ? <SuggestionInbox /> : (
        <form className="space-y-3" onSubmit={event => {
          event.preventDefault();
          if (text.trim()) void persist({ submit: true });
        }}>
          <label htmlFor="app-suggestion-body" className="block font-semibold text-slate-900">What would you like added or changed?</label>
          <p id="app-suggestion-directions" className="text-sm text-slate-600">
            Tell us where in the app you want the change, how it should work, what information it needs, what you’ll use it for, and any additional notes.
            Your draft is private to you. Only the app Admin can view your submitted suggestion. Please leave out patient names, MRNs, and other identifying details.
          </p>
          <textarea id="app-suggestion-body" aria-describedby="app-suggestion-directions"
            className="w-full rounded-lg border border-slate-300 p-3 text-sm disabled:bg-slate-50"
            rows={9} maxLength={MAX_LENGTH} readOnly={closing} disabled={Boolean(pendingSubmissionId)}
            value={text} onChange={event => {
              edited.current = true;
              setText(event.target.value);
              setStatus("");
            }} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p role="status" className="text-sm text-slate-600">
              {saving || !needsTabSave ? status || (dirty && tabDraft !== null
                ? "Draft saved in this tab only. Keep this tab open to return to it."
                : draft ? "Drafts save automatically as you type."
                  : error || foundDraft ? "" : "You can start typing while we check for a saved draft.") : "Unsaved changes"}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={buttonClass} disabled={!dirty || saving || !!foundDraft || conflict || Boolean(pendingSubmissionId)}
                onClick={() => void persist()}>Save Draft</button>
              <button type="submit" className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                disabled={!text.trim() || saving || !!foundDraft || conflict}>{pendingSubmissionId ? "Retry Submission" : "Submit Suggestion"}</button>
            </div>
          </div>
          {pendingSubmissionId && !saving && !error && <p role="status" className="text-sm text-slate-600">Submission is unconfirmed. Retry to check it.</p>}
          {lookupFailed && !error && <p className="text-sm text-slate-600">
            The saved draft could not be checked. You can still save or submit.
          </p>}
          {foundDraft && <div className="space-y-2 text-sm" role="status">
            <p>A saved draft was found. Choose which text to continue editing.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={buttonClass} onClick={() => {
                setDraft(foundDraft);
                setFoundDraft(null);
              }}>Keep what I typed</button>
              <button type="button" className={buttonClass} onClick={() => {
                if (dirty && !window.confirm("Replace what you typed with your saved draft?")) return;
                clearSuggestionDraft(authorId, tabDraft);
                setTabDraft(null);
                setText(foundDraft.body);
                setDraft(foundDraft);
                setFoundDraft(null);
                edited.current = false;
              }}>Use saved draft</button>
            </div>
          </div>}
          {error && <div className="text-sm text-red-800" role="alert">
            {error} {conflict &&
              <button type="button" className="font-semibold underline" onClick={reloadDraft}>Retry draft check</button>}
          </div>}
        </form>
      )}
    </dialog>
  );
}

function SuggestionInbox() {
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState("new");
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState(null);
  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const actionBusy = useRef(false);
  const queryKey = `${filter}:${page}:${reload}`;
  const current = result?.queryKey === queryKey ? result : null;

  useEffect(() => {
    let active = true;
    const request = new AbortController();
    const timeout = window.setTimeout(() => request.abort(), 10000);
    supabase.from("app_suggestions")
      .select("id, author_name, body, submitted_at, status, reviewed_at", { count: "exact" })
      .eq("status", filter)
      .order("submitted_at", { ascending: false }).order("id", { ascending: false })
      .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1).abortSignal(request.signal)
      .then(({ data, error, count }) => {
        if (!active) return;
        if (!error && !data?.length && page > 0) {
          setPage(page - 1);
          return;
        }
        setResult({ queryKey, data: data || [], error, count });
      });
    return () => {
      active = false;
      window.clearTimeout(timeout);
      request.abort();
    };
  }, [filter, page, queryKey]);

  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) setReload(value => value + 1);
    };
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    window.addEventListener(SUGGESTIONS_CHANGED, refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener(SUGGESTIONS_CHANGED, refresh);
    };
  }, []);

  async function manage(item, nextStatus) {
    if (actionBusy.current) return;
    if (nextStatus === "deleted" && !window.confirm("Move this suggestion to Deleted? You can restore it from the Deleted tab.")) return;
    actionBusy.current = true;
    setBusyId(item.id);
    setActionError("");
    try {
      const { data, error } = await supabase.rpc("manage_app_suggestion", {
        suggestion_id: item.id, next_status: nextStatus, expected_status: item.status,
      }).abortSignal(AbortSignal.timeout(12000));
      if (error) throw error;
      if (data !== item.id) throw new Error("Missing action confirmation");
      window.dispatchEvent(new Event(SUGGESTIONS_CHANGED));
    } catch (failure) {
      setActionError(failure.code === "40001"
        ? "This suggestion changed in another session. The inbox has been refreshed."
        : "The action could not be confirmed. Refresh the inbox before trying again.");
      setReload(value => value + 1);
    } finally {
      actionBusy.current = false;
      setBusyId(null);
    }
  }

  return (
    <section aria-label="Submitted suggestions" className="space-y-3">
      <div className="flex flex-wrap gap-2" aria-label="Suggestion status">
        {[["new", "New"], ["resolved", "Resolved"], ["denied", "Denied"], ["deleted", "Deleted"]].map(([value, label]) => (
          <button key={value} type="button" className={buttonClass}
            aria-pressed={filter === value} disabled={Boolean(busyId)}
            onClick={() => { setFilter(value); setPage(0); setActionError(""); }}>{label}</button>
        ))}
        <button type="button" className={buttonClass} disabled={Boolean(busyId)}
          onClick={() => {
            setReload(value => value + 1);
            window.dispatchEvent(new Event(SUGGESTIONS_CHANGED));
          }}>Refresh</button>
      </div>
      {actionError && <p role="alert" className="text-sm text-red-800">{actionError}</p>}
      {!current && <p role="status">Loading suggestions.</p>}
      {current?.error && <p role="alert">Could not load suggestions. Click Refresh to try again.</p>}
      {current && !current.error && !current.data.length && <p>No {filter} suggestions.</p>}
      {current && !current.error && current.data.map(item => (
        <article key={item.id} className="rounded-lg border border-slate-200 p-3">
          <h3 className="font-semibold">{item.author_name}</h3>
          <time className="text-xs text-slate-600" dateTime={item.submitted_at}>
            {new Date(item.submitted_at).toLocaleString("en-US", { timeZone: "America/Chicago" })}
          </time>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm">{item.body}</p>
          {item.reviewed_at && <p className="mt-2 text-xs capitalize text-slate-600">
            {item.status} · {new Date(item.reviewed_at).toLocaleString("en-US", { timeZone: "America/Chicago" })}
          </p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {item.status === "deleted" ? (
              <button type="button" className={buttonClass} disabled={Boolean(busyId)}
                onClick={() => void manage(item, "new")}>Restore</button>
            ) : <>
              {item.status !== "resolved" && <button type="button" className={buttonClass}
                disabled={Boolean(busyId)} onClick={() => void manage(item, "resolved")}>Resolve</button>}
              {item.status !== "denied" && <button type="button" className={buttonClass}
                disabled={Boolean(busyId)} onClick={() => void manage(item, "denied")}>Deny</button>}
              {item.status !== "new" && <button type="button" className={buttonClass}
                disabled={Boolean(busyId)} onClick={() => void manage(item, "new")}>Reopen</button>}
              <button type="button" className={`${buttonClass} text-red-700`} disabled={Boolean(busyId)}
                onClick={() => void manage(item, "deleted")}>Delete</button>
            </>}
            {busyId === item.id && <span role="status" className="text-sm text-slate-600">Saving.</span>}
          </div>
        </article>
      ))}
      {current && !current.error && <div className="flex gap-2">
        <button type="button" className={buttonClass} disabled={!page || Boolean(busyId)}
          onClick={() => setPage(page - 1)}>Previous</button>
        <button type="button" className={buttonClass} disabled={(page + 1) * PAGE_SIZE >= current.count || Boolean(busyId)}
          onClick={() => setPage(page + 1)}>Next</button>
      </div>}
    </section>
  );
}
