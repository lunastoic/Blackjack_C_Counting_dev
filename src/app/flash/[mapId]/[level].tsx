import { Redirect, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { GameLevelScreen } from '../../../components/training/games/GameLevelScreen';
import { TrainingLevelScreen } from '../../../components/training/TrainingLevelScreen';
import { FLASH_LEVELS_PER_MAP, isFlashLevel, isGateLevel, pendingGate, trainingLevelSpec } from '../../../engine/dojo';
import { mapById } from '../../../engine/betting/casino';
import { SimpleCancelGridScreen } from '../../../components/training/simple/SimpleCancelGridScreen';
import { SimpleChipRushScreen } from '../../../components/training/simple/SimpleChipRushScreen';
import { SimpleStreamScreen } from '../../../components/training/simple/SimpleStreamScreen';
import { SimpleHighRollerScreen } from '../../../components/training/simple/SimpleHighRollerScreen';
import { SimpleTableScreen } from '../../../components/training/simple/SimpleTableScreen';
import { SimpleStreakScreen } from '../../../components/training/simple/SimpleStreakScreen';
import { useDojoStore } from '../../../stores/dojoStore';
import { FLASH_DEBUG_AVAILABLE, useFlashDebugStore } from '../../../stores/flashDebugStore';
import { useProgressionStore } from '../../../stores/progressionStore';

/** One training level at one casino, opened from the level map. */
export default function FlashLevelRoute() {
  const params = useLocalSearchParams<{ mapId: string; level: string }>();
  const mapId = Number(params.mapId);
  const level = Number(params.level);
  // A level opens with its casino (earned or bought), then in ladder order.
  const mapUnlocked = useProgressionStore((state) => state.isMapUnlocked(mapId));
  // A table before the boss opens with level 6 itself.
  const gate = Number.isInteger(mapId) && isGateLevel(mapId, level);
  const ladderLevel = gate ? FLASH_LEVELS_PER_MAP : level;
  const unlocked = useDojoStore((state) =>
    Number.isInteger(mapId) && isFlashLevel(ladderLevel) ? state.isFlashLevelUnlocked(mapId, ladderLevel) : false,
  );
  // Level 6 opens on the first of its tables not yet cleared.
  const openGate = useDojoStore((state) =>
    level === FLASH_LEVELS_PER_MAP && Number.isInteger(mapId) ? pendingGate(state.flashLevels, mapId) : null,
  );
  const debugUnlockAll = useFlashDebugStore((state) => FLASH_DEBUG_AVAILABLE && state.unlockAll);

  if (!mapById(mapId) || !isFlashLevel(ladderLevel)) {
    return <Redirect href="/" />;
  }
  if (!(mapUnlocked && unlocked) && !debugUnlockAll) {
    return <Redirect href={{ pathname: '/levels/[mapId]', params: { mapId: String(mapId) } }} />;
  }
  if (openGate !== null) {
    return <Redirect href={{ pathname: '/flash/[mapId]/[level]', params: { mapId: String(mapId), level: String(openGate) } }} />;
  }
  const mode = trainingLevelSpec(mapId, level).mode;
  // A shoe the trainee plays (the bosses, Luna's table night) is not a drill.
  if (mode === 'shoeRun') {
    return <SimpleTableScreen mapId={mapId} level={level} />;
  }
  // Luna Luxe's Cancel Out is a board of cards, not a question stream.
  if (mode === 'cancelGrid') {
    return <SimpleCancelGridScreen mapId={mapId} level={level} />;
  }
  // The other mini-games: each is a board of its own, not a question stream.
  if (mode === 'chipRush') {
    return <SimpleChipRushScreen mapId={mapId} level={level} />;
  }
  // The hands-on games of maps 2–6, each in the simple level shell.
  if (mode === 'game') {
    return <GameLevelScreen mapId={mapId} level={level} />;
  }
  // One card or one group at a time (Luna's Card Values and Card Groups).
  if (mode === 'cardValue' || mode === 'cardGroup') {
    return <SimpleStreakScreen mapId={mapId} level={level} />;
  }
  // A stream of cards with count checks (Luna's Card Rain and Zero Hero).
  if (mode === 'countStream') {
    return <SimpleStreamScreen mapId={mapId} level={level} />;
  }
  // A table that plays itself and asks for the bet (Ganymede's High Roller).
  if (mode === 'tableCount') {
    return <SimpleHighRollerScreen mapId={mapId} level={level} />;
  }
  return <TrainingLevelScreen mapId={mapId} level={level} />;
}
