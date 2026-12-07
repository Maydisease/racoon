use std::collections::HashMap;

use sha2::{Digest, Sha256};

use super::generator::estimate_strength;
use super::types::{AuditEntry, AuditReport, ItemPayload};

const WEAK_SCORE_MAX: u8 = 2;
const OLD_AFTER_MS: u64 = 365 * 24 * 60 * 60 * 1000;

pub fn run(items: &[(String, ItemPayload)], now_ms: u64) -> AuditReport {
    let mut weak = Vec::new();
    let mut old = Vec::new();
    let mut by_password: HashMap<[u8; 32], Vec<AuditEntry>> = HashMap::new();

    let with_password = items.iter().filter(|(_, payload)| !payload.password.is_empty());
    for (id, payload) in with_password.clone() {
        let score = estimate_strength(&payload.password).score;
        let entry = || AuditEntry {
            id: id.clone(),
            title: payload.title.clone(),
            username: payload.username.clone(),
            score,
            password_changed_at: payload.password_changed_at,
        };
        if score <= WEAK_SCORE_MAX {
            weak.push(entry());
        }
        if payload.password_changed_at > 0 && now_ms.saturating_sub(payload.password_changed_at) > OLD_AFTER_MS {
            old.push(entry());
        }
        by_password.entry(Sha256::digest(payload.password.as_bytes()).into()).or_default().push(entry());
    }

    let mut reused: Vec<Vec<AuditEntry>> = by_password.into_values().filter(|group| group.len() > 1).collect();
    weak.sort_by(|a, b| a.score.cmp(&b.score).then_with(|| a.title.cmp(&b.title)));
    old.sort_by_key(|entry| entry.password_changed_at);
    reused.iter_mut().for_each(|group| group.sort_by(|a, b| a.title.cmp(&b.title)));
    reused.sort_by(|a, b| b.len().cmp(&a.len()).then_with(|| a[0].title.cmp(&b[0].title)));

    AuditReport { total: with_password.count(), weak, reused, old }
}
