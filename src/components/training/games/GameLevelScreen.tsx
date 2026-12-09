import { Redirect } from 'expo-router';
import React from 'react';
import { GameName, trainingLevelSpec } from '../../../engine/dojo';
import { ChartFillScreen } from './ChartFillScreen';
import { PaintDoublesScreen } from './PaintDoublesScreen';
import { PullApartScreen } from './PullApartScreen';
import { ShoeCountScreen } from './ShoeCountScreen';
import { SortHandsScreen } from './SortHandsScreen';

interface GameScreenProps {
  readonly mapId: number;
  readonly level: number;
}

/** Each hands-on game's screen, by its `game` name. */
const GAME_SCREENS: Partial<Record<GameName, React.ComponentType<GameScreenProps>>> = {
  chartFill: ChartFillScreen,
  paintDoubles: PaintDoublesScreen,
  pullApart: PullApartScreen,
  shoeCount: ShoeCountScreen,
  sortHands: SortHandsScreen,
};

/** Opens a `mode: 'game'` level on its own screen. */
export function GameLevelScreen({ mapId, level }: GameScreenProps) {
  const spec = trainingLevelSpec(mapId, level);
  const Screen = spec.mode === 'game' ? GAME_SCREENS[spec.game] : undefined;
  if (!Screen) {
    return <Redirect href={{ pathname: '/levels/[mapId]', params: { mapId: String(mapId) } }} />;
  }
  return <Screen mapId={mapId} level={level} />;
}
