import { describe, expect, it } from 'vitest';
import { parseYouTubeUrl } from './providers/YouTubeProvider';
import { classifyApiError, decodeHtmlEntities, normalizeQuery } from './youtubeSearch';

describe('parseYouTubeUrl', () => {
  it.each([
    ['https://www.youtube.com/watch?v=jfKfPfyJRdk', { videoId: 'jfKfPfyJRdk' }],
    ['youtu.be/jfKfPfyJRdk', { videoId: 'jfKfPfyJRdk' }],
    ['https://music.youtube.com/watch?v=jfKfPfyJRdk&list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG', { videoId: 'jfKfPfyJRdk', listId: 'PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG' }],
    ['https://www.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG', { listId: 'PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG' }],
    ['https://www.youtube.com/shorts/jfKfPfyJRdk', { videoId: 'jfKfPfyJRdk' }],
    ['https://www.youtube.com/live/jfKfPfyJRdk', { videoId: 'jfKfPfyJRdk' }],
  ])('parses %s', (url, expected) => {
    expect(parseYouTubeUrl(url)).toMatchObject(expected);
  });

  it.each(['', 'https://vimeo.com/123', 'https://youtube.com/watch?v=short', 'not a url at all'])(
    'rejects %s',
    (url) => {
      expect(parseYouTubeUrl(url)).toBeNull();
    }
  );
});

describe('YouTube Data API helpers', () => {
  it('classifies quota errors (403 quotaExceeded) separately from other 403s', () => {
    expect(classifyApiError(403, { error: { errors: [{ reason: 'quotaExceeded' }] } })).toBe('quota');
    expect(classifyApiError(403, { error: { errors: [{ reason: 'dailyLimitExceeded' }] } })).toBe('quota');
    expect(classifyApiError(403, { error: { errors: [{ reason: 'accessNotConfigured' }] } })).toBe('forbidden');
    expect(classifyApiError(400, { error: { message: 'API key not valid. Please pass a valid API key.' } })).toBe('invalid_key');
    expect(classifyApiError(400, { error: { errors: [{ reason: 'keyInvalid' }] } })).toBe('invalid_key');
    expect(classifyApiError(404, null)).toBe('not_found');
    expect(classifyApiError(500, null)).toBe('unknown');
  });

  it('decodes HTML entities in API titles', () => {
    expect(decodeHtmlEntities('Rock &amp; Roll &#39;Live&#39; &quot;HD&quot;')).toBe(`Rock & Roll 'Live' "HD"`);
    expect(decodeHtmlEntities('plain')).toBe('plain');
  });

  it('normalizes queries for the session cache', () => {
    expect(normalizeQuery('  Lo-Fi   Beats ')).toBe('lo-fi beats');
  });
});
