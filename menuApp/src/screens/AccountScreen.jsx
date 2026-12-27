import { ActiveShopSelector } from '../components/ChillerControls';
// src/screens/AccountScreen.jsx
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { BlurTargetView } from 'expo-blur';
import { COLORS, FONTS, SHADOWS, TYPE } from '../theme/colors';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { useScreenBlurTarget } from '../context/BlurTargetContext';
import { Header } from '../components/Header';
import { LiquidFilterSheet } from '../components/LiquidFilterSheet';
import { LiquidGlassSurface } from '../components/LiquidGlassSurface';
import { PressableScale } from '../components/PressableScale';
import {
  createStaffUser,
  getStaffDirectory,
  removeMyProfilePhoto,
  resolveMediaUrl,
  updateMyProfilePhoto,
  uploadMenuPhoto,
} from '../services/api';

function getInitials(name = 'Lavino Staff') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'L';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatLoginDateTime(value) {
  if (!value) return 'Current active session';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return String(value);
  return dt.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatRoleLabel(role) {
  if (!role) return 'Staff';
  return role.charAt(0).toUpperCase() + role.slice(1);
}

export const AccountScreen = () => {
  const { currentUser, setCurrentUser, signOut } = useApp();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const blurTargetRef = useScreenBlurTarget();

  const displayName = currentUser?.name || 'Lavino Staff';
  const displayRole = currentUser?.role;
  const isAdmin = displayRole === 'admin';
  const primaryPhone = currentUser?.phone || '';
  const photoUri = currentUser?.photo ? resolveMediaUrl(currentUser.photo) : '';

  const [staffSheetOpen, setStaffSheetOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [adding, setAdding] = useState(false);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, reload] = React.useReducer((n) => n + 1, 0);

  const bottomClearance = Math.max(insets.bottom, 12) + 74;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      setError('');
      getStaffDirectory()
        .then(({ profile, employees: list }) => {
          if (!active) return;
          setCurrentUser(profile);
          setEmployees(list);
        })
        .catch((err) => {
          if (active) setError(err.message);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }, [revision, setCurrentUser])
  );

  const handleCallNumber = (phone) => {
    if (!phone) return;
    Linking.openURL(`tel:${phone}`).catch(() => {
      if (Platform.OS === 'web') window.alert(`Phone: ${phone}`);
      else Alert.alert('Phone Number', phone);
    });
  };

  const handleLogoutPress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setLogoutConfirmOpen(true);
  };

  const handleConfirmLogout = () => {
    setLogoutConfirmOpen(false);
    signOut();
  };

  const handleSaveProfilePhoto = async (uri) => {
    setPhotoBusy(true);
    try {
      const updated = await updateMyProfilePhoto(uri);
      setCurrentUser(updated);
      showToast('Profile photo updated');
    } catch (err) {
      showToast(err.message || 'Could not update profile photo', 'error');
    } finally {
      setPhotoBusy(false);
    }
  };

  const handlePickProfilePhoto = async (fromCamera) => {
    setPhotoSheetOpen(false);
    try {
      if (fromCamera) {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') {
          showToast('Camera permission is required to take a photo', 'error');
          return;
        }
      }
      const options = {
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      };
      const result = fromCamera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || !result.assets?.[0]?.uri) return;
      await handleSaveProfilePhoto(result.assets[0].uri);
    } catch {
      showToast('Could not open photo picker. Check permissions and try again.', 'error');
    }
  };

  const handleRemoveProfilePhoto = async () => {
    setPhotoSheetOpen(false);
    setPhotoBusy(true);
    try {
      const updated = await removeMyProfilePhoto();
      setCurrentUser(updated);
      showToast('Profile photo removed');
    } catch (err) {
      showToast(err.message || 'Could not remove profile photo', 'error');
    } finally {
      setPhotoBusy(false);
    }
  };

  return (
    <View style={styles.safeArea}>
      <BlurTargetView ref={blurTargetRef} style={styles.safeArea}>
        <View pointerEvents="none" style={styles.ambientTop} />
        <View pointerEvents="none" style={styles.ambientBottom} />

        <Header />

        <View style={{ flex: 1 }}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomClearance }]}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={reload}
              colors={[COLORS.primary]}
              tintColor={COLORS.primary}
            />
          }
          showsVerticalScrollIndicator={false}
        >
          {/* Main Profile Surface Card */}
          <View style={styles.profileSurface}>
            <View>
              {/* Curved Hero + Overlapping Theme Purple Ribbons */}
              <View style={styles.heroBand}>
                <View pointerEvents="none" style={styles.waveRibbonBack} />
                <View pointerEvents="none" style={styles.waveRibbonFront} />
                <View pointerEvents="none" style={styles.whiteBowlMask} />
                <View pointerEvents="none" style={styles.bottomWhiteMask} />

                <View style={styles.avatarCenter}>
                  <PressableScale
                    onPress={() => !photoBusy && setPhotoSheetOpen(true)}
                    disabled={photoBusy}
                    haptic="selection"
                    scaleTo={0.96}
                    accessibilityLabel={photoUri ? 'Change profile photo' : 'Add profile photo'}
                    style={styles.avatarTouchable}
                  >
                    <View style={styles.avatarRing}>
                      {photoUri ? (
                        <Image
                          source={{ uri: photoUri }}
                          style={styles.avatarImage}
                          accessibilityLabel={`${displayName} profile photo`}
                        />
                      ) : (
                        <View style={styles.avatarFallback}>
                          <Text style={styles.avatarInitials}>{getInitials(displayName)}</Text>
                        </View>
                      )}
                      {photoBusy && (
                        <View style={styles.avatarLoadingOverlay}>
                          <ActivityIndicator color={COLORS.textWhite} />
                        </View>
                      )}
                    </View>
                    <View style={styles.avatarCameraBadge}>
                      <Ionicons name="camera" size={14} color={COLORS.textWhite} />
                    </View>
                  </PressableScale>

                  <Text style={styles.profileName} numberOfLines={1}>
                    {displayName}
                  </Text>
                  <Text style={styles.profileSubtitle} numberOfLines={1}>
                    {formatRoleLabel(displayRole)}
                    {primaryPhone ? ` · ${primaryPhone}` : ''}
                  </Text>
                </View>
              </View>

              {/* Inline My Profile Details */}
              <View style={styles.profileDetailsCard}>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Name</Text>
                  <Text style={styles.detailValue}>{displayName}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Role</Text>
                  <View style={[styles.roleBadge, isAdmin && styles.adminRoleBadge]}>
                    <Text style={[styles.roleBadgeText, isAdmin && styles.adminRoleBadgeText]}>
                      {formatRoleLabel(displayRole)}
                    </Text>
                  </View>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Phone</Text>
                  <Text style={styles.detailValue}>{primaryPhone || 'Not set'}</Text>
                </View>
                <View style={[styles.detailRow, { borderBottomWidth: 0 }]}>
                  <Text style={styles.detailLabel}>Last login</Text>
                  <Text style={styles.detailValue}>
                    {formatLoginDateTime(currentUser?.lastLogin)}
                  </Text>
                </View>
              </View>

              <View style={{ gap: 6, paddingVertical: 8 }}>
                <Text style={[styles.detailLabel, { paddingHorizontal: 18 }]}>Active shop</Text>
                <ActiveShopSelector />
              </View>

              {/* Staff Team & Admin Actions */}
              <View style={styles.menuList}>
                <PressableScale
                  onPress={() => setStaffSheetOpen(true)}
                  haptic="selection"
                  scaleTo={0.985}
                  style={[styles.menuRow, styles.menuRowHighlighted]}
                  accessibilityLabel={`Staff Team, ${employees.length} members`}
                >
                  <Ionicons name="people-outline" size={21} color={COLORS.primaryDark} />
                  <Text style={[styles.menuRowLabel, styles.menuRowLabelHighlighted]}>
                    Staff Team
                  </Text>
                  <View style={styles.countCircle}>
                    <Text style={styles.countCircleText}>{employees.length}</Text>
                  </View>
                </PressableScale>

                {isAdmin && (
                  <PressableScale
                    onPress={() => setAdding(true)}
                    haptic="light"
                    scaleTo={0.985}
                    style={styles.menuRow}
                    accessibilityLabel="Add staff account"
                  >
                    <Ionicons name="person-add-outline" size={21} color={COLORS.textSecondary} />
                    <Text style={styles.menuRowLabel}>Add Staff</Text>
                    <Ionicons name="add" size={18} color={COLORS.primary} />
                  </PressableScale>
                )}
              </View>
            </View>

            {/* Bottom Logout Divider & Action pinned above bottom navbar */}
            <View>
              <View style={styles.logoutDivider} />
              <PressableScale
                style={styles.logoutRow}
                onPress={handleLogoutPress}
                haptic="light"
                accessibilityLabel="Sign out"
              >
                <Ionicons name="log-out-outline" size={20} color={COLORS.danger} />
                <Text style={styles.logoutText}>Sign Out</Text>
              </PressableScale>
            </View>
          </View>
        </ScrollView>

        {/* Staff Team Sheet */}
        <LiquidFilterSheet
          visible={staffSheetOpen}
          onClose={() => setStaffSheetOpen(false)}
          title={`Staff Team (${employees.length})`}
          subtitle="Registered staff accounts"
          maxHeightRatio={0.78}
          headerRight={
            isAdmin ? (
              <PressableScale
                style={styles.toggleDirBtn}
                onPress={() => {
                  setStaffSheetOpen(false);
                  setAdding(true);
                }}
                haptic="light"
              >
                <Ionicons name="add" size={16} color={COLORS.primary} />
                <Text style={styles.toggleDirBtnText}>Add</Text>
              </PressableScale>
            ) : null
          }
        >
          <ScrollView style={{ maxHeight: 390 }} showsVerticalScrollIndicator={false}>
            {error ? (
              <TouchableOpacity onPress={reload} style={styles.emptySheetBox}>
                <Text style={styles.error}>{error} Tap to retry.</Text>
              </TouchableOpacity>
            ) : loading ? (
              <View style={styles.emptySheetBox}>
                <Text style={styles.empPhone}>Loading staff…</Text>
              </View>
            ) : employees.length === 0 ? (
              <View style={styles.emptySheetBox}>
                <Text style={styles.empPhone}>No other staff accounts yet.</Text>
              </View>
            ) : (
              <View style={styles.employeeList}>
                {employees.map((emp) => (
                  <PressableScale
                    key={emp.id}
                    style={styles.employeeRow}
                    onPress={() => {
                      setStaffSheetOpen(false);
                      setSelectedEmployee(emp);
                    }}
                    haptic="selection"
                  >
                    <View style={styles.empAvatar}>
                      {emp.photo ? (
                        <Image
                          source={{ uri: resolveMediaUrl(emp.photo) }}
                          style={styles.empAvatarImg}
                        />
                      ) : (
                        <Text style={styles.empInitials}>{getInitials(emp.name)}</Text>
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={styles.empNameRow}>
                        <Text style={styles.empName}>{emp.name}</Text>
                        <View style={styles.empRolePill}>
                          <Text style={styles.empRoleText}>{formatRoleLabel(emp.role)}</Text>
                        </View>
                      </View>
                      <Text style={styles.empPhone}>{emp.phone}</Text>
                      <View style={styles.empLoginRow}>
                        <Ionicons name="time-outline" size={12} color={COLORS.textSecondary} />
                        <Text style={styles.empLoginText}>
                          {emp.lastLogin
                            ? 'Last login: ' + formatLoginDateTime(emp.lastLogin)
                            : 'Never signed in'}
                        </Text>
                      </View>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={COLORS.textLight} />
                  </PressableScale>
                ))}
              </View>
            )}
          </ScrollView>
        </LiquidFilterSheet>

        {isAdmin && adding && (
          <AddStaff
            onClose={() => setAdding(false)}
            onCreated={() => {
              setAdding(false);
              reload();
              showToast('Staff account created');
            }}
          />
        )}

        {/* Admin Employee Account Detail Modal */}
        <Modal
          visible={Boolean(selectedEmployee)}
          transparent
          animationType="fade"
          onRequestClose={() => setSelectedEmployee(null)}
        >
          <View style={styles.centerModalOverlay}>
            <View style={styles.centerModalCard}>
              {selectedEmployee && (
                <>
                  <View style={styles.modalHeader}>
                    <Text style={styles.modalTitle}>Employee Account</Text>
                    <TouchableOpacity onPress={() => setSelectedEmployee(null)} hitSlop={8}>
                      <Ionicons name="close" size={20} color={COLORS.textSecondary} />
                    </TouchableOpacity>
                  </View>

                  <View style={styles.empModalProfile}>
                    {selectedEmployee.photo ? (
                      <Image
                        style={styles.modalAvatarImage}
                        source={{ uri: resolveMediaUrl(selectedEmployee.photo) }}
                      />
                    ) : (
                      <View style={styles.modalAvatarFallback}>
                        <Text style={styles.avatarInitials}>
                          {getInitials(selectedEmployee.name)}
                        </Text>
                      </View>
                    )}
                    <Text style={styles.empModalName}>{selectedEmployee.name}</Text>
                    <View style={styles.empRolePill}>
                      <Text style={styles.empRoleText}>
                        {formatRoleLabel(selectedEmployee.role)}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Phone Number</Text>
                    <Text style={styles.detailValue}>{selectedEmployee.phone}</Text>
                  </View>
                  <View style={[styles.detailRow, { borderBottomWidth: 0 }]}>
                    <Text style={styles.detailLabel}>Last Login</Text>
                    <Text style={styles.detailValue}>
                      {formatLoginDateTime(selectedEmployee.lastLogin)}
                    </Text>
                  </View>

                  <TouchableOpacity
                    style={styles.submitModalBtn}
                    onPress={() => {
                      const phone = selectedEmployee.phone;
                      setSelectedEmployee(null);
                      handleCallNumber(phone);
                    }}
                  >
                    <Text style={styles.submitModalBtnText}>Call Employee</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>
        </Modal>

        {/* Profile Photo Picker Sheet */}
        <LiquidFilterSheet
          visible={photoSheetOpen}
          onClose={() => setPhotoSheetOpen(false)}
          title={photoUri ? 'Change profile photo' : 'Add profile photo'}
          subtitle="Choose how to update your avatar"
          maxHeightRatio={0.42}
        >
          <View style={styles.photoSheetActions}>
            <PressableScale
              style={styles.photoSheetRow}
              onPress={() => handlePickProfilePhoto(false)}
              haptic="selection"
              accessibilityLabel="Choose from gallery"
            >
              <View style={styles.photoSheetIcon}>
                <Ionicons name="images-outline" size={20} color={COLORS.primary} />
              </View>
              <Text style={styles.photoSheetText}>Choose from gallery</Text>
              <Ionicons name="chevron-forward" size={16} color={COLORS.textLight} />
            </PressableScale>

            {Platform.OS !== 'web' && (
              <PressableScale
                style={styles.photoSheetRow}
                onPress={() => handlePickProfilePhoto(true)}
                haptic="selection"
                accessibilityLabel="Take photo"
              >
                <View style={styles.photoSheetIcon}>
                  <Ionicons name="camera-outline" size={20} color={COLORS.primary} />
                </View>
                <Text style={styles.photoSheetText}>Take photo</Text>
                <Ionicons name="chevron-forward" size={16} color={COLORS.textLight} />
              </PressableScale>
            )}

            {Boolean(photoUri) && (
              <PressableScale
                style={[styles.photoSheetRow, styles.photoSheetRowDanger]}
                onPress={handleRemoveProfilePhoto}
                haptic="light"
                accessibilityLabel="Remove profile photo"
              >
                <View style={[styles.photoSheetIcon, styles.photoSheetIconDanger]}>
                  <Ionicons name="trash-outline" size={20} color={COLORS.danger} />
                </View>
                <Text style={[styles.photoSheetText, { color: COLORS.danger }]}>Remove photo</Text>
              </PressableScale>
            )}
          </View>
        </LiquidFilterSheet>

        {/* Sign Out Confirmation Modal */}
        <Modal
          visible={logoutConfirmOpen}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setLogoutConfirmOpen(false)}
        >
          <View style={styles.confirmOverlay}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setLogoutConfirmOpen(false)}
              accessibilityLabel="Cancel sign out"
            />
            <LiquidGlassSurface
              radius={26}
              intensity={84}
              tone="light"
              modalSurface
              blurTarget={null}
              style={styles.confirmCardShell}
              contentStyle={styles.confirmCardContent}
            >
              <View style={styles.confirmIconCircle}>
                <Ionicons name="log-out-outline" size={24} color={COLORS.danger} />
              </View>
              <Text style={styles.confirmTitle}>Sign out?</Text>
              <Text style={styles.confirmMessage}>
                Are you sure you want to sign out of {displayName}&apos;s active session?
              </Text>
              <View style={styles.confirmActions}>
                <PressableScale
                  style={styles.confirmCancelBtn}
                  onPress={() => setLogoutConfirmOpen(false)}
                  haptic="selection"
                  accessibilityLabel="Cancel"
                >
                  <Text style={styles.confirmCancelText}>Cancel</Text>
                </PressableScale>
                <PressableScale
                  style={styles.confirmSignOutBtn}
                  onPress={handleConfirmLogout}
                  haptic="medium"
                  accessibilityLabel="Confirm sign out"
                >
                  <Ionicons name="log-out-outline" size={16} color={COLORS.textWhite} />
                  <Text style={styles.confirmSignOutText}>Sign Out</Text>
                </PressableScale>
              </View>
            </LiquidGlassSurface>
          </View>
        </Modal>
      </View>
      </BlurTargetView>
    </View>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
    position: 'relative',
  },
  ambientTop: {
    position: 'absolute',
    top: -60,
    right: -70,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: COLORS.ambientPurple,
  },
  ambientBottom: {
    position: 'absolute',
    bottom: 20,
    left: -80,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: COLORS.ambientGold,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 14,
    paddingTop: 6,
  },
  profileSurface: {
    flex: 1,
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderRadius: 28,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.md,
  },
  heroBand: {
    height: 222,
    paddingTop: 18,
    backgroundColor: COLORS.surface,
    position: 'relative',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  waveRibbonBack: {
    position: 'absolute',
    bottom: -146,
    left: -120,
    width: 460,
    height: 240,
    borderRadius: 230,
    backgroundColor: COLORS.accent,
    transform: [{ rotate: '8deg' }],
    opacity: 0.92,
  },
  waveRibbonFront: {
    position: 'absolute',
    bottom: -152,
    right: -110,
    width: 460,
    height: 240,
    borderRadius: 230,
    backgroundColor: COLORS.primary,
    transform: [{ rotate: '-10deg' }],
  },
  whiteBowlMask: {
    position: 'absolute',
    top: -186,
    width: 640,
    height: 360,
    borderRadius: 320,
    backgroundColor: COLORS.surface,
  },
  bottomWhiteMask: {
    position: 'absolute',
    bottom: -314,
    width: 680,
    height: 340,
    borderRadius: 340,
    backgroundColor: COLORS.surface,
  },
  avatarCenter: {
    alignItems: 'center',
    zIndex: 4,
  },
  avatarTouchable: {
    position: 'relative',
  },
  avatarRing: {
    width: 94,
    height: 94,
    borderRadius: 47,
    padding: 3,
    backgroundColor: COLORS.surface,
    borderWidth: 2,
    borderColor: COLORS.gold,
    overflow: 'hidden',
    ...SHADOWS.sm,
  },
  avatarLoadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 44,
    backgroundColor: 'rgba(23, 14, 38, 0.52)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarCameraBadge: {
    position: 'absolute',
    right: 0,
    bottom: 2,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.primary,
    borderWidth: 2,
    borderColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.sm,
  },
  photoSheetActions: {
    gap: 8,
    paddingBottom: 8,
  },
  photoSheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  photoSheetRowDanger: {
    backgroundColor: COLORS.dangerLight,
    borderColor: COLORS.dangerBorder,
  },
  photoSheetIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoSheetIconDanger: {
    backgroundColor: COLORS.surface,
  },
  photoSheetText: {
    flex: 1,
    ...TYPE.subhead,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    borderRadius: 44,
    backgroundColor: COLORS.primaryLight,
  },
  avatarFallback: {
    width: '100%',
    height: '100%',
    borderRadius: 44,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontFamily: FONTS.display,
    fontSize: 28,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
  profileName: {
    marginTop: 10,
    fontFamily: FONTS.display,
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: -0.2,
  },
  profileSubtitle: {
    ...TYPE.caption,
    fontWeight: '500',
    color: COLORS.textSecondary,
    marginTop: 2,
    ...TYPE.tabular,
  },
  profileDetailsCard: {
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 8,
    backgroundColor: COLORS.primarySoft,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  menuList: {
    paddingTop: 4,
    paddingBottom: 12,
  },
  menuRow: {
    minHeight: 54,
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  menuRowHighlighted: {
    backgroundColor: COLORS.primarySoft,
  },
  menuRowLabel: {
    flex: 1,
    ...TYPE.body,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  menuRowLabelHighlighted: {
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  rowValueHint: {
    ...TYPE.caption,
    color: COLORS.textLight,
    ...TYPE.tabular,
  },
  countCircle: {
    minWidth: 26,
    height: 26,
    paddingHorizontal: 7,
    borderRadius: 13,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countCircleText: {
    ...TYPE.tabular,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
  logoutDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.border,
  },
  logoutRow: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  logoutText: {
    ...TYPE.body,
    fontWeight: '600',
    color: COLORS.danger,
  },
  sheetCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: 12,
  },
  sheetPrimaryBtn: {
    minHeight: 46,
    borderRadius: 23,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  sheetPrimaryBtnText: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
  roleBadge: {
    backgroundColor: COLORS.primaryLight,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  adminRoleBadge: {
    backgroundColor: COLORS.primary,
  },
  roleBadgeText: {
    ...TYPE.caption,
    color: COLORS.primaryDark,
  },
  adminRoleBadgeText: {
    color: COLORS.textWhite,
  },
  toggleDirBtn: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 17,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  toggleDirBtnText: {
    ...TYPE.caption,
    color: COLORS.primary,
  },
  emptySheetBox: {
    paddingVertical: 28,
    alignItems: 'center',
  },
  employeeList: {
    gap: 8,
    paddingBottom: 10,
  },
  employeeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 12,
  },
  empAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  empAvatarImg: {
    width: '100%',
    height: '100%',
  },
  empInitials: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  empNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  empName: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  empRolePill: {
    backgroundColor: COLORS.primarySoft,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  empRoleText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  empPhone: {
    ...TYPE.caption,
    color: COLORS.textSecondary,
    marginTop: 2,
    ...TYPE.tabular,
  },
  empLoginRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
  },
  empLoginText: {
    fontSize: 11,
    color: COLORS.textLight,
  },
  error: {
    color: COLORS.danger,
    ...TYPE.footnote,
    textAlign: 'center',
  },
  centerModalOverlay: {
    flex: 1,
    backgroundColor: COLORS.glass.scrim,
    justifyContent: 'center',
    padding: 20,
  },
  centerModalCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 24,
    padding: 20,
    ...SHADOWS.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: {
    ...TYPE.title3,
    color: COLORS.textPrimary,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 6,
  },
  modalInput: {
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    ...TYPE.subhead,
    color: COLORS.textPrimary,
  },
  submitModalBtn: {
    marginTop: 16,
    backgroundColor: COLORS.primary,
    minHeight: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitModalBtnText: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
  empModalProfile: {
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  modalAvatarImage: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: COLORS.primaryLight,
  },
  modalAvatarFallback: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empModalName: {
    fontFamily: FONTS.display,
    fontSize: 19,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.borderLight,
    gap: 10,
  },
  detailLabel: {
    ...TYPE.footnote,
    color: COLORS.textSecondary,
  },
  detailValue: {
    ...TYPE.footnote,
    fontWeight: '700',
    color: COLORS.textPrimary,
    ...TYPE.tabular,
  },
  confirmOverlay: {
    flex: 1,
    backgroundColor: COLORS.glass.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  confirmCardShell: {
    width: '100%',
    maxWidth: 360,
  },
  confirmCardContent: {
    padding: 22,
    alignItems: 'center',
  },
  confirmIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  confirmTitle: {
    ...TYPE.title3,
    fontWeight: '700',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  confirmMessage: {
    ...TYPE.footnote,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 20,
    lineHeight: 19,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  confirmCancelBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 23,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmCancelText: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  confirmSignOutBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 23,
    backgroundColor: COLORS.danger,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  confirmSignOutText: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
});

function AddStaff({ onClose, onCreated }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('staff');
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function pickPhoto() {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
      });
      if (!result.canceled) setPhoto(result.assets[0].uri);
    } catch {
      setError('Could not open your photos. Check photo permissions and try again.');
    }
  }

  async function submit() {
    if (busy) return;
    const number = phone.replace(/[\s()-]/g, '');
    if (!name.trim()) return setError('Enter a full name.');
    if (!/^\+?\d{7,15}$/.test(number)) {
      return setError('Enter a phone number with 7 to 15 digits.');
    }
    if (password.trim().length < 8) {
      return setError('Use at least 8 characters for the password.');
    }
    setBusy(true);
    setError('');
    try {
      const url = photo ? (await uploadMenuPhoto(photo, false)).url : null;
      await createStaffUser({ name: name.trim(), phone: number, password, role, photo: url });
      onCreated();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Modal transparent animationType="fade" onRequestClose={() => !busy && onClose()}>
      <KeyboardAvoidingView
        style={styles.centerModalOverlay}
        behavior="padding"
        enabled={Platform.OS !== 'web'}
      >
        <View
          style={[
            styles.centerModalCard,
            { width: '100%', maxWidth: 440, alignSelf: 'center', maxHeight: '95%' },
          ]}
        >
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Add staff</Text>
            <TouchableOpacity disabled={busy} accessibilityLabel="Cancel" onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={24} color={COLORS.textPrimary} />
            </TouchableOpacity>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10 }}>
            <TouchableOpacity
              disabled={busy}
              onPress={pickPhoto}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
            >
              {photo ? (
                <Image source={{ uri: photo }} style={styles.modalAvatarImage} />
              ) : (
                <Ionicons name="camera-outline" size={24} color={COLORS.primary} />
              )}
              <Text style={styles.toggleDirBtnText}>
                {photo ? 'Change photo' : 'Add photo (optional)'}
              </Text>
            </TouchableOpacity>
            {photo && (
              <TouchableOpacity disabled={busy} onPress={() => setPhoto(null)}>
                <Text style={styles.detailLabel}>Remove photo</Text>
              </TouchableOpacity>
            )}
            <Text style={styles.fieldLabel}>Full name</Text>
            <TextInput
              style={styles.modalInput}
              accessibilityLabel="Full name"
              autoCapitalize="words"
              maxLength={120}
              editable={!busy}
              value={name}
              onChangeText={setName}
            />
            <Text style={styles.fieldLabel}>Phone number</Text>
            <TextInput
              style={styles.modalInput}
              accessibilityLabel="Phone number"
              keyboardType="phone-pad"
              editable={!busy}
              value={phone}
              onChangeText={setPhone}
            />
            <Text style={styles.fieldLabel}>Password</Text>
            <TextInput
              style={styles.modalInput}
              accessibilityLabel="Password"
              secureTextEntry
              autoCapitalize="none"
              placeholder="At least 8 characters"
              editable={!busy}
              value={password}
              onChangeText={setPassword}
            />
            <Text style={styles.fieldLabel}>Role</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {['staff', 'chef', 'manager', 'admin'].map((option) => (
                <TouchableOpacity
                  key={option}
                  disabled={busy}
                  onPress={() => setRole(option)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: option === role }}
                  style={[
                    styles.roleBadge,
                    { flex: 1, alignItems: 'center', paddingVertical: 11, paddingHorizontal: 0 },
                    option === role && { backgroundColor: COLORS.primary },
                  ]}
                >
                  <Text
                    style={[
                      styles.roleBadgeText,
                      option === role && { color: COLORS.textWhite },
                    ]}
                  >
                    {formatRoleLabel(option)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {role === 'admin' && (
              <Text style={styles.detailLabel}>Admins can create other staff accounts.</Text>
            )}
            {!!error && (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            )}
            <TouchableOpacity
              accessibilityRole="button"
              disabled={busy}
              style={styles.submitModalBtn}
              onPress={submit}
            >
              <Text style={styles.submitModalBtnText}>
                {busy ? 'Creating…' : 'Create account'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
