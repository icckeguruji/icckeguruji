import { NextRequest, NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { getDriveScriptUrl, getValidDriveAccessToken } from '@/lib/youtubeAuth';
import { uploadBufferToDrive, uploadBufferViaAppsScript } from '@/lib/googleDrive';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const adminHeader = req.headers.get('x-icc-admin-email');
  if (!isAdminRequest(req) && adminHeader !== 'icckeguruji@gmail.com') {
    return NextResponse.json({ success: false, error: 'Unauthorized: Admin login required.' }, { status: 401 });
  }

  try {
    const contentType = req.headers.get('content-type') || '';

    let fileBuffer: Buffer | null = null;
    let fileName = `icc_document_${Date.now()}.pdf`;
    let mimeType = 'application/pdf';

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file') as File | null;
      if (!file) {
        return NextResponse.json({ success: false, error: 'Missing file in form data.' }, { status: 400 });
      }
      fileName = (formData.get('fileName') as string) || file.name || fileName;
      mimeType = (formData.get('mimeType') as string) || file.type || mimeType;
      fileBuffer = Buffer.from(await file.arrayBuffer());
    } else {
      const body = await req.json();
      fileName = body?.fileName || fileName;
      mimeType = body?.mimeType || mimeType;
      const b64 = body?.base64Data || '';
      if (!b64 || typeof b64 !== 'string') {
        return NextResponse.json({ success: false, error: 'Missing base64Data.' }, { status: 400 });
      }
      const match = b64.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        mimeType = match[1] || mimeType;
        fileBuffer = Buffer.from(match[2], 'base64');
      } else {
        fileBuffer = Buffer.from(b64, 'base64');
      }
    }

    if (!fileBuffer || fileBuffer.length === 0) {
      return NextResponse.json({ success: false, error: 'Uploaded file is empty.' }, { status: 400 });
    }

    // 1. Primary: Try Google Apps Script (script.new) Drive
    const scriptUrl = await getDriveScriptUrl();
    if (scriptUrl) {
      try {
        const uploaded = await uploadBufferViaAppsScript({
          scriptUrl,
          buffer: fileBuffer,
          fileName,
          mimeType,
        });
        return NextResponse.json({
          success: true,
          via: 'apps_script',
          fileId: uploaded.fileId,
          name: uploaded.name,
          url: uploaded.proxyUrl,
          driveViewUrl: uploaded.webViewLink,
        });
      } catch (scriptErr: any) {
        console.warn('Apps Script Drive upload notice:', scriptErr?.message);
      }
    }

    // 2. Fallback: Google OAuth Drive
    const accessToken = await getValidDriveAccessToken(req);
    const uploaded = await uploadBufferToDrive({
      accessToken,
      buffer: fileBuffer,
      fileName,
      mimeType,
      req,
    });

    return NextResponse.json({
      success: true,
      via: 'oauth',
      fileId: uploaded.fileId,
      name: uploaded.name,
      url: uploaded.proxyUrl,
      driveViewUrl: uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.fileId}/view`,
    });
  } catch (err: any) {
    const msg = err?.message || 'Google Drive upload failed';
    return NextResponse.json(
      {
        success: false,
        needsReconnect: true,
        error: msg,
      },
      { status: 400 }
    );
  }
}
