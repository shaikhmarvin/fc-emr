import { test } from "node:test";
import assert from "node:assert/strict";
import { acknowledgeSoapEdits, applySoapEdits, editSoapField, hasSoapEditConflict } from "./soapDraft.js";
import {
  canAttendingSignSoap, canSubmitSoapForAttending, canSubmitSoapForUpperLevel,
  canUpperLevelSignSoap, canUseAttendingPin,
} from "./soapWorkflow.js";

test("autosave acknowledges only the submitted text and preserves newer keystrokes", () => {
  const submitted = editSoapField({}, "soapSubjective", "First sentence.", "");
  let pending = editSoapField(submitted, "soapSubjective", "First sentence. Second sentence.", "");
  pending = editSoapField(pending, "soapPlan", "New plan", "");

  const remaining = acknowledgeSoapEdits(pending, submitted);
  const saved = { soapSubjective: "First sentence.", soapObjective: "Refreshed exam", soapPlan: "" };
  assert.deepEqual(applySoapEdits(saved, remaining), {
    ...saved, soapSubjective: "First sentence. Second sentence.", soapPlan: "New plan",
  });
  assert.equal(hasSoapEditConflict(saved, remaining), false);
  assert.deepEqual(acknowledgeSoapEdits(remaining, remaining), {});
});

test("a remote update flows into untouched fields and flags changes to an edited field", () => {
  const pending = editSoapField({}, "soapPlan", "Local edit", "Original");
  const remote = { soapPlan: "Remote edit", soapAssessment: "New assessment" };
  assert.equal(hasSoapEditConflict(remote, pending), true);
  assert.equal(applySoapEdits(remote, pending).soapPlan, "Local edit");
  assert.equal(applySoapEdits(remote, pending).soapAssessment, "New assessment");
  assert.equal(hasSoapEditConflict({ soapPlan: "Local edit" }, pending), false);
});

test("ophthalmology snapshots compare field values independently of object identity and key order", () => {
  const pending = editSoapField({}, "ophthalmologyNote", { hpi: "Edited", vaOd: "20/20" }, { vaOd: "", hpi: "Original" });
  assert.equal(hasSoapEditConflict({ ophthalmologyNote: { hpi: "Original", vaOd: "" } }, pending), false);
  assert.equal(hasSoapEditConflict({ ophthalmologyNote: { hpi: "Original", vaOd: "20/30" } }, pending), true);
});

test("student submissions route through upper level or resident and finish with an attending", () => {
  const draft = { soapStatus: "draft", soapAuthorRole: "student" };
  assert.equal(canSubmitSoapForUpperLevel("student", draft), true);
  assert.equal(canSubmitSoapForAttending("student", draft), false);
  assert.equal(canSubmitSoapForAttending("student", { ...draft, skipUpperLevel: true }), true);
  assert.equal(canAttendingSignSoap("attending", draft), false);

  const awaitingUpper = { ...draft, soapStatus: "awaiting_upper" };
  assert.equal(canUpperLevelSignSoap("upper_level", awaitingUpper), true);
  assert.equal(canUpperLevelSignSoap("resident", awaitingUpper), true);
  assert.equal(canUseAttendingPin("student", awaitingUpper), false);

  const awaitingAttending = { ...draft, soapStatus: "awaiting_attending" };
  assert.equal(canUpperLevelSignSoap("resident", awaitingAttending), true);
  assert.equal(canUpperLevelSignSoap("resident", { ...awaitingAttending, residentSignedAt: "timestamp" }), false);
  assert.equal(canAttendingSignSoap("resident", awaitingAttending), false);
  assert.equal(canAttendingSignSoap("attending", awaitingAttending), true);
  assert.equal(canUseAttendingPin("student", awaitingAttending), true);
  assert.equal(canUseAttendingPin("student", { ...awaitingAttending, soapStatus: "signed" }), false);
});

test("residents submit their own notes for final review and attendings can finalize their own drafts", () => {
  assert.equal(canSubmitSoapForAttending("resident", { soapStatus: "draft", soapAuthorRole: "resident" }), true);
  assert.equal(canAttendingSignSoap("attending", { soapStatus: "draft", soapAuthorRole: "attending" }), true);
  assert.equal(canAttendingSignSoap("attending", { soapStatus: "awaiting_attending", noteType: "ophthalmology" }), false);
  assert.equal(canAttendingSignSoap("attending", { status: "cancelled", soapStatus: "awaiting_attending" }), false);
});
