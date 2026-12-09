import { NextRequest, NextResponse } from 'next/server';
import { createHash, randomInt } from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { LIVE_SUPABASE_URL, LIVE_SUPABASE_ANON_KEY } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const revalidate = 0;

/**
 * IDEAL COACHING CENTRE — HARDENED OTP ENGINE
 * Cryptographic 6-digit OTP generation, brute-force lockout, and send cooldown.
 */

interface OtpRecord {
  email: string;
  otp: string;
  expiresAt: number;
  lastSentAt: number;
  attempts: number;
  verified: boolean;
  type: string;
}

const otpCache = new Map<string, OtpRecord>();

function otpRowId(email: string): string {
  const hex = createHash('sha256').update(`icc_otp_${email}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-b${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

async function getOtpRecord(sb: any, email: string): Promise<OtpRecord | null> {
  const mem = otpCache.get(email);
  if (mem) return mem;
  try {
    const { data } = await sb.from('notifications').select('message').eq('id', otpRowId(email)).maybeSingle();
    if (data?.message) {
      const parsed = JSON.parse(data.message) as OtpRecord;
      otpCache.set(email, parsed);
      return parsed;
    }
  } catch {}
  return null;
}

async function saveOtpRecord(sb: any, email: string, rec: OtpRecord): Promise<void> {
  otpCache.set(email, rec);
  try {
    await sb.from('notifications').upsert(
      {
        id: otpRowId(email),
        user_id: null,
        title: '__otp_record__',
        message: JSON.stringify(rec),
        type: '__otp_record__',
        target_board: '__SYSTEM__',
        target_class: '__SYSTEM__',
        is_read: true,
      },
      { onConflict: 'id' }
    );
  } catch {}
}

async function deleteOtpRecord(sb: any, email: string): Promise<void> {
  otpCache.delete(email);
  try {
    await sb.from('notifications').delete().eq('id', otpRowId(email));
  } catch {}
}

function cleanupExpired() {
  const now = Date.now();
  otpCache.forEach((record, key) => {
    if (record.expiresAt < now) {
      otpCache.delete(key);
    }
  });
}

export async function POST(req: NextRequest) {
  try {
    cleanupExpired();
    const body = await req.json();
    const { action, email, identifier, otp, newPassword, type = 'password_reset' } = body;

    // Resolve target email
    let targetEmail = (email || '').trim().toLowerCase();
    let matchedProfile: any = null;
    const sb = createClient(LIVE_SUPABASE_URL, LIVE_SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
      global: {
        fetch: (input: RequestInfo | URL, init?: RequestInit) =>
          fetch(input, { ...init, cache: 'no-store' }),
      },
    });

    if (!targetEmail && identifier) {
      const cleanId = String(identifier).trim().toLowerCase();
      const digits = cleanId.replace(/\D/g, '').slice(-10);
      if (digits === '9771350910' || cleanId === 'admin' || cleanId === 'badesir' || cleanId === 'bade sir') {
        targetEmail = 'icckeguruji@gmail.com';
      } else if (cleanId.includes('@')) {
        targetEmail = cleanId;
      } else {
        try {
          const { data: prof } = await sb
            .from('profiles')
            .select('*')
            .or(`mobile_number.eq.${digits || cleanId},username.eq.${cleanId}`)
            .limit(1)
            .maybeSingle();
          if (prof?.email) {
            targetEmail = String(prof.email).trim().toLowerCase();
            matchedProfile = prof;
          }
        } catch {}
      }
    }

    if (targetEmail && targetEmail.includes('@') && !matchedProfile) {
      try {
        const { data: prof } = await sb
          .from('profiles')
          .select('*')
          .ilike('email', targetEmail)
          .limit(1)
          .maybeSingle();
        if (prof) matchedProfile = prof;
      } catch {}
    }

    if (!targetEmail || !targetEmail.includes('@')) {
      return NextResponse.json(
        { success: false, error: 'कृपया वैध ईमेल पता या पंजीकृत मोबाइल नंबर/यूज़रनेम दर्ज करें।' },
        { status: 400 }
      );
    }

    // 1. ACTION: SEND OTP
    if (action === 'send') {
      const existing = await getOtpRecord(sb, targetEmail);
      if (existing && Date.now() - existing.lastSentAt < 30_000) {
        return NextResponse.json(
          { success: false, error: 'कृपया नया ओटीपी भेजने से पहले 30 सेकंड प्रतीक्षा करें।' },
          { status: 429 }
        );
      }

      // Generate cryptographically secure 6-digit OTP
      const generatedOtp = randomInt(100000, 1000000).toString();
      const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes validity

      await saveOtpRecord(sb, targetEmail, {
        email: targetEmail,
        otp: generatedOtp,
        expiresAt,
        lastSentAt: Date.now(),
        attempts: 0,
        verified: false,
        type,
      });

      // Prepare branded email payload
      const subject =
        type === 'password_reset'
          ? `[ICC] ${generatedOtp} पासवर्ड रीसेट ओटीपी (Password Reset OTP)`
          : `[ICC] ${generatedOtp} सत्यापन कोड (Verification Code)`;

      const htmlBody = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 540px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 16px; background: #ffffff;">
          <div style="text-align: center; border-bottom: 2px solid #2563eb; padding-bottom: 16px; margin-bottom: 20px;">
            <h1 style="color: #1e3a8a; margin: 0; font-size: 20px; font-weight: 800; letter-spacing: -0.5px;">IDEAL COACHING CENTRE</h1>
            <p style="color: #b45309; font-weight: 700; margin: 4px 0 0 0; font-size: 12px; text-transform: uppercase;">Director: BADE SIR • Mahagama, Godda</p>
          </div>
          
          <div style="color: #1e293b; font-size: 14px; line-height: 1.6;">
            <p style="margin-top: 0;">प्रिय उपयोक्ता / डायरेक्टर सर,</p>
            <p>आपके <strong>IDEAL COACHING CENTRE</strong> पोर्टल पासवर्ड रीसेट के लिए 6-अंकों का वन-टाइम पासवर्ड (OTP) नीचे दिया गया है:</p>
            
            <div style="margin: 24px 0; text-align: center;">
              <span style="display: inline-block; font-size: 32px; font-weight: 900; letter-spacing: 6px; color: #1d4ed8; background: #eff6ff; padding: 14px 28px; border-radius: 12px; border: 2px dashed #93c5fd;">
                ${generatedOtp}
              </span>
              <p style="color: #64748b; font-size: 12px; margin-top: 8px;">यह ओटीपी अगले 10 मिनट के लिए मान्य है।</p>
            </div>
            
            <p style="color: #64748b; font-size: 12px; line-height: 1.5; background: #f8fafc; padding: 12px; border-radius: 8px;">
              ⚠️ सुरक्षा सूचना: यदि आपने यह अनुरोध नहीं किया है, तो कृपया इस ईमेल को अनदेखा करें अथवा तुरंत हेल्पलाइन <strong>+91 9771350910</strong> पर संपर्क करें।
            </p>
          </div>
          
          <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #e2e8f0; text-align: center; color: #94a3b8; font-size: 11px;">
            <p style="margin: 0;">IDEAL COACHING CENTRE • Sarotiya, Mahagama, Godda (JH) 814165</p>
            <p style="margin: 4px 0 0 0;">Official Director Portal & Student LMS System</p>
          </div>
        </div>
      `;

      // Dispatch to internal email dispatcher
      let emailDelivered = false;
      try {
        const protocol = req.nextUrl.protocol || 'http:';
        const host = req.headers.get('host') || 'localhost:3000';
        const emailSendUrl = `${protocol}//${host}/api/email/send`;

        const res = await fetch(emailSendUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: targetEmail,
            subject,
            htmlBody,
            body: `आपका पासवर्ड रीसेट ओटीपी: ${generatedOtp} (मान्य 10 मिनट)`,
            type: 'otp',
          }),
        });

        const resJson = await res.json().catch(() => ({}));
        if (resJson.success) {
          emailDelivered = true;
        }
      } catch (sendErr) {
        console.warn('Failed to dispatch via /api/email/send:', sendErr);
      }

      console.log(`[ICC OTP DISPATCH] Target: ${targetEmail} | OTP: ${generatedOtp} | Delivered: ${emailDelivered}`);

      return NextResponse.json({
        success: true,
        message: `ओटीपी सफलतापूर्वक भेजा गया: ${targetEmail}`,
        email: targetEmail,
        delivered: emailDelivered,
        expiresInSeconds: 600,
      });
    }

    // 2. ACTION: VERIFY OTP
    if (action === 'verify') {
      const record = await getOtpRecord(sb, targetEmail);
      if (!record) {
        return NextResponse.json(
          { success: false, error: 'ओटीपी एक्सपायर हो चुका है या अमान्य है। कृपया नया ओटीपी भेजें।' },
          { status: 400 }
        );
      }

      if (Date.now() > record.expiresAt) {
        await deleteOtpRecord(sb, targetEmail);
        return NextResponse.json(
          { success: false, error: 'ओटीपी की समय सीमा समाप्त (Expired) हो चुकी है। कृपया नया ओटीपी प्राप्त करें।' },
          { status: 400 }
        );
      }

      if (record.attempts >= 5) {
        await deleteOtpRecord(sb, targetEmail);
        return NextResponse.json(
          { success: false, error: 'बहुत अधिक गलत प्रयास। सुरक्षा के लिए ओटीपी रद्द कर दिया गया है, कृपया नया ओटीपी भेजें।' },
          { status: 429 }
        );
      }

      const inputOtp = String(otp || '').trim();
      if (record.otp !== inputOtp) {
        record.attempts += 1;
        await saveOtpRecord(sb, targetEmail, record);
        return NextResponse.json(
          { success: false, error: 'गलत ओटीपी (Incorrect OTP)। कृपया सही 6-अंकों का कोड दर्ज करें।' },
          { status: 400 }
        );
      }

      record.verified = true;
      await saveOtpRecord(sb, targetEmail, record);
      return NextResponse.json({
        success: true,
        message: 'ओटीपी सफलतापूर्वक सत्यापित हुआ।',
        email: targetEmail,
        profile: matchedProfile,
      });
    }

    // 3. ACTION: RESET PASSWORD
    if (action === 'reset_password') {
      const record = await getOtpRecord(sb, targetEmail);
      const inputOtp = String(otp || '').trim();

      if (!record || Date.now() > record.expiresAt) {
        await deleteOtpRecord(sb, targetEmail);
        return NextResponse.json(
          { success: false, error: 'अमान्य अथवा समाप्त ओटीपी। कृपया नया ओटीपी प्राप्त करें।' },
          { status: 400 }
        );
      }

      if (record.attempts >= 5) {
        await deleteOtpRecord(sb, targetEmail);
        return NextResponse.json(
          { success: false, error: 'बहुत अधिक गलत प्रयास। कृपया नया ओटीपी प्राप्त करें।' },
          { status: 429 }
        );
      }

      if (record.otp !== inputOtp) {
        record.attempts += 1;
        await saveOtpRecord(sb, targetEmail, record);
        return NextResponse.json(
          { success: false, error: 'गलत ओटीपी (Incorrect OTP)। कृपया सही 6-अंकों का कोड दर्ज करें।' },
          { status: 400 }
        );
      }

      const trimmedNewPw = String(newPassword || '').trim();
      if (!trimmedNewPw || trimmedNewPw.length < 6) {
        return NextResponse.json(
          { success: false, error: 'नया पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।' },
          { status: 400 }
        );
      }

      if (matchedProfile?.id) {
        const hex = createHash('sha256').update(`icc_pwd_${matchedProfile.id}`).digest('hex');
        const credId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
        const pwdHash = createHash('sha256').update(`${matchedProfile.id}:${trimmedNewPw}`).digest('hex');
        await sb.from('notifications').upsert(
          {
            id: credId,
            user_id: null,
            title: '__student_pwd__',
            message: JSON.stringify({ studentId: matchedProfile.id, pwdHash, updated_at: new Date().toISOString() }),
            type: '__student_pwd__',
            target_board: '__SYSTEM__',
            target_class: '__SYSTEM__',
            is_read: true,
          },
          { onConflict: 'id' }
        );
      }

      // Cleanup OTP
      await deleteOtpRecord(sb, targetEmail);

      return NextResponse.json({
        success: true,
        message: 'पासवर्ड सफलतापूर्वक बदल दिया गया है! अब आप लॉगिन कर सकते हैं।',
        email: targetEmail,
      });
    }

    return NextResponse.json({ success: false, error: 'अमान्य कार्रवाई (Invalid action)' }, { status: 400 });
  } catch (err: any) {
    console.error('OTP Route Exception:', err);
    return NextResponse.json({ success: false, error: err?.message || 'Server error' }, { status: 500 });
  }
}
