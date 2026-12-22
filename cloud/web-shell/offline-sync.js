// Racoon Cloud Offline-First Encrypted Outbox, Lossless Yjs Conflict Merge & Foreground Reconnect Module
// Extracted & upgraded from app.js (v2.30.0 modular web-shell) — zero undeclared globals (AST scope guarded).
(function (global) {
  'use strict';
  const _t = (k, p) => (window.RacoonI18n ? window.RacoonI18n.t(k, p) : k);

  function createController(deps) {
    const {
      $, state, idbCache, apiFetch, encryptRecord, decryptRecord,
      setCloudOnlineState, updateMobileHeader, showToast,
      publishWebSyncSignal, refreshQuota, refreshCacheStats,
      setActiveNoteContent, applyMergedNoteToEditor, syncFromCloud, reconnectCollabOnResume,
    } = deps;

    const localWriterSessionId =
      (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : `ws-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    // Strict per-entity serialization queue: prevents concurrent pushes for the same note/entity
    // from sending identical stale base_rev and self-conflicting on slow cellular/5G networks!
    const entityPushChains = new Map();
    const lastLivePushTsByKey = new Map();
    function serializeEntityOp(key, fn) {
      const prev = entityPushChains.get(key) || Promise.resolve();
      const next = prev.catch(() => {}).then(fn);
      entityPushChains.set(key, next);
      const cleanup = () => {
        if (entityPushChains.get(key) === next) entityPushChains.delete(key);
      };
      next.then(cleanup, cleanup);
      return next;
    }

    function isOfflinePushError(err) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
      const msg = String(err?.message || err || '');
      return /Failed to fetch|NetworkError|Load failed|fetch|HTTP 50[234]|timeout|network|offline/i.test(msg);
    }

    function normalizeAssetHash(raw) {
      const s = String(raw || '').trim().toLowerCase();
      return /^[a-f0-9]{16,128}$/.test(s) ? s : '';
    }

    function extractEntityAssetRefs(entityType, obj, deleted) {
      if (entityType !== 'note' && entityType !== 'whiteboard' && entityType !== 'whiteboard_snapshot' && entityType !== 'vault_layout') {
        return null;
      }
      if (deleted || !obj || typeof obj !== 'object') return [];
      const set = new Set();
      const ov = normalizeAssetHash(obj.__r2_overflow_hash);
      if (ov) set.add(ov);

      if (entityType === 'note') {
        const th = normalizeAssetHash(obj.thumb_hash);
        if (th) set.add(th);
        const content = String(obj.content || '');
        if (content) {
          const mdRe = /!\[[^\]]*\]\(([^)\n]+)\)/g;
          let m;
          while ((m = mdRe.exec(content))) {
            let target = String(m[1] || '').trim().replace(/^<|>$/g, '');
            const sp = target.search(/\s+["']/);
            if (sp > 0) target = target.slice(0, sp).trim();
            target = target.replace(/^racoon-asset:\/\/localhost\/note(?:-thumb)?\//i, '').replace(/^\/+/, '').split(/[?#]/)[0];
            const h = normalizeAssetHash(target);
            if (h) set.add(h);
          }
          const imgRe = /<img\b[^>]*?\bsrc=["']([^"']+)["'][^>]*>/gi;
          while ((m = imgRe.exec(content))) {
            const target = String(m[1] || '').trim().replace(/^racoon-asset:\/\/localhost\/note(?:-thumb)?\//i, '').replace(/^\/+/, '').split(/[?#]/)[0];
            const h = normalizeAssetHash(target);
            if (h) set.add(h);
          }
        }
      } else if (entityType === 'whiteboard' || entityType === 'whiteboard_snapshot') {
        if (typeof obj.doc_json === 'string' && obj.doc_json) {
          try {
            const doc = JSON.parse(obj.doc_json);
            const visit = (node) => {
              if (!node || typeof node !== 'object') return;
              if (Array.isArray(node)) { node.forEach(visit); return; }
              for (const [k, v] of Object.entries(node)) {
                if ((k === 'assetId' || k === 'asset_id') && typeof v === 'string' && v.trim()) {
                  const meta = state.wbAssetMetas?.get?.(v.trim());
                  const sha = normalizeAssetHash(meta?.sha256);
                  if (sha) set.add(sha);
                } else if (v && typeof v === 'object') {
                  visit(v);
                }
              }
            };
            visit(doc);
          } catch {}
        }
      }
      return Array.from(set);
    }

    async function enqueueOfflineRecord(entityType, entityId, deleted, updatedAt, ciphertext_b64, baseRev, hasYjs, assetRefs) {
      const key = `${entityType}:${entityId}`;
      await idbCache.putOutbox({
        k: key,
        entity_type: entityType,
        entity_id: entityId,
        deleted: Boolean(deleted),
        updated_at: updatedAt,
        ciphertext_b64,
        base_rev: baseRev,
        has_yjs: Boolean(hasYjs),
        asset_refs: Array.isArray(assetRefs) ? assetRefs : null,
        salt_b64: state.saltB64 || '',
      });
      await idbCache.putRecordsAndRev(
        [{ entity_type: entityType, entity_id: entityId, deleted: Boolean(deleted), rev: state.latestRev, updated_at: updatedAt, ciphertext_b64 }],
        state.latestRev,
        state.saltB64
      );
      state.outboxCount = await idbCache.countOutbox(state.saltB64);
      setCloudOnlineState('offline');
      updateMobileHeader();
    }

    // Losslessly merge a local note payload with a remote conflicting note ciphertext via Yjs CRDT!
    async function mergeNoteConflictAndPush(entityId, localObj, cf, fallbackUpdatedAt, baseRev, editMeta = null) {
      let payloadObj = localObj;
      let mergedApplied = false;
      let remoteYjsB64 = '';
      const localSnapContent = String(localObj?.content ?? '');
      const localSnapTitle = String(localObj?.title ?? '');
      const localSnapYjsB64 = String(localObj?.yjs_state_b64 ?? '');
      let skipStaleOverwrite = false;

      if (payloadObj && !cf.deleted && cf.ciphertext_b64) {
        try {
          const remoteObj = await decryptRecord('note', entityId, cf.ciphertext_b64);
          if (remoteObj && !remoteObj.is_delete) {
            const isSameSession =
              Boolean(remoteObj.__writer_session) &&
              remoteObj.__writer_session === localWriterSessionId;
            const sameSessionOlder =
              isSameSession &&
              Number(remoteObj.update_date || 0) <= Number(payloadObj.update_date || fallbackUpdatedAt);
            const sameSessionNewer =
              isSameSession &&
              Number(remoteObj.update_date || 0) > Number(payloadObj.update_date || fallbackUpdatedAt);
            const identicalText =
              String(remoteObj.content ?? '') === localSnapContent &&
              String(remoteObj.title ?? '') === localSnapTitle;

            if (sameSessionNewer) {
              // Server already holds a newer snapshot from this exact browser tab (e.g. stale outbox retry).
              // Do NOT overwrite the newer server copy or merge/duplicate our own edits.
              skipStaleOverwrite = true;
              payloadObj = remoteObj;
            } else if (!sameSessionOlder && !identicalText && remoteObj.yjs_state_b64 && payloadObj.yjs_state_b64 && window.RacoonCollab?.mergeOfflineNoteYjsStates) {
              remoteYjsB64 = String(remoteObj.yjs_state_b64 || '');
              const merged = window.RacoonCollab.mergeOfflineNoteYjsStates(
                payloadObj.yjs_state_b64,
                remoteObj.yjs_state_b64
              );
              if (merged && (merged.content.trim() || (!payloadObj.content?.trim() && !remoteObj.content?.trim()))) {
                const mergedTitle = (merged.title || payloadObj.title || remoteObj.title || _t('common.untitledNote')).trim();
                const remoteActuallyChanged =
                  merged.content !== localSnapContent || mergedTitle !== localSnapTitle;
                payloadObj = {
                  ...payloadObj,
                  title: mergedTitle,
                  content: merged.content,
                  desc: merged.content.replace(/\s+/g, ' ').slice(0, 120),
                  yjs_state_b64: merged.yjs_state_b64,
                  update_date: Math.max(fallbackUpdatedAt, Number(remoteObj.update_date || 0)) + 1,
                };
                if (remoteActuallyChanged) {
                  mergedApplied = true;
                }
              }
            }
          }
        } catch {}
      }
      if (skipStaleOverwrite) {
        const serverRev = Number(cf.server_rev ?? baseRev);
        return {
          res: { applied: [{ rev: serverRev }], latest_rev: Math.max(state.latestRev, serverRev) },
          ciphertext_b64: cf.ciphertext_b64,
          updatedAt: Number(payloadObj?.update_date || fallbackUpdatedAt),
          mergedApplied: false,
          payloadObj,
        };
      }
      const nextCipher = await encryptRecord('note', entityId, payloadObj);
      const mergedAssetRefs = extractEntityAssetRefs('note', payloadObj, false);
      const res = await apiFetch('/api/sync/push', {
        method: 'POST',
        body: JSON.stringify({
          mutations: [{
            entity_type: 'note',
            entity_id: entityId,
            deleted: false,
            updated_at: payloadObj?.update_date || fallbackUpdatedAt,
            ciphertext_b64: nextCipher,
            base_rev: Number(cf.server_rev ?? baseRev),
            force: true,
            ...(Array.isArray(mergedAssetRefs) ? { asset_refs: mergedAssetRefs } : {}),
          }],
        }),
      });
      if (mergedApplied) {
        if (typeof applyMergedNoteToEditor === 'function') {
          const applied = applyMergedNoteToEditor({
            entityId,
            title: payloadObj.title,
            content: payloadObj.content,
            mergedYjsB64: payloadObj.yjs_state_b64 || '',
            remoteYjsB64,
            localSnapContent,
            localSnapTitle,
            localSnapYjsB64,
            editGen: editMeta?.editGen,
          });
          if (applied) showToast(_t('sync.mergedMultiDevice'));
        } else if (state.activeNoteHash === entityId) {
          if ($('noteTitleInp') && $('noteTitleInp').value !== payloadObj.title) {
            $('noteTitleInp').value = payloadObj.title;
          }
          if (typeof setActiveNoteContent === 'function') {
            setActiveNoteContent(payloadObj.content, true);
          }
          showToast(_t('sync.mergedMultiDevice'));
        }
      }
      return {
        res,
        ciphertext_b64: nextCipher,
        updatedAt: payloadObj?.update_date || fallbackUpdatedAt,
        mergedApplied,
        payloadObj,
      };
    }

    let flushingOutbox = false;
    async function flushOfflineOutbox(silent = false) {
      if (flushingOutbox || !state.authProof || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 0;
      flushingOutbox = true;
      let flushed = 0;
      let mergedCount = 0;
      try {
        const pending = await idbCache.getOutbox(state.saltB64);
        state.outboxCount = pending.length;
        if (pending.length === 0) return 0;

        for (const item of pending) {
          try {
            await serializeEntityOp(item.k, async () => {
              // Re-check INSIDE the per-entity lock: if a newer live pushMutation already succeeded
              // (or deleted this outbox item) while flushOfflineOutbox was waiting on getOutbox/lock,
              // NEVER replay the stale outbox snapshot over the newer server record!
              const latestLiveTs = Number(lastLivePushTsByKey.get(item.k) || 0);
              const itemTs = Number(item.updated_at || 0);
              if (latestLiveTs >= itemTs && latestLiveTs > 0) {
                await idbCache.deleteOutbox(item.k);
                return;
              }
              const currentOutbox = await idbCache.getOutbox(state.saltB64);
              const stillQueued = currentOutbox.find((x) => x.k === item.k);
              if (!stillQueued || Number(stillQueued.updated_at || 0) !== itemTs) {
                return;
              }

              const effectiveBaseRev = Number(item.base_rev ?? state.cursorMap.get(item.k) ?? -1);
              // For offline note edits with Yjs state, attempt optimistic conflict-checked push FIRST
              // so concurrent Desktop edits are losslessly merged via Yjs CRDT instead of overwritten!
              const canTryYjsMerge = item.entity_type === 'note' && !item.deleted && Boolean(item.ciphertext_b64) && effectiveBaseRev >= 0;
              let finalCipher = item.ciphertext_b64 || '';
              let finalUpdatedAt = Number(item.updated_at || Date.now());
              let res = await apiFetch('/api/sync/push', {
                method: 'POST',
                body: JSON.stringify({
                  mutations: [{
                    entity_type: item.entity_type,
                    entity_id: item.entity_id,
                    deleted: Boolean(item.deleted),
                    updated_at: finalUpdatedAt,
                    ciphertext_b64: finalCipher,
                    base_rev: effectiveBaseRev,
                    force: !canTryYjsMerge,
                    ...(Array.isArray(item.asset_refs) ? { asset_refs: item.asset_refs } : {}),
                  }],
                }),
              });

              if (canTryYjsMerge && Array.isArray(res.conflicts) && res.conflicts.length > 0) {
                const localObj = await decryptRecord('note', item.entity_id, item.ciphertext_b64).catch(() => null);
                const merged = await mergeNoteConflictAndPush(item.entity_id, localObj, res.conflicts[0], finalUpdatedAt, effectiveBaseRev, null);
                res = merged.res;
                finalCipher = merged.ciphertext_b64;
                finalUpdatedAt = merged.updatedAt;
                if (merged.mergedApplied) mergedCount += 1;
              }

              const appliedRev = res.applied?.[0]?.rev ?? res.latest_rev ?? state.latestRev;
              if (res.latest_rev > state.latestRev) state.latestRev = res.latest_rev;
              if (res.applied?.[0]) state.cursorMap.set(item.k, res.applied[0].rev);
              await idbCache.deleteOutbox(item.k);
              await idbCache.putRecordsAndRev(
                [{ entity_type: item.entity_type, entity_id: item.entity_id, deleted: Boolean(item.deleted), rev: appliedRev, updated_at: finalUpdatedAt, ciphertext_b64: finalCipher }],
                state.latestRev,
                state.saltB64
              );
              if (String(item.entity_type || '').startsWith('bookmark_')) {
                publishWebSyncSignal('bookmark', appliedRev);
              } else if (item.entity_type === 'vault_item') {
                publishWebSyncSignal('vault', appliedRev);
              }
              flushed += 1;
            });
          } catch (err) {
            if (isOfflinePushError(err)) break;
            // Non-network permanent error (e.g. malformed payload) -> stop loop safely without discarding item silently
            break;
          }
        }
        state.outboxCount = await idbCache.countOutbox(state.saltB64);
        if (flushed > 0) {
          if ($('revBadge')) $('revBadge').textContent = `#${state.latestRev}`;
          if ($('mobileRevBadge')) $('mobileRevBadge').textContent = `#${state.latestRev}`;
          updateMobileHeader();
          if (!silent) {
            showToast(mergedCount > 0 ? _t('sync.flushedMerged', { flushed, merged: mergedCount }) : _t('sync.flushedSimple', { flushed }));
          }
          void refreshCacheStats();
        }
        return flushed;
      } finally {
        flushingOutbox = false;
      }
    }

    async function pushMutation(entityType, entityId, obj, deleted = false, editMeta = null) {
      const key = `${entityType}:${entityId}`;
      return serializeEntityOp(key, async () => {
        const updatedAt = Date.now();
        // Read baseRev INSIDE serialized lock so sequential pushes for the same entity
        // always see the latest server rev applied by the immediately preceding push!
        const baseRev = state.cursorMap.get(key) ?? -1;
        const canOptimisticYjsMerge =
          entityType === 'note' && !deleted && Boolean(obj?.yjs_state_b64) && baseRev >= 0;

        let payloadObj =
          entityType === 'note' && !deleted && obj && typeof obj === 'object'
            ? { ...obj, __writer_session: localWriterSessionId }
            : obj;
        let ciphertext_b64 = deleted ? '' : await encryptRecord(entityType, entityId, payloadObj);
        const assetRefs = extractEntityAssetRefs(entityType, payloadObj, deleted);

        // Fast-path (<5ms): when browser knows it's offline, enqueue straight into encrypted IndexedDB Outbox!
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          await enqueueOfflineRecord(entityType, entityId, deleted, updatedAt, ciphertext_b64, baseRev, Boolean(obj?.yjs_state_b64), assetRefs);
          showToast(_t('sync.queuedOffline'));
          return;
        }

        let res;
        try {
          res = await apiFetch('/api/sync/push', {
            method: 'POST',
            body: JSON.stringify({
              mutations: [{
                entity_type: entityType,
                entity_id: entityId,
                deleted,
                updated_at: updatedAt,
                ciphertext_b64,
                base_rev: baseRev,
                force: !canOptimisticYjsMerge,
                ...(Array.isArray(assetRefs) ? { asset_refs: assetRefs } : {}),
              }],
            }),
          });
        } catch (err) {
          if (isOfflinePushError(err)) {
            await enqueueOfflineRecord(entityType, entityId, deleted, updatedAt, ciphertext_b64, baseRev, Boolean(obj?.yjs_state_b64), assetRefs);
            showToast(_t('sync.queuedOffline'));
            return;
          }
          throw err;
        }

        if (canOptimisticYjsMerge && Array.isArray(res.conflicts) && res.conflicts.length > 0) {
          const merged = await mergeNoteConflictAndPush(entityId, payloadObj, res.conflicts[0], updatedAt, baseRev, editMeta);
          res = merged.res;
          ciphertext_b64 = merged.ciphertext_b64;
          if (obj && typeof obj === 'object') {
            obj.update_date = merged.updatedAt;
            if (merged.mergedApplied && merged.payloadObj) {
              obj.title = merged.payloadObj.title;
              obj.content = merged.payloadObj.content;
              obj.desc = merged.payloadObj.desc;
              obj.yjs_state_b64 = merged.payloadObj.yjs_state_b64;
            }
          }
        }

        const appliedRev = res.applied?.[0]?.rev ?? res.latest_rev ?? state.latestRev;
        if (res.latest_rev > state.latestRev) state.latestRev = res.latest_rev;
        if (res.applied?.[0]) state.cursorMap.set(key, res.applied[0].rev);
        const committedTs = Number(payloadObj?.update_date || updatedAt);
        if (committedTs > Number(lastLivePushTsByKey.get(key) || 0)) {
          lastLivePushTsByKey.set(key, committedTs);
        }
        // Clear any stale outbox entry for this entity now that live push succeeded!
        if (state.outboxCount > 0) {
          await idbCache.deleteOutbox(key);
          state.outboxCount = await idbCache.countOutbox(state.saltB64);
        }
        await idbCache.putRecordsAndRev(
          [{ entity_type: entityType, entity_id: entityId, deleted, rev: appliedRev, updated_at: payloadObj?.update_date || updatedAt, ciphertext_b64 }],
          state.latestRev,
          state.saltB64
        );
        if ($('revBadge')) $('revBadge').textContent = `#${state.latestRev}`;
        if ($('mobileRevBadge')) $('mobileRevBadge').textContent = `#${state.latestRev}`;
        if (String(entityType || '').startsWith('bookmark_')) {
          publishWebSyncSignal('bookmark', appliedRev);
        } else if (entityType === 'vault_item') {
          publishWebSyncSignal('vault', appliedRev);
        }
        void refreshQuota();
        void refreshCacheStats();
      });
    }

    let hiddenSinceTs = 0;
    function markAppBackgrounded() {
      hiddenSinceTs = Date.now();
    }

    function onForegroundNetworkResume() {
      const awayMs = hiddenSinceTs ? (Date.now() - hiddenSinceTs) : 0;
      hiddenSinceTs = 0;
      if (!state.authProof) return;
      if (typeof reconnectCollabOnResume === 'function') reconnectCollabOnResume();
      void flushOfflineOutbox(true).then((flushed) => {
        if ((flushed > 0 || awayMs > 15000) && typeof navigator !== 'undefined' && navigator.onLine !== false) {
          void syncFromCloud(true);
        }
      });
    }

    return {
      isOfflinePushError,
      flushOfflineOutbox,
      pushMutation,
      markAppBackgrounded,
      onForegroundNetworkResume,
      getWriterSessionId: () => localWriterSessionId,
    };
  }

  global.RacoonOfflineSyncFactory = { createController };
})(window);
