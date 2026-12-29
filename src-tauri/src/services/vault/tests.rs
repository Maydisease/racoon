use std::path::PathBuf;
use std::time::Instant;

use chrono::TimeZone;

use super::*;
use crate::model::vault as store;
use types::CustomField;

const TEST_KDF: KdfParams = KdfParams { m_kib: 64, t: 1, p: 1 };
const MASTER: &str = "correct horse battery staple";
const NOW: u64 = 1_700_000_000_000;
const DAY_MS: u64 = 24 * 60 * 60 * 1000;

struct TempVault {
    dir: PathBuf,
}

impl TempVault {
    fn new() -> Self {
        let dir = std::env::temp_dir().join(format!("racoon-vault-test-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        Self { dir }
    }

    fn path(&self) -> PathBuf {
        self.dir.join("vault.sqlite3")
    }

    fn backups(&self) -> PathBuf {
        self.dir.join("vault_backups")
    }

    fn ready() -> (Self, Session, Connection) {
        let vault = Self::new();
        let (session, _) = setup(&vault.path(), MASTER, false, TEST_KDF, NOW).unwrap();
        let conn = store::open(&vault.path()).unwrap();
        (vault, session, conn)
    }
}

impl Drop for TempVault {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

fn login(title: &str, username: &str, password: &str) -> ItemInput {
    let mut input = ItemInput::default();
    input.title = title.to_string();
    input.username = username.to_string();
    input.password = password.to_string();
    input
}

fn with_id(mut input: ItemInput, id: &str) -> ItemInput {
    input.id = Some(id.to_string());
    input
}

fn contains_bytes(haystack: &[u8], needle: &str) -> bool {
    haystack.windows(needle.len()).any(|window| window == needle.as_bytes())
}

#[test]
fn seal_open_roundtrip_and_tamper_detection() {
    let key = crypto::generate_key();
    let (nonce, ciphertext) = crypto::seal(&key, b"aad", b"secret payload").unwrap();
    assert_eq!(crypto::open(&key, b"aad", &nonce, &ciphertext).unwrap().as_slice(), b"secret payload");
    assert_eq!(ciphertext.len(), b"secret payload".len() + 16);

    assert!(crypto::open(&key, b"other aad", &nonce, &ciphertext).is_none());
    assert!(crypto::open(&crypto::generate_key(), b"aad", &nonce, &ciphertext).is_none());
    assert!(crypto::open(&key, b"aad", &nonce[..12], &ciphertext).is_none());
    for index in 0..ciphertext.len() {
        let mut tampered = ciphertext.clone();
        tampered[index] ^= 0x01;
        assert!(crypto::open(&key, b"aad", &nonce, &tampered).is_none(), "flipped byte {index} went undetected");
    }
    let mut bad_nonce = nonce.clone();
    bad_nonce[0] ^= 0x01;
    assert!(crypto::open(&key, b"aad", &bad_nonce, &ciphertext).is_none());
}

#[test]
fn seal_uses_fresh_nonce_every_time() {
    let key = crypto::generate_key();
    let (nonce_a, ciphertext_a) = crypto::seal(&key, b"", b"same plaintext").unwrap();
    let (nonce_b, ciphertext_b) = crypto::seal(&key, b"", b"same plaintext").unwrap();
    assert_eq!(nonce_a.len(), crypto::NONCE_LEN);
    assert_ne!(nonce_a, nonce_b);
    assert_ne!(ciphertext_a, ciphertext_b);
}

#[test]
fn xchacha20poly1305_matches_ietf_draft_vector() {
    let key = Zeroizing::new(core::array::from_fn::<u8, 32, _>(|i| 0x80 + i as u8));
    let nonce: Vec<u8> = (0x40..0x58).collect();
    let aad = [0x50, 0x51, 0x52, 0x53, 0xc0, 0xc1, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7];
    let plaintext = b"Ladies and Gentlemen of the class of '99: If I could offer you only one tip for the future, sunscreen would be it.";
    let expected_tag = [0xc0, 0x87, 0x59, 0x24, 0xc1, 0xc7, 0x98, 0x79, 0x47, 0xde, 0xaf, 0xd8, 0x78, 0x0a, 0xcf, 0x49];
    let expected_start = [0xbd, 0x6d, 0x17, 0x9d, 0x3e, 0x83, 0xd4, 0x3b, 0x95, 0x76, 0x57, 0x94, 0x93, 0xc0, 0xe9, 0x39];

    use chacha20poly1305::aead::{Aead, KeyInit, Payload};
    let cipher = chacha20poly1305::XChaCha20Poly1305::new(key.as_slice().into());
    let ciphertext = cipher.encrypt(chacha20poly1305::XNonce::from_slice(&nonce), Payload { msg: plaintext, aad: &aad }).unwrap();
    assert_eq!(&ciphertext[..16], &expected_start);
    assert_eq!(&ciphertext[plaintext.len()..], &expected_tag);
    assert_eq!(crypto::open(&key, &aad, &nonce, &ciphertext).unwrap().as_slice(), plaintext);
}

#[test]
fn key_derivation_is_deterministic_and_salted() {
    let salt_a = [1u8; crypto::SALT_LEN];
    let salt_b = [2u8; crypto::SALT_LEN];
    let derived = crypto::derive_key(b"password", &salt_a, TEST_KDF).unwrap();
    assert_eq!(*derived, *crypto::derive_key(b"password", &salt_a, TEST_KDF).unwrap());
    assert_ne!(*derived, *crypto::derive_key(b"password", &salt_b, TEST_KDF).unwrap());
    assert_ne!(*derived, *crypto::derive_key(b"passwore", &salt_a, TEST_KDF).unwrap());
    assert_ne!(*derived, *crypto::derive_key(b"password", &salt_a, KdfParams { t: 2, ..TEST_KDF }).unwrap());
    assert_ne!(*derived, [0u8; crypto::KEY_LEN]);
}

#[test]
fn argon2id_matches_reference_vector() {
    let derived = crypto::derive_key(b"password", b"somesalt", KdfParams { m_kib: 65536, t: 2, p: 1 }).unwrap();
    let hex: String = derived.iter().map(|byte| format!("{byte:02x}")).collect();
    assert_eq!(hex, "09316115d5cf24ed5a15a31a3ba326e5cf32edc24702987c02b6566f61913cf7");
}

#[test]
fn rejects_out_of_range_kdf_params() {
    for params in [
        KdfParams { m_kib: 0, t: 1, p: 1 },
        KdfParams { m_kib: 4 * 1024 * 1024, t: 1, p: 1 },
        KdfParams { m_kib: 64, t: 0, p: 1 },
        KdfParams { m_kib: 64, t: 1000, p: 1 },
        KdfParams { m_kib: 64, t: 1, p: 64 },
    ] {
        assert!(matches!(crypto::derive_key(b"password", &[0u8; 16], params), Err(VaultError::Corrupted)), "{params:?}");
    }
}

#[test]
fn recovery_key_format_and_normalisation() {
    let key = crypto::generate_recovery_key();
    let groups: Vec<&str> = key.split('-').collect();
    assert_eq!(groups.len(), 8);
    assert!(groups.iter().all(|group| group.len() == 4 && group.chars().all(|c| c.is_ascii_uppercase() || ('2'..='7').contains(&c))));
    assert_ne!(*key, *crypto::generate_recovery_key());

    let normalized = crypto::normalize_recovery_key(&key);
    assert_eq!(normalized.len(), 32);
    let sloppy = format!("  {}  ", key.to_lowercase().replace('-', " - "));
    assert_eq!(*crypto::normalize_recovery_key(&sloppy), *normalized);
}

#[test]
fn setup_initialises_once() {
    let vault = TempVault::new();
    assert!(!is_initialized(&vault.path()).unwrap());
    assert!(matches!(unlock(&vault.path(), MASTER), Err(VaultError::NotInitialized)));
    assert!(!vault.path().exists(), "probing must not create the vault file");

    assert!(matches!(setup(&vault.path(), "short", false, TEST_KDF, NOW), Err(VaultError::Invalid(_))));
    assert!(matches!(setup(&vault.path(), "Ab1!cdefghi", false, TEST_KDF, NOW), Err(VaultError::Invalid(_))));
    assert!(matches!(setup(&vault.path(), "123456789012", false, TEST_KDF, NOW), Err(VaultError::Invalid(_))));
    assert!(matches!(setup(&vault.path(), "aaaaaaaaaaaa", false, TEST_KDF, NOW), Err(VaultError::Invalid(_))));
    assert!(!is_initialized(&vault.path()).unwrap());

    let (_, recovery) = setup(&vault.path(), MASTER, false, TEST_KDF, NOW).unwrap();
    assert!(recovery.is_none());
    assert!(is_initialized(&vault.path()).unwrap());
    assert!(!has_recovery(&vault.path()).unwrap());
    assert!(matches!(setup(&vault.path(), MASTER, false, TEST_KDF, NOW), Err(VaultError::AlreadyInitialized)));
}

#[test]
fn setup_refuses_to_overwrite_leftover_ciphertext() {
    let (vault, session, conn) = TempVault::ready();
    let id = save(&conn, &session, login("Orphan", "", "orphan-password"), NOW).unwrap();
    conn.execute("DELETE FROM vault_keyslot WHERE kind = ?1", [store::SLOT_PASSWORD]).unwrap();
    assert!(!is_initialized(&vault.path()).unwrap());
    assert!(matches!(setup(&vault.path(), MASTER, true, TEST_KDF, NOW), Err(VaultError::Corrupted)));
    assert_eq!(*read_field(&conn, &session, &id, "password", 0).unwrap().0, "orphan-password");

    let with_recovery_only = TempVault::new();
    setup(&with_recovery_only.path(), MASTER, true, TEST_KDF, NOW).unwrap();
    store::open(&with_recovery_only.path()).unwrap().execute("DELETE FROM vault_keyslot WHERE kind = ?1", [store::SLOT_PASSWORD]).unwrap();
    assert!(matches!(setup(&with_recovery_only.path(), MASTER, false, TEST_KDF, NOW), Err(VaultError::Corrupted)));
    assert!(has_recovery(&with_recovery_only.path()).unwrap());
}

#[cfg(unix)]
#[test]
fn vault_file_is_owner_only() {
    use std::os::unix::fs::PermissionsExt;
    let (vault, _, _) = TempVault::ready();
    assert_eq!(std::fs::metadata(vault.path()).unwrap().permissions().mode() & 0o777, 0o600);
}

#[test]
fn unlock_requires_the_exact_master_password() {
    let (vault, session, conn) = TempVault::ready();
    let id = save(&conn, &session, login("GitHub", "octocat", "hunter2-hunter2"), NOW).unwrap();

    for wrong in ["", "correct horse battery stapl", "Correct horse battery staple", "correct horse battery staple "] {
        assert!(matches!(unlock(&vault.path(), wrong), Err(VaultError::WrongPassword)), "{wrong:?} should be rejected");
    }
    let reopened = unlock(&vault.path(), MASTER).unwrap();
    assert_eq!(*read_field(&conn, &reopened, &id, "password", 0).unwrap().0, "hunter2-hunter2");
}

#[test]
fn touch_id_slot_unlocks_only_with_its_secret_and_unchanged_fingerprints() {
    let (vault, session, conn) = TempVault::ready();
    let id = save(&conn, &session, login("GitHub", "octocat", "hunter2-hunter2"), NOW).unwrap();
    let secret = crypto::random_bytes::<32>();
    let fingers = b"enrolled-fingers-v1";
    assert!(!has_touch_id(&vault.path()).unwrap());

    enable_touch_id(&conn, &session, &secret, fingers, NOW).unwrap();
    assert!(has_touch_id(&vault.path()).unwrap());
    assert!(!contains_bytes(&std::fs::read(vault.path()).unwrap(), std::str::from_utf8(&secret).unwrap_or("\u{0}never")));
    let reopened = unlock_touch_id(&vault.path(), &secret, fingers).unwrap().unwrap();
    assert_eq!(*read_field(&conn, &reopened, &id, "password", 0).unwrap().0, "hunter2-hunter2");
    assert!(matches!(unlock_touch_id(&vault.path(), &crypto::random_bytes::<32>(), fingers), Err(VaultError::Corrupted)));

    change_master_password(&vault.path(), MASTER, "a brand new master password", TEST_KDF, NOW).unwrap();
    assert!(unlock_touch_id(&vault.path(), &secret, fingers).unwrap().is_some(), "changing the master password keeps Touch ID working");

    assert!(unlock_touch_id(&vault.path(), &secret, b"enrolled-fingers-v2").unwrap().is_none());
    assert!(!has_touch_id(&vault.path()).unwrap(), "a fingerprint change removes the Touch ID slot");
    assert!(unlock_touch_id(&vault.path(), &secret, fingers).unwrap().is_none());

    enable_touch_id(&conn, &session, &secret, fingers, NOW).unwrap();
    disable_touch_id(&conn).unwrap();
    assert!(!has_touch_id(&vault.path()).unwrap());
    assert!(unlock(&vault.path(), "a brand new master password").is_ok());
}

#[test]
fn list_decrypts_large_vaults_in_parallel_and_keeps_row_order() {
    let (_vault, session, conn) = TempVault::ready();
    let count = PARALLEL_MIN_ITEMS * 2 + 137;
    seed_test_items(&conn, &session, count, NOW).unwrap();
    save(&conn, &session, login("Hand made", "me", "hunter2-hunter2"), NOW).unwrap();

    let rows = store::items_all(&conn).unwrap();
    let expected: Vec<(String, String)> = rows.iter().map(|row| (row.id.clone(), open_item(&session, row).unwrap().title.clone())).collect();
    let listed: Vec<(String, String)> = list(&conn, &session).unwrap().into_iter().map(|item| (item.id, item.title)).collect();
    assert_eq!(listed.len(), count + 1);
    assert_eq!(listed, expected);

    let victim = &rows[rows.len() - 3].id;
    conn.execute("UPDATE vault_item SET ciphertext = x'00' WHERE id = ?1", rusqlite::params![victim]).unwrap();
    assert!(matches!(list(&conn, &session), Err(VaultError::Corrupted)), "one unreadable row must fail the whole list");
}

#[test]
fn item_lifecycle() {
    let (_vault, session, conn) = TempVault::ready();
    let mut input = login("  GitHub  ", " octocat ", "hunter2-hunter2");
    input.urls = vec![" https://www.github.com/login ".to_string(), String::new(), "https://www.github.com/login".to_string()];
    input.notes = "recovery codes: 1111 2222".to_string();
    input.totp = " GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ ".to_string();
    input.fields = vec![
        CustomField { label: "PIN".to_string(), value: "4321".to_string(), hidden: true },
        CustomField { label: "Plan".to_string(), value: "Pro".to_string(), hidden: false },
        CustomField::default(),
    ];
    input.tags = vec!["dev".to_string(), " dev ".to_string(), "work".to_string()];
    let id = save(&conn, &session, input, NOW).unwrap();

    let summaries = list(&conn, &session).unwrap();
    assert_eq!(summaries.len(), 1);
    let summary = &summaries[0];
    assert_eq!((summary.title.as_str(), summary.username.as_str(), summary.host.as_str()), ("GitHub", "octocat", "github.com"));
    assert_eq!(summary.tags, ["dev", "work"]);
    assert!(summary.has_password && summary.has_totp && !summary.favorite);
    assert_eq!((summary.created_at, summary.updated_at, summary.deleted_at), (NOW, NOW, None));

    let item = detail(&conn, &session, &id).unwrap();
    assert_eq!(item.summary.urls, ["https://www.github.com/login"]);
    assert_eq!(item.summary.fields.len(), 2);
    assert_eq!((item.summary.fields[0].label.as_str(), item.summary.fields[0].value.as_deref(), item.summary.fields[0].hidden), ("PIN", None, true));
    assert_eq!((item.summary.fields[1].label.as_str(), item.summary.fields[1].value.as_deref(), item.summary.fields[1].hidden), ("Plan", Some("Pro"), false));
    assert_eq!(item.password_changed_at, NOW);
    assert!(item.history.is_empty());
    assert!(item.password_strength.is_some());
    let json = serde_json::to_string(&item).unwrap();
    assert!(!json.contains("hunter2") && !json.contains("4321") && !json.contains("GEZDGNBV"), "detail leaked a secret: {json}");
    assert!(json.contains("\"title\":\"GitHub\""), "summary should be flattened into detail: {json}");

    let read = |field: &str| read_field(&conn, &session, &id, field, 59).map(|(value, sensitive)| (value.to_string(), sensitive));
    assert_eq!(read("username").unwrap(), ("octocat".to_string(), false));
    assert_eq!(read("password").unwrap(), ("hunter2-hunter2".to_string(), true));
    assert_eq!(read("url:0").unwrap(), ("https://www.github.com/login".to_string(), false));
    assert_eq!(read("field:0").unwrap(), ("4321".to_string(), true));
    assert_eq!(read("field:1").unwrap(), ("Pro".to_string(), false));
    assert_eq!(read("totp").unwrap(), ("287082".to_string(), true));
    assert_eq!(read("totp_secret").unwrap(), ("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ".to_string(), true));
    assert_eq!(read("notes").unwrap().1, true);
    for bad in ["field:9", "url:1", "history:0", "password:0", "field", "bogus", ""] {
        assert!(matches!(read(bad), Err(VaultError::Invalid(_))), "{bad:?} should be rejected");
    }
    assert_eq!(totp_code(&conn, &session, &id, 59).unwrap().remaining, 1);

    let editable_item = editable(&conn, &session, &id).unwrap();
    assert_eq!(editable_item.id.as_deref(), Some(id.as_str()));
    assert_eq!((editable_item.password.as_str(), editable_item.fields[0].value.as_str()), ("hunter2-hunter2", "4321"));

    set_favorite(&conn, &session, &id, true).unwrap();
    let summary = list(&conn, &session).unwrap().remove(0);
    assert!(summary.favorite);
    assert_eq!(summary.updated_at, NOW);

    assert!(matches!(detail(&conn, &session, "missing"), Err(VaultError::NotFound)));
    assert!(matches!(save(&conn, &session, with_id(login("x", "", ""), "missing"), NOW), Err(VaultError::NotFound)));
}

#[test]
fn save_validates_input() {
    let (_vault, session, conn) = TempVault::ready();
    assert!(matches!(save(&conn, &session, login("   ", "user", "pw"), NOW), Err(VaultError::Invalid(_))));
    assert!(matches!(save(&conn, &session, login(&"t".repeat(MAX_TITLE_CHARS + 1), "", ""), NOW), Err(VaultError::Invalid(_))));
    assert!(matches!(save(&conn, &session, login("ok", "", &"p".repeat(MAX_TEXT_BYTES + 1)), NOW), Err(VaultError::Invalid(_))));
    let mut bad_totp = login("ok", "", "");
    bad_totp.totp = "not-base32-!!!".to_string();
    assert!(matches!(save(&conn, &session, bad_totp, NOW), Err(VaultError::Invalid(_))));
    let mut too_many_tags = login("ok", "", "");
    too_many_tags.tags = (0..MAX_LIST_LEN + 1).map(|n| format!("tag{n}")).collect();
    assert!(matches!(save(&conn, &session, too_many_tags, NOW), Err(VaultError::Invalid(_))));
    assert!(list(&conn, &session).unwrap().is_empty());

    let minimal = save(&conn, &session, login("只有标题", "", ""), NOW).unwrap();
    let summary = list(&conn, &session).unwrap().remove(0);
    assert!(!summary.has_password && !summary.has_totp && summary.host.is_empty());
    assert_eq!(detail(&conn, &session, &minimal).unwrap().password_changed_at, 0);
}

#[test]
fn password_changes_are_recorded_in_history() {
    let (_vault, session, conn) = TempVault::ready();
    let id = save(&conn, &session, login("Site", "me", "first-password"), NOW).unwrap();
    let update = |password: &str, now: u64| {
        let mut input = editable(&conn, &session, &id).unwrap();
        input.password = password.to_string();
        save(&conn, &session, input, now).unwrap();
    };

    update("first-password", NOW + 1);
    let unchanged = detail(&conn, &session, &id).unwrap();
    assert!(unchanged.history.is_empty());
    assert_eq!((unchanged.password_changed_at, unchanged.summary.updated_at, unchanged.summary.created_at), (NOW, NOW + 1, NOW));

    update("second-password", NOW + 2);
    update("third-password", NOW + 3);
    let changed = detail(&conn, &session, &id).unwrap();
    assert_eq!(changed.history, [NOW + 3, NOW + 2]);
    assert_eq!(changed.password_changed_at, NOW + 3);
    assert_eq!(*read_field(&conn, &session, &id, "password", 0).unwrap().0, "third-password");
    assert_eq!(*read_field(&conn, &session, &id, "history:0", 0).unwrap().0, "second-password");
    assert_eq!(*read_field(&conn, &session, &id, "history:1", 0).unwrap().0, "first-password");

    for round in 0..(MAX_HISTORY as u64 + 5) {
        update(&format!("rotated-{round}"), NOW + 10 + round);
    }
    let capped = detail(&conn, &session, &id).unwrap();
    assert_eq!(capped.history.len(), MAX_HISTORY);
    assert_eq!(*read_field(&conn, &session, &id, "history:0", 0).unwrap().0, format!("rotated-{}", MAX_HISTORY + 3));
}

#[test]
fn trash_restore_and_permanent_delete() {
    let (_vault, session, conn) = TempVault::ready();
    let keep = save(&conn, &session, login("Keep", "", "pw-keep"), NOW).unwrap();
    let gone = save(&conn, &session, login("Gone", "", "pw-gone"), NOW).unwrap();

    assert!(matches!(delete_forever(&conn, &gone), Err(VaultError::NotFound)), "live items cannot be deleted permanently");
    trash(&conn, &gone, NOW + 5).unwrap();
    let trashed = detail(&conn, &session, &gone).unwrap();
    assert_eq!(trashed.summary.deleted_at, Some(NOW + 5));
    assert!(matches!(editable(&conn, &session, &gone), Err(VaultError::Invalid(_))));
    assert!(matches!(save(&conn, &session, with_id(login("Edited", "", ""), &gone), NOW), Err(VaultError::Invalid(_))));

    restore(&conn, &gone).unwrap();
    assert_eq!(detail(&conn, &session, &gone).unwrap().summary.deleted_at, None);

    trash(&conn, &gone, NOW + 6).unwrap();
    delete_forever(&conn, &gone).unwrap();
    assert!(matches!(detail(&conn, &session, &gone), Err(VaultError::NotFound)));
    assert!(matches!(trash(&conn, &gone, NOW), Err(VaultError::NotFound)));

    trash(&conn, &keep, NOW + 7).unwrap();
    let extra = save(&conn, &session, login("Extra", "", ""), NOW).unwrap();
    assert_eq!(empty_trash(&conn).unwrap(), 1);
    let remaining = list(&conn, &session).unwrap();
    assert_eq!(remaining.len(), 1);
    assert_eq!(remaining[0].id, extra);
}

#[test]
fn changing_master_password_keeps_items_and_invalidates_old_password() {
    let (vault, session, conn) = TempVault::ready();
    let id = save(&conn, &session, login("Bank", "me", "s3cret-value"), NOW).unwrap();

    assert!(matches!(change_master_password(&vault.path(), "wrong password", "new master password", TEST_KDF, NOW), Err(VaultError::WrongPassword)));
    assert!(matches!(change_master_password(&vault.path(), MASTER, "short", TEST_KDF, NOW), Err(VaultError::Invalid(_))));
    unlock(&vault.path(), MASTER).unwrap();

    change_master_password(&vault.path(), MASTER, "new master password", TEST_KDF, NOW).unwrap();
    assert!(matches!(unlock(&vault.path(), MASTER), Err(VaultError::WrongPassword)));
    let reopened = unlock(&vault.path(), "new master password").unwrap();
    assert_eq!(*read_field(&conn, &reopened, &id, "password", 0).unwrap().0, "s3cret-value");
    assert_eq!(*read_field(&conn, &session, &id, "password", 0).unwrap().0, "s3cret-value");
}

#[test]
fn recovery_key_resets_master_password() {
    let vault = TempVault::new();
    let (session, recovery) = setup(&vault.path(), MASTER, true, TEST_KDF, NOW).unwrap();
    let recovery = recovery.unwrap();
    assert!(has_recovery(&vault.path()).unwrap());
    let conn = store::open(&vault.path()).unwrap();
    let id = save(&conn, &session, login("Mail", "me", "mail-password"), NOW).unwrap();

    assert!(matches!(recover(&vault.path(), "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGGG-HHHH", "brand new master", TEST_KDF, NOW), Err(VaultError::WrongRecoveryKey)));
    assert!(matches!(recover(&vault.path(), &recovery, "short", TEST_KDF, NOW), Err(VaultError::Invalid(_))));
    unlock(&vault.path(), MASTER).unwrap();

    let sloppy = recovery.to_lowercase().replace('-', " ");
    let recovered = recover(&vault.path(), &sloppy, "brand new master", TEST_KDF, NOW).unwrap();
    assert_eq!(*read_field(&conn, &recovered, &id, "password", 0).unwrap().0, "mail-password");
    assert!(matches!(unlock(&vault.path(), MASTER), Err(VaultError::WrongPassword)));
    unlock(&vault.path(), "brand new master").unwrap();
    recover(&vault.path(), &recovery, "yet another master", TEST_KDF, NOW).unwrap();
}

#[test]
fn recovery_key_can_be_created_and_rotated_later() {
    let (vault, session, conn) = TempVault::ready();
    let id = save(&conn, &session, login("Mail", "me", "mail-password"), NOW).unwrap();
    assert!(matches!(recover(&vault.path(), "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGGG-HHHH", "brand new master", TEST_KDF, NOW), Err(VaultError::WrongRecoveryKey)));
    assert!(matches!(create_recovery_key(&vault.path(), "wrong password", TEST_KDF, NOW), Err(VaultError::WrongPassword)));

    let first = create_recovery_key(&vault.path(), MASTER, TEST_KDF, NOW).unwrap();
    assert!(has_recovery(&vault.path()).unwrap());
    let second = create_recovery_key(&vault.path(), MASTER, TEST_KDF, NOW).unwrap();
    assert!(matches!(recover(&vault.path(), &first, "brand new master", TEST_KDF, NOW), Err(VaultError::WrongRecoveryKey)));
    let recovered = recover(&vault.path(), &second, "brand new master", TEST_KDF, NOW).unwrap();
    assert_eq!(*read_field(&conn, &recovered, &id, "password", 0).unwrap().0, "mail-password");
}

#[test]
fn nothing_readable_is_written_to_disk() {
    let vault = TempVault::new();
    let (session, recovery) = setup(&vault.path(), MASTER, true, TEST_KDF, NOW).unwrap();
    let recovery = recovery.unwrap();
    let conn = store::open(&vault.path()).unwrap();
    let mut input = login("plaintext-title-marker", "plaintext-user-marker", "plaintext-password-marker");
    input.urls = vec!["https://plaintext-url.example.com".to_string()];
    input.notes = "plaintext-notes-marker".to_string();
    input.totp = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ".to_string();
    input.fields = vec![CustomField { label: "plaintext-label-marker".to_string(), value: "plaintext-field-marker".to_string(), hidden: true }];
    input.tags = vec!["plaintext-tag-marker".to_string()];
    let id = save(&conn, &session, input, NOW).unwrap();
    let mut edited = editable(&conn, &session, &id).unwrap();
    edited.password = "plaintext-second-password".to_string();
    save(&conn, &session, edited, NOW + 1).unwrap();
    drop(conn);
    let backup_path = backup(&vault.path(), &vault.backups(), Local.timestamp_opt(1_700_000_000, 0).unwrap()).unwrap();

    let normalized_recovery = crypto::normalize_recovery_key(&recovery);
    let mut files = 0;
    for dir in [&vault.dir, &vault.backups()] {
        for entry in std::fs::read_dir(dir).unwrap().map(|entry| entry.unwrap().path()).filter(|path| path.is_file()) {
            files += 1;
            let bytes = std::fs::read(&entry).unwrap();
            for needle in ["plaintext-", "GEZDGNBV", MASTER, recovery.as_str(), normalized_recovery.as_str(), "password_history", "\"title\""] {
                assert!(!contains_bytes(&bytes, needle), "{needle:?} found in {}", entry.display());
            }
        }
    }
    assert!(files >= 2, "expected the vault and its backup to be scanned, saw {files} file(s)");
    assert!(backup_path.is_file());
}

#[test]
fn ciphertext_is_bound_to_its_row_and_vault() {
    let (vault, session, conn) = TempVault::ready();
    let first = save(&conn, &session, login("First", "a", "password-one"), NOW).unwrap();
    let second = save(&conn, &session, login("Second", "b", "password-two"), NOW).unwrap();

    let row_first = store::item_get(&conn, &first).unwrap();
    let row_second = store::item_get(&conn, &second).unwrap();
    store::item_put(&conn, &store::ItemRow { id: first.clone(), nonce: row_second.nonce.clone(), ciphertext: row_second.ciphertext.clone(), ..row_first }).unwrap();
    assert!(matches!(detail(&conn, &session, &first), Err(VaultError::Corrupted)));
    assert!(matches!(list(&conn, &session), Err(VaultError::Corrupted)));
    assert_eq!(detail(&conn, &session, &second).unwrap().summary.title, "Second");

    let mut tampered = store::item_get(&conn, &second).unwrap();
    let last = tampered.ciphertext.len() - 1;
    tampered.ciphertext[last] ^= 0x80;
    store::item_put(&conn, &tampered).unwrap();
    assert!(matches!(read_field(&conn, &session, &second, "password", 0), Err(VaultError::Corrupted)));

    let other = TempVault::new();
    let (other_session, _) = setup(&other.path(), MASTER, false, TEST_KDF, NOW).unwrap();
    let other_conn = store::open(&other.path()).unwrap();
    let foreign = save(&other_conn, &other_session, login("Foreign", "", "foreign-password"), NOW).unwrap();
    assert!(matches!(detail(&other_conn, &session, &foreign), Err(VaultError::Corrupted)));

    let foreign_slot = store::keyslot_get(&other_conn, store::SLOT_PASSWORD).unwrap().unwrap();
    store::keyslot_put(&conn, &foreign_slot, NOW).unwrap();
    assert!(matches!(unlock(&vault.path(), MASTER), Err(VaultError::WrongPassword)), "a key slot copied from another vault must not unlock this one");
}

#[test]
fn audit_reports_weak_reused_and_old_passwords() {
    let (_vault, session, conn) = TempVault::ready();
    let now = NOW + 400 * DAY_MS;
    let strong = "kT9#vLq2!xZr8@mWp4$dNs7^";
    save(&conn, &session, login("Weak", "a", "password1"), now).unwrap();
    save(&conn, &session, login("Reused A", "b", "Tr0ub4dor&3-shared-Zx9!q"), now).unwrap();
    save(&conn, &session, login("Reused B", "c", "Tr0ub4dor&3-shared-Zx9!q"), now).unwrap();
    save(&conn, &session, login("Old", "d", strong), NOW).unwrap();
    save(&conn, &session, login("Fresh", "e", "pV3&hYt6*uJm1(cXb5)gRe0+"), now - 364 * DAY_MS).unwrap();
    save(&conn, &session, login("No password", "f", ""), NOW).unwrap();
    let trashed = save(&conn, &session, login("Trashed weak", "g", "password1"), NOW).unwrap();
    trash(&conn, &trashed, now).unwrap();

    let report = audit(&conn, &session, now).unwrap();
    assert_eq!(report.total, 5);
    assert_eq!(report.weak.iter().map(|entry| entry.title.as_str()).collect::<Vec<_>>(), ["Weak"]);
    assert!(report.weak[0].score <= 2);
    assert_eq!(report.old.iter().map(|entry| entry.title.as_str()).collect::<Vec<_>>(), ["Old"]);
    assert_eq!(report.reused.len(), 1);
    assert_eq!(report.reused[0].iter().map(|entry| entry.title.as_str()).collect::<Vec<_>>(), ["Reused A", "Reused B"]);
    let json = serde_json::to_string(&report).unwrap();
    assert!(!json.contains("password1") && !json.contains("Tr0ub4dor") && !json.contains(strong), "audit leaked a password: {json}");
}

#[test]
fn test_items_can_be_seeded_and_removed() {
    let (_vault, session, conn) = TempVault::ready();
    let real = save(&conn, &session, login("Real", "me", "real-password-1"), NOW).unwrap();
    assert!(matches!(seed_test_items(&conn, &session, 0, NOW), Err(VaultError::Invalid(_))));
    assert!(matches!(seed_test_items(&conn, &session, MAX_TEST_ITEMS + 1, NOW), Err(VaultError::Invalid(_))));
    assert_eq!(seed_test_items(&conn, &session, 10, NOW).unwrap(), 10);
    assert_eq!(seed_test_items(&conn, &session, 5, NOW).unwrap(), 5);

    let items = list(&conn, &session).unwrap();
    assert_eq!(items.len(), 16);
    let seeded: Vec<_> = items.iter().filter(|item| item.id != real).collect();
    assert!(seeded.iter().all(|item| item.tags == [TEST_TAG] && item.has_password && item.id.starts_with(TEST_ID_PREFIX)));
    let mut titles: Vec<&str> = seeded.iter().map(|item| item.title.as_str()).collect();
    titles.sort();
    titles.dedup();
    assert_eq!(titles.len(), 15, "seeded titles are numbered without repeats");
    assert_eq!(read_field(&conn, &session, &seeded[0].id, "password", 0).unwrap().0.chars().count(), 20);

    let entry = |id: &str| types::LayoutEntry { id: id.to_string(), col: 1, row: 1, position: None };
    set_layout(&conn, &[entry(&seeded[0].id), entry(&real)], &[]).unwrap();
    assert_eq!(delete_test_items(&conn).unwrap(), 15);
    assert_eq!(list(&conn, &session).unwrap().iter().map(|item| item.id.clone()).collect::<Vec<_>>(), [real.clone()]);
    assert_eq!(layout(&conn).unwrap(), [entry(&real)]);
}

#[test]
fn layout_is_stored_updated_and_removed() {
    let (vault, _, conn) = TempVault::ready();
    let entry = |id: &str, col: i64, row: i64| types::LayoutEntry { id: id.to_string(), col, row, position: None };
    assert!(layout(&conn).unwrap().is_empty());

    set_layout(&conn, &[entry("a", 0, 0), entry("b", -3, 7), entry("c", 5, -2)], &[]).unwrap();
    set_layout(&conn, &[entry("a", 9, 9)], &["b".to_string(), "missing".to_string()]).unwrap();
    let mut stored = layout(&conn).unwrap();
    stored.sort_by(|x, y| x.id.cmp(&y.id));
    assert_eq!(stored, [entry("a", 9, 9), entry("c", 5, -2)]);

    assert!(matches!(set_layout(&conn, &[entry("d", MAX_CELL + 1, 0)], &[]), Err(VaultError::Invalid(_))));
    assert!(matches!(set_layout(&conn, &[entry("d", 0, -MAX_CELL - 1)], &["a".to_string()]), Err(VaultError::Invalid(_))));
    assert_eq!(layout(&conn).unwrap().len(), 2);

    let backup_path = backup(&vault.path(), &vault.backups(), Local.timestamp_opt(1_700_000_000, 0).unwrap()).unwrap();
    assert_eq!(layout(&store::open(&backup_path).unwrap()).unwrap().len(), 2, "layout travels with backups");
}

#[test]
fn settings_roundtrip_and_validation() {
    let (vault, _, _) = TempVault::ready();
    assert!(load_settings(&vault.path()).unwrap() == Settings::default());
    assert!(load_settings(&vault.dir.join("missing.sqlite3")).unwrap() == Settings::default());

    let custom = Settings { auto_lock_secs: 900, clipboard_clear_secs: 60 };
    save_settings(&vault.path(), custom).unwrap();
    assert!(load_settings(&vault.path()).unwrap() == custom);

    for invalid in [Settings { auto_lock_secs: 0, clipboard_clear_secs: 30 }, Settings { auto_lock_secs: 300, clipboard_clear_secs: 0 }, Settings { auto_lock_secs: 86_400, clipboard_clear_secs: 30 }] {
        assert!(matches!(save_settings(&vault.path(), invalid), Err(VaultError::Invalid(_))));
    }
    assert!(load_settings(&vault.path()).unwrap() == custom);

    store::meta_set(&store::open(&vault.path()).unwrap(), META_SETTINGS, "{\"auto_lock_secs\":1,\"clipboard_clear_secs\":1}").unwrap();
    assert!(load_settings(&vault.path()).unwrap() == Settings::default(), "out-of-range stored settings fall back to defaults");
}

#[test]
fn backups_are_daily_restorable_and_pruned() {
    let (vault, session, conn) = TempVault::ready();
    let id = save(&conn, &session, login("Backed up", "me", "backup-password"), NOW).unwrap();
    let at = |day: u32, hour: u32| Local.with_ymd_and_hms(2026, 1, day, hour, 0, 0).unwrap();
    assert!(matches!(backup(&vault.dir.join("missing.sqlite3"), &vault.backups(), at(1, 0)), Err(VaultError::NotInitialized)));

    let first = daily_backup(&vault.path(), &vault.backups(), at(1, 9)).unwrap().expect("first backup of the day");
    assert_eq!(first.file_name().unwrap().to_str().unwrap(), "vault-20260101-090000.sqlite3");
    assert!(daily_backup(&vault.path(), &vault.backups(), at(1, 18)).unwrap().is_none(), "only one automatic backup per day");
    backup(&vault.path(), &vault.backups(), at(1, 9)).unwrap();

    let restored_session = unlock(&first, MASTER).unwrap();
    let restored_conn = store::open(&first).unwrap();
    assert_eq!(*read_field(&restored_conn, &restored_session, &id, "password", 0).unwrap().0, "backup-password");

    std::fs::write(vault.backups().join("unrelated.txt"), "keep me").unwrap();
    for day in 2..=14 {
        daily_backup(&vault.path(), &vault.backups(), at(day, 9)).unwrap().unwrap();
    }
    let names = list_backups(&vault.backups());
    assert_eq!(names.len(), BACKUP_KEEP);
    assert_eq!(names.first().unwrap(), "vault-20260105-090000.sqlite3");
    assert_eq!(names.last().unwrap(), "vault-20260114-090000.sqlite3");
    assert!(vault.backups().join("unrelated.txt").exists(), "pruning must only touch vault backups");
}

#[test]
fn synced_vault_item_guards_against_older_overwrite_and_preserves_conflicts() {
    let (_vault, session, conn) = TempVault::ready();
    let id = save(&conn, &session, login("GitHub", "alice", "local-newer-pass"), 5000).unwrap();

    // 1. Older remote (3000 < 5000) without dual-side conflict must NOT overwrite local newer password
    let res_old = upsert_synced_item(
        &conn,
        &session,
        &id,
        login("GitHub", "alice", "remote-old-pass"),
        3000,
        false,
        false,
    )
    .unwrap();
    assert_eq!(res_old, SyncUpsertOutcome::SkippedLocalNewer);
    assert_eq!(*read_field(&conn, &session, &id, "password", 0).unwrap().0, "local-newer-pass");

    // 2. Older delete (4000 < 5000) with local modified must NOT delete local newer entry
    let res_del = upsert_synced_item(
        &conn,
        &session,
        &id,
        login("GitHub", "alice", ""),
        4000,
        true,
        true,
    )
    .unwrap();
    assert_eq!(res_del, SyncUpsertOutcome::SkippedLocalNewer);
    assert_eq!(list(&conn, &session).unwrap().iter().filter(|i| i.deleted_at.is_none()).count(), 1);

    // 3. True dual-side conflict where remote is newer (6000 > 5000): remote becomes primary, local saved as conflict copy!
    let res_conflict = upsert_synced_item(
        &conn,
        &session,
        &id,
        login("GitHub", "alice", "remote-newest-pass"),
        6000,
        false,
        true,
    )
    .unwrap();
    assert_eq!(res_conflict, SyncUpsertOutcome::ConflictCopyCreated);
    assert_eq!(*read_field(&conn, &session, &id, "password", 0).unwrap().0, "remote-newest-pass");

    let all_items = list(&conn, &session).unwrap();
    let copies: Vec<_> = all_items.iter().filter(|i| i.id != id && i.title.contains("冲突副本")).collect();
    assert_eq!(copies.len(), 1);
    assert_eq!(*read_field(&conn, &session, &copies[0].id, "password", 0).unwrap().0, "local-newer-pass");
}

#[test]
fn normalize_timestamp_ms_and_synced_vault_unit_consistency() {
    // 10-digit Unix seconds -> 13-digit ms
    assert_eq!(normalize_timestamp_ms(1_798_347_887), 1_798_347_887_000);
    // 13-digit ms -> unchanged
    assert_eq!(normalize_timestamp_ms(1_798_347_887_456), 1_798_347_887_456);
    // 16-digit legacy ms * 1000 -> 13-digit ms
    assert_eq!(normalize_timestamp_ms(1_797_922_527_547_000), 1_797_922_527_547);
    // Small synthetic test timestamps -> unchanged
    assert_eq!(normalize_timestamp_ms(5000), 5000);
    assert_eq!(normalize_timestamp_ms(0), 0);

    let (_vault, session, conn) = TempVault::ready();
    let local_ms = 1_797_922_527_547u64;
    let id = save(&conn, &session, login("GitHub", "alice", "old-pass"), local_ms).unwrap();

    // A newer remote update using legacy 10-digit seconds must beat older local 13-digit ms
    let newer_secs = 1_798_000_000u64;
    let res = upsert_synced_item(
        &conn,
        &session,
        &id,
        login("GitHub", "alice", "web-newer-pass"),
        newer_secs,
        false,
        false,
    )
    .unwrap();
    assert_eq!(res, SyncUpsertOutcome::Applied);
    assert_eq!(*read_field(&conn, &session, &id, "password", 0).unwrap().0, "web-newer-pass");
    assert_eq!(detail(&conn, &session, &id).unwrap().summary.updated_at, newer_secs * 1000);

    // A delete with 10-digit seconds must store 13-digit ms in deleted_at
    let del_secs = 1_798_347_887u64;
    let res_del = upsert_synced_item(&conn, &session, &id, login("GitHub", "alice", ""), del_secs, true, false).unwrap();
    assert_eq!(res_del, SyncUpsertOutcome::Applied);
    assert_eq!(detail(&conn, &session, &id).unwrap().summary.deleted_at, Some(del_secs * 1000));
}

#[test]
#[ignore = "timing probe for the production KDF parameters; run explicitly"]
fn production_kdf_timing() {
    let started = Instant::now();
    crypto::derive_key(b"timing probe", &[7u8; crypto::SALT_LEN], KdfParams::DEFAULT).unwrap();
    println!("argon2id {:?} took {:?}", KdfParams::DEFAULT, started.elapsed());
    let started = Instant::now();
    for password in ["password1", "Tr0ub4dor&3", "kT9#vLq2!xZr8@mWp4$dNs7^", "correct horse battery staple"] {
        generator::estimate_strength(password);
    }
    println!("zxcvbn x4 took {:?}", started.elapsed());
}

#[test]
#[ignore = "timing breakdown of loading every item after unlock; run with: cargo test --release --locked vault_list_profile -- --ignored --nocapture"]
fn vault_list_profile() {
    fn timed<T>(label: &str, f: impl FnOnce() -> T) -> T {
        let started = Instant::now();
        let value = f();
        println!("PROFILE {label}: {:.0} ms", started.elapsed().as_secs_f64() * 1000.0);
        value
    }
    let count: usize = std::env::var("VAULT_PROFILE_ITEMS").ok().and_then(|value| value.parse().ok()).unwrap_or(100_000);
    let (vault, session, conn) = TempVault::ready();
    seed_test_items(&conn, &session, count, NOW).unwrap();

    let rows = timed("read rows from SQLite", || store::items_all(&conn).unwrap());
    timed("decrypt, one thread", || {
        rows.iter().map(|row| crypto::open(&session.key, &crypto::item_aad(&session.vault_id, &row.id), &row.nonce, &row.ciphertext).unwrap().len()).sum::<usize>()
    });
    let payloads = timed("decrypt + parse, one thread", || rows.iter().map(|row| open_item(&session, row).unwrap()).collect::<Vec<_>>());
    timed("summarize, one thread", || rows.iter().zip(&payloads).map(|(row, payload)| summarize(row, payload)).count());
    drop(payloads);
    drop(rows);
    let summaries = timed("list() as shipped", || list(&conn, &session).unwrap());
    assert_eq!(summaries.len(), count);
    let value = timed("serde_json::to_value (Tauri does this to every response)", || serde_json::to_value(&summaries).unwrap());
    let text = timed("serde_json::to_string of that value", || serde_json::to_string(&value).unwrap());
    timed("serde_json::to_string straight from the structs", || serde_json::to_string(&summaries).unwrap().len());
    println!("PROFILE payload {:.1} MB, vault file {:.1} MB, {} cores", text.len() as f64 / 1_048_576.0, std::fs::metadata(vault.path()).unwrap().len() as f64 / 1_048_576.0, std::thread::available_parallelism().unwrap());
}

#[test]
#[ignore = "stress test; run with: cargo test --release --locked vault_stress -- --ignored --nocapture"]
fn vault_stress() {
    const ITEMS: usize = 20_000;
    const AUDIT_SAMPLE: usize = 500;
    let (vault, session, conn) = TempVault::ready();
    let report = |label: &str, started: Instant| println!("STRESS {label}: {:.1} ms", started.elapsed().as_secs_f64() * 1000.0);

    let started = Instant::now();
    conn.execute_batch("BEGIN").unwrap();
    let mut ids = Vec::with_capacity(ITEMS);
    for n in 0..ITEMS {
        let mut input = login(&format!("Site {n}"), &format!("user{n}@example.com"), &format!("pw-{n}-kT9#vLq2!xZr8"));
        input.urls = vec![format!("https://site{n}.example.com/login")];
        input.tags = vec![if n % 2 == 0 { "work" } else { "personal" }.to_string()];
        input.notes = "n".repeat(200);
        ids.push(save(&conn, &session, input, NOW).unwrap());
    }
    conn.execute_batch("COMMIT").unwrap();
    report(&format!("seed {ITEMS} items in one transaction"), started);

    let started = Instant::now();
    assert_eq!(list(&conn, &session).unwrap().len(), ITEMS);
    report("list (decrypt and summarize every item)", started);

    let started = Instant::now();
    detail(&conn, &session, &ids[ITEMS / 2]).unwrap();
    report("detail of one item", started);

    let started = Instant::now();
    read_field(&conn, &session, &ids[ITEMS / 2], "password", 0).unwrap();
    report("reveal one password", started);

    let started = Instant::now();
    save(&conn, &session, login("One more", "me", "another-password-1"), NOW).unwrap();
    report("save one item", started);

    let entries: Vec<types::LayoutEntry> =
        ids.iter().enumerate().map(|(n, id)| types::LayoutEntry { id: id.clone(), col: (n % 200) as i64, row: (n / 200) as i64, position: None }).collect();
    let started = Instant::now();
    set_layout(&conn, &entries, &[]).unwrap();
    report(&format!("write layout of {ITEMS} cards"), started);

    let started = Instant::now();
    assert_eq!(layout(&conn).unwrap().len(), ITEMS);
    report("read layout", started);

    let sample: Vec<(String, ItemPayload)> = store::items_all(&conn)
        .unwrap()
        .into_iter()
        .take(AUDIT_SAMPLE)
        .map(|row| {
            let payload = open_item(&session, &row).unwrap();
            (row.id, payload)
        })
        .collect();
    let started = Instant::now();
    audit::run(&sample, NOW);
    println!("STRESS audit: {:.2} ms per item (sampled {AUDIT_SAMPLE})", started.elapsed().as_secs_f64() * 1000.0 / AUDIT_SAMPLE as f64);

    let started = Instant::now();
    crypto::derive_key(b"stress probe", &[7u8; crypto::SALT_LEN], KdfParams::DEFAULT).unwrap();
    report("unlock key derivation (production Argon2id parameters)", started);

    let started = Instant::now();
    backup(&vault.path(), &vault.backups(), Local.timestamp_opt(1_700_000_000, 0).unwrap()).unwrap();
    report("backup", started);

    let batch = &ids[..5_000];
    let started = Instant::now();
    assert_eq!(trash_many(&conn, batch, NOW).unwrap(), batch.len());
    report("batch trash 5000 items", started);

    let started = Instant::now();
    assert_eq!(restore_many(&conn, batch).unwrap(), batch.len());
    report("batch restore 5000 items", started);

    assert_eq!(trash_many(&conn, batch, NOW).unwrap(), batch.len());
    let started = Instant::now();
    assert_eq!(delete_forever_many(&conn, batch).unwrap(), batch.len());
    report("batch delete_forever 5000 items", started);

    println!("STRESS vault file size: {:.1} MB", std::fs::metadata(vault.path()).unwrap().len() as f64 / 1_048_576.0);
}
