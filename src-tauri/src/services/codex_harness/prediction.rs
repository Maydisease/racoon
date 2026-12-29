//! The reader owns the prediction. Only the completed source turn may request it,
//! and neither prediction tokens nor tool events go to CODEX_NEWS_EVENT.
use super::*;
use std::collections::VecDeque;

const PROMPT: &str = include_str!("prediction_v5_3.txt");
const HISTORY_CHARS: usize = 48_000;

pub(super) fn thread_params(
    instructions: &str,
    model: Option<&str>,
    cwd: &str,
    persist: bool,
) -> Value {
    json!({
        "ephemeral": !persist, "model": model,
        "sandbox": "read-only", "approvalPolicy": "untrusted", "cwd": cwd,
        "config": { "mcp_servers": {} },
        "developerInstructions": instructions,
    })
}

fn suggestion(raw: &str) -> Option<String> {
    #[derive(Deserialize)]
    #[serde(deny_unknown_fields)]
    struct Reply {
        suggestion: Option<String>,
    }

    if !raw.trim_start().starts_with('{') {
        return None;
    }
    let text = serde_json::from_str::<Reply>(raw).ok()?.suggestion?;
    if text.chars().count() > 240
        || text.trim().is_empty()
        || text
            .chars()
            .any(|c| c.is_control() || matches!(c, '\u{2028}' | '\u{2029}'))
    {
        return None;
    }
    Some(text.trim().to_owned())
}

#[derive(Default)]
pub(super) struct PredictionSlot {
    turn: String,
    model: Option<String>,
    // Dropping the sender cancels sampling, including on close and next turn.
    cancel: Option<oneshot::Sender<()>>,
}

impl PredictionSlot {
    pub(super) fn clear(&mut self) {
        *self = Self::default();
    }

    pub(super) fn ready(&mut self, turn: &str, model: Option<String>) {
        self.clear();
        self.turn = turn.to_owned();
        self.model = model;
    }

    fn claim(&mut self, turn: &str) -> Option<oneshot::Receiver<()>> {
        if turn.is_empty() || self.turn != turn || self.cancel.is_some() {
            return None;
        }
        let (tx, rx) = oneshot::channel();
        self.cancel = Some(tx);
        Some(rx)
    }

    fn cancel(&mut self, turn: &str) {
        if self.turn == turn {
            self.clear();
        }
    }
}

#[derive(Default)]
struct Answer {
    item: Option<String>,
    text: String,
}

impl Answer {
    fn update(&mut self, ev: &CodexNewsStreamEvent) {
        if self.item != ev.item_id {
            self.item = ev.item_id.clone();
            self.text.clear();
        }
        if ev.kind == "item_done" {
            self.text.clear();
            if ev.status.as_deref() == Some("commentary") {
                return;
            }
        }
        if let Some(s) = &ev.text {
            self.text.push_str(s);
        }
    }
}

struct Source {
    instructions: Option<String>,
    model: Option<String>,
    history: VecDeque<(String, String)>,
    question: String,
    active: Option<String>,
    answer: Answer,
    prediction: PredictionSlot,
}

#[derive(Default)]
pub(super) struct NewsThreads {
    sources: HashMap<String, Source>,
    // These short-lived threads are private to the reader, never chat bubbles.
    pending: HashMap<String, (Answer, oneshot::Sender<String>)>,
}

impl NewsThreads {
    pub(super) fn open(&mut self, id: &str, instructions: Option<String>, model: Option<String>) {
        self.sources.insert(
            id.to_owned(),
            Source {
                instructions,
                model,
                history: Default::default(),
                question: String::new(),
                active: None,
                answer: Default::default(),
                prediction: Default::default(),
            },
        );
    }

    pub(super) fn close(&mut self, id: &str) {
        self.sources.remove(id);
    }

    pub(super) fn disconnect(&mut self) -> Vec<String> {
        self.pending.clear();
        std::mem::take(&mut self.sources).into_keys().collect()
    }

    pub(super) fn begin(
        &mut self,
        id: &str,
        model: Option<&str>,
        text: &str,
    ) -> Result<(), String> {
        let source = self.sources.get_mut(id).ok_or_else(expired_news_thread)?;
        source.prediction.clear();
        source.active = None;
        source.answer = Answer::default();
        if let Some(model) = model {
            source.model = Some(model.to_owned());
        }
        if source.instructions.is_some() {
            source.question = text.to_owned();
        }
        Ok(())
    }

    pub(super) fn route(&mut self, ev: &CodexNewsStreamEvent) -> bool {
        let id = &ev.thread_id;
        if let Some((answer, _)) = self.pending.get_mut(id) {
            match ev.kind.as_str() {
                "delta" | "item_done" => answer.update(ev),
                "turn_completed" | "error" | "thread_closed" => {
                    if let Some((answer, tx)) = self.pending.remove(id) {
                        if ev.kind == "turn_completed"
                            && ev.status.as_deref() == Some("completed")
                            && ev.error.is_none()
                        {
                            let _ = tx.send(answer.text);
                        }
                    }
                }
                _ => {}
            }
            return false;
        }
        let Some(src) = self.sources.get_mut(id) else {
            return false;
        };
        match ev.kind.as_str() {
            "thread_closed" => self.close(id),
            "turn_started" => {
                src.prediction.clear();
                src.active = Some(ev.turn_id.clone());
            }
            _ if src.active.as_deref() != Some(&ev.turn_id) => {}
            "delta" | "item_done" if src.instructions.is_some() => src.answer.update(ev),
            "turn_completed" => {
                src.active = None;
                if ev.status.as_deref() == Some("completed") && ev.error.is_none() {
                    if src.instructions.is_some() {
                        let pair = (
                            std::mem::take(&mut src.question),
                            std::mem::take(&mut src.answer.text),
                        );
                        if pair.1.trim().is_empty() {
                            return true;
                        }
                        // Keep complete exchanges only. An oversized final answer must
                        // never cause a prediction based on an earlier exchange.
                        if pair.0.chars().count() + pair.1.chars().count() > HISTORY_CHARS {
                            src.history.clear();
                            return true;
                        }
                        src.history.push_back(pair);
                        while src
                            .history
                            .iter()
                            .map(|(q, a)| q.len() + a.len())
                            .sum::<usize>()
                            > HISTORY_CHARS * 4
                        {
                            src.history.pop_front();
                        }
                    }
                    src.prediction.ready(&ev.turn_id, src.model.clone());
                }
            }
            _ => {}
        }
        true
    }
}

// Replay only completed, visible text. Preserve the question/excerpt and final answer,
// never attachments, chain of thought, tool output or the prediction from an earlier turn.
fn replay<'a>(
    pairs: impl DoubleEndedIterator<Item = (&'a str, &'a str)>,
    custom: bool,
) -> Vec<Value> {
    let mut left = HISTORY_CHARS;
    let mut items = Vec::new();
    for (q, a) in pairs.rev() {
        let n = q.chars().count() + a.chars().count();
        if n > left {
            break;
        }
        left -= n;
        for (role, kind, text) in [("assistant", "output_text", a), ("user", "input_text", q)] {
            items.push(if custom {
                json!({"role":role, "content":text})
            } else {
                json!({"type":"message","role":role,"content":[{"type":kind,"text":text}]})
            });
        }
    }
    items.reverse();
    items
}

// The temporary thread can outlive a failed injection or a cancelled turn.
// Release it on every return path, including when the caller drops the future.
struct TemporaryThread<'a> {
    client: &'a HarnessProcess,
    id: &'a str,
    turn: Option<String>,
}

impl Drop for TemporaryThread<'_> {
    fn drop(&mut self) {
        if let Ok(mut news) = self.client.news.lock() {
            news.pending.remove(self.id);
        }
        if let Some(turn) = &self.turn {
            self.client
                .cleanup_request("turn/interrupt", json!({"threadId":self.id,"turnId":turn}));
        }
        self.client
            .cleanup_request("thread/unsubscribe", json!({"threadId":self.id}));
    }
}

impl HarnessProcess {
    // Cleanup RPCs need no reply. Never wait for a cancelled sample before allowing a new turn.
    fn cleanup_request(&self, method: &str, params: Value) {
        let id = self.next_id.fetch_add(1, Ordering::SeqCst);
        let _ = self.write_json(&json!({"jsonrpc":"2.0","id":id,"method":method,"params":params}));
    }

    async fn sample(
        &self,
        thread: &str,
        turn: &str,
        cancel: oneshot::Receiver<()>,
    ) -> Option<String> {
        let id = self.next_id.fetch_add(1, Ordering::SeqCst);
        let params = json!({
            "threadId": thread, "expectedTurnId": turn, "prompt": PROMPT.trim_end(),
            "effort": "high", "disableMcp": true, "interruptOnCancel": true,
            "threadSource": "racoon_news_prediction", "turnTrigger":"racoon_news_prediction"
        });
        let result = tokio::select! {
            biased;
            _ = cancel => None,
            result = self.request_with_id(id, "thread/sample", params) => result.ok(),
        };
        let Some(result) = result else {
            if let Ok(mut pending) = self.pending.lock() {
                pending.map.remove(&id);
            }
            self.cleanup_request("thread/sample/cancel", json!({"requestId":id}));
            return None;
        };
        if result.get("sourceTurnId")?.as_str()? != turn {
            return None;
        }
        suggestion(result.get("text")?.as_str()?)
    }

    async fn predict_temporary(
        &self,
        instructions: String,
        model: Option<String>,
        items: Vec<Value>,
        mut cancel: oneshot::Receiver<()>,
    ) -> Option<String> {
        let cancelled = |rx: &mut oneshot::Receiver<()>| {
            rx.try_recv() != Err(oneshot::error::TryRecvError::Empty)
        };
        if items.is_empty() || cancelled(&mut cancel) {
            return None;
        }
        let mut params = thread_params(
            &instructions,
            model.as_deref(),
            &isolated_sandbox_cwd(),
            false,
        );
        params["config"]["thread_unload_delay_secs"] = json!(0);
        params["config"]["web_search"] = json!("disabled");
        let started = self.request("thread/start", params).await.ok()?;
        let id = started.pointer("/thread/id")?.as_str()?;
        let mut temporary = TemporaryThread {
            client: self,
            id,
            turn: None,
        };
        if cancelled(&mut cancel) {
            return None;
        }
        let mut injection = json!({"threadId":id});
        injection["items"] = Value::Array(items);
        self.request("thread/inject_items", injection).await.ok()?;
        if cancelled(&mut cancel) {
            return None;
        }
        let (tx, rx) = oneshot::channel();
        self.news
            .lock()
            .ok()?
            .pending
            .insert(id.to_owned(), (Answer::default(), tx));
        let turn = self.request("turn/start", json!({
            "threadId":id, "input":[{"type":"text","text":PROMPT.trim_end()}], "effort":"high"
        })).await.ok()?;
        temporary.turn = turn
            .pointer("/turn/id")
            .and_then(Value::as_str)
            .map(str::to_owned);
        tokio::select! {
            biased;
            _ = cancel => None,
            result = tokio::time::timeout(RPC_TIMEOUT, rx) => {
                let raw = result.ok()?.ok()?;
                temporary.turn = None;
                suggestion(&raw)
            }
        }
    }
}

impl CodexHarnessState {
    pub async fn predict(&self, thread: &str, turn: &str) -> Option<String> {
        let cfg = audit_model::load_llm_config().ok()?;
        if !cfg.enabled {
            return None;
        }
        let provider = audit_model::normalize_provider(&cfg.provider);
        if thread.starts_with("custom-") {
            if provider != "custom" || !audit_model::is_custom_llm_configured(&cfg) {
                return None;
            }
            let endpoint = build_custom_chat_endpoint(&cfg.base_url).ok()?;
            let (messages, model, cancel) = {
                let mut threads = self.custom_threads.lock().await;
                let src = threads
                    .get_mut(thread)
                    .filter(|s| s.endpoint == endpoint && s.active_turn.is_none())?;
                let cancel = src.prediction.claim(turn)?;
                let items = replay(
                    src.exchanges
                        .iter()
                        .map(|(q, a)| (q.text.as_str(), a.as_str())),
                    true,
                );
                if items.is_empty() {
                    return None;
                }
                let mut messages = vec![json!({"role":"system","content":src.system_prompt})];
                messages.extend(items);
                messages.push(json!({"role":"user","content":PROMPT.trim_end()}));
                (messages, src.prediction.model.clone()?, cancel)
            };
            let result = stream_custom_openai_turn(
                |_| {},
                thread,
                turn,
                &endpoint,
                &cfg.api_key,
                &model,
                audit_model::is_local_llm_url(&cfg.base_url),
                messages,
            );
            return tokio::select! {
                biased;
                _ = cancel => None,
                raw = tokio::time::timeout(RPC_TIMEOUT, result) => suggestion(&raw.ok()?.ok()?),
            };
        }
        if provider != "codex" {
            return None;
        }
        let client = self.client.lock().await.clone()?;
        let (context, cancel) = {
            let mut news = client.news.lock().ok()?;
            let src = news.sources.get_mut(thread)?;
            let cancel = src.prediction.claim(turn)?;
            let context = src.instructions.as_ref().map(|i| {
                (
                    i.clone(),
                    src.model.clone(),
                    replay(
                        src.history.iter().map(|(q, a)| (q.as_str(), a.as_str())),
                        false,
                    ),
                )
            });
            (context, cancel)
        };
        match context {
            Some((instructions, model, items)) => {
                client
                    .predict_temporary(instructions, model, items, cancel)
                    .await
            }
            None => client.sample(thread, turn, cancel).await,
        }
    }

    pub async fn cancel_prediction(&self, thread: &str, turn: &str) {
        if thread.starts_with("custom-") {
            if let Some(src) = self.custom_threads.lock().await.get_mut(thread) {
                src.prediction.cancel(turn);
            }
        } else if let Some(client) = self.client.lock().await.as_ref() {
            if let Ok(mut news) = client.news.lock() {
                if let Some(src) = news.sources.get_mut(thread) {
                    src.prediction.cancel(turn);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_one_short_plain_suggestion_is_accepted() {
        let valid = "问".repeat(240);
        assert_eq!(
            suggestion(&json!({"suggestion":valid}).to_string()),
            Some(valid)
        );
        assert_eq!(
            suggestion(r#"{"suggestion":"  举个例子？ "}"#).as_deref(),
            Some("举个例子？")
        );
        for value in [
            json!({"suggestion":null}),
            json!({"suggestion":"  "}),
            json!({"suggestion":"一\n二"}),
            json!({"suggestion":"a\u{2028}b"}),
            json!({"suggestion":"问".repeat(241)}),
            json!({"suggestion":"x","other":0}),
            json!(["x"]),
            json!({"suggestion":false}),
        ] {
            assert!(suggestion(&value.to_string()).is_none());
        }
        assert!(suggestion("ordinary prose").is_none());
    }

    #[test]
    fn only_the_latest_completed_turn_can_be_claimed_once() {
        let mut slot = PredictionSlot::default();
        slot.ready("a", None);
        assert!(slot.claim("stale").is_none());
        let mut first = slot.claim("a").unwrap();
        assert!(slot.claim("a").is_none());
        slot.ready("b", None);
        assert_eq!(first.try_recv(), Err(oneshot::error::TryRecvError::Closed));
        let mut second = slot.claim("b").unwrap();
        slot.cancel("a");
        assert_eq!(second.try_recv(), Err(oneshot::error::TryRecvError::Empty));
        slot.cancel("b");
        assert_eq!(second.try_recv(), Err(oneshot::error::TryRecvError::Closed));
        assert!(slot.claim("b").is_none());
        slot.ready("c", None);
        slot.cancel("c");
        assert!(slot.claim("c").is_none());
    }

    fn event(method: &str, params: Value) -> CodexNewsStreamEvent {
        parse_server_notification(method, Some(&params)).unwrap()
    }

    #[test]
    fn replay_excludes_commentary_stale_messages_and_failed_turns() {
        let mut news = NewsThreads::default();
        news.open("t", Some("article".into()), None);
        for status in ["failed", "interrupted", "completed"] {
            news.begin("t", Some("m"), "question").unwrap();
            for ev in [
                event("turn/started", json!({"threadId":"t","turn":{"id":status}})),
                event(
                    "item/agentMessage/delta",
                    json!({"threadId":"t","turnId":status,"itemId":"1","delta":"checking"}),
                ),
                event(
                    "item/completed",
                    json!({"threadId":"t","turnId":status,"item":{"id":"1","type":"agentMessage","phase":"commentary","text":"checking"}}),
                ),
            ] {
                assert!(news.route(&ev));
            }
            assert!(news.sources["t"].answer.text.is_empty());
            for ev in [
                event(
                    "item/agentMessage/delta",
                    json!({"threadId":"t","turnId":status,"itemId":"2","delta":"ans"}),
                ),
                event(
                    "item/completed",
                    json!({"threadId":"t","turnId":status,"item":{"id":"2","type":"agentMessage","phase":"final_answer","text":"answer"}}),
                ),
                event(
                    "item/agentMessage/delta",
                    json!({"threadId":"t","turnId":"old","itemId":"3","delta":"stale"}),
                ),
                event(
                    "turn/completed",
                    json!({"threadId":"t","turn":{"id":status,"status":status}}),
                ),
            ] {
                assert!(news.route(&ev));
            }
            assert_eq!(
                news.sources["t"].history.len(),
                usize::from(status == "completed")
            );
        }
        let src = &news.sources["t"];
        assert_eq!(src.history[0], ("question".into(), "answer".into()));
        assert_eq!(src.prediction.turn, "completed");
        assert_eq!(src.prediction.model.as_deref(), Some("m"));
        let mut cancel = news
            .sources
            .get_mut("t")
            .unwrap()
            .prediction
            .claim("completed")
            .unwrap();
        news.begin("t", None, "second").unwrap();
        assert_eq!(cancel.try_recv(), Err(oneshot::error::TryRecvError::Closed));
    }

    #[test]
    fn replay_keeps_recent_whole_pairs_in_order_for_both_providers() {
        let long = "旧".repeat(HISTORY_CHARS);
        let pairs = [(long.as_str(), "a"), ("q1", "a1"), ("q2", "a2")];
        let items = replay(pairs.into_iter(), false);
        assert_eq!(items.len(), 4);
        assert_eq!(
            items[0]["content"][0],
            json!({"type":"input_text","text":"q1"})
        );
        assert_eq!(
            items[3]["content"][0],
            json!({"type":"output_text","text":"a2"})
        );
        assert_eq!(
            replay(pairs.into_iter(), true),
            vec![
                json!({"role":"user","content":"q1"}),
                json!({"role":"assistant","content":"a1"}),
                json!({"role":"user","content":"q2"}),
                json!({"role":"assistant","content":"a2"}),
            ]
        );
        assert!(replay(pairs.into_iter().rev(), false).is_empty());
    }

    #[test]
    fn private_notifications_stay_out_of_the_reader_even_on_exit() {
        let mut news = NewsThreads::default();
        news.open("visible", None, None);
        let (tx, mut rx) = oneshot::channel();
        news.pending
            .insert("hidden".into(), (Answer::default(), tx));
        for ev in [
            event(
                "item/agentMessage/delta",
                json!({"threadId":"hidden","turnId":"sample","itemId":"1","delta":"private"}),
            ),
            event(
                "turn/completed",
                json!({"threadId":"hidden","turn":{"id":"sample","status":"completed"}}),
            ),
            closed_thread("hidden".into()),
            closed_thread("native-fork".into()),
        ] {
            assert!(!news.route(&ev));
        }
        assert_eq!(rx.try_recv().unwrap(), "private");
        let (tx, mut rx) = oneshot::channel();
        news.pending
            .insert("unfinished".into(), (Answer::default(), tx));
        assert_eq!(news.disconnect(), vec!["visible"]);
        assert_eq!(rx.try_recv(), Err(oneshot::error::TryRecvError::Closed));
    }
}
