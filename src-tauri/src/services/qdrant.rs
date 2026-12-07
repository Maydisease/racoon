use std::collections::{HashMap, HashSet};
use std::error::Error;
use qdrant_client::{Payload, Qdrant, QdrantError};
use qdrant_client::qdrant::point_id;
use qdrant_client::qdrant::value::Kind;
use qdrant_client::qdrant::{Condition, CreateCollectionBuilder, DeletePoints, DeletePointsBuilder, Distance, FieldCondition, Filter, Match, PointId, PointStruct, PointsSelector, QueryPoints, ScrollPoints, SearchPointsBuilder, UpsertPointsBuilder, VectorParamsBuilder};
use qdrant_client::qdrant::r#match::MatchValue;
use serde_json::{json, Value};
use uuid::Uuid;
use crate::{config, utils};
use crate::services;

use regex::Regex;
use lazy_static::lazy_static; // 如果选择 lazy_static

use jieba_rs::Jieba;
use std::sync::OnceLock;

lazy_static! {
    // 匹配中文句末标点符号（。！？）以及可能的换行符作为句子分隔符
    // 注意：这会保留分隔符在句子的末尾。 (\n{2,}) 匹配两个或更多换行符（可能代表段落）
    static ref SENTENCE_SPLITTER: Regex = Regex::new(r"([^。！？]+[。！？]?)|\n{2,}").unwrap();
}

static JIEBA: OnceLock<Jieba> = OnceLock::new();

/// 存储候选结果及其多种分数
#[derive(Debug, Clone)]
struct SearchCandidate {
    id: String,
    vector_score: f32, // 原始向量数据库分数 (假设是距离，越小越好)
    keyword_score: f64, // 计算出的关键词分数 (越大越好)
    rrf_score: f64,    // RRF融合分数 (越大越好)
    payload: HashMap<String, qdrant_client::qdrant::Value>, // 保留原始payload以便最终返回
}

/// 自定义错误类型，增加清晰度
#[derive(thiserror::Error, Debug)]
pub enum SearchError {
    #[error("Configuration error: {0}")]
    ConfigError(String),
    #[error("Embedding service error: {0}")]
    EmbeddingError(Box<dyn Error>),
    #[error("Vector database error: {0}")]
    DatabaseError(#[from] qdrant_client::QdrantError),
    #[error("Payload processing error: Field '{0}' missing or invalid type")]
    PayloadError(String),
    #[error("IO error: {0}")]
    IoError(#[from] std::io::Error), // 示例：如果将来需要读写文件
    #[error("JSON serialization error: {0}")]
    JsonError(#[from] serde_json::Error), // 如果需要序列化
    #[error("Unexpected error: {0}")]
    Other(String),
}

fn chunk_text_by_sentence(text: &str, max_len: usize, overlap: usize) -> Vec<String> {
    if max_len == 0 {
        panic!("max_len 必须大于 0");
    }
    // 确保 overlap < max_len 用于 fallback 时的字符窗口分割
    if overlap >= max_len && max_len > 0 { // 仅在 max_len > 0 时检查 overlap
        panic!("overlap 必须小于 max_len");
    }

    let mut chunks = Vec::new();
    let mut current_chunk = String::new();

    // 按句子或段落分割
    for sentence in SENTENCE_SPLITTER.find_iter(text).map(|mat| mat.as_str().trim()) {
        if sentence.is_empty() {
            continue;
        }

        let sentence_char_count = sentence.chars().count();
        let current_chunk_char_count = current_chunk.chars().count();

        // 如果当前句子本身就超过最大长度
        if sentence_char_count > max_len {
            // 1. 先将当前累积的块（如果非空）作为一个独立块添加
            if !current_chunk.is_empty() {
                chunks.push(current_chunk.clone());
                current_chunk.clear();
            }
            // 2. 对这个过长的句子使用字符窗口进行分割
            println!(">>> Debug: Sentence is too long ({} chars > max_len {}), falling back to char window chunking for this sentence.", sentence_char_count, max_len);
            let sub_chunks = chunk_text_by_char_window(sentence, max_len, overlap);
            chunks.extend(sub_chunks);

        // 如果加上当前句子不超过最大长度
        } else if current_chunk_char_count + sentence_char_count <= max_len {
            // 如果当前块非空，加个空格或换行（可选，取决于是否想保留句子间的分隔）
            if !current_chunk.is_empty() {
                current_chunk.push(' '); // 或者 '\n'
            }
            current_chunk.push_str(sentence);

        // 如果加上当前句子会超过最大长度
        } else {
            // 1. 将当前累积的块作为一个独立块添加
            if !current_chunk.is_empty() {
                chunks.push(current_chunk.clone());
            }
            // 2. 当前句子作为新块的开始
            // 注意：这里没有处理 overlap。一种简单的处理是，如果新块（当前句子）
            // 长度小于 overlap，可以考虑从上一个块末尾取一些字符补充，但这会增加复杂度。
            // 目前策略是简单地将新句子作为新块的起点。
            current_chunk = sentence.to_string();
        }
    }

    // 添加最后一个累积的块
    if !current_chunk.is_empty() {
        chunks.push(current_chunk);
    }

    // 可选：进行一次后处理，合并过短的块（但这可能违背按句子分割的初衷）

    chunks
}

/// 使用基于字符的滑动窗口将文本分割成最大长度的块。
///
/// 此方法确保块不超过 `max_len` 个字符，并在连续块之间保持指定的 `overlap`。
/// 这是一个简单的策略，适用于需要严格长度控制的情况，但可能会在词或句子中间分割。
///
/// # 参数
///
/// * `text` - 要分块的输入文本。
/// * `max_len` - 一个块中允许的最大字符数。必须大于 0。
/// * `overlap` - 连续块之间期望重叠的字符数。必须小于 `max_len`。
///
/// # 返回
///
/// * `Vec<String>` - 文本块的向量。如果 `text` 为空或 `max_len` 为 0，则返回空向量。
///
/// # Panics
///
/// * 如果 `overlap >= max_len` 则 panic。
/// * 如果 `max_len == 0` 则 panic。
fn chunk_text_by_char_window(text: &str, max_len: usize, overlap: usize) -> Vec<String> {
    // ... (你原来的实现)
    if max_len == 0 {
        panic!("max_len must be greater than 0");
    }
    if overlap >= max_len {
        panic!("overlap must be less than max_len");
    }
    let chars: Vec<char> = text.chars().collect();
    let text_len = chars.len();
    if text_len == 0 {
        return Vec::new();
    }
    if text_len <= max_len {
        return vec![text.to_string()];
    }
    let mut chunks = Vec::new();
    let mut start = 0;
    let step = max_len.saturating_sub(overlap); // 使用 saturating_sub 防止 usize 下溢
    if step == 0 { // 如果 max_len == overlap (理论上已被 panic 阻止)
        eprintln!("错误：分块步长为零，将仅分割一次。");
        let chunk: String = chars[start..std::cmp::min(start + max_len, text_len)].iter().collect();
        if !chunk.is_empty() {
            chunks.push(chunk);
        }
        return chunks;
    }

    while start < text_len {
        let end = std::cmp::min(start + max_len, text_len);
        let chunk: String = chars[start..end].iter().collect();
        if !chunk.is_empty() { // 避免添加空块
            chunks.push(chunk);
        }
        if end == text_len { // 到达末尾，结束
            break;
        }
        start += step;
    }
    chunks
}

fn extract_string_payload(payload_map: &HashMap<String, qdrant_client::qdrant::Value>, key: &str) -> String { // <--- 这里明确类型
    payload_map.get(key)                     // Option<&qdrant_client::qdrant::Value>
        .and_then(|v| v.kind.as_ref())       // Option<&Kind>
        .and_then(|k| match k {              // Match on the Kind enum
            Kind::StringValue(s) => Some(s.as_str()), // If it's a StringValue, get &str
            _ => None,                           // Otherwise, not a string
        })
        .unwrap_or("")                      // Default to "" if None or not a string
        .to_string()                        // Convert the final &str to String
}

pub fn connection_client() {
    let service_address = config::global_variable::get("CONFIG_VECTOR_STORE_SERVICE_ADDRESS");

    if let Some(url) = service_address {
        if utils::url::is_url(&url) {
            println!("service_address {}", &url);
            match Qdrant::from_url(&url).build() {
                Ok(client) => {
                    println!("Qdrant 连接成功 {}", &url);
                    config::vector_store::init_db(client);
                }
                Err(err) => {
                    // 打印错误信息并终止程序
                    eprintln!("Failed to connect to Qdrant: {}", err);
                    std::process::exit(1);
                }
            }
        } else {
            println!("不是一个合法的url ");
        }
    }
}

fn get_jieba() -> &'static Jieba {
    JIEBA.get_or_init(Jieba::new)
}

/// 使用 Jieba 进行中文分词 (搜索引擎模式)
fn tokenize_chinese(text: &str) -> Vec<String> {
    get_jieba()
        .cut_for_search(text, true) // cut_for_search 适合搜索引擎，true 表示 HMM 新词发现
        .into_iter()
        .map(|s| s.to_string()) // 将 &str 转换为 String
        .collect()
}

fn point_id_to_string(point_id: &PointId) -> String {
    match &point_id.point_id_options {
        Some(point_id::PointIdOptions::Num(n)) => n.to_string(), // 如果是数字类型，转为字符串
        Some(point_id::PointIdOptions::Uuid(s)) => s.clone(),    // 如果是UUID类型，复制字符串
        None => "<none>".to_string(),                           // 如果未设置 ID，返回"<none>"
    }
}

pub async fn search_content(query: &str) -> Result<Value, SearchError> {
    // --- 内部配置 (替代外部获取) ---
    const INITIAL_RETRIEVAL_LIMIT: u64 = 50; // 初始向量检索数量
    const FINAL_TOP_N: usize = 10;          // 最终返回结果数量
    const RRF_K: f64 = 60.0;                // RRF算法中的 K 常数
    const TITLE_KEYWORD_WEIGHT: f64 = 3.0;  // 标题中关键词的权重
    const CONTENT_KEYWORD_WEIGHT: f64 = 1.0; // 内容中关键词的权重
    // ---

    // 获取数据库客户端连接
    let db_client = config::vector_store::get_db();
    // 从内部配置获取集合名称
    let collection_name = config::global_variable::get("CONFIG_VECTOR_STORE_COLLECTION_NAME")
        .ok_or_else(|| SearchError::ConfigError("Missing collection name configuration".to_string()))?;

    // 1. 将查询文本转换为向量嵌入
    println!(">>> Debug: Original query: \"{}\"", query); // 添加引号方便看清边界
    let query_vector = services::embeddings::text_to_embedding(query)
        .await
        .map_err(SearchError::EmbeddingError)?;

    // --- 1a. 打印查询分词结果 ---
    let query_tokens: HashSet<String> = tokenize_chinese(query).into_iter().collect();
    println!(">>> Debug: Query Tokens: {:#?}", query_tokens);
    // ---

    // 2. 执行初始向量相似度搜索 (获取候选集)
    println!(">>> Debug: Performing initial vector search (Limit: {})...", INITIAL_RETRIEVAL_LIMIT);
    let initial_search_result = db_client
        .search_points(
            SearchPointsBuilder::new(&collection_name, query_vector, INITIAL_RETRIEVAL_LIMIT) // 使用借用
                .with_payload(true), // 同时返回文档的元数据
        )
        .await?;
    println!(">>> Debug: Initial retrieval count: {}", initial_search_result.result.len());

    // 3. 处理和评分候选结果
    let mut candidates: Vec<SearchCandidate> = Vec::new();

    println!(">>> Debug: Processing {} candidates...", initial_search_result.result.len());
    // --- 添加一个计数器方便追踪是第几个候选 ---
    for (idx, point) in initial_search_result.result.iter().enumerate() {
        println!("\n--- Processing Candidate #{} ---", idx + 1); // 分隔每个候选的处理

        if point.payload.is_empty() {
            println!(">>> Debug: Skipping candidate #{} due to empty payload.", idx + 1);
            continue;
        }
        if point.id.is_none() {
            println!(">>> Debug: Skipping candidate #{} due to missing ID.", idx + 1);
            continue;
        }

        let payload_map = point.payload.clone(); // 获取payload的Map
        let point_id_str = point_id_to_string(point.id.as_ref().unwrap());
        let vector_score_val = point.score; // 获取向量分数

        println!(">>> Debug: Candidate ID: {}", point_id_str);
        println!(">>> Debug: Vector Score (Distance?): {:.6}", vector_score_val);

        // 安全地提取字段
        let filename = extract_string_payload(&payload_map, "filename");
        let content = extract_string_payload(&payload_map, "content"); // 这个是 chunk 内容
        let archive_id = extract_string_payload(&payload_map, "archive_id");
        let chunk_index = extract_string_payload(&payload_map, "chunk_index");

        println!(">>> Debug: Filename: \"{}\"", filename);
        println!(">>> Debug: Archive ID: \"{}\"", archive_id);
        println!(">>> Debug: Chunk Index: \"{}\"", chunk_index);
        // --- 3a. 打印 Chunk 内容 ---
        println!(">>> Debug: Chunk Content:\n---\n{}\n---", content);

        // 计算关键词分数 (简单词频加权)
        // --- 3b. 打印标题和内容分词结果 ---
        let title_tokens = tokenize_chinese(&filename);
        let content_tokens = tokenize_chinese(&content);
        println!(">>> Debug: Title Tokens: {:#?}", title_tokens);
        println!(">>> Debug: Content Tokens: {:#?}", content_tokens);

        let mut raw_keyword_score = 0.0; // 用于记录 ln 前的原始分数
        for token in &title_tokens {
            if query_tokens.contains(token) {
                // --- 3c. 打印匹配到的词 ---
                println!(">>> Debug: Title keyword hit: \"{}\" (Weight: {})", token, TITLE_KEYWORD_WEIGHT);
                raw_keyword_score += TITLE_KEYWORD_WEIGHT;
            }
        }
        for token in &content_tokens {
            if query_tokens.contains(token) {
                // --- 3c. 打印匹配到的词 ---
                println!(">>> Debug: Content keyword hit: \"{}\" (Weight: {})", token, CONTENT_KEYWORD_WEIGHT);
                raw_keyword_score += CONTENT_KEYWORD_WEIGHT;
            }
        }

        // --- 3d. 打印原始和最终 Keyword Score ---
        println!(">>> Debug: Raw Keyword Score (Before ln): {:.6}", raw_keyword_score);
        let final_keyword_score = (raw_keyword_score + 1.0).ln();
        println!(">>> Debug: Final Keyword Score (After ln): {:.6}", final_keyword_score);

        candidates.push(SearchCandidate {
            id: point_id_str,
            vector_score: vector_score_val, // 保留原始分数
            keyword_score: final_keyword_score, // 存储 ln 处理后的分数
            rrf_score: 0.0, // 稍后计算
            payload: payload_map,
        });
        println!("--- Finished Processing Candidate #{} ---", idx + 1);
    }

    if candidates.is_empty() {
        println!(">>> Debug: No candidates found after initial processing.");
        return Ok(json!({
            "query": query,
            "results": []
        }));
    }

    // --- 准备 RRF 计算的详细日志 ---
    println!("\n--- Preparing for RRF Calculation ---");
    println!(">>> Debug: Total candidates for RRF: {}", candidates.len());

    // 4. 计算排名并应用 RRF
    // 4a. 获取向量分数排名 (分数越小排名越靠前)
    let mut vec_sorted_candidates = candidates.clone(); // 克隆用于排序，保留原始顺序
    vec_sorted_candidates.sort_unstable_by(|a, b| a.vector_score.partial_cmp(&b.vector_score).unwrap_or(std::cmp::Ordering::Equal));
    let mut vector_ranks: HashMap<String, usize> = HashMap::new();
    println!(">>> Debug: Vector Score Ranking (Top {}):", std::cmp::min(15, vec_sorted_candidates.len())); // 打印前 15 个
    for (rank, candidate) in vec_sorted_candidates.iter().enumerate() {
        vector_ranks.insert(candidate.id.clone(), rank + 1); // Rank 从 1 开始
        if rank < 15 { // 只打印前 15 个的排名信息
            println!(">>> Debug:   Rank {}: ID {}, VecScore {:.6}", rank + 1, candidate.id, candidate.vector_score);
        }
    }

    // 4b. 获取关键词分数排名 (分数越大排名越靠前)
    let mut kw_sorted_candidates = candidates.clone(); // 克隆用于排序
    kw_sorted_candidates.sort_unstable_by(|a, b| b.keyword_score.partial_cmp(&a.keyword_score).unwrap_or(std::cmp::Ordering::Equal));
    let mut keyword_ranks: HashMap<String, usize> = HashMap::new();
    println!(">>> Debug: Keyword Score Ranking (Top {}):", std::cmp::min(15, kw_sorted_candidates.len())); // 打印前 15 个
    for (rank, candidate) in kw_sorted_candidates.iter().enumerate() {
        keyword_ranks.insert(candidate.id.clone(), rank + 1); // Rank 从 1 开始
        if rank < 15 { // 只打印前 15 个的排名信息
            println!(">>> Debug:   Rank {}: ID {}, KwScore {:.6}", rank + 1, candidate.id, candidate.keyword_score);
        }
    }

    let num_candidates = candidates.len();
    println!(">>> Debug: Calculating RRF scores for {} candidates...", num_candidates);

    // 4c. 计算 RRF 分数
    // --- 4d. 打印 RRF 计算过程 ---
    println!(">>> Debug: RRF Score Calculation Details (using RRF_K = {}):", RRF_K);
    for candidate in &mut candidates {
        let vec_rank = vector_ranks.get(&candidate.id).copied().unwrap_or(num_candidates + 1);
        let kw_rank = keyword_ranks.get(&candidate.id).copied().unwrap_or(num_candidates + 1);

        candidate.rrf_score = (1.0 / (RRF_K + vec_rank as f64)) + (1.0 / (RRF_K + kw_rank as f64));

        // 打印每个 candidate 的 RRF 计算细节
        println!(">>> Debug:   ID: {}, VecRank: {}, KwRank: {}, RRF Score: {:.6} (VecTerm: {:.6}, KwTerm: {:.6})",
                 candidate.id,
                 vec_rank,
                 kw_rank,
                 candidate.rrf_score,
                 1.0 / (RRF_K + vec_rank as f64), // 打印 RRF 的向量项
                 1.0 / (RRF_K + kw_rank as f64)  // 打印 RRF 的关键词项
        );
    }

    // 5. 按 RRF 分数最终排序 (分数越高越好)
    candidates.sort_unstable_by(|a, b| b.rrf_score.partial_cmp(&a.rrf_score).unwrap_or(std::cmp::Ordering::Equal));
    println!(">>> Debug: Candidates sorted by final RRF score.");

    // 6. 提取 Top N 结果并格式化
    println!(">>> Debug: Formatting top {} results...", FINAL_TOP_N);
    let top_results: Vec<Value> = candidates
        .into_iter()
        .take(FINAL_TOP_N)
        .map(|cand| {
            // --- 6a. 打印最终被选中的 Top N 结果的信息 ---
            println!(">>> Debug: Final Top Result -> ID: {}, Final RRF Score: {:.6}, VecScore: {:.4}, KwScore: {:.4}",
                     cand.id, cand.rrf_score, cand.vector_score, cand.keyword_score);

            // 从 cand.payload 中提取所需字段用于最终输出
            let filename = extract_string_payload(&cand.payload, "filename");
            let content = extract_string_payload(&cand.payload, "content");
            let archive_id = extract_string_payload(&cand.payload, "archive_id");
            let chunk_index = extract_string_payload(&cand.payload, "chunk_index");

            json!({
                "id": cand.id,
                "score": format!("{:.6}", cand.rrf_score), // 使用 RRF 分数作为最终排序依据
                "debug_scores": { // 可选：添加调试信息
                    "vector_score": format!("{:.4}", cand.vector_score),
                    "keyword_score": format!("{:.4}", cand.keyword_score),
                },
                "archive_id": archive_id,
                "chunk_index": chunk_index,
                "filename": filename,
                "title": filename, // 仍然使用 filename 作为 title
                "content": content,
            })
        })
        .collect();

    // 7. 返回最终结果
    println!(">>> Debug: Search completed. Returning {} results.", top_results.len());
    Ok(json!({
        "query": query,
        "results": top_results
    }))
}


pub async fn write_content(filename: String, content: String, archive_id: Option<String>) -> Result<(), Box<dyn std::error::Error>> {
    let db_client = config::vector_store::get_db(); // 获取客户端

    let collection_name = config::global_variable::get("CONFIG_VECTOR_STORE_COLLECTION_NAME")
        .ok_or("缺少集合名称配置")?; // 使用 ok_or 或 expect 进行更安全的处理

    let collections_list = db_client.list_collections().await?;
    let collection_exists = collections_list.collections.iter().any(|c| c.name == collection_name);

    println!("collection_exists: {}, {}", collection_exists, collection_name);

    if !collection_exists {
        let sample_vector = services::embeddings::text_to_embedding("测试文本").await?;
        let vector_dim = sample_vector.len() as u64;
        db_client
            .create_collection(
                CreateCollectionBuilder::new(&collection_name)
                    .vectors_config(VectorParamsBuilder::new(vector_dim, Distance::Cosine)),
            )
            .await?;
    }

    const MAX_CHUNK_LEN: usize = 500; // 调整这个值，需要考虑模型处理能力和句子长度分布
    const CHUNK_OVERLAP: usize = 50;  // 这个 overlap 主要用于 fallback 的字符分割
    println!(">>> Debug: Chunking content for '{}' using sentence-based strategy (max_len: {}, overlap_for_fallback: {})...", filename, MAX_CHUNK_LEN, CHUNK_OVERLAP);
    // 使用新的分块函数
    let chunks = chunk_text_by_sentence(&content, MAX_CHUNK_LEN, CHUNK_OVERLAP);
    println!(">>> Debug: Generated {} chunks.", chunks.len());

    let mut points = Vec::new(); // 存储待插入的点

    // 处理 archive_id，如果未提供则生成新的 UUID
    let _archive_id = archive_id.unwrap_or_else(|| Uuid::new_v4().to_string());

    // 遍历所有文本块
    for (chunk_index, chunk) in chunks.iter().enumerate() {
        // 跳过空的或仅包含空白的块
        if chunk.trim().is_empty() {
            println!("跳过索引 {} 处的空块", chunk_index);
            continue;
        }
        println!("正在嵌入块 {} (长度 {} 字符)...", chunk_index, chunk.chars().count());
        // 调用嵌入服务获取向量
        let vector = match services::embeddings::text_to_embedding(chunk).await {
            Ok(v) => v,
            Err(e) => {
                // 如果嵌入失败，打印错误并跳过这个块
                eprintln!("嵌入文件 {} 的块 {} 时出错: {}", filename, chunk_index, e);
                continue;
            }
        };

        // 构建 Qdrant 的 Payload
        let payload_json = json!({
                "filename": filename, // 如果 filename 在循环后还需要使用，考虑 clone
                "content": chunk,
                "archive_id": _archive_id, // 如果 _archive_id 需要被多次使用，考虑 clone
                "chunk_index": chunk_index.to_string() // 最好将索引也存为字符串或整数，这里存为整数
            });

        // 尝试将 serde_json::Value 转换为 Qdrant Payload
        let payload: Payload = match payload_json.try_into() {
            Ok(p) => p,
            Err(e) => {
                eprintln!("将 payload 转换为 Qdrant Payload 时出错: {}", e);
                continue; // 如果转换失败，跳过这个点
            }
        };

        // 为每个点生成唯一的 UUID 作为 ID
        let point_id = Uuid::new_v4().to_string();
        // 创建 PointStruct 并添加到列表中
        points.push(PointStruct::new(point_id, vector, payload));
    }

    // 如果没有生成任何有效的点（可能所有块都嵌入失败或为空）
    if points.is_empty() {
        println!("未能为文件生成任何有效的点: {}", filename);
        // 根据你的逻辑决定这里是应该报错还是仅记录警告
        return Ok(()); // 或者返回一个错误
    }

    println!("正在为文件 {} Upsert {} 个点", filename, points.len());
    // 执行批量 Upsert 操作
    db_client
        .upsert_points(
            UpsertPointsBuilder::new(&collection_name, points) // 对 collection_name 使用借用
                .wait(true) // 可选：等待 Qdrant 确认写入完成，确保一致性，但可能稍慢
        )
        .await?;

    println!("成功存储文件数据: {}", filename);

    Ok(())
}


pub async fn delete_by_field(
    archive_id: &str,
) -> Result<(), Box<dyn std::error::Error>> {
    let db_client = config::vector_store::get_db();
    let collection_name = config::global_variable::get("CONFIG_VECTOR_STORE_COLLECTION_NAME").unwrap();

    let filter = Filter {
        must: vec![Condition::from(FieldCondition {
            key: "archive_id".to_string(),
            r#match: Some(Match {
                match_value: Some(MatchValue::Text(archive_id.to_string())),
            }),
            ..Default::default()
        })],
        ..Default::default()
    };

    // 构建删除请求
    let delete_request = DeletePoints {
        collection_name: collection_name.to_string(),
        points: Some(PointsSelector::from(filter)),
        wait: Some(true), // 等待操作完成
        ..Default::default()
    };

    // 执行删除操作
    let response = db_client.delete_points(delete_request).await?;

    Ok(())
}


pub async fn point_exists_by_doc_id(
    archive_id: &str,
) -> Result<bool, Box<dyn std::error::Error + Send + Sync>> {
    let db_client = config::vector_store::get_db();
    let collection_name = config::global_variable::get("CONFIG_VECTOR_STORE_COLLECTION_NAME").unwrap();

    let filter = Filter {
        must: vec![Condition::from(FieldCondition {
            key: "archive_id".to_string(), // 正确的字段名
            r#match: Some(Match {
                match_value: Some(MatchValue::Text(archive_id.to_string())),
            }),
            ..Default::default()
        })],
        ..Default::default()
    };

    let scroll_request = ScrollPoints {
        collection_name: collection_name.to_string(),
        filter: Some(filter),
        limit: Some(1), // 只需检查是否存在，限制为1
        with_payload: Some(true.into()),
        ..Default::default()
    };

    let response = db_client.scroll(scroll_request).await?;

    println!("response: {:?}", response);

    Ok(!response.result.is_empty())
}

pub async fn clear_notes_store() -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    // 构建删除请求
    let db_client = config::vector_store::get_db();
    let collection_name = config::global_variable::get("CONFIG_VECTOR_STORE_COLLECTION_NAME").unwrap();

    let delete_request = DeletePoints {
        collection_name: collection_name.to_string(),
        points: Some(PointsSelector::from(Filter::default())),
        wait: Some(true), // 等待操作完成
        ..Default::default()
    };

    // 执行删除操作
    db_client.delete_points(delete_request).await?;

    Ok(())
}