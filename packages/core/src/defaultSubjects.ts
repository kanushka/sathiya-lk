// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { STANDARD_SUBJECTS } from './standardSubjects';
import { knownSubjectShort, shortTaken, suggestSubjectShort } from './subjectShort';
import type { Subject } from './types';

export type SubjectInput = Omit<Subject, 'id'>;

const key = (s: string) => s.trim().toLowerCase();

export function standardList(platform: SubjectInput[] | undefined): readonly SubjectInput[] {
  return platform && platform.length > 0 ? platform : STANDARD_SUBJECTS;
}

function uniqueShort(d: SubjectInput, taken: readonly string[]): string {
  if (!shortTaken(d.short, taken)) return d.short;
  const suggested = suggestSubjectShort(d.nameEn, taken);
  if (suggested) return suggested;
  for (let n = 2; ; n++) if (!shortTaken(`${d.short.trim()}${n}`, taken)) return `${d.short.trim()}${n}`;
}

export function missingDefaults(
  existing: Pick<Subject, 'nameEn' | 'nameSi' | 'short'>[] | Pick<Subject, 'nameEn' | 'nameSi'>[],
  defaults: readonly SubjectInput[],
): SubjectInput[] {
  const seen = new Set(existing.flatMap((s) => [key(s.nameEn), key(s.nameSi ?? '')]).filter(Boolean));
  const aliases = new Set(existing.flatMap((s) => [key(knownSubjectShort(s.nameEn) ?? ''), key(s.nameEn)]).filter(Boolean));
  const shorts = existing.flatMap((s) => ('short' in s ? [s.short] : []));
  const out: SubjectInput[] = [];
  for (const d of defaults) {
    const k = key(d.nameEn);
    if (!k || seen.has(k) || seen.has(key(d.nameSi ?? '')) || aliases.has(key(d.short))) continue;
    seen.add(k);
    const si = key(d.nameSi ?? '');
    if (si) seen.add(si);
    const short = uniqueShort(d, shorts);
    shorts.push(short);
    out.push(short === d.short ? d : { ...d, short });
  }
  return out;
}

const LANGUAGES = 'Pali Skt Arab Fre Ger Jpn Chin Kor Hndi Rus Mly';

const band = (from: number, to: number, shorts: string) => ({ from, to, shorts: shorts.split(' ') });

export const SUBJECT_BANDS: readonly { from: number; to: number; shorts: readonly string[] }[] = [
  band(1, 5, 'MT Math ERA BSE Eng Rel RVE 2NL Aes HPE CCA Opt Lib'),
  band(6, 11, `Sin Tam Eng Math Sci Hist Geo Civ HPE Bud Hin Saiv Isl Cath Chr Art EMus WMus CMus Dnc Bhar Dra PTS ICT BAS Agri HE SLit ELit TLit ALit TfL EFL FL TS SCS Lib CMS ATec AMat ASci ADT EntS ABT Crft DCT DMT DET EWS ${LANGUAGES}`),
  band(12, 13, `Sin Tam Eng Math Hist Geo Bud Hin Isl Chr Art EMus WMus CMus Dnc Bhar Dra ICT HE SCS Lib CMS Phy Chem Bio CMat HMat AgSc Bus Acc Econ BSta PolS Log BCiv HCiv ICiv CCiv GRC ET BsT SfT GEng CGT GIT ${LANGUAGES}`),
];

const standardShorts = new Map(STANDARD_SUBJECTS.flatMap((s) => [[key(s.nameEn), s.short], [key(s.nameSi ?? ''), s.short]] as const).filter(([name]) => name));

export function subjectsForGrades(list: readonly SubjectInput[], grades: readonly number[]): SubjectInput[] {
  const shorts = new Set(SUBJECT_BANDS.filter((b) => grades.some((g) => g >= b.from && g <= b.to)).flatMap((b) => b.shorts));
  return list.filter((s) => {
    const short = standardShorts.get(key(s.nameEn)) ?? standardShorts.get(key(s.nameSi ?? ''));
    return short === undefined || shorts.has(short);
  });
}
