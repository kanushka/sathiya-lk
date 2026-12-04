// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { pickName, teacherIdOf, type Lang, type School } from '@sathiya/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../app/AuthProvider';
import { AnalyticsSettingsLink } from '../app/ConsentBanner';
import { useMaybeLang } from '../app/LangProvider';
import { useSchool, useYear } from '../app/SchoolProvider';
import { SuperAdminLink } from '../features/superadmin/SuperAdminLink';
import { useJoinRequests } from '../features/teachers/useJoinRequests';
import { webUrl } from '../lib/urls';
import { cx } from './cx';
import { Icon, type IconName } from './Icon';
import { PHONE_QUERY } from './PhoneNotice';
import { SchoolSwitcher } from './SchoolSwitcher';
import { Select } from './Select';

export type NavGroup = 'main' | 'timetable' | 'setup' | 'school';

export interface NavItem {
  path: string;
  labelKey: string;
  icon: IconName;
  group: NavGroup;
}

export const navItems: readonly NavItem[] = [
  { path: '/admin', labelKey: 'nav.dashboard', icon: 'dashboard', group: 'main' },
  { path: '/admin/timetable/class', labelKey: 'nav.byClass', icon: 'classView', group: 'timetable' },
  { path: '/admin/timetable/teacher', labelKey: 'nav.byTeacher', icon: 'teacherView', group: 'timetable' },
  { path: '/admin/relief', labelKey: 'nav.relief', icon: 'relief', group: 'timetable' },
  { path: '/admin/teachers', labelKey: 'nav.teachers', icon: 'teachers', group: 'setup' },
  { path: '/admin/subjects', labelKey: 'nav.subjects', icon: 'subjects', group: 'setup' },
  { path: '/admin/grades', labelKey: 'nav.grades', icon: 'grades', group: 'setup' },
  { path: '/admin/templates', labelKey: 'nav.templates', icon: 'templates', group: 'setup' },
  { path: '/admin/members', labelKey: 'nav.members', icon: 'members', group: 'school' },
  { path: '/admin/profile', labelKey: 'nav.profile', icon: 'profile', group: 'school' },
];

export const groups: NavGroup[] = ['main', 'timetable', 'setup', 'school'];
const storageKey = 'sathiya.sidebar';
const yearLabelClass = 'mx-3 mb-1.5 mt-3.5 block text-[11px] font-bold uppercase tracking-[.08em] text-ink-muted';

function readCollapsed(): boolean {
  try {
    const stored = localStorage.getItem(storageKey);
    if (stored) return stored === 'collapsed';
  } catch {
    // Storage blocked: fall through to the screen-size default.
  }
  return typeof window.matchMedia === 'function' && window.matchMedia(PHONE_QUERY).matches;
}

function writeCollapsed(collapsed: boolean): void {
  try {
    localStorage.setItem(storageKey, collapsed ? 'collapsed' : 'expanded');
  } catch {
    return;
  }
}

export function SchoolLogo({ school, name, decorative }: { school: School; name: string; decorative: boolean }) {
  if (!school.logoUrl) return null;
  return (
    <img
      data-testid="school-logo"
      src={school.logoUrl}
      alt={decorative ? '' : name}
      width={36}
      height={36}
      className="h-9 w-9 shrink-0 rounded-lg object-contain"
    />
  );
}

export const linkBase =
  'flex items-center rounded-lg text-sm font-medium text-ink-soft no-underline hover:bg-[color-mix(in_srgb,var(--brand)_6%,white)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand';
export const linkActive = 'bg-[color-mix(in_srgb,var(--brand)_10%,white)] font-bold text-brand';

export function navHref(basePath: string, path: string): string {
  return path === '/admin' ? basePath : basePath + path.slice('/admin'.length);
}

export interface SidebarProps {
  basePath?: string;
  readOnly?: boolean;
}

export function Sidebar({ basePath: baseProp, readOnly = false }: SidebarProps) {
  const { t, i18n } = useTranslation('shell');
  const lang: Lang = i18n.language === 'si' ? 'si' : 'en';
  const { claims, signOut } = useAuth();
  const { school } = useSchool();
  const { years, yearId, setYearId } = useYear();
  const langCtl = useMaybeLang();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const name = pickName(school, lang);
  const currentYear = years.find((y) => y.id === yearId);
  const basePath = baseProp ?? `/s/${school.id}/admin`;
  const pending = useJoinRequests(readOnly ? null : school.id).data.length;

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    writeCollapsed(next);
  }

  const toggleLabel = collapsed ? t('sidebar.expand') : t('sidebar.collapse');
  const yearSelectId = 'sidebar-year';

  return (
    <nav
      aria-label={t('nav.menu')}
      data-collapsed={collapsed}
      className={cx(
        'sticky top-0 flex h-screen shrink-0 flex-col overflow-y-auto border-r border-line bg-white py-[18px]',
        collapsed ? 'w-[72px] items-center gap-1 px-3' : 'w-[248px] px-3.5',
      )}
    >
      {collapsed ? (
        <>
          {school.logoUrl ? <SchoolLogo school={school} name={name} decorative={false} /> : <span className="sr-only">{name}</span>}
          <button
            type="button"
            onClick={toggle}
            aria-label={toggleLabel}
            title={toggleLabel}
            className={cx(
              'mb-2 flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-white text-ink-muted hover:bg-surface',
              school.logoUrl && 'mt-2.5',
            )}
          >
            <Icon name="chevronRight" size={16} strokeWidth={2} />
          </button>
          {currentYear && (
            <span className="mb-2 text-[11px] font-extrabold text-brand" title={t('sidebar.year')}>
              {currentYear.label}
            </span>
          )}
        </>
      ) : (
        <>
          <div className="flex items-center gap-2.5 border-b border-line-soft pb-4 pl-2 pr-1 pt-1">
            <SchoolLogo school={school} name={name} decorative />
            <div className="min-w-0 flex-1">
              <strong className="block text-sm leading-tight text-ink">{name}</strong>
              <span className="text-xs text-ink-muted">{readOnly ? t('sidebar.readOnly') : t('sidebar.admin')}</span>
            </div>
            <button
              type="button"
              onClick={toggle}
              aria-label={toggleLabel}
              title={toggleLabel}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-white text-ink-muted hover:bg-surface"
            >
              <Icon name="chevronLeft" size={16} strokeWidth={2} />
            </button>
          </div>
          {!readOnly && <SchoolSwitcher current={school.id} className="mx-1 mt-3 w-[calc(100%-8px)]" />}
          {years.length === 0 ? (
            <>
              <p className={yearLabelClass}>{t('sidebar.year')}</p>
              <p className="mx-3 text-sm text-ink-muted">{t('sidebar.noYears')}</p>
            </>
          ) : (
            <>
              <label htmlFor={yearSelectId} className={yearLabelClass}>
                {t('sidebar.year')}
              </label>
              <Select
                id={yearSelectId}
                value={yearId}
                onChange={setYearId}
                className="mx-1 w-[calc(100%-8px)]"
                options={years.map((y) => ({
                  value: y.id,
                  label: t('year.option', { label: y.label, status: t(`year.${y.status}`) }),
                }))}
              />
            </>
          )}
        </>
      )}

      <div className={cx('flex flex-col', collapsed ? 'items-center gap-1' : 'mt-3.5')}>
        {groups.map((group) => {
          const items = navItems.filter((i) => i.group === group);
          return (
            <div key={group} className={cx('flex flex-col', collapsed ? 'items-center gap-1' : 'gap-0.5')}>
              {group !== 'main' &&
                (collapsed ? (
                  <span aria-hidden="true" className="my-1.5 h-px w-7 bg-line-soft" />
                ) : (
                  <p className="mx-3 mb-1.5 mt-[18px] text-[11px] font-bold uppercase tracking-[.08em] text-ink-muted">
                    {t(`nav.groups.${group}`)}
                  </p>
                ))}
              {items.map((item) => {
                const label = t(item.labelKey);
                const count = item.path === '/admin/teachers' ? pending : 0;
                const countLabel = count > 0 ? t('nav.joinRequests', { count }) : '';
                const fullLabel = count > 0 ? `${label}, ${countLabel}` : label;
                return (
                  <NavLink
                    key={item.path}
                    to={navHref(basePath, item.path)}
                    end={item.path === '/admin'}
                    aria-label={collapsed ? fullLabel : undefined}
                    title={collapsed ? fullLabel : undefined}
                    className={({ isActive }) =>
                      cx(
                        linkBase,
                        'relative',
                        collapsed ? 'h-11 w-11 justify-center' : 'gap-2.5 px-3 py-[9px]',
                        isActive && linkActive,
                      )
                    }
                  >
                    <Icon name={item.icon} size={collapsed ? 20 : 18} />
                    {!collapsed && label}
                    {count > 0 && (
                      <span
                        className={cx(
                          'flex h-5 min-w-5 items-center justify-center rounded-full bg-fill-warning px-1.5 text-[11px] font-bold text-ink',
                          collapsed ? 'absolute right-0 top-0' : 'ml-auto',
                        )}
                      >
                        <span aria-hidden="true">{count}</span>
                        {!collapsed && <span className="sr-only">{countLabel}</span>}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          );
        })}
      </div>

      <div className={cx('mt-auto flex flex-col gap-0.5 border-t border-line-soft pt-3', collapsed ? 'w-full items-center' : '')}>
        {teacherIdOf(claims, school.id) && !readOnly && (
          <NavLink
            to={`/s/${school.id}/me`}
            aria-label={collapsed ? t('nav.myTimetable') : undefined}
            title={collapsed ? t('nav.myTimetable') : undefined}
            className={cx(linkBase, collapsed ? 'h-11 w-11 justify-center' : 'gap-2.5 px-3 py-[9px]')}
          >
            <Icon name="calendar" size={collapsed ? 20 : 18} />
            {!collapsed && t('nav.myTimetable')}
          </NavLink>
        )}
        <a
          href={webUrl(lang === 'si' ? '/si/guide/' : '/guide/')}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${t('sidebar.guides')} (${t('sidebar.newTab')})`}
          title={collapsed ? t('sidebar.guides') : undefined}
          className={cx(linkBase, collapsed ? 'h-11 w-11 justify-center' : 'gap-2.5 px-3 py-[9px]')}
        >
          <Icon name="help" size={collapsed ? 20 : 18} />
          {!collapsed && t('sidebar.guides')}
        </a>
        <AnalyticsSettingsLink
          compact={collapsed}
          className={cx(linkBase, collapsed ? 'h-11 w-11 justify-center' : 'gap-2.5 px-3 py-[9px]')}
        />
        <SuperAdminLink
          compact={collapsed}
          className={cx(linkBase, collapsed ? 'h-11 w-11 justify-center' : 'gap-2.5 px-3 py-[9px]')}
        />
        {langCtl && (
          <button
            type="button"
            onClick={() => langCtl.setLang(langCtl.lang === 'en' ? 'si' : 'en')}
            aria-label={`${t('sidebar.language')}: ${t(`common:languages.${langCtl.lang === 'en' ? 'si' : 'en'}`)}`}
            title={t('sidebar.language')}
            className={cx(linkBase, collapsed ? 'h-11 w-11 justify-center text-xs font-bold' : 'gap-2.5 px-3 py-[9px]')}
          >
            {collapsed
              ? t(`sidebar.langShort.${langCtl.lang === 'en' ? 'si' : 'en'}`)
              : t(`common:languages.${langCtl.lang === 'en' ? 'si' : 'en'}`)}
          </button>
        )}
        <button
          type="button"
          onClick={() => void signOut()}
          aria-label={collapsed ? t('sidebar.signOut') : undefined}
          title={collapsed ? t('sidebar.signOut') : undefined}
          className={cx(linkBase, collapsed ? 'h-11 w-11 justify-center' : 'gap-2.5 px-3 py-[9px]')}
        >
          <Icon name="logout" size={collapsed ? 20 : 18} />
          {!collapsed && t('sidebar.signOut')}
        </button>
      </div>
    </nav>
  );
}
