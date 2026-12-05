import { NextRequest, NextResponse } from 'next/server';
import { getDriveConfig, getDriveScriptUrl, getValidDriveAccessToken } from '@/lib/youtubeAuth';
import { checkDriveAccess, pingAppsScriptDrive } from '@/lib/googleDrive';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    // 1. Check Apps Script (script.new) Drive first
    const scriptUrl = await getDriveScriptUrl();
    if (scriptUrl) {
      const ping = await pingAppsScriptDrive(scriptUrl);
      if (ping.ok) {
        return NextResponse.json(
          {
            connected: true,
            driveEnabled: true,
            mode: 'apps_script',
            email: ping.email || 'Google Apps Script (script.new)',
            scriptUrl,
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }
    }

    // 2. Fallback: Check Google Drive OAuth
    const cfg = await getDriveConfig(req);
    if (cfg?.access_token) {
      const token = await getValidDriveAccessToken(req);
      const driveCheck = await checkDriveAccess(token);
      if (driveCheck.ok) {
        return NextResponse.json(
          {
            connected: true,
            driveEnabled: true,
            mode: 'oauth',
            channelTitle: cfg.channel_title || null,
            email: driveCheck.email || null,
            folderId: cfg.drive_folder_id || null,
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }
    }

    return NextResponse.json(
      {
        connected: false,
        driveEnabled: false,
        hasScriptUrl: Boolean(scriptUrl),
        channelTitle: null,
        email: null,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { connected: false, driveEnabled: false, error: err?.message || 'Drive status check failed' },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
