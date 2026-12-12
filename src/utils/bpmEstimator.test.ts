import { describe, expect, it } from 'vitest';
import { estimateBpmTier, resolveDanceMode } from './bpmEstimator';

describe('estimateBpmTier', () => {
  it('defaults to normal', () => {
    expect(estimateBpmTier('')).toBe('normal');
    expect(estimateBpmTier(undefined)).toBe('normal');
    expect(estimateBpmTier('lofi hip hop radio - beats to relax/study to')).toBe('normal');
    expect(estimateBpmTier('Chopin Nocturne Op. 9 No. 2')).toBe('normal');
  });

  it('detects high-BPM keywords (bounce), case-insensitive', () => {
    for (const title of [
      'Best EDM Mix 2026',
      'Deep HOUSE sunset session',
      'Synthwave Drive',
      'Electro Swing Classics',
      'K-Pop Workout Playlist',
      'Daft Punk - One More Time (Remix)',
      'Disco Fever',
      'Dance Hits',
      'Upbeat Morning Music',
      'Funk & Soul',
      'Future Bass Mix',
      'Berlin Techno Set',
      'Running Mix 140 BPM',
      'Cardio 150bpm',
      'Fast Coding Music',
      'Remixes 2026',
      'Top EDMs',
    ]) {
      expect(estimateBpmTier(title), title).toBe('bounce');
    }
  });

  it('detects very-high-BPM keywords (spin) before bounce ones', () => {
    for (const title of [
      'Initial D Eurobeat Mix',
      'Brazilian Phonk',
      'Liquid DnB Mix',
      'Drum and Bass 2026',
      'drum-and-bass live',
      'Nightcore - Dance Remix',
      'Speedcore',
      'Hardstyle Anthems',
      'Breakcore study',
      'Hyperpop playlist',
      'Happy Hardcore Classics',
      '174 to 170 BPM running',
      '200 BPM workout',
      'Sprint 180bpm',
      'Drum & Bass Mix',
      'Drum&Bass',
      "Drum 'n' Bass classics",
      'D&B rollers',
      'Lorelei',
    ]) {
      expect(estimateBpmTier(title), title).toBe('spin');
    }
  });

  it('matches whole words only', () => {
    expect(estimateBpmTier('The Most Popular Piano Pieces')).toBe('normal'); // "pop" inside "popular"
    expect(estimateBpmTier('Breakfast Jazz')).toBe('normal'); // "fast" inside "breakfast"
    expect(estimateBpmTier('Greenhouse ambience')).toBe('normal'); // "house" inside "greenhouse"
    expect(estimateBpmTier('1140 bpm')).toBe('normal');
    expect(estimateBpmTier('120 BPM chill')).toBe('normal');
  });
});

describe('estimateBpmTier — ADOFAI & other languages', () => {
  it('spins for ADOFAI tracks', () => {
    for (const title of [
      'ADOFAI - Final Boss',
      'adofai custom level',
      'A Dance of Fire and Ice OST',
      '얼불춤 커스텀 맵',
      '얼음과 불의 춤 OST',
      '冰与火之舞 曲目',
    ]) {
      expect(estimateBpmTier(title), title).toBe('spin');
    }
  });

  it('detects very fast tracks in Japanese / Chinese / Korean / Russian', () => {
    for (const title of [
      '【ナイトコア】千本桜',
      'ユーロビート メドレー',
      'ハードスタイル作業用BGM',
      '夜叉 高速ver.',
      '倍速で聴く名曲',
      '夜核 合集',
      '极速 电音',
      '나이트코어 모음',
      '드럼앤베이스 믹스',
      'ФОНК 2026',
      'Nightcoreメドレー',
      '１７０ＢＰＭ ランニング',
    ]) {
      expect(estimateBpmTier(title), title).toBe('spin');
    }
  });

  it('detects upbeat tracks in other languages', () => {
    for (const title of [
      'ダンスミュージック 作業用',
      'J-POP リミックス',
      'アップテンポな曲',
      '抖音 电音 舞曲',
      '劲爆 DJ 混音',
      '動感 流行音樂',
      '신나는 댄스 음악',
      '케이팝 리믹스',
      'Música para bailar - Baile Funk',
      'Dança Brasileira',
      'Musique de danse rapide',
      'Tanz Mix',
      'Joget Koplo Terbaru',
      'Senam Pagi',
      'Танцы 2026',
      'Русский ремикс',
      'EDMメドレー',
      'ＥＤＭ ＭＩＸ',
    ]) {
      expect(estimateBpmTier(title), title).toBe('bounce');
    }
  });

  it('avoids false matches', () => {
    expect(estimateBpmTier('テクノロジーの未来')).toBe('normal'); // technology, not techno
    expect(estimateBpmTier('雨の日のピアノ')).toBe('normal');
    expect(estimateBpmTier('安静的钢琴曲')).toBe('normal');
    expect(estimateBpmTier('잔잔한 피아노')).toBe('normal');
    expect(estimateBpmTier('Popular piano')).toBe('normal');
    expect(estimateBpmTier('Populárne piesne')).toBe('normal'); // accented letters still count as word chars
    expect(estimateBpmTier('Популярные песни')).toBe('normal');
  });
});

describe('resolveDanceMode', () => {
  const base = { provider: 'youtube' as const, isPlaying: true, muted: false, masterVolume: 60, title: 'Phonk Mix' };

  it('dances only for audible playback (YouTube or the OST)', () => {
    expect(resolveDanceMode(base)).toBe('spin');
    expect(resolveDanceMode({ ...base, provider: 'default', title: 'PomoPond OST' })).toBe('normal');
    expect(resolveDanceMode({ ...base, provider: 'default', title: 'Lorelei' })).toBe('spin');
    expect(resolveDanceMode({ ...base, provider: 'default', title: 'Lorelei', muted: true })).toBe('normal');
    expect(resolveDanceMode({ ...base, isPlaying: false })).toBe('normal');
    expect(resolveDanceMode({ ...base, muted: true })).toBe('normal');
    expect(resolveDanceMode({ ...base, masterVolume: 0 })).toBe('normal');
  });
});
