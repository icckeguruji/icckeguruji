const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withProjectBuildGradle,
  withAppBuildGradle,
  withMainApplication,
  withDangerousMod,
} = require('@expo/config-plugins');

const BROADCASTER_VIEW_KT = `package com.idealcoaching.app

import android.app.NotificationManager
import android.content.Context
import android.hardware.display.DisplayManager
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.SurfaceHolder
import android.view.WindowManager
import android.widget.FrameLayout
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.uimanager.events.RCTEventEmitter
import com.pedro.encoder.input.video.CameraHelper
import com.pedro.rtmp.utils.ConnectCheckerRtmp
import com.pedro.rtplibrary.rtmp.RtmpCamera2
import com.pedro.rtplibrary.view.OpenGlView

class IccRtmpBroadcasterView(context: Context) : FrameLayout(context), ConnectCheckerRtmp, SurfaceHolder.Callback {
  private val openGlView: OpenGlView = OpenGlView(context)
  private val rtmpCamera: RtmpCamera2 = RtmpCamera2(openGlView, this)
  private var targetRtmpUrl: String = ""
  private var wantStreaming: Boolean = false
  private var currentFacing: String = "back"
  private var targetOrientation: String = "portrait"
  private var isMuted: Boolean = false
  private var surfaceReady: Boolean = false
  private var hasStartedOnce: Boolean = false
  private var currentZoom: Float = 1.0f
  private var currentVideoBitrate: Int = 2200 * 1024
  private var prevRingerMode: Int = AudioManager.RINGER_MODE_NORMAL
  private var alertsSilenced: Boolean = false
  private var lastDisplayRotation: Int = -1
  private val displayListener = object : DisplayManager.DisplayListener {
    override fun onDisplayAdded(displayId: Int) {}
    override fun onDisplayRemoved(displayId: Int) {}
    override fun onDisplayChanged(displayId: Int) {
      val rotNow = getDeviceDisplayRotation()
      if (rotNow != lastDisplayRotation) {
        lastDisplayRotation = rotNow
        if (surfaceReady && rtmpCamera.isOnPreview && !rtmpCamera.isStreaming) {
          postDelayed({
            try {
              if (rtmpCamera.isOnPreview && !rtmpCamera.isStreaming) {
                rtmpCamera.stopPreview()
                val facing = if (currentFacing == "front") CameraHelper.Facing.FRONT else CameraHelper.Facing.BACK
                enableFillAspectRatio()
                rtmpCamera.startPreview(facing)
                requestLayout()
              }
            } catch (_: Exception) {}
          }, 150)
        }
      }
    }
  }

  init {
    keepScreenOn = true
    openGlView.keepScreenOn = true
    enableFillAspectRatio()
    lastDisplayRotation = getDeviceDisplayRotation()
    try {
      val dm = context.getSystemService(Context.DISPLAY_SERVICE) as? DisplayManager
      dm?.registerDisplayListener(displayListener, Handler(Looper.getMainLooper()))
    } catch (_: Exception) {}
    addView(openGlView, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    openGlView.holder.addCallback(this)
    openGlView.setOnTouchListener { _, event ->
      try {
        if (rtmpCamera.isOnPreview || rtmpCamera.isStreaming) {
          rtmpCamera.setZoom(event)
        }
      } catch (_: Exception) {}
      true
    }
  }

  private val measureAndLayout = Runnable {
    measure(
      MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
      MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY)
    )
    layout(left, top, right, bottom)
    openGlView.measure(
      MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
      MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY)
    )
    openGlView.layout(0, 0, width, height)
  }

  override fun requestLayout() {
    super.requestLayout()
    post(measureAndLayout)
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    post {
      openGlView.measure(
        MeasureSpec.makeMeasureSpec(w, MeasureSpec.EXACTLY),
        MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY)
      )
      openGlView.layout(0, 0, w, h)
    }
  }

  private fun emitStatus(status: String, message: String) {
    try {
      val event = Arguments.createMap()
      event.putString("status", status)
      event.putString("message", message)
      val reactContext = context as? ReactContext ?: return
      reactContext.getJSModule(RCTEventEmitter::class.java)
        .receiveEvent(id, "onStreamStatus", event)
    } catch (_: Exception) {}
  }

  fun setRtmpUrl(url: String?) {
    targetRtmpUrl = url ?: ""
  }

  fun setStreaming(streaming: Boolean) {
    wantStreaming = streaming
    if (streaming) {
      if (surfaceReady) {
        startBroadcast()
      }
    } else {
      // Only stop & emit "stopped" if a stream was actually started (never on initial mount!)
      if (hasStartedOnce || rtmpCamera.isStreaming || rtmpCamera.isOnPreview) {
        stopBroadcast()
      }
    }
  }

  fun setZoomLevel(level: Float) {
    currentZoom = level
    try {
      if (rtmpCamera.isOnPreview || rtmpCamera.isStreaming) {
        rtmpCamera.setZoom(level)
      }
    } catch (_: Exception) {}
  }

  fun setCameraFacing(facing: String?) {
    val next = facing ?: "back"
    if (next != currentFacing) {
      currentFacing = next
      try {
        if (rtmpCamera.isOnPreview || rtmpCamera.isStreaming) {
          rtmpCamera.switchCamera()
        }
      } catch (_: Exception) {}
    }
  }

  private fun enableFillAspectRatio() {
    try {
      val method = openGlView.javaClass.methods.firstOrNull {
        it.name == "setAspectRatioMode" && it.parameterTypes.size == 1
      }
      if (method != null) {
        val enumClass = method.parameterTypes[0]
        val fillConst = enumClass.enumConstants?.firstOrNull {
          it.toString().equals("Fill", ignoreCase = true)
        }
        if (fillConst != null) {
          method.invoke(openGlView, fillConst)
        }
      }
    } catch (_: Exception) {}
  }

  private fun getDeviceDisplayRotation(): Int {
    return try {
      val wm = context.getSystemService(Context.WINDOW_SERVICE) as? WindowManager
      @Suppress("DEPRECATION")
      wm?.defaultDisplay?.rotation ?: 0
    } catch (_: Exception) { 0 }
  }

  private fun getDynamicCameraRotation(): Int {
    return try {
      CameraHelper.getCameraOrientation(context)
    } catch (_: Exception) {
      if (targetOrientation == "landscape") 0 else 90
    }
  }

  fun setOrientation(orientation: String?) {
    val next = orientation ?: "portrait"
    if (next != targetOrientation) {
      targetOrientation = next
      // Restart preview after layout settles so camera aspect/rotation matches both landscape sides & portrait
      if (surfaceReady && rtmpCamera.isOnPreview && !rtmpCamera.isStreaming) {
        postDelayed({
          try {
            if (rtmpCamera.isOnPreview && !rtmpCamera.isStreaming) {
              rtmpCamera.stopPreview()
              val facing = if (currentFacing == "front") CameraHelper.Facing.FRONT else CameraHelper.Facing.BACK
              enableFillAspectRatio()
              rtmpCamera.startPreview(facing)
              requestLayout()
            }
          } catch (_: Exception) {}
        }, 200)
      }
    }
  }

  fun setMuted(muted: Boolean) {
    isMuted = muted
    try {
      if (muted) rtmpCamera.disableAudio() else rtmpCamera.enableAudio()
    } catch (_: Exception) {}
  }

  private fun setKeepScreenFlag(enable: Boolean) {
    try {
      val activity = (context as? ReactContext)?.currentActivity ?: return
      activity.runOnUiThread {
        try {
          if (enable) {
            activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
          } else {
            activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
          }
        } catch (_: Exception) {}
      }
    } catch (_: Exception) {}
  }

  private fun silenceIncomingAlerts() {
    if (alertsSilenced) return
    try {
      val am = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
      prevRingerMode = am.ringerMode
      try {
        am.adjustStreamVolume(AudioManager.STREAM_RING, AudioManager.ADJUST_MUTE, 0)
        am.adjustStreamVolume(AudioManager.STREAM_NOTIFICATION, AudioManager.ADJUST_MUTE, 0)
      } catch (_: Exception) {}
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        if (nm != null && nm.isNotificationPolicyAccessGranted) {
          am.ringerMode = AudioManager.RINGER_MODE_SILENT
        }
      } else {
        am.ringerMode = AudioManager.RINGER_MODE_SILENT
      }
      alertsSilenced = true
    } catch (_: Exception) {}
  }

  private fun restoreIncomingAlerts() {
    if (!alertsSilenced) return
    alertsSilenced = false
    try {
      val am = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
      try {
        am.adjustStreamVolume(AudioManager.STREAM_RING, AudioManager.ADJUST_UNMUTE, 0)
        am.adjustStreamVolume(AudioManager.STREAM_NOTIFICATION, AudioManager.ADJUST_UNMUTE, 0)
      } catch (_: Exception) {}
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        if (nm != null && nm.isNotificationPolicyAccessGranted) {
          am.ringerMode = prevRingerMode
        }
      } else {
        am.ringerMode = prevRingerMode
      }
    } catch (_: Exception) {}
  }

  private fun startBroadcast() {
    if (targetRtmpUrl.isBlank()) {
      emitStatus("failed", "Missing RTMP Stream URL")
      return
    }
    if (rtmpCamera.isStreaming) return
    setKeepScreenFlag(true)
    silenceIncomingAlerts()
    try {
      val facing = if (currentFacing == "front") CameraHelper.Facing.FRONT else CameraHelper.Facing.BACK
      val rotation = getDynamicCameraRotation()
      if (!rtmpCamera.isOnPreview) {
        enableFillAspectRatio()
        try {
          rtmpCamera.startPreview(facing, 1280, 720, rotation)
        } catch (_: Exception) {
          rtmpCamera.startPreview(facing)
        }
      }
      // Clean broadcast-grade mono AAC audio (zero stereo/AEC/NS crackling, never starves upload)
      val audioOk = try {
        rtmpCamera.prepareAudio(96 * 1024, 44100, false, false, false)
      } catch (_: Exception) {
        try { rtmpCamera.prepareAudio(128 * 1024, 44100, false, false, false) } catch (_: Exception) {
          rtmpCamera.prepareAudio()
        }
      }
      // Optimal lag-free 720p30 HD @ 2.2Mbps (2s keyframe) — crisp board clarity without 4G/5G stutter
      currentVideoBitrate = 2200 * 1024
      val videoOk =
        (try { rtmpCamera.prepareVideo(1280, 720, 30, currentVideoBitrate, 2, rotation) } catch (_: Exception) { false }) ||
        (try { rtmpCamera.prepareVideo(1280, 720, 30, 1800 * 1024, rotation) } catch (_: Exception) { false }) ||
        rtmpCamera.prepareVideo()
      if (audioOk && videoOk) {
        try { if (!rtmpCamera.isAutoFocusEnabled) rtmpCamera.enableAutoFocus() } catch (_: Exception) {}
        if (isMuted) rtmpCamera.disableAudio()
        if (currentZoom > 1.0f) {
          try { rtmpCamera.setZoom(currentZoom) } catch (_: Exception) {}
        }
        hasStartedOnce = true
        rtmpCamera.startStream(targetRtmpUrl)
        emitStatus("connecting", "Connecting to YouTube Live...")
      } else {
        emitStatus("failed", "Camera or Microphone initialization failed")
      }
    } catch (e: Exception) {
      emitStatus("failed", e.message ?: "Failed to start stream")
    }
  }

  private fun stopBroadcast() {
    val wasActive = hasStartedOnce || rtmpCamera.isStreaming
    hasStartedOnce = false
    restoreIncomingAlerts()
    try {
      if (rtmpCamera.isStreaming) {
        rtmpCamera.stopStream()
      }
    } catch (_: Exception) {}
    if (wasActive) {
      emitStatus("stopped", "Stream stopped")
    }
  }

  override fun surfaceCreated(holder: SurfaceHolder) {
    surfaceReady = true
    setKeepScreenFlag(true)
    try {
      // Open camera preview immediately so user can adjust angle in portrait/landscape; live starts only on Start Live
      if (!rtmpCamera.isOnPreview) {
        val facing = if (currentFacing == "front") CameraHelper.Facing.FRONT else CameraHelper.Facing.BACK
        enableFillAspectRatio()
        try {
          rtmpCamera.startPreview(facing, 1280, 720, getDynamicCameraRotation())
        } catch (_: Exception) {
          rtmpCamera.startPreview(facing)
        }
      }
      if (wantStreaming && !rtmpCamera.isStreaming) {
        startBroadcast()
      }
    } catch (_: Exception) {}
  }

  override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {}

  fun cleanup() {
    surfaceReady = false
    wantStreaming = false
    hasStartedOnce = false
    setKeepScreenFlag(false)
    restoreIncomingAlerts()
    try {
      val dm = context.getSystemService(Context.DISPLAY_SERVICE) as? DisplayManager
      dm?.unregisterDisplayListener(displayListener)
    } catch (_: Exception) {}
    try {
      if (rtmpCamera.isStreaming) rtmpCamera.stopStream()
      if (rtmpCamera.isOnPreview) rtmpCamera.stopPreview()
    } catch (_: Exception) {}
  }

  override fun surfaceDestroyed(holder: SurfaceHolder) {
    cleanup()
  }

  override fun onConnectionStartedRtmp(rtmpUrl: String) {
    emitStatus("connecting", "Starting live broadcast...")
  }

  override fun onConnectionSuccessRtmp() {
    emitStatus("live", "LIVE ON YOUTUBE")
  }

  override fun onConnectionFailedRtmp(reason: String) {
    hasStartedOnce = false
    restoreIncomingAlerts()
    try { rtmpCamera.stopStream() } catch (_: Exception) {}
    emitStatus("failed", reason)
  }

  override fun onNewBitrateRtmp(bitrate: Long) {
    if (!rtmpCamera.isStreaming || bitrate <= 0L) return
    try {
      // Adaptive bitrate: smoothly scale between 900kbps and 2.5Mbps to prevent freeze/lag on variable mobile data
      val target = (bitrate.toDouble() * 0.85).toInt().coerceIn(900 * 1024, 2500 * 1024)
      if (kotlin.math.abs(target - currentVideoBitrate) > 300 * 1024) {
        currentVideoBitrate = target
        rtmpCamera.setVideoBitrateOnFly(target)
      }
    } catch (_: Exception) {}
  }

  override fun onDisconnectRtmp() {
    emitStatus("stopped", "Disconnected from YouTube")
  }

  override fun onAuthErrorRtmp() {
    emitStatus("failed", "YouTube RTMP authentication error")
  }

  override fun onAuthSuccessRtmp() {}
}
`;

const VIEW_MANAGER_KT = `package com.idealcoaching.app

import com.facebook.react.common.MapBuilder
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp

class IccRtmpBroadcasterViewManager : SimpleViewManager<IccRtmpBroadcasterView>() {
  override fun getName(): String = "IccRtmpBroadcasterView"

  override fun createViewInstance(reactContext: ThemedReactContext): IccRtmpBroadcasterView {
    return IccRtmpBroadcasterView(reactContext)
  }

  @ReactProp(name = "rtmpUrl")
  fun setRtmpUrl(view: IccRtmpBroadcasterView, url: String?) {
    view.setRtmpUrl(url)
  }

  @ReactProp(name = "streaming", defaultBoolean = false)
  fun setStreaming(view: IccRtmpBroadcasterView, streaming: Boolean) {
    view.setStreaming(streaming)
  }

  @ReactProp(name = "cameraFacing")
  fun setCameraFacing(view: IccRtmpBroadcasterView, facing: String?) {
    view.setCameraFacing(facing)
  }

  @ReactProp(name = "orientation")
  fun setOrientation(view: IccRtmpBroadcasterView, orientation: String?) {
    view.setOrientation(orientation)
  }

  @ReactProp(name = "zoomLevel", defaultFloat = 1.0f)
  fun setZoomLevel(view: IccRtmpBroadcasterView, level: Float) {
    view.setZoomLevel(level)
  }

  @ReactProp(name = "muted", defaultBoolean = false)
  fun setMuted(view: IccRtmpBroadcasterView, muted: Boolean) {
    view.setMuted(muted)
  }

  override fun onDropViewInstance(view: IccRtmpBroadcasterView) {
    super.onDropViewInstance(view)
    view.cleanup()
  }

  override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any> {
    return MapBuilder.of(
      "onStreamStatus",
      MapBuilder.of("registrationName", "onStreamStatus")
    )
  }
}
`;

const PACKAGE_KT = `package com.idealcoaching.app

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class IccRtmpPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> = emptyList()

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
    return listOf(IccRtmpBroadcasterViewManager())
  }
}
`;

function withRtmpBroadcaster(config) {
  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults;
    const perms = manifest.manifest['uses-permission'] || [];
    const needed = ['android.permission.CAMERA', 'android.permission.RECORD_AUDIO', 'android.permission.MODIFY_AUDIO_SETTINGS'];
    for (const p of needed) {
      if (!perms.some((item) => item.$['android:name'] === p)) {
        perms.push({ $: { 'android:name': p } });
      }
    }
    manifest.manifest['uses-permission'] = perms;
    return cfg;
  });

  config = withProjectBuildGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes('jitpack.io')) {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        /allprojects\s*\{\s*repositories\s*\{/,
        "allprojects {\n    repositories {\n        maven { url 'https://jitpack.io' }"
      );
    }
    return cfg;
  });

  config = withAppBuildGradle(config, (cfg) => {
    const dep = "implementation 'com.github.pedroSG94.RootEncoder:rtplibrary:2.2.6'";
    if (!cfg.modResults.contents.includes('pedroSG94.RootEncoder')) {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        /dependencies\s*\{/,
        `dependencies {\n    ${dep}`
      );
    }
    return cfg;
  });

  config = withMainApplication(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes('IccRtmpPackage')) {
      if (contents.includes('PackageList(this).packages.apply {')) {
        contents = contents.replace(
          'PackageList(this).packages.apply {',
          'PackageList(this).packages.apply {\n              add(com.idealcoaching.app.IccRtmpPackage())'
        );
      } else if (contents.includes('val packages = PackageList(this).packages')) {
        contents = contents.replace(
          'return packages',
          'packages.add(com.idealcoaching.app.IccRtmpPackage())\n            return packages'
        );
      }
    }
    cfg.modResults.contents = contents;
    return cfg;
  });

  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const pkgDir = path.join(
        cfg.modRequest.platformProjectRoot,
        'app/src/main/java/com/idealcoaching/app'
      );
      fs.mkdirSync(pkgDir, { recursive: true });
      fs.writeFileSync(path.join(pkgDir, 'IccRtmpBroadcasterView.kt'), BROADCASTER_VIEW_KT);
      fs.writeFileSync(path.join(pkgDir, 'IccRtmpBroadcasterViewManager.kt'), VIEW_MANAGER_KT);
      fs.writeFileSync(path.join(pkgDir, 'IccRtmpPackage.kt'), PACKAGE_KT);
      return cfg;
    },
  ]);

  return config;
}

module.exports = withRtmpBroadcaster;
