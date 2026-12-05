import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Image, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { identifyCake, imageUploadBody, segmentCakePhoto } from '../services/api';
import { COLORS } from '../theme/colors';

const MIN_CROP_EDGE = 160;
const CENTERED = { x: 0.5, y: 0.5 };
/** @type {{ direction: string, x: number, y: number, icon: React.ComponentProps<typeof Ionicons>['name'] }[]} */
const MOVES = [
  { direction: 'left', x: -0.06, y: 0, icon: 'arrow-back' },
  { direction: 'up', x: 0, y: -0.06, icon: 'arrow-up' },
  { direction: 'down', x: 0, y: 0.06, icon: 'arrow-down' },
  { direction: 'right', x: 0.06, y: 0, icon: 'arrow-forward' },
];
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** @param {{width: number, height: number}} photo */
function cropRect(photo, center, scale) {
  const minimum = Math.max(0.2, MIN_CROP_EDGE / Math.min(photo.width, photo.height));
  const fraction = clamp(scale, minimum, 1);
  const width = Math.round(photo.width * fraction);
  const height = Math.round(photo.height * fraction);
  const originX = clamp(Math.round(center.x * photo.width - width / 2), 0, photo.width - width);
  const originY = clamp(Math.round(center.y * photo.height - height / 2), 0, photo.height - height);
  return { originX, originY, width, height };
}

function useReleaseWebPhoto(uri) {
  useEffect(() => () => {
    if (Platform.OS === 'web' && uri?.startsWith('blob:')) URL.revokeObjectURL(uri);
  }, [uri]);
}

/** @param {{ label: string, onPress: () => void, icon?: React.ComponentProps<typeof Ionicons>['name'], primary?: boolean, disabled?: boolean }} props */
function Button({ label, onPress, icon, primary = false, disabled = false }) {
  const color = primary ? COLORS.textWhite : COLORS.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, primary && styles.primary, disabled && styles.disabled]}
    >
      {icon && <Ionicons name={icon} color={color} size={18} />}
      <Text style={[styles.buttonText, { color }]}>{label}</Text>
    </Pressable>
  );
}

async function prepareSourcePhoto(uri) {
  const image = await ImageManipulator.manipulate(uri, { maxWidth: 1600, maxHeight: 1600 }).renderAsync();
  if (Math.min(image.width, image.height) < MIN_CROP_EDGE) {
    throw new Error('Choose a larger photo. Both sides must be at least 160 pixels.');
  }
  return image.saveAsync({ format: SaveFormat.JPEG, compress: 0.9, base64: Platform.OS !== 'web' });
}

async function findPhotoMasks(source) {
  const data = await segmentCakePhoto(await imageUploadBody(source));
  if (!data.cakes.length) {
    throw new Error('No cakes were detected. Adjust the crop or try another photo.');
  }
  return data;
}

/** @param {{ onSave?: (body: FormData | string) => Promise<void>, saving?: boolean, initialPhotoUri?: string, initialSegmentation?: { preview: string, cakes: { id: number, center: number[], color: string, crop: string }[] } }} props */
export function CakePhotoSearch({ onSave, saving = false, initialPhotoUri, initialSegmentation }) {
  const { width: windowWidth } = useWindowDimensions();
  const [source, setSource] = useState(null);
  const [crop, setCrop] = useState(null);
  const [center, setCenter] = useState(CENTERED);
  const [scale, setScale] = useState(0.84);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(initialPhotoUri ? 'Finding cake outlines…' : '');
  const [error, setError] = useState('');
  const [segmentation, setSegmentation] = useState(null);
  const [selectedMask, setSelectedMask] = useState(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const locked = Boolean(busy) || saving;
  useReleaseWebPhoto(source?.uri);
  useReleaseWebPhoto(crop?.uri);

  const viewportWidth = source
    ? Math.min(Math.max(1, windowWidth - 64), 572, 360 * source.width / source.height)
    : 0;
  const viewportHeight = source ? viewportWidth * source.height / source.width : 0;
  const rect = source ? cropRect(source, center, scale) : null;
  const minScale = source ? Math.max(0.2, MIN_CROP_EDGE / Math.min(source.width, source.height)) : 0.2;

  useEffect(() => {
    if (!initialPhotoUri) return;
    let active = true;
    prepareSourcePhoto(initialPhotoUri).then(async (prepared) => {
      if (!active) {
        if (Platform.OS === 'web' && prepared.uri.startsWith('blob:')) URL.revokeObjectURL(prepared.uri);
        return;
      }
      setSource(prepared);
      const data = initialSegmentation ?? await findPhotoMasks(prepared);
      if (!active) return;
      if (!data.cakes.length) throw new Error('No cakes were detected. Adjust the crop or try another photo.');
      setSegmentation(data);
      setSelectedMask(data.cakes[0]);
    }).catch((err) => {
      if (active) setError(err.message || 'Could not prepare the photo.');
    }).finally(() => {
      if (active) setBusy('');
    });
    return () => { active = false; };
  }, [initialPhotoUri, initialSegmentation]);

  async function pickPhoto(camera) {
    setError('');
    try {
      if (camera) {
        const { granted } = await ImagePicker.requestCameraPermissionsAsync();
        if (!granted) throw new Error('Enable camera access to take a cake photo.');
      }
      /** @type {ImagePicker.ImagePickerOptions} */
      const options = { mediaTypes: ['images'] };
      const selection = camera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      if (selection.canceled) return;
      setBusy('Opening photo…');
      const prepared = await prepareSourcePhoto(selection.assets[0].uri);
      setSource(prepared);
      setSegmentation(null);
      setSelectedMask(null);
      setShowOriginal(false);
      setCenter(CENTERED);
      setScale(0.84);
      setCrop(null);
      setResult(null);
      if (onSave) await detectCakes(prepared);
    } catch (err) {
      setError(err.message || 'Could not open the photo.');
    } finally {
      setBusy('');
    }
  }

  async function detectCakes(photo = source) {
    setBusy('Finding cake outlines…');
    setError('');
    setResult(null);
    try {
      const data = await findPhotoMasks(photo);
      setSegmentation(data);
      setSelectedMask(data.cakes[0]);
      setShowOriginal(false);
    } catch (err) {
      setError(err.message || 'Could not find cake outlines. Try manual crop.');
    } finally {
      setBusy('');
    }
  }

  async function previewCrop() {
    setBusy('Preparing crop…');
    setError('');
    try {
      const image = await ImageManipulator.manipulate(source.uri).crop(rect).renderAsync();
      const prepared = await image.saveAsync({
        format: SaveFormat.JPEG, compress: 0.85, base64: Platform.OS !== 'web',
      });
      setCrop(prepared);
      setResult(null);
    } catch {
      setError('Could not crop the photo. Try adjusting the frame.');
    } finally {
      setBusy('');
    }
  }

  async function searchPhoto() {
    setBusy(onSave ? 'Saving reference…' : 'Searching cakes…');
    setError('');
    setResult(null);
    try {
      const body = selectedMask
        ? JSON.stringify({ imageBase64: selectedMask.crop })
        : await imageUploadBody(crop);
      if (onSave) await onSave(body);
      else setResult(await identifyCake(body));
    } catch (err) {
      setError(err.message || (onSave ? 'Could not save this reference.' : 'Could not search for this cake.'));
    } finally {
      setBusy('');
    }
  }

  function move(x, y) {
    setCenter({
      x: clamp(x, rect.width / (2 * source.width), 1 - rect.width / (2 * source.width)),
      y: clamp(y, rect.height / (2 * source.height), 1 - rect.height / (2 * source.height)),
    });
  }

  const box = rect && {
    x: rect.originX * viewportWidth / source.width,
    y: rect.originY * viewportHeight / source.height,
    width: rect.width * viewportWidth / source.width,
    height: rect.height * viewportHeight / source.height,
  };

  return (
    <View style={styles.card}>
      <Text style={styles.copy}>Choose a clear photo. Find cake outlines automatically or adjust the crop by hand.</Text>
      <View style={styles.row}>
        <Button label={source ? 'Choose another photo' : 'Choose photo'} icon="images-outline" disabled={locked} onPress={() => pickPhoto(false)} />
        {Platform.OS !== 'web' && <Button label="Take photo" icon="camera-outline" disabled={locked} onPress={() => pickPhoto(true)} />}
      </View>

      {segmentation && (
        <>
          <Text style={styles.label}>Tap a cake on the photo</Text>
          <View style={[styles.viewport, { width: viewportWidth, height: viewportHeight }]}>
            <Image
              source={{ uri: showOriginal ? source.uri : `data:image/jpeg;base64,${segmentation.preview}` }}
              style={styles.image}
              resizeMode="stretch"
              accessibilityLabel={showOriginal ? 'Original cake photo' : 'Cake photo with outlines'}
            />
            {!showOriginal && segmentation.cakes.map((cake) => (
              <Pressable
                key={cake.id}
                accessibilityRole="button"
                accessibilityLabel={`Select cake ${cake.id}`}
                accessibilityState={{ selected: selectedMask.id === cake.id }}
                disabled={locked}
                onPress={() => { setSelectedMask(cake); setResult(null); }}
                style={[styles.marker, {
                  left: clamp(cake.center[0] * viewportWidth - 17, 0, Math.max(0, viewportWidth - 34)),
                  top: clamp(cake.center[1] * viewportHeight - 17, 0, Math.max(0, viewportHeight - 34)),
                  backgroundColor: cake.color,
                  borderColor: selectedMask.id === cake.id ? '#111' : 'transparent',
                }]}
              >
                <Text style={styles.markerText}>{cake.id}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.row}>
            <Button label={showOriginal ? 'Show outlines' : 'Show original'} disabled={locked} onPress={() => setShowOriginal(!showOriginal)} />
            <Button label="Manual crop" disabled={locked} onPress={() => { setSegmentation(null); setSelectedMask(null); setResult(null); }} />
          </View>
          <Text style={styles.label}>Masked cake {selectedMask.id}</Text>
          <Image source={{ uri: `data:image/jpeg;base64,${selectedMask.crop}` }} accessibilityLabel="Masked cake preview" style={styles.cropPreview} resizeMode="contain" />
          <Button label={onSave ? 'Save reference photo' : 'Search with this mask'} primary disabled={locked} onPress={searchPhoto} />
        </>
      )}

      {source && !crop && !segmentation && (
        <>
          <Button label="Find cake outlines" primary icon="scan-outline" disabled={locked} onPress={() => detectCakes()} />
          <Text style={styles.label}>Adjust the crop</Text>
          <Text style={styles.copy}>Tap the photo to move the frame, or use the arrow buttons.</Text>
          <Pressable
            accessible={false}
            disabled={locked}
            style={[styles.viewport, { width: viewportWidth, height: viewportHeight }]}
            onPress={({ nativeEvent }) => move(nativeEvent.locationX / viewportWidth, nativeEvent.locationY / viewportHeight)}
          >
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Image source={{ uri: source.uri }} style={styles.image} resizeMode="stretch" accessibilityLabel="Photo with crop frame" />
              <View style={[styles.shade, { top: 0, left: 0, right: 0, height: box.y }]} />
              <View style={[styles.shade, { top: box.y + box.height, left: 0, right: 0, bottom: 0 }]} />
              <View style={[styles.shade, { top: box.y, left: 0, width: box.x, height: box.height }]} />
              <View style={[styles.shade, { top: box.y, left: box.x + box.width, right: 0, height: box.height }]} />
              <View style={[styles.frame, { left: box.x, top: box.y, width: box.width, height: box.height }]} />
            </View>
          </Pressable>
          <View style={styles.row}>
            <Button label="Tighter" icon="remove" disabled={locked || scale <= minScale} onPress={() => setScale(clamp(scale - 0.08, minScale, 1))} />
            <Button label="Wider" icon="add" disabled={locked || scale >= 1} onPress={() => setScale(clamp(scale + 0.08, minScale, 1))} />
            <Button label="Full photo" disabled={locked || scale === 1} onPress={() => { setCenter(CENTERED); setScale(1); }} />
          </View>
          <View style={styles.row}>
            {MOVES.map(({ direction, x, y, icon }) => (
              <Pressable
                key={direction}
                accessibilityRole="button"
                accessibilityLabel={`Move crop ${direction}`}
                disabled={locked || scale >= 1}
                onPress={() => move(center.x + x, center.y + y)}
                style={styles.button}
              >
                <Ionicons name={icon} size={21} color={COLORS.primary} />
              </Pressable>
            ))}
          </View>
          <Button label="Preview crop" primary icon="crop-outline" disabled={locked} onPress={previewCrop} />
        </>
      )}
      {crop && (
        <>
          <Text style={styles.label}>Cropped preview</Text>
          <Image source={{ uri: crop.uri }} accessibilityLabel="Cropped cake photo" style={styles.cropPreview} resizeMode="contain" />
          <View style={styles.row}>
            <Button label="Adjust crop" disabled={locked} onPress={() => { setCrop(null); setResult(null); setError(''); }} />
            <Button label={onSave ? "Save reference photo" : "Search with this crop"} primary icon="search-outline" disabled={locked} onPress={searchPhoto} />
          </View>
        </>
      )}
      {Boolean(busy) && <View style={styles.row} accessibilityLiveRegion="polite"><ActivityIndicator color={COLORS.primary} /><Text style={styles.copy}>{busy}</Text></View>}
      {Boolean(error) && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {result && (
        <View style={styles.result} accessibilityLiveRegion="polite">
          {result.cake ? (
            <>
              <Text style={styles.label}>{result.cake.name}</Text>
              <Text style={styles.copy}>{result.cake.description}</Text>
              <Text style={styles.label}>₹{(result.cake.price_per_kg_paise / 100).toFixed(2)} per kg</Text>
            </>
          ) : (
            <>
              <Text style={styles.label}>No confident match</Text>
              <Text style={styles.copy}>{result.frames_processed ? 'Try a tighter crop or a different angle.' : 'Add reference photos to a cake profile before searching.'}</Text>
            </>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  marker: { position: 'absolute', width: 34, height: 34, borderRadius: 17, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  markerText: { color: '#111', fontWeight: 'bold' },
  card: { gap: 14, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  copy: { color: COLORS.textSecondary, fontSize: 14, lineHeight: 21 },
  label: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '800' },
  viewport: { alignSelf: 'center', overflow: 'hidden', borderRadius: 12, backgroundColor: COLORS.primarySoft },
  image: { width: '100%', height: '100%' },
  shade: { position: 'absolute', backgroundColor: 'rgba(26, 16, 43, 0.60)' },
  frame: { position: 'absolute', borderColor: COLORS.textWhite, borderWidth: 2 },
  cropPreview: { width: '100%', height: 210, borderRadius: 12, backgroundColor: COLORS.primarySoft },
  button: { minWidth: 44, minHeight: 44, paddingHorizontal: 12, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: COLORS.primaryLight },
  buttonText: { fontSize: 14, fontWeight: '700' },
  primary: { backgroundColor: COLORS.primary },
  disabled: { opacity: 0.45 },
  error: { color: COLORS.danger, backgroundColor: COLORS.dangerLight, borderRadius: 10, padding: 12 },
  result: { gap: 4, backgroundColor: COLORS.primarySoft, borderRadius: 10, padding: 12 },
});
