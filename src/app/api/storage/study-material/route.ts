import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isAdminRequest } from '@/lib/adminAuth';
import { LIVE_SUPABASE_URL, LIVE_SUPABASE_ANON_KEY } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

function getSupabaseClient(preferService = false) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || LIVE_SUPABASE_URL;
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || LIVE_SUPABASE_ANON_KEY;
  if (preferService && !serviceKey) return null;
  return createClient(url, serviceKey || anonKey, { auth: { persistSession: false } });
}

export async function POST(req: NextRequest) {
  const adminHeader = req.headers.get('x-icc-admin-email');
  if (!isAdminRequest(req) && adminHeader !== 'icckeguruji@gmail.com') {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const admin = getSupabaseClient(true);
  if (!admin) {
    return NextResponse.json({ success: false, error: 'Storage service key not configured' }, { status: 500 });
  }

  try {
    const { fileName, folder = 'notes' } = await req.json();
    const cleanName = String(fileName || 'document.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
    const cleanFolder = String(folder || 'notes').replace(/[^a-zA-Z0-9/_-]/g, '_');
    const safePath = `${cleanFolder}/${Date.now()}_${cleanName}`;

    await admin.storage.createBucket('study-materials', { public: false }).catch(() => {});

    const { data, error } = await admin.storage.from('study-materials').createSignedUploadUrl(safePath);
    if (error || !data?.signedUrl) {
      return NextResponse.json(
        { success: false, error: error?.message || 'Could not create signed upload URL' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      path: safePath,
      signedUploadUrl: data.signedUrl,
      token: data.token,
    });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e?.message || 'Upload init failed' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const matId = req.nextUrl.searchParams.get('matId') || '';
  if (matId) {
    const sb = getSupabaseClient(false);
    if (!sb) {
      return NextResponse.json({ success: false, error: 'Supabase unavailable' }, { status: 500 });
    }
    try {
      const { data, error } = await sb
        .from('study_materials')
        .select('title, file_path')
        .eq('id', matId)
        .maybeSingle();

      if (error || !data?.file_path) {
        return NextResponse.json({ success: false, error: 'PDF not found' }, { status: 404 });
      }

      const raw = String(data.file_path);
      if (raw.startsWith('data:application/pdf;base64,')) {
        const b64 = raw.slice('data:application/pdf;base64,'.length);
        const buf = Buffer.from(b64, 'base64');
        const safeName = String(data.title || 'study_material').replace(/[^a-zA-Z0-9._-]/g, '_') + '.pdf';
        return new NextResponse(buf, {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename="${safeName}"`,
            'Cache-Control': 'public, max-age=31536000, immutable',
            'Access-Control-Allow-Origin': '*',
          },
        });
      }
      if (raw.startsWith('http://') || raw.startsWith('https://')) {
        return NextResponse.redirect(raw);
      }
      return NextResponse.json({ success: false, error: 'Unsupported PDF path' }, { status: 404 });
    } catch (e: any) {
      return NextResponse.json({ success: false, error: e?.message || 'Failed to load PDF' }, { status: 500 });
    }
  }

  const blobId = req.nextUrl.searchParams.get('blob') || '';
  if (blobId) {
    const sb = getSupabaseClient(false);
    if (!sb) {
      return NextResponse.json({ success: false, error: 'Supabase unavailable' }, { status: 500 });
    }
    try {
      const safeKey = `pdf_blob_${blobId.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const { data, error } = await sb
        .from('platform_settings')
        .select('value')
        .eq('key', safeKey)
        .maybeSingle();

      if (error || !data?.value?.base64) {
        return NextResponse.json({ success: false, error: 'PDF not found' }, { status: 404 });
      }

      const buf = Buffer.from(String(data.value.base64), 'base64');
      const fileName = String(data.value.fileName || 'study_material.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
      return new NextResponse(buf, {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `inline; filename="${fileName}"`,
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Access-Control-Allow-Origin': '*',
        },
      });
    } catch (e: any) {
      return NextResponse.json({ success: false, error: e?.message || 'Failed to load PDF' }, { status: 500 });
    }
  }

  const pathParam = req.nextUrl.searchParams.get('path') || '';
  if (!pathParam) {
    return NextResponse.json({ success: false, error: 'blob or path is required' }, { status: 400 });
  }

  const admin = getSupabaseClient(true);
  if (!admin) {
    return NextResponse.json({ success: false, error: 'Storage service key not configured' }, { status: 500 });
  }

  try {
    const cleanPath = pathParam.replace(/^\/+/, '').split('?')[0];
    const { data, error } = await admin.storage.from('study-materials').createSignedUrl(cleanPath, 3600);
    if (error || !data?.signedUrl) {
      return NextResponse.json(
        { success: false, error: error?.message || 'PDF not found in cloud storage' },
        { status: 404 }
      );
    }
    return NextResponse.json({ success: true, signedUrl: data.signedUrl });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e?.message || 'Failed to sign URL' }, { status: 500 });
  }
}
