import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ARTIST_ROW_HEIGHT, ArtistRow } from '../../src/features/library/ArtistRow';
import { useLibrary } from '../../src/features/library/LibraryProvider';
import { SearchButton } from '../../src/features/search/SearchButton';
import { LibraryStateView } from '../../src/features/library/LibraryStateView';
import type { Artist } from '../../src/types/track';
import { ScreenHeader } from '../../src/ui/components/ScreenHeader';
import { MINI_PLAYER_HEIGHT, useTheme, useThemedStyles, type Theme } from '../../src/ui/theme';

export default function ArtistsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { status, artists, isRefreshing, rescan } = useLibrary();

  const hasContent = status === 'ready' && artists.length > 0;

  const handlePress = useCallback(
    (artist: Artist) => {
      router.push({ pathname: '/artist', params: { name: artist.name } });
    },
    [router],
  );

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<Artist>) => <ArtistRow artist={item} onPress={handlePress} />,
    [handlePress],
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScreenHeader
        title="Artists"
        subtitle={
          hasContent ? `${artists.length} ${artists.length === 1 ? 'artist' : 'artists'}` : null
        }
        action={<SearchButton />}
      />

      <View style={styles.content}>
        <LibraryStateView emptyMessage="No artists yet — once we find music on this device, it'll be grouped here." />

        {hasContent ? (
          <FlatList
            data={artists}
            keyExtractor={(artist) => artist.name}
            renderItem={renderItem}
            getItemLayout={(_data, index) => ({
              length: ARTIST_ROW_HEIGHT,
              offset: ARTIST_ROW_HEIGHT * index,
              index,
            })}
            contentContainerStyle={{ paddingBottom: MINI_PLAYER_HEIGHT + theme.spacing.xxl }}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={() => void rescan()}
                tintColor={theme.colors.primary}
                colors={[theme.colors.primary]}
                progressBackgroundColor={theme.colors.surfaceContainerHigh}
              />
            }
            initialNumToRender={12}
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
  });
