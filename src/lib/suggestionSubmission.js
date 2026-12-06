export async function submitAppSuggestion(client, { id, body, revision }, signal) {
  const { data, error } = await client.rpc("submit_app_suggestion", {
    suggestion_body: body,
    expected_revision: revision,
    submission_id: id,
  }).abortSignal(signal);

  if (error) throw error;
  if (data !== id) throw new Error("Missing submission receipt");
  return data;
}

export function suggestionSubmissionFailure(error) {
  if (error?.code === "40001") return "conflict";
  if (["PGRST202", "42883", "PGRST205", "42P01"].includes(error?.code)) return "unavailable";
  if (["22023", "23514", "42501", "PGRST301", "PGRST303"].includes(error?.code)) return "rejected";
  return "uncertain";
}
