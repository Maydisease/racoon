import os, subprocess, base64
from playwright.sync_api import sync_playwright

SCRATCH = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.environ.get("E2E_OUT_DIR", "/tmp/racoon-e2e-artifacts")
os.makedirs(OUT_DIR, exist_ok=True)
CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
PORT = 47956
PASS = 'test-passphrase-2026'
PNG_1X1_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

def main():
    env = os.environ.copy()
    env['MOCK_PORT'] = str(PORT)
    srv = subprocess.Popen(
        ['node', os.path.join(SCRATCH, 'test_cross_platform_desktop_web.mjs')],
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env,
    )
    try:
        ready = False
        for _ in range(50):
            line = srv.stdout.readline()
            if 'XPLAT_READY' in line:
                ready = True
                break
        assert ready, 'Mock server failed'

        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=CHROME_PATH, headless=True)
            ctx = browser.new_context(viewport={'width': 1280, 'height': 840}, device_scale_factor=2)
            page = ctx.new_page()
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            loaded_assets = {}
            page.on('response', lambda r: loaded_assets.__setitem__(r.url.split('?')[0].split(f':{PORT}')[-1], r.status))
            uploaded_assets = []
            page.on('request', lambda req: uploaded_assets.append(req.url) if req.method == 'PUT' and '/api/assets/' in req.url else None)

            page.goto(f'http://127.0.0.1:{PORT}/', wait_until='domcontentloaded')
            page.fill('#passInput', PASS)
            page.click('#unlockBtn')
            page.wait_for_selector('#appView:not(.hidden)', timeout=10000)
            page.wait_for_timeout(900)

            # 1. Verify modular static asset split (/app.css + /app.js loaded with HTTP 200)
            print('[1] Modular assets:', {k: loaded_assets.get(k) for k in ['/app.css', '/app.js', '/whiteboard-web.js', '/collab-core.js']}, flush=True)
            assert loaded_assets.get('/app.css') == 200 and loaded_assets.get('/app.js') == 200, f'Modular assets failed: {loaded_assets}'

            # 2. Verify PWA Note Encrypted Image Upload (via #noteImagePicker -> PUT /api/assets/<sha> + note_file_meta + markdown insert)
            page.evaluate("() => switchTab('notes')")
            page.wait_for_timeout(200)
            page.evaluate("() => createNewNote()")
            page.wait_for_timeout(300)
            tmp_png = os.path.join(OUT_DIR, 'v2230_test_note_img.png')
            with open(tmp_png, 'wb') as f:
                f.write(base64.b64decode(PNG_1X1_B64))
            page.set_input_files('#noteImagePicker', tmp_png)
            page.wait_for_timeout(700)
            note_img_ok = page.evaluate('''() => {
              const titleEl = document.getElementById('noteTitleInp');
              if (titleEl) titleEl.value = '测试插图笔记';
              return {
                hasUploadBtn: Boolean(document.getElementById('noteInsertImgBtn')),
                previewImgs: document.querySelectorAll('#notePreviewBox .md-img-wrap').length,
              };
            }''')
            print('[2] Note encrypted image upload:', note_img_ok, 'PUT /api/assets count=', len(uploaded_assets), flush=True)
            assert note_img_ok['hasUploadBtn'] and len(uploaded_assets) >= 1, f'Note image upload failed: {note_img_ok}, {uploaded_assets}'

            # 3. Verify PWA WebStorm-style 3-Pane Note Conflict Merge Workbench & Resolution
            note_diff_ok = page.evaluate('''async () => {
              const setEditorBody = async (txt) => {
                if (typeof setNoteMode === 'function') await setNoteMode(false);
                for (let k = 0; k < 40; k++) {
                  const m = window.monaco?.editor?.getModels?.()?.[0];
                  if (m) { m.setValue(txt); return true; }
                  await new Promise(r => setTimeout(r, 80));
                }
                return false;
              };
              // Create original note + diverging conflict copy note via real UI API
              createNewNote();
              document.getElementById('noteTitleInp').value = '会议纪要';
              await setEditorBody('第一行相同\\n原件修改的段落\\n末尾相同');
              await saveActiveNote(false);
              await new Promise(r => setTimeout(r, 200));
              createNewNote();
              document.getElementById('noteTitleInp').value = '会议纪要（冲突副本 12-05 00:10）';
              await setEditorBody('第一行相同\\n副本修改的段落\\n末尾相同\\n副本新增的一行');
              await saveActiveNote(false);
              await new Promise(r => setTimeout(r, 200));
              await openNoteConflictDiffModal();
              await new Promise(r => setTimeout(r, 150));
              const mask = document.getElementById('modalMask');
              const txt = mask?.textContent || '';
              const cols = mask?.querySelectorAll('.wsm-pwa-col').length || 0;
              const hasInlineHl = (mask?.querySelectorAll('.wsm-pwa-del-hl, .wsm-pwa-add-hl').length || 0) >= 2;
              // Test Magic Merge (auto-resolves pure insert, leaves replace pending)
              pwaMergeMagic();
              await new Promise(r => setTimeout(r, 60));
              const afterMagicTxt = mask?.textContent || '';
              const magicResolvedInsert = afterMagicTxt.includes('未决策 1/2');
              // Test WebStorm append-both: click left accept then right accept on hunk #1 (id=1)
              pwaMergeAccept(1, 'left');
              pwaMergeAccept(1, 'right');
              await new Promise(r => setTimeout(r, 60));
              const afterBothTxt = mask?.textContent || '';
              const bothMerged = afterBothTxt.includes('原件+副本') && afterBothTxt.includes('全部 2 处已解决');
              const hasKeepBtn = txt.includes('删除副本（保留原件）');
              const hasPromoteBtn = txt.includes('保留两份（转正）');
              const hasApplyBtn = txt.includes('应用合并结果并删除副本');
              closeModal();
              return {
                hasTitle: txt.includes('冲突对比与三栏合并'),
                cols,
                hasInlineHl,
                magicResolvedInsert,
                bothMerged,
                hasKeepBtn,
                hasPromoteBtn,
                hasApplyBtn,
              };
            }''')
            print('[3] Note WebStorm 3-pane conflict merge:', note_diff_ok, flush=True)
            assert (
                note_diff_ok['hasTitle']
                and note_diff_ok['cols'] == 3
                and note_diff_ok['hasInlineHl']
                and note_diff_ok['magicResolvedInsert']
                and note_diff_ok['bothMerged']
                and note_diff_ok['hasKeepBtn']
                and note_diff_ok['hasPromoteBtn']
                and note_diff_ok['hasApplyBtn']
            ), f'Note 3-pane merge failed: {note_diff_ok}'

            # 4. Verify PWA Vault Password Generator + Strength Meter
            vault_gen_ok = page.evaluate('''() => {
              openVaultModal(null);
              const beforeVal = document.getElementById('mVPass')?.value || '';
              toggleVaultGenDrawer();
              const drawerVisible = !document.getElementById('vgenDrawer')?.classList.contains('hidden');
              applyGeneratedVaultPassword();
              const genVal = document.getElementById('mVPass')?.value || '';
              const strengthTxt = document.getElementById('vgenLabel')?.textContent || '';
              // Save item so Spotlight can also find it (without leaking password!)
              document.getElementById('mVTitle').value = 'GitHub Prod';
              document.getElementById('mVUser').value = 'dev@racoon.app';
              return { beforeVal, genLen: genVal.length, strengthTxt, drawerVisible, genVal };
            }''')
            page.evaluate("() => submitVaultItem(null)")
            page.wait_for_timeout(350)
            print('[4] Vault password generator:', {k: v for k, v in vault_gen_ok.items() if k != 'genVal'}, flush=True)
            assert vault_gen_ok['drawerVisible'] and vault_gen_ok['genLen'] == 20 and ('强' in vault_gen_ok['strengthTxt']), f'Vault gen failed: {vault_gen_ok}'

            # 5. Verify PWA Cross-Module Global Spotlight (⌘K) across Notes + Whiteboards + Vault (ZERO password leak!)
            page.keyboard.press('Meta+k')
            page.wait_for_timeout(150)
            spot_open = page.evaluate("() => !document.getElementById('spotlightMask').classList.contains('hidden')")
            page.fill('#spotlightInp', 'GitHub Prod')
            page.wait_for_timeout(120)
            spot_vault = page.evaluate(f'''() => {{
              const txt = document.getElementById('spotlightList')?.textContent || '';
              return {{
                hasHit: txt.includes('GitHub Prod') && txt.includes('dev@racoon.app'),
                leakedPassword: txt.includes({vault_gen_ok['genVal']!r}),
              }};
            }}''')
            page.fill('#spotlightInp', '会议纪要')
            page.wait_for_timeout(120)
            spot_note = page.evaluate("() => (document.getElementById('spotlightList')?.textContent || '').includes('会议纪要')")
            page.keyboard.press('Escape')
            page.wait_for_timeout(100)
            spot_closed = page.evaluate("() => document.getElementById('spotlightMask').classList.contains('hidden')")
            print('[5] Global Spotlight (⌘K):', {'open': spot_open, 'vault': spot_vault, 'note': spot_note, 'closed': spot_closed}, flush=True)
            assert spot_open and spot_vault['hasHit'] and not spot_vault['leakedPassword'] and spot_note and spot_closed, 'Spotlight failed!'

            # 6. Verify PWA Whiteboard High-Res PNG & Vector SVG Export + Conflict Diff Modal
            page.evaluate("() => switchTab('whiteboards')")
            page.wait_for_timeout(300)
            wb_export_and_diff = page.evaluate('''async () => {
              // Create original board with 1 sticky
              await RacoonWb.createNewBoard();
              const origId = RacoonWb.getActiveBoardId();
              RacoonWb.promptRenameBoard(origId);
              document.getElementById('wbRenameInp').value = '架构设计板';
              await RacoonWb.commitRenameBoard(origId);
              RacoonWb.addNode('sticky');
              closeModal();

              // Intercept <a> click download to verify non-empty PNG & SVG blobs are generated cleanly!
              const downloads = [];
              const origClick = HTMLAnchorElement.prototype.click;
              HTMLAnchorElement.prototype.click = function() {
                downloads.push({ download: this.download, href: this.href });
              };
              try {
                await RacoonWb.exportBoardPng(2);
                await RacoonWb.exportBoardSvg();
              } finally {
                HTMLAnchorElement.prototype.click = origClick;
              }
              RacoonWb.closeBoard();

              // Create conflict copy board with 2 nodes
              await RacoonWb.createNewBoard();
              const cfId = RacoonWb.getActiveBoardId();
              RacoonWb.promptRenameBoard(cfId);
              document.getElementById('wbRenameInp').value = '架构设计板（冲突副本 12-05 00:15）';
              await RacoonWb.commitRenameBoard(cfId);
              RacoonWb.addNode('sticky'); closeModal();
              RacoonWb.addNode('shape'); closeModal();
              RacoonWb.closeBoard();
              await new Promise(r => setTimeout(r, 200));

              const hasDiffPill = document.querySelectorAll('.wbg-card .diff-chip-btn, .wbg-card button').length > 0 &&
                (document.getElementById('wbMount')?.textContent || '').includes('对比差异');
              await RacoonWb.openConflictDiffModal(cfId);
              await new Promise(r => setTimeout(r, 150));
              const diffModalTxt = document.getElementById('modalMask')?.textContent || '';
              // Resolve by keeping original & deleting conflict copy
              await RacoonWb.resolveConflictKeepOriginal(cfId);
              await new Promise(r => setTimeout(r, 200));
              const cfRemaining = RacoonWb.getConflictCount();
              return {
                downloadNames: downloads.map(d => d.download),
                hasPng: downloads.some(d => d.download.endsWith('.png') && d.href.startsWith('blob:')),
                hasSvg: downloads.some(d => d.download.endsWith('.svg') && d.href.startsWith('blob:')),
                hasDiffPill,
                hasDiffModal: diffModalTxt.includes('冲突') && diffModalTxt.includes('用此副本覆盖原件'),
                cfRemaining,
              };
            }''')
            print('[6] Whiteboard PNG/SVG export & conflict diff:', wb_export_and_diff, flush=True)
            assert wb_export_and_diff['hasPng'] and wb_export_and_diff['hasSvg'], f'Export failed: {wb_export_and_diff}'
            assert wb_export_and_diff['hasDiffPill'] and wb_export_and_diff['hasDiffModal'] and wb_export_and_diff['cfRemaining'] == 0, f'WB diff failed: {wb_export_and_diff}'

            assert len(errors) == 0, f'Page errors: {errors}'
            print('\n=== ALL v2.23.0 NEW FEATURE E2E TESTS (6/6): PASSED! ===', flush=True)
            browser.close()
    finally:
        srv.terminate()
        srv.wait(timeout=5)

if __name__ == '__main__':
    main()
