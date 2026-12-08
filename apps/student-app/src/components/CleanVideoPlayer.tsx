import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Pressable,
  Modal,
  StatusBar,
} from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import * as ScreenOrientation from 'expo-screen-orientation';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Settings,
  ShieldCheck,
  Maximize2,
  Minimize2,
  Radio,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react-native';

interface CleanVideoPlayerProps {
  videoId: string;
  height?: number;
  autoplay?: boolean;
  isLive?: boolean;
  title?: string;
}

const QUALITY_OPTIONS = [
  { key: 'default', label: 'Auto' },
  { key: 'hd1080', label: '1080p' },
  { key: 'hd720', label: '720p' },
  { key: 'large', label: '480p' },
  { key: 'medium', label: '360p' },
];

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export function extractYouTubeId(input: string): string {
  const raw = (input || '').trim();
  if (!raw) return 'jfKfPfyJRdk';
  if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) return raw;
  try {
    if (raw.includes('youtu.be/')) {
      return raw.split('youtu.be/')[1].split(/[?&/]/)[0] || raw;
    }
    if (raw.includes('v=')) {
      return raw.split('v=')[1].split(/[?&/]/)[0] || raw;
    }
    if (raw.includes('/embed/')) {
      return raw.split('/embed/')[1].split(/[?&/]/)[0] || raw;
    }
    if (raw.includes('/live/')) {
      return raw.split('/live/')[1].split(/[?&/]/)[0] || raw;
    }
    if (raw.includes('/shorts/')) {
      return raw.split('/shorts/')[1].split(/[?&/]/)[0] || raw;
    }
  } catch {}
  return raw;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}:${m < 10 ? '0' : ''}${m}:${rem < 10 ? '0' : ''}${rem}`;
  }
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

export function CleanVideoPlayer({
  videoId,
  height = 225,
  autoplay = false,
  isLive = false,
  title,
}: CleanVideoPlayerProps) {
  const webViewRef = useRef<WebView>(null);
  const fsWebViewRef = useRef<WebView>(null);
  const [isPlaying, setIsPlaying] = useState(autoplay);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [quality, setQuality] = useState<string>('default');
  const [speed, setSpeed] = useState<number>(1);
  const [barWidth, setBarWidth] = useState<number>(1);
  const [boxWidth, setBoxWidth] = useState<number>(360);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fsStartSec, setFsStartSec] = useState(0);
  const [showOverlay, setShowOverlay] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [seekFeedback, setSeekFeedback] = useState<'back' | 'fwd' | null>(null);
  const [videoZoom, setVideoZoom] = useState<number>(1.0);

  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' | 'center' }>({
    time: 0,
    side: 'center',
  });
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cleanId = extractYouTubeId(videoId);

  const resetHideTimer = (playingNow = isPlaying) => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    if (playingNow && !showSettings) {
      hideTimerRef.current = setTimeout(() => {
        setShowOverlay(false);
      }, 3800);
    }
  };

  useEffect(() => {
    setIsPlaying(autoplay);
    setCurrentTime(0);
    setDuration(0);
    setShowOverlay(true);
    setShowSettings(false);
  }, [cleanId, autoplay]);

  useEffect(() => {
    if (showOverlay && isPlaying && !showSettings) {
      resetHideTimer(true);
    } else if (!isPlaying) {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      setShowOverlay(true);
    }
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [showOverlay, isPlaying, showSettings]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      if (Platform.OS !== 'web') {
        ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      }
    };
  }, []);

  const activeWebRef = isFullscreen ? fsWebViewRef : webViewRef;

  const sendPlayerCmd = (js: string) => {
    if (Platform.OS !== 'web' && activeWebRef.current) {
      activeWebRef.current.injectJavaScript(`try { ${js} } catch(e) {} true;`);
    }
  };

  useEffect(() => {
    sendPlayerCmd(
      `var p = document.getElementById('player'); if (p) { p.style.transform = 'scale(${videoZoom})'; p.style.transformOrigin = 'center center'; }`
    );
  }, [videoZoom, isFullscreen]);

  const adjustVideoZoom = (delta: number) => {
    setVideoZoom((prev) => Math.min(1.8, Math.max(1.0, Number((prev + delta).toFixed(2)))));
    resetHideTimer(isPlaying);
  };

  const togglePlay = () => {
    if (isPlaying) {
      sendPlayerCmd('if (window.iccPlayer) window.iccPlayer.pauseVideo();');
      setIsPlaying(false);
      setShowOverlay(true);
    } else {
      sendPlayerCmd('if (window.iccPlayer) window.iccPlayer.playVideo();');
      setIsPlaying(true);
      resetHideTimer(true);
    }
  };

  const seekBy = (delta: number) => {
    const target = Math.max(0, Math.min(duration || 999999, currentTime + delta));
    setCurrentTime(target);
    sendPlayerCmd(`if (window.iccPlayer) window.iccPlayer.seekTo(${target}, true);`);
    setSeekFeedback(delta < 0 ? 'back' : 'fwd');
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => setSeekFeedback(null), 650);
    resetHideTimer(isPlaying);
  };

  const jumpToLiveEdge = () => {
    if (duration > 0) {
      setCurrentTime(duration);
      sendPlayerCmd(`if (window.iccPlayer) { window.iccPlayer.seekTo(${duration}, true); window.iccPlayer.playVideo(); }`);
    }
  };

  const handleSeekPress = (locationX: number) => {
    if (!duration || barWidth <= 0) return;
    const ratio = Math.max(0, Math.min(1, locationX / barWidth));
    const target = Math.floor(ratio * duration);
    setCurrentTime(target);
    sendPlayerCmd(`if (window.iccPlayer) window.iccPlayer.seekTo(${target}, true);`);
    resetHideTimer(isPlaying);
  };

  const handleQualityChange = (qKey: string) => {
    setQuality(qKey);
    sendPlayerCmd(`
      if (window.iccPlayer) {
        window.iccPlayer.setPlaybackQuality('${qKey}');
        var t = window.iccPlayer.getCurrentTime ? window.iccPlayer.getCurrentTime() : 0;
        if (window.iccPlayer.loadVideoById) {
          window.iccPlayer.loadVideoById({ videoId: '${cleanId}', startSeconds: t, suggestedQuality: '${qKey}' });
        }
      }
    `);
    setShowSettings(false);
  };

  const handleSpeedChange = (nextSpeed: number) => {
    setSpeed(nextSpeed);
    sendPlayerCmd(`if (window.iccPlayer && window.iccPlayer.setPlaybackRate) window.iccPlayer.setPlaybackRate(${nextSpeed});`);
    setShowSettings(false);
  };

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(speed);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    handleSpeedChange(next);
  };

  const enterLandscapeFullscreen = async () => {
    setShowSettings(false);
    setFsStartSec(Math.floor(currentTime));
    setVideoZoom(1.22); // Auto-fill 20:9 / 21:9 screens edge-to-edge without black bars
    if (Platform.OS !== 'web' && webViewRef.current) {
      webViewRef.current.injectJavaScript('try { if (window.iccPlayer) window.iccPlayer.pauseVideo(); } catch(e) {} true;');
    }
    if (Platform.OS !== 'web') {
      try {
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
      } catch {}
    }
    setVideoZoom(1.0);
    setIsFullscreen(true);
    setShowOverlay(true);
  };

  const exitToPortrait = async () => {
    setShowSettings(false);
    setVideoZoom(1.0);
    if (Platform.OS !== 'web') {
      try {
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
      } catch {}
    }
    setVideoZoom(1.0);
    setIsFullscreen(false);
    if (Platform.OS !== 'web' && webViewRef.current && currentTime > 0) {
      const resumeAt = Math.floor(currentTime);
      webViewRef.current.injectJavaScript(
        `try { if (window.iccPlayer) { window.iccPlayer.seekTo(${resumeAt}, true); ${isPlaying ? 'window.iccPlayer.playVideo();' : ''} } } catch(e) {} true;`
      );
    }
  };

  const handleSurfaceTap = (locationX: number) => {
    const now = Date.now();
    const w = boxWidth || 360;
    const side: 'left' | 'right' | 'center' =
      locationX < w * 0.33 ? 'left' : locationX > w * 0.67 ? 'right' : 'center';

    if (now - lastTapRef.current.time < 280 && lastTapRef.current.side === side && side !== 'center') {
      lastTapRef.current = { time: 0, side: 'center' };
      seekBy(side === 'left' ? -10 : 10);
      return;
    }

    lastTapRef.current = { time: now, side };
    setShowOverlay((prev) => {
      const next = !prev;
      if (next) resetHideTimer(isPlaying);
      return next;
    });
  };

  const handleWebViewMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'progress') {
        if (typeof msg.currentTime === 'number') setCurrentTime(msg.currentTime);
        if (typeof msg.duration === 'number' && msg.duration > 0) setDuration(msg.duration);
      } else if (msg.type === 'state') {
        setIsPlaying(msg.state === 1);
      }
    } catch {}
  };

  const buildCleanHtml = (startSec: number, shouldAutoplay: boolean) => `
<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
    html, body { width: 100%; height: 100%; background: #000; overflow: hidden; }
    #player { width: 100%; height: 100%; pointer-events: none; transform: scale(${videoZoom}); transform-origin: center center; transition: transform 0.15s ease-out; }
    .touch-shield {
      position: fixed; inset: 0; z-index: 9999;
      background: transparent;
      -webkit-touch-callout: none;
      -webkit-user-select: none;
      user-select: none;
    }
  </style>
</head>
<body oncontextmenu="return false;">
  <div id="player"></div>
  <div class="touch-shield" oncontextmenu="return false;"></div>
  <script src="https://www.youtube.com/iframe_api"></script>
  <script>
    var iccPlayer;
    function postMsg(obj) {
      try {
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify(obj));
        }
      } catch(e) {}
    }
    function onYouTubeIframeAPIReady() {
      iccPlayer = new YT.Player('player', {
        width: '100%',
        height: '100%',
        videoId: '${cleanId}',
        host: 'https://www.youtube-nocookie.com',
        playerVars: {
          autoplay: ${shouldAutoplay ? 1 : 0},
          start: ${startSec},
          controls: 0,
          modestbranding: 1,
          rel: 0,
          iv_load_policy: 3,
          fs: 0,
          disablekb: 1,
          playsinline: 1,
          showinfo: 0,
          cc_load_policy: 0,
          origin: 'https://www.youtube-nocookie.com'
        },
        events: {
          onReady: function(e) {
            try {
              e.target.setPlaybackQuality('${quality}');
              if (${speed} !== 1 && e.target.setPlaybackRate) e.target.setPlaybackRate(${speed});
              if (${shouldAutoplay ? 'true' : 'false'}) e.target.playVideo();
              postMsg({
                type: 'progress',
                currentTime: e.target.getCurrentTime ? (e.target.getCurrentTime() || 0) : 0,
                duration: e.target.getDuration ? (e.target.getDuration() || 0) : 0
              });
            } catch(err) {}
          },
          onStateChange: function(e) {
            postMsg({ type: 'state', state: e.data });
          }
        }
      });
      window.iccPlayer = iccPlayer;
      setInterval(function() {
        try {
          if (iccPlayer && iccPlayer.getCurrentTime && iccPlayer.getDuration) {
            if (!iccPlayer.getPlayerState || iccPlayer.getPlayerState() === 1) {
              postMsg({
                type: 'progress',
                currentTime: iccPlayer.getCurrentTime() || 0,
                duration: iccPlayer.getDuration() || 0
              });
            }
          }
        } catch(e) {}
      }, 1000);
    }
  </script>
</body>
</html>
  `;

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const renderYoutubeOverlay = (inFullscreen: boolean) => (
    <>
      {/* Full-surface touch shield: tap toggles YouTube HUD, double-tap left/right seeks -10s/+10s */}
      <Pressable
        style={styles.fullTouchShield}
        onPress={(e) => handleSurfaceTap(e.nativeEvent.locationX)}
        onLongPress={() => {}}
      >
        {seekFeedback === 'back' && (
          <View style={[styles.doubleTapBadge, { left: 26 }]}>
            <RotateCcw size={22} color="#FFFFFF" />
            <Text style={styles.doubleTapText}>-10s</Text>
          </View>
        )}
        {seekFeedback === 'fwd' && (
          <View style={[styles.doubleTapBadge, { right: 26 }]}>
            <RotateCw size={22} color="#FFFFFF" />
            <Text style={styles.doubleTapText}>+10s</Text>
          </View>
        )}
      </Pressable>

      {/* Always-visible minimal corner badges when overlay is hidden */}
      {!showOverlay && (
        <View style={styles.iccBadge} pointerEvents="none">
          {isLive ? (
            <>
              <View style={styles.liveDot} />
              <Text style={styles.liveBadgeText}>LIVE</Text>
            </>
          ) : (
            <>
              <ShieldCheck size={11} color="#38BDF8" />
              <Text style={styles.iccBadgeText}>ICC</Text>
            </>
          )}
        </View>
      )}

      {/* Full YouTube App Player HUD Overlay */}
      {showOverlay && (
        <View style={styles.ytOverlay} pointerEvents="box-none">
          {/* Top Bar: Title / Live Badge + Gear Settings + Rotate */}
          <View style={styles.ytTopBar}>
            <View style={styles.ytTopLeft}>
              {isLive ? (
                <View style={styles.livePill}>
                  <Radio size={11} color="#FFFFFF" />
                  <Text style={styles.livePillText}>LIVE</Text>
                </View>
              ) : (
                <View style={styles.iccPill}>
                  <ShieldCheck size={11} color="#38BDF8" />
                  <Text style={styles.iccBadgeText}>ICC</Text>
                </View>
              )}
              {title ? (
                <Text style={styles.ytTitleText} numberOfLines={1}>
                  {title}
                </Text>
              ) : null}
            </View>

            <View style={styles.ytTopRight}>
              {inFullscreen && (
                <View style={styles.zoomPill}>
                  <TouchableOpacity onPress={() => adjustVideoZoom(-0.12)} style={styles.zoomMiniBtn}>
                    <ZoomOut size={14} color="#FFFFFF" />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => setVideoZoom((z) => (z > 1.05 ? 1.0 : 1.25))}>
                    <Text style={styles.zoomLabelText}>{videoZoom.toFixed(1)}x</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => adjustVideoZoom(0.12)} style={styles.zoomMiniBtn}>
                    <ZoomIn size={14} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              )}
              <TouchableOpacity
                onPress={() => setShowSettings((prev) => !prev)}
                style={styles.ytIconCircle}
                activeOpacity={0.8}
              >
                <Settings size={16} color="#FFFFFF" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={inFullscreen ? exitToPortrait : enterLandscapeFullscreen}
                style={styles.topRightRotateBtn}
                activeOpacity={0.8}
              >
                {inFullscreen ? (
                  <Minimize2 size={14} color="#FFFFFF" />
                ) : (
                  <Maximize2 size={14} color="#FFFFFF" />
                )}
                <Text style={styles.topRightRotateText}>
                  {inFullscreen ? 'Portrait' : 'Rotate'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Center YouTube Controls: << 10s | Play/Pause | 10s >> */}
          <View style={styles.ytCenterRow} pointerEvents="box-none">
            <TouchableOpacity
              onPress={() => seekBy(-10)}
              style={styles.ytCenterSeekBtn}
              activeOpacity={0.75}
            >
              <RotateCcw size={20} color="#FFFFFF" />
              <Text style={styles.ytCenterSeekText}>10s</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={togglePlay}
              style={styles.ytCenterPlayBtn}
              activeOpacity={0.8}
            >
              {isPlaying ? (
                <Pause size={28} color="#FFFFFF" fill="#FFFFFF" />
              ) : (
                <Play size={28} color="#FFFFFF" fill="#FFFFFF" />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => seekBy(10)}
              style={styles.ytCenterSeekBtn}
              activeOpacity={0.75}
            >
              <RotateCw size={20} color="#FFFFFF" />
              <Text style={styles.ytCenterSeekText}>10s</Text>
            </TouchableOpacity>
          </View>

          {/* Bottom YouTube Red Scrubber + Time + Fullscreen Icon */}
          <View style={styles.ytBottomBar}>
            <View style={styles.ytTimeRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {isLive ? (
                  <TouchableOpacity onPress={jumpToLiveEdge} style={styles.liveDotRow}>
                    <View style={styles.liveDot} />
                    <Text style={styles.ytTimeText}>LIVE</Text>
                  </TouchableOpacity>
                ) : null}
                <Text style={styles.ytTimeText}>
                  {formatTime(currentTime)} / {formatTime(duration)}
                </Text>
              </View>
              <TouchableOpacity
                onPress={inFullscreen ? exitToPortrait : enterLandscapeFullscreen}
                style={styles.ytFsMiniBtn}
                activeOpacity={0.75}
              >
                {inFullscreen ? (
                  <Minimize2 size={16} color="#FFFFFF" />
                ) : (
                  <Maximize2 size={16} color="#FFFFFF" />
                )}
              </TouchableOpacity>
            </View>

            <Pressable
              style={styles.progressHitArea}
              onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
              onPress={(e) => handleSeekPress(e.nativeEvent.locationX)}
            >
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
              </View>
              <View style={[styles.progressThumb, { left: `${Math.min(98, Math.max(0, progressPct))}%` }]} />
            </Pressable>
          </View>
        </View>
      )}

      {/* YouTube-Style In-Player Settings Sheet (Quality & Speed) */}
      {showSettings && (
        <View style={styles.settingsSheet}>
          <View style={styles.settingsHeader}>
            <Text style={styles.settingsTitle}>Playback Settings</Text>
            <TouchableOpacity onPress={() => setShowSettings(false)}>
              <X size={16} color="#94A3B8" />
            </TouchableOpacity>
          </View>
          <Text style={styles.settingsGroupLabel}>Quality</Text>
          <View style={styles.settingsPillsRow}>
            {QUALITY_OPTIONS.map((opt) => {
              const active = quality === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  onPress={() => handleQualityChange(opt.key)}
                  style={[styles.qualityPill, active && styles.qualityPillActive]}
                >
                  <Text style={[styles.qualityPillText, active && styles.qualityPillTextActive]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={[styles.settingsGroupLabel, { marginTop: 8 }]}>Speed</Text>
          <View style={styles.settingsPillsRow}>
            {SPEED_OPTIONS.map((spd) => {
              const active = speed === spd;
              return (
                <TouchableOpacity
                  key={spd}
                  onPress={() => handleSpeedChange(spd)}
                  style={[styles.qualityPill, active && styles.qualityPillActive]}
                >
                  <Text style={[styles.qualityPillText, active && styles.qualityPillTextActive]}>
                    {spd}x
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}
    </>
  );

  const renderBottomBar = (inFullscreen: boolean) => (
    <View style={styles.controlsContainer}>
      <View style={styles.controlsRow}>
        <View style={styles.leftControls}>
          <TouchableOpacity onPress={togglePlay} style={styles.iconBtn} activeOpacity={0.7}>
            {isPlaying ? (
              <Pause size={15} color="#FFFFFF" fill="#FFFFFF" />
            ) : (
              <Play size={15} color="#FFFFFF" fill="#FFFFFF" />
            )}
          </TouchableOpacity>
          <TouchableOpacity onPress={() => seekBy(-10)} style={styles.seekBtn} activeOpacity={0.7}>
            <RotateCcw size={13} color="#E2E8F0" />
            <Text style={styles.seekText}>-10s</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => seekBy(10)} style={styles.seekBtn} activeOpacity={0.7}>
            <RotateCw size={13} color="#E2E8F0" />
            <Text style={styles.seekText}>+10s</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.rightControls}>
          <TouchableOpacity onPress={cycleSpeed} style={styles.speedPill} activeOpacity={0.75}>
            <Text style={styles.speedText}>{speed}x</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setShowSettings((prev) => !prev)}
            style={styles.speedPill}
            activeOpacity={0.75}
          >
            <Text style={styles.speedText}>
              {QUALITY_OPTIONS.find((q) => q.key === quality)?.label || 'Auto'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={inFullscreen ? exitToPortrait : enterLandscapeFullscreen}
            style={styles.rotatePill}
            activeOpacity={0.75}
          >
            {inFullscreen ? (
              <Minimize2 size={13} color="#FFFFFF" />
            ) : (
              <Maximize2 size={13} color="#FFFFFF" />
            )}
            <Text style={styles.rotateText}>{inFullscreen ? 'Portrait' : 'Landscape'}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );

  return (
    <View style={styles.wrapper}>
      <View
        style={[styles.playerBox, { height }]}
        onLayout={(e) => setBoxWidth(e.nativeEvent.layout.width)}
      >
        {Platform.OS === 'web' ? (
          <View style={{ flex: 1, position: 'relative' }}>
            <iframe
              key={`${cleanId}-${quality}`}
              width="100%"
              height={height}
              src={`https://www.youtube-nocookie.com/embed/${cleanId}?autoplay=${autoplay ? 1 : 0}&controls=0&modestbranding=1&rel=0&iv_load_policy=3&fs=0&disablekb=1&playsinline=1&vq=${quality}`}
              frameBorder="0"
              allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
              style={{ border: 'none', pointerEvents: 'none' }}
            />
          </View>
        ) : (
          <WebView
            key={cleanId}
            ref={webViewRef}
            source={{ html: buildCleanHtml(0, autoplay), baseUrl: 'https://www.youtube-nocookie.com' }}
            style={{ flex: 1, backgroundColor: '#000000' }}
            originWhitelist={['*']}
            javaScriptEnabled
            domStorageEnabled
            mixedContentMode="always"
            allowsInlineMediaPlayback
            allowsFullscreenVideo={false}
            setSupportMultipleWindows={false}
            mediaPlaybackRequiresUserAction={false}
            androidLayerType="hardware"
            scrollEnabled={false}
            onMessage={handleWebViewMessage}
            onShouldStartLoadWithRequest={(req) => {
              const u = (req.url || '').toLowerCase();
              return u.startsWith('about:') || u.includes('youtube-nocookie.com') || u.includes('youtube.com/iframe_api');
            }}
          />
        )}

        {renderYoutubeOverlay(false)}
      </View>

      {renderBottomBar(false)}

      {/* Landscape Fullscreen Modal */}
      <Modal
        visible={isFullscreen}
        animationType="fade"
        supportedOrientations={['portrait', 'landscape']}
        statusBarTranslucent
        onRequestClose={exitToPortrait}
      >
        <StatusBar hidden={isFullscreen} />
        <View style={styles.fsContainer}>
          <View
            style={styles.fsVideoArea}
            onLayout={(e) => setBoxWidth(e.nativeEvent.layout.width)}
          >
            {Platform.OS === 'web' ? (
              <iframe
                key={`fs-${cleanId}-${quality}`}
                width="100%"
                height="100%"
                src={`https://www.youtube-nocookie.com/embed/${cleanId}?autoplay=1&start=${fsStartSec}&controls=0&modestbranding=1&rel=0&iv_load_policy=3&fs=0&disablekb=1&playsinline=1&vq=${quality}`}
                frameBorder="0"
                allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
                style={{ border: 'none', pointerEvents: 'none' }}
              />
            ) : (
              <WebView
                key={`fs-${cleanId}-${fsStartSec}`}
                ref={fsWebViewRef}
                source={{ html: buildCleanHtml(fsStartSec, true), baseUrl: 'https://www.youtube-nocookie.com' }}
                style={{ flex: 1, backgroundColor: '#000000' }}
                originWhitelist={['*']}
                javaScriptEnabled
                domStorageEnabled
                mixedContentMode="always"
                allowsInlineMediaPlayback
                allowsFullscreenVideo={false}
                setSupportMultipleWindows={false}
                mediaPlaybackRequiresUserAction={false}
                scrollEnabled={false}
                onMessage={handleWebViewMessage}
                onShouldStartLoadWithRequest={(req) => {
                  const u = (req.url || '').toLowerCase();
                  return u.startsWith('about:') || u.includes('youtube-nocookie.com') || u.includes('youtube.com/iframe_api');
                }}
              />
            )}
            {renderYoutubeOverlay(true)}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: '#020617',
  },
  playerBox: {
    width: '100%',
    backgroundColor: '#000000',
    position: 'relative',
    overflow: 'hidden',
  },
  fsContainer: {
    flex: 1,
    backgroundColor: '#000000',
  },
  fsVideoArea: {
    flex: 1,
    backgroundColor: '#000000',
    position: 'relative',
    overflow: 'hidden',
  },
  fullTouchShield: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 25,
    backgroundColor: 'transparent',
  },
  doubleTapBadge: {
    position: 'absolute',
    top: '38%',
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  doubleTapText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  ytOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 35,
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
    justifyContent: 'space-between',
    padding: 10,
  },
  ytTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  ytTopLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ytTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ytTitleText: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  ytIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  zoomMiniBtn: {
    padding: 3,
  },
  zoomLabelText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    minWidth: 28,
    textAlign: 'center',
  },
  ytCenterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 28,
  },
  ytCenterPlayBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(0, 0, 0, 0.68)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ytCenterSeekBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ytCenterSeekText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
  },
  ytBottomBar: {
    gap: 2,
  },
  ytTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ytTimeText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  ytFsMiniBtn: {
    padding: 4,
  },
  liveDotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DC2626',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  livePillText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  liveBadgeText: {
    color: '#FCA5A5',
    fontSize: 10,
    fontWeight: '800',
  },
  iccPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  iccBadge: {
    position: 'absolute',
    top: 8,
    left: 10,
    zIndex: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  iccBadgeText: {
    color: '#E2E8F0',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  topRightRotateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(37, 99, 235, 0.92)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  topRightRotateText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  settingsSheet: {
    position: 'absolute',
    right: 10,
    top: 46,
    zIndex: 45,
    width: 245,
    backgroundColor: 'rgba(15, 23, 42, 0.96)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
    padding: 12,
  },
  settingsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  settingsTitle: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  settingsGroupLabel: {
    color: '#94A3B8',
    fontSize: 10.5,
    fontWeight: '700',
    marginBottom: 6,
  },
  settingsPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  controlsContainer: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  progressHitArea: {
    width: '100%',
    height: 22,
    justifyContent: 'center',
    position: 'relative',
  },
  progressTrack: {
    width: '100%',
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#FF0000',
    borderRadius: 2,
  },
  progressThumb: {
    position: 'absolute',
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: '#FF0000',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    marginLeft: -6,
    top: 4.5,
  },
  controlsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  leftControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rightControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconBtn: {
    width: 30,
    height: 28,
    borderRadius: 6,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  seekBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: '#1E293B',
  },
  seekText: {
    color: '#E2E8F0',
    fontSize: 10.5,
    fontWeight: '700',
  },
  speedPill: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  speedText: {
    color: '#E2E8F0',
    fontSize: 10.5,
    fontWeight: '800',
  },
  rotatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: '#2563EB',
  },
  rotateText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '800',
  },
  qualityPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  qualityPillActive: {
    backgroundColor: '#DC2626',
    borderColor: '#EF4444',
  },
  qualityPillText: {
    color: '#CBD5E1',
    fontSize: 10.5,
    fontWeight: '700',
  },
  qualityPillTextActive: {
    color: '#FFFFFF',
  },
});
