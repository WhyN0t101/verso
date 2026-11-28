import {beforeEach, describe, expect, it, vi} from 'vitest';
import * as THREE from 'three';
import {createWallBuilder, innerWidthFor, type WallBuilderDeps} from '../src/scene/wallBuild';
import type {Entry} from '../src/scene/entry';
import type {Wood} from '../src/scene/wood';
import {generateBooks} from '../src/dev/seedBooks';

// Shelf objects are glTF models fetched over the network; the builder's own work is what is under test here.
vi.mock('../src/scene/assets', () => ({
  loadModel: () => new Promise(() => undefined),
  contactShadow: () => new THREE.Object3D(),
}));

function deps(): WallBuilderDeps & {frame: THREE.Group; bookRoot: THREE.Group; entries: Map<string, Entry>; pickables: THREE.Mesh[]} {
  const wood = {
    woodMat: new THREE.MeshStandardMaterial(),
    backMat: new THREE.MeshStandardMaterial(),
    rowShade: new THREE.MeshBasicMaterial(),
    pagesTex: new THREE.Texture(),
  } as unknown as Wood; // test double: the builder reads only these four fields
  return {frame: new THREE.Group(), bookRoot: new THREE.Group(), decorRoot: new THREE.Group(), entries: new Map(), pickables: [], wood, maxAniso: 1, dirty: vi.fn()};
}

const INNER = innerWidthFor(1);
let d: ReturnType<typeof deps>;
beforeEach(() => {
  d = deps();
});

describe('createWallBuilder', () => {
  it('makes one entry, one pickable mesh and one group per book, with the case it stands in', () => {
    const books = generateBooks(40);
    const built = createWallBuilder(d).build(books, false, INNER);
    expect(d.entries.size).toBe(40);
    expect(d.pickables).toHaveLength(40);
    expect(d.bookRoot.children).toHaveLength(40);
    expect(built.first).toBe(true);
    for (const b of books) expect(d.entries.get(b.id)?.caseIndex).toBe(built.wall.caseOf.get(b.id));
    for (const m of d.pickables) expect(typeof m.userData.id).toBe('string');
  });

  it('starts every book at its home place, and four material slots as packBookFaces expects', () => {
    createWallBuilder(d).build(generateBooks(5), false, INNER);
    for (const e of d.entries.values()) {
      expect(e.grp.position.distanceTo(e.home)).toBe(0);
      expect(e.mats).toHaveLength(4);
      // The three paper faces share one material.
      expect(e.mats[3]).toBeInstanceOf(THREE.MeshStandardMaterial);
    }
  });

  it('keeps a book where it was on a rebuild, so an edit does not make it jump', () => {
    const books = generateBooks(12);
    const builder = createWallBuilder(d);
    builder.build(books, false, INNER);
    const first = books[0];
    expect(first).toBeDefined();
    const moved = d.entries.get(first?.id ?? '');
    moved?.grp.position.set(1.5, 2.5, 3.5);
    moved?.grp.scale.setScalar(1.7);
    const again = builder.build(books, false, INNER);
    const after = d.entries.get(first?.id ?? '');
    expect(after).not.toBe(moved);
    expect(after?.grp.position.toArray()).toEqual([1.5, 2.5, 3.5]);
    expect(after?.grp.scale.x).toBe(1.7);
    expect(again.first).toBe(false);
  });

  it('frees what it replaces: no stale groups, pickables or entries, and old geometry is disposed', () => {
    const books = generateBooks(10);
    const builder = createWallBuilder(d);
    builder.build(books, false, INNER);
    const oldGeo = d.pickables.map((m) => m.geometry);
    const disposed = oldGeo.map((g) => vi.spyOn(g, 'dispose'));
    builder.build(books.slice(0, 6), false, INNER);
    expect(d.entries.size).toBe(6);
    expect(d.pickables).toHaveLength(6);
    expect(d.bookRoot.children).toHaveLength(6);
    for (const spy of disposed) expect(spy).toHaveBeenCalled();
  });

  it('builds the wall: a merged wood mesh per bookcase and heights that frame each case', () => {
    const built = createWallBuilder(d).build(generateBooks(120), false, INNER);
    const cases = built.wall.cases.length;
    expect(cases).toBeGreaterThan(1);
    expect(built.caseView).toHaveLength(cases);
    expect(built.tops).toHaveLength(cases);
    const woodMeshes = d.frame.children.filter((m) => m instanceof THREE.Mesh && m.material === d.wood.woodMat);
    expect(woodMeshes).toHaveLength(cases);
    expect(built.pitch).toBeGreaterThan(INNER);
  });

  it('puts the same shelf out for the same books', () => {
    const books = generateBooks(30);
    const a = createWallBuilder(d).build(books, false, INNER);
    const d2 = deps();
    const b = createWallBuilder(d2).build(books, false, INNER);
    expect(b.sectionsKey).toBe(a.sectionsKey);
    expect([...d2.entries.values()].map((e) => e.home.toArray())).toEqual([...d.entries.values()].map((e) => e.home.toArray()));
  });
});
