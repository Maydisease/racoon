use jieba_rs::Jieba;
use regex::Regex;
use std::collections::{HashMap, HashSet};
use std::time::Instant;
use rayon::prelude::*;
use stop_words;
use lazy_static::lazy_static;
use std::cmp::Ordering;

lazy_static! {
    static ref MEANINGLESS_CHARS: HashSet<&'static str> = [
        ",", ".", "!", "?", "-", "_", "(", ")", "[", "]", "{", "}", "，", "。", "！", "？", "、", "#", ":", "：", "）",
        "├", "─", "【", "】"
    ].iter().cloned().collect();

    static ref STOP_WORDS: HashSet<String> = {
        let mut stopwords = stop_words::get(stop_words::LANGUAGE::English);
        stopwords.extend(stop_words::get(stop_words::LANGUAGE::Chinese));
        stopwords.into_iter().collect()
    };

    static ref RE: Regex = Regex::new(r"[a-zA-Z0-9]+|[\u4e00-\u9fa5]+").unwrap();
}

pub fn run(content: &str, corpus: &[String], allow_duplicates: bool, top_n: usize) -> Vec<(String, f64)> {
    let start = Instant::now();

    let jieba = Jieba::new();

    // **步骤 1：处理语料库，计算 IDF 值**
    let total_docs = corpus.len() as f64 + 1.0; // 包含当前文档

    // Process each document in the corpus and collect the token sets
    let doc_token_sets: Vec<HashSet<String>> = corpus.par_iter().map(|doc| {
        let tokens: HashSet<String> = RE.find_iter(doc)
            .map(|mat| mat.as_str().to_string())
            .flat_map(|token| {
                if token.chars().next().unwrap().is_ascii() {
                    vec![token.to_lowercase()]
                } else {
                    jieba.cut(&token, false).into_iter().map(|s| s.to_string()).collect::<Vec<_>>()
                }
            })
            .filter(|token| !MEANINGLESS_CHARS.contains(token.as_str()))
            .filter(|token| token.chars().count() > 1)
            .filter(|token| !STOP_WORDS.contains(token))
            .filter(|token| !token.chars().all(|c| c.is_digit(10)))
            .collect();

        tokens
    }).collect();

    // Now, update df sequentially
    let mut df = HashMap::new();

    for tokens in doc_token_sets {
        for token in tokens {
            df.entry(token).and_modify(|e| *e += 1.0).or_insert(1.0);
        }
    }

    // 处理当前文档的词汇集合，更新 df
    let tokens_in_current_doc: HashSet<String> = RE.find_iter(content)
        .map(|mat| mat.as_str().to_string())
        .flat_map(|token| {
            if token.chars().next().unwrap().is_ascii() {
                vec![token.to_lowercase()]
            } else {
                jieba.cut(&token, false).into_iter().map(|s| s.to_string()).collect::<Vec<_>>()
            }
        })
        .filter(|token| !MEANINGLESS_CHARS.contains(token.as_str()))
        .filter(|token| token.chars().count() > 1)
        .filter(|token| !STOP_WORDS.contains(token))
        .filter(|token| !token.chars().all(|c| c.is_digit(10)))
        .collect();

    for token in &tokens_in_current_doc {
        df.entry(token.clone()).and_modify(|e| *e += 1.0).or_insert(1.0);
    }

    // 计算 IDF 值
    let idf_scores: HashMap<String, f64> = df.par_iter()
        .map(|(token, &doc_count)| {
            let idf = (total_docs / doc_count).ln() + 1.0; // 加 1 防止除零，并平滑 IDF 值
            (token.clone(), idf)
        })
        .collect();

    // **步骤 2：处理当前文档，计算 TF 值**
    let tokens: Vec<String> = tokens_in_current_doc.iter().cloned().collect();

    // 计算词频 TF
    let mut frequencies = HashMap::new();
    for token in &tokens {
        *frequencies.entry(token.clone()).or_insert(0) += 1;
    }

    // 计算 TF 值
    let total_terms = tokens.len() as f64;
    let tf_scores: HashMap<String, f64> = frequencies.par_iter()
        .map(|(token, count)| (token.clone(), *count as f64 / total_terms))
        .collect();

    // **步骤 3：计算 TF-IDF 值**
    let tfidf_scores: HashMap<String, f64> = tf_scores.par_iter()
        .map(|(token, tf)| {
            let idf = idf_scores.get(token).unwrap_or(&1.0);
            (token.clone(), tf * idf)
        })
        .collect();

    // **步骤 4：提取关键词**
    let mut tfidf_vec: Vec<(String, f64)> = tfidf_scores.into_iter().collect();

    // 排序
    tfidf_vec.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(Ordering::Equal));

    // 去重（如果需要）
    let final_tokens: Vec<(String, f64)> = if allow_duplicates {
        tfidf_vec.into_iter().take(top_n).collect()
    } else {
        let mut seen = HashSet::new();
        tfidf_vec.into_iter()
            .filter(|(token, _)| seen.insert(token.clone()))
            .take(top_n)
            .collect()
    };

    // 打印耗时
    let duration = start.elapsed();
    println!("Time elapsed in keyword extraction: {:?}", duration);

    final_tokens
}