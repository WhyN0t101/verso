import {describe, expect, it} from 'vitest';
import {shelfKeyAction, type KeyContext, type KeyTarget} from '../src/keymap';

const press = (key: string, mods: Partial<{altKey: boolean; ctrlKey: boolean; metaKey: boolean}> = {}) => ({key, altKey: false, ctrlKey: false, metaKey: false, ...mods});
const free: KeyContext = {listMode: false, selecting: false, overlayOpen: false};
const page: KeyTarget = {editable: false, control: false, inPanel: false};

describe('shelfKeyAction', () => {
  it('maps the arrows, page keys and Home when focus is on the page or the canvas', () => {
    expect(shelfKeyAction(press('ArrowRight'), page, free)).toBe('right');
    expect(shelfKeyAction(press('ArrowLeft'), null, free)).toBe('left');
    expect(shelfKeyAction(press('ArrowUp'), page, free)).toBe('up');
    expect(shelfKeyAction(press('ArrowDown'), page, free)).toBe('down');
    expect(shelfKeyAction(press('PageDown'), page, free)).toBe('caseNext');
    expect(shelfKeyAction(press('PageUp'), page, free)).toBe('casePrev');
    expect(shelfKeyAction(press('Home'), page, free)).toBe('home');
  });

  it('ignores other keys and any key with a modifier', () => {
    expect(shelfKeyAction(press('a'), page, free)).toBeNull();
    expect(shelfKeyAction(press('ArrowRight', {ctrlKey: true}), page, free)).toBeNull();
    expect(shelfKeyAction(press('ArrowRight', {metaKey: true}), page, free)).toBeNull();
    expect(shelfKeyAction(press('Home', {altKey: true}), page, free)).toBeNull();
  });

  it('leaves fields alone, even inside the panel (notes)', () => {
    expect(shelfKeyAction(press('ArrowLeft'), {editable: true, control: false, inPanel: false}, free)).toBeNull();
    expect(shelfKeyAction(press('ArrowLeft'), {editable: true, control: false, inPanel: true}, free)).toBeNull();
  });

  it('leaves a button or link alone, except inside the panel where focus sits after an open', () => {
    expect(shelfKeyAction(press('ArrowRight'), {editable: false, control: true, inPanel: false}, free)).toBeNull();
    expect(shelfKeyAction(press('ArrowRight'), {editable: false, control: true, inPanel: true}, free)).toBe('right');
  });

  it('does nothing in list view, in Select mode or with a dialog open', () => {
    for (const ctx of [{...free, listMode: true}, {...free, selecting: true}, {...free, overlayOpen: true}]) expect(shelfKeyAction(press('ArrowRight'), page, ctx)).toBeNull();
  });
});
