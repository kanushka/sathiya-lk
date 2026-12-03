// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
// Builds 1080×1920 reels from e2e/tutorials/out/reel-*: <name>.<lang>.mp4 (silent), <name>.<lang>.sfx.mp4 (UI sound effects)
// and, with --music <file>, <name>.<lang>.music.mp4 (the track under the sound effects).
// Usage: node scripts/render-reels.mjs [reel-name] [--music <file>]
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const OUT = new URL('../e2e/tutorials/out/', import.meta.url).pathname;
const END_SECONDS = 3.5;
const ZOOM_SECONDS = 0.6;
const args = process.argv.slice(2);
const at = args.indexOf('--music');
const music = at >= 0 ? args.splice(at, 2)[1] : undefined;
const only = args[0];
const MUSIC_VOLUME = 0.6;

const ff = (args, cwd) => execFileSync('ffmpeg', ['-nostdin', '-y', '-loglevel', 'error', ...args], { cwd, stdio: ['ignore', 'inherit', 'inherit'] });

const SOUNDS = {
  click: 'sine=f=1900:d=0.06,afade=t=out:d=0.06:curve=exp,volume=0.5',
  whoosh: 'anoisesrc=d=0.7:c=pink:a=0.6,bandpass=f=1400:width_type=h:w=1600,afade=t=in:d=0.35,afade=t=out:st=0.35:d=0.35,volume=0.9',
  chime: 'sine=f=1046.5:d=0.9,afade=t=out:d=0.9:curve=exp[a];sine=f=1568:d=1.0,afade=t=out:d=1.0:curve=exp,adelay=130[b];[a][b]amix=2:normalize=0,volume=0.45',
};

for (const flow of readdirSync(OUT)) {
  if (!flow.startsWith('reel-') || (only && flow !== only)) continue;
  for (const lang of readdirSync(`${OUT}${flow}`)) {
    const dir = `${OUT}${flow}/${lang}/`;
    if (!existsSync(`${dir}reel.json`)) continue;
    const meta = JSON.parse(readFileSync(`${dir}meta.json`, 'utf8'));
    const reel = JSON.parse(readFileSync(`${dir}reel.json`, 'utf8'));

    const cuts = meta.cuts ?? [];
    const inCut = (t) => cuts.some((c) => t >= c.from && t < c.to);
    const shift = (t) => t - cuts.reduce((sum, c) => sum + Math.max(0, Math.min(t, c.to) - c.from), 0);
    // The screencast only sends a frame when the page changes, so carry each cut's last frame to the cut point.
    const carried = cuts.flatMap((c) => {
      const last = meta.frames.filter((f) => f.at >= c.from && f.at < c.to).at(-1);
      return last ? [{ ...last, at: c.to }] : [];
    });
    const frames = [...meta.frames.filter((f) => !inCut(f.at)), ...carried].sort((a, b) => a.at - b.at).map((f) => ({ ...f, at: shift(f.at) }));
    const end = shift(meta.end);
    const list = frames.flatMap((f, i) => [`file '${f.file}'`, `duration ${Math.max(0.001, ((frames[i + 1]?.at ?? end) - f.at) / 1000).toFixed(3)}`]);
    list.push(`file '${frames.at(-1).file}'`);
    writeFileSync(`${dir}frames.txt`, `${list.join('\n')}\n`);

    const off = frames[0].at;
    const sec = (ms) => Math.max(0, (shift(ms) - off) / 1000);
    const kept = (list) => list.filter((t) => !inCut(t)).map(sec);
    const videoSeconds = (end - off) / 1000;

    // Each zoom keyframe eases from the previous one over ZOOM_SECONDS (smoothstep).
    const keys = (reel.zoom ?? []).filter((k) => !inCut(k.at)).map((k) => ({ ...k, t: sec(k.at) }));
    const track = (prop, base) => {
      let expr = String(base);
      let prev = base;
      for (const k of keys) {
        const p = `clip((it-${k.t.toFixed(3)})/${ZOOM_SECONDS},0,1)`;
        expr = `if(gte(it,${k.t.toFixed(3)}),${prev}+(${(k[prop] - prev).toFixed(3)})*${p}*${p}*(3-2*${p}),${expr})`;
        prev = k[prop];
      }
      return expr;
    };
    const vh = reel.videoHeight ?? reel.width;
    const Z = track('z', 1);
    const X = `clip((${track('cx', 540)})*iw/1080-iw/zoom/2,0,iw-iw/zoom)`;
    const Y = `clip((${track('cy', 540)})*ih/1080-ih/zoom/2,0,ih-ih/zoom)`;
    const total = videoSeconds + END_SECONDS;

    // Every input is finite: looped images feeding concat deadlock in ffmpeg 9.
    const x264 = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-r', '30', '-pix_fmt', 'yuv420p'];
    const n = reel.layers.length;
    const chain = [`[0:v]setsar=1[b0]`];
    for (let i = 0; i < n; i++) {
      const from = i === 0 ? 0 : sec(reel.phases[i]);
      chain.push(`[b${i}][${i + 2}:v]overlay=enable='gte(t,${from.toFixed(3)})'[b${i + 1}]`);
    }
    chain.push(`[1:v]fps=30,zoompan=z='${Z}':x='${X}':y='${Y}':d=1:s=${reel.width}x${reel.width}:fps=30,crop=${reel.width}:${vh}:0:${(reel.width - vh) / 2},setsar=1[rec]`);
    chain.push(`[b${n}][rec]overlay=0:${reel.videoTop}:eof_action=repeat[v]`);
    ff(
      ['-f', 'lavfi', '-i', `color=c=0x0E6B6A:s=${reel.width}x${reel.height}:r=30:d=${videoSeconds.toFixed(3)}`,
        '-f', 'concat', '-safe', '0', '-i', 'frames.txt', ...reel.layers.flatMap((l) => ['-i', l]),
        '-filter_complex', chain.join(';'), '-map', '[v]', '-t', videoSeconds.toFixed(3), ...x264, 'main.mp4'],
      dir,
    );
    ff(['-loop', '1', '-framerate', '30', '-t', String(END_SECONDS), '-i', reel.end, '-vf', 'setsar=1,fade=t=in:d=0.35', ...x264, 'end.mp4'], dir);

    const name = flow.replace(/^reel-/, '');
    const silent = `${dir}${name}.${lang}.mp4`;
    ff(
      ['-i', 'main.mp4', '-i', 'end.mp4', '-f', 'lavfi', '-t', total.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo',
        '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]', '-map', '2:a',
        '-t', total.toFixed(3), ...x264, '-c:a', 'aac', '-movflags', '+faststart', silent],
      dir,
    );

    const events = [
      ...kept(reel.clicks).map((t) => ['click', t]),
      ...kept(reel.whoosh).map((t) => ['whoosh', t]),
      ...kept(reel.chime).map((t) => ['chime', t]),
      ['whoosh', Math.max(0, videoSeconds - 0.25)],
    ];
    const sounds = Object.keys(SOUNDS);
    const graph = sounds.map((s, i) => {
      const uses = events.filter(([k]) => k === s).length;
      return `${SOUNDS[s].replace(/\[a\]|\[b\]/g, (m) => `[${s}${m.slice(1, 2)}]`)},aformat=sample_rates=48000:channel_layouts=mono,asplit=${Math.max(1, uses)}${Array.from({ length: Math.max(1, uses) }, (_, j) => `[${s}${j}]`).join('')}`;
    });
    const used = Object.fromEntries(sounds.map((s) => [s, 0]));
    const mixed = events.map(([s, at], i) => {
      const ms = Math.round(at * 1000);
      graph.push(`[${s}${used[s]++}]adelay=${ms}|${ms}[e${i}]`);
      return `[e${i}]`;
    });
    for (const s of sounds) if (used[s] === 0) graph.push(`[${s}0]anullsink`);
    graph.push(`${mixed.join('')}amix=inputs=${mixed.length}:normalize=0,apad,aformat=channel_layouts=stereo[a]`);
    // Lengths are cut with -t on the outputs: atrim after amix drops audio in this ffmpeg build.
    const encode = ['-map', '0:v', '-map', '[a]', '-t', total.toFixed(3), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart'];
    ff(['-i', silent, '-filter_complex', graph.join(';'), ...encode, `${dir}${name}.${lang}.sfx.mp4`], dir);
    if (music) {
      const end = total.toFixed(3);
      const bed = `[1:a]atrim=end=${end},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,volume=${MUSIC_VOLUME},afade=t=in:d=0.5,afade=t=out:st=${(total - 1.5).toFixed(3)}:d=1.5[m]`;
      const withMusic = graph.join(';').replace(/\[a\]$/, '[s]') + `;${bed};[s][m]amix=inputs=2:normalize=0:duration=longest[a]`;
      // loudnorm shifts timestamps inside a filter graph, so it runs as a separate pass on the mixed track.
      ff(['-i', silent, '-i', music, '-filter_complex', withMusic, '-map', '[a]', '-t', end, 'mix.wav'], dir);
      ff(['-i', 'mix.wav', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000', 'mix-norm.wav'], dir);
      ff(['-i', silent, '-i', 'mix-norm.wav', '-map', '0:v', '-map', '1:a', '-t', end, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', `${dir}${name}.${lang}.music.mp4`], dir);
    }
    console.log(`${flow} ${lang}: ${silent}`);
  }
}
