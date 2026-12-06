export function suggestionDraftKey(authorId) {
  return `clinic-emr:suggestion-draft:${authorId}`;
}

export function readSuggestionDraft(authorId, storage) {
  try {
    return (storage ?? globalThis.sessionStorage).getItem(suggestionDraftKey(authorId));
  } catch {
    return null;
  }
}

export function writeSuggestionDraft(authorId, body, storage) {
  try {
    (storage ?? globalThis.sessionStorage).setItem(suggestionDraftKey(authorId), body);
    return true;
  } catch {
    return false;
  }
}

export function clearSuggestionDraft(authorId, previous, storage) {
  if (previous === null) return;
  try {
    storage ??= globalThis.sessionStorage;
    const key = suggestionDraftKey(authorId);
    if (storage.getItem(key) === previous) storage.removeItem(key);
  } catch {
    // Browser storage may be disabled.
  }
}
const pendingSubmissionKey = authorId => `clinic-emr:pending-suggestion:${authorId}`;

export function readPendingSuggestion(authorId, storage) {
  try {
    const record = JSON.parse((storage ?? globalThis.sessionStorage).getItem(pendingSubmissionKey(authorId)));
    return typeof record?.id === "string" && typeof record.body === "string" ? record : null;
  } catch {
    return null;
  }
}

export function storePendingSuggestion(authorId, submission, storage) {
  try {
    storage ??= globalThis.sessionStorage;
    if (submission) storage.setItem(pendingSubmissionKey(authorId), JSON.stringify(submission));
    else storage.removeItem(pendingSubmissionKey(authorId));
    return true;
  } catch {
    return false;
  }
}
