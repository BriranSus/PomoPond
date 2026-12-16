import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { APP_VERSION, getUnseenPatchNotes, PATCH_NOTES, PatchNote } from './patchNotes';

const pkg = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../package.json', import.meta.url)), 'utf8')
) as { version: string };

describe('patch notes', () => {
  it('the newest entry is for the version in package.json (add notes when you bump it)', () => {
    expect(PATCH_NOTES[0].version).toBe(pkg.version);
    expect(APP_VERSION).toBe(pkg.version);
  });

  it('versions are unique and every entry has content', () => {
    expect(new Set(PATCH_NOTES.map((n) => n.version)).size).toBe(PATCH_NOTES.length);
    for (const note of PATCH_NOTES) {
      expect(note.sections.length, note.version).toBeGreaterThan(0);
      for (const section of note.sections) {
        expect(section.heading.trim(), note.version).toBeTruthy();
        expect(section.items.length, `${note.version} / ${section.heading}`).toBeGreaterThan(0);
        for (const item of section.items) expect(item.trim()).toBeTruthy();
      }
      if (note.date) expect(note.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

describe('getUnseenPatchNotes', () => {
  const notes: PatchNote[] = ['0.5.0', '0.4.0', '0.3.1', '0.3.0'].map((version) => ({
    version,
    sections: [{ heading: 'New', items: [`stuff in ${version}`] }],
  }));
  const versions = (list: PatchNote[]) => list.map((n) => n.version);

  it('shows nothing when this version was already seen', () => {
    expect(getUnseenPatchNotes('0.4.0', '0.4.0', notes)).toEqual([]);
  });

  it('shows every version released since the last one seen', () => {
    expect(versions(getUnseenPatchNotes('0.3.0', '0.4.0', notes))).toEqual(['0.4.0', '0.3.1']);
    expect(versions(getUnseenPatchNotes('0.3.1', '0.4.0', notes))).toEqual(['0.4.0']);
  });

  it('first visit or unknown version: only the current notes', () => {
    expect(versions(getUnseenPatchNotes(null, '0.4.0', notes))).toEqual(['0.4.0']);
    expect(versions(getUnseenPatchNotes('0.0.9', '0.4.0', notes))).toEqual(['0.4.0']);
  });

  it('never shows notes written ahead for a future version', () => {
    expect(versions(getUnseenPatchNotes('0.3.0', '0.3.1', notes))).toEqual(['0.3.1']);
  });

  it('a build without notes shows nothing', () => {
    expect(getUnseenPatchNotes(null, '9.9.9', notes)).toEqual([]);
  });
});
