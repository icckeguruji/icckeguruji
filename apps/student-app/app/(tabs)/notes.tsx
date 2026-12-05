import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  Alert,
  Modal,
  TextInput,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  BookOpen,
  ShieldCheck,
  Eye,
  Download,
  CheckCircle2,
  Trash2,
  HardDriveDownload,
  Plus,
  FileText,
  Upload,
  X,
  FileCheck,
  Sparkles,
  Layers,
  ChevronRight,
} from 'lucide-react-native';
import { formatBytes } from '@icc/shared-utils';
import { CoachingHeader } from '../../src/components/CoachingHeader';
import { DataService } from '../../src/services/dataService';
import {
  academicService,
  getSafeClassId,
  AcademicSubject,
  SubSubject,
  AcademicChapter,
} from '../../src/services/academicService';
import { aiService } from '../../src/services/aiService';
import { OfflineStorageService, OfflineItem } from '../../src/services/offlineStorage';
import { useAppTheme } from '../../src/hooks/useAppTheme';
import { StudyMaterial, MaterialType } from '@icc/shared-types';
import { useAuthStore } from '../../src/store/useAuthStore';
import { supabase } from '../../src/lib/supabase';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Linking from 'expo-linking';

const API_BASE = 'https://icconline.vercel.app';

const CLASSES_LIST = [
  'Class 10',
  'Class 9',
  'Class 8',
  'Class 7',
  'Class 6',
  'Class 5',
  'Class 4',
  'Class 3',
  'Class 2',
  'Class 1',
  'Class 11',
  'Class 12',
];

const SUBJECT_FILTER_CHIPS = [
  { id: 'all', label: 'All Notes' },
  { id: 'offline', label: 'Saved Offline' },
  { id: 'Science', label: 'Science' },
  { id: 'Mathematics', label: 'Mathematics' },
  { id: 'Social Science', label: 'Social Science' },
  { id: 'Hindi', label: 'Hindi' },
  { id: 'English', label: 'English' },
  { id: 'Sanskrit', label: 'Sanskrit' },
  { id: 'Urdu', label: 'Urdu' },
];

export default function StudentNotesScreen() {
  const router = useRouter();
  const { user } = useAuthStore();
  const theme = useAppTheme();
  const isDark = theme.isDark;

  const isAdmin =
    user?.role === 'admin' ||
    user?.role === 'super_admin' ||
    user?.email === 'icckeguruji@gmail.com' ||
    user?.mobile_number === '9771350910' ||
    user?.username === 'badesir';

  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [offlineItems, setOfflineItems] = useState<OfflineItem[]>([]);
  const [downloadedIds, setDownloadedIds] = useState<string[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [activeSubject, setActiveSubject] = useState('all');
  const [activeClassFilter, setActiveClassFilter] = useState('all');
  const [activeChapterFilter, setActiveChapterFilter] = useState('all');

  // Admin Upload Note Modal & Cascading Dropdown States
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [subjectsList, setSubjectsList] = useState<AcademicSubject[]>([]);
  const [selectedClass, setSelectedClass] = useState('Class 10');
  const [selectedSubject, setSelectedSubject] = useState<AcademicSubject | null>(null);
  const [selectedSubSubject, setSelectedSubSubject] = useState<SubSubject | null>(null);
  const [chaptersList, setChaptersList] = useState<AcademicChapter[]>([]);
  const [selectedChapter, setSelectedChapter] = useState<AcademicChapter | null>(null);

  const [pickedFile, setPickedFile] = useState<{ name: string; size: number; uri: string } | null>(
    null
  );
  const [noteForm, setNoteForm] = useState({
    title: '',
    title_hi: '',
    description: '',
    material_type: 'chapter_notes' as MaterialType,
    is_free: true,
  });

  const loadOfflineVault = async () => {
    const items = await OfflineStorageService.getDownloadedItems();
    setOfflineItems(items);
    setDownloadedIds(items.map((i) => i.id));
  };

  const loadChaptersForSubject = async (sub: AcademicSubject, subSub: SubSubject | null) => {
    const chaps = await academicService.getChapters(sub.id, subSub?.id);
    setChaptersList(chaps);
    if (chaps.length > 0) {
      setSelectedChapter(chaps[0]);
    } else {
      setSelectedChapter(null);
    }
  };

  const handleSelectClass = async (cls: string) => {
    setSelectedClass(cls);
    const subs = await academicService.getSubjects(undefined, cls);
    setSubjectsList(subs);
    if (subs.length > 0) {
      setSelectedSubject(subs[0]);
      if (subs[0].has_sub_subjects && subs[0].sub_subjects && subs[0].sub_subjects.length > 0) {
        setSelectedSubSubject(subs[0].sub_subjects[0]);
        loadChaptersForSubject(subs[0], subs[0].sub_subjects[0]);
      } else {
        setSelectedSubSubject(null);
        loadChaptersForSubject(subs[0], null);
      }
    } else {
      setSelectedSubject(null);
      setSelectedSubSubject(null);
      setChaptersList([]);
      setSelectedChapter(null);
    }
  };

  const handleSelectSubject = (sub: AcademicSubject) => {
    setSelectedSubject(sub);
    if (sub.has_sub_subjects && sub.sub_subjects && sub.sub_subjects.length > 0) {
      setSelectedSubSubject(sub.sub_subjects[0]);
      loadChaptersForSubject(sub, sub.sub_subjects[0]);
    } else {
      setSelectedSubSubject(null);
      loadChaptersForSubject(sub, null);
    }
  };

  const handleSelectSubSubject = (subSub: SubSubject) => {
    if (!selectedSubject) return;
    setSelectedSubSubject(subSub);
    loadChaptersForSubject(selectedSubject, subSub);
  };

  const loadLocalMaterials = useCallback(async () => {
    try {
      const [data, subs] = await Promise.all([
        academicService.getStudyMaterials(),
        academicService.getSubjects(undefined, selectedClass),
      ]);

      setMaterials(data);

      setSubjectsList(subs);
      setSelectedSubject((prev) => {
        if (!prev && subs.length > 0) {
          const firstSub = subs[0];
          if (firstSub.has_sub_subjects && firstSub.sub_subjects && firstSub.sub_subjects.length > 0) {
            setSelectedSubSubject(firstSub.sub_subjects[0]);
            loadChaptersForSubject(firstSub, firstSub.sub_subjects[0]);
          } else {
            loadChaptersForSubject(firstSub, null);
          }
          return firstSub;
        }
        return prev;
      });

      await loadOfflineVault();
    } catch {
      // Keep current
    }
  }, [selectedClass]);

  const handleRefreshMaterials = useCallback(async () => {
    setIsSyncing(true);
    try {
      await academicService.syncFromCloud();
      await loadLocalMaterials();
    } catch {
      // Keep current
    } finally {
      setIsSyncing(false);
    }
  }, [loadLocalMaterials]);

  useEffect(() => {
    loadLocalMaterials();
    academicService.syncFromCloud().catch(() => {});
    const unsubscribe = DataService.subscribeToChanges(() => {
      loadLocalMaterials();
    });
    return () => unsubscribe();
  }, [loadLocalMaterials]);

  // AI Auto-Fill Helper for Study Material Notes
  const handleAiAutoFill = async () => {
    setAiGenerating(true);
    try {
      const subName = selectedSubSubject?.name || selectedSubject?.name || 'Science';
      const chapName = selectedChapter?.title || 'Chapter 1: Chemical Reactions';
      const auto = await aiService.autoFillStudyMaterial(noteForm.title, subName, chapName);

      setNoteForm((prev) => ({
        ...prev,
        title: prev.title.trim() || auto.title,
        title_hi: prev.title_hi.trim() || auto.title_hi,
        description: prev.description.trim() || auto.description,
      }));
      Alert.alert(
        '✨ AI Auto-Fill Complete',
        'Handwritten PDF title, Hindi translation and chapter description generated!'
      );
    } catch {
      Alert.alert('AI Notice', 'Auto-filled with curriculum standards.');
    } finally {
      setAiGenerating(false);
    }
  };

  const openDocument = (matId: string) => {
    router.push(`/pdf-viewer/${matId}`);
  };

  const handleDownloadOffline = async (mat: StudyMaterial) => {
    const success = await OfflineStorageService.saveForOffline({
      id: mat.id,
      title: mat.title,
      title_hi: mat.title_hi,
      subject: mat.subject?.name_hi || mat.subject?.name || 'General',
      board_code: 'BSEB/JAC',
      file_size_formatted: formatBytes(mat.file_size_bytes),
    });

    if (success) {
      Alert.alert(
        '💾 Saved Offline!',
        `"${mat.title}" has been encrypted and saved to your device. You can study this anytime without internet.`
      );
      await loadOfflineVault();
    } else {
      Alert.alert('Download Error', 'Could not save file to offline vault.');
    }
  };

  const handleRemoveOffline = async (id: string, title: string) => {
    Alert.alert('Remove from Device?', `Delete "${title}" from offline storage?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          await OfflineStorageService.removeOfflineItem(id);
          await loadOfflineVault();
        },
      },
    ]);
  };

  // Pick PDF file from mobile storage
  const handlePickDocument = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
      });

      if (!res.canceled && res.assets && res.assets[0]) {
        const asset = res.assets[0];
        setPickedFile({
          name: asset.name,
          size: asset.size || 2048000,
          uri: asset.uri,
        });
        if (!noteForm.title) {
          setNoteForm((prev) => ({
            ...prev,
            title: asset.name.replace('.pdf', '').replace(/_/g, ' '),
          }));
        }
      }
    } catch (err: any) {
      Alert.alert('File Picker Error', err.message || 'Could not select document');
    }
  };

  // Save Uploaded Note with Cascading Dropdown metadata
  const handleUploadNote = async () => {
    if (!noteForm.title.trim()) {
      Alert.alert('Required', 'Please enter Document Title');
      return;
    }
    if (!pickedFile?.uri) {
      Alert.alert('Required', 'Please select a PDF file first.');
      return;
    }

    if (!pickedFile?.uri) {
      Alert.alert('Required', 'Please select a PDF file first.');
      return;
    }

    try {
      const subName = selectedSubSubject?.name || selectedSubject?.name || 'Science';
      const chapName = selectedChapter?.title || 'Chapter Notes';

      const resolvedFilePath = await academicService.uploadPdfFile(
        pickedFile.uri,
        pickedFile.name || `${noteForm.title.trim()}.pdf`,
        selectedChapter?.id || 'notes'
      );

      const newMat = await academicService.addStudyMaterial({
        title: noteForm.title.trim(),
        title_hi: noteForm.title_hi.trim() || noteForm.title.trim(),
        description:
          noteForm.description.trim() ||
          `${selectedClass} • ${subName} • ${chapName}`,
        file_path: resolvedFilePath,
        file_size_bytes: pickedFile?.size || 2400000,
        material_type: noteForm.material_type,
        is_free: noteForm.is_free,
        class_id: getSafeClassId(undefined, selectedClass),
        class_name: selectedClass,
        subject_id: selectedSubject?.id,
        chapter_id: selectedChapter?.id,
      });

      setIsUploadModalOpen(false);
      setPickedFile(null);
      setNoteForm({
        title: '',
        title_hi: '',
        description: '',
        material_type: 'chapter_notes',
        is_free: true,
      });
      loadLocalMaterials();
      Alert.alert('Success', 'PDF uploaded to Google Drive & synced to all student devices!');
    } catch (err: any) {
      Alert.alert('Upload Error', err?.message || 'Failed to upload PDF to Google Drive. Please check your connection and try again.');
    }
  };

  const handleSyncPdfsToDrive = async () => {
    try {
      setIsSyncing(true);
      // 1. Migrate all inline base64 PDFs in Supabase to Google Drive
      const migRes = await fetch(`${API_BASE}/api/drive/migrate-inline`, {
        method: 'POST',
        headers: { 'x-icc-admin-email': 'icckeguruji@gmail.com' },
      });
      const migData = await migRes.json();
      if (!migRes.ok || !migData.success) {
        Alert.alert(
          'Connect Google Drive',
          migData?.error || 'Connect Google Drive first to sync PDFs.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Connect Google Drive',
              onPress: () => Linking.openURL(`${API_BASE}/api/youtube/auth?source=app_notes`),
            },
          ]
        );
        return;
      }

      // 2. Upload any file:// PDFs that still exist on this phone's storage to Google Drive
      let phoneSynced = 0;
      let phoneMissing = 0;
      for (const mat of materials) {
        const fp = mat.file_path || '';
        if (!fp.startsWith('file://')) continue;
        try {
          const info = await FileSystem.getInfoAsync(fp);
          if (!info.exists) {
            phoneMissing++;
            continue;
          }
          const b64 = await FileSystem.readAsStringAsync(fp, {
            encoding: FileSystem.EncodingType.Base64,
          });
          const upRes = await fetch(`${API_BASE}/api/drive/upload`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-icc-admin-email': 'icckeguruji@gmail.com',
            },
            body: JSON.stringify({
              fileName: `${(mat.title || 'notes').replace(/[^\w\s-]/g, '').trim() || 'notes'}.pdf`,
              mimeType: 'application/pdf',
              base64Data: b64,
            }),
          });
          const upData = await upRes.json();
          if (upRes.ok && upData.success && upData.url) {
            await supabase.from('study_materials').update({ file_path: upData.url }).eq('id', mat.id);
            phoneSynced++;
          }
        } catch {
          phoneMissing++;
        }
      }

      await academicService.syncFromCloud();
      await loadLocalMaterials();
      Alert.alert(
        'Google Drive Sync Complete',
        `• Cloud Base64 PDFs moved to Drive: ${migData.migrated}\n• Local Phone PDFs recovered to Drive: ${phoneSynced}\n• Missing from this phone cache (re-upload once): ${phoneMissing}`
      );
    } catch (e: any) {
      Alert.alert('Sync Error', e?.message || 'Could not sync PDFs to Google Drive.');
    } finally {
      setIsSyncing(false);
    }
  };

  // Delete Study Material
  const handleDeleteNote = (id: string, title: string) => {
    Alert.alert('Delete Note?', `Are you sure you want to permanently delete "${title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await academicService.deleteStudyMaterial(id);
            loadLocalMaterials();
            Alert.alert('Success', 'Note removed from cloud database successfully.');
          } catch (err: any) {
            Alert.alert('Database Error', err?.message || 'Failed to delete note from database.');
          }
        },
      },
    ]);
  };

  const filteredMaterials = materials.filter((mat) => {
    if (activeSubject === 'offline') {
      return downloadedIds.includes(mat.id);
    }
    if (activeClassFilter !== 'all') {
      const targetClassId = getSafeClassId(undefined, activeClassFilter);
      const classMatch =
        mat.class_id === targetClassId ||
        (mat.description || '').toLowerCase().includes(activeClassFilter.toLowerCase());
      if (!classMatch) return false;
    }
    if (activeChapterFilter !== 'all' && mat.chapter_id !== activeChapterFilter) {
      return false;
    }
    if (activeSubject === 'all') {
      return true;
    }
    const filterLower = activeSubject.toLowerCase();
    const titleLower = (mat.title + ' ' + (mat.title_hi || '') + ' ' + (mat.description || '')).toLowerCase();
    const matchedSub = subjectsList.find((s) => s.id === mat.subject_id);
    const matSubLower = (mat.subject?.name || matchedSub?.name || '').toLowerCase();

    if (filterLower === 'science') {
      return (
        matSubLower.includes('science') ||
        titleLower.includes('chem') ||
        titleLower.includes('sci') ||
        titleLower.includes('bio') ||
        titleLower.includes('phy') ||
        titleLower.includes('विज्ञान')
      );
    }
    if (filterLower === 'mathematics') {
      return (
        matSubLower.includes('math') ||
        titleLower.includes('math') ||
        titleLower.includes('real number') ||
        titleLower.includes('गणित')
      );
    }
    if (filterLower === 'social science') {
      return (
        matSubLower.includes('social') ||
        titleLower.includes('sst') ||
        titleLower.includes('history') ||
        titleLower.includes('geography') ||
        titleLower.includes('civics') ||
        titleLower.includes('सामाजिक')
      );
    }
    if (filterLower === 'urdu') {
      return (
        matSubLower.includes('urdu') ||
        titleLower.includes('urdu') ||
        titleLower.includes('اردو')
      );
    }
    if (filterLower === 'hindi') {
      return (
        matSubLower.includes('hindi') ||
        titleLower.includes('hindi') ||
        titleLower.includes('हिंदी')
      );
    }
    if (filterLower === 'english') {
      return (
        matSubLower.includes('english') ||
        titleLower.includes('english')
      );
    }
    if (filterLower === 'sanskrit') {
      return (
        matSubLower.includes('sanskrit') ||
        titleLower.includes('sanskrit') ||
        titleLower.includes('संस्कृत')
      );
    }

    return titleLower.includes(filterLower);
  });

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]} edges={['top', 'left', 'right']}>
      {/* Branded Coaching Header with Logo, Name & Live Sync */}
      <CoachingHeader onRefresh={handleRefreshMaterials} isSyncing={isSyncing} />

      {/* Admin Action Bar */}
      {isAdmin && (
        <View style={styles.adminBar}>
          <View style={styles.adminBadgeRow}>
            <ShieldCheck size={14} color="#B45309" />
            <Text style={styles.adminBadgeText}>Director PDF Library</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {materials.some((m) => (m.file_path || '').startsWith('file://') || (m.file_path || '').startsWith('data:')) && (
              <TouchableOpacity
                style={[styles.uploadBtn, { backgroundColor: '#059669' }]}
                onPress={handleSyncPdfsToDrive}
                activeOpacity={0.8}
              >
                <Text style={styles.uploadBtnText}>Sync to Drive</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.uploadBtn}
              onPress={() => setIsUploadModalOpen(true)}
              activeOpacity={0.8}
            >
              <Plus size={15} color="#FFFFFF" />
              <Text style={styles.uploadBtnText}>+ Upload PDF</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Class Filter Bar */}
      <View style={[styles.subjectBar, { borderBottomWidth: 0, paddingBottom: 0 }]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.subjectScroll}
        >
          {['all', 'Class 10', 'Class 12', 'Class 11', 'Class 9', 'Class 8'].map((cls) => (
            <TouchableOpacity
              key={cls}
              style={[styles.subjectChip, activeClassFilter === cls && styles.subjectChipActive]}
              onPress={() => {
                setActiveClassFilter(cls);
                setActiveChapterFilter('all');
              }}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.subjectChipText,
                  activeClassFilter === cls && styles.subjectChipTextActive,
                ]}
              >
                {cls === 'all' ? 'All Classes' : cls}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Subject Filter Bar with Offline Tab */}
      <View style={styles.subjectBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.subjectScroll}
        >
          {SUBJECT_FILTER_CHIPS.map((sub) => {
            const isOffline = sub.id === 'offline';
            const label = isOffline ? `💾 Saved Offline (${downloadedIds.length})` : sub.label;
            return (
              <TouchableOpacity
                key={sub.id}
                style={[styles.subjectChip, activeSubject === sub.id && styles.subjectChipActive]}
                onPress={() => {
                  setActiveSubject(sub.id);
                  setActiveChapterFilter('all');
                }}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.subjectChipText,
                    activeSubject === sub.id && styles.subjectChipTextActive,
                  ]}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={isSyncing}
            onRefresh={handleRefreshMaterials}
            colors={['#2563EB']}
            tintColor="#2563EB"
          />
        }
      >
        <View style={styles.notesList}>
          {filteredMaterials.length === 0 ? (
            <View style={styles.emptyContainer}>
              <BookOpen size={44} color="#94A3B8" />
              <Text style={styles.emptyTitle}>No Study Materials</Text>
              <Text style={styles.emptySub}>
                {isAdmin
                  ? 'Tap "+ Upload PDF" above to upload study materials or chapter notes.'
                  : 'No notes uploaded for this filter yet. Please check back soon.'}
              </Text>
            </View>
          ) : (
            filteredMaterials.map((mat) => {
              const isSaved = downloadedIds.includes(mat.id);
              return (
                <View
                  key={mat.id}
                  style={[
                    styles.noteCard,
                    {
                      backgroundColor: theme.surfaceCard,
                      borderColor: theme.cardBorder,
                    },
                  ]}
                >
                  <View style={styles.cardHeader}>
                    <View style={styles.noteIconBox}>
                      <BookOpen size={22} color="#2563EB" />
                    </View>

                    <View style={styles.noteHeaderMeta}>
                      <View style={styles.noteTypeRow}>
                        <Text style={styles.noteType}>
                          {mat.material_type.toUpperCase().replace('_', ' ')}
                        </Text>
                        <Text style={styles.fileSize}>{formatBytes(mat.file_size_bytes)}</Text>
                        {isSaved && (
                          <View style={styles.offlinePill}>
                            <Text style={styles.offlinePillText}>💾 Offline Ready</Text>
                          </View>
                        )}
                        {mat.is_free && (
                          <View style={styles.freePill}>
                            <Text style={styles.freePillText}>FREE</Text>
                          </View>
                        )}
                      </View>
                      <Text
                        style={[styles.noteTitle, { color: theme.text }]}
                        numberOfLines={2}
                      >
                        {mat.title}
                      </Text>
                    </View>
                  </View>

                  {mat.description ? (
                    <Text
                      style={[styles.noteDesc, { color: theme.textSecondary }]}
                      numberOfLines={2}
                    >
                      {mat.description}
                    </Text>
                  ) : null}

                  {/* Actions: In-App Reader & Offline Download */}
                  <View style={styles.actionButtonGroup}>
                    <TouchableOpacity
                      style={styles.readBtn}
                      onPress={() => openDocument(mat.id)}
                      activeOpacity={0.8}
                    >
                      <Eye size={16} color="#FFFFFF" />
                      <Text style={styles.readBtnText}>Read (Secure)</Text>
                    </TouchableOpacity>

                    {isSaved ? (
                      <TouchableOpacity
                        style={styles.downloadedBtn}
                        onPress={() => handleRemoveOffline(mat.id, mat.title)}
                        activeOpacity={0.7}
                      >
                        <CheckCircle2 size={16} color="#059669" />
                        <Text style={styles.downloadedBtnText}>Saved 💾</Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        style={styles.downloadBtn}
                        onPress={() => handleDownloadOffline(mat)}
                        activeOpacity={0.7}
                      >
                        <HardDriveDownload size={16} color="#2563EB" />
                        <Text style={styles.downloadBtnText}>Save Offline</Text>
                      </TouchableOpacity>
                    )}

                    {/* Admin Delete Action */}
                    {isAdmin && (
                      <TouchableOpacity
                        style={styles.deleteNoteBtn}
                        onPress={() => handleDeleteNote(mat.id, mat.title)}
                      >
                        <Trash2 size={16} color="#EF4444" />
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>

      {/* Admin Upload PDF Notes Modal */}
      <Modal
        visible={isUploadModalOpen}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setIsUploadModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: isDark ? '#121212' : '#FFFFFF',
                borderColor: isDark ? '#27272A' : '#E2E8F0',
                borderWidth: isDark ? 1 : 0,
              },
            ]}
          >
            <View
              style={[
                styles.modalHeader,
                {
                  backgroundColor: isDark ? '#000000' : '#F8FAFC',
                  borderBottomColor: isDark ? '#27272A' : '#E2E8F0',
                },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <FileText size={20} color="#2563EB" />
                <Text style={[styles.modalTitle, { color: theme.text }]}>Upload Handwritten PDF Notes</Text>
              </View>
              <TouchableOpacity onPress={() => setIsUploadModalOpen(false)}>
                <X size={20} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalBody}>
              {/* AI Auto-Fill Helper */}
              <TouchableOpacity
                style={[
                  styles.aiHelperBanner,
                  {
                    backgroundColor: isDark ? '#1E1530' : '#F3E8FF',
                    borderColor: isDark ? '#6B21A8' : '#D8B4FE',
                  },
                ]}
                onPress={handleAiAutoFill}
                disabled={aiGenerating}
                activeOpacity={0.8}
              >
                <Sparkles size={16} color="#A855F7" />
                <Text style={[styles.aiHelperText, { color: isDark ? '#C084FC' : '#6B21A8' }]}>
                  {aiGenerating ? 'AI Generating Notes...' : '✨ Auto-Fill Missing Fields with AI'}
                </Text>
              </TouchableOpacity>

              {/* 1. Class Dropdown Selector */}
              <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>1. Select Target Class *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6 }}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {CLASSES_LIST.map((cls) => (
                    <TouchableOpacity
                      key={cls}
                      style={[
                        styles.dropdownPill,
                        {
                          backgroundColor: isDark ? '#18181B' : '#F1F5F9',
                          borderColor: isDark ? '#27272A' : '#CBD5E1',
                        },
                        selectedClass === cls && styles.dropdownPillActive,
                      ]}
                      onPress={() => handleSelectClass(cls)}
                    >
                      <Text
                        style={[
                          styles.dropdownPillText,
                          { color: selectedClass === cls ? '#FFFFFF' : theme.textSecondary },
                          selectedClass === cls && styles.dropdownPillTextActive,
                        ]}
                      >
                        {cls}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>

              {/* 2. Subject Dropdown Selector */}
              <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>2. Select Subject *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6 }}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {subjectsList.map((sub) => (
                    <TouchableOpacity
                      key={sub.id}
                      style={[
                        styles.dropdownPill,
                        {
                          backgroundColor: isDark ? '#18181B' : '#F1F5F9',
                          borderColor: isDark ? '#27272A' : '#CBD5E1',
                        },
                        selectedSubject?.id === sub.id && styles.dropdownPillActive,
                      ]}
                      onPress={() => handleSelectSubject(sub)}
                    >
                      <Text
                        style={[
                          styles.dropdownPillText,
                          { color: selectedSubject?.id === sub.id ? '#FFFFFF' : theme.textSecondary },
                          selectedSubject?.id === sub.id && styles.dropdownPillTextActive,
                        ]}
                      >
                        {sub.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>

              {/* 3. Sub-Subject Dropdown Selector (If Multi-Disciplinary) */}
              {selectedSubject?.has_sub_subjects && selectedSubject.sub_subjects ? (
                <View style={{ marginBottom: 6 }}>
                  <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>3. Select Sub-Subject (Discipline) *</Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {selectedSubject.sub_subjects.map((subSub) => (
                      <TouchableOpacity
                        key={subSub.id}
                        style={[
                          styles.dropdownPill,
                          {
                            backgroundColor: isDark ? '#18181B' : '#F1F5F9',
                            borderColor: isDark ? '#27272A' : '#CBD5E1',
                          },
                          selectedSubSubject?.id === subSub.id && styles.dropdownPillActiveGreen,
                        ]}
                        onPress={() => handleSelectSubSubject(subSub)}
                      >
                        <Text
                          style={[
                            styles.dropdownPillText,
                            { color: selectedSubSubject?.id === subSub.id ? '#FFFFFF' : theme.textSecondary },
                            selectedSubSubject?.id === subSub.id && styles.dropdownPillTextActive,
                          ]}
                        >
                          {subSub.name}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              ) : null}

              {/* 4. Chapter Dropdown Selector */}
              <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>4. Select Curriculum Chapter (Auto-Linked) *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {chaptersList.map((chap) => (
                    <TouchableOpacity
                      key={chap.id}
                      style={[
                        styles.dropdownPill,
                        {
                          backgroundColor: isDark ? '#18181B' : '#F1F5F9',
                          borderColor: isDark ? '#27272A' : '#CBD5E1',
                        },
                        selectedChapter?.id === chap.id && styles.dropdownPillActiveAmber,
                      ]}
                      onPress={() => setSelectedChapter(chap)}
                    >
                      <Text
                        style={[
                          styles.dropdownPillText,
                          { color: selectedChapter?.id === chap.id ? '#FFFFFF' : theme.textSecondary },
                          selectedChapter?.id === chap.id && styles.dropdownPillTextActive,
                        ]}
                        numberOfLines={1}
                      >
                        {chap.title}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>

              {/* Document Picker Box */}
              <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>5. Select PDF File from Device *</Text>
              <TouchableOpacity
                style={[
                  styles.filePickerBox,
                  {
                    backgroundColor: isDark ? '#18181B' : '#F8FAFC',
                    borderColor: isDark ? '#27272A' : '#CBD5E1',
                  },
                  pickedFile && styles.filePickerBoxSelected,
                ]}
                onPress={handlePickDocument}
                activeOpacity={0.8}
              >
                {pickedFile ? (
                  <View style={{ alignItems: 'center', gap: 4 }}>
                    <FileCheck size={32} color="#059669" />
                    <Text style={[styles.pickedFileName, { color: theme.text }]} numberOfLines={1}>
                      {pickedFile.name}
                    </Text>
                    <Text style={styles.pickedFileSize}>
                      {formatBytes(pickedFile.size)} • Tap to change file
                    </Text>
                  </View>
                ) : (
                  <View style={{ alignItems: 'center', gap: 6 }}>
                    <Upload size={32} color="#3B82F6" />
                    <Text style={[styles.pickerPromptTitle, { color: theme.text }]}>Select PDF from Device Storage</Text>
                    <Text style={[styles.pickerPromptSub, { color: theme.textSecondary }]}>
                      Handwritten notes, NCERT solutions or question bank
                    </Text>
                  </View>
                )}
              </TouchableOpacity>

              <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>Document Title *</Text>
              <TextInput
                style={[
                  styles.textInput,
                  {
                    backgroundColor: theme.inputBg,
                    borderColor: theme.inputBorder,
                    color: theme.text,
                  },
                ]}
                placeholderTextColor={theme.textMuted}
                placeholder="e.g. Chapter 1: Chemical Reactions Master Notes"
                value={noteForm.title}
                onChangeText={(text) => setNoteForm((prev) => ({ ...prev, title: text, title_hi: text }))}
              />

              <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>Description / Topics Covered</Text>
              <TextInput
                style={[
                  styles.textInput,
                  {
                    minHeight: 60,
                    backgroundColor: theme.inputBg,
                    borderColor: theme.inputBorder,
                    color: theme.text,
                  },
                ]}
                placeholderTextColor={theme.textMuted}
                multiline
                placeholder="Key concepts, formula sheets, NCERT questions..."
                value={noteForm.description}
                onChangeText={(text) => setNoteForm((prev) => ({ ...prev, description: text }))}
              />

              <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>Material Type</Text>
              <View style={styles.typeRow}>
                {[
                  { id: 'chapter_notes' as MaterialType, label: 'Chapter Notes' },
                  { id: 'formula_sheet' as MaterialType, label: 'Formula Sheet' },
                  { id: 'pyq' as MaterialType, label: 'PYQ Solutions' },
                  { id: 'revision_notes' as MaterialType, label: 'Revision' },
                ].map((type) => (
                  <TouchableOpacity
                    key={type.id}
                    style={[
                      styles.typeChip,
                      {
                        backgroundColor: isDark ? '#18181B' : '#F1F5F9',
                        borderColor: isDark ? '#27272A' : '#E2E8F0',
                      },
                      noteForm.material_type === type.id && styles.typeChipActive,
                    ]}
                    onPress={() =>
                      setNoteForm((prev) => ({ ...prev, material_type: type.id }))
                    }
                  >
                    <Text
                      style={[
                        styles.typeChipText,
                        { color: noteForm.material_type === type.id ? '#FFFFFF' : theme.textSecondary },
                        noteForm.material_type === type.id && styles.typeChipTextActive,
                      ]}
                    >
                      {type.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.freeToggleRow}>
                <TouchableOpacity
                  style={[
                    styles.toggleBtn,
                    {
                      backgroundColor: isDark ? '#18181B' : '#F1F5F9',
                      borderColor: isDark ? '#27272A' : '#CBD5E1',
                    },
                    noteForm.is_free && styles.toggleBtnActive,
                  ]}
                  onPress={() => setNoteForm((p) => ({ ...p, is_free: true }))}
                >
                  <Text
                    style={[styles.toggleBtnText, noteForm.is_free && styles.toggleBtnTextActive]}
                  >
                    Free Access For All Students
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.toggleBtn,
                    {
                      backgroundColor: isDark ? '#18181B' : '#F1F5F9',
                      borderColor: isDark ? '#27272A' : '#CBD5E1',
                    },
                    !noteForm.is_free && styles.toggleBtnActive,
                  ]}
                  onPress={() => setNoteForm((p) => ({ ...p, is_free: false }))}
                >
                  <Text
                    style={[
                      styles.toggleBtnText,
                      !noteForm.is_free && styles.toggleBtnTextActive,
                    ]}
                  >
                    Enrolled Students Only
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>

            <View
              style={[
                styles.modalFooter,
                {
                  backgroundColor: isDark ? '#000000' : '#F8FAFC',
                  borderTopColor: isDark ? '#27272A' : '#E2E8F0',
                },
              ]}
            >
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setIsUploadModalOpen(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={handleUploadNote}>
                <Text style={styles.saveBtnText}>Save to PDF Library</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  adminBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  adminBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  adminBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#92400E',
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#2563EB',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  uploadBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  subjectBar: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  subjectScroll: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  subjectChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
  },
  subjectChipActive: {
    backgroundColor: '#2563EB',
  },
  subjectChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  subjectChipTextActive: {
    color: '#FFFFFF',
  },
  scroll: {
    padding: 16,
    paddingBottom: 30,
  },
  notesList: {
    gap: 12,
  },
  noteCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardHeader: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 8,
  },
  noteIconBox: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  noteHeaderMeta: {
    flex: 1,
  },
  noteTypeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 4,
  },
  noteType: {
    fontSize: 10,
    fontWeight: '800',
    color: '#2563EB',
  },
  fileSize: {
    fontSize: 10,
    color: '#94A3B8',
  },
  offlinePill: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  offlinePillText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#059669',
  },
  freePill: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  freePillText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#166534',
  },
  noteTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  noteDesc: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 16,
    marginBottom: 10,
  },
  actionButtonGroup: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  readBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
    paddingVertical: 8,
    borderRadius: 6,
    gap: 6,
  },
  readBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  downloadBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EFF6FF',
    paddingVertical: 8,
    borderRadius: 6,
    gap: 6,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  downloadBtnText: {
    color: '#2563EB',
    fontSize: 12,
    fontWeight: '700',
  },
  downloadedBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F0FDF4',
    paddingVertical: 8,
    borderRadius: 6,
    gap: 6,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  downloadedBtnText: {
    color: '#059669',
    fontSize: 12,
    fontWeight: '700',
  },
  deleteNoteBtn: {
    padding: 8,
    backgroundColor: '#FEF2F2',
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '90%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalBody: {
    padding: 16,
  },
  aiHelperBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F5F3FF',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DDD6FE',
    marginBottom: 12,
  },
  aiHelperText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#6D28D9',
  },
  dropdownPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dropdownPillActive: {
    backgroundColor: '#2563EB',
    borderColor: '#2563EB',
  },
  dropdownPillActiveGreen: {
    backgroundColor: '#059669',
    borderColor: '#059669',
  },
  dropdownPillActiveAmber: {
    backgroundColor: '#D97706',
    borderColor: '#D97706',
  },
  dropdownPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  dropdownPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  filePickerBox: {
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
    borderRadius: 12,
    padding: 16,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    marginBottom: 10,
  },
  filePickerBoxSelected: {
    borderColor: '#059669',
    backgroundColor: '#F0FDF4',
  },
  pickerPromptTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#2563EB',
  },
  pickerPromptSub: {
    fontSize: 11,
    color: '#64748B',
  },
  pickedFileName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#065F46',
  },
  pickedFileSize: {
    fontSize: 11,
    color: '#047857',
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 4,
    marginTop: 8,
  },
  textInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: '#0F172A',
  },
  formRow: {
    flexDirection: 'row',
    gap: 10,
  },
  typeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  typeChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#F1F5F9',
    borderRadius: 6,
  },
  typeChipActive: {
    backgroundColor: '#2563EB',
  },
  typeChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  typeChipTextActive: {
    color: '#FFFFFF',
  },
  freeToggleRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: 8,
    backgroundColor: '#F1F5F9',
    borderRadius: 6,
    alignItems: 'center',
  },
  toggleBtnActive: {
    backgroundColor: '#2563EB',
  },
  toggleBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  toggleBtnTextActive: {
    color: '#FFFFFF',
  },
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B',
  },
  saveBtn: {
    flex: 2,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: '#2563EB',
    alignItems: 'center',
  },
  saveBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginVertical: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1E293B',
    marginTop: 10,
    marginBottom: 4,
  },
  emptySub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
});
