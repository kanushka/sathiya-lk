// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { DAY_INDEXES, rowsFor, type SchoolContext } from '@sathiya/core';

/** Period times of a class differ from those an auto-fill result was made with. */
export function periodTimesChanged(before: SchoolContext, now: SchoolContext): boolean {
  const times = (ctx: SchoolContext, classId: string): string => {
    const cls = ctx.classes.find((c) => c.id === classId);
    const template = cls && ctx.templates.find((t) => t.id === cls.templateId);
    return template ? DAY_INDEXES.map((d) => rowsFor(template, d).map((r) => `${r.type} ${r.start} ${r.end} ${r.subjectId ?? ''}`).join()).join('|') : '';
  };
  return before.classes.some((c) => now.classes.some((x) => x.id === c.id) && times(before, c.id) !== times(now, c.id));
}
