import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { getFolderStats } from '../../services/db/folderRepository';
import { buildFolderTree, type FolderTree } from './folderTree';

/**
 * Loads the folder tree from the database.
 *
 * Rebuilt on focus rather than cached globally: a rescan can add or remove
 * folders, and rebuilding a few hundred nodes is far cheaper than the
 * invalidation logic a shared cache would need.
 */
export function useFolderTree(): { tree: FolderTree | null; reload: () => void } {
  const [tree, setTree] = useState<FolderTree | null>(null);

  const load = useCallback(async () => {
    try {
      setTree(buildFolderTree(await getFolderStats()));
    } catch {
      // An empty tree renders the empty state, which is the right outcome here.
      setTree(buildFolderTree([]));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const reload = useCallback(() => {
    void load();
  }, [load]);

  return { tree, reload };
}
