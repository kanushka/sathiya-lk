// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import type { ClassHandover, HandoverSummary } from './handover';
import type { StaffIdMove } from './staffIds';
import type { ClassTeacherChange, ClassTeacherSummary } from './classTeacher';
import type { ClassTemplateSummary } from './classTemplate';
import type { MoeSchool } from './moe';
import type { ImportRow, SubjectColumn, TeacherColumn } from './importSheet';
import type { EntryMove } from './move';
import type { TemplatePatch } from './templateValidate';
import type { SetupUses } from './usage';
import type { AuthEmailKind, EntryDraft, Lang, Leave, Relief, ReportReason, School, SignupInput, Teacher, TeacherTitle } from './types';

export const callables = {
  registerSchool: 'registerSchool',
  createTeacher: 'createTeacher',
  importSetup: 'importSetup',
  inviteAdmin: 'inviteAdmin',
  cancelInvite: 'cancelInvite',
  removeAdmin: 'removeAdmin',
  claimInvites: 'claimInvites',
  saveEntry: 'saveEntry',
  moveEntries: 'moveEntries',
  deleteEntry: 'deleteEntry',
  publishYear: 'publishYear',
  setSchoolStatus: 'setSchoolStatus',
  deleteSetupItem: 'deleteSetupItem',
  reportSchool: 'reportSchool',
  sendAuthEmail: 'sendAuthEmail',
  releaseCensusNo: 'releaseCensusNo',
  checkCensusNo: 'checkCensusNo',
  recordSignIn: 'recordSignIn',
  setJoinLink: 'setJoinLink',
  joinSchool: 'joinSchool',
  decideJoinRequest: 'decideJoinRequest',
  createTeacherLink: 'createTeacherLink',
  cancelTeacherLink: 'cancelTeacherLink',
  unlinkTeacher: 'unlinkTeacher',
  saveTemplate: 'saveTemplate',
  setClassTeachers: 'setClassTeachers',
  setClassTemplate: 'setClassTemplate',
  transferTeacher: 'transferTeacher',
  moveStaffIdsUp: 'moveStaffIdsUp',
  saveReliefDay: 'saveReliefDay',
  lookupCensus: 'lookupCensus',
  reviewSchool: 'reviewSchool',
  removeRegistration: 'removeRegistration',
  requestNameChange: 'requestNameChange',
  decideNameChange: 'decideNameChange',
  applyAutoFill: 'applyAutoFill',
  setMyPhone: 'setMyPhone',
  myReliefCount: 'myReliefCount',
} as const;

// Terms version assumed when platform/config has none.
export const DEFAULT_TERMS_VERSION = '1';

export interface RegisterSchoolReq { school: Omit<School, 'id' | 'status' | 'createdAt' | 'activeYearId' | 'signup'>; adminName: string; acceptedTermsVersion: string; signup?: SignupInput }
export interface RegisterSchoolRes { schoolId: string }
export interface CreateTeacherReq { schoolId: string; teacher: Omit<Teacher, 'id' | 'uid' | 'lastLoginAt'> }
export interface CreateTeacherRes { teacherId: string }
export interface ImportSetupReq { schoolId: string; subjectsVersion: string; subjects: ImportRow<SubjectColumn>[]; teachers: ImportRow<TeacherColumn>[] }
export interface ImportSetupRes { subjectIds: string[]; teachers: { teacherId: string; staffId: string; name: string; nameSi?: string; title?: TeacherTitle }[]; notCreated: string[] }
export interface InviteAdminReq { schoolId: string; email: string; teacherId?: string }
export interface InviteAdminRes { ok: true }
export const ADMIN_INVITE_TTL_MS = 7 * 86_400_000;
export interface CancelInviteReq { schoolId: string; email: string }
export interface CancelInviteRes { ok: true }
export interface RemoveAdminReq { schoolId: string; uid: string }
export interface RemoveAdminRes { role: 'teacher' | null }
export type ClaimInvitesReq = Record<string, never>;
export interface ClaimInvitesRes { schoolIds: string[] }
export type RecordSignInReq = Record<string, never>;
export interface RecordSignInRes { recorded: boolean }
export interface SaveEntryReq { schoolId: string; yearId: string; entry: EntryDraft }
export interface SaveEntryRes { entryId: string }
export interface MoveEntriesReq { schoolId: string; yearId: string; moves: EntryMove[] }
export interface MoveEntriesRes { ok: true }
export interface DeleteEntryReq { schoolId: string; yearId: string; entryId: string }
export interface DeleteEntryRes { ok: true }
export interface ApplyAutoFillReq { schoolId: string; yearId: string; deleteEntryIds: string[]; drafts: EntryDraft[] }
export interface ApplyAutoFillRes { written: number; deleted: number }
export const APPLY_AUTOFILL_MAX_ITEMS = 3000;
export interface PublishYearReq { schoolId: string; yearId: string }
export interface PublishYearRes { classes: number; teachers: number }
export interface SetSchoolStatusReq { schoolId: string; status: 'active' | 'disabled' }
export interface SetSchoolStatusRes { ok: true }
export interface DeleteSetupItemReq { schoolId: string; kind: 'teacher' | 'subject' | 'class' | 'template' | 'grade'; id: string }
export interface DeleteSetupItemRes { deleted: boolean; usedIn: number; uses?: SetupUses }
export interface SaveTemplateReq { schoolId: string; templateId: string; patch: TemplatePatch; dryRun?: boolean }
export interface SaveTemplateRes { moved: number; blocked: number; orphaned: number; clashes: number }
export interface SetClassTeachersReq { schoolId: string; changes: ClassTeacherChange[]; dryRun?: boolean }
export type SetClassTeachersRes = ClassTeacherSummary;
export interface SetClassTemplateReq { schoolId: string; classIds: string[]; templateId: string; dryRun?: boolean; checked?: string }
export interface SetClassTemplateRes extends ClassTemplateSummary { checked: string }
/** toTeacherId null leaves the lessons without a teacher. checked is the value from the dry run the admin saw. */
export interface TransferTeacherReq { schoolId: string; teacherId: string; toTeacherId: string | null; moveIds: boolean; dryRun?: boolean; checked?: string }
export interface TransferYear extends HandoverSummary { yearId: string; label: string }
export interface TransferTeacherRes {
  /** The latest year first, then the published year when it is a different one. */
  years: TransferYear[];
  classes: ClassHandover[];
  /** What moving the staff IDs up changes; null when the leaver's ID has an old prefix. */
  staffIds: StaffIdMove[] | null;
  checked: string;
}
export interface MoveStaffIdsUpReq { schoolId: string; dryRun?: boolean; checked?: string }
export interface MoveStaffIdsUpRes { staffIds: StaffIdMove[]; checked: string }
export interface ReportSchoolReq { schoolId: string; reason: ReportReason; details?: string; email?: string }
export interface ReportSchoolRes { ok: true }
export interface SendAuthEmailReq { kind: AuthEmailKind; email?: string; lang: Lang; continuePath?: string }
export interface SendAuthEmailRes { ok: true }
export interface ReleaseCensusNoReq { schoolId: string }
export interface ReleaseCensusNoRes { censusNo: string; freed: boolean }
export interface CheckCensusNoReq { censusNo: string }
export interface CheckCensusNoRes { available: boolean }
export interface SetJoinLinkReq { schoolId: string; action: 'create' | 'off' }
export interface SetJoinLinkRes { token?: string }
export interface JoinSchoolReq { schoolId?: string; token: string; staffId?: string }
export interface JoinSchoolRes { status: 'linked' | 'pending'; schoolId: string; teacherId?: string }
export interface DecideJoinRequestReq { schoolId: string; uid: string; teacherId: string; createdAt: number; approve: boolean }
export interface DecideJoinRequestRes { ok: true }
export interface CreateTeacherLinkReq { schoolId: string; teacherId: string }
export interface CreateTeacherLinkRes { token: string; expiresAt: number }
export interface CancelTeacherLinkReq { schoolId: string; teacherId: string }
export interface CancelTeacherLinkRes { ok: true }
export interface UnlinkTeacherReq { schoolId: string; teacherId: string }
export interface UnlinkTeacherRes { ok: true }
export interface SaveReliefDayReq { schoolId: string; yearId: string; date: string; leaves: Leave[]; reliefs: Relief[]; expectedUpdatedAt: number | null }
export interface SaveReliefDayRes { updatedAt: number; queued: number; skippedNoEmail: number; uncovered: number }
export interface LookupCensusReq { censusNo: string }
export type LookupCensusRes = { status: 'listed'; school: MoeSchool } | { status: 'registered' | 'unlisted' }
export interface ReviewSchoolReq { schoolId: string; approve: boolean; reason?: string }
export interface ReviewSchoolRes { ok: true }
export interface RequestNameChangeReq { schoolId: string; nameEn: string; nameSi?: string }
export interface RequestNameChangeRes { ok: true }
/** requestedAt identifies the request the super admin reviewed; a newer request makes the decision stale. */
export interface DecideNameChangeReq { schoolId: string; requestedAt: number; approve: boolean; reason?: string }
export interface DecideNameChangeRes { ok: true }
export interface RemoveRegistrationReq { schoolId: string }
export interface RemoveRegistrationRes { ok: true }
/** A linked teacher sets the phone on their own teacher record; '' clears it. */
export interface SetMyPhoneReq { schoolId: string; phone: string }
export interface SetMyPhoneRes { phone: string | null }
/** Relief periods the calling teacher has covered in the school's active year. */
export interface MyReliefCountReq { schoolId: string }
export interface MyReliefCountRes { count: number }
interface CallableMap {
  registerSchool: { req: RegisterSchoolReq; res: RegisterSchoolRes };
  createTeacher: { req: CreateTeacherReq; res: CreateTeacherRes };
  importSetup: { req: ImportSetupReq; res: ImportSetupRes };
  inviteAdmin: { req: InviteAdminReq; res: InviteAdminRes };
  cancelInvite: { req: CancelInviteReq; res: CancelInviteRes };
  removeAdmin: { req: RemoveAdminReq; res: RemoveAdminRes };
  claimInvites: { req: ClaimInvitesReq; res: ClaimInvitesRes };
  saveEntry: { req: SaveEntryReq; res: SaveEntryRes };
  moveEntries: { req: MoveEntriesReq; res: MoveEntriesRes };
  deleteEntry: { req: DeleteEntryReq; res: DeleteEntryRes };
  publishYear: { req: PublishYearReq; res: PublishYearRes };
  setSchoolStatus: { req: SetSchoolStatusReq; res: SetSchoolStatusRes };
  deleteSetupItem: { req: DeleteSetupItemReq; res: DeleteSetupItemRes };
  reportSchool: { req: ReportSchoolReq; res: ReportSchoolRes };
  sendAuthEmail: { req: SendAuthEmailReq; res: SendAuthEmailRes };
  releaseCensusNo: { req: ReleaseCensusNoReq; res: ReleaseCensusNoRes };
  checkCensusNo: { req: CheckCensusNoReq; res: CheckCensusNoRes };
  recordSignIn: { req: RecordSignInReq; res: RecordSignInRes };
  setJoinLink: { req: SetJoinLinkReq; res: SetJoinLinkRes };
  joinSchool: { req: JoinSchoolReq; res: JoinSchoolRes };
  decideJoinRequest: { req: DecideJoinRequestReq; res: DecideJoinRequestRes };
  createTeacherLink: { req: CreateTeacherLinkReq; res: CreateTeacherLinkRes };
  cancelTeacherLink: { req: CancelTeacherLinkReq; res: CancelTeacherLinkRes };
  unlinkTeacher: { req: UnlinkTeacherReq; res: UnlinkTeacherRes };
  saveTemplate: { req: SaveTemplateReq; res: SaveTemplateRes };
  setClassTeachers: { req: SetClassTeachersReq; res: SetClassTeachersRes };
  setClassTemplate: { req: SetClassTemplateReq; res: SetClassTemplateRes };
  transferTeacher: { req: TransferTeacherReq; res: TransferTeacherRes };
  moveStaffIdsUp: { req: MoveStaffIdsUpReq; res: MoveStaffIdsUpRes };
  saveReliefDay: { req: SaveReliefDayReq; res: SaveReliefDayRes };
  lookupCensus: { req: LookupCensusReq; res: LookupCensusRes };
  reviewSchool: { req: ReviewSchoolReq; res: ReviewSchoolRes };
  removeRegistration: { req: RemoveRegistrationReq; res: RemoveRegistrationRes };
  requestNameChange: { req: RequestNameChangeReq; res: RequestNameChangeRes };
  decideNameChange: { req: DecideNameChangeReq; res: DecideNameChangeRes };
  applyAutoFill: { req: ApplyAutoFillReq; res: ApplyAutoFillRes };
  setMyPhone: { req: SetMyPhoneReq; res: SetMyPhoneRes };
  myReliefCount: { req: MyReliefCountReq; res: MyReliefCountRes };
}
export type CallableName = keyof typeof callables;
export type CallableTypes = { [K in CallableName]: CallableMap[K] };
export type ApiErrorCode = 'clash' | 'in-use' | 'not-allowed' | 'invalid' | 'email-unverified' | 'rate-limited' | 'school-disabled' | 'already-linked' | 'staff-id-unknown' | 'link-invalid' | 'too-many-schools' | 'school-registered' | 'template-in-use' | 'template-too-many-moves' | 'stale' | 'republish' | 'invalid-relief' | 'not-today' | 'school-pending' | 'school-rejected' | 'terms-changed' | 'last-admin' | 'busy';
