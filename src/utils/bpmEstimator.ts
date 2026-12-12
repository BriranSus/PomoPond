import { DanceMode } from '../types';

/**
 * Auto-BPM (Beta 0.3.0-A): estimates how fast the playing track is from its title.
 * There is deliberately no manual BPM slider / tap tempo — the tier comes only from keywords.
 *
 * Latin / Cyrillic / Greek keywords match case-insensitively on word boundaries, so "pop"
 * matches "K-Pop" and "Pop Hits" but not "popular", and "fast" does not match "breakfast".
 * Japanese / Chinese / Korean keywords match anywhere in the title, because those scripts
 * don't put spaces between words. Titles are NFKC-normalized first, so full-width text
 * ("ＥＤＭ", "１７０ＢＰＭ") and half-width katakana match too.
 * Very-high-BPM keywords are checked first ("hyperpop" → spin, never bounce).
 */

const SPIN_KEYWORDS = [
  'eurobeat',
  'phonk',
  'dnb',
  'drum and bass',
  'nightcore',
  'speedcore',
  'hardstyle',
  'breakcore',
  'hyperpop',
  'happy hardcore',
  // A Dance of Fire and Ice — rhythm game known for very fast tracks
  'adofai',
  'a dance of fire and ice',
  // PomoPond's own high-BPM secret OST track
  'lorelei',
  // Russian
  'фонк',
  'найткор',
] as const;

const BOUNCE_KEYWORDS = [
  'edm',
  'house',
  'synthwave',
  'electro',
  'pop',
  'remix',
  'disco',
  'dance',
  'workout',
  'upbeat',
  'funk',
  'future bass',
  'techno',
  'fast',
  // Spanish / Portuguese / Italian
  'baile',
  'bailando',
  'danza',
  'dança',
  'rápido',
  'rapido',
  // French / German
  'danse',
  'rapide',
  'tanz',
  'tanzen',
  'schnell',
  // Indonesian / Malay
  'joget',
  'koplo',
  'senam',
  'cepat',
  // Russian
  'ремикс',
  'диско',
  'танцы',
  'танцевальная',
  'танцевальные',
  'хаус',
  'техно',
] as const;

/** Japanese / Chinese / Korean very-high-BPM keywords (substring match, regex snippets). */
const SPIN_CJK = [
  // Japanese
  'ナイトコア',
  'ユーロビート',
  'スピードコア',
  'ハードスタイル',
  'ブレイクコア',
  'ハイパーポップ',
  'ドラムンベース',
  'ハッピーハードコア',
  'フォンク',
  '高速', // also Chinese; "高速ver." = sped-up version
  '倍速',
  '爆速',
  // Chinese
  '夜核',
  '欧陆节拍',
  '歐陸節拍',
  '鼓打贝斯',
  '鼓打貝斯',
  '极速',
  '極速',
  '加速版',
  '冰与火之舞',
  '冰與火之舞',
  // Korean
  '나이트코어',
  '유로비트',
  '하드스타일',
  '브레이크코어',
  '드럼앤베이스',
  '하이퍼팝',
  '폰크',
  '초고속',
  '얼불춤',
  '얼음과\\s*불의\\s*춤',
];

/** Japanese / Chinese / Korean upbeat keywords (substring match, regex snippets). */
const BOUNCE_CJK = [
  // Japanese
  'ダンス',
  'ポップ',
  'リミックス',
  'ディスコ',
  'ハウス',
  'テクノ(?!ロジ)', // not "テクノロジー" (technology)
  'エレクトロ',
  'シンセウェイブ',
  'ファンク',
  'ワークアウト',
  'アップテンポ',
  'ノリノリ',
  // Chinese
  '电音',
  '電音',
  '舞曲',
  '劲爆',
  '勁爆',
  '动感',
  '動感',
  '混音',
  '迪斯科',
  '迪斯可',
  '嗨曲',
  '蹦迪',
  '流行音乐',
  '流行音樂',
  '快节奏',
  '快節奏',
  // Korean
  '댄스',
  '리믹스',
  '케이팝',
  '디스코',
  '하우스',
  '테크노',
  '일렉트로',
  '업템포',
  '신나는',
];

/** Explicit tempos in a title ("170 BPM", "140bpm") — 160-200 spin, 130-150 bounce. */
const SPIN_BPMS = [160, 170, 180, 190, 200];
const BOUNCE_BPMS = [130, 140, 150];

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Letters / digits that continue a word (CJK characters deliberately don't count). */
const WORD_CHAR = '[\\p{Script=Latin}\\p{Script=Cyrillic}\\p{Script=Greek}\\p{Nd}]';

function keywordPattern(keywords: readonly string[], extra: string[] = []): RegExp {
  const alternatives = keywords.map((k) => {
    const escaped = escapeRegExp(k);
    // Phrases: spaces also match hyphens/underscores ("future_bass", "happy-hardcore").
    // Single words also match their plural ("Remixes", "EDMs").
    return k.includes(' ') ? escaped.replace(/ /g, '[\\s_-]+') : `${escaped}(?:e?s)?`;
  });
  return new RegExp(
    `(?:^|(?!${WORD_CHAR}).)(?:${[...alternatives, ...extra].join('|')})(?=$|(?!${WORD_CHAR}).)`,
    'iu'
  );
}

function substringPattern(snippets: readonly string[]): RegExp {
  return new RegExp(snippets.join('|'), 'u');
}

/** "Drum & Bass", "Drum&Bass", "Drum 'n' Bass", "drum-n-bass", "D&B". */
const DRUM_AND_BASS_VARIANTS = [
  "drum[\\s_-]*(?:&|n|'n'|’n’|'n|n')[\\s_-]*bass",
  'd\\s*&\\s*b',
];

function bpmPattern(bpms: number[]): RegExp {
  return new RegExp(`(?:^|[^0-9])(?:${bpms.join('|')})\\s*bpm(?=$|[^a-z0-9])`, 'i');
}

const SPIN_RE = keywordPattern(SPIN_KEYWORDS, DRUM_AND_BASS_VARIANTS);
const BOUNCE_RE = keywordPattern(BOUNCE_KEYWORDS);
const SPIN_CJK_RE = substringPattern(SPIN_CJK);
const BOUNCE_CJK_RE = substringPattern(BOUNCE_CJK);
const SPIN_BPM_RE = bpmPattern(SPIN_BPMS);
const BOUNCE_BPM_RE = bpmPattern(BOUNCE_BPMS);

/** Estimates the BPM tier of a track from its title. */
export function estimateBpmTier(title: string | null | undefined): DanceMode {
  const text = (title ?? '').normalize('NFKC').trim();
  if (!text) return 'normal';
  if (SPIN_RE.test(text) || SPIN_CJK_RE.test(text) || SPIN_BPM_RE.test(text)) return 'spin';
  if (BOUNCE_RE.test(text) || BOUNCE_CJK_RE.test(text) || BOUNCE_BPM_RE.test(text)) {
    return 'bounce';
  }
  return 'normal';
}

/**
 * The live dance mode: only playback that is actually audible can make fish dance (pause and
 * mute always mean 'normal'). Works for both sources: YouTube titles go through the keyword
 * estimator, and so do the OST tracks — the main "PomoPond OST" stays 'normal' while the
 * high-BPM secret track "Lorelei" spins.
 */
export function resolveDanceMode(input: {
  provider: 'default' | 'youtube';
  isPlaying: boolean;
  muted: boolean;
  masterVolume: number;
  title: string | null | undefined;
}): DanceMode {
  if (!input.isPlaying || input.muted || input.masterVolume <= 0) return 'normal';
  return estimateBpmTier(input.title);
}
