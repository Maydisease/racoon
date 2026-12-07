use std::collections::HashSet;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, SystemTime};

use tauri::{AppHandle, Manager, Runtime};
use uuid::Uuid;
use zeroize::Zeroizing;

use super::deepseek::Provider;
use super::error::{VaultError, VaultResult};
use super::import_text::{Batch, Job, Next};
use super::types::Settings;
use super::{clipboard, Session};

pub const EVENT_LOCKED: &str = "VAULT_LOCKED";

/// How many import windows are sent to the model at once.
const PARALLEL_IMPORT_REQUESTS: usize = 6;

const FREE_ATTEMPTS: u32 = 3;
const BASE_DELAY_SECS: u64 = 5;
const MAX_DELAY_SECS: u64 = 300;
const IDLE_CHECK_INTERVAL: Duration = Duration::from_secs(5);

struct Inner {
    session: Option<Session>,
    session_id: Option<Uuid>,
    import_job: Option<Job>,
    retired_imports: HashSet<Uuid>,
    last_activity: SystemTime,
    failures: u32,
    retry_at: Option<SystemTime>,
    settings: Option<Settings>,
    clipboard_mark: Option<i64>,
}

pub struct VaultState {
    inner: Mutex<Inner>,
}

impl Default for VaultState {
    fn default() -> Self {
        Self {
            inner: Mutex::new(Inner {
                session: None,
                session_id: None,
                import_job: None,
                retired_imports: HashSet::new(),
                last_activity: SystemTime::now(),
                failures: 0,
                retry_at: None,
                settings: None,
                clipboard_mark: None,
            }),
        }
    }
}

fn retry_delay(failures: u32) -> Option<Duration> {
    let over = failures.checked_sub(FREE_ATTEMPTS)?;
    let secs = BASE_DELAY_SECS
        .saturating_mul(1u64 << over.min(16))
        .min(MAX_DELAY_SECS);
    Some(Duration::from_secs(secs))
}

fn secs_until(deadline: Option<SystemTime>, now: SystemTime) -> u64 {
    deadline
        .and_then(|at| at.duration_since(now).ok())
        .map_or(0, |left| {
            left.as_secs() + u64::from(left.subsec_nanos() > 0)
        })
}

impl VaultState {
    fn guard(&self) -> MutexGuard<'_, Inner> {
        self.inner
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn is_unlocked(&self) -> bool {
        self.guard().session.is_some()
    }

    pub fn session_id(&self) -> Option<String> {
        self.guard().session_id.map(|id| id.to_string())
    }

    fn check_import_session(inner: &Inner, session_id: &str) -> VaultResult<()> {
        if inner.session.is_none() {
            return Err(VaultError::Locked);
        }
        if inner.session_id != Uuid::parse_str(session_id).ok() {
            return Err(VaultError::ImportExpired);
        }
        Ok(())
    }

    pub fn with_import_session<T>(
        &self,
        session_id: &str,
        action: impl FnOnce(&Session) -> VaultResult<T>,
    ) -> VaultResult<T> {
        let mut inner = self.guard();
        Self::check_import_session(&inner, session_id)?;
        inner.last_activity = SystemTime::now();
        action(inner.session.as_ref().ok_or(VaultError::Locked)?)
    }

    pub fn start_import(
        &self,
        session_id: &str,
        job_id: &str,
        text: Zeroizing<String>,
        make_provider: impl FnOnce(&Session) -> VaultResult<Provider>,
    ) -> VaultResult<()> {
        let job_id = Uuid::parse_str(job_id).map_err(|_| VaultError::ImportExpired)?;
        Job::validate_text(&text)?;
        let mut inner = self.guard();
        Self::check_import_session(&inner, session_id)?;
        if inner
            .import_job
            .as_ref()
            .is_some_and(|job| job.id == job_id)
        {
            return Ok(());
        }
        if inner.retired_imports.contains(&job_id) || inner.import_job.is_some() {
            return Err(VaultError::ImportExpired);
        }
        let session = inner.session.as_ref().ok_or(VaultError::Locked)?;
        let job = Job::new(job_id, text, make_provider(session)?);
        inner.last_activity = SystemTime::now();
        inner.import_job = Some(job);
        Ok(())
    }

    pub async fn advance_import(
        &self,
        session_id: &str,
        job_id: &str,
        revision: u32,
        review: Option<usize>,
        make_provider: impl FnOnce(&Session) -> VaultResult<Provider>,
        progress: &(dyn Fn(usize) + Sync),
    ) -> VaultResult<Batch> {
        let job_id = Uuid::parse_str(job_id).map_err(|_| VaultError::ImportExpired)?;
        let works = match {
            let mut inner = self.guard();
            Self::check_import_session(&inner, session_id)?;
            let needs_work = inner
                .import_job
                .as_ref()
                .filter(|job| job.id == job_id)
                .ok_or(VaultError::ImportExpired)?
                .needs_work(revision, review);
            let refreshed = if needs_work {
                let session = inner.session.as_ref().ok_or(VaultError::Locked)?;
                Some(make_provider(session)?)
            } else {
                None
            };
            let job = inner
                .import_job
                .as_mut()
                .filter(|job| job.id == job_id)
                .ok_or(VaultError::ImportExpired)?;
            if let Some(provider) = refreshed {
                job.set_provider(provider);
            }
            job.prepare_many(revision, review, PARALLEL_IMPORT_REQUESTS)?
        } {
            Next::Replay(batch) => return Ok(batch),
            Next::Work(works) => works,
        };
        // Windows are independent requests, so they run side by side; the job applies the
        // results in source order. Progress reports the characters generated by all of them.
        let generated: Vec<AtomicUsize> = works.iter().map(|_| AtomicUsize::new(0)).collect();
        let requests = works.iter().enumerate().map(|(index, work)| {
            let generated = &generated;
            async move {
                let text = work.request_text()?;
                let report = |count: usize| {
                    generated[index].store(count, Ordering::Relaxed);
                    progress(generated.iter().map(|count| count.load(Ordering::Relaxed)).sum());
                };
                work.provider.extract(&text, &report).await
            }
        });
        let mut cancelled = works[0].cancelled.clone();
        let results = tokio::select! {
            biased;
            _ = cancelled.changed() => return Err(VaultError::ImportExpired),
            results = futures::future::join_all(requests) => results,
        };
        drop(works);
        self.with_import_job(session_id, job_id, |job| job.commit_many(results))
    }

    fn with_import_job<T>(
        &self,
        session_id: &str,
        job_id: Uuid,
        action: impl FnOnce(&mut Job) -> VaultResult<T>,
    ) -> VaultResult<T> {
        let mut inner = self.guard();
        Self::check_import_session(&inner, session_id)?;
        let job = inner
            .import_job
            .as_mut()
            .filter(|job| job.id == job_id)
            .ok_or(VaultError::ImportExpired)?;
        action(job)
    }

    pub fn cancel_import(&self, session_id: &str, job_id: &str) {
        let mut inner = self.guard();
        if Self::check_import_session(&inner, session_id).is_err() {
            return;
        }
        let Ok(job_id) = Uuid::parse_str(job_id) else {
            return;
        };
        inner.retired_imports.insert(job_id);
        if inner
            .import_job
            .as_ref()
            .is_some_and(|job| job.id == job_id)
        {
            inner.import_job = None;
        }
    }

    pub fn retry_after_secs(&self) -> u64 {
        secs_until(self.guard().retry_at, SystemTime::now())
    }

    pub fn with_session<T>(&self, f: impl FnOnce(&Session) -> VaultResult<T>) -> VaultResult<T> {
        let mut inner = self.guard();
        inner.last_activity = SystemTime::now();
        f(inner.session.as_ref().ok_or(VaultError::Locked)?)
    }

    pub fn unlock_with(&self, attempt: impl FnOnce() -> VaultResult<Session>) -> VaultResult<()> {
        self.unlock_with_clock(SystemTime::now(), attempt)
    }

    fn unlock_with_clock(
        &self,
        now: SystemTime,
        attempt: impl FnOnce() -> VaultResult<Session>,
    ) -> VaultResult<()> {
        let mut inner = self.guard();
        let wait = secs_until(inner.retry_at, now);
        if wait > 0 {
            return Err(VaultError::Throttled(wait));
        }
        match attempt() {
            Ok(session) => {
                Self::install_session(&mut inner, session);
                inner.last_activity = now;
                inner.failures = 0;
                inner.retry_at = None;
                Ok(())
            }
            Err(err @ (VaultError::WrongPassword | VaultError::WrongRecoveryKey)) => {
                inner.failures += 1;
                inner.retry_at = retry_delay(inner.failures).map(|delay| now + delay);
                Err(err)
            }
            Err(err) => Err(err),
        }
    }

    pub fn set_session(&self, session: Session) {
        let mut inner = self.guard();
        Self::install_session(&mut inner, session);
        inner.last_activity = SystemTime::now();
    }

    fn install_session(inner: &mut Inner, session: Session) {
        crate::services::app_db::install_master_key(session.raw_key());
        inner.session = Some(session);
        inner.session_id = Some(Uuid::new_v4());
        inner.import_job = None;
        inner.retired_imports.clear();
    }

    fn lock_inner(inner: &mut Inner) -> Option<Uuid> {
        if let Some(count) = inner.clipboard_mark.take() {
            clipboard::clear_if_unchanged(count);
        }
        crate::services::app_db::clear_master_key();
        inner.session = None;
        inner.import_job = None;
        inner.retired_imports.clear();
        inner.session_id.take()
    }

    pub fn lock(&self) -> bool {
        Self::lock_inner(&mut self.guard()).is_some()
    }

    pub fn touch(&self) {
        self.guard().last_activity = SystemTime::now();
    }

    fn lock_if_idle_at(&self, now: SystemTime) -> Option<Uuid> {
        let mut inner = self.guard();
        inner.session_id?;
        let limit = Duration::from_secs(inner.settings.unwrap_or_default().auto_lock_secs);
        if now
            .duration_since(inner.last_activity)
            .is_ok_and(|idle| idle >= limit)
        {
            return Self::lock_inner(&mut inner);
        }
        None
    }

    pub fn cached_settings(&self) -> Option<Settings> {
        self.guard().settings
    }

    pub fn cache_settings(&self, settings: Settings) {
        self.guard().settings = Some(settings);
    }

    pub fn mark_clipboard(&self, change_count: i64) {
        self.guard().clipboard_mark = Some(change_count);
    }

    pub fn clear_clipboard_if_marked(&self, change_count: i64) {
        let mut inner = self.guard();
        if inner.clipboard_mark == Some(change_count) {
            inner.clipboard_mark = None;
            clipboard::clear_if_unchanged(change_count);
        }
    }
}

pub fn spawn_auto_lock<R: Runtime>(app: AppHandle<R>) {
    spawn_auto_lock_every(app, IDLE_CHECK_INTERVAL);
}

fn spawn_auto_lock_every<R: Runtime>(app: AppHandle<R>, interval: Duration) {
    std::thread::spawn(move || loop {
        std::thread::sleep(interval);
        if let Some(session_id) = app.state::<VaultState>().lock_if_idle_at(SystemTime::now()) {
            if let Some(qf) = app.try_state::<super::quick_fill::QuickFillState>() {
                qf.clear_touch_id_grace();
                let _ = qf.cancel_pending_pick(None);
            }
            for (label, win) in app.windows() {
                if label.starts_with("quick-sticky-") {
                    let _ = win.close();
                } else if label == super::quick_fill::QUICK_FILL_WINDOW_LABEL {
                    let _ = win.hide();
                }
            }
            let _ = app.emit_all(EVENT_LOCKED, session_id.to_string());
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::vault::crypto;

    fn session() -> Session {
        Session::for_tests(crypto::generate_key())
    }

    #[test]
    fn locking_retires_the_old_import_even_after_unlocking_again() {
        let state = VaultState::default();
        state.set_session(session());
        let old_session = state.session_id().unwrap();
        let job_id = Uuid::new_v4();
        state.guard().import_job = Some(Job::new(
            job_id,
            Zeroizing::new("synthetic account".into()),
            Provider::for_test("http://127.0.0.1:9/v1".into()),
        ));
        let work = match state
            .with_import_job(&old_session, job_id, |job| job.prepare(0, None))
            .unwrap()
        {
            Next::Work(mut works) => works.remove(0),
            Next::Replay(_) => panic!("expected a pending request"),
        };
        assert!(state.lock());
        state.set_session(session());
        assert!(work.cancelled.has_changed().is_err());
        assert!(matches!(
            state.with_import_session(&old_session, |_| Ok(())),
            Err(VaultError::ImportExpired)
        ));

        let active = state.session_id().unwrap();
        state.cancel_import(&active, &job_id.to_string());
        assert!(matches!(
            state.start_import(
                &active,
                &job_id.to_string(),
                Zeroizing::new("late input".into()),
                |_| Ok(Provider::for_test("http://127.0.0.1:9/v1".into())),
            ),
            Err(VaultError::ImportExpired)
        ));
    }

    #[tokio::test]
    async fn advance_import_refreshes_provider_for_new_work_and_skips_for_replay() {
        use crate::services::vault::import_text::{BatchResult, Extraction};

        let state = VaultState::default();
        state.set_session(session());
        let active = state.session_id().unwrap();
        let job_id = Uuid::new_v4();
        state
            .start_import(
                &active,
                &job_id.to_string(),
                Zeroizing::new("line one\n".into()),
                |_| Ok(Provider::for_test("http://127.0.0.1:9/v1".into())),
            )
            .unwrap();

        let err = state
            .advance_import(
                &active,
                &job_id.to_string(),
                0,
                None,
                |_| Err(VaultError::invalid("fresh provider error")),
                &|_| {},
            )
            .await;
        assert!(matches!(err, Err(VaultError::Invalid(msg)) if msg == "fresh provider error"));

        state
            .with_import_job(&active, job_id, |job| {
                let _ = job.prepare(0, None)?;
                job.commit(Ok(BatchResult::Output(Extraction::parse(r#"{"items":[]}"#).unwrap())))
            })
            .unwrap();

        let replayed = state
            .advance_import(
                &active,
                &job_id.to_string(),
                0,
                None,
                |_| panic!("replay should not reload provider"),
                &|_| {},
            )
            .await
            .unwrap();
        assert!(replayed.done);
        assert_eq!(replayed.revision, 1);
    }

    #[test]
    fn starts_locked_and_rejects_session_access() {
        let state = VaultState::default();
        assert!(!state.is_unlocked());
        assert!(matches!(
            state.with_session(|_| Ok(())),
            Err(VaultError::Locked)
        ));
    }

    #[test]
    fn throttles_after_repeated_wrong_passwords() {
        let state = VaultState::default();
        let t0 = SystemTime::now();
        let wrong = || Err(VaultError::WrongPassword);

        for _ in 0..FREE_ATTEMPTS - 1 {
            assert!(matches!(
                state.unlock_with_clock(t0, wrong),
                Err(VaultError::WrongPassword)
            ));
        }
        assert!(matches!(
            state.unlock_with_clock(t0, wrong),
            Err(VaultError::WrongPassword)
        ));
        assert!(matches!(
            state.unlock_with_clock(t0, || Ok(session())),
            Err(VaultError::Throttled(5))
        ));
        assert!(!state.is_unlocked());

        let t1 = t0 + Duration::from_secs(5);
        assert!(matches!(
            state.unlock_with_clock(t1, wrong),
            Err(VaultError::WrongPassword)
        ));
        assert!(matches!(
            state.unlock_with_clock(t1 + Duration::from_secs(9), wrong),
            Err(VaultError::Throttled(1))
        ));

        let t2 = t1 + Duration::from_secs(10);
        state.unlock_with_clock(t2, || Ok(session())).unwrap();
        assert!(state.is_unlocked());
        assert_eq!(secs_until(state.guard().retry_at, t2), 0);
        assert_eq!(state.guard().failures, 0);
    }

    #[test]
    fn non_credential_errors_do_not_count_as_failures() {
        let state = VaultState::default();
        for _ in 0..10 {
            assert!(matches!(
                state.unlock_with(|| Err(VaultError::NotInitialized)),
                Err(VaultError::NotInitialized)
            ));
        }
        state.unlock_with(|| Ok(session())).unwrap();
    }

    #[test]
    fn retry_delay_doubles_and_caps() {
        assert_eq!(retry_delay(FREE_ATTEMPTS - 1), None);
        let secs: Vec<u64> = (FREE_ATTEMPTS..FREE_ATTEMPTS + 8)
            .map(|n| retry_delay(n).unwrap().as_secs())
            .collect();
        assert_eq!(secs, [5, 10, 20, 40, 80, 160, 300, 300]);
        assert_eq!(retry_delay(u32::MAX).unwrap().as_secs(), MAX_DELAY_SECS);
    }

    #[test]
    fn locks_only_after_idle_timeout() {
        let state = VaultState::default();
        state.cache_settings(Settings {
            auto_lock_secs: 60,
            clipboard_clear_secs: 30,
        });
        state.set_session(session());
        let start = state.guard().last_activity;

        assert!(state
            .lock_if_idle_at(start + Duration::from_secs(59))
            .is_none());
        assert!(state.is_unlocked());
        assert!(state
            .lock_if_idle_at(start + Duration::from_secs(60))
            .is_some());
        assert!(!state.is_unlocked());
        assert!(state
            .lock_if_idle_at(start + Duration::from_secs(600))
            .is_none());
    }

    #[test]
    fn auto_lock_thread_locks_an_idle_session() {
        use std::time::Instant;
        use tauri::test::{mock_builder, mock_context, noop_assets};

        let app = mock_builder()
            .manage(VaultState::default())
            .build(mock_context(noop_assets()))
            .unwrap();
        let state = app.state::<VaultState>();
        state.cache_settings(Settings {
            auto_lock_secs: 60,
            clipboard_clear_secs: 30,
        });
        state.set_session(session());

        spawn_auto_lock_every(app.handle(), Duration::from_millis(20));
        std::thread::sleep(Duration::from_millis(150));
        assert!(state.is_unlocked(), "an active session must stay unlocked");

        state.guard().last_activity = SystemTime::now() - Duration::from_secs(61);
        let deadline = Instant::now() + Duration::from_secs(5);
        while state.is_unlocked() && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(10));
        }
        assert!(
            !state.is_unlocked(),
            "the background thread should have locked the idle session"
        );
    }

    #[test]
    fn activity_postpones_idle_lock() {
        let state = VaultState::default();
        state.cache_settings(Settings {
            auto_lock_secs: 60,
            clipboard_clear_secs: 30,
        });
        state.set_session(session());
        let start = state.guard().last_activity;
        state.guard().last_activity = start + Duration::from_secs(50);
        assert!(state
            .lock_if_idle_at(start + Duration::from_secs(100))
            .is_none());
        assert!(state
            .lock_if_idle_at(start + Duration::from_secs(110))
            .is_some());
    }
}
