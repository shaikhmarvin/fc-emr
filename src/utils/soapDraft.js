export function sameSoapValue(left, right) {
  if (left && right && typeof left === "object" && typeof right === "object") {
    return Object.keys(left).length === Object.keys(right).length &&
      Object.keys(left).every((key) => left[key] === right[key]);
  }
  return left === right;
}

export function editSoapField(edits, field, value, savedValue) {
  return {
    ...edits,
    [field]: { value, base: edits[field]?.base ?? savedValue },
  };
}

export function applySoapEdits(saved, edits) {
  return {
    ...saved,
    ...Object.fromEntries(Object.entries(edits).map(([field, entry]) => [field, entry.value])),
  };
}

export function acknowledgeSoapEdits(edits, submittedEdits) {
  const remaining = { ...edits };
  for (const [field, submitted] of Object.entries(submittedEdits)) {
    const entry = remaining[field];
    if (!entry) continue;
    if (entry === submitted) {
      delete remaining[field];
    } else {
      remaining[field] = { ...entry, base: submitted.value };
    }
  }
  return remaining;
}

export function hasSoapEditConflict(saved, edits) {
  return Object.entries(edits).some(([field, { value, base }]) =>
    !sameSoapValue(saved[field], base) && !sameSoapValue(saved[field], value)
  );
}
