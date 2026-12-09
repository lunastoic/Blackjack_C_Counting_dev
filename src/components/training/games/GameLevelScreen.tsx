import { Redirect } from 'expo-router';
import React from 'react';
import { GameName, trainingLevelSpec } from '../../../engine/dojo';
import { BetterShoeScreen } from './BetterShoeScreen';
import { BuildRampScreen } from './BuildRampScreen';
import { ChartFillScreen } from './ChartFillScreen';
import { ChartOrChangeScreen } from './ChartOrChangeScreen';
import { CountGridScreen } from './CountGridScreen';
import { DealItOutScreen } from './DealItOutScreen';
import { InsureOrPassScreen } from './InsureOrPassScreen';
import { MakeBetScreen } from './MakeBetScreen';
import { MatchSevenScreen } from './MatchSevenScreen';
import { PaintDoublesScreen } from './PaintDoublesScreen';
import { PatchChartScreen } from './PatchChartScreen';
import { PullApartScreen } from './PullApartScreen';
import { RideCountScreen } from './RideCountScreen';
import { ShoeCountScreen } from './ShoeCountScreen';
import { SortHandsScreen } from './SortHandsScreen';

interface GameScreenProps {
  readonly mapId: number;
  readonly level: number;
}

/** Each hands-on game's screen, by its `game` name. */
const GAME_SCREENS: Partial<Record<GameName, React.ComponentType<GameScreenProps>>> = {
  betterShoe: BetterShoeScreen,
  buildRamp: BuildRampScreen,
  chartFill: ChartFillScreen,
  chartOrChange: ChartOrChangeScreen,
  countGrid: CountGridScreen,
  dealItOut: DealItOutScreen,
  trayGrid: CountGridScreen,
  insureOrPass: InsureOrPassScreen,
  makeBet: MakeBetScreen,
  matchSeven: MatchSevenScreen,
  paintDoubles: PaintDoublesScreen,
  patchChart: PatchChartScreen,
  pullApart: PullApartScreen,
  rideCount: RideCountScreen,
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
