import { Redirect, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { GameLevelScreen } from '../../../components/training/games/GameLevelScreen';
import { BusyTableScreen } from '../../../components/training/BusyTableScreen';
import { CancelGridScreen } from '../../../components/training/CancelGridScreen';
import { ChipRushScreen } from '../../../components/training/ChipRushScreen';
import { DivideMatchScreen } from '../../../components/training/DivideMatchScreen';
import { FlipPointScreen } from '../../../components/training/FlipPointScreen';
import { ShoeRunScreen } from '../../../components/training/ShoeRunScreen';
import { TrainingLevelScreen } from '../../../components/training/TrainingLevelScreen';
import { FLASH_LEVELS_PER_MAP, isFlashLevel, isGateLevel, pendingGate, trainingLevelSpec } from '../../../engine/dojo';
import { mapById } from '../../../engine/betting/casino';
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
    return <ShoeRunScreen mapId={mapId} level={level} />;
  }
  // Luna Luxe's Cancel Out is a board of cards, not a question stream.
  if (mode === 'cancelGrid') {
    return <CancelGridScreen mapId={mapId} level={level} />;
  }
  // The other mini-games: each is a board of its own, not a question stream.
  if (mode === 'divideMatch') {
    return <DivideMatchScreen mapId={mapId} level={level} />;
  }
  if (mode === 'chipRush') {
    return <ChipRushScreen mapId={mapId} level={level} />;
  }
  if (mode === 'flipPoint') {
    return <FlipPointScreen mapId={mapId} level={level} />;
  }
  if (mode === 'busyTable') {
    return <BusyTableScreen mapId={mapId} level={level} />;
  }
  // The hands-on games of maps 2–6, each in the simple level shell.
  if (mode === 'game') {
    return <GameLevelScreen mapId={mapId} level={level} />;
  }
  return <TrainingLevelScreen mapId={mapId} level={level} />;
}
