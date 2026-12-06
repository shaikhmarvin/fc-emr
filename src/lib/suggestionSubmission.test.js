import assert from "node:assert/strict";
import test from "node:test";
import { readPendingSuggestion, storePendingSuggestion } from "./suggestionDraftStorage.js";
import { submitAppSuggestion, suggestionSubmissionFailure } from "./suggestionSubmission.js";

test("an unconfirmed submission resumes with the original ID, text, and revision", async () => {
  const entries = new Map();
  const storage = {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key),
  };
  const submission = { id: "submission", body: "Add a clinic filter", revision: null };
  const requests = [];
  const signal = new AbortController().signal;
  const client = {
    rpc(name, args) {
      requests.push({ name, args });
      return {
        async abortSignal(requestSignal) {
          assert.equal(requestSignal, signal);
          if (requests.length === 1) throw new Error("Response lost");
          return { data: submission.id };
        },
      };
    },
  };

  assert.equal(storePendingSuggestion("author", submission, storage), true);
  assert.equal(readPendingSuggestion("other", storage), null);
  await assert.rejects(submitAppSuggestion(client, submission, signal), /Response lost/);
  assert.equal(await submitAppSuggestion(client, readPendingSuggestion("author", storage), signal), submission.id);
  assert.deepEqual(requests, Array(2).fill({
    name: "submit_app_suggestion",
    args: { suggestion_body: submission.body, expected_revision: null, submission_id: submission.id },
  }));
  storePendingSuggestion("author", null, storage);
  assert.equal(readPendingSuggestion("author", storage), null);
});

test("submission requires a matching receipt and distinguishes server rejections", async () => {
  const signal = new AbortController().signal;
  const client = { rpc: () => ({ abortSignal: async () => ({ data: null }) }) };
  await assert.rejects(submitAppSuggestion(client, { id: "submission", body: "Example", revision: null }, signal), /Missing submission receipt/);
  assert.equal(suggestionSubmissionFailure({ code: "PGRST202" }), "unavailable");
  assert.equal(suggestionSubmissionFailure({ code: "40001" }), "conflict");
  assert.equal(suggestionSubmissionFailure({ code: "42501" }), "rejected");
  assert.equal(suggestionSubmissionFailure(new Error("Response lost")), "uncertain");
});
