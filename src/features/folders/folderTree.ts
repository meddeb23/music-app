import { ancestorPaths, folderName, parentFolder } from '../../utils/path';

/**
 * Turns the flat list of folders that contain music into a navigable tree.
 *
 * The database only knows about *leaf* folders — the directories files actually
 * live in. A browsable tree needs the intermediate directories too, and each of
 * those needs a count that includes everything beneath it, so a folder whose
 * music is three levels down still shows as non-empty.
 */

/** One folder that directly contains at least one track. */
export type FolderStat = {
  path: string;
  trackCount: number;
  totalDuration: number;
};

export type FolderNode = {
  path: string;
  /** Just this folder's own name, for display. */
  name: string;
  /** Tracks sitting directly in this folder. */
  directTrackCount: number;
  /** Tracks here plus everywhere below. What the UI should show. */
  totalTrackCount: number;
  /** Combined duration of `totalTrackCount` tracks, in seconds. */
  totalDuration: number;
  /** Immediate child folder paths, sorted by name. */
  children: string[];
};

export type FolderTree = {
  /** Every node, keyed by path. */
  nodes: Map<string, FolderNode>;
  /**
   * Where browsing starts. Not the filesystem root — see `findRoots`.
   */
  roots: string[];
};

/**
 * Builds the tree from the folders that contain music.
 *
 * Intermediate directories are synthesised from each leaf's ancestor chain, so a
 * folder never appears without its parents.
 */
export function buildFolderTree(stats: FolderStat[]): FolderTree {
  const nodes = new Map<string, FolderNode>();

  const ensure = (path: string): FolderNode => {
    let node = nodes.get(path);
    if (!node) {
      node = {
        path,
        name: folderName(path),
        directTrackCount: 0,
        totalTrackCount: 0,
        totalDuration: 0,
        children: [],
      };
      nodes.set(path, node);
    }
    return node;
  };

  // Create every node along every leaf's path, and link parents to children.
  for (const stat of stats) {
    for (const ancestor of ancestorPaths(stat.path)) {
      ensure(ancestor);
      const parent = parentFolder(ancestor);
      if (parent === null) continue;

      const parentNode = ensure(parent);
      if (!parentNode.children.includes(ancestor)) {
        parentNode.children.push(ancestor);
      }
    }

    const leaf = ensure(stat.path);
    leaf.directTrackCount += stat.trackCount;
  }

  // Roll counts upward: each leaf's totals credit it and all of its ancestors.
  for (const stat of stats) {
    for (const ancestor of ancestorPaths(stat.path)) {
      const node = nodes.get(ancestor);
      if (!node) continue;
      node.totalTrackCount += stat.trackCount;
      node.totalDuration += stat.totalDuration;
    }
  }

  for (const node of nodes.values()) {
    node.children.sort((a, b) =>
      folderName(a).localeCompare(folderName(b), undefined, { sensitivity: 'base' }),
    );
  }

  return { nodes, roots: findRoots(nodes) };
}

/**
 * Picks where browsing should start.
 *
 * Starting at the filesystem root would make the user tap through
 * `/storage` → `/emulated` → `/0` before seeing anything, so single-child
 * directories that hold no music of their own are skipped. The walk stops as soon
 * as a directory either contains tracks directly or branches — that's the first
 * point where there's a real choice to make.
 *
 * Returns several roots when music lives on more than one volume.
 */
function findRoots(nodes: Map<string, FolderNode>): string[] {
  // Top-level nodes are the ones with no parent present in the tree.
  const topLevel = [...nodes.values()]
    .filter((node) => {
      const parent = parentFolder(node.path);
      return parent === null || !nodes.has(parent);
    })
    .map((node) => node.path);

  const roots: string[] = [];

  for (const start of topLevel) {
    let current = start;

    for (;;) {
      const node = nodes.get(current);
      if (!node) break;
      // Stop at anything interesting: music here, or a branch point.
      if (node.directTrackCount > 0 || node.children.length !== 1) break;
      current = node.children[0]!;
    }

    roots.push(current);
  }

  return roots.sort((a, b) =>
    folderName(a).localeCompare(folderName(b), undefined, { sensitivity: 'base' }),
  );
}

/** A node's children resolved to nodes, already sorted. */
export function childNodes(tree: FolderTree, path: string): FolderNode[] {
  const node = tree.nodes.get(path);
  if (!node) return [];
  return node.children
    .map((child) => tree.nodes.get(child))
    .filter((child): child is FolderNode => child !== undefined);
}

/**
 * Breadcrumb trail from the containing root down to `path`.
 *
 * Trimmed to start at whichever root `path` sits under, so the crumbs match what
 * the user actually navigated rather than exposing `/storage/emulated/0`.
 */
export function breadcrumbs(tree: FolderTree, path: string): FolderNode[] {
  const chain = ancestorPaths(path)
    .map((ancestor) => tree.nodes.get(ancestor))
    .filter((node): node is FolderNode => node !== undefined);

  const rootIndex = chain.findIndex((node) => tree.roots.includes(node.path));
  return rootIndex > 0 ? chain.slice(rootIndex) : chain;
}
