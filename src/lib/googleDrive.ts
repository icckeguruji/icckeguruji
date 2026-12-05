import { NextRequest } from 'next/server';
import { getYouTubeConfig, saveYouTubeConfig } from './youtubeAuth';

const DRIVE_FOLDER_NAME = 'ICC Study Materials';

export async function checkDriveAccess(accessToken: string): Promise<{ ok: boolean; email?: string }> {
  try {
    const res = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)', {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false };
    const data = await res.json();
    return { ok: true, email: data?.user?.emailAddress };
  } catch {
    return { ok: false };
  }
}

export async function ensureIccDriveFolder(accessToken: string, req?: NextRequest): Promise<string> {
  const cfg = await getYouTubeConfig(req);
  if (cfg?.drive_folder_id) {
    // Verify folder still exists and isn't trashed
    try {
      const chk = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cfg.drive_folder_id)}?fields=id,trashed`,
        { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
      );
      if (chk.ok) {
        const d = await chk.json();
        if (d?.id && !d?.trashed) return d.id;
      }
    } catch {}
  }

  // Search for existing folder
  const q = encodeURIComponent(
    `name = '${DRIVE_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const searchRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=1`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  });
  if (searchRes.ok) {
    const sData = await searchRes.json();
    const existingId = sData?.files?.[0]?.id;
    if (existingId) {
      if (cfg) await saveYouTubeConfig({ ...cfg, drive_folder_id: existingId }, req).catch(() => {});
      return existingId;
    }
  }

  // Create folder
  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  const created = await createRes.json();
  if (!createRes.ok || !created?.id) {
    throw new Error(created?.error?.message || 'Failed to create ICC Study Materials folder in Google Drive.');
  }
  if (cfg) await saveYouTubeConfig({ ...cfg, drive_folder_id: created.id }, req).catch(() => {});
  return created.id;
}

export async function uploadBufferToDrive(params: {
  accessToken: string;
  buffer: Buffer;
  fileName: string;
  mimeType: string;
  req?: NextRequest;
}): Promise<{ fileId: string; name: string; proxyUrl: string; webViewLink?: string }> {
  const { accessToken, buffer, fileName, mimeType, req } = params;
  const folderId = await ensureIccDriveFolder(accessToken, req);

  const boundary = 'icc_drive_boundary_' + Date.now();
  const metadata = JSON.stringify({
    name: fileName || `icc_file_${Date.now()}.pdf`,
    parents: [folderId],
  });

  const head = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
      `--${boundary}\r\nContent-Type: ${mimeType || 'application/pdf'}\r\n\r\n`,
    'utf8'
  );
  const tail = Buffer.from(`\r\n--${boundary}--`, 'utf8');
  const multipartBody = Buffer.concat([head, buffer, tail]);

  const upRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,webContentLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: new Uint8Array(multipartBody),
    }
  );
  const upData = await upRes.json();
  if (!upRes.ok || !upData?.id) {
    throw new Error(upData?.error?.message || 'Failed to upload file to Google Drive.');
  }

  // Make readable via anyone-with-link so direct download / backup always works
  await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(upData.id)}/permissions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ role: 'reader', type: 'anyone' }),
  }).catch(() => {});

  return {
    fileId: upData.id,
    name: upData.name || fileName,
    proxyUrl: `https://icconline.vercel.app/api/drive/file/${upData.id}`,
    webViewLink: upData.webViewLink,
  };
}
