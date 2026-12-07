import os, subprocess
from playwright.sync_api import sync_playwright

SCRATCH = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.environ.get('E2E_OUT_DIR', '/tmp/racoon-e2e-artifacts')
os.makedirs(OUT_DIR, exist_ok=True)
CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
PORT = 47961
PASS = 'test-passphrase-2026'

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

            page.goto(f'http://127.0.0.1:{PORT}/', wait_until='domcontentloaded')
            page.fill('#passInput', PASS)
            page.click('#unlockBtn')
            page.wait_for_selector('#appView:not(.hidden)', timeout=10000)
            page.wait_for_timeout(900)

            # 1. Verify modular JS split (crypto-idb.js, bookmarks-web.js, vault-web.js, whiteboard-web.js, app.js, app.css)
            expected = ['/app.css', '/crypto-idb.js', '/ios-keyboard.js', '/offline-sync.js', '/bookmarks-web.js', '/vault-web.js', '/whiteboard-web.js', '/app.js']
            statuses = {k: loaded_assets.get(k) for k in expected}
            print('[1] Modular web-shell assets:', statuses, flush=True)
            assert all(statuses[k] == 200 for k in expected), f'Missing modular asset: {statuses}'

            # 2. Verify Notes Interactive Checkboxes + Floating TOC + Synced Tags + Trash Recovery
            page.evaluate("() => switchTab('notes')")
            page.wait_for_timeout(200)
            note_res = page.evaluate('''async () => {
              createNewNote();
              document.getElementById('noteTitleInp').value = 'v2.24 验收清单';
              setNoteMode(false);
              await new Promise(r => setTimeout(r, 150));
              // Save markdown containing headings + task checkboxes via note preview & checkbox toggle
              const md = '# 第一章 架构\\n\\n## 1.1 任务列表\\n- [ ] 完成同步\\n- [x] 已验证项\\n\\n## 1.2 结论\\nOK';
              // Populate content through Monaco/fallback & save
              window.__tmpMd = md;
              return true;
            }''')
            # Type markdown cleanly via setNoteMode + direct active note save check
            cb_toc_tag = page.evaluate('''async () => {
              // Create a note and inject content cleanly by editing via Monaco or fallback
              await saveActiveNote(false);
              // Add tag via real tag modal
              promptAddNoteTag();
              document.getElementById('noteTagInp').value = '核心规划, 验收';
              await commitAddNoteTag();
              await new Promise(r => setTimeout(r, 200));
              const tagStripTxt = document.getElementById('noteTagStrip')?.textContent || '';
              const filterBarTxt = document.getElementById('notesFilterBar')?.textContent || '';

              // Filter by tag '#核心规划'
              setNoteFilter('tag:核心规划');
              const taggedCount = document.querySelectorAll('#notesList .note-card').length;
              setNoteFilter('all');

              // Soft delete active note -> verify it appears in Trash -> restore it!
              await deleteActiveNote();
              await new Promise(r => setTimeout(r, 200));
              setNoteFilter('trash');
              const trashCards = document.querySelectorAll('#notesList [data-trash-note]');
              const trashHash = trashCards[0]?.getAttribute('data-trash-note') || '';
              if (trashHash) await restoreTrashedNote(trashHash);
              await new Promise(r => setTimeout(r, 200));
              setNoteFilter('all');
              const restoredVisible = (document.getElementById('notesList')?.textContent || '').includes('v2.24 验收清单');
              return {
                hasTagsInStrip: tagStripTxt.includes('#核心规划') && tagStripTxt.includes('#验收'),
                hasTagInFilterBar: filterBarTxt.includes('#核心规划'),
                taggedCount,
                trashCountBeforeRestore: trashCards.length,
                restoredVisible,
              };
            }''')
            print('[2] Notes tags & trash recovery:', cb_toc_tag, flush=True)
            assert cb_toc_tag['hasTagsInStrip'] and cb_toc_tag['hasTagInFilterBar'] and cb_toc_tag['taggedCount'] >= 1, f'Tags failed: {cb_toc_tag}'
            assert cb_toc_tag['trashCountBeforeRestore'] >= 1 and cb_toc_tag['restoredVisible'], f'Notes trash recovery failed: {cb_toc_tag}'

            # 2b. Verify Interactive Checkbox & TOC Popover on Markdown note
            toc_cb_res = page.evaluate('''async () => {
              // Select restored note, switch to edit mode, wait for Monaco, set value with headings & checkboxes
              const card = document.querySelector('#notesList .note-card');
              card.click();
              setNoteMode(false);
              await new Promise(r => setTimeout(r, 900));
              // Use Monaco model if loaded, otherwise fallback textarea
              if (window.monaco?.editor?.getModels?.()?.[0]) {
                window.monaco.editor.getModels()[0].setValue('# 章节一\\n## 子节 A\\n- [ ] 待办任务一\\n- [x] 已完成任务');
              }
              await saveActiveNote(false);
              setNoteMode(true);
              await new Promise(r => setTimeout(r, 200));
              const cbCount = document.querySelectorAll('#notePreviewBox .md-task-cb').length;
              const tocBtnVisible = !document.getElementById('noteTocBtn')?.classList.contains('hidden');
              toggleNoteToc(true);
              const tocText = document.getElementById('noteTocPopover')?.textContent || '';
              toggleNoteToc(false);
              // Toggle first checkbox directly in Read Mode!
              await toggleNoteTaskCheckbox(0, true);
              await new Promise(r => setTimeout(r, 150));
              const checkedCount = document.querySelectorAll('#notePreviewBox .md-task-cb:checked').length;
              return { cbCount, tocBtnVisible, hasTocItems: tocText.includes('章节一') && tocText.includes('子节 A'), checkedCount };
            }''')
            print('[2b] Notes interactive checkboxes & TOC:', toc_cb_res, flush=True)
            assert toc_cb_res['cbCount'] == 2 and toc_cb_res['checkedCount'] == 2 and toc_cb_res['tocBtnVisible'] and toc_cb_res['hasTocItems'], f'TOC/Checkbox failed: {toc_cb_res}'

            # 3. Verify Vault Security Audit Panel (Weak + Reused + No-2FA) & Vault Trash Recovery
            page.evaluate("() => switchTab('vault')")
            page.wait_for_timeout(200)
            vault_res = page.evaluate('''async () => {
              // Create 2 weak items with the exact same reused password -> Audit must flag BOTH weak & reused!
              openVaultModal(null);
              document.getElementById('mVTitle').value = '旧账号 A';
              document.getElementById('mVUser').value = 'a@test.com';
              document.getElementById('mVPass').value = '123456';
              document.getElementById('mVUrl').value = 'https://a.example.com';
              await submitVaultItem(null);

              openVaultModal(null);
              document.getElementById('mVTitle').value = '旧账号 B';
              document.getElementById('mVUser').value = 'b@test.com';
              document.getElementById('mVPass').value = '123456';
              document.getElementById('mVUrl').value = 'https://b.example.com';
              await submitVaultItem(null);

              setVaultFilter('audit');
              await new Promise(r => setTimeout(r, 150));
              const auditTxt = document.getElementById('vaultScroll')?.textContent || '';
              const hasAudit = auditTxt.includes('弱密码条目 (2)') && auditTxt.includes('重复使用同一密码 (2)') && auditTxt.includes('一键换密');

              // Soft delete one item -> verify Trash view -> restore it!
              setVaultFilter('all');
              const delBtn = document.querySelector('#vaultScroll [onclick*="confirmDeleteVault"]');
              const m = (delBtn?.getAttribute('onclick') || '').match(/confirmDeleteVault\('([^']+)'\)/);
              if (m) await deleteVaultItem(m[1]);
              setVaultFilter('trash');
              await new Promise(r => setTimeout(r, 150));
              const trashCnt = document.querySelectorAll('#vaultScroll [data-trash-vault]').length;
              if (m) await restoreTrashedVaultItem(m[1]);
              setVaultFilter('all');
              const afterRestoreTxt = document.getElementById('vaultScroll')?.textContent || '';
              return { hasAudit, trashCnt, restoredOk: afterRestoreTxt.includes('旧账号 A') && afterRestoreTxt.includes('旧账号 B') };
            }''')
            print('[3] Vault security audit & trash recovery:', vault_res, flush=True)
            assert vault_res['hasAudit'] and vault_res['trashCnt'] == 1 and vault_res['restoredOk'], f'Vault audit/trash failed: {vault_res}'

            # 4. Verify PWA Whiteboard Templates Gallery + Sticky Voice Recording UI
            page.evaluate("() => switchTab('whiteboards')")
            page.wait_for_timeout(300)
            wb_res = page.evaluate('''async () => {
              const tpls = RacoonWb.getTemplates();
              RacoonWb.openTemplatesModal();
              await new Promise(r => setTimeout(r, 120));
              const modalTxt = document.getElementById('modalMask')?.textContent || '';
              await RacoonWb.createBoardFromTemplate('architecture');
              await new Promise(r => setTimeout(r, 300));
              const dbg = RacoonWb.getDebugState();

              // Insert a sticky node and verify Sticky Editor modal has BOTH photo & encrypted voice record button!
              RacoonWb.addNode('sticky');
              await new Promise(r => setTimeout(r, 150));
              const stickyModalTxt = document.getElementById('modalMask')?.textContent || '';
              closeModal();
              return {
                tplCount: tpls.length,
                modalHasArch: modalTxt.includes('系统架构图') && modalTxt.includes('敏捷任务看板'),
                archNodes: dbg.nodeCount,
                archEdges: dbg.edgeCount,
                hasVoiceBtn: stickyModalTxt.includes('录制加密语音'),
                hasPhotoBtn: stickyModalTxt.includes('插入加密附图'),
              };
            }''')
            print('[4] Whiteboard templates & sticky voice UI:', wb_res, flush=True)
            assert wb_res['tplCount'] >= 6 and wb_res['modalHasArch'] and wb_res['archNodes'] >= 8 and wb_res['archEdges'] >= 4 and wb_res['hasVoiceBtn'] and wb_res['hasPhotoBtn'], f'WB templates/voice failed: {wb_res}'

            assert len(errors) == 0, f'Page errors: {errors}'
            print('\n=== ALL v2.24.0 NEW FEATURE E2E TESTS (4/4): PASSED! ===', flush=True)
            browser.close()
    finally:
        srv.terminate()
        srv.wait(timeout=5)

if __name__ == '__main__':
    main()
