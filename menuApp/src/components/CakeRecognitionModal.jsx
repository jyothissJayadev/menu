import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import {
  createRecognitionCake,
  getCakeReferencePhotos,
  getRecognitionCakes,
  prepareImageUpload,
  replaceCakeReference,
  resolveMediaUrl,
  uploadCakeReference,
} from '../services/api';
import { COLORS } from '../theme/colors';
import { CakePhotoSearch } from './CakePhotoSearch';

/** @param {{ label: string, icon?: React.ComponentProps<typeof Ionicons>['name'], onPress: () => void, disabled?: boolean, secondary?: boolean, selected?: boolean }} props */
function Action({ label, icon, onPress, disabled, secondary, selected }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.action, secondary && styles.secondary, disabled && styles.disabled]}
    >
      {icon && <Ionicons name={icon} size={18} color={secondary ? COLORS.primary : COLORS.textWhite} />}
      <Text style={[styles.actionText, secondary && styles.secondaryText]}>{label}</Text>
    </Pressable>
  );
}

export function CakeRecognitionModal({ onClose, menuItems, initialCakeId = null }) {
  const [catalogue, setCatalogue] = useState(null);
  const [selectedId, setSelectedId] = useState(initialCakeId);
  const [showMenuPhotos, setShowMenuPhotos] = useState(false);
  const [creating, setCreating] = useState(false);
  const [searching, setSearching] = useState(false);
  const [editingReference, setEditingReference] = useState(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [previews, setPreviews] = useState(null);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const preparedBodies = useRef(new Map());
  const selected = catalogue?.cakes.find((cake) => cake.id === selectedId);
  const photoCount = selected?.image_ids.length ?? 0;
  const menuItem = selected && menuItems.find((item) => item._id === selected.id);
  const menuPhotos = menuItem?.imageUrls?.length ? menuItem.imageUrls : [menuItem?.image].filter(Boolean);

  useEffect(() => {
    let active = true;
    getRecognitionCakes().then(
      (data) => { if (active) setCatalogue(data); },
      (err) => { if (active) setError(err.message); }
    );
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selectedId || !photoCount) return;
    let active = true;
    getCakeReferencePhotos(selectedId).then(
      ({ images }) => {
        if (active) setPreviews({ cakeId: selectedId, images, failed: [], error: '' });
      },
      () => {
        if (active) setPreviews({ cakeId: selectedId, images: [], failed: [], error: 'Could not load saved photos.' });
      }
    );
    return () => { active = false; };
  }, [selectedId, photoCount, previewAttempt]);

  async function run(label, task) {
    setBusy(label);
    setError('');
    setNotice('');
    try {
      await task();
    } catch (err) {
      setError(err.message || 'Something went wrong. Try again.');
    } finally {
      setBusy('');
    }
  }

  function removePhoto(uri) {
    setPhotos((current) => current.filter((photo) => photo !== uri));
    preparedBodies.current.delete(uri);
  }

  function back() {
    if (busy) return;
    if (editingReference) {
      setEditingReference(null);
      return;
    }
    if (searching) {
      setSearching(false);
      return;
    }
    if (!selected && !creating) {
      onClose();
      return;
    }
    setSelectedId(null);
    setShowMenuPhotos(false);
    setCreating(false);
    setError('');
    setNotice('');
    setPhotos([]);
    setPreviews(null);
    preparedBodies.current.clear();
  }

  function saveCake() {
    const amount = price.trim();
    const [rupees, fraction = ''] = amount.split(/[.,]/);
    const paise = /^\d+(?:[.,]\d{1,2})?$/.test(amount)
      ? Number(rupees + fraction.padEnd(2, '0'))
      : 0;
    if (!name.trim() || !description.trim() || !Number.isSafeInteger(paise) || paise <= 0) {
      setError('Enter a cake name, description, and a positive price with up to two decimal places.');
      return;
    }
    run('Saving cake…', async () => {
      const cake = await createRecognitionCake({
        name: name.trim(),
        description: description.trim(),
        price_per_kg_paise: paise,
      });
      setCatalogue((current) => ({ ...current, cakes: [{ ...cake, image_ids: [] }, ...current.cakes] }));
      setCreating(false);
      setSelectedId(cake.id);
      setName('');
      setDescription('');
      setPrice('');
    });
  }

  function choosePhotos(camera) {
    run('Opening photos…', async () => {
      if (camera) {
        const { granted } = await ImagePicker.requestCameraPermissionsAsync();
        if (!granted) throw new Error('Enable camera access to take a reference photo.');
      }
      /** @type {ImagePicker.ImagePickerOptions} */
      const options = { mediaTypes: ['images'] };
      const result = camera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync({
          ...options,
          allowsMultipleSelection: true,
          selectionLimit: availableSlots,
        });
      if (!result.canceled) {
        const additions = [...new Set(result.assets.map((asset) => asset.uri))]
          .filter((uri) => !photos.includes(uri));
        setPhotos([...photos, ...additions.slice(0, availableSlots)]);
        if (additions.length > availableSlots) {
          setNotice(`Only ${availableSlots} more photos fit on this cake. Extra selections were skipped.`);
        }
      }
    });
  }

  function uploadPhotos() {
    run('Uploading reference photos…', async () => {
      const knownIds = new Set(selected.image_ids);
      let failures = 0;
      let failureMessage = '';
      for (const [index, uri] of photos.entries()) {
        setBusy(`Uploading photo ${index + 1} of ${photos.length}…`);
        try {
          if (!preparedBodies.current.has(uri)) {
            preparedBodies.current.set(uri, await prepareImageUpload(uri));
          }
          const { image_id: imageId } = await uploadCakeReference(selected.id, preparedBodies.current.get(uri));
          knownIds.add(imageId);
          setCatalogue((current) => ({
            ...current,
            cakes: current.cakes.map((cake) => (
              cake.id === selected.id && !cake.image_ids.includes(imageId)
                ? { ...cake, image_ids: [...cake.image_ids, imageId] }
                : cake
            )),
          }));
          removePhoto(uri);
        } catch (err) {
          failures += 1;
          failureMessage ||= err.message || 'Try uploading again.';
          if (!err.status || err.status === 401 || err.status === 403 || err.status === 409 || err.status >= 500) {
            failures += photos.length - index - 1;
            break;
          }
        }
      }
      const saved = knownIds.size - photoCount;
      if (saved) setNotice(`${saved} reference ${saved === 1 ? 'photo' : 'photos'} saved.`);
      else if (!failures) setNotice('The selected photos were already saved.');
      if (failures) setError(`${failures} ${failures === 1 ? 'photo is' : 'photos are'} still queued. ${failureMessage}`);
    });
  }

  async function saveReference(body) {
    setBusy('Saving reference…');
    try {
      if (editingReference.imageId) {
        await replaceCakeReference(selectedId, editingReference.imageId, body);
      } else {
        const { image_id: imageId } = await uploadCakeReference(selectedId, body);
        setCatalogue((current) => ({
          ...current,
          cakes: current.cakes.map((cake) => (
            cake.id === selectedId && !cake.image_ids.includes(imageId)
              ? { ...cake, image_ids: [...cake.image_ids, imageId] }
              : cake
          )),
        }));
      }
      setPreviews(null);
      setPreviewAttempt((current) => current + 1);
      setError('');
      setNotice(editingReference.imageId ? 'Reference photo replaced.' : 'Reference photo saved.');
      setEditingReference(null);
    } finally {
      setBusy('');
    }
  }

  const maximum = catalogue?.max_references;
  const atLimit = selected && photoCount >= maximum;
  const availableSlots = selected ? Math.max(0, maximum - photoCount - photos.length) : 0;
  const title = selected?.name ?? (searching ? 'Find a cake' : creating ? 'New cake profile' : 'Cake recognition');
  const savedPreviews = previews?.cakeId === selectedId ? previews : null;

  return (
    <Modal visible animationType="slide" onRequestClose={back}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={selected || creating || searching ? 'Back to cake profiles' : 'Close cake recognition'}
            disabled={Boolean(busy)}
            onPress={back}
            style={styles.back}
          >
            <Ionicons name={selected || creating || searching ? 'arrow-back' : 'close'} size={23} color={COLORS.primary} />
          </Pressable>
          <Text accessibilityRole="header" numberOfLines={2} style={styles.title}>{title}</Text>
        </View>

        <KeyboardAvoidingView style={styles.body} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {editingReference ? (
              <CakePhotoSearch onSave={saveReference} saving={Boolean(busy)} />
            ) : searching ? (
              <CakePhotoSearch />
            ) : creating ? (
              <View style={styles.card}>
                <Text style={styles.label}>Cake name</Text>
                <TextInput accessibilityLabel="Cake name" style={styles.input} value={name} onChangeText={setName} maxLength={200} editable={!busy} />
                <Text style={styles.label}>Description</Text>
                <TextInput accessibilityLabel="Description" style={[styles.input, styles.multiline]} value={description} onChangeText={setDescription} maxLength={2000} editable={!busy} multiline />
                <Text style={styles.label}>Price per kg (₹)</Text>
                <TextInput accessibilityLabel="Price per kg in rupees" style={styles.input} value={price} onChangeText={setPrice} keyboardType="decimal-pad" maxLength={18} editable={!busy} />
                <Action label="Create cake profile" onPress={saveCake} disabled={Boolean(busy)} />
              </View>
            ) : selected ? (
              <>
                <View style={styles.card}>
                  <Text style={styles.copy}>{selected.description}</Text>
                  <Text style={styles.label}>₹{(selected.price_per_kg_paise / 100).toFixed(2)} per kg</Text>
                </View>
                {menuPhotos.length > 0 && (
                  <View style={styles.row}>
                    <Action label="Original menu photos" secondary={!showMenuPhotos} selected={showMenuPhotos} disabled={Boolean(busy)} onPress={() => setShowMenuPhotos(true)} />
                    <Action label="Masked & cropped" secondary={showMenuPhotos} selected={!showMenuPhotos} disabled={Boolean(busy)} onPress={() => setShowMenuPhotos(false)} />
                  </View>
                )}
                {showMenuPhotos && menuPhotos.length > 0 ? (
                  <View style={styles.card}>
                    <View style={styles.row}>
                      {menuPhotos.map((url, index) => (
                        <View key={url} style={styles.previewTile}>
                          <Image
                            source={{ uri: resolveMediaUrl(url) }}
                            style={styles.preview}
                            resizeMode="contain"
                            accessibilityLabel={`Original menu photo ${index + 1}`}
                          />
                        </View>
                      ))}
                    </View>
                  </View>
                ) : (
                  <View style={styles.card}>
                    <View style={styles.row}>
                      <Text style={[styles.label, styles.grow]}>Recognition reference photos</Text>
                      <Text style={styles.label}>{photoCount} / {maximum}</Text>
                    </View>
                    {photoCount > 0 ? (
                      <Text style={styles.copy}>Saved references can include automatic masks, manual crops, and original uploads.</Text>
                    ) : (
                      <Text style={styles.copy}>No recognition photos saved yet.</Text>
                    )}
                    <View style={styles.track}>
                      <View style={[styles.progress, { width: `${(photoCount / maximum) * 100}%` }]} />
                    </View>
                    {photoCount > 0 && (
                      <>
                        {!savedPreviews && <ActivityIndicator color={COLORS.primary} accessibilityLabel="Loading saved photos" />}
                        <View style={styles.row}>
                          {selected.image_ids.map((imageId, index) => {
                            const url = savedPreviews?.images.find((image) => image.image_id === imageId)?.url;
                            return (
                              <View key={imageId} style={styles.savedTile}>
                                <View style={styles.previewTile}>
                                  {!url || savedPreviews.failed.includes(imageId) ? (
                                    <View style={[styles.preview, styles.unavailable]}>
                                      <Text style={styles.copy}>{savedPreviews ? 'Photo unavailable' : 'Loading photo…'}</Text>
                                    </View>
                                  ) : (
                                    <Image
                                      source={{ uri: url }}
                                      style={styles.preview}
                                      resizeMode="contain"
                                      accessibilityLabel={`Saved reference photo ${index + 1}`}
                                      onError={() => setPreviews((current) => (
                                        current?.images === savedPreviews.images && !current.failed.includes(imageId)
                                          ? { ...current, failed: [...current.failed, imageId] }
                                          : current
                                      ))}
                                    />
                                  )}
                                </View>
                                <Action label={`Replace photo ${index + 1}`} secondary disabled={Boolean(busy)} onPress={() => setEditingReference({ imageId })} />
                              </View>
                            );
                          })}
                        </View>
                        {Boolean(savedPreviews?.error || savedPreviews?.failed.length || savedPreviews?.images.some(({ url }) => !url)) && (
                          <Action label="Reload saved photos" secondary onPress={() => {
                            setPreviews(null);
                            setPreviewAttempt((current) => current + 1);
                          }} />
                        )}
                      </>
                    )}
                    <Text style={styles.copy}>
                      {atLimit ? 'This cake has reached its photo limit.' : 'Use clear photos from different angles, including the top, front, and sides.'}
                    </Text>
                    {!atLimit && (
                      <Action label="Add a masked reference" icon="scan-outline" secondary disabled={Boolean(busy) || !availableSlots} onPress={() => setEditingReference({})} />
                    )}
                    {!atLimit && (
                      <View style={styles.row}>
                        <Action label="Choose photos" icon="images-outline" secondary onPress={() => choosePhotos(false)} disabled={Boolean(busy) || !availableSlots} />
                        {Platform.OS !== 'web' && (
                          <Action label="Camera" icon="camera-outline" secondary onPress={() => choosePhotos(true)} disabled={Boolean(busy) || !availableSlots} />
                        )}
                      </View>
                    )}
                    {photos.length > 0 && (
                      <>
                        <View style={styles.row}>
                          {photos.map((uri, index) => (
                            <View key={uri} style={styles.previewTile}>
                              <Image source={{ uri }} style={styles.preview} resizeMode="cover" accessibilityLabel={`Selected photo ${index + 1}`} />
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`Remove photo ${index + 1}`}
                                disabled={Boolean(busy)}
                                onPress={() => removePhoto(uri)}
                                style={styles.removePhoto}
                              >
                                <Ionicons name="close" size={20} color={COLORS.primary} />
                              </Pressable>
                            </View>
                          ))}
                        </View>
                        <Action label={`Upload ${photos.length} ${photos.length === 1 ? 'photo' : 'photos'}`} icon="cloud-upload-outline" onPress={uploadPhotos} disabled={Boolean(busy) || atLimit} />
                      </>
                    )}
                  </View>
                )}
              </>
            ) : catalogue && selectedId ? (
              <View style={styles.card}>
                <Text style={styles.copy}>No recognition profile is linked to this menu cake.</Text>
                <Action label="View recognition profiles" onPress={() => setSelectedId(null)} />
              </View>
            ) : catalogue ? (
              <>
                <Text style={styles.copy}>Choose a cake profile to add photos for future recognition.</Text>
                <Action label="Find a cake from a photo" icon="scan-outline" secondary onPress={() => setSearching(true)} />
                <Action label="New cake profile" icon="add" onPress={() => { setError(''); setCreating(true); }} />
                {catalogue.cakes.length === 0 && <Text style={styles.copy}>No cake profiles yet.</Text>}
                {catalogue.cakes.map((cake) => (
                  <Pressable
                    key={cake.id}
                    accessibilityRole="button"
                    onPress={() => { setError(''); setSelectedId(cake.id); }}
                    style={[styles.card, styles.row]}
                  >
                    <View style={styles.grow}>
                      <Text style={styles.label}>{cake.name}</Text>
                      <Text style={styles.copy}>{cake.image_ids.length} / {maximum} reference photos</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={COLORS.primary} />
                  </Pressable>
                ))}
              </>
            ) : error ? (
              <Action label="Retry loading cakes" onPress={() => run('Loading cakes…', async () => setCatalogue(await getRecognitionCakes()))} />
            ) : !busy && <ActivityIndicator color={COLORS.primary} accessibilityLabel="Loading cakes" />}

            {Boolean(busy) && (
              <View style={styles.row} accessibilityLiveRegion="polite">
                <ActivityIndicator color={COLORS.primary} />
                <Text style={styles.copy}>{busy}</Text>
              </View>
            )}
            {Boolean(error) && !searching && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
            {Boolean(notice) && <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  body: { flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16,
    borderBottomWidth: 1, borderBottomColor: COLORS.border, backgroundColor: COLORS.surface,
  },
  back: {
    height: 44, width: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
    backgroundColor: COLORS.primaryLight,
  },
  title: { flex: 1, color: COLORS.textPrimary, fontWeight: '800', fontSize: 22 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: 16, gap: 14 },
  card: {
    backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border,
    borderRadius: 16, padding: 16, gap: 12,
  },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  grow: { flex: 1 },
  label: { color: COLORS.textPrimary, fontWeight: '700', fontSize: 15 },
  copy: { color: COLORS.textSecondary, fontSize: 14, lineHeight: 21 },
  input: {
    minHeight: 46, color: COLORS.textPrimary, fontSize: 16, backgroundColor: COLORS.primarySoft,
    borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12,
  },
  multiline: { minHeight: 92, paddingVertical: 10, textAlignVertical: 'top' },
  action: {
    minHeight: 46, backgroundColor: COLORS.primary, borderRadius: 12, paddingHorizontal: 14,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  secondary: { backgroundColor: COLORS.primaryLight },
  disabled: { opacity: 0.55 },
  actionText: { color: COLORS.textWhite, fontWeight: '700', fontSize: 14 },
  secondaryText: { color: COLORS.primary },
  savedTile: { width: 112, gap: 8 },
  previewTile: { width: 112, height: 112 },
  preview: { width: '100%', height: '100%', borderRadius: 12, backgroundColor: COLORS.primarySoft },
  unavailable: { alignItems: 'center', justifyContent: 'center', padding: 8 },
  removePhoto: {
    position: 'absolute', top: 4, right: 4, width: 44, height: 44, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.surface,
  },
  track: { height: 8, borderRadius: 4, backgroundColor: COLORS.primaryLight, overflow: 'hidden' },
  progress: { height: 8, borderRadius: 4, backgroundColor: COLORS.primary },
  error: { color: COLORS.danger, backgroundColor: COLORS.dangerLight, borderRadius: 12, padding: 12 },
  notice: { color: COLORS.status.completed.text, backgroundColor: COLORS.successLight, borderRadius: 12, padding: 12 },
});
