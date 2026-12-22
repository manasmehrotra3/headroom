import { desc } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import * as ImagePicker from 'expo-image-picker';
import { Stack } from 'expo-router';
import { Alert, Image, Text, View } from 'react-native';

import { db } from '@/db/client';
import { addProgressPhoto, deleteProgressPhoto } from '@/db/repos/photoRepo';
import { progressPhotos } from '@/db/schema';
import { Body, Button, Card, Screen, Title } from '@/ui/components';
import { formatShortDate } from '@/ui/format';
import { M3Enter, M3Pressable, hapticSuccess } from '@/ui/motion';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

/** Progress photos kept in the app's private folder. Never uploaded, not in backups. */
export default function PhotosScreen() {
  const { data: photos } = useLiveQuery(db.select().from(progressPhotos).orderBy(desc(progressPhotos.date), desc(progressPhotos.id)));

  const pick = async (fromCamera: boolean) => {
    if (fromCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return;
    }
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    if (result.canceled || !result.assets[0]) return;
    await addProgressPhoto(result.assets[0].uri);
    hapticSuccess();
  };

  const confirmDelete = (id: number) =>
    Alert.alert('Delete this photo?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void deleteProgressPhoto(id) },
    ]);

  return (
    <>
      <Stack.Screen options={{ title: 'Progress photos' }} />
      <Screen edges={['bottom']}>
        <M3Enter index={0}>
          <Title subtitle="Stored only on this phone. Same spot, same light, same time of day makes them comparable.">Photos</Title>
          <View style={{ flexDirection: 'row', gap: space.sm, marginBottom: space.md }}>
            <View style={{ flex: 1 }}>
              <Button label="Take photo" onPress={() => void pick(true)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button variant="secondary" label="Pick from gallery" onPress={() => void pick(false)} />
            </View>
          </View>
        </M3Enter>

        {photos.length > 0 ? (
          <M3Enter index={1}>
            <View style={styles.grid}>
              {photos.map((p) => (
                <M3Pressable key={p.id} onLongPress={() => confirmDelete(p.id)} haptic="tap" scaleTo={0.97} style={styles.cell}>
                  <Image source={{ uri: p.uri }} style={styles.image} />
                  <View style={styles.datePill}>
                    <Text style={styles.date}>{formatShortDate(p.date)}</Text>
                  </View>
                </M3Pressable>
              ))}
            </View>
            <Body dim>Long-press a photo to delete it.</Body>
          </M3Enter>
        ) : (
          <Card tone="low">
            <Body dim>No photos yet.</Body>
          </Card>
        )}
      </Screen>
    </>
  );
}

const styles = themedStyles(() => ({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md },
  cell: { width: '48.4%', backgroundColor: colors.surface, borderRadius: radius.xl, padding: space.xs, gap: space.xs },
  image: { width: '100%', aspectRatio: 3 / 4, borderRadius: radius.lg, backgroundColor: colors.surfaceHigh },
  datePill: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: colors.surfaceHigh },
  date: { color: colors.onSurfaceVariant, fontSize: font.caption + 1, ...typeface('bodyMedium') },
}));
