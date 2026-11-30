import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../../lib/api';
import { adaptIssue, formatDateTime, timeAgo } from '../../lib/format';
import { enrichIssueImages } from '../../lib/images';
import { uploadImage } from '../../lib/media';
import { CATEGORIES_DATA } from '../../constants/categoriesData';
import {
  ADMIN_COLORS,
  ActionButton,
  AdminStatusBadge,
  confirmAction,
} from './AdminComponents';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const STATUS_NEXT = {
  reported: 'under_review',
  under_review: 'in_progress',
  in_progress: 'resolved',
};

const NEXT_LABELS = {
  reported: 'Advance to Under Review',
  under_review: 'Advance to In Progress',
  in_progress: 'Mark as Resolved',
};

export const AdminIssueDetailModal = ({
  visible,
  issueId,
  initialIssue = null,
  linkedEscalation = null,
  onClose,
  onUpdated,
  onInspectUser,
}) => {
  const [issue, setIssue] = useState(initialIssue);
  const [comments, setComments] = useState([]);
  const [escalation, setEscalation] = useState(linkedEscalation);
  const [loading, setLoading] = useState(true);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [submittingAction, setSubmittingAction] = useState(false);
  const [statusNote, setStatusNote] = useState('');
  const [showStatusPrompt, setShowStatusPrompt] = useState(false);
  const [showOverflowMenu, setShowOverflowMenu] = useState(false);
  const [selectedZoomImage, setSelectedZoomImage] = useState(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const loadData = useCallback(async () => {
    if (!issueId) return;
    setLoading(true);
    try {
      const raw = await api.issue(issueId);
      const adapted = adaptIssue(raw);
      const [enriched] = await enrichIssueImages([adapted], { resolution: true, enabled: true });
      setIssue(enriched);
    } catch {
      if (initialIssue) setIssue(adaptIssue(initialIssue));
    } finally {
      setLoading(false);
    }

    setCommentsLoading(true);
    try {
      const commData = await api.comments(issueId);
      setComments(commData.items || commData || []);
    } catch {
      setComments([]);
    } finally {
      setCommentsLoading(false);
    }

    if (linkedEscalation) {
      setEscalation(linkedEscalation);
    } else {
      try {
        const escPage = await api.adminSlaEscalations({ issueId, limit: 5 });
        const openEsc = (escPage.items || []).find((e) => e.status !== 'closed') || null;
        setEscalation(openEsc);
      } catch {
        setEscalation(null);
      }
    }
  }, [issueId, initialIssue, linkedEscalation]);

  useEffect(() => {
    if (visible && issueId) {
      loadData();
    } else {
      setShowStatusPrompt(false);
      setShowOverflowMenu(false);
      setStatusNote('');
      setEscalation(null);
    }
  }, [visible, issueId, loadData]);

  const handleAdvanceStatus = async () => {
    if (!issue) return;
    const next = STATUS_NEXT[issue.status];
    if (!next) return;

    setSubmittingAction(true);
    try {
      await api.updateIssueStatus(issue.id, next, statusNote.trim() || undefined);
      setShowStatusPrompt(false);
      setStatusNote('');
      await loadData();
      onUpdated?.();
    } catch (err) {
      Alert.alert('Status Update Failed', err.message || 'Please try again.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleToggleHide = () => {
    if (!issue) return;
    const willHide = !issue.hiddenAt;
    setShowOverflowMenu(false);
    confirmAction({
      title: willHide ? 'Quash / Hide Issue' : 'Restore Issue to Public Feed',
      message: willHide
        ? `Hide ${issue.publicRef || 'this issue'} from all public citizen feeds?`
        : `Make ${issue.publicRef || 'this issue'} visible in citizen feeds again?`,
      confirmLabel: willHide ? 'Quash Issue' : 'Restore',
      destructive: willHide,
      onConfirm: async () => {
        setSubmittingAction(true);
        try {
          await api.adminModerateIssue(issue.id, {
            hidden: willHide,
            reason: willHide ? 'Hidden by administrator' : null,
          });
          await loadData();
          onUpdated?.();
        } catch (err) {
          Alert.alert('Moderation Failed', err.message);
        } finally {
          setSubmittingAction(false);
        }
      },
    });
  };

  const handleUpdateEscalation = async (nextStatus) => {
    if (!escalation) return;
    setSubmittingAction(true);
    try {
      const updated = await api.adminUpdateSlaEscalation(escalation.id, nextStatus);
      setEscalation(updated);
      onUpdated?.();
    } catch (err) {
      Alert.alert('SLA Update Failed', err.message || 'Could not update escalation.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handlePickResolutionPhoto = async (fromCamera = false) => {
    if (!issue) return;
    try {
      setUploadingPhoto(true);
      if (Platform.OS !== 'web') {
        const permFunc = fromCamera
          ? ImagePicker.requestCameraPermissionsAsync
          : ImagePicker.requestMediaLibraryPermissionsAsync;
        const { status } = await permFunc();
        if (status !== 'granted') {
          Alert.alert(
            'Permission Required',
            `Please grant ${fromCamera ? 'camera' : 'photo library'} permission to attach proof.`
          );
          setUploadingPhoto(false);
          return;
        }
      }

      const launchFunc = fromCamera
        ? ImagePicker.launchCameraAsync
        : ImagePicker.launchImageLibraryAsync;

      const result = await launchFunc({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [16, 9],
        quality: 0.85,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const uploadedPath = await uploadImage(result.assets[0].uri, 'resolution');
        if (uploadedPath) {
          await api.attachResolutionImage(issue.id, uploadedPath);
          await loadData();
          onUpdated?.();
        }
      }
    } catch (err) {
      Alert.alert('Photo Upload Failed', err.message || 'Could not upload resolution photo.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleModerateComment = async (commentId, currentlyHidden) => {
    try {
      await api.adminModerateComment(commentId, {
        hidden: !currentlyHidden,
        reason: !currentlyHidden ? 'Comment quashed by administrator' : null,
      });
      const commData = await api.comments(issueId);
      setComments(commData.items || commData || []);
    } catch (err) {
      Alert.alert('Comment Moderation Failed', err.message);
    }
  };

  if (!visible) return null;

  const category =
    CATEGORIES_DATA.find((c) => c.id === issue?.categoryId) || {
      name: issue?.categoryName || 'Civic Infrastructure',
      icon: 'construct-outline',
    };

  const nextStatus = issue ? STATUS_NEXT[issue.status] : null;
  const isHidden = Boolean(issue?.hiddenAt);
  const isUrgent = Boolean(
    issue?.isUrgentHazard || issue?.priority === 'urgent' || issue?.priority === 'safety_hazard'
  );
  const reporterId = issue?.authorId || initialIssue?.authorId;
  const reporterHandle = issue?.authorHandle || initialIssue?.authorHandle;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.modalOverlay}
      >
        <View style={styles.modalContainer}>
          {/* Header */}
          <View style={styles.modalHeader}>
            <View style={styles.handleBar} />
            <View style={styles.headerRow}>
              <View style={styles.headerLeft}>
                <Text style={styles.refTitle}>{issue?.publicRef || 'Report details'}</Text>
                <AdminStatusBadge status={issue?.status} />
                {isUrgent && <Text style={styles.urgentInline}>· Urgent</Text>}
                {isHidden && <Text style={styles.hiddenInline}>· Hidden</Text>}
              </View>
              <TouchableOpacity
                onPress={onClose}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={22} color={ADMIN_COLORS.obsidian} />
              </TouchableOpacity>
            </View>
          </View>

          {loading && !issue ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="small" color={ADMIN_COLORS.obsidian} />
              <Text style={styles.loadingText}>Loading report…</Text>
            </View>
          ) : (
            <>
              <ScrollView
                style={styles.scrollBody}
                contentContainerStyle={styles.scrollContent}
                showsVerticalScrollIndicator={false}
              >
                {/* Linked SLA Escalation Banner */}
                {escalation && escalation.status !== 'closed' && (
                  <View style={styles.slaBanner}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.slaTitle}>
                        SLA escalation ({escalation.status}):{' '}
                        {escalation.serviceStandardTitle || escalation.serviceStandardId}
                      </Text>
                      {!!escalation.note && (
                        <Text style={styles.slaNote}>“{escalation.note}”</Text>
                      )}
                    </View>
                    <ActionButton
                      title={escalation.status === 'queued' ? 'Acknowledge' : 'Close SLA'}
                      variant="secondary"
                      size="small"
                      disabled={submittingAction}
                      onPress={() =>
                        handleUpdateEscalation(
                          escalation.status === 'queued' ? 'acknowledged' : 'closed'
                        )
                      }
                    />
                  </View>
                )}

                {/* Title, Category & Tappable Author */}
                <View style={styles.titleSection}>
                  <Text style={styles.categoryLabel}>{category.name}</Text>
                  <Text style={styles.issueTitle}>{issue?.title}</Text>
                  <Text style={styles.issueDesc}>
                    {issue?.description || 'No description filed.'}
                  </Text>

                  <View style={styles.authorMetaRow}>
                    <Text style={styles.authorMetaText}>Filed by </Text>
                    <TouchableOpacity
                      disabled={!reporterId || !onInspectUser}
                      onPress={() => {
                        if (reporterId && onInspectUser) {
                          onInspectUser(reporterId, reporterHandle);
                        }
                      }}
                    >
                      <Text
                        style={[
                          styles.authorHighlight,
                          reporterId && onInspectUser && styles.authorLink,
                        ]}
                      >
                        @{reporterHandle || 'anonymous'}
                      </Text>
                    </TouchableOpacity>
                    <Text style={styles.authorMetaText}>
                      {issue?.isAnonymous ? ' (Anonymous)' : ''} · {timeAgo(issue?.createdAt)} (
                      {formatDateTime(issue?.createdAt)})
                    </Text>
                  </View>
                </View>

                {/* Spatial Ward & Coordinates */}
                <View style={styles.intelCard}>
                  <View style={styles.intelRow}>
                    <Text style={styles.intelLabel}>Ward</Text>
                    <Text style={styles.intelValue}>
                      {issue?.areaName || 'Unmatched / Outside GHMC Ward'}
                    </Text>
                  </View>
                  <View style={styles.intelRow}>
                    <Text style={styles.intelLabel}>Location</Text>
                    <Text style={styles.intelValue}>{issue?.location || 'Coordinate point'}</Text>
                  </View>
                  {issue?.lat && issue?.lon && (
                    <View style={styles.intelRow}>
                      <Text style={styles.intelLabel}>Coordinates</Text>
                      <Text style={[styles.intelValue, styles.monospaceText]}>
                        {Number(issue.lat).toFixed(5)}, {Number(issue.lon).toFixed(5)}
                      </Text>
                    </View>
                  )}
                  <View style={[styles.intelRow, { marginBottom: 0 }]}>
                    <Text style={styles.intelLabel}>Activity</Text>
                    <Text style={styles.intelValue}>
                      {issue?.confirmationsCount || 0} confirmed · {issue?.upvotes || 0} votes ·{' '}
                      {comments.length || issue?.commentsCount || 0} comments
                    </Text>
                  </View>
                </View>

                {/* Evidence & Resolution Proof */}
                <View style={styles.sectionBlock}>
                  <Text style={styles.sectionTitle}>Photos</Text>
                  <View style={styles.photoComparisonRow}>
                    <View style={styles.photoBox}>
                      <Text style={styles.photoBoxLabel}>Before</Text>
                      {issue?.image ? (
                        <TouchableOpacity
                          activeOpacity={0.85}
                          onPress={() => setSelectedZoomImage(issue.image)}
                        >
                          <Image
                            source={
                              typeof issue.image === 'string' ? { uri: issue.image } : issue.image
                            }
                            style={styles.evidenceImage}
                            resizeMode="cover"
                          />
                        </TouchableOpacity>
                      ) : (
                        <View style={styles.noPhotoBox}>
                          <Ionicons name="image-outline" size={20} color={ADMIN_COLORS.slateMuted} />
                          <Text style={styles.noPhotoText}>No photo</Text>
                        </View>
                      )}
                    </View>

                    <View style={styles.photoBox}>
                      <Text style={styles.photoBoxLabel}>After (Resolution)</Text>
                      {issue?.resolvedImage ? (
                        <TouchableOpacity
                          activeOpacity={0.85}
                          onPress={() => setSelectedZoomImage(issue.resolvedImage)}
                        >
                          <Image
                            source={
                              typeof issue.resolvedImage === 'string'
                                ? { uri: issue.resolvedImage }
                                : issue.resolvedImage
                            }
                            style={styles.evidenceImage}
                            resizeMode="cover"
                          />
                        </TouchableOpacity>
                      ) : (
                        <View style={styles.noPhotoBox}>
                          <Ionicons name="camera-outline" size={20} color={ADMIN_COLORS.slateMuted} />
                          <Text style={styles.noPhotoText}>Pending proof</Text>
                        </View>
                      )}
                    </View>
                  </View>

                  <View style={styles.photoActionRow}>
                    <ActionButton
                      title={uploadingPhoto ? 'Uploading…' : 'Take Proof Photo'}
                      variant="secondary"
                      size="small"
                      icon="camera-outline"
                      disabled={uploadingPhoto}
                      onPress={() => handlePickResolutionPhoto(true)}
                      style={{ flex: 1 }}
                    />
                    <ActionButton
                      title={uploadingPhoto ? 'Uploading…' : 'Choose from Gallery'}
                      variant="secondary"
                      size="small"
                      icon="images-outline"
                      disabled={uploadingPhoto}
                      onPress={() => handlePickResolutionPhoto(false)}
                      style={{ flex: 1 }}
                    />
                  </View>
                </View>

                {/* Compact Milestone History */}
                {issue?.timeline && issue.timeline.length > 0 && (
                  <View style={styles.sectionBlock}>
                    <Text style={styles.sectionTitle}>Timeline</Text>
                    <View style={styles.timelineCard}>
                      {issue.timeline.map((step, idx) => {
                        const isCurrent = step.key === issue.status;
                        const isCompleted = step.completed;
                        const isLast = idx === issue.timeline.length - 1;
                        return (
                          <View key={step.key} style={styles.stepRow}>
                            <View style={styles.indicatorCol}>
                              <View
                                style={[
                                  styles.stepDot,
                                  isCompleted && styles.stepDotCompleted,
                                  isCurrent && styles.stepDotCurrent,
                                ]}
                              />
                              {!isLast && (
                                <View
                                  style={[
                                    styles.stepConnector,
                                    isCompleted && styles.stepConnectorCompleted,
                                  ]}
                                />
                              )}
                            </View>
                            <View style={styles.stepContentCol}>
                              <View style={styles.stepTitleRow}>
                                <Text
                                  style={[
                                    styles.stepLabel,
                                    (isCompleted || isCurrent) && styles.stepLabelActive,
                                  ]}
                                >
                                  {step.label}
                                </Text>
                                <Text style={styles.stepDate}>{step.date || 'Pending'}</Text>
                              </View>
                              {!!step.description && (
                                <Text style={styles.stepDesc}>{step.description}</Text>
                              )}
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                )}

                {/* Citizen Discussion & Inline Moderation */}
                <View style={styles.commentsSection}>
                  <View style={styles.commentsHeaderRow}>
                    <Text style={styles.sectionTitle}>Comments ({comments.length})</Text>
                    {commentsLoading && (
                      <ActivityIndicator size="small" color={ADMIN_COLORS.slateMuted} />
                    )}
                  </View>

                  {comments.length === 0 ? (
                    <Text style={styles.noCommentsText}>No citizen comments on this report.</Text>
                  ) : (
                    comments.map((comment) => {
                      const isCommentHidden = Boolean(comment.hiddenAt || comment.isHidden);
                      return (
                        <View
                          key={comment.id}
                          style={[
                            styles.commentCard,
                            isCommentHidden && styles.commentCardHidden,
                          ]}
                        >
                          <View style={styles.commentHeaderRow}>
                            <Text style={styles.commentAuthor}>
                              @{comment.authorHandle || comment.author || 'citizen'} ·{' '}
                              <Text style={styles.commentTime}>{timeAgo(comment.createdAt)}</Text>
                            </Text>

                            <TouchableOpacity
                              style={styles.quashCommentBtn}
                              onPress={() => handleModerateComment(comment.id, isCommentHidden)}
                            >
                              <View
                                style={[
                                  styles.miniDot,
                                  {
                                    backgroundColor: isCommentHidden
                                      ? ADMIN_COLORS.obsidian
                                      : ADMIN_COLORS.danger,
                                  },
                                ]}
                              />
                              <Text style={styles.quashCommentText}>
                                {isCommentHidden ? 'Unhide' : 'Quash'}
                              </Text>
                            </TouchableOpacity>
                          </View>

                          <Text
                            style={[
                              styles.commentBody,
                              isCommentHidden && styles.commentBodyHidden,
                            ]}
                          >
                            {comment.content || comment.text}
                          </Text>
                        </View>
                      );
                    })
                  )}
                </View>
              </ScrollView>

              {/* Inline Status Note Prompt */}
              {showStatusPrompt && nextStatus && (
                <View style={styles.statusPromptBox}>
                  <Text style={styles.statusPromptTitle}>
                    Advance to {nextStatus.replace('_', ' ')}
                  </Text>
                  <TextInput
                    style={styles.statusPromptInput}
                    placeholder="Optional dispatch or resolution note…"
                    placeholderTextColor={ADMIN_COLORS.slateMuted}
                    value={statusNote}
                    onChangeText={setStatusNote}
                    multiline
                  />
                  <View style={styles.statusPromptActions}>
                    <ActionButton
                      title="Cancel"
                      variant="secondary"
                      size="small"
                      onPress={() => setShowStatusPrompt(false)}
                    />
                    <ActionButton
                      title="Confirm"
                      variant="primary"
                      size="small"
                      loading={submittingAction}
                      onPress={handleAdvanceStatus}
                    />
                  </View>
                </View>
              )}

              {/* Overflow Action Sheet Row (for Quash/Restore) */}
              {showOverflowMenu && (
                <View style={styles.overflowMenu}>
                  <TouchableOpacity style={styles.overflowItem} onPress={handleToggleHide}>
                    <Ionicons
                      name={isHidden ? 'eye-outline' : 'eye-off-outline'}
                      size={16}
                      color={isHidden ? ADMIN_COLORS.obsidian : ADMIN_COLORS.danger}
                    />
                    <Text
                      style={[
                        styles.overflowText,
                        !isHidden && { color: ADMIN_COLORS.danger },
                      ]}
                    >
                      {isHidden ? 'Restore Issue to Public Feed' : 'Quash / Hide Issue'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Sticky Bottom Action Bar */}
              <View style={styles.stickyBar}>
                {nextStatus ? (
                  <ActionButton
                    title={NEXT_LABELS[issue?.status] || 'Advance Status'}
                    variant="primary"
                    icon="arrow-forward-outline"
                    disabled={submittingAction}
                    onPress={() => {
                      setShowOverflowMenu(false);
                      setShowStatusPrompt(true);
                    }}
                    style={{ flex: 1 }}
                  />
                ) : (
                  <View style={styles.resolvedFooterPill}>
                    <Ionicons name="checkmark-circle" size={16} color={ADMIN_COLORS.dotGreen} />
                    <Text style={styles.resolvedFooterText}>Issue Resolved</Text>
                  </View>
                )}

                <TouchableOpacity
                  style={styles.overflowBtn}
                  onPress={() => {
                    setShowStatusPrompt(false);
                    setShowOverflowMenu((v) => !v);
                  }}
                  accessibilityLabel="More issue actions"
                >
                  <Ionicons name="ellipsis-horizontal" size={18} color={ADMIN_COLORS.obsidian} />
                </TouchableOpacity>
              </View>
            </>
          )}

          {/* Full-Screen Zoom Modal */}
          {selectedZoomImage && (
            <Modal
              visible={Boolean(selectedZoomImage)}
              transparent
              animationType="fade"
              onRequestClose={() => setSelectedZoomImage(null)}
            >
              <View style={styles.zoomOverlay}>
                <TouchableOpacity
                  style={styles.zoomCloseBtn}
                  onPress={() => setSelectedZoomImage(null)}
                >
                  <Ionicons name="close-circle" size={32} color="#FFFFFF" />
                </TouchableOpacity>
                <Image
                  source={{ uri: selectedZoomImage }}
                  style={styles.zoomImageFull}
                  resizeMode="contain"
                />
              </View>
            </Modal>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: ADMIN_COLORS.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '92%',
    minHeight: '65%',
    overflow: 'hidden',
  },
  modalHeader: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: ADMIN_COLORS.slateBorder,
    backgroundColor: ADMIN_COLORS.white,
  },
  handleBar: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 10,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  refTitle: {
    fontSize: 13,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: ADMIN_COLORS.obsidian,
    marginRight: 2,
  },
  urgentInline: {
    fontSize: 12,
    fontWeight: '700',
    color: ADMIN_COLORS.danger,
  },
  hiddenInline: {
    fontSize: 12,
    fontWeight: '600',
    color: ADMIN_COLORS.slateMuted,
  },
  centerBox: {
    padding: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    marginTop: 8,
    fontSize: 12,
    color: ADMIN_COLORS.slateMuted,
  },
  scrollBody: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 28,
  },
  slaBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: ADMIN_COLORS.slateBg,
    borderColor: ADMIN_COLORS.slateBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 20,
  },
  slaTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
  },
  slaNote: {
    fontSize: 12,
    color: ADMIN_COLORS.slateBody,
    fontStyle: 'italic',
    marginTop: 4,
  },
  titleSection: {
    marginBottom: 20,
  },
  categoryLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: ADMIN_COLORS.slateMuted,
    marginBottom: 6,
  },
  issueTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: ADMIN_COLORS.slateDark,
    lineHeight: 25,
    marginBottom: 8,
  },
  issueDesc: {
    fontSize: 13.5,
    color: ADMIN_COLORS.slateBody,
    lineHeight: 20,
    marginBottom: 12,
  },
  authorMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  authorMetaText: {
    fontSize: 12,
    color: ADMIN_COLORS.slateMuted,
  },
  authorHighlight: {
    fontSize: 12,
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
  },
  authorLink: {
    textDecorationLine: 'underline',
  },
  intelCard: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: ADMIN_COLORS.slateBorder,
    paddingVertical: 14,
    marginBottom: 24,
    gap: 8,
  },
  intelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  intelLabel: {
    fontSize: 12.5,
    color: ADMIN_COLORS.slateMuted,
  },
  intelValue: {
    fontSize: 12.5,
    fontWeight: '600',
    color: ADMIN_COLORS.slateDark,
    flex: 1,
    textAlign: 'right',
  },
  monospaceText: {
    fontFamily: 'monospace',
  },
  sectionBlock: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
    marginBottom: 10,
  },
  photoComparisonRow: {
    flexDirection: 'row',
    gap: 12,
  },
  photoBox: {
    flex: 1,
  },
  photoBoxLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: ADMIN_COLORS.slateMuted,
    marginBottom: 6,
  },
  evidenceImage: {
    width: '100%',
    height: 128,
    borderRadius: 10,
    backgroundColor: '#0F172A',
  },
  noPhotoBox: {
    width: '100%',
    height: 128,
    borderRadius: 10,
    borderColor: ADMIN_COLORS.slateBorder,
    borderWidth: 1,
    borderStyle: 'dashed',
    backgroundColor: ADMIN_COLORS.slateBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noPhotoText: {
    fontSize: 11,
    color: ADMIN_COLORS.slateMuted,
    marginTop: 4,
  },
  photoActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  timelineCard: {
    paddingTop: 4,
  },
  stepRow: {
    flexDirection: 'row',
    minHeight: 38,
  },
  indicatorCol: {
    alignItems: 'center',
    width: 16,
    marginRight: 10,
    paddingTop: 3,
  },
  stepDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#CBD5E1',
  },
  stepDotCompleted: {
    backgroundColor: ADMIN_COLORS.dotGreen,
  },
  stepDotCurrent: {
    backgroundColor: ADMIN_COLORS.obsidian,
  },
  stepConnector: {
    width: 2,
    flex: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 2,
  },
  stepConnectorCompleted: {
    backgroundColor: ADMIN_COLORS.dotGreen,
  },
  stepContentCol: {
    flex: 1,
    paddingBottom: 8,
  },
  stepTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stepLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: ADMIN_COLORS.slateMuted,
  },
  stepLabelActive: {
    color: ADMIN_COLORS.slateDark,
    fontWeight: '700',
  },
  stepDate: {
    fontSize: 10.5,
    color: ADMIN_COLORS.slateMuted,
  },
  stepDesc: {
    fontSize: 11,
    color: ADMIN_COLORS.slateBody,
    marginTop: 2,
  },
  commentsSection: {
    borderTopWidth: 1,
    borderTopColor: ADMIN_COLORS.slateBorder,
    paddingTop: 14,
  },
  commentsHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  noCommentsText: {
    fontSize: 12,
    color: ADMIN_COLORS.slateMuted,
  },
  commentCard: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: ADMIN_COLORS.slateBorder,
    paddingVertical: 10,
  },
  commentCardHidden: {
    opacity: 0.65,
  },
  commentHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  commentAuthor: {
    fontSize: 11.5,
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
  },
  commentTime: {
    fontWeight: '500',
    color: ADMIN_COLORS.slateMuted,
  },
  quashCommentBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ADMIN_COLORS.white,
    borderColor: ADMIN_COLORS.slateBorder,
    borderWidth: 1,
    borderRadius: 5,
    paddingHorizontal: 7,
    paddingVertical: 3,
    gap: 4,
  },
  miniDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  quashCommentText: {
    fontSize: 10,
    fontWeight: '700',
    color: ADMIN_COLORS.slateBody,
  },
  commentBody: {
    fontSize: 12,
    color: ADMIN_COLORS.slateBody,
    lineHeight: 17,
  },
  commentBodyHidden: {
    textDecorationLine: 'line-through',
    color: ADMIN_COLORS.slateMuted,
  },
  statusPromptBox: {
    backgroundColor: ADMIN_COLORS.slateBg,
    borderTopWidth: 1,
    borderTopColor: ADMIN_COLORS.slateBorder,
    padding: 12,
  },
  statusPromptTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: ADMIN_COLORS.obsidian,
    textTransform: 'capitalize',
    marginBottom: 6,
  },
  statusPromptInput: {
    backgroundColor: ADMIN_COLORS.white,
    borderColor: ADMIN_COLORS.slateBorder,
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
    fontSize: 12,
    color: ADMIN_COLORS.slateDark,
    minHeight: 46,
    textAlignVertical: 'top',
  },
  statusPromptActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 8,
  },
  overflowMenu: {
    backgroundColor: ADMIN_COLORS.white,
    borderTopWidth: 1,
    borderTopColor: ADMIN_COLORS.slateBorder,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  overflowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  overflowText: {
    fontSize: 13,
    fontWeight: '700',
    color: ADMIN_COLORS.obsidian,
  },
  stickyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: ADMIN_COLORS.slateBorder,
    backgroundColor: ADMIN_COLORS.white,
  },
  resolvedFooterPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    borderRadius: 8,
    backgroundColor: ADMIN_COLORS.slateBg,
    borderWidth: 1,
    borderColor: ADMIN_COLORS.slateBorder,
  },
  resolvedFooterText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: ADMIN_COLORS.slateBody,
  },
  overflowBtn: {
    width: 40,
    height: 38,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: ADMIN_COLORS.slateBorder,
    backgroundColor: ADMIN_COLORS.slateBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomOverlay: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  zoomCloseBtn: {
    position: 'absolute',
    top: 40,
    right: 20,
    zIndex: 10,
  },
  zoomImageFull: {
    width: SCREEN_WIDTH,
    height: '80%',
  },
});
