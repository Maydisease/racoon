#!/usr/bin/env node
// Run against yarn dev on macOS. Use the isolated WKWebView harness and synthetic IPC data.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'racoon-settings-'));
const bench = join(dir, 'webkit');
const base = process.env.RACOON_TEST_URL ?? 'http://localhost:4200';

async function exercise(mode) {
  const $ = selector => document.querySelector(selector);
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const ipc = window.__TAURI_IPC__;
  const calls = [];
  window.__TAURI_IPC__ = message => {
    calls.push(message.cmd);
    if (message.cmd === 'backup_get_overview') {
      setTimeout(() => window['_' + message.callback]({
        config: {auto_enabled: false}, live_stats: {}, snapshots: [], legacy_bin_files: [],
      }), 75);
    } else if (message.cmd === 'cloud_sync_get_status') {
      queueMicrotask(() => window['_' + message.callback]({enabled: false, configured: false}));
    } else {
      ipc(message);
    }
  };

  document.documentElement.classList.remove('rc-window-inactive');
  $('.lang-choice[data-locale-mode="zh-CN"]').click();
  $('.choice[data-mode="' + mode + '"]').click();
  await frame();
  const input = $('app-setting-search input');
  check(input && document.documentElement.dataset.theme === mode, 'theme or search missing');
  const key = (key, options = {}) => input.dispatchEvent(new KeyboardEvent('keydown', {
    key, bubbles: true, cancelable: true, ...options,
  }));
  const search = value => {
    input.focus();
    input.value = value;
    input.dispatchEvent(new Event('input', {bubbles: true}));
  };
  const open = async (query, expected, click = false) => {
    search(query);
    check($('.matches .page') && $('.match'), 'no results for ' + query);
    if (click) $('.match').click();
    else key('Enter');
    for (let i = 0; i < 30 && !$('.setting-found'); i++) await frame();
    const found = $('.setting-found');
    check(found?.dataset.setting === expected, query + ' landed on ' + found?.dataset.setting);
    const bounds = found.getBoundingClientRect();
    const panel = $('.set-content').getBoundingClientRect();
    check(bounds.height && bounds.top >= panel.top && bounds.bottom <= panel.bottom, 'out of view ' + query);
    check(input.value === query && $('.match[aria-selected=true]'), 'lost filter for ' + query);
  };

  key('f', {metaKey: true});
  check(document.activeElement === input, 'Command+F focus');
  search('no-such-preference-123');
  check($('.matches .empty'), 'empty state');
  key('Escape');
  check(!$('.matches') && !input.value, 'Escape');
  search('web');
  check($('.set-sidebar [role=tree]') && $('.tree-row.group') && $('.tree-row.page mark'), 'tree structure');
  const web = document.getElementById('setting-option-cloud_sync');
  check(web && document.querySelectorAll('.matches .match').length === 3, 'unrelated web results');
  check(!document.getElementById('setting-option-setting.cloudSync.testHealth'), 'inherited page hit');
  const first = $('.tree-row.current');
  check(first?.id === 'setting-option-setting.cloudSync.openWeb', 'top web result');
  web.querySelector('.disclosure').click();
  check(web.getAttribute('aria-expanded') === 'false' && !first.isConnected, 'collapse');
  key('ArrowRight');
  check(web.getAttribute('aria-expanded') === 'true', 'expand');
  key('ArrowDown');
  check($('.match.current')?.id === first.id, 'ArrowDown');
  key('ArrowUp');
  key('Enter', {isComposing: true});
  check($('.page.current') === web && !$('.setting-found'), 'ArrowUp / IME');
  web.click();
  check($('app-cloud-sync-setting') && input.value === 'web', 'open page');
  input.blur();
  check($('.matches') && input.value === 'web', 'blur cleared search');
  search('a');
  const list = $('.matches');
  check(list.scrollHeight > list.clientHeight, 'long results required');
  const entries = list.querySelectorAll('.tree-row');
  for (const el of entries) {
    check(list.getBoundingClientRect().right - el.getBoundingClientRect().right >= 14, 'scrollbar overlaps row');
  }
  for (let i = 0; i < entries.length - 5; i++) key('ArrowDown');
  check(list.scrollTop > 0 && $('.tree-row.current').getBoundingClientRect().bottom <= list.getBoundingClientRect().bottom + 1, 'keyboard scrolling');
  search('web');
  check(list.scrollTop === 0, 'new filter retains old scroll');
  $('.search-box .clear').click();
  check(!$('.matches'), 'clear');
  await open('剪贴板', 'vault.settings.clearClipboard');
  await open('选中框', 'setting.noteEditor.outlineOpacity', true);
  await open('自动备份', 'setting.backup.autoTitle');
  check($('app-output [role=switch]').getAttribute('aria-checked') === 'false', 'backup changed');
  await open('自动同步', 'setting.cloudSync.masterTitle');
  check($('.search-notice'), 'missing prerequisite hint');
  await open('API Key', 'setting.llm.masterTitle');
  await open('Worker 地址', 'setting.news.workerUrl');
  await open('脱敏', 'setting.noteAudit.redactTitle');
  await open('生成标签', 'setting.tags.generate');
  await open('默认打开', 'setting.mdReader.setDefault');
  await open('白板 热键', 'setting.quickSticky.shortcutLabel');
  await open('保留原音', 'setting.voice.saveAudioTitle');
  await open('securityJsCode', 'setting.amap.secretLabel');
  await open('玻璃边缘', 'vault.settings.slider.border');
  await open('github 镜像', 'setting.about.mirrorTitle', true);
  await open('自动检查更新', 'setting.about.autoCheckTitle');
  for (const [query, theme] of [
    ['松间雪', 'snow'], ['蚀之刻', 'eclipse'], ['烙印勇士', 'eclipse'], ['ベルセルク', 'eclipse'],
    ['EVA', 'eva'], ['新世紀福音戰士', 'eva'], ['新世纪福音战士', 'eva'], ['Neon Genesis', 'eva'],
  ]) {
    await open(query, 'setting.appearance.themeHeading');
    check($('.setting-found').dataset.mode === theme, 'wrong theme card for ' + query);
    check(document.documentElement.dataset.theme === mode, 'search changed the active theme');
  }
  $('.lang-choice[data-locale-mode="en"]').click();
  check(input.placeholder === 'Search settings', 'English');
  await open('繁體中文', 'setting.language.heading');
  $('.lang-choice[data-locale-mode="zh-TW"]').click();
  check(input.placeholder === '搜尋設定', 'Traditional Chinese');
  check(!calls.some(s => /^(backup_save_config|cloud_sync_set_enabled|note_audit_save_llm_config|note_generate_vector_ctrl)$/.test(s)), 'unexpected writes');
  return 'ok';
}

try {
  execFileSync('swiftc', ['-O', 'build/vault-bench-webkit.swift', '-o', bench]);
  for (const mode of ['snow', 'obsidian']) {
    const output = execFileSync(bench, [
      '--url', base + '/#/setting?tab=appearance', '--items', '4', '--focus', '0',
      '--scale', process.env.RACOON_TEST_SCALE ?? '2', '--width', '1200', '--height', '800',
      '--snapshot', join(dir, mode + '.png'), '--delay', '0.5', '--wait', '4', '--timeout', '22',
      '--ready', "!!window.ng && !!document.querySelector('appearance-setting .choice')",
      '--eval', '(' + exercise + ')("' + mode + '").then(r => window.out = r, e => window.out = String(e)); void 0',
      '--probe', 'window.out || "timed out"',
    ], {encoding: 'utf8', timeout: 25000});
    assert.equal(output.trim().split('\n').at(-1), 'ok', mode + ': ' + output);
    console.log(mode + ' settings search passed');
  }
} finally {
  rmSync(dir, {recursive: true, force: true});
}
