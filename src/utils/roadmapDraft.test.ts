import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateCtgPeriodizedRoadmap } from './fitnessMetrics';
import { hasValidRoadmapPhaseDates, readRoadmapDraft, type RoadmapDraft } from './roadmapDraft';
import { activeRoadmapReference, mergeActiveRoadmapRevision, stampRoadmapRevision } from './roadmapVersion';

test('a partial roadmap draft round-trips and invalid draft versions are ignored', () => {
  const draft: RoadmapDraft = {
    version: 1, updatedAt: 200, step: 0, sex: 'male', height: '172', weight: '', bodyFat: '',
    trainingMonths: '', startDate: '2026-12-06', title: '', targetFat: 15, targetFfmi: 22,
    steps: 8000, trainDays: 4, trainDuration: 60, sports: [],
  };
  assert.deepEqual(readRoadmapDraft(JSON.parse(JSON.stringify(draft))), draft);
  assert.equal(readRoadmapDraft({ ...draft, version: 2 }), undefined);
  assert.equal(readRoadmapDraft({ ...draft, step: 4 }), undefined);
  assert.equal(readRoadmapDraft({ ...draft, sports: [null] }), undefined);
});

test('roadmap phase validation accepts generator boundaries and rejects overlaps and impossible days', () => {
  const roadmap = generateCtgPeriodizedRoadmap({
    sex: 'male', heightCm: 172, currentWeightKg: 68, currentBodyFatPct: 18, targetFfmi: 22,
    targetBodyFatPct: 15, steps: 8000, trainDays: 4, trainDurationMin: 60, otherSports: [], startDate: '2026-12-06',
  });
  assert.ok(roadmap.phases.length > 1);
  assert.equal(hasValidRoadmapPhaseDates(roadmap), true);
  const [first, second, ...remaining] = roadmap.phases;
  assert.equal(hasValidRoadmapPhaseDates({ ...roadmap, phases: [first, { ...second, startDate: first.startDate }, ...remaining] }), false);
  assert.equal(hasValidRoadmapPhaseDates({ ...roadmap, phases: [{ ...first, startDate: '31/02/2026' }, second, ...remaining] }), false);
  const version = stampRoadmapRevision({ ...roadmap, activePhaseId: first.id, createdAt: 1 }, null, 100);
  const next = stampRoadmapRevision({ ...version, activePhaseId: second.id, autoHandledPhaseIds: [second.id] }, version, 80);
  assert.equal(next.updatedAt, 101);
  assert.deepEqual(mergeActiveRoadmapRevision(version, next)?.autoHandledPhaseIds, [second.id]);
  assert.equal(mergeActiveRoadmapRevision(next, version)?.activePhaseId, second.id);
  assert.deepEqual(activeRoadmapReference(version, '2026-12-06'), { roadmapId: roadmap.id, phaseId: first.id, revision: 100 });
  assert.equal(activeRoadmapReference(next, '2026-12-06'), undefined);
});
