import { NextRequest, NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { getDriveScriptUrl, saveDriveScriptUrl } from '@/lib/youtubeAuth';
import { pingAppsScriptDrive } from '@/lib/googleDrive';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const adminHeader = req.headers.get('x-icc-admin-email');
  if (!isAdminRequest(req) && adminHeader !== 'icckeguruji@gmail.com') {
    return NextResponse.json({ success: false, error: 'Unauthorized: Admin login required.' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const rawUrl = String(body?.scriptUrl || '').trim();
    const rawSecret = String(body?.webhookSecret || '').trim();
    const targetUrl = rawUrl || (await getDriveScriptUrl()) || '';
    if (!targetUrl || !targetUrl.startsWith('https://script.google.com/')) {
      return NextResponse.json(
        { success: false, error: 'Please enter a valid https://script.google.com/macros/s/.../exec URL.' },
        { status: 400 }
      );
    }

    const ping = await pingAppsScriptDrive(targetUrl, rawSecret || undefined);
    if (!ping.ok) {
      return NextResponse.json(
        {
          success: false,
          error:
            ping.error ||
            'Your Apps Script did not respond to drive_ping. Please paste the Drive code in script.new and Deploy as New Version (Anyone).',
        },
        { status: 400 }
      );
    }

    const saved = await saveDriveScriptUrl(targetUrl, rawSecret || undefined);
    if (!saved) {
      return NextResponse.json({ success: false, error: 'Failed to save Apps Script URL to database.' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      email: ping.email || 'Apps Script Drive Connected',
      scriptUrl: targetUrl,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Failed to save Drive Script URL' }, { status: 500 });
  }
}
