import { NextRequest, NextResponse } from 'next/server';
import { getValidYouTubeAccessToken } from '@/lib/youtubeAuth';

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
      accessToken = await getValidYouTubeAccessToken(req);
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
      driveRes = await fetch(`https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`, {
        redirect: 'follow',
        cache: 'no-store',
      });
    }

    if (!driveRes.ok || !driveRes.body) {
      return NextResponse.json({ error: 'File could not be fetched from Google Drive' }, { status: 404 });
    }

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
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Drive proxy error' }, { status: 500 });
  }
}
