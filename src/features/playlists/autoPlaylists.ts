import { Ionicons } from '@expo/vector-icons';

import {
  getFavouriteTracks,
  getMostPlayedTracks,
  getRecentlyAddedTracks,
  getRecentlyPlayedTracks,
} from '../../services/db/playlistRepository';
import type { AutoPlaylistId, Track } from '../../types/track';

/**
 * The playlists the app derives rather than ones the user builds.
 *
 * Defined as data so the Playlists tab and the detail screen agree on names,
 * icons, and queries without duplicating any of it.
 */
export type AutoPlaylist = {
  id: AutoPlaylistId;
  name: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
  load: () => Promise<Track[]>;
};

export const AUTO_PLAYLISTS: AutoPlaylist[] = [
  {
    id: 'favourites',
    name: 'Favourites',
    description: 'Tracks you marked with a heart',
    icon: 'heart',
    load: getFavouriteTracks,
  },
  {
    id: 'recentlyAdded',
    name: 'Recently added',
    description: 'Newest files on this device',
    icon: 'sparkles',
    load: () => getRecentlyAddedTracks(100),
  },
  {
    id: 'mostPlayed',
    name: 'Most played',
    description: 'What you come back to',
    icon: 'flame',
    load: () => getMostPlayedTracks(100),
  },
  {
    id: 'recentlyPlayed',
    name: 'Recently played',
    description: 'Your listening history',
    icon: 'time',
    load: () => getRecentlyPlayedTracks(100),
  },
];

export function getAutoPlaylist(id: string): AutoPlaylist | null {
  return AUTO_PLAYLISTS.find((playlist) => playlist.id === id) ?? null;
}
