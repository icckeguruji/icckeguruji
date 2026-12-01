import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Alert,
  PermissionsAndroid,
  requireNativeComponent,
  UIManager,
} from 'react-native';
import {
  Radio,
  SwitchCamera,
  RotateCw,
  Minimize2,
  Maximize2,
  Mic,
  MicOff,
  Square,
  Video,
  ZoomIn,
  ZoomOut,
} from 'lucide-react-native';

interface NativeBroadcasterProps {
  style?: any;
  rtmpUrl: string;
  streaming: boolean;
  cameraFacing: 'front' | 'back';
  orientation: 'portrait' | 'landscape';
  zoomLevel: number;
  muted: boolean;
  onStreamStatus?: (event: { nativeEvent: { status: string; message: string } }) => void;
}

const NativeBroadcaster =
  Platform.OS === 'android' && UIManager.getViewManagerConfig('IccRtmpBroadcasterView')
    ? requireNativeComponent<NativeBroadcasterProps>('IccRtmpBroadcasterView')
    : null;

interface InAppRtmpBroadcasterProps {
  rtmpUrl: string;
  orientation?: 'portrait' | 'landscape';
  isFullscreen?: boolean;
  autoStart?: boolean;
  isYoutubeLive?: boolean;
  onToggleOrientation?: () => void;
  onStreamStartPressed?: () => void;
  onLiveStarted?: () => void;
  onLiveStopped?: () => void;
}

export function InAppRtmpBroadcaster({
  rtmpUrl,
  orientation = 'portrait',
  isFullscreen = false,
  autoStart = false,
  isYoutubeLive = false,
  onToggleOrientation,
  onStreamStartPressed,
  onLiveStarted,
  onLiveStopped,
}: InAppRtmpBroadcasterProps) {
  const [hasPermission, setHasPermission] = useState(Platform.OS !== 'android');
  const [streaming, setStreaming] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<'front' | 'back'>('back');
  const [zoomLevel, setZoomLevel] = useState<number>(1.0);
  const [muted, setMuted] = useState(false);
  const [statusMsg, setStatusMsg] = useState('Camera Preview Ready');
  const [streamState, setStreamState] = useState<'idle' | 'connecting' | 'live' | 'failed'>('idle');
  const [liveSeconds, setLiveSeconds] = useState(0);
  const [goingLiveSec, setGoingLiveSec] = useState(0);
  const streamingRef = useRef(false);
  const autoStartedRef = useRef(false);

  // Sync live state strictly with YouTube Live confirmation
  useEffect(() => {
    if (streaming && isYoutubeLive) {
      setStreamState('live');
      setStatusMsg('LIVE');
    }
  }, [streaming, isYoutubeLive]);

  // YouTube-style Going Live elapsed seconds while waiting for YouTube confirmation
  useEffect(() => {
    if (streamState !== 'connecting') {
      setGoingLiveSec(0);
      return;
    }
    const id = setInterval(() => setGoingLiveSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [streamState]);

  useEffect(() => {
    if (streamState !== 'live') {
      if (streamState === 'idle') setLiveSeconds(0);
      return;
    }
    const id = setInterval(() => setLiveSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [streamState]);

  const formatDuration = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  };

  useEffect(() => {
    streamingRef.current = streaming;
  }, [streaming]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.CAMERA,
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
    ])
      .then((res) => {
        const camOk = res[PermissionsAndroid.PERMISSIONS.CAMERA] === PermissionsAndroid.RESULTS.GRANTED;
        const micOk = res[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] === PermissionsAndroid.RESULTS.GRANTED;
        setHasPermission(camOk && micOk);
      })
      .catch(() => setHasPermission(false));
  }, []);

  useEffect(() => {
    if (autoStart && hasPermission && !autoStartedRef.current && rtmpUrl) {
      autoStartedRef.current = true;
      onStreamStartPressed?.();
      setStreamState('connecting');
      setStatusMsg('Opening Camera (16:9)...');
      setTimeout(() => setStreaming(true), 250);
    }
  }, [autoStart, hasPermission, rtmpUrl]);

  const handleZoomOut = () => {
    setZoomLevel((prev) => Math.max(1.0, Number((prev - 0.5).toFixed(1))));
  };

  const handleZoomIn = () => {
    setZoomLevel((prev) => Math.min(4.0, Number((prev + 0.5).toFixed(1))));
  };

  if (Platform.OS !== 'android') {
    return (
      <View style={styles.fallbackBox}>
        <Video size={28} color="#94A3B8" />
        <Text style={styles.fallbackText}>
          Direct Camera Live Broadcasting works inside the Android App.
        </Text>
      </View>
    );
  }

  if (!hasPermission) {
    return (
      <View style={styles.fallbackBox}>
        <Text style={styles.fallbackText}>Camera and Microphone permissions are required to Go Live.</Text>
        <TouchableOpacity
          style={styles.permBtn}
          onPress={() => {
            PermissionsAndroid.requestMultiple([
              PermissionsAndroid.PERMISSIONS.CAMERA,
              PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
            ]).then((res) => {
              const camOk = res[PermissionsAndroid.PERMISSIONS.CAMERA] === PermissionsAndroid.RESULTS.GRANTED;
              const micOk = res[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] === PermissionsAndroid.RESULTS.GRANTED;
              setHasPermission(camOk && micOk);
            });
          }}
        >
          <Text style={styles.permBtnText}>Grant Camera & Mic Permission</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isLandscapeFull = isFullscreen || orientation === 'landscape';

  return (
    <View style={[styles.container, isLandscapeFull && styles.containerFullscreen]}>
      <View style={[styles.cameraBox, isLandscapeFull && styles.cameraBoxFullscreen]}>
        {NativeBroadcaster ? (
          <NativeBroadcaster
            style={StyleSheet.absoluteFill}
            rtmpUrl={rtmpUrl}
            streaming={streaming}
            cameraFacing={cameraFacing}
            orientation={orientation}
            zoomLevel={zoomLevel}
            muted={muted}
            onStreamStatus={(e) => {
              const st = e?.nativeEvent?.status;
              const msg = e?.nativeEvent?.message || '';
              if (st === 'live' && streamingRef.current) {
                // RTMP connected — wait for YouTube confirmation before marking LIVE (keep YouTube-style Going Live timer)
                setStreamState(isYoutubeLive ? 'live' : 'connecting');
                setStatusMsg(isYoutubeLive ? 'LIVE' : 'Going Live on YouTube...');
                onLiveStarted?.();
              } else if (st === 'connecting' && streamingRef.current) {
                setStreamState('connecting');
                setStatusMsg('Starting YouTube Live...');
              } else if (st === 'failed') {
                setStatusMsg(msg);
                setStreamState('failed');
                setStreaming(false);
              } else if (st === 'stopped' && streamingRef.current) {
                setStatusMsg(msg);
                setStreamState('idle');
                setStreaming(false);
                onLiveStopped?.();
              }
            }}
          />
        ) : (
          <View style={styles.cameraOffOverlay}>
            <Video size={36} color="#64748B" />
            <Text style={styles.cameraOffTitle}>Camera Preview</Text>
            <Text style={styles.cameraOffSub}>
              Native camera preview loads in the compiled Android APK.
            </Text>
          </View>
        )}

        {/* Top-left live status badge */}
        <View style={styles.statusOverlay}>
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor:
                  streamState === 'live'
                    ? '#EF4444'
                    : streamState === 'connecting'
                    ? '#F59E0B'
                    : '#64748B',
              },
            ]}
          />
          <Text style={styles.statusOverlayText}>
            {streamState === 'live'
              ? `LIVE • ${formatDuration(liveSeconds)}`
              : streamState === 'connecting'
              ? `Going Live • ${goingLiveSec}s`
              : statusMsg}
          </Text>
        </View>

        {/* Top-right quick Rotate / Fullscreen & Zoom indicator */}
        <View style={styles.topRightGroup}>
          <View style={styles.zoomBadgeRow}>
            <TouchableOpacity style={styles.zoomMiniBtn} onPress={handleZoomOut} activeOpacity={0.8}>
              <ZoomOut size={14} color="#FFFFFF" />
            </TouchableOpacity>
            <Text style={styles.zoomText}>{zoomLevel.toFixed(1)}x</Text>
            <TouchableOpacity style={styles.zoomMiniBtn} onPress={handleZoomIn} activeOpacity={0.8}>
              <ZoomIn size={14} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
          {onToggleOrientation && (
            <TouchableOpacity
              style={styles.topRightRotateBtn}
              onPress={onToggleOrientation}
              activeOpacity={0.8}
            >
              {isLandscapeFull ? (
                <Minimize2 size={15} color="#FFFFFF" />
              ) : (
                <Maximize2 size={15} color="#FFFFFF" />
              )}
              <Text style={styles.statusOverlayText}>
                {isLandscapeFull ? 'Portrait' : 'Landscape'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={[styles.controlsRow, isLandscapeFull && styles.controlsRowFullscreen]}>
        <TouchableOpacity
          style={styles.ctrlBtn}
          onPress={() => setCameraFacing((prev) => (prev === 'back' ? 'front' : 'back'))}
          activeOpacity={0.8}
        >
          <SwitchCamera size={16} color="#FFFFFF" />
          <Text style={styles.ctrlText}>{cameraFacing === 'back' ? 'Back' : 'Front'}</Text>
        </TouchableOpacity>

        {onToggleOrientation && (
          <TouchableOpacity
            style={[
              styles.ctrlBtn,
              orientation === 'landscape' && { backgroundColor: '#2563EB' },
            ]}
            onPress={onToggleOrientation}
            activeOpacity={0.8}
          >
            <RotateCw size={16} color="#FFFFFF" />
            <Text style={styles.ctrlText}>
              {orientation === 'landscape' ? 'Portrait' : 'Landscape'}
            </Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={[styles.ctrlBtn, muted && { backgroundColor: '#B45309' }]}
          onPress={() => setMuted((prev) => !prev)}
          activeOpacity={0.8}
        >
          {muted ? <MicOff size={16} color="#FFFFFF" /> : <Mic size={16} color="#FFFFFF" />}
          <Text style={styles.ctrlText}>{muted ? 'Muted' : 'Mic'}</Text>
        </TouchableOpacity>

        {!streaming ? (
          <TouchableOpacity
            style={styles.goLiveBtn}
            onPress={() => {
              onStreamStartPressed?.();
              setStreamState('connecting');
              setStatusMsg('Opening Camera (16:9)...');
              setTimeout(() => setStreaming(true), 250);
            }}
            activeOpacity={0.85}
          >
            <Radio size={16} color="#FFFFFF" />
            <Text style={styles.goLiveText}>Start Live</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={styles.stopBtn}
            onPress={() => {
              Alert.alert(
                'End Live Stream?',
                'Are you sure you want to end this YouTube Live class?',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'End Live',
                    style: 'destructive',
                    onPress: () => {
                      streamingRef.current = false;
                      setStreaming(false);
                      setStreamState('idle');
                      setStatusMsg('Camera Preview Ready • Live Ended');
                      onLiveStopped?.();
                    },
                  },
                ]
              );
            }}
            activeOpacity={0.85}
          >
            <Square size={15} color="#FFFFFF" fill="#FFFFFF" />
            <Text style={styles.goLiveText}>End Live</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  containerFullscreen: {
    flex: 1,
    borderRadius: 0,
    borderWidth: 0,
    backgroundColor: '#000000',
  },
  cameraBox: {
    width: '100%',
    height: 340,
    backgroundColor: '#000000',
    position: 'relative',
    overflow: 'hidden',
  },
  cameraBoxFullscreen: {
    flex: 1,
    width: '100%',
    height: '100%',
    aspectRatio: undefined,
    maxHeight: undefined,
  },
  cameraOffOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    gap: 8,
    backgroundColor: '#0B1120',
  },
  cameraOffTitle: {
    color: '#E2E8F0',
    fontSize: 15,
    fontWeight: '800',
  },
  cameraOffSub: {
    color: '#94A3B8',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
  statusOverlay: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  topRightGroup: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  zoomBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  zoomMiniBtn: {
    padding: 4,
  },
  zoomText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    minWidth: 26,
    textAlign: 'center',
  },
  topRightRotateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusOverlayText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    backgroundColor: '#0F172A',
  },
  controlsRowFullscreen: {
    position: 'absolute',
    bottom: 16,
    left: 16,
    right: 16,
    borderRadius: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  ctrlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#1E293B',
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 10,
  },
  ctrlText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  goLiveBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#DC2626',
    paddingVertical: 10,
    borderRadius: 10,
  },
  stopBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#059669',
    paddingVertical: 10,
    borderRadius: 10,
  },
  goLiveText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  fallbackBox: {
    flex: 1,
    minHeight: 140,
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#0F172A',
  },
  fallbackText: {
    color: '#CBD5E1',
    fontSize: 12.5,
    textAlign: 'center',
  },
  permBtn: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  permBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});
