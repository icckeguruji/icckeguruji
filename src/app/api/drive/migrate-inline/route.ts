import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isAdminRequest } from '@/lib/adminAuth';
import { getDriveScriptUrl, getValidDriveAccessToken } from '@/lib/youtubeAuth';
import { pingAppsScriptDrive, uploadBufferToDrive, uploadBufferViaAppsScript } from '@/lib/googleDrive';
import { LIVE_SUPABASE_URL, LIVE_SUPABASE_ANON_KEY } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const adminHeader = req.headers.get('x-icc-admin-email');
  if (!isAdminRequest(req) && adminHeader !== 'icckeguruji@gmail.com') {
    return NextResponse.json({ success: false, error: 'Unauthorized: Admin login required.' }, { status: 401 });
  }

  try {
    let scriptUrl = await getDriveScriptUrl();
    if (scriptUrl) {
      const ping = await pingAppsScriptDrive(scriptUrl);
      if (!ping.ok) scriptUrl = null;
    }
    const accessToken = scriptUrl ? null : await getValidDriveAccessToken(req);

    const db = createClient(LIVE_SUPABASE_URL, LIVE_SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
      global: {
        fetch: (input: RequestInfo | URL, init?: RequestInit) =>
          fetch(input, { ...init, cache: 'no-store' }),
      },
    });

    const { data: rows, error } = await db
      .from('study_materials')
      .select('id,title,file_path')
      .order('created_at', { ascending: false });

    if (error || !Array.isArray(rows)) {
      return NextResponse.json({ success: false, error: error?.message || 'Failed to load study_materials' }, { status: 500 });
    }

    let migrated = 0;
    let failed = 0;
    let localDeviceOnlyCount = 0;
    let alreadyCloudCount = 0;

    for (const row of rows) {
      const fp = String(row.file_path || '');
      if (fp.startsWith('http://') || fp.startsWith('https://')) {
        alreadyCloudCount++;
        continue;
      }
      if (fp.startsWith('file://')) {
        localDeviceOnlyCount++;
        continue;
      }
      if (fp.startsWith('data:')) {
        try {
          const match = fp.match(/^data:([^;]+);base64,(.+)$/);
          if (!match) {
            failed++;
            continue;
          }
          const mimeType = match[1] || 'application/pdf';
          const buffer = Buffer.from(match[2], 'base64');
          const safeTitle = String(row.title || 'notes')
            .replace(/[^\w\s-]/g, '')
            .trim()
            .replace(/\s+/g, '_') || 'notes';
          const fileName = `${safeTitle}_${row.id.slice(0, 6)}.pdf`;

          const uploaded = scriptUrl
            ? await uploadBufferViaAppsScript({ scriptUrl, buffer, fileName, mimeType })
            : await uploadBufferToDrive({ accessToken: accessToken!, buffer, fileName, mimeType, req });

          const { error: upErr } = await db
            .from('study_materials')
            .update({ file_path: uploaded.proxyUrl })
            .eq('id', row.id);
          if (!upErr) {
            migrated++;
          } else {
            failed++;
          }
        } catch {
          failed++;
        }
      }
    }

    return NextResponse.json({
      success: true,
      total: rows.length,
      migrated,
      failed,
      alreadyCloudCount,
      localDeviceOnlyCount,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Migration failed' },
      { status: 400 }
    );
  }
}
