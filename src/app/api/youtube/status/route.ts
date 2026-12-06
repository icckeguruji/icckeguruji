import { NextRequest, NextResponse } from 'next/server';
import {
  getGoogleOAuthCredentials,
  getValidYouTubeAccessToken,
  getYouTubeConfig,
  getYouTubeConfigFromDb,
  saveYouTubeConfig,
} from '@/lib/youtubeAuth';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const { isConfigured } = getGoogleOAuthCredentials();
  let cfg = await getYouTubeConfigFromDb();
  let dbSynced = Boolean(cfg?.access_token);
  if (!cfg) {
    const reqCfg = await getYouTubeConfig(req);
    if (reqCfg?.access_token) {
      cfg = reqCfg;
      // Auto-sync existing Web cookie or App header token into Supabase so all devices stay connected
      dbSynced = await saveYouTubeConfig(reqCfg, req);
    }
  }

  let connected = Boolean(cfg?.access_token);
  let needsReconnect = false;
  if (connected && cfg?.expires_at && Date.now() >= cfg.expires_at - 60_000) {
    try {
      await getValidYouTubeAccessToken(req);
    } catch {
      connected = false;
      needsReconnect = true;
    }
  }

  return NextResponse.json(
    {
      configured: isConfigured,
      connected,
      needsReconnect,
      channelId: connected ? cfg?.channel_id || null : null,
      channelTitle: connected ? cfg?.channel_title || null : null,
      dbSynced,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
