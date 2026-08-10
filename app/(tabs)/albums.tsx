import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import {
  Dimensions,
  FlatList,
  RefreshControl,
  StyleSheet,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AlbumCard } from '../../src/features/library/AlbumCard';
import { useLibrary } from '../../src/features/library/LibraryProvider';
import { SearchButton } from '../../src/features/search/SearchButton';
import { LibraryStateView } from '../../src/features/library/LibraryStateView';
import { UNKNOWN_ARTIST, type Album } from '../../src/types/track';
import { ScreenHeader } from '../../src/ui/components/ScreenHeader';
import {
  MINI_PLAYER_HEIGHT,
  spacing,
  useTheme,
  useThemedStyles,
  type Theme,
} from '../../src/ui/theme';

const COLUMNS = 2;

/** Card width derived from the screen so the grid fits any device. */
const CARD_SIZE =
  (Dimensions.get('window').width - spacing.lg * 2 - spacing.md * (COLUMNS - 1)) / COLUMNS;

export default function AlbumsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { status, albums, isRefreshing, rescan } = useLibrary();

  const hasContent = status === 'ready' && albums.length > 0;

  const handlePress = useCallback(
    (album: Album) => {
      // Identity travels as params rather than an index, so the screen survives a
      // rescan reordering the list.
      router.push({
        pathname: '/album',
        params: { title: album.title, artist: album.artist ?? UNKNOWN_ARTIST },
      });
    },
    [router],
  );

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<Album>) => (
      <AlbumCard album={item} size={CARD_SIZE} onPress={handlePress} />
    ),
    [handlePress],
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScreenHeader
        title="Albums"
        subtitle={hasContent ? `${albums.length} ${albums.length === 1 ? 'album' : 'albums'}` : null}
        action={<SearchButton />}
      />

      <View style={styles.content}>
        <LibraryStateView emptyMessage="No albums yet — once we find music on this device, it'll be grouped here." />

        {hasContent ? (
          <FlatList
            data={albums}
            keyExtractor={(album) => album.key}
            renderItem={renderItem}
            numColumns={COLUMNS}
            columnWrapperStyle={styles.column}
            contentContainerStyle={[
              styles.grid,
              { paddingBottom: MINI_PLAYER_HEIGHT + theme.spacing.xxl },
            ]}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={() => void rescan()}
                tintColor={theme.colors.primary}
                colors={[theme.colors.primary]}
                progressBackgroundColor={theme.colors.surfaceContainerHigh}
              />
            }
            initialNumToRender={8}
            removeClippedSubviews
          />
        ) : null}
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.colors.surfaceContainerLowest,
    },
    content: {
      flex: 1,
    },
    grid: {
      paddingHorizontal: theme.spacing.lg,
      gap: theme.spacing.lg,
    },
    column: {
      gap: theme.spacing.md,
    },
  });
