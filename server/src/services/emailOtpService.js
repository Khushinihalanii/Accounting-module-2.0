import crypto from 'node:crypto';
import EmailOtp from '../models/EmailOtp.js';
import Company from '../models/Company.js';
import { env } from '../config/env.js';
import { sendEmail } from './emailService.js';
import { validateStrictEmailFormat } from './companyValidationService.js';

export const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
export const OTP_MAX_ATTEMPTS = 5;
export const VERIFICATION_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes

async function hashOtp(otp, salt) {
  const derived = await new Promise((resolve, reject) => {
    crypto.scrypt(String(otp), String(salt), 32, (err, buf) => {
      if (err) return reject(err);
      resolve(buf);
    });
  });
  return derived.toString('hex');
}

function getOtpHmacKey() {
  if (env.otpTokenSecret) return env.otpTokenSecret;
  if (env.jwtSecret) {
    return crypto.createHmac('sha256', env.jwtSecret).update('fids-email-otp-purpose-key').digest('hex');
  }
  throw new Error('OTP_TOKEN_SECRET or JWT_SECRET must be configured for email OTP verification.');
}

function hashVerificationToken(rawToken) {
  return crypto
    .createHmac('sha256', getOtpHmacKey())
    .update(String(rawToken))
    .digest('hex');
}

function timingSafeHexCompare(hexA, hexB) {
  if (!hexA || !hexB || hexA.length !== hexB.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(hexA, 'hex'), Buffer.from(hexB, 'hex'));
  } catch {
    return false;
  }
}

function createOtpError(message, code, statusCode = 400, extra = null) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  if (extra) err.extra = extra;
  return err;
}

/**
 * Generates, hashes, stores, and emails a 6-digit OTP for Company Creation email verification.
 */
export async function sendCompanyEmailOtp({ email, requestedBy, sendMailFn } = {}) {
  const emailCheck = validateStrictEmailFormat(email);
  if (!emailCheck.valid) {
    throw createOtpError(emailCheck.message, 'INVALID_EMAIL', 400);
  }
  const normalizedEmail = emailCheck.normalized;

  const existingCompany = await Company.findOne({ email: normalizedEmail }).select('_id name').lean();
  if (existingCompany) {
    throw createOtpError(
      'This email address is already registered with another company.',
      'DUPLICATE_COMPANY_EMAIL',
      409
    );
  }

  const now = new Date();
  const latest = await EmailOtp.findOne({
    email: normalizedEmail,
    requestedBy,
    purpose: 'company_creation',
    consumedAt: null,
  })
    .sort({ createdAt: -1 })
    .lean();

  if (latest && latest.resendAvailableAt && new Date(latest.resendAvailableAt) > now) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((new Date(latest.resendAvailableAt).getTime() - now.getTime()) / 1000)
    );
    throw createOtpError(
      `Please wait ${retryAfterSeconds} seconds before requesting another OTP.`,
      'OTP_COOLDOWN',
      429,
      { retryAfterSeconds }
    );
  }

  // Invalidate any prior unconsumed OTPs for this actor + email so old codes cannot be reused
  await EmailOtp.updateMany(
    {
      email: normalizedEmail,
      requestedBy,
      purpose: 'company_creation',
      consumedAt: null,
    },
    {
      $set: {
        otpHash: '',
        otpSalt: '',
        verificationTokenHash: '',
        verified: false,
        expiresAt: now,
      },
    }
  );

  const otpCode = String(crypto.randomInt(100000, 1000000));
  const otpSalt = crypto.randomBytes(16).toString('hex');
  const otpHash = await hashOtp(otpCode, otpSalt);
  const expiresAt = new Date(now.getTime() + OTP_TTL_MS);
  const resendAvailableAt = new Date(now.getTime() + OTP_RESEND_COOLDOWN_MS);

  const record = await EmailOtp.create({
    email: normalizedEmail,
    purpose: 'company_creation',
    requestedBy,
    otpSalt,
    otpHash,
    expiresAt,
    resendAvailableAt,
    attempts: 0,
    maxAttempts: OTP_MAX_ATTEMPTS,
    verified: false,
    cleanupAt: new Date(now.getTime() + 2 * 60 * 60 * 1000),
  });

  try {
    const mailer = typeof sendMailFn === 'function' ? sendMailFn : sendEmail;
    await mailer({
      to: normalizedEmail,
      subject: 'FIDS ERP — Company Email Verification OTP',
      text: `Your FIDS ERP company email verification code is ${otpCode}. This OTP is valid for 5 minutes and can only be used once. If you did not initiate this request, please ignore this email.`,
      html: `
        <div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:8px;background:#ffffff;">
          <h2 style="margin:0 0 12px;color:#1e3a8a;font-size:18px;">FIDS Accounting ERP — Email Verification</h2>
          <p style="margin:0 0 16px;color:#334155;font-size:14px;line-height:1.5;">
            Use the 6-digit One-Time Password (OTP) below to verify <strong>${normalizedEmail}</strong> for new company creation:
          </p>
          <div style="text-align:center;margin:20px 0;padding:14px;background:#eff6ff;border:1px dashed #2563eb;border-radius:6px;font-size:28px;font-weight:700;letter-spacing:6px;color:#1d4ed8;">
            ${otpCode}
          </div>
          <p style="margin:0;color:#64748b;font-size:12px;">
            This verification code expires in <strong>5 minutes</strong> and is restricted to a single verification.
          </p>
        </div>
      `,
    });
  } catch (mailErr) {
    // Roll back unsent OTP record so the user isn't locked behind a cooldown
    await EmailOtp.deleteOne({ _id: record._id }).catch(() => {});
    throw mailErr;
  }

  return {
    email: normalizedEmail,
    expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    resendCooldownSeconds: Math.floor(OTP_RESEND_COOLDOWN_MS / 1000),
    sentAt: now.toISOString(),
  };
}

/**
 * Verifies a 6-digit OTP and returns a single-use verification token bound to the exact email.
 */
export async function verifyCompanyEmailOtp({ email, otp, requestedBy } = {}) {
  const emailCheck = validateStrictEmailFormat(email);
  if (!emailCheck.valid) {
    throw createOtpError(emailCheck.message, 'INVALID_EMAIL', 400);
  }
  const normalizedEmail = emailCheck.normalized;

  const cleanOtp = String(otp ?? '').trim();
  if (!/^\d{6}$/.test(cleanOtp)) {
    throw createOtpError('OTP must be exactly 6 numeric digits.', 'INVALID_OTP_FORMAT', 400);
  }

  const record = await EmailOtp.findOne({
    email: normalizedEmail,
    requestedBy,
    purpose: 'company_creation',
    consumedAt: null,
  }).sort({ createdAt: -1 });

  if (!record || (!record.otpHash && !record.verified)) {
    throw createOtpError(
      'No active OTP found for this email address. Please request a new OTP.',
      'OTP_NOT_FOUND',
      400
    );
  }

  if (record.verified || !record.otpHash) {
    throw createOtpError(
      'This OTP has already been used or invalidated. Please request a new OTP if needed.',
      'OTP_ALREADY_USED',
      400
    );
  }

  const now = new Date();
  if (record.expiresAt <= now) {
    record.otpHash = '';
    record.otpSalt = '';
    await record.save();
    throw createOtpError('OTP has expired (valid for 5 minutes). Please request a new OTP.', 'OTP_EXPIRED', 400);
  }

  if (record.attempts >= record.maxAttempts) {
    record.otpHash = '';
    record.otpSalt = '';
    await record.save();
    throw createOtpError(
      'Maximum incorrect OTP attempts exceeded. Please request a new OTP.',
      'OTP_MAX_ATTEMPTS_EXCEEDED',
      429
    );
  }

  // Atomically reserve one verification attempt BEFORE hashing/comparing so concurrent requests cannot race past maxAttempts
  const reservedRecord = await EmailOtp.findOneAndUpdate(
    {
      _id: record._id,
      verified: false,
      consumedAt: null,
      otpHash: { $ne: '' },
      expiresAt: { $gt: now },
      attempts: { $lt: record.maxAttempts },
    },
    { $inc: { attempts: 1 } },
    { new: true }
  );

  if (!reservedRecord) {
    await EmailOtp.updateOne(
      { _id: record._id, attempts: { $gte: record.maxAttempts } },
      { $set: { otpHash: '', otpSalt: '' } }
    );
    throw createOtpError(
      'Maximum incorrect OTP attempts exceeded or OTP expired. Please request a new OTP.',
      'OTP_MAX_ATTEMPTS_EXCEEDED',
      429
    );
  }

  const computedHash = await hashOtp(cleanOtp, reservedRecord.otpSalt);
  if (!timingSafeHexCompare(computedHash, reservedRecord.otpHash)) {
    const remaining = Math.max(0, reservedRecord.maxAttempts - reservedRecord.attempts);
    if (remaining === 0) {
      await EmailOtp.updateOne(
        { _id: reservedRecord._id },
        { $set: { otpHash: '', otpSalt: '' } }
      );
      throw createOtpError(
        'Maximum incorrect OTP attempts exceeded. Please request a new OTP.',
        'OTP_MAX_ATTEMPTS_EXCEEDED',
        429,
        { remainingAttempts: 0 }
      );
    }
    throw createOtpError(
      `Incorrect OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      'INVALID_OTP',
      400,
      { remainingAttempts: remaining }
    );
  }

  const rawVerificationToken = crypto.randomBytes(32).toString('hex');
  const verificationTokenHash = hashVerificationToken(rawVerificationToken);

  reservedRecord.verified = true;
  reservedRecord.verifiedAt = now;
  reservedRecord.otpHash = ''; // Burn OTP hash immediately so OTP cannot be re-submitted
  reservedRecord.otpSalt = '';
  reservedRecord.verificationTokenHash = verificationTokenHash;
  reservedRecord.verificationTokenExpiresAt = new Date(now.getTime() + VERIFICATION_TOKEN_TTL_MS);
  await reservedRecord.save();

  return {
    verified: true,
    email: normalizedEmail,
    verificationToken: rawVerificationToken,
    expiresInSeconds: Math.floor(VERIFICATION_TOKEN_TTL_MS / 1000),
  };
}

/**
 * Verifies without consuming yet (so unrelated field errors do not waste a valid verification).
 */
export async function validateEmailVerificationToken({ email, verificationToken, requestedBy }) {
  const emailCheck = validateStrictEmailFormat(email);
  if (!emailCheck.valid) {
    throw createOtpError(emailCheck.message, 'INVALID_EMAIL', 400);
  }
  const normalizedEmail = emailCheck.normalized;

  const rawToken = String(verificationToken || '').trim();
  if (!rawToken) {
    throw createOtpError(
      'Company email must be verified with OTP before creating the company.',
      'EMAIL_NOT_VERIFIED',
      400
    );
  }

  const tokenHash = hashVerificationToken(rawToken);
  const record = await EmailOtp.findOne({
    email: normalizedEmail,
    requestedBy,
    purpose: 'company_creation',
    verified: true,
    verificationTokenHash: tokenHash,
    consumedAt: null,
  });

  if (!record) {
    throw createOtpError(
      'Email verification is invalid, expired, already used, or does not match the entered email address.',
      'EMAIL_NOT_VERIFIED',
      400
    );
  }

  if (record.verificationTokenExpiresAt && record.verificationTokenExpiresAt <= new Date()) {
    throw createOtpError(
      'Email verification session has expired. Please re-verify your email address.',
      'EMAIL_VERIFICATION_EXPIRED',
      400
    );
  }

  return {
    recordId: record._id,
    verificationTokenHash: tokenHash,
    email: normalizedEmail,
  };
}

/**
 * Atomically marks a verified OTP token as consumed once Company Creation proceeds to DB save.
 */
export async function consumeEmailVerificationToken({ recordId, verificationTokenHash }) {
  const consumed = await EmailOtp.findOneAndUpdate(
    {
      _id: recordId,
      verificationTokenHash,
      verified: true,
      consumedAt: null,
    },
    {
      $set: {
        consumedAt: new Date(),
        verificationTokenHash: '',
      },
    },
    { new: true }
  );

  if (!consumed) {
    throw createOtpError(
      'Email verification token has already been used. Please verify email again.',
      'OTP_ALREADY_USED',
      400
    );
  }

  return consumed;
}
