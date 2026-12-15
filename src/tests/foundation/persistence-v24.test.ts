import { createDefaultSave } from '../../persistence/defaults';
import { MIGRATIONS, runMigrations } from '../../persistence/migrations';
import { saveDataSchema } from '../../persistence/schema';

/** Schema v24: a table opens only with its six levels cleared; Io Inferno starts locked. */

function v23Save(
  flashLevels: Record<string, number>,
  progression: Record<string, unknown> = {},
): Record<string, unknown> {
  const save = createDefaultSave() as unknown as Record<string, unknown>;
  return {
    ...save,
    progression: {
      ...(save.progression as Record<string, unknown>),
      unlockedMapIds: [1],
      licenses: { '1': 'licensed' },
      ...progression,
    },
    dojo: { ...(save.dojo as Record<string, unknown>), flashLevels },
  };
}

const cleared = (mapId: number): Record<string, number> =>
  Object.fromEntries([1, 2, 3, 4, 5, 6].map((level) => [`${mapId}:${level}`, 2]));

describe('v23 → v24 migration', () => {
  it('is registered', () => {
    expect(MIGRATIONS[23]).toBeDefined();
  });

  it('closes a table whose levels are not all cleared', () => {
    const parsed = saveDataSchema.parse(runMigrations(v23Save({ '1:1': 3, '1:2': 2, '1:6': 1 }), 23));
    expect(parsed.progression.licenses).toEqual({});
    expect(parsed.progression.unlockedMapIds).toEqual([1]);
  });

  it('keeps the table of a cleared casino, and Io Inferno open after it', () => {
    const parsed = saveDataSchema.parse(runMigrations(v23Save(cleared(1)), 23));
    expect(parsed.progression.licenses).toEqual({ '1': 'licensed' });
    expect(parsed.progression.unlockedMapIds).toEqual([1, 2]);
  });

  it('keeps Io Inferno open for a player who already earned a star there', () => {
    const parsed = saveDataSchema.parse(runMigrations(v23Save({ '1:1': 3, '2:1': 1 }), 23));
    expect(parsed.progression.unlockedMapIds).toEqual([1, 2]);
    expect(parsed.progression.licenses).toEqual({});
  });

  it('leaves casinos already opened open, tables closed until cleared', () => {
    const parsed = saveDataSchema.parse(
      runMigrations(
        v23Save(cleared(2), {
          unlockedMapIds: [1, 2, 3],
          licenses: { '1': 'licensed', '2': 'licensed', '3': 'licensed' },
        }),
        23,
      ),
    );
    expect(parsed.progression.unlockedMapIds).toEqual([1, 2, 3]);
    expect(parsed.progression.licenses).toEqual({ '2': 'licensed' });
  });
});
