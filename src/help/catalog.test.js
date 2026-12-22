import test from 'node:test';
import assert from 'node:assert/strict';
import { HELP_GUIDES, availableHelpGuides, searchHelp } from './catalog.js';
import { helpAccess } from './access.js';
const leader = helpAccess({ role: 'leadership', leadership: true, dashboard: true, refill: true, programs: true, specialty: true, research: true });
const guides = availableHelpGuides(HELP_GUIDES, leader);
test('catalog IDs, destinations and instructions remain valid', () => {
  assert.equal(new Set(HELP_GUIDES.map(item => item.id)).size, HELP_GUIDES.length);
  for (const item of HELP_GUIDES) {
    assert.ok(item.title && item.category && item.keywords, item.id);
    assert.ok(item.steps.length >= 2 && item.steps.every(step => step.text?.trim()), item.id);
    assert.ok(!item.destination || [...leader.views, 'lab-queue'].includes(item.destination), item.id);
  }
});
test('common questions and aliases find intended tasks', () => {
  for (const [query, id] of [['How do I cancel a visit?', 'cancel-visit'], ['LWOBS', 'lwobs'], ['patient left', 'lwobs'], ['PT notes', 'pt-notes'], ['import labs', 'lab-import'], ['missing historical a1c', 'historical-a1c'], ['satisfaction survey', 'survey-control'], ['social work', 'social-work'], ['how do I turn off surveys', 'survey-control'], ['delete patient', 'cancel-visit'], ['MRN', 'dashboard']]) {
    assert.ok(searchHelp(guides, query).some(item => item.id === id), query);
  }
});
test('ranking, empty searches and topic filters', () => {
  assert.equal(searchHelp(guides, 'LWOBS')[0].id, 'lwobs');
  assert.equal(searchHelp(guides, 'PT notes')[0].id, 'pt-notes');
  assert.equal(searchHelp(guides, 'nonsense unknown feature').length, 0);
  assert.equal(searchHelp(guides, '').length, guides.length);
  assert.ok(searchHelp(guides, '', 'Labs').every(item => item.category === 'Labs'));
});
test('leadership can find direct Room Board status changes', () => {
  assert.equal(searchHelp(guides, 'change patient status room board')[0].id, 'room-status');
  assert.equal(searchHelp(guides, 'assigned patient LWOBS')[0].id, 'lwobs');
});
test('restricted roles cannot discover leadership actions', () => {
  for (const role of ['student', 'undergraduate', 'lab', 'pharmacy', 'social_work', 'physical_therapy']) {
    const access = helpAccess({ role, dashboard: role === 'undergraduate', programs: role === 'physical_therapy', specialty: role === 'physical_therapy' });
    const visible = availableHelpGuides(HELP_GUIDES, access);
    for (const id of ['cancel-visit', 'lwobs', 'users', 'survey-control', 'pap', 'merge', 'room-status']) assert.ok(!visible.some(item => item.id === id), `${role}: ${id}`);
    assert.ok(!access.views.includes('users') && !access.views.includes('research'));
  }
});
test('capabilities independently control research, specialty, and lab navigation', () => {
  assert.ok(!availableHelpGuides(HELP_GUIDES, { ...leader, views: leader.views.filter(view => view !== 'research') }).some(item => item.category === 'Research'));
  const pt = helpAccess({ role: 'physical_therapy', programs: true, specialty: true });
  assert.ok(pt.views.includes('programs') && !pt.views.includes('dashboard'));
  const lab = helpAccess({ role: 'lab' });
  assert.ok(lab.views.includes('lab-import') && lab.views.includes('lab-queue') && !lab.views.includes('chart'));
});

test('Medical SOAP toggle help requires admin access', () => {
  assert.ok(!guides.some(item => item.id === 'soap-toggle'));
  const admin = helpAccess({ role: 'leadership', leadership: true, admin: true });
  assert.ok(availableHelpGuides(HELP_GUIDES, admin).some(item => item.id === 'soap-toggle'));
});

test('sticky notes and suggestions guides match feature roles', () => {
  for (const role of ['leadership', 'undergraduate', 'student', 'attending', 'resident', 'former_leadership']) {
    const allowed = role === 'leadership' || role === 'undergraduate';
    const visible = availableHelpGuides(HELP_GUIDES, helpAccess({ role }));
    for (const id of ['sticky-notes', 'suggestions']) {
      assert.equal(visible.some(item => item.id === id), allowed, `${role}: ${id}`);
    }
  }
});

test('presentation completion help is available to attendings and residents', () => {
  assert.ok(!guides.some(item => item.id === 'complete-presentation'));
  for (const role of ['attending', 'resident']) {
    const clinician = helpAccess({ role });
    const visible = availableHelpGuides(HELP_GUIDES, clinician);
    assert.ok(searchHelp(visible, 'patient presented').some(item => item.id === 'complete-presentation'));
    assert.ok(searchHelp(visible, 'general queue soap off').some(item => item.id === 'queue'));
    assert.ok(searchHelp(visible, 'vacuum display board').some(item => item.id === 'complete-presentation'));
  }
});

test('leadership can find display sizing and fullscreen help', () => {
  assert.equal(searchHelp(guides, 'tv display zoom')[0]?.id, 'display');
});

test('program-specific guides follow assigned specialties', () => {
  const access = helpAccess({ role: 'physical_therapy', programs: true, specialty: true, specialties: ['Physical Therapy'] });
  const visible = availableHelpGuides(HELP_GUIDES, access);
  assert.ok(visible.some(item => item.id === 'pt-schedule'));
  assert.ok(!visible.some(item => ['ophtho', 'dermatology', 'counseling'].includes(item.id)));
});

test('residents find sign-off and presentation with queue, formulary, and chart access', () => {
  const access = helpAccess({ role: 'resident', dashboard: true, refill: true, programs: true, specialty: true });
  assert.deepEqual(access.views, ['queue', 'formulary', 'chart']);
  const visible = availableHelpGuides(HELP_GUIDES, access);
  assert.ok(searchHelp(visible, 'resident cosign pin').some(item => item.id === 'resident-sign-pin'));
  assert.ok(searchHelp(visible, 'patient presented').some(item => item.id === 'complete-presentation'));
  const pharmacy = availableHelpGuides(HELP_GUIDES, helpAccess({ role: 'pharmacy' }));
  assert.ok(!pharmacy.some(item => item.id === 'resident-sign-pin'));
});

test('signature PIN setup help is available to attendings and residents', () => {
  for (const role of ['attending', 'resident', 'student', 'leadership']) {
    const visible = availableHelpGuides(HELP_GUIDES, helpAccess({ role }));
    const results = searchHelp(visible, 'change signature pin');
    assert.equal(results.some(item => item.id === 'signature-pin'), ['attending', 'resident'].includes(role), role);
  }
});
