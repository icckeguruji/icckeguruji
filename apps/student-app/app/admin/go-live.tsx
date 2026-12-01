import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  Linking,
  Share,
  AppState,
  Image,
  Platform,
  StatusBar,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import * as ImagePicker from 'expo-image-picker';
import * as ScreenOrientation from 'expo-screen-orientation';
import { ArrowLeft, Radio, Youtube, Copy, Calendar, Clock, RefreshCw, CheckCircle2, Image as ImageIcon } from 'lucide-react-native';
import { academicService, AcademicSubject, AcademicChapter } from '../../src/services/academicService';
import { Course, LiveClass } from '@icc/shared-types';
import { formatIST } from '@icc/shared-utils';
import { useAppTheme } from '../../src/hooks/useAppTheme';
import { InAppRtmpBroadcaster } from '../../src/components/InAppRtmpBroadcaster';
import { DateTimePickerModal } from '../../src/components/DateTimePickerModal';

const API_BASE = 'https://icconline.vercel.app';
const YT_TOKEN_STORAGE_KEY = 'icc_yt_oauth_token_b64';
const RTMP_MAP_STORAGE_KEY = 'icc_yt_rtmp_map_v1';
const CLASS_FILTERS = ['All', 'Class 10', 'Class 12', 'Class 11', 'Class 9', 'Class 8'];

export default function AdminGoLiveScreen() {
  const router = useRouter();
  const { yt_token, liveClassId, autoStart } = useLocalSearchParams<{
    yt_token?: string;
    liveClassId?: string;
    autoStart?: string;
  }>();
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const theme = useAppTheme();
  const isDark = theme.isDark;

  const [storedYtToken, setStoredYtToken] = useState<string | null>(null);
  const [ytStatus, setYtStatus] = useState<{
    configured: boolean;
    connected: boolean;
    channelTitle?: string | null;
  }>({ configured: false, connected: false });
  const [loadingStatus, setLoadingStatus] = useState(true);

  const [selectedClass, setSelectedClass] = useState('All');
  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [subjects, setSubjects] = useState<AcademicSubject[]>([]);
  const [selectedSubject, setSelectedSubject] = useState<AcademicSubject | null>(null);
  const [chapters, setChapters] = useState<AcademicChapter[]>([]);
  const [selectedChapter, setSelectedChapter] = useState<AcademicChapter | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'unlisted' | 'public' | 'private'>('unlisted');
  const [latencyPreference, setLatencyPreference] = useState<'ultraLow' | 'low' | 'normal'>('low');
  const [enableDvr, setEnableDvr] = useState(true);
  const [madeForKids, setMadeForKids] = useState(false);
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [thumbnailBase64, setThumbnailBase64] = useState<string | null>(null);
  const [thumbnailMimeType, setThumbnailMimeType] = useState<string>('image/jpeg');
  const [scheduleMode, setScheduleMode] = useState<'now' | 'later'>('now');
  const [scheduledDate, setScheduledDate] = useState<Date>(() => new Date(Date.now() + 60_000));
  const [scheduledDisplay, setScheduledDisplay] = useState<string>('Select Date & Time');
  const [isDateTimePickerOpen, setIsDateTimePickerOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [scheduledLives, setScheduledLives] = useState<LiveClass[]>([]);
  const [autoStartBroadcaster, setAutoStartBroadcaster] = useState(false);
  const transitionInFlightRef = useRef<string | null>(null);

  const saveRtmpDetails = async (videoId: string, rtmpUrl: string, streamKey: string, watchUrl: string) => {
    try {
      let map: Record<string, any> = {};
      if (Platform.OS !== 'web') {
        const raw = await SecureStore.getItemAsync(RTMP_MAP_STORAGE_KEY);
        if (raw) map = JSON.parse(raw);
        map[videoId] = { rtmpUrl, streamKey, watchUrl };
        await SecureStore.setItemAsync(RTMP_MAP_STORAGE_KEY, JSON.stringify(map));
      } else if (typeof window !== 'undefined') {
        const raw = localStorage.getItem(RTMP_MAP_STORAGE_KEY);
        if (raw) map = JSON.parse(raw);
        map[videoId] = { rtmpUrl, streamKey, watchUrl };
        localStorage.setItem(RTMP_MAP_STORAGE_KEY, JSON.stringify(map));
      }
    } catch {}
  };

  const loadRtmpDetails = async (videoId: string): Promise<{ rtmpUrl: string; streamKey: string; watchUrl: string } | null> => {
    try {
      let raw: string | null = null;
      if (Platform.OS !== 'web') {
        raw = await SecureStore.getItemAsync(RTMP_MAP_STORAGE_KEY);
      } else if (typeof window !== 'undefined') {
        raw = localStorage.getItem(RTMP_MAP_STORAGE_KEY);
      }
      if (raw) {
        const map = JSON.parse(raw);
        return map[videoId] || null;
      }
    } catch {}
    return null;
  };

  const refreshScheduledLives = useCallback(async () => {
    try {
      const all = await academicService.getLiveClasses();
      setScheduledLives(all.filter((l) => l.status === 'scheduled'));
    } catch {}
  }, []);

  const [activeBroadcast, setActiveBroadcast] = useState<{
    videoId: string;
    rtmpUrl: string;
    streamKey: string;
    watchUrl: string;
    liveClassId?: string;
    state: 'ready' | 'live' | 'complete';
  } | null>(null);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');

  const isLandscapeFullscreen = orientation === 'landscape' && Boolean(activeBroadcast);

  const handleToggleOrientation = useCallback(async () => {
    const next = orientation === 'portrait' ? 'landscape' : 'portrait';
    setOrientation(next);
    if (Platform.OS !== 'web') {
      try {
        await ScreenOrientation.lockAsync(
          next === 'landscape'
            ? ScreenOrientation.OrientationLock.LANDSCAPE
            : ScreenOrientation.OrientationLock.PORTRAIT_UP
        );
      } catch (e) {
        console.warn('ScreenOrientation lock error:', e);
      }
    }
  }, [orientation]);

  useEffect(() => {
    return () => {
      academicService.setActiveBroadcastVideoId(null);
      if (Platform.OS !== 'web') {
        ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    if (!liveClassId) return;
    academicService.getLiveClasses().then(async (all) => {
      const target = all.find((l) => l.id === liveClassId);
      if (!target) return;
      const rtmp = await loadRtmpDetails(target.youtube_video_id);
      if (!rtmp) {
        Alert.alert(
          'Stream Key Missing',
          'RTMP stream key for this scheduled class is not saved on this device. Please create a new YouTube Live.'
        );
        return;
      }
      setAutoStartBroadcaster(autoStart === '1');
      setActiveBroadcast({
        videoId: target.youtube_video_id,
        rtmpUrl: rtmp.rtmpUrl,
        streamKey: rtmp.streamKey,
        watchUrl: rtmp.watchUrl,
        liveClassId: target.id,
        state: target.status === 'live' ? 'live' : 'ready',
      });
    });
  }, [liveClassId, autoStart]);

  const saveTokenLocally = async (tok: string) => {
    setStoredYtToken(tok);
    try {
      if (Platform.OS !== 'web') {
        await SecureStore.setItemAsync(YT_TOKEN_STORAGE_KEY, tok);
      } else if (typeof window !== 'undefined') {
        localStorage.setItem(YT_TOKEN_STORAGE_KEY, tok);
      }
    } catch {}
  };

  const loadLocalToken = async (): Promise<string | null> => {
    try {
      if (Platform.OS !== 'web') {
        return await SecureStore.getItemAsync(YT_TOKEN_STORAGE_KEY);
      } else if (typeof window !== 'undefined') {
        return localStorage.getItem(YT_TOKEN_STORAGE_KEY);
      }
    } catch {}
    return null;
  };

  const fetchYtStatus = useCallback(async (overrideToken?: string | null) => {
    setLoadingStatus(true);
    try {
      const tok = overrideToken ?? storedYtToken ?? (await loadLocalToken());
      if (tok && !storedYtToken) setStoredYtToken(tok);
      const headers: Record<string, string> = {};
      if (tok) headers['x-icc-yt-token'] = tok;
      const res = await fetch(`${API_BASE}/api/youtube/status`, { headers });
      const data = await res.json();
      setYtStatus(data);
    } catch {
    } finally {
      setLoadingStatus(false);
    }
  }, [storedYtToken]);

  useEffect(() => {
    if (yt_token) {
      saveTokenLocally(yt_token).then(() => fetchYtStatus(yt_token));
    }
  }, [yt_token]);

  useEffect(() => {
    fetchYtStatus();
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') fetchYtStatus();
    });
    const urlSub = Linking.addEventListener('url', (ev) => {
      try {
        const parsed = new URL(ev.url);
        const tok = parsed.searchParams.get('yt_token');
        if (tok) {
          saveTokenLocally(tok).then(() => fetchYtStatus(tok));
        }
      } catch {}
    });

    academicService.getCourses().then(async (list) => {
      setCourses(list);
      if (list.length > 0) {
        setSelectedCourse(list[0]);
        const subs = await academicService.getSubjects(list[0].id);
        setSubjects(subs);
        if (subs.length > 0) {
          setSelectedSubject(subs[0]);
          const chaps = await academicService.getChapters(subs[0].id);
          setChapters(chaps);
          if (chaps.length > 0) setSelectedChapter(chaps[0]);
        }
      }
    });
    refreshScheduledLives();

    return () => {
      appStateSub.remove();
      urlSub.remove();
    };
  }, [fetchYtStatus]);

  useFocusEffect(
    useCallback(() => {
      fetchYtStatus();
    }, [fetchYtStatus])
  );

  const visibleCourses =
    selectedClass === 'All'
      ? courses
      : courses.filter((c) => (c.class_name || c.title || '').toLowerCase().includes(selectedClass.toLowerCase()));

  const handleSelectCourse = async (c: Course) => {
    setSelectedCourse(c);
    const subs = await academicService.getSubjects(c.id);
    setSubjects(subs);
    setSelectedSubject(subs[0] || null);
    if (subs[0]) {
      const chaps = await academicService.getChapters(subs[0].id);
      setChapters(chaps);
      setSelectedChapter(chaps[0] || null);
    } else {
      setChapters([]);
      setSelectedChapter(null);
    }
  };

  const handleSelectSubject = async (s: AcademicSubject) => {
    setSelectedSubject(s);
    const chaps = await academicService.getChapters(s.id);
    setChapters(chaps);
    setSelectedChapter(chaps[0] || null);
  };

  const handlePickThumbnail = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [16, 9],
        quality: 0.35,
        base64: true,
      });
      if (!res.canceled && res.assets[0]?.uri) {
        const asset = res.assets[0];
        setThumbnailUrl(asset.uri);
        setThumbnailBase64(asset.base64 || null);
        setThumbnailMimeType(asset.mimeType || 'image/jpeg');

        // If a broadcast is already active/created, apply the thumbnail to YouTube immediately
        if (activeBroadcast?.videoId && asset.base64) {
          try {
            await academicService.updateVideoThumbnail(
              activeBroadcast.liveClassId || activeBroadcast.videoId,
              activeBroadcast.videoId,
              asset.base64,
              asset.mimeType || 'image/jpeg'
            );
            await refreshScheduledLives();
            Alert.alert('Thumbnail Updated', 'Live class thumbnail updated on YouTube and App!');
          } catch (thumbErr: any) {
            Alert.alert('Thumbnail Error', thumbErr?.message || 'Could not upload thumbnail to YouTube.');
          }
        }
      }
    } catch {}
  };

  const handleCreateYouTubeLive = async () => {
    if (!title.trim()) {
      Alert.alert('Required', 'Please enter a Live Class Title.');
      return;
    }
    setCreating(true);
    try {
      const tok = storedYtToken || (await loadLocalToken());
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-icc-admin-email': 'icckeguruji@gmail.com',
      };
      if (tok) headers['x-icc-yt-token'] = tok;

      const targetScheduledIso =
        scheduleMode === 'later'
          ? scheduledDate.toISOString()
          : new Date(Date.now() + 60_000).toISOString();
      const resolvedClassLabel =
        selectedCourse?.class_name || (selectedClass !== 'All' ? selectedClass : 'Class 10');
      const richDescription =
        description.trim() ||
        `${resolvedClassLabel} • ${selectedCourse?.title || 'ICC'} • ${selectedSubject?.name || 'Subject'} • ${selectedChapter?.title || 'Live Class'}`;

      const res = await fetch(`${API_BASE}/api/youtube/broadcast`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'create',
          title: title.trim(),
          description: richDescription,
          visibility,
          scheduledAt: targetScheduledIso,
          enableDvr,
          latencyPreference,
          madeForKids,
          thumbnailBase64: thumbnailBase64 || undefined,
          thumbnailMimeType,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to create YouTube broadcast.');
      }

      const persistedThumbUrl = data.thumbnailSet
        ? `https://i.ytimg.com/vi/${data.videoId}/hqdefault.jpg?t=${Date.now()}`
        : undefined;

      const saved = await academicService.scheduleLiveClass({
        course_id: selectedCourse?.id,
        subject_id: selectedSubject?.id,
        chapter_id: selectedChapter?.id,
        class_name: resolvedClassLabel,
        title: title.trim(),
        title_hi: title.trim(),
        description: richDescription,
        youtube_video_id: data.videoId,
        thumbnail_url: persistedThumbUrl,
        scheduled_at: targetScheduledIso,
        duration_minutes: 60,
        status: 'scheduled',
      } as any);

      await saveRtmpDetails(data.videoId, data.rtmpUrl, data.streamKey, data.watchUrl);
      await refreshScheduledLives();

      if (scheduleMode === 'later') {
        Alert.alert(
          'Live Scheduled!',
          `Live class scheduled for ${scheduledDisplay}. Tap "Start Live" in Scheduled Live Classes below when you are ready to go live.`
        );
      } else {
        setActiveBroadcast({
          videoId: data.videoId,
          rtmpUrl: data.rtmpUrl,
          streamKey: data.streamKey,
          watchUrl: data.watchUrl,
          liveClassId: saved.id,
          state: 'ready',
        });
        Alert.alert(
          'Success',
          data.thumbnailWarning
            ? `YouTube Live (${visibility}) created! Note: ${data.thumbnailWarning}`
            : `YouTube Live (${visibility}) created! Tap "Start Live" below to open camera.`
        );
      }
    } catch (e: any) {
      Alert.alert('YouTube Live Error', e?.message || 'Could not create YouTube broadcast.');
    } finally {
      setCreating(false);
    }
  };

  const handleTransition = async (nextStatus: 'live' | 'complete') => {
    if (!activeBroadcast) return;
    if (activeBroadcast.state === nextStatus) return;
    const key = `${activeBroadcast.videoId}:${nextStatus}`;
    if (transitionInFlightRef.current === key) return;
    transitionInFlightRef.current = key;

    try {
      const tok = storedYtToken || (await loadLocalToken());
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-icc-admin-email': 'icckeguruji@gmail.com',
      };
      if (tok) headers['x-icc-yt-token'] = tok;

      let ytData: any = {};
      let ytError: string | null = null;
      const callTransitionOnce = async () => {
        const res = await fetch(`${API_BASE}/api/youtube/broadcast`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            action: 'transition',
            videoId: activeBroadcast.videoId,
            status: nextStatus,
          }),
        });
        const data = await res.json();
        return { ok: res.ok, data };
      };

      try {
        const first = await callTransitionOnce();
        ytData = first.data;
        if (!first.ok || !ytData.success) {
          ytError = ytData.error || 'Transition failed';
        } else if (nextStatus === 'live' && ytData.pendingAutoStart) {
          // Wait until YouTube actually goes LIVE before marking the App class LIVE (both go live together)
          for (let attempt = 0; attempt < 15; attempt++) {
            if (transitionInFlightRef.current !== key) return;
            await new Promise((r) => setTimeout(r, 3000));
            if (transitionInFlightRef.current !== key) return;
            const poll = await callTransitionOnce();
            ytData = poll.data;
            if (poll.ok && ytData.success && !ytData.pendingAutoStart) {
              break;
            }
          }
          if (ytData.pendingAutoStart) {
            throw new Error('YouTube stream is still starting. App will go LIVE as soon as YouTube starts.');
          }
        }
      } catch (err: any) {
        ytError = err?.message || 'Network error';
      }

      if (nextStatus === 'live' && ytError) {
        throw new Error(ytError);
      }

      // Update local + cloud live_classes status ONLY after YouTube confirms LIVE (or on complete)
      if (activeBroadcast.liveClassId) {
        await academicService.updateLiveClassStatus(
          activeBroadcast.liveClassId,
          nextStatus === 'live' ? 'live' : 'completed'
        );
        await refreshScheduledLives();
      }
      setActiveBroadcast((prev) => (prev ? { ...prev, state: nextStatus } : prev));

      if (nextStatus === 'live') {
        Alert.alert('Live Started', 'Broadcast is now LIVE on YouTube and Student App together!');
      } else {
        Alert.alert('Live Ended & Saved', 'Live class ended and automatically saved to Recorded Videos!');
      }
    } catch (e: any) {
      Alert.alert('Broadcast Error', e?.message || 'Make sure your RTMP camera stream is sending video first.');
    } finally {
      transitionInFlightRef.current = null;
    }
  };

  return (
    <SafeAreaView
      style={[
        styles.container,
        { backgroundColor: isLandscapeFullscreen ? '#000000' : theme.bg },
      ]}
      edges={isLandscapeFullscreen ? [] : ['top', 'left', 'right']}
    >
      <StatusBar hidden={isLandscapeFullscreen} />

      <View
        style={[
          styles.header,
          { backgroundColor: theme.headerBg, borderBottomColor: theme.headerBorder },
          isLandscapeFullscreen && { display: 'none' },
        ]}
      >
        <TouchableOpacity
          onPress={() => router.back()}
          style={[styles.backBtn, { backgroundColor: isDark ? '#18181B' : '#F1F5F9' }]}
        >
          <ArrowLeft size={20} color={theme.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, { color: theme.text }]}>YouTube Direct Live</Text>
          <Text style={[styles.headerSub, { color: theme.textSecondary }]}>Schedule & Broadcast from App</Text>
        </View>
        <TouchableOpacity onPress={() => fetchYtStatus()} style={[styles.backBtn, { backgroundColor: isDark ? '#18181B' : '#F1F5F9' }]}>
          <RefreshCw size={17} color={theme.text} />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={isLandscapeFullscreen ? { display: 'none' } : { flex: 1 }}
        contentContainerStyle={styles.scroll}
      >
        {/* YouTube Connection Card & Setup Form (hidden in landscape fullscreen without unmounting) */}
        <View style={isLandscapeFullscreen ? { display: 'none' } : { gap: 14 }}>
          {/* YouTube Connection Card */}
          <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.cardBorder }]}>
          <View style={styles.rowBetween}>
            <View style={styles.rowGap}>
              <Youtube size={22} color="#DC2626" />
              <View>
                <Text style={[styles.cardTitle, { color: theme.text }]}>
                  {ytStatus.connected ? ytStatus.channelTitle || 'YouTube Connected' : 'YouTube Channel'}
                </Text>
                <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                  {loadingStatus
                    ? 'Checking connection...'
                    : ytStatus.connected
                    ? 'Connected • Ready for Live Broadcast'
                    : 'Tap Connect to link your YouTube Channel'}
                </Text>
              </View>
            </View>
            {ytStatus.connected ? (
              <CheckCircle2 size={20} color="#16A34A" />
            ) : (
              <TouchableOpacity
                style={styles.connectBtn}
                onPress={() => Linking.openURL(`${API_BASE}/api/youtube/auth?source=app`)}
              >
                <Text style={styles.connectBtnText}>Connect</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* YouTube-Style Top 16:9 Video / Thumbnail Screen (Tap to Add or Change Thumbnail) */}
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={handlePickThumbnail}
          style={{
            width: '100%',
            aspectRatio: 16 / 9,
            borderRadius: 14,
            overflow: 'hidden',
            backgroundColor: '#0F172A',
            borderWidth: 1.5,
            borderColor: thumbnailUrl ? '#2563EB' : '#1E293B',
            position: 'relative',
          }}
        >
          {thumbnailUrl ? (
            <Image source={{ uri: thumbnailUrl }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
          ) : (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16 }}>
              <ImageIcon size={34} color="#60A5FA" />
              <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '800' }}>
                Tap Here to Set Live Thumbnail (16:9)
              </Text>
              <Text style={{ color: '#94A3B8', fontSize: 11.5, textAlign: 'center' }}>
                Just like YouTube Studio • Appears on YouTube & Student App
              </Text>
            </View>
          )}
          <View
            style={{
              position: 'absolute',
              top: 10,
              right: 10,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 5,
              backgroundColor: 'rgba(15, 23, 42, 0.85)',
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 999,
            }}
          >
            <ImageIcon size={13} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>
              {thumbnailUrl ? 'Change Thumbnail' : 'Add Thumbnail'}
            </Text>
          </View>
        </TouchableOpacity>

        {/* Create Live Broadcast Form (Title, Description, Class, Subject, Chapter, Visibility, Schedule) */}
        <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.cardBorder }]}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>1. Title & Description</Text>

          <TextInput
            style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
            placeholderTextColor={theme.textMuted}
            placeholder="Live Class Title (e.g. Science Ch 1 Live)"
            value={title}
            onChangeText={setTitle}
          />
          <TextInput
            style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
            placeholderTextColor={theme.textMuted}
            placeholder="Description (Optional)"
            value={description}
            onChangeText={setDescription}
          />

          <Text style={[styles.sectionTitle, { color: theme.text, marginTop: 4 }]}>2. Class, Course, Subject & Chapter</Text>

          {/* Class Filter */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {CLASS_FILTERS.map((cls) => (
              <TouchableOpacity
                key={cls}
                onPress={() => setSelectedClass(cls)}
                style={[styles.chip, selectedClass === cls && styles.chipActive]}
              >
                <Text style={[styles.chipText, selectedClass === cls && styles.chipTextActive]}>{cls}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {visibleCourses.map((c) => (
              <TouchableOpacity
                key={c.id}
                onPress={() => handleSelectCourse(c)}
                style={[styles.chip, selectedCourse?.id === c.id && styles.chipActive]}
              >
                <Text style={[styles.chipText, selectedCourse?.id === c.id && styles.chipTextActive]} numberOfLines={1}>
                  {c.title}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {subjects.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {subjects.map((s) => (
                <TouchableOpacity
                  key={s.id}
                  onPress={() => handleSelectSubject(s)}
                  style={[styles.chip, selectedSubject?.id === s.id && styles.chipActive]}
                >
                  <Text style={[styles.chipText, selectedSubject?.id === s.id && styles.chipTextActive]}>
                    {s.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          {chapters.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {chapters.map((ch) => (
                <TouchableOpacity
                  key={ch.id}
                  onPress={() => setSelectedChapter(ch)}
                  style={[styles.chip, selectedChapter?.id === ch.id && styles.chipActive]}
                >
                  <Text style={[styles.chipText, selectedChapter?.id === ch.id && styles.chipTextActive]}>
                    {ch.title}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          <Text style={[styles.sectionTitle, { color: theme.text, marginTop: 4 }]}>3. Visibility & Schedule</Text>

          {/* Visibility Selector */}
          <View style={styles.chipRow}>
            {(['unlisted', 'public', 'private'] as const).map((vis) => (
              <TouchableOpacity
                key={vis}
                onPress={() => setVisibility(vis)}
                style={[styles.chip, visibility === vis && styles.chipActive]}
              >
                <Text style={[styles.chipText, visibility === vis && styles.chipTextActive]}>
                  {vis.toUpperCase()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* YouTube Studio Stream Settings: Latency, DVR, Audience */}
          <Text style={[styles.sectionTitle, { color: theme.text, marginTop: 4 }]}>4. YouTube Stream Settings</Text>
          <View style={styles.chipRow}>
            {(
              [
                { key: 'ultraLow', label: 'Ultra-Low Latency' },
                { key: 'low', label: 'Low Latency' },
                { key: 'normal', label: 'Normal' },
              ] as const
            ).map((opt) => (
              <TouchableOpacity
                key={opt.key}
                onPress={() => setLatencyPreference(opt.key)}
                style={[styles.chip, latencyPreference === opt.key && styles.chipActive]}
              >
                <Text style={[styles.chipText, latencyPreference === opt.key && styles.chipTextActive]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.chipRow}>
            <TouchableOpacity
              onPress={() => setEnableDvr((v) => !v)}
              style={[styles.chip, enableDvr && styles.chipActive]}
            >
              <Text style={[styles.chipText, enableDvr && styles.chipTextActive]}>
                DVR Rewind: {enableDvr ? 'ON' : 'OFF'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setMadeForKids((v) => !v)}
              style={[styles.chip, !madeForKids && styles.chipActive]}
            >
              <Text style={[styles.chipText, !madeForKids && styles.chipTextActive]}>
                {madeForKids ? 'Made for Kids' : 'Not Made for Kids'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Schedule Now vs Date & Time */}
          <Text style={[styles.sectionTitle, { color: theme.text, marginTop: 4 }]}>Schedule Date & Time</Text>
          <View style={styles.chipRow}>
            <TouchableOpacity
              onPress={() => setScheduleMode('now')}
              style={[styles.chip, scheduleMode === 'now' && styles.chipActive]}
            >
              <Text style={[styles.chipText, scheduleMode === 'now' && styles.chipTextActive]}>
                Go Live Now
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setScheduleMode('later');
                setIsDateTimePickerOpen(true);
              }}
              style={[styles.chip, scheduleMode === 'later' && styles.chipActive]}
            >
              <Text style={[styles.chipText, scheduleMode === 'later' && styles.chipTextActive]}>
                Schedule Date & Time
              </Text>
            </TouchableOpacity>
          </View>

          {scheduleMode === 'later' && (
            <TouchableOpacity
              onPress={() => setIsDateTimePickerOpen(true)}
              style={[
                styles.input,
                {
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  backgroundColor: theme.inputBg,
                  borderColor: '#2563EB',
                },
              ]}
            >
              <Calendar size={16} color="#2563EB" />
              <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>
                {scheduledDisplay}
              </Text>
              <Clock size={14} color={theme.textSecondary} style={{ marginLeft: 'auto' }} />
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[styles.createBtn, creating && { opacity: 0.6 }]}
            disabled={creating}
            onPress={handleCreateYouTubeLive}
          >
            {creating ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Radio size={17} color="#FFFFFF" />
                <Text style={styles.createBtnText}>Create YouTube Live ({visibility.toUpperCase()})</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
        {/* Scheduled Live Classes List */}
        {scheduledLives.length > 0 && (
          <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.cardBorder }]}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Scheduled Live Classes ({scheduledLives.length})
            </Text>
            {scheduledLives.slice(0, 8).map((item) => (
              <View
                key={item.id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  paddingVertical: 10,
                  borderTopWidth: 1,
                  borderTopColor: theme.cardBorder,
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13.5 }} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={{ color: theme.textSecondary, fontSize: 11.5, marginTop: 2 }} numberOfLines={1}>
                    🕒 {formatIST(item.scheduled_at)}
                    {(item as any).class_name ? ` • ${(item as any).class_name}` : ''}
                  </Text>
                </View>
                <TouchableOpacity
                  style={{
                    backgroundColor: '#DC2626',
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 8,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                  }}
                  onPress={async () => {
                    const rtmp = await loadRtmpDetails(item.youtube_video_id);
                    if (!rtmp) {
                      Alert.alert(
                        'Stream Key Missing',
                        'RTMP stream key for this scheduled class is not saved on this device. Please create a new YouTube Live.'
                      );
                      return;
                    }
                    setActiveBroadcast({
                      videoId: item.youtube_video_id,
                      rtmpUrl: rtmp.rtmpUrl,
                      streamKey: rtmp.streamKey,
                      watchUrl: rtmp.watchUrl,
                      liveClassId: item.id,
                      state: 'ready',
                    });
                  }}
                >
                  <Radio size={13} color="#FFFFFF" />
                  <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '800' }}>Start Live</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}
        </View>
      </ScrollView>

      {/* Active Broadcast: Rendered OUTSIDE ScrollView so Landscape Fullscreen fills 100% of screen */}
      {activeBroadcast && (
        <View
          style={
            isLandscapeFullscreen
              ? {
                  flex: 1,
                  width: '100%',
                  height: '100%',
                  backgroundColor: '#000000',
                }
              : {
                  paddingHorizontal: 14,
                  paddingBottom: 14,
                }
          }
        >
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surfaceCard, borderColor: '#2563EB', borderWidth: 1.5 },
              isLandscapeFullscreen && {
                flex: 1,
                width: '100%',
                height: '100%',
                padding: 0,
                gap: 0,
                borderWidth: 0,
                borderRadius: 0,
                backgroundColor: '#000000',
              },
            ]}
          >
            {!isLandscapeFullscreen && (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>3. In-App Live Camera (16:9)</Text>
                <TouchableOpacity
                  onPress={() => setActiveBroadcast(null)}
                  style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, backgroundColor: isDark ? '#1E293B' : '#F1F5F9' }}
                >
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.textSecondary }}>Close</Text>
                </TouchableOpacity>
              </View>
            )}
            <InAppRtmpBroadcaster
              rtmpUrl={
                activeBroadcast.streamKey
                  ? `${activeBroadcast.rtmpUrl.replace(/\/$/, '')}/${activeBroadcast.streamKey}`
                  : activeBroadcast.rtmpUrl
              }
              orientation={orientation}
              isFullscreen={isLandscapeFullscreen}
              autoStart={autoStartBroadcaster}
              onToggleOrientation={handleToggleOrientation}
              onStreamStartPressed={async () => {
                academicService.setActiveBroadcastVideoId(activeBroadcast.videoId);
                // Always switch to 16:9 Landscape Fullscreen on Start Live so YouTube broadcasts as Long Video (not Short)
                if (orientation !== 'landscape') {
                  setOrientation('landscape');
                  if (Platform.OS !== 'web') {
                    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
                  }
                }
              }}
              onLiveStarted={() => {
                academicService.setActiveBroadcastVideoId(activeBroadcast.videoId);
                handleTransition('live');
              }}
              onLiveStopped={() => {
                academicService.setActiveBroadcastVideoId(null);
                setOrientation('portrait');
                if (Platform.OS !== 'web') {
                  ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
                }
                handleTransition('complete');
              }}
            />
            <View style={isLandscapeFullscreen ? { display: 'none' } : { gap: 4 }}>
              <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                Video ID: {activeBroadcast.videoId}
              </Text>
              <Text style={[styles.cardSub, { color: theme.textSecondary }]} selectable>
                RTMP URL: {activeBroadcast.rtmpUrl}
              </Text>
              <Text style={[styles.cardSub, { color: theme.textSecondary }]} selectable>
                Stream Key: {activeBroadcast.streamKey}
              </Text>

              <View style={[styles.rowGap, { marginTop: 8 }]}>
                <TouchableOpacity
                  style={[styles.smallBtn, { backgroundColor: '#1E293B' }]}
                  onPress={() =>
                    Share.share({
                      message: `RTMP URL: ${activeBroadcast.rtmpUrl}\nStream Key: ${activeBroadcast.streamKey}`,
                    })
                  }
                >
                  <Copy size={14} color="#FFFFFF" />
                  <Text style={styles.smallBtnText}>Copy Key (OBS)</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.smallBtn, { backgroundColor: '#DC2626' }]}
                  onPress={() =>
                    Share.share({
                      message: `${title || 'Live Class'} — Watch on IDEAL COACHING CENTRE:\n${activeBroadcast.watchUrl}`,
                    })
                  }
                >
                  <Youtube size={14} color="#FFFFFF" />
                  <Text style={styles.smallBtnText}>Share Live Link</Text>
                </TouchableOpacity>
              </View>
              <TouchableOpacity
                style={[styles.smallBtn, { backgroundColor: '#2563EB', marginTop: 6 }]}
                onPress={async () => {
                  try {
                    const tok = storedYtToken || (await loadLocalToken());
                    const headers: Record<string, string> = {
                      'Content-Type': 'application/json',
                      'x-icc-admin-email': 'icckeguruji@gmail.com',
                    };
                    if (tok) headers['x-icc-yt-token'] = tok;
                    const res = await fetch(`${API_BASE}/api/youtube/broadcast`, {
                      method: 'POST',
                      headers,
                      body: JSON.stringify({
                        action: 'update',
                        videoId: activeBroadcast.videoId,
                        title: title.trim() || undefined,
                        description: description.trim() || undefined,
                        visibility,
                      }),
                    });
                    const d = await res.json();
                    if (!res.ok || !d.success) throw new Error(d.error || 'Update failed');
                    Alert.alert('Updated', 'YouTube Live title, description & visibility updated!');
                  } catch (err: any) {
                    Alert.alert('Update Error', err?.message || 'Could not update YouTube details.');
                  }
                }}
              >
                <RefreshCw size={14} color="#FFFFFF" />
                <Text style={styles.smallBtnText}>Sync Title / Visibility to YouTube</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

      <DateTimePickerModal
        visible={isDateTimePickerOpen}
        mode="datetime"
        initialDate={scheduledDate}
        title="Schedule Live Class Date & Time"
        onClose={() => setIsDateTimePickerOpen(false)}
        onSelect={(date, formatted) => {
          setScheduledDate(date);
          setScheduledDisplay(formatted);
          setScheduleMode('later');
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backBtn: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 16, fontWeight: '800' },
  headerSub: { fontSize: 11, fontWeight: '600' },
  scroll: { padding: 16, gap: 14 },
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitle: { fontSize: 14, fontWeight: '800' },
  cardSub: { fontSize: 12, marginTop: 2 },
  connectBtn: { backgroundColor: '#DC2626', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  connectBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  sectionTitle: { fontSize: 13.5, fontWeight: '800' },
  chipRow: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    maxWidth: 200,
  },
  chipActive: { backgroundColor: '#2563EB', borderColor: '#2563EB' },
  chipText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  chipTextActive: { color: '#FFFFFF' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13 },
  pickThumbBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 10,
  },
  createBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#DC2626',
    borderRadius: 12,
    paddingVertical: 13,
  },
  createBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },
  smallBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
  },
  smallBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
});
