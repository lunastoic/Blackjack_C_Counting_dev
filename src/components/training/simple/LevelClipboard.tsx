import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card, makeCard, Rank, Suit } from '../../../engine/cards/card';
import { colors, fonts } from '../../../theme';
import { CardFace } from '../CardFace';
import { SimpleButton } from './SimpleLevelParts';

/**
 * The level intro: a wood clipboard with one sheet of paper — the red LEVEL
 * stamp, the title, a photo of three cards, "Your mission" in three short
 * lines, the level's chip, and the gold START LEVEL button underneath.
 */

interface LevelClipboardProps {
  readonly level: number;
  /** "LEVEL 1", or "BOSS · LEVEL 6". */
  readonly boss?: boolean;
  readonly title: string;
  readonly mission: readonly string[];
  /** The photo's caption. */
  readonly tag?: string;
  /** Stars already earned on the level. */
  readonly starsEarned: number;
  readonly startLabel?: string;
  readonly onStart: () => void;
}

const PHOTO_CARDS: readonly (readonly [Rank, Suit])[] = [
  ['10', 'diamonds'],
  ['6', 'spades'],
  ['7', 'diamonds'],
];

function photoCards(): Card[] {
  return PHOTO_CARDS.map(([rank, suit]) => makeCard(rank, suit, { visibility: 'faceUp' }));
}

export function LevelClipboard({
  level,
  boss = false,
  title,
  mission,
  tag,
  starsEarned,
  startLabel = 'Start level',
  onStart,
}: LevelClipboardProps) {
  return (
    <View style={styles.root}>
      <View style={styles.board}>
        <View style={styles.clip}>
          <View style={styles.clipRing} />
          <View style={styles.clipBar} />
        </View>
        <View style={styles.paper}>
          <View style={styles.stamp}>
            <Text style={styles.stampText}>{boss ? `BOSS · LEVEL ${level}` : `LEVEL ${level}`}</Text>
          </View>
          <Text style={styles.title} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.6}>
            {title.toUpperCase()}
          </Text>
          <View style={styles.rule} />

          <View style={styles.row}>
            <View style={styles.photo}>
              <View style={styles.photoFelt}>
                {photoCards().map((card, index) => (
                  <CardFace
                    key={card.id}
                    card={card}
                    width={38}
                    style={{
                      marginLeft: index === 0 ? 0 : -10,
                      transform: [{ rotate: `${(index - 1) * 9}deg` }, { translateY: index === 1 ? -4 : 2 }],
                    }}
                  />
                ))}
              </View>
              {tag ? (
                <View style={styles.tag}>
                  <Text style={styles.tagText}>{tag.toUpperCase()}</Text>
                </View>
              ) : null}
            </View>
            <View style={styles.mission}>
              <Text style={styles.missionTitle}>YOUR MISSION</Text>
              {mission.map((line) => (
                <View key={line} style={styles.missionRow}>
                  <View style={styles.box} />
                  <Text style={styles.missionText}>{line}</Text>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.foot}>
            <Text
              style={styles.earned}
              accessibilityLabel={`${starsEarned} of 3 stars earned. Two stars clear the level.`}
            >
              {'★'.repeat(starsEarned)}
              <Text style={styles.earnedOff}>{'★'.repeat(Math.max(0, 3 - starsEarned))}</Text>
            </Text>
            <Text style={styles.footNote}>2 STARS CLEAR IT</Text>
          </View>
        </View>

        <View
          style={[styles.chip, boss && styles.chipBoss]}
          accessibilityElementsHidden
          importantForAccessibility="no"
        >
          <View style={[styles.chipRing, boss && styles.chipRingBoss]}>
            {boss ? (
              <Ionicons name="trophy" size={34} color={colors.clipInk} />
            ) : (
              <Text style={styles.chipText}>{level}</Text>
            )}
          </View>
        </View>
      </View>

      <SimpleButton label={startLabel} variant="gold" large onPress={onStart} style={styles.start} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingHorizontal: 28,
    paddingTop: 44,
    paddingBottom: 8,
    gap: 22,
  },
  board: {
    flex: 1,
    maxHeight: 520,
    borderRadius: 18,
    borderWidth: 3,
    borderColor: colors.clipInk,
    borderBottomWidth: 8,
    backgroundColor: colors.clipWood,
    padding: 12,
    paddingTop: 20,
  },
  clip: {
    position: 'absolute',
    top: -30,
    alignSelf: 'center',
    alignItems: 'center',
    zIndex: 2,
  },
  clipRing: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 6,
    borderColor: colors.clipMetalDeep,
    backgroundColor: colors.clipInk,
  },
  clipBar: {
    marginTop: -4,
    width: 140,
    height: 26,
    borderRadius: 8,
    borderWidth: 3,
    borderColor: colors.clipInk,
    backgroundColor: colors.clipMetal,
    borderBottomWidth: 6,
    borderBottomColor: colors.clipMetalDeep,
  },
  paper: {
    flex: 1,
    backgroundColor: colors.clipPaper,
    borderRadius: 4,
    borderRightWidth: 3,
    borderBottomWidth: 3,
    borderColor: colors.clipPaperEdge,
    paddingHorizontal: 16,
    paddingTop: 34,
    paddingBottom: 14,
    alignItems: 'center',
  },
  stamp: {
    borderWidth: 3,
    borderColor: colors.clipStamp,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 2,
    transform: [{ rotate: '-4deg' }],
  },
  stampText: {
    fontFamily: fonts.display,
    fontSize: 26,
    lineHeight: 28,
    letterSpacing: 3,
    color: colors.clipStamp,
    includeFontPadding: false,
  },
  title: {
    marginTop: 10,
    fontFamily: fonts.display,
    fontSize: 46,
    lineHeight: 46,
    letterSpacing: 2,
    color: colors.clipInk,
    textAlign: 'center',
    includeFontPadding: false,
    transform: [{ rotate: '-2deg' }],
  },
  rule: {
    marginTop: 6,
    width: '78%',
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.clipStamp,
    transform: [{ rotate: '-2deg' }],
  },
  row: {
    marginTop: 26,
    flexDirection: 'row',
    alignSelf: 'stretch',
    gap: 12,
  },
  photo: {
    width: 128,
    marginLeft: -22,
    backgroundColor: colors.clipPhoto,
    padding: 8,
    paddingBottom: 14,
    transform: [{ rotate: '-4deg' }],
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
    alignSelf: 'flex-start',
  },
  photoFelt: {
    height: 112,
    backgroundColor: colors.clipWoodDeep,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tag: {
    position: 'absolute',
    left: 14,
    bottom: 8,
    backgroundColor: colors.arcadeGold,
    borderWidth: 2,
    borderColor: colors.clipInk,
    borderRadius: 6,
    paddingHorizontal: 6,
    transform: [{ rotate: '-3deg' }],
  },
  tagText: {
    fontFamily: fonts.display,
    fontSize: 15,
    lineHeight: 18,
    letterSpacing: 1,
    color: colors.clipInk,
    includeFontPadding: false,
  },
  mission: {
    flex: 1,
    gap: 9,
  },
  missionTitle: {
    fontFamily: fonts.display,
    fontSize: 23,
    lineHeight: 24,
    letterSpacing: 1,
    color: colors.clipInk,
    textDecorationLine: 'underline',
    textDecorationColor: colors.clipStamp,
    includeFontPadding: false,
  },
  missionRow: {
    flexDirection: 'row',
    gap: 7,
    alignItems: 'flex-start',
  },
  box: {
    marginTop: 2,
    width: 15,
    height: 15,
    borderRadius: 3,
    borderWidth: 2,
    borderColor: colors.clipInk,
  },
  missionText: {
    flex: 1,
    fontFamily: fonts.display,
    fontSize: 18,
    lineHeight: 20,
    color: colors.clipInk,
    includeFontPadding: false,
  },
  foot: {
    marginTop: 'auto',
    alignSelf: 'flex-start',
    gap: 2,
  },
  earned: {
    fontSize: 24,
    color: colors.arcadeGoldDeep,
  },
  earnedOff: {
    color: colors.clipPaperEdge,
  },
  footNote: {
    fontFamily: fonts.display,
    fontSize: 13,
    letterSpacing: 2,
    color: colors.clipWoodDeep,
    includeFontPadding: false,
  },
  chip: {
    position: 'absolute',
    right: -12,
    bottom: -14,
    width: 92,
    height: 92,
    borderRadius: 46,
    borderWidth: 4,
    borderColor: colors.clipInk,
    backgroundColor: colors.arcadeOrange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipBoss: {
    backgroundColor: colors.arcadeGold,
  },
  chipRing: {
    width: 66,
    height: 66,
    borderRadius: 33,
    borderWidth: 3,
    borderStyle: 'dashed',
    borderColor: colors.arcadeCream,
    backgroundColor: colors.arcadeOrangeDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipRingBoss: {
    backgroundColor: colors.arcadeGoldDeep,
  },
  chipText: {
    fontFamily: fonts.display,
    fontSize: 44,
    lineHeight: 46,
    color: colors.arcadeCream,
    includeFontPadding: false,
  },
  start: {
    alignSelf: 'stretch',
  },
});
