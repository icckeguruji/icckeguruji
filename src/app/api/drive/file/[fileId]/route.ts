import { NextRequest, NextResponse } from 'next/server';
import { getDriveScriptConfig, getValidDriveAccessToken } from '@/lib/youtubeAuth';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: { fileId: string } }
) {
  const fileId = context.params?.fileId;
  if (!fileId || !/^[a-zA-Z0-9_-]+$/.test(fileId)) {
    return NextResponse.json({ error: 'Invalid fileId' }, { status: 400 });
  }

  try {
    let accessToken: string | null = null;
    try {
      accessToken = await getValidDriveAccessToken(req);
    } catch {}

    let driveRes: Response | null = null;
    if (accessToken) {
      driveRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: 'no-store',
        }
      );
    }

    if (!driveRes || !driveRes.ok) {
      const publicRes = await fetch(`https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`, {
        redirect: 'follow',
        cache: 'no-store',
      });
      const ct = publicRes.headers.get('content-type') || '';
      if (publicRes.ok && publicRes.body && !ct.includes('text/html')) {
        driveRes = publicRes;
      }
    }

    if (driveRes && driveRes.ok && driveRes.body) {
      const contentType = driveRes.headers.get('content-type') || 'application/pdf';
      const contentLength = driveRes.headers.get('content-length');
      const headers: Record<string, string> = {
        'Content-Type': contentType.includes('octet-stream') ? 'application/pdf' : contentType,
        'Content-Disposition': 'inline',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Access-Control-Allow-Origin': '*',
      };
      if (contentLength) headers['Content-Length'] = contentLength;
      return new NextResponse(driveRes.body, { status: 200, headers });
    }

    // Fallback: fetch via Apps Script (script.new) drive_get
    const { scriptUrl, webhookSecret } = await getDriveScriptConfig();
    if (scriptUrl) {
      const sRes = await fetch(scriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'drive_get', secret: webhookSecret, fileId }),
        redirect: 'follow',
        cache: 'no-store',
      });
      const sData = await sRes.json().catch(() => null);
      if (sData?.success && sData?.base64Data) {
        const buf = Buffer.from(sData.base64Data, 'base64');
        return new NextResponse(new Uint8Array(buf), {
          status: 200,
          headers: {
            'Content-Type': sData.mimeType || 'application/pdf',
            'Content-Disposition': 'inline',
            'Cache-Control': 'public, max-age=31536000, immutable',
            'Access-Control-Allow-Origin': '*',
          },
        });
      }
    }

    return NextResponse.json({ error: 'File could not be fetched from Google Drive' }, { status: 404 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Drive proxy error' }, { status: 500 });
  }
}
