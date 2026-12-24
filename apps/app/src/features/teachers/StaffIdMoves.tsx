// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { teacherDisplayName, type Lang, type StaffIdMove, type Teacher } from '@sathiya/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../ui/Button';

const SHOWN = 3;

export function StaffIdMoves({ moves, teachers }: { moves: StaffIdMove[]; teachers: Teacher[] }) {
  const { t, i18n } = useTranslation('teachers');
  const lang = i18n.language as Lang;
  const [all, setAll] = useState(false);
  const nameOf = (id: string) => {
    const x = teachers.find((tt) => tt.id === id);
    return x ? teacherDisplayName(x, lang) : '';
  };
  return (
    <>
      <ul aria-label={t('staffIds.changes')} className="m-0 max-h-60 list-none divide-y divide-line-soft overflow-y-auto rounded-lg border border-line-soft p-0 text-[13px]">
        {(all ? moves : moves.slice(0, SHOWN)).map((m) => (
          <li key={m.teacherId} className="flex items-center gap-2.5 px-3 py-2">
            <span className="whitespace-nowrap font-mono">
              <span className="text-ink-muted">{m.from}</span> → <strong>{m.to}</strong>
            </span>
            <span className="min-w-0 break-words">{nameOf(m.teacherId)}</span>
          </li>
        ))}
      </ul>
      {moves.length > SHOWN && (
        <Button variant="ghost" size="sm" className="mt-1.5" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? t('requests.showFewer') : t('requests.showAll', { count: moves.length })}
        </Button>
      )}
    </>
  );
}
