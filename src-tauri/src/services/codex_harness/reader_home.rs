//! thread/sample requires a durable source, but the source only needs to live
//! as long as Racoon's reader process. Never share a session store with Desktop.
use serde_json::Value;
use std::fs;
use std::io;
use std::os::unix::fs::{symlink, DirBuilderExt};
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use uuid::Uuid;

pub(super) struct ReaderHome(PathBuf);

impl ReaderHome {
    pub(super) fn configure(command: &mut Command) -> io::Result<Self> {
        let source = std::env::var_os("CODEX_HOME")
            .filter(|s| !s.is_empty())
            .map(PathBuf::from)
            .or_else(|| tauri::api::path::home_dir().map(|p| p.join(".codex")))
            .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "No Codex home"))?;
        Self::create(command, &source, &std::env::temp_dir())
    }

    fn create(command: &mut Command, source: &Path, temp: &Path) -> io::Result<Self> {
        let source = std::path::absolute(source)?;
        let temp = temp.canonicalize()?;
        if temp.starts_with(source.canonicalize().as_deref().unwrap_or(&source)) {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "Temporary directory is inside CODEX_HOME",
            ));
        }
        let dir = temp.join(format!("racoon-reader-{}", Uuid::new_v4()));
        fs::DirBuilder::new().mode(0o700).create(&dir)?;
        let home = Self(dir);

        // The CLI reads its own model settings and login directly. Keep the same
        // refresh locks without copying secrets or linking any session directories.
        for name in ["config.toml", "auth.json", "auth.json.lock", "auth.lock"] {
            let target = source.join(name);
            if name != "config.toml" || target.is_file() {
                symlink(target, home.0.join(name))?;
            }
        }

        // A config file can explicitly redirect SQLite and logs to a shared
        // directory. Pin both roots, including for the server's startup tasks.
        let path = serde_json::to_string(&home.0)?;
        let log = serde_json::to_string(&home.0.join("log"))?;
        command
            .env("CODEX_HOME", &home.0)
            .env("CODEX_SQLITE_HOME", &home.0)
            .arg("-c")
            .arg(format!("sqlite_home={path}"))
            .arg("-c")
            .arg(format!("log_dir={log}"));
        Ok(home)
    }

    pub(super) fn owns_rollout(&self, response: &Value) -> bool {
        // The CLI can defer creating the actual file until turn/start.
        response
            .pointer("/thread/path")
            .and_then(Value::as_str)
            .and_then(|path| Path::new(path).strip_prefix(self.0.join("sessions")).ok())
            .is_some_and(|relative| {
                relative.file_name().is_some()
                    && relative
                        .components()
                        .all(|c| matches!(c, Component::Normal(_)))
            })
    }
}

impl Drop for ReaderHome {
    fn drop(&mut self) {
        // remove_dir_all unlinks symlinks without touching their targets.
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::os::unix::fs::PermissionsExt;

    #[test]
    fn reader_history_is_private_and_login_is_not_copied() {
        let temp = std::env::temp_dir();
        let source = temp.join(format!("racoon-home-fixture-{}", Uuid::new_v4()));
        fs::create_dir(&source).unwrap();
        fs::write(source.join("config.toml"), "model = 'test'").unwrap();
        fs::write(source.join("auth.json"), "{}").unwrap();
        let mut cmd = Command::new("codex");
        let reader = ReaderHome::create(&mut cmd, &source, &temp).unwrap();
        let root = reader.0.clone();
        assert_eq!(
            fs::metadata(&root).unwrap().permissions().mode() & 0o777,
            0o700
        );
        for name in ["auth.json", "config.toml"] {
            assert_eq!(fs::read_link(root.join(name)).unwrap(), source.join(name));
        }
        for key in ["CODEX_HOME", "CODEX_SQLITE_HOME"] {
            assert!(cmd
                .get_envs()
                .any(|(k, v)| k == key && v == Some(root.as_os_str())));
        }
        let sessions = root.join("sessions");
        fs::create_dir(&sessions).unwrap();
        let path = sessions.join("example.jsonl");
        assert!(reader.owns_rollout(&json!({"thread":{"path":path}})));
        assert!(
            !reader.owns_rollout(&json!({"thread":{"path":source.join("sessions/foreign.jsonl")}}))
        );
        assert!(!reader.owns_rollout(&json!({"thread":{"path":sessions.join("../foreign.jsonl")}})));
        assert!(!reader.owns_rollout(&json!({"thread":{"path":null}})));
        fs::write(path, "private").unwrap();
        drop(reader);
        assert!(!root.exists());
        assert!(!source.join("sessions").exists());
        assert_eq!(fs::read_to_string(source.join("auth.json")).unwrap(), "{}");
        assert!(ReaderHome::create(&mut cmd, &source, &source).is_err());
        fs::remove_dir_all(source).unwrap();
    }
}
