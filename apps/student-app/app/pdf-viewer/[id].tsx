import React, { useState, useEffect, useCallback, Component, ErrorInfo, ReactNode } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
  Dimensions,
  ScrollView,
  Linking,
  Platform,
  Alert,
} from 'react-native';
import { WebView } from 'react-native-webview';
import * as FileSystem from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';
import * as ScreenCapture from 'expo-screen-capture';
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuthStore } from '../../src/store/useAuthStore';
import { StudyMaterial } from '@icc/shared-types';
import { academicService } from '../../src/services/academicService';
import { supabase, isSupabaseConfigured } from '../../src/lib/supabase';
import { useAppTheme } from '../../src/hooks/useAppTheme';
import {
  ArrowLeft,
  Shield,
  ExternalLink,
  RefreshCw,
  RotateCw,
  Moon,
  Sun,
  FileText,
  CheckCircle2,
  Lock,
} from 'lucide-react-native';

const { width, height } = Dimensions.get('window');

const PLACEHOLDER_PATHS = new Set([
  'bseb/class10/notes.pdf',
  'bseb/class10/uploaded_notes.pdf',
  'notes/sample.pdf',
]);

interface ErrorBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}
interface ErrorBoundaryState {
  hasError: boolean;
}

class SafeErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.warn('PDF Viewer ErrorBoundary caught:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export default function SecurePdfViewerScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string | string[] }>();
  const materialId = Array.isArray(params.id) ? params.id[0] : params.id;
  const { user } = useAuthStore();
  const theme = useAppTheme();

  const [loading, setLoading] = useState(true);
  const [material, setMaterial] = useState<StudyMaterial | null>(null);
  const [resolvedPdfUrl, setResolvedPdfUrl] = useState<string | null>(null);
  const [localPdfExists, setLocalPdfExists] = useState(false);
  const [viewerMode, setViewerMode] = useState<'gview' | 'pdfjs'>('gview');
  const [webLoading, setWebLoading] = useState(true);
  const [webError, setWebError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isLandscape, setIsLandscape] = useState(false);

  const toggleOrientation = async () => {
    try {
      if (isLandscape) {
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
        setIsLandscape(false);
      } else {
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
        setIsLandscape(true);
      }
    } catch {}
  };

  useEffect(() => {
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, []);
  const [readerDarkMode, setReaderDarkMode] = useState(theme.isDark);

  useEffect(() => {
    setReaderDarkMode(theme.isDark);
  }, [theme.isDark]);

  // Prevent screenshots/recording while viewing DRM study materials
  useEffect(() => {
    let active = true;
    if (Platform.OS !== 'web') {
      ScreenCapture.preventScreenCaptureAsync().catch(() => {});
    }
    return () => {
      if (active && Platform.OS !== 'web') {
        ScreenCapture.allowScreenCaptureAsync().catch(() => {});
      }
      active = false;
    };
  }, []);

  const resolveFileSource = useCallback(async (mat: StudyMaterial) => {
    const rawPath = (mat.file_path || '').trim();
    setLocalPdfExists(false);
    setResolvedPdfUrl(null);
    setWebError(null);
    setWebLoading(true);

    if (!rawPath || PLACEHOLDER_PATHS.has(rawPath)) {
      setWebLoading(false);
      return;
    }

    if (rawPath.startsWith('data:application/pdf;base64,')) {
      const apiUrl = `https://icconline.vercel.app/api/storage/study-material?matId=${encodeURIComponent(mat.id)}`;
      setResolvedPdfUrl(apiUrl);
      return;
    }

    if (rawPath.startsWith('file://') || rawPath.startsWith('content://')) {
      try {
        const info = await FileSystem.getInfoAsync(rawPath);
        if (info.exists) {
          setLocalPdfExists(true);
          setResolvedPdfUrl(rawPath);
        } else {
          setWebError('Local PDF file was removed from device cache. Please re-upload it.');
        }
      } catch {
        setWebError('Unable to access local PDF file.');
      }
      setWebLoading(false);
      return;
    }

    const fetchSignedFromApi = async (storagePath: string): Promise<string | null> => {
      try {
        const res = await fetch(
          `https://icconline.vercel.app/api/storage/study-material?path=${encodeURIComponent(storagePath)}`
        );
        const data = await res.json();
        if (res.ok && data?.signedUrl) return data.signedUrl;
      } catch {}
      return null;
    };

    if (rawPath.startsWith('http://') || rawPath.startsWith('https://')) {
      // Refresh Supabase signed URL if it points to private 'study-materials' bucket
      const matchMarker =
        rawPath.includes('/storage/v1/object/public/study-materials/')
          ? '/storage/v1/object/public/study-materials/'
          : rawPath.includes('/storage/v1/object/sign/study-materials/')
          ? '/storage/v1/object/sign/study-materials/'
          : null;
      if (matchMarker) {
        try {
          const storagePath = decodeURIComponent(rawPath.split(matchMarker)[1].split('?')[0]);
          const apiSigned = await fetchSignedFromApi(storagePath);
          if (apiSigned) {
            setResolvedPdfUrl(apiSigned);
            return;
          }
          if (isSupabaseConfigured) {
            const { data: signedData } = await supabase.storage
              .from('study-materials')
              .createSignedUrl(storagePath, 3600);
            if (signedData?.signedUrl) {
              setResolvedPdfUrl(signedData.signedUrl);
              return;
            }
          }
        } catch {}
      }
      setResolvedPdfUrl(rawPath);
      return;
    }

    // Relative storage path in Supabase 'study-materials' bucket
    const apiSigned = await fetchSignedFromApi(rawPath);
    if (apiSigned) {
      setResolvedPdfUrl(apiSigned);
      return;
    }

    if (isSupabaseConfigured) {
      try {
        const { data: signedData } = await supabase.storage
          .from('study-materials')
          .createSignedUrl(rawPath, 3600);
        if (signedData?.signedUrl) {
          setResolvedPdfUrl(signedData.signedUrl);
          return;
        }
        const { data: pubData } = supabase.storage
          .from('study-materials')
          .getPublicUrl(rawPath);
        if (pubData?.publicUrl) {
          setResolvedPdfUrl(pubData.publicUrl);
          return;
        }
      } catch {}
    }

    setWebLoading(false);
  }, []);

  useEffect(() => {
    let isMounted = true;
    // Always reset state immediately when materialId changes so an old PDF is never shown
    setLoading(true);
    setMaterial(null);
    setResolvedPdfUrl(null);
    setLocalPdfExists(false);
    setWebError(null);
    setWebLoading(true);

    if (!materialId) {
      setLoading(false);
      return;
    }

    academicService
      .getStudyMaterialById(materialId)
      .then(async (found) => {
        if (!isMounted) return;
        setMaterial(found);
        if (found) {
          await resolveFileSource(found);
        }
        if (isMounted) setLoading(false);
      })
      .catch(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [materialId, resolveFileSource]);

  const handleOpenExternal = async () => {
    const targetUrl = resolvedPdfUrl || material?.file_path;
    if (!targetUrl || PLACEHOLDER_PATHS.has(targetUrl)) {
      Alert.alert('Notice', 'No external PDF file is attached to this note.');
      return;
    }

    if (targetUrl.startsWith('file://') && Platform.OS === 'android') {
      try {
        const contentUri = await FileSystem.getContentUriAsync(targetUrl);
        await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
          data: contentUri,
          flags: 1,
          type: 'application/pdf',
        });
        return;
      } catch {
        Alert.alert('PDF Viewer', 'No external PDF reader app found on your device.');
        return;
      }
    }

    if (targetUrl.startsWith('http://') || targetUrl.startsWith('https://')) {
      try {
        const canOpen = await Linking.canOpenURL(targetUrl);
        if (canOpen) {
          await Linking.openURL(targetUrl);
        } else {
          await Linking.openURL(
            `https://docs.google.com/viewer?url=${encodeURIComponent(targetUrl)}`
          );
        }
      } catch {
        Alert.alert('External Viewer', 'Could not launch device PDF viewer.');
      }
    } else {
      Alert.alert('Notice', 'This material does not have a valid PDF URL yet.');
    }
  };

  if (loading) {
    return (
      <View style={[styles.centerContainer, { backgroundColor: theme.bg }]}>
        <ActivityIndicator size="large" color="#2563EB" />
        <Text style={[styles.loadingText, { color: theme.textSecondary }]}>
          Loading Study Material...
        </Text>
      </View>
    );
  }

  if (!material) {
    return (
      <View style={[styles.centerContainer, { backgroundColor: theme.bg }]}>
        <Text style={[styles.notFoundTitle, { color: theme.text }]}>Study Material Not Found</Text>
        <Text style={[styles.notFoundSub, { color: theme.textSecondary }]}>
          This material may have been updated or removed.
        </Text>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          activeOpacity={0.8}
        >
          <Text style={styles.backButtonText}>Return to Notes</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const matTitle = material.title || 'Study Material PDF';
  const matType = (material.material_type || 'notes').toUpperCase().replace('_', ' ');
  const watermarkText = `${user?.full_name || 'Enrolled Student'} • +91 ${user?.mobile_number || '9771350910'} • ICC DRM`;

  const isDark = readerDarkMode;
  const pageBg = isDark ? '#000000' : '#F8FAFC';
  const cardBg = isDark ? '#121212' : '#FFFFFF';
  const cardBorder = isDark ? '#27272A' : '#E2E8F0';
  const textColor = isDark ? '#F4F4F5' : '#0F172A';
  const textMuted = isDark ? '#A1A1AA' : '#64748B';

  const isRemotePdf =
    Boolean(resolvedPdfUrl) &&
    (resolvedPdfUrl!.startsWith('http://') || resolvedPdfUrl!.startsWith('https://'));

  const viewerUrl = isRemotePdf
    ? viewerMode === 'gview'
      ? `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(resolvedPdfUrl!)}`
      : `https://mozilla.github.io/pdf.js/web/viewer.html?file=${encodeURIComponent(resolvedPdfUrl!)}`
    : null;

  return (
    <SafeErrorBoundary
      fallback={
        <View style={[styles.centerContainer, { backgroundColor: '#000000' }]}>
          <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '700' }}>
            Reader Loaded in Fallback Mode
          </Text>
          <TouchableOpacity
            style={[styles.backButton, { marginTop: 16 }]}
            onPress={() => router.back()}
          >
            <Text style={styles.backButtonText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      }
    >
      <View style={[styles.rootContainer, { backgroundColor: pageBg }]}>
        <StatusBar hidden />
        {/* Floating Minimal Full-Screen Controls (Portrait & Landscape) */}
        <View
          style={{
            position: 'absolute',
            top: Platform.OS === 'ios' ? 44 : 14,
            left: 12,
            right: 12,
            zIndex: 50,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            pointerEvents: 'box-none',
          }}
        >
          <TouchableOpacity
            style={[
              styles.navIconBtn,
              {
                backgroundColor: 'rgba(15, 23, 42, 0.72)',
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.2)',
              },
            ]}
            onPress={() => router.back()}
            activeOpacity={0.75}
            accessibilityLabel="Go back"
          >
            <ArrowLeft size={18} color="#FFFFFF" />
          </TouchableOpacity>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            {isRemotePdf && (
              <TouchableOpacity
                style={[
                  styles.navIconBtn,
                  {
                    backgroundColor: 'rgba(15, 23, 42, 0.72)',
                    borderWidth: 1,
                    borderColor: 'rgba(255,255,255,0.2)',
                  },
                ]}
                onPress={() => {
                  setWebError(null);
                  setWebLoading(true);
                  setReloadNonce((n) => n + 1);
                }}
                activeOpacity={0.75}
                accessibilityLabel="Reload PDF"
              >
                <RefreshCw size={16} color="#FFFFFF" />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[
                styles.navIconBtn,
                {
                  backgroundColor: isLandscape ? '#2563EB' : 'rgba(15, 23, 42, 0.72)',
                  borderWidth: 1,
                  borderColor: 'rgba(255,255,255,0.2)',
                },
              ]}
              onPress={toggleOrientation}
              activeOpacity={0.75}
              accessibilityLabel="Toggle Landscape or Portrait"
            >
              <RotateCw size={16} color="#FFFFFF" />
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.navIconBtn,
                {
                  backgroundColor: 'rgba(15, 23, 42, 0.72)',
                  borderWidth: 1,
                  borderColor: 'rgba(255,255,255,0.2)',
                },
              ]}
              onPress={() => setReaderDarkMode((prev) => !prev)}
              activeOpacity={0.75}
              accessibilityLabel="Toggle reader theme"
            >
              {isDark ? (
                <Sun size={16} color="#FBBF24" />
              ) : (
                <Moon size={16} color="#FFFFFF" />
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Main PDF Content Area */}
        <View style={styles.contentWrapper}>
          {isRemotePdf && viewerUrl && !webError ? (
            <View style={{ flex: 1 }}>
              <WebView
                key={`${material.id}:${viewerMode}:${reloadNonce}`}
                source={{ uri: viewerUrl }}
                style={{ flex: 1, backgroundColor: pageBg }}
                originWhitelist={['*']}
                javaScriptEnabled
                domStorageEnabled
                allowFileAccess
                startInLoadingState
                onLoadStart={() => setWebLoading(true)}
                onLoadEnd={() => setWebLoading(false)}
                onError={() => {
                  setWebLoading(false);
                  setWebError('Could not load PDF preview in this viewer.');
                }}
                onHttpError={(e) => {
                  if (e.nativeEvent.statusCode >= 400) {
                    setWebLoading(false);
                    setWebError(`PDF viewer returned HTTP ${e.nativeEvent.statusCode}`);
                  }
                }}
              />
              {webLoading && (
                <View style={styles.webLoadingOverlay}>
                  <ActivityIndicator size="large" color="#2563EB" />
                  <Text style={[styles.loadingText, { color: textColor }]}>
                    Rendering PDF: {matTitle}
                  </Text>
                </View>
              )}
            </View>
          ) : (
            <ScrollView
              style={styles.scrollView}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={true}
            >
              <View style={[styles.docHeaderCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                <View style={styles.badgeRow}>
                  <View style={[styles.categoryBadge, { backgroundColor: '#2563EB' }]}>
                    <Text style={styles.categoryBadgeText}>IDEAL COACHING CENTRE</Text>
                  </View>
                  <View style={[styles.typeBadge, { backgroundColor: isDark ? '#1E293B' : '#DBEAFE' }]}>
                    <Text style={[styles.typeBadgeText, { color: isDark ? '#60A5FA' : '#1E40AF' }]}>
                      {matType}
                    </Text>
                  </View>
                </View>

                <Text style={[styles.docMainTitle, { color: textColor }]}>{matTitle}</Text>

                {material.title_hi && material.title_hi !== material.title ? (
                  <Text style={[styles.docDescText, { color: textMuted, marginBottom: 6 }]}>
                    {material.title_hi}
                  </Text>
                ) : null}

                {material.description ? (
                  <Text style={[styles.docDescText, { color: textMuted }]}>
                    {material.description}
                  </Text>
                ) : null}

                <View style={styles.docMetaRow}>
                  <View style={styles.docMetaItem}>
                    <CheckCircle2 size={13} color="#10B981" />
                    <Text style={[styles.docMetaValue, { color: textMuted }]}>
                      Director BADE SIR Verified
                    </Text>
                  </View>
                  <View style={styles.docMetaItem}>
                    <Lock size={13} color="#F59E0B" />
                    <Text style={[styles.docMetaValue, { color: textMuted }]}>
                      Student DRM Active
                    </Text>
                  </View>
                </View>

                {localPdfExists ? (
                  <TouchableOpacity
                    style={styles.openExternalBtn}
                    onPress={handleOpenExternal}
                    activeOpacity={0.8}
                  >
                    <FileText size={16} color="#FFFFFF" />
                    <Text style={styles.openExternalBtnText}>Open Local PDF Document</Text>
                  </TouchableOpacity>
                ) : isRemotePdf ? (
                  <View style={{ gap: 10, marginTop: 14 }}>
                    <Text style={[styles.docDescText, { color: '#EF4444' }]}>
                      {webError || 'Preview failed in current viewer.'}
                    </Text>
                    <TouchableOpacity
                      style={styles.openExternalBtn}
                      onPress={() => {
                        setWebError(null);
                        setWebLoading(true);
                        setViewerMode((prev) => (prev === 'gview' ? 'pdfjs' : 'gview'));
                      }}
                      activeOpacity={0.8}
                    >
                      <RefreshCw size={15} color="#FFFFFF" />
                      <Text style={styles.openExternalBtnText}>
                        Switch to {viewerMode === 'gview' ? 'PDF.js' : 'Google'} Viewer
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.openExternalBtn, { backgroundColor: '#0F172A' }]}
                      onPress={handleOpenExternal}
                      activeOpacity={0.8}
                    >
                      <ExternalLink size={15} color="#FFFFFF" />
                      <Text style={styles.openExternalBtnText}>Open in Device PDF App</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={[styles.noticeBox, { backgroundColor: isDark ? '#18181B' : '#F1F5F9' }]}>
                    <FileText size={20} color="#64748B" />
                    <Text style={[styles.docDescText, { color: textMuted, flex: 1 }]}>
                      {webError ||
                        'No PDF file is attached to this note yet. Please upload a PDF file from Notes or Chapter Manager.'}
                    </Text>
                  </View>
                )}
              </View>
            </ScrollView>
          )}

          {/* Dynamic Diagonal Watermark Layer (Completely Transparent to Clicks) */}
          <View style={styles.watermarkContainer} pointerEvents="none">
            <View style={styles.watermarkMatrix}>
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((idx) => (
                <Text
                  key={idx}
                  style={[
                    styles.watermarkItem,
                    { color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)' },
                  ]}
                >
                  {watermarkText}
                </Text>
              ))}
            </View>
          </View>
        </View>

        {/* Bottom Actions Bar */}
        <View
          style={[
            styles.bottomBar,
            {
              backgroundColor: isDark ? '#0A0A0A' : '#FFFFFF',
              borderTopColor: cardBorder,
            },
          ]}
        >
          <View style={{ flex: 1, marginRight: 12 }}>
            <Text
              style={[styles.bottomTitle, { color: isDark ? '#FFFFFF' : '#0F172A' }]}
              numberOfLines={1}
            >
              {matTitle}
            </Text>
            <Text style={[styles.bottomSub, { color: textMuted }]}>
              {material.file_size_bytes
                ? `${Math.round(material.file_size_bytes / 1024)} KB`
                : 'Verified Note'}
            </Text>
          </View>

          {isRemotePdf && (
            <TouchableOpacity
              style={[styles.switchBtn, { borderColor: cardBorder }]}
              onPress={() => {
                setWebError(null);
                setWebLoading(true);
                setViewerMode((prev) => (prev === 'gview' ? 'pdfjs' : 'gview'));
              }}
              activeOpacity={0.8}
            >
              <Text style={[styles.switchBtnText, { color: textColor }]}>
                {viewerMode === 'gview' ? 'PDF.js' : 'GView'}
              </Text>
            </TouchableOpacity>
          )}

          {(isRemotePdf || localPdfExists) && (
            <TouchableOpacity
              style={[styles.switchBtn, { borderColor: cardBorder, marginRight: 8 }]}
              onPress={handleOpenExternal}
              activeOpacity={0.8}
            >
              <ExternalLink size={15} color={textColor} />
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.doneBtn}
            onPress={() => router.back()}
            activeOpacity={0.8}
          >
            <Text style={styles.doneBtnText}>Close</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeErrorBoundary>
  );
}

const styles = StyleSheet.create({
  rootContainer: { flex: 1 },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    fontWeight: '600',
  },
  notFoundTitle: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 8,
    textAlign: 'center',
  },
  notFoundSub: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 20,
  },
  backButton: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
  },
  backButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 48 : 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  navIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navTitleBox: {
    flex: 1,
    marginHorizontal: 12,
  },
  navTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  navSub: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  navRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  securityBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  securityBannerText: {
    fontSize: 11,
    fontWeight: '700',
  },
  contentWrapper: {
    flex: 1,
    position: 'relative',
  },
  webLoadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  scrollView: { flex: 1 },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  docHeaderCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    marginBottom: 16,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  categoryBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  categoryBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  typeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  typeBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  docMainTitle: {
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 6,
  },
  docDescText: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  docMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    marginTop: 12,
  },
  docMetaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  docMetaValue: {
    fontSize: 12,
    fontWeight: '600',
  },
  openExternalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#2563EB',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    marginTop: 12,
  },
  openExternalBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 12,
    marginTop: 16,
  },
  watermarkContainer: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  watermarkMatrix: {
    width: width * 1.5,
    height: height,
    justifyContent: 'space-around',
    alignItems: 'center',
    transform: [{ rotate: '-28deg' }],
  },
  watermarkItem: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  bottomTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  bottomSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
  switchBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    marginRight: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  doneBtn: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  doneBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
