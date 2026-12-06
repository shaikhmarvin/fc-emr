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
