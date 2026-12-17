// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { colomboToday, paths, type ClassSnapshot, type ReliefDay, type ReliefStats } from '@sathiya/core';
import { useEffect, useState } from 'react';
import { useCollection, useDoc } from '../../lib/firestore';
import { useJoinLink } from '../teachers/useJoinLink';
import { useJoinRequests } from '../teachers/useJoinRequests';

const noStats: ReliefStats = { counts: {} };

function useToday() {
  const [today, setToday] = useState(() => colomboToday(new Date()));
  useEffect(() => {
    const check = () =>
      setToday((prev) => {
        const next = colomboToday(new Date());
        return next.date === prev.date ? prev : next;
      });
    const timer = setInterval(check, 60_000);
    window.addEventListener('focus', check);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', check);
    };
  }, []);
  return today;
}

export function useLiveDashboard(sid: string, yid: string | null, admin: boolean) {
  const today = useToday();
  const reliefYid = yid && today.day !== null ? yid : null;
  const day = useDoc<ReliefDay>(reliefYid ? paths.reliefDay(sid, reliefYid, today.date) : null);
  const stats = useDoc<ReliefStats>(yid ? paths.reliefStats(sid, yid) : null);
  const published = useCollection<ClassSnapshot>(yid ? paths.publishedClasses(sid, yid) : null);
  const requests = useJoinRequests(admin ? sid : null);
  const link = useJoinLink(admin && yid ? sid : null);
  return {
    today,
    reliefDay: day.data ?? null,
    reliefStats: stats.data ?? noStats,
    published: published.loading ? null : published.data,
    publishedFailed: !!published.error,
    requests: requests.data.length,
    joinToken: link.data?.token ?? null,
  };
}
