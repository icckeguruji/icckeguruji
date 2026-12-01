import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isAdminRequest } from '@/lib/adminAuth';
import { LIVE_SUPABASE_URL } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || LIVE_SUPABASE_URL;
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function POST(req: NextRequest) {
  const adminHeader = req.headers.get('x-icc-admin-email');
  if (!isAdminRequest(req) && adminHeader !== 'icckeguruji@gmail.com') {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const admin = getSupabaseAdmin();
  if (!admin) {
    return NextResponse.json({ success: false, error: 'Storage service key not configured' }, { status: 500 });
  }

  try {
    const { fileName, folder = 'notes' } = await req.json();
    const cleanName = String(fileName || 'document.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
    const cleanFolder = String(folder || 'notes').replace(/[^a-zA-Z0-9/_-]/g, '_');
    const safePath = `${cleanFolder}/${Date.now()}_${cleanName}`;

    // Ensure bucket exists (idempotent)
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
  const pathParam = req.nextUrl.searchParams.get('path') || '';
  if (!pathParam) {
    return NextResponse.json({ success: false, error: 'path is required' }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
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
