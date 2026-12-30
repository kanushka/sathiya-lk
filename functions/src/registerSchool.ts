// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import {
  CENSUS_NO_RE,
  DEFAULT_TERMS_VERSION,
  DISTRICTS,
  firstYearLabel,
  isDistrict,
  knownSubjectShort,
  missingDefaults,
  padCensusNo,
  paths,
  SCHOOL_TYPES,
  SIGNUP_KEYS,
  similarSchools,
  standardList,
  subjectsForGrades,
  titleCase,
  type MoeLang,
  type MoeSchool,
  starterTemplates,
  type RegisterSchoolRes,
  type SchoolStatus,
  type SchoolType,
  type SignupInput,
  type SignupSource,
  type SubjectInput,
} from '@sathiya/core';
import { logger } from 'firebase-functions/v2';
import { onCall } from 'firebase-functions/v2/https';
import { db } from './lib/admin';
import { mailConfig } from './email/params';
import { sendMail } from './email/send';
import { schoolListed, schoolPendingReview, schoolRegistered, type DuplicateRow, type NewSchoolDetails, type SchoolPendingInput } from './email/templates';
import { callOpts } from './lib/callOptions';
import { assertSchoolRoom, syncClaims } from './lib/claims';
import { directoryFields } from './lib/directory';
import { fail, intList, invalid, isVerified, obj, optStr, requireAuth, str, twoNames } from './lib/guards';
import { legacyCensusKeys } from './lib/census';
import { moeNames, moeSchool } from './lib/moe';
import { clientIp, consumeRateLimits, hashIp, REGISTER_PER_IP_PER_DAY, REGISTER_PER_UID_PER_DAY } from './lib/rateLimit';
import { runTx } from './lib/tx';

const HEX = /^#[0-9A-Fa-f]{6}$/;
const MEDIA = ['si', 'en', 'ta'] as const;
export const CENSUS_INDEX = 'censusIndex';

const censusTaken = (): never => fail('already-exists', 'school-registered', 'This school is already registered');

interface Details {
  nameEn: string;
  nameSi?: string;
  district: string;
  address?: string;
  type: SchoolType;
  grades: number[];
  medium?: MoeLang[];
}

function gradeList(v: unknown): number[] {
  const grades = intList(v, 'grades', 1, 13);
  if (!grades.length) invalid('grades is required');
  return grades;
}

function mediumList(v: unknown): MoeLang[] | undefined {
  if (v === undefined || v === null) return undefined;
  if (!Array.isArray(v) || !v.every((m) => (MEDIA as readonly unknown[]).includes(m))) invalid(`medium must be a list of ${MEDIA.join(', ')}`);
  const out = [...new Set(v as MoeLang[])];
  return out.length ? out : undefined;
}

// The MOE list is the source of truth for a listed census number: client name, address, level, district, grades and medium are ignored.
function listedDetails(moe: MoeSchool, s: Record<string, unknown>): Details {
  return {
    nameEn: moe.name,
    nameSi: optStr(s.nameSi, 'nameSi'),
    district: moe.district ?? district(s.district),
    address: moe.address ? titleCase(moe.address) : undefined,
    type: 'government',
    grades: moe.grades.length ? moe.grades : gradeList(s.grades),
    medium: moe.media.length ? moe.media : undefined,
  };
}

function unlistedDetails(s: Record<string, unknown>, censusNo: string | undefined): Details {
  const { en: nameEn, si: nameSi } = twoNames(s.nameEn, s.nameSi, 'nameEn', 'nameSi');
  const type = s.type as SchoolType;
  if (!SCHOOL_TYPES.includes(type)) invalid(`type must be one of ${SCHOOL_TYPES.join(', ')}`);
  if (type === 'government' && !censusNo) invalid('censusNo is required for a government school');
  return {
    nameEn,
    nameSi,
    district: district(s.district),
    address: optStr(s.address, 'address', 200),
    type,
    grades: gradeList(s.grades),
    medium: mediumList(s.medium),
  };
}

const SIGNUP_MAX = 100;

// Attribution only: anything malformed is dropped rather than failing the registration.
function signupSource(v: unknown, at: number): SignupSource | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const raw = v as Record<string, unknown>;
  const out: SignupInput = {};
  for (const key of SIGNUP_KEYS) {
    const s = typeof raw[key] === 'string' ? (raw[key] as string).trim().slice(0, SIGNUP_MAX) : '';
    if (s) out[key] = s;
  }
  return Object.keys(out).length ? { ...out, at } : undefined;
}

// Bad entries are skipped: a mistake in the platform list must not block registration.
async function platformSubjects(): Promise<SubjectInput[] | undefined> {
  const list: unknown = (await db.doc(paths.platform.defaultSubjects).get()).get('subjects');
  if (!Array.isArray(list)) return undefined;
  const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim();
  return list.flatMap((item: unknown) => {
    const { nameEn, nameSi, short, color } = (item ?? {}) as Record<string, unknown>;
    if (!text(nameEn) || !text(short) || !text(color)) return [];
    return [{ nameEn: nameEn.trim(), ...(text(nameSi) ? { nameSi: nameSi.trim() } : {}), short: short.trim(), color }];
  });
}

async function assertCurrentTerms(accepted: unknown): Promise<void> {
  if (typeof accepted !== 'string' || !accepted.trim()) return;
  const configured = (await db.doc(paths.platform.config).get()).get('currentTermsVersion');
  const current = typeof configured === 'string' && configured ? configured : DEFAULT_TERMS_VERSION;
  if (accepted.trim() !== current) fail('failed-precondition', 'terms-changed', 'The terms have changed; review and accept the current terms');
}

function district(v: unknown): string {
  if (!isDistrict(v)) invalid(`district must be one of ${DISTRICTS.join(', ')}`);
  return v as string;
}

const SAME_DISTRICT_MAX = 10;

async function possibleDuplicates(sid: string, name: string, district: string, city: string): Promise<Pick<SchoolPendingInput, 'similarRegistered' | 'similarMoe' | 'sameDistrict'>> {
  const snap = await db.doc(paths.school(sid)).parent.select('nameEn', 'nameSi', 'district', 'city', 'status').get();
  const registered: DuplicateRow[] = snap.docs
    .filter((d) => d.id !== sid)
    .map((d) => ({
      id: d.id,
      name: (d.get('nameEn') as string | undefined) || (d.get('nameSi') as string | undefined) || d.id,
      district: d.get('district') as string | undefined,
      city: d.get('city') as string | undefined,
      status: d.get('status') as string | undefined,
    }));
  const byId = new Map(registered.map((r) => [r.id, r]));
  const norm = (v: string | undefined) => v?.trim().toLowerCase();
  const key = norm(district);
  const town = norm(city);
  return {
    similarRegistered: similarSchools(name, registered, 5).map((m) => byId.get(m.id)!),
    similarMoe: similarSchools(name, moeNames(), 5).map((m) => ({ id: m.id, name: m.name, district: moeSchool(m.id)?.district })),
    sameDistrict: registered
      .filter((r) => norm(r.district) === key)
      .sort((a, b) => Number(norm(b.city) === town) - Number(norm(a.city) === town))
      .slice(0, SAME_DISTRICT_MAX),
  };
}

export const registerSchool = onCall(callOpts, async (req): Promise<RegisterSchoolRes> => {
  const { uid, token } = requireAuth(req);
  if (!isVerified(token)) fail('permission-denied', 'email-unverified', 'Verify your email address first');
  await assertCurrentTerms((req.data as { acceptedTermsVersion?: unknown } | null)?.acceptedTermsVersion);
  await consumeRateLimits([
    { scope: 'register-uid', id: uid, max: REGISTER_PER_UID_PER_DAY },
    { scope: 'register-ip', id: hashIp(clientIp(req)), max: REGISTER_PER_IP_PER_DAY },
  ]);

  const data = obj(req.data, 'request');
  const s = obj(data.school, 'school');
  const termsVersion = str(data.acceptedTermsVersion, 'acceptedTermsVersion', 40);
  const adminName = str(data.adminName, 'adminName');
  const staffPrefix = str(s.staffPrefix, 'staffPrefix', 5);
  if (!/^[A-Z]{2,5}$/.test(staffPrefix)) invalid('staffPrefix must be 2–5 capital letters');
  const colors = obj(s.colors, 'colors');
  const primary = str(colors.primary, 'colors.primary', 7);
  const second = str(colors.second, 'colors.second', 7);
  if (!HEX.test(primary) || !HEX.test(second)) invalid('colors must be #RRGGBB');
  const city = str(s.city, 'city', 80);
  const phone = optStr(s.phone, 'phone', 30);
  const rawCensus = optStr(s.censusNo, 'censusNo', 10);
  if (rawCensus !== undefined && !CENSUS_NO_RE.test(rawCensus)) invalid('censusNo must be 4–6 digits');
  const censusNo = rawCensus === undefined ? undefined : padCensusNo(rawCensus);
  const moe = censusNo ? moeSchool(censusNo) : undefined;
  const details = moe ? listedDetails(moe, s) : unlistedDetails(s, censusNo);
  const { nameEn, nameSi, district, address, type, grades, medium } = details;

  const status: SchoolStatus = moe ? 'active' : 'pending';
  const now = Date.now();
  const signup = signupSource(data.signup, now);
  const schoolRef = db.doc(paths.school('_')).parent.doc();
  const sid = schoolRef.id;
  const subjects = missingDefaults([], subjectsForGrades(standardList(await platformSubjects()), grades)).map((data) => ({
    ref: db.collection(paths.subjects(sid)).doc(),
    data,
  }));
  const templates = starterTemplates(grades, subjects.find((s) => knownSubjectShort(s.data.nameEn) === 'HPE')?.ref.id);

  const yearRef = db.collection(paths.years(sid)).doc();

  const censusRef = censusNo ? db.collection(CENSUS_INDEX).doc(censusNo) : undefined;
  const legacyRefs = censusNo ? legacyCensusKeys(censusNo).map((k) => db.collection(CENSUS_INDEX).doc(k)) : [];

  await assertSchoolRoom(uid, sid);
  try {
    await runTx(async (tx) => {
      if (censusRef && (await tx.getAll(censusRef, ...legacyRefs)).some((d) => d.exists)) censusTaken();
      tx.create(schoolRef, {
        nameEn,
        nameSi,
        district,
        city,
        address,
        phone,
        type,
        censusNo,
        grades,
        medium,
        staffPrefix,
        colors: { primary, second },
        status,
        review: { moeMatched: !!moe },
        termsVersion,
        acceptedTerms: { version: termsVersion, at: now, uid },
        activeYearId: yearRef.id,
        createdAt: now,
        ...(signup ? { signup } : {}),
      });
      if (status === 'active') tx.create(db.doc(paths.directory(sid)), directoryFields({ nameEn, nameSi, district, city, type, status }));
      tx.create(db.doc(`${paths.members(sid)}/${uid}`), { uid, role: 'admin', email: token.email?.toLowerCase(), name: adminName });
      for (const t of templates) tx.create(db.collection(paths.templates(sid)).doc(), t);
      for (const s of subjects) tx.create(s.ref, s.data);
      tx.create(yearRef, { label: firstYearLabel(new Date(now)), status: 'draft' });
      if (censusRef) tx.create(censusRef, { schoolId: sid });
    });
  } catch (e) {
    // A lost race on the census reservation surfaces as ALREADY_EXISTS from commit (school/member/template/subject ids are fresh).
    if ((e as { code?: unknown }).code === 6 && censusRef) censusTaken();
    throw e;
  }
  // The school is already committed, so a throw would only invite a retry that registers a second school.
  // claimInvites re-syncs claims on the next sign-in.
  await syncClaims(uid).catch((e) => logger.error('registerSchool: claims sync failed', { sid, e }));
  await sendMail('schoolRegistered', async () => {
    const { appUrl, webUrl } = mailConfig();
    const to = token.email?.toLowerCase();
    if (!to) return undefined;
    const school = { nameEn, nameSi, colors: { primary } };
    return { to: [to], message: schoolRegistered({ adminName, school, loginUrl: `${appUrl}/login`, webUrl, pending: status === 'pending' }) };
  });
  await sendMail(moe ? 'schoolListed' : 'schoolPendingReview', async () => {
    const { appUrl, webUrl, superEmails } = mailConfig();
    if (!superEmails.length) return undefined;
    const school: NewSchoolDetails = {
      schoolId: sid,
      ...details,
      city,
      censusNo,
      registrant: { name: adminName, email: token.email?.toLowerCase() },
    };
    const schoolUrl = `${appUrl}/super/schools/${sid}`;
    const message = moe
      ? schoolListed({ school, schoolUrl, webUrl })
      : schoolPendingReview({ school, schoolUrl, webUrl, ...(await possibleDuplicates(sid, nameEn || nameSi || '', district, city)) });
    return { to: superEmails, message };
  });
  return { schoolId: sid };
});
