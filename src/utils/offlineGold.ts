import { getFishEffectiveGoldPerHour } from '../data/species';
import { OwnedFish } from '../types';

export const OFFLINE_CAP_SECONDS = 28_800; // 8 hours

export function getTankGoldPerHour(ownedFish: OwnedFish[]): number {
  return ownedFish.reduce((sum, fish) => {
    if (!fish.inTank) return sum;
    return sum + getFishEffectiveGoldPerHour(fish.speciesId, fish.stars);
  }, 0);
}

export interface OfflineGoldSnapshot {
  elapsedSeconds: number;
  isCapped: boolean;
  progressRatio: number; // 0..1
  accumulatedGold: number;
  goldPerHour: number;
  formattedElapsed: string; // HH:MM
}

export function calculateOfflineGold(
  ownedFish: OwnedFish[],
  lastCollectedAt: number,
  now: number = Date.now()
): OfflineGoldSnapshot {
  const rawElapsed = Math.max(0, (now - lastCollectedAt) / 1000);
  const elapsedSeconds = Math.min(rawElapsed, OFFLINE_CAP_SECONDS);
  const isCapped = rawElapsed >= OFFLINE_CAP_SECONDS;
  const goldPerHour = getTankGoldPerHour(ownedFish);
  const accumulatedGold = (goldPerHour / 3600) * elapsedSeconds;

  const totalMinutes = Math.floor(elapsedSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const formattedElapsed = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;

  return {
    elapsedSeconds,
    isCapped,
    progressRatio: elapsedSeconds / OFFLINE_CAP_SECONDS,
    accumulatedGold,
    goldPerHour,
    formattedElapsed,
  };
}

export function formatGold(value: number): string {
  if (value >= 1000) {
    return Math.floor(value).toLocaleString();
  }
  if (value >= 10 || Number.isInteger(value)) {
    return Math.floor(value).toLocaleString();
  }
  return value.toFixed(1);
}
