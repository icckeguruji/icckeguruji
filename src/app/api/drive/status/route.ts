import { NextRequest, NextResponse } from 'next/server';
import { getDriveConfig, getValidDriveAccessToken } from '@/lib/youtubeAuth';
import { checkDriveAccess } from '@/lib/googleDrive';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    const cfg = await getDriveConfig(req);
    if (!cfg?.access_token) {
      return NextResponse.json(
        { connected: false, driveEnabled: false, channelTitle: null, email: null },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const token = await getValidDriveAccessToken(req);
    const driveCheck = await checkDriveAccess(token);

    return NextResponse.json(
      {
        connected: true,
        driveEnabled: driveCheck.ok,
        channelTitle: cfg.channel_title || null,
        email: driveCheck.email || null,
        folderId: cfg.drive_folder_id || null,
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
