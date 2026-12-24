# Tutorial videos and guides

Videos are recorded by Playwright against the emulators with seeded data, so they can be re-recorded whenever the UI changes.

## Make the videos

```bash
pnpm tutorials
```

This builds functions, starts the emulators, runs `e2e/tutorials/flows/*.tutorial.ts` once per language (`en`, `si`), then `scripts/render-tutorials.mjs`. Playwright serves the app on port 4173 and the website on 4322, with the website's register links pointing at the local app.

- Each flow registers its own demo school through `registerSchool`. `demoSchool()` clears the emulator's `rateLimits` collection first, so a full run stays under the per-IP registration limit.
- Sign-in uses the auth emulator's Google popup. The popup is a separate window, so it is not in the video; a caption covers it. The emulator popup sometimes never hands the result back to the app; the flow retries and records a cut (`tut.cut()`), which the render step removes from the video and the captions.
- `e2e/tutorials/demo-moe.mjs` adds a fictional school, census numbers 99960–99999 (one per flow and language) for "Sathiya Demo College", to the emulator's built copy of the MOE list (`functions/lib/moeSchools.json`), so videos never show a real school. The functions predeploy build overwrites that file, so the entry never ships.

Output per flow and language in `e2e/tutorials/out/<flow>/<lang>/` (gitignored):

- `<flow>.<lang>.mp4`: 1920×1080, captions burned in, silent audio track (YouTube needs one)
- `<flow>.<lang>.srt`: the same captions, upload to YouTube as subtitles
- `stills/*.png`: screenshots without captions. The render step scales them and copies them to `apps/web/public/guide/<flow>/<lang>/` for the website guide.

Re-render without re-recording: `node scripts/render-tutorials.mjs [flow]`.

## Add a flow

1. Copy `e2e/tutorials/flows/register-school.tutorial.ts`.
2. Find elements with `tut.t(namespace, key)` from `packages/i18n` so the same script works in both languages.
3. Every `tut.say()` and `tut.card()` takes `{ en, si }` text.
4. Add the guide text to `apps/web/src/content/guides.ts`, a page under `apps/web/src/pages/guide/` and `si/guide/`, and the page to `Page` in `apps/web/src/lib/links.ts`, `PUBLIC_PAGES` in `seo.ts` and `pages` in `apps/web/test/build.test.ts`.

## Publish on YouTube

Upload each MP4, add the SRT as subtitles in the matching language, then put the video ID in `youtube` for that guide in `apps/web/src/content/guides.ts`.

Channel: https://www.youtube.com/@sathiya_lk. Put each video in the matching EN or SI playlist: Getting Started, School Setup, Timetable, Daily Use.

Title format: EN `<Task> | Sathiya Tutorial`, SI `<කාර්යය> | සතිය, පියවරෙන් පියවර`. Description: steps with timestamps, link to the written guide, then `#Sathiya #SchoolTimetable #කාලසටහන`. Chapter timestamps come from the `.srt` caption times; YouTube needs the first at 0:00 and each at least 10 seconds long.

Thumbnail: the title card (first seconds of the video) or `stills/confirm-school.png` with the title on top, in the channel's teal/saffron grid style.

The `teacher-phone` video is not uploaded yet. Its text is below. Remove it once the video is live.

### teacher-phone (en) · playlist Daily Use (vertical video)

- File: `teacher-phone.en.mp4` + `teacher-phone.en.srt`
- Title: `For teachers: your timetable on your phone | Sathiya Tutorial`
- Description:

  ```
  For teachers: join your school with the link your admin shares, sign in with Google, and see today's lessons and your week on your phone.

  0:00 Open the join link and sign in
  0:23 Today's lessons
  0:39 Your week

  Open Sathiya: https://app.sathiya.kanushka.com
  Written guide: https://sathiya.kanushka.com/guide/teacher-phone/

  #Sathiya #SchoolTimetable #කාලසටහන
  ```
- Tags: teacher timetable, timetable app, teachers, Sathiya, Sri Lanka

### teacher-phone (si) · playlist Daily Use (vertical video)

- File: `teacher-phone.si.mp4` + `teacher-phone.si.srt`
- Title: `ගුරුවරුන් සඳහා: ඔබේ දුරකථනයේ ඔබේ කාලසටහන | සතිය, පියවරෙන් පියවර`
- Description:

  ```
  ගුරුවරුන් සඳහා: පරිපාලක බෙදා ගන්නා සබැඳියෙන් පාසලට සම්බන්ධ වී, Google සමඟ පිවිස, අද දින පාඩම් සහ ඔබේ සතිය දුරකථනයෙන් බලන්න.

  0:00 සම්බන්ධ වීමේ සබැඳිය සහ පිවිසීම
  0:24 අද දින පාඩම්
  0:39 ඔබේ සතිය

  සතිය විවෘත කරන්න: https://app.sathiya.kanushka.com
  ලිඛිත මාර්ගෝපදේශය: https://sathiya.kanushka.com/si/guide/teacher-phone/

  #Sathiya #SchoolTimetable #කාලසටහන
  ```
- Tags: ගුරු කාලසටහන, ගුරුවරුන්, සතිය, කාලසටහන, Sathiya
