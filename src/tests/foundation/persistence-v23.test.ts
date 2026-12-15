import { createDefaultSave } from '../../persistence/defaults';
import { MIGRATIONS, runMigrations } from '../../persistence/migrations';
import { saveDataSchema } from '../../persistence/schema';

/** Schema v23: casinos 2–6 start over on their rebuilt levels. */

function v22Save(): Record<string, unknown> {
  const save = createDefaultSave() as unknown as Record<string, unknown>;
  return {
    ...save,
    progression: {
      ...(save.progression as Record<string, unknown>),
      unlockedMapIds: [1, 2, 3],
      licenses: { '1': 'licensed', '2': 'licensed', '3': 'licensed' },
    },
    dojo: {
      ...(save.dojo as Record<string, unknown>),
      flashLevels: { '1:1': 3, '1:6': 2, '2:1': 3, '2:6': 2, '3:2': 2, '6:6': 3 },
      flashPace: { '1:1': 900, '2:1': 1200, '4:3': 800 },
    },
  };
}

describe('v22 → v23 migration', () => {
  it('is registered', () => {
    expect(MIGRATIONS[22]).toBeDefined();
  });

  it('wipes the stars and paces of casinos 2–6 and keeps Luna Luxe', () => {
    const parsed = saveDataSchema.parse(runMigrations(v22Save(), 22));
    expect(parsed.dojo.flashLevels).toEqual({ '1:1': 3, '1:6': 2 });
    expect(parsed.dojo.flashPace).toEqual({ '1:1': 900 });
    expect(parsed.dojo.flashBests).toEqual({});
  });

  it('leaves opened casinos open', () => {
    const parsed = saveDataSchema.parse(runMigrations(v22Save(), 22));
    expect(parsed.progression.unlockedMapIds).toEqual([1, 2, 3]);
    // v24 then closes every table whose six levels are not cleared.
    expect(parsed.progression.licenses).toEqual({});
  });
});
