use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::config::global_variable;
use crate::model::whiteboard::{self, BOARD_KIND_NORMAL};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MigratedFlowchartItem {
    pub flowchart_id: i64,
    pub flowchart_key: String,
    pub board_id: String,
    pub title: String,
    pub node_count: usize,
    pub edge_count: usize,
    pub status: String, // "migrated" | "updated" | "skipped"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FlowchartMigrationReport {
    pub total_flowcharts: usize,
    pub migrated_count: usize,
    pub updated_count: usize,
    pub skipped_count: usize,
    pub items: Vec<MigratedFlowchartItem>,
}

#[derive(Debug, Clone)]
pub struct ConvertedWhiteboardDoc {
    pub doc_json: String,
    pub viewport_json: String,
    pub node_count: usize,
    pub edge_count: usize,
}

#[derive(Debug, Clone, Copy)]
struct Rgba {
    r: u8,
    g: u8,
    b: u8,
    a: f64,
}

impl Rgba {
    fn luminance(self) -> f64 {
        (0.299 * self.r as f64 + 0.587 * self.g as f64 + 0.114 * self.b as f64) / 255.0
    }

    fn is_very_dark(self) -> bool {
        self.a > 0.3 && self.luminance() < 0.25
    }

    fn is_near_white(self) -> bool {
        self.a > 0.5 && self.luminance() > 0.90
    }

    fn to_rgb_string(self) -> String {
        format!("rgb({}, {}, {})", self.r, self.g, self.b)
    }

    fn with_alpha(self, alpha: f64) -> String {
        format!("rgba({}, {}, {}, {:.2})", self.r, self.g, self.b, alpha.clamp(0.0, 1.0))
    }
}

fn parse_css_color(raw: &str) -> Option<Rgba> {
    let s = raw.trim();
    if s.is_empty() || s.eq_ignore_ascii_case("none") || s.eq_ignore_ascii_case("transparent") {
        return None;
    }
    if let Some(hex) = s.strip_prefix('#') {
        let chars: Vec<char> = hex.chars().collect();
        match chars.len() {
            3 => {
                let r = u8::from_str_radix(&format!("{}{}", chars[0], chars[0]), 16).ok()?;
                let g = u8::from_str_radix(&format!("{}{}", chars[1], chars[1]), 16).ok()?;
                let b = u8::from_str_radix(&format!("{}{}", chars[2], chars[2]), 16).ok()?;
                return Some(Rgba { r, g, b, a: 1.0 });
            }
            6 => {
                let r = u8::from_str_radix(&hex[0..2], 16).ok()?;
                let g = u8::from_str_radix(&hex[2..4], 16).ok()?;
                let b = u8::from_str_radix(&hex[4..6], 16).ok()?;
                return Some(Rgba { r, g, b, a: 1.0 });
            }
            8 => {
                let r = u8::from_str_radix(&hex[0..2], 16).ok()?;
                let g = u8::from_str_radix(&hex[2..4], 16).ok()?;
                let b = u8::from_str_radix(&hex[4..6], 16).ok()?;
                let a = u8::from_str_radix(&hex[6..8], 16).ok()? as f64 / 255.0;
                return Some(Rgba { r, g, b, a });
            }
            _ => return None,
        }
    }
    let lower = s.to_ascii_lowercase();
    let inner = lower
        .strip_prefix("rgba(")
        .or_else(|| lower.strip_prefix("rgb("))
        .and_then(|v| v.strip_suffix(')'))?;
    let parts: Vec<&str> = inner.split(',').map(|p| p.trim()).collect();
    if parts.len() < 3 {
        return None;
    }
    let r = parts[0].parse::<f64>().ok()?.clamp(0.0, 255.0).round() as u8;
    let g = parts[1].parse::<f64>().ok()?.clamp(0.0, 255.0).round() as u8;
    let b = parts[2].parse::<f64>().ok()?.clamp(0.0, 255.0).round() as u8;
    let a = if parts.len() >= 4 {
        parts[3].parse::<f64>().ok().unwrap_or(1.0).clamp(0.0, 1.0)
    } else {
        1.0
    };
    Some(Rgba { r, g, b, a })
}

fn parse_px(val: Option<&Value>) -> Option<f64> {
    let v = val?;
    if let Some(n) = v.as_f64() {
        return Some(n);
    }
    let s = v.as_str()?.trim();
    let num = s.strip_suffix("px").unwrap_or(s).trim();
    num.parse::<f64>().ok()
}

fn parse_font_size(val: Option<&Value>) -> i64 {
    parse_px(val)
        .map(|n| n.round().clamp(10.0, 48.0) as i64)
        .unwrap_or(14)
}

fn str_field<'a>(obj: &'a Value, key: &str) -> Option<&'a str> {
    obj.get(key)
        .and_then(|v| v.as_str())
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
}

fn parse_anchor_from_handle(handle: Option<&str>) -> Option<&'static str> {
    let h = handle?.trim().to_ascii_lowercase();
    if h.starts_with("top") {
        Some("top")
    } else if h.starts_with("right") {
        Some("right")
    } else if h.starts_with("bottom") {
        Some("bottom")
    } else if h.starts_with("left") {
        Some("left")
    } else {
        None
    }
}

fn infer_anchor(dx: f64, dy: f64) -> &'static str {
    if dx.abs() >= dy.abs() {
        if dx >= 0.0 { "right" } else { "left" }
    } else if dy >= 0.0 {
        "bottom"
    } else {
        "top"
    }
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn normalize_ts_ms(raw: i64, fallback: i64) -> i64 {
    if raw <= 0 {
        return fallback;
    }
    if raw < 10_000_000_000 {
        raw * 1000
    } else {
        raw
    }
}

/// 将旧版 flowchart-exp (React Flow) 的 config JSON 无损转换为新版白板 WhiteboardDoc JSON。
pub fn convert_flowchart_config_to_whiteboard(config_raw: &str) -> ConvertedWhiteboardDoc {
    let parsed: Value = serde_json::from_str(config_raw).unwrap_or_else(|_| json!({}));
    let raw_nodes = parsed
        .get("nodes")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let raw_edges = parsed
        .get("edges")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    // 建立 id -> raw_node 索引用于递归解析 parentId / parentNode 相对坐标
    let mut node_map: HashMap<String, &Value> = HashMap::new();
    for n in &raw_nodes {
        if let Some(id) = str_field(n, "id") {
            node_map.insert(id.to_string(), n);
        }
    }

    // 计算每个节点的绝对坐标 (abs_x, abs_y)
    let mut abs_pos_map: HashMap<String, (f64, f64)> = HashMap::new();
    for n in &raw_nodes {
        let Some(id) = str_field(n, "id") else { continue };
        let mut x = 0.0;
        let mut y = 0.0;
        let mut cur_id = Some(id.to_string());
        let mut visited = HashSet::new();
        while let Some(cid) = cur_id {
            if !visited.insert(cid.clone()) {
                break;
            }
            if let Some(cur) = node_map.get(&cid) {
                let px = cur
                    .get("position")
                    .and_then(|p| p.get("x"))
                    .and_then(|v| v.as_f64())
                    .unwrap_or(0.0);
                let py = cur
                    .get("position")
                    .and_then(|p| p.get("y"))
                    .and_then(|v| v.as_f64())
                    .unwrap_or(0.0);
                x += px;
                y += py;
                cur_id = str_field(cur, "parentId")
                    .or_else(|| str_field(cur, "parentNode"))
                    .map(|s| s.to_string());
            } else {
                break;
            }
        }
        abs_pos_map.insert(id.to_string(), (x, y));
    }

    // 区分有标签/有样式的 myGroup（转为 frame）与纯隐式编组的 myGroup（转为子节点 groupId）
    let mut invisible_groups: HashSet<String> = HashSet::new();
    let mut frame_group_ids: HashSet<String> = HashSet::new();
    for n in &raw_nodes {
        let Some(id) = str_field(n, "id") else { continue };
        let ntype = str_field(n, "type").unwrap_or("rectangle");
        if ntype == "myGroup" || ntype == "group" {
            let data = n.get("data").unwrap_or(&Value::Null);
            let has_label = str_field(data, "label").is_some();
            let has_fill = str_field(data, "styleFillColor").is_some();
            let has_border = str_field(data, "styleBorderColor").is_some();
            if has_label || has_fill || has_border {
                frame_group_ids.insert(id.to_string());
            } else {
                invisible_groups.insert(id.to_string());
            }
        }
    }

    // 预提取每个节点的尺寸（优先 measured -> width/height -> style -> 类型默认值）
    let mut size_map: HashMap<String, (f64, f64)> = HashMap::new();
    for n in &raw_nodes {
        let Some(id) = str_field(n, "id") else { continue };
        let ntype = str_field(n, "type").unwrap_or("rectangle");
        let (def_w, def_h) = match ntype {
            "text" => (120.0, 40.0),
            "diamond" => (120.0, 120.0),
            "ellipse" => (120.0, 80.0),
            "myGroup" | "group" => (240.0, 180.0),
            _ => (120.0, 80.0),
        };
        let measured = n.get("measured");
        let style = n.get("style");
        let w = parse_px(measured.and_then(|m| m.get("width")))
            .or_else(|| parse_px(n.get("width")))
            .or_else(|| parse_px(style.and_then(|s| s.get("width"))))
            .unwrap_or(def_w)
            .max(36.0);
        let h = parse_px(measured.and_then(|m| m.get("height")))
            .or_else(|| parse_px(n.get("height")))
            .or_else(|| parse_px(style.and_then(|s| s.get("height"))))
            .unwrap_or(def_h)
            .max(28.0);
        size_map.insert(id.to_string(), (w, h));
    }

    // 为 frame 节点按其直接/间接子节点包围盒做适度外扩，确保子节点与顶部标题条不重叠
    let mut frame_bounds: HashMap<String, (f64, f64, f64, f64)> = HashMap::new();
    for fid in &frame_group_ids {
        let (fx, fy) = *abs_pos_map.get(fid).unwrap_or(&(0.0, 0.0));
        let (fw, fh) = *size_map.get(fid).unwrap_or(&(240.0, 180.0));
        let mut min_x = fx;
        let mut min_y = fy;
        let mut max_x = fx + fw;
        let mut max_y = fy + fh;
        let mut has_child = false;
        for child in &raw_nodes {
            let Some(cid) = str_field(child, "id") else { continue };
            let pid = str_field(child, "parentId").or_else(|| str_field(child, "parentNode"));
            if pid == Some(fid.as_str()) {
                let (cx, cy) = *abs_pos_map.get(cid).unwrap_or(&(0.0, 0.0));
                let (cw, ch) = *size_map.get(cid).unwrap_or(&(120.0, 80.0));
                if !has_child {
                    has_child = true;
                }
                min_x = min_x.min(cx - 16.0);
                min_y = min_y.min(cy - 24.0);
                max_x = max_x.max(cx + cw + 16.0);
                max_y = max_y.max(cy + ch + 16.0);
            }
        }
        frame_bounds.insert(fid.clone(), (min_x, min_y, (max_x - min_x).max(fw), (max_y - min_y).max(fh)));
    }

    // 收集 frame 与普通内容节点，分别排序 zIndex（确保所有 frame 位于内容节点之下）
    let mut frame_entries: Vec<(f64, Value)> = Vec::new();
    let mut content_entries: Vec<(i64, usize, Value)> = Vec::new();
    let mut node_centers: HashMap<String, (f64, f64)> = HashMap::new();
    let mut valid_node_ids: HashSet<String> = HashSet::new();

    for (idx, n) in raw_nodes.iter().enumerate() {
        let Some(id) = str_field(n, "id") else { continue };
        let ntype = str_field(n, "type").unwrap_or("rectangle");
        if invisible_groups.contains(id) {
            continue;
        }

        let data = n.get("data").unwrap_or(&Value::Null);
        let raw_label = data
            .get("label")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let fill_raw = str_field(data, "styleFillColor");
        let border_raw = str_field(data, "styleBorderColor");
        let font_raw = str_field(data, "styleFontColor");
        let font_size = parse_font_size(data.get("styleFontSize"));
        let raw_z = n.get("zIndex").and_then(|v| v.as_i64()).unwrap_or(idx as i64);

        // 若直接父级是纯隐式编组，则记录 groupId 保持成组移动能力
        let parent_id = str_field(n, "parentId").or_else(|| str_field(n, "parentNode"));
        let group_id = parent_id
            .filter(|pid| invisible_groups.contains(*pid))
            .map(|pid| format!("grp_{pid}"));

        if frame_group_ids.contains(id) {
            let (fx, fy, fw, fh) = *frame_bounds.get(id).unwrap_or(&(0.0, 0.0, 240.0, 180.0));
            let base_rgba = border_raw
                .and_then(parse_css_color)
                .or_else(|| fill_raw.and_then(parse_css_color))
                .filter(|c| !c.is_very_dark() && !c.is_near_white())
                .unwrap_or(Rgba { r: 96, g: 165, b: 250, a: 1.0 });

            let title = if raw_label.trim().is_empty() {
                "分组".to_string()
            } else {
                raw_label.trim().to_string()
            };

            let wb_node = json!({
                "id": id,
                "type": "frame",
                "x": fx.round(),
                "y": fy.round(),
                "width": fw.round(),
                "height": fh.round(),
                "zIndex": 1,
                "data": {
                    "title": title,
                    "tint": base_rgba.with_alpha(0.09),
                    "border": base_rgba.with_alpha(0.48),
                    "accent": base_rgba.to_rgb_string(),
                }
            });
            node_centers.insert(id.to_string(), (fx + fw * 0.5, fy + fh * 0.5));
            valid_node_ids.insert(id.to_string());
            frame_entries.push((fw * fh, wb_node));
            continue;
        }

        let (ax, ay) = *abs_pos_map.get(id).unwrap_or(&(0.0, 0.0));
        let (w, h) = *size_map.get(id).unwrap_or(&(120.0, 80.0));

        let wb_node = if ntype == "text" && fill_raw.is_none() {
            let text_color = match font_raw.and_then(parse_css_color) {
                Some(c) if !c.is_very_dark() => font_raw.unwrap().to_string(),
                _ => "#EDF2FA".to_string(),
            };
            let mut obj = json!({
                "id": id,
                "type": "text",
                "x": ax.round(),
                "y": ay.round(),
                "width": w.round(),
                "height": h.round(),
                "zIndex": 100,
                "data": {
                    "text": raw_label,
                    "fontSize": font_size,
                    "fontWeight": "normal",
                    "color": text_color,
                    "align": "center",
                    "verticalAlign": "middle"
                }
            });
            if let Some(gid) = group_id {
                obj["groupId"] = json!(gid);
            }
            obj
        } else {
            let shape_kind = match ntype {
                "diamond" => "diamond",
                "ellipse" => "ellipse",
                _ => "rect",
            };

            let (fill, stroke, text_color) = resolve_shape_colors(fill_raw, border_raw, font_raw);
            let mut obj = json!({
                "id": id,
                "type": "shape",
                "x": ax.round(),
                "y": ay.round(),
                "width": w.round(),
                "height": h.round(),
                "zIndex": 100,
                "data": {
                    "shape": shape_kind,
                    "text": raw_label,
                    "fill": fill,
                    "stroke": stroke,
                    "strokeWidth": 2,
                    "strokeStyle": "solid",
                    "fontSize": font_size,
                    "textColor": text_color,
                    "textAlign": "center",
                    "verticalAlign": "middle"
                }
            });
            if let Some(gid) = group_id {
                obj["groupId"] = json!(gid);
            }
            obj
        };

        node_centers.insert(id.to_string(), (ax + w * 0.5, ay + h * 0.5));
        valid_node_ids.insert(id.to_string());
        content_entries.push((raw_z, idx, wb_node));
    }

    // 面积大的外层 frame 在最底层
    frame_entries.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
    content_entries.sort_by_key(|(z, idx, _)| (*z, *idx));

    let mut out_nodes: Vec<Value> = Vec::with_capacity(frame_entries.len() + content_entries.len());
    let mut z_cursor: i64 = 1;
    for (_, mut frame_node) in frame_entries {
        frame_node["zIndex"] = json!(z_cursor);
        z_cursor += 1;
        out_nodes.push(frame_node);
    }
    let mut content_z = z_cursor.max(100);
    for (_, _, mut cnode) in content_entries {
        cnode["zIndex"] = json!(content_z);
        content_z += 1;
        out_nodes.push(cnode);
    }

    // 转换连线（过滤悬空边 + 修正 markerStart/markerEnd 箭头方向 + 暗色画布线条提亮）
    let mut out_edges: Vec<Value> = Vec::new();
    let mut seen_edge_ids: HashSet<String> = HashSet::new();
    for (idx, e) in raw_edges.iter().enumerate() {
        let Some(src) = str_field(e, "source") else { continue };
        let Some(tgt) = str_field(e, "target") else { continue };
        if !valid_node_ids.contains(src) || !valid_node_ids.contains(tgt) {
            continue;
        }
        let (sx, sy) = *node_centers.get(src).unwrap_or(&(0.0, 0.0));
        let (tx, ty) = *node_centers.get(tgt).unwrap_or(&(0.0, 0.0));

        let src_anchor = parse_anchor_from_handle(str_field(e, "sourceHandle"))
            .unwrap_or_else(|| infer_anchor(tx - sx, ty - sy));
        let tgt_anchor = parse_anchor_from_handle(str_field(e, "targetHandle"))
            .unwrap_or_else(|| infer_anchor(sx - tx, sy - ty));

        let has_marker_start = e
            .get("markerStart")
            .is_some_and(|v| !v.is_null() && v != &Value::Bool(false));
        let has_marker_end = e
            .get("markerEnd")
            .is_some_and(|v| !v.is_null() && v != &Value::Bool(false));

        // flowchart-exp 默认把箭头写在 markerStart（指向 source），白板箭头固定在 toNodeId 端，需对调保证视觉方向 100% 一致
        let (from_id, from_anchor, to_id, to_anchor, arrow_end) =
            if has_marker_start && !has_marker_end {
                (tgt, tgt_anchor, src, src_anchor, true)
            } else if has_marker_end {
                (src, src_anchor, tgt, tgt_anchor, true)
            } else {
                (src, src_anchor, tgt, tgt_anchor, false)
            };

        let style_obj = e.get("style").unwrap_or(&Value::Null);
        let raw_stroke = str_field(style_obj, "stroke")
            .or_else(|| e.get("markerEnd").and_then(|m| str_field(m, "color")))
            .or_else(|| e.get("markerStart").and_then(|m| str_field(m, "color")));
        let color = match raw_stroke.and_then(parse_css_color) {
            Some(c) if !c.is_very_dark() => raw_stroke.unwrap().to_string(),
            _ => "#8FA3BF".to_string(),
        };

        let stroke_width = parse_px(style_obj.get("strokeWidth"))
            .map(|w| w.clamp(1.6, 4.0))
            .unwrap_or(2.0);
        let animated = e.get("animated").and_then(|v| v.as_bool()).unwrap_or(false);
        let has_dash = str_field(style_obj, "strokeDasharray").is_some();
        let dashed = animated || has_dash;

        let label = e
            .get("data")
            .and_then(|d| str_field(d, "label"))
            .or_else(|| str_field(e, "label"))
            .map(|s| s.to_string());

        let base_id = str_field(e, "id")
            .map(|s| s.to_string())
            .unwrap_or_else(|| format!("edge_{idx}"));
        let edge_id = if seen_edge_ids.insert(base_id.clone()) {
            base_id
        } else {
            format!("{base_id}_{idx}")
        };

        let mut edge_val = json!({
            "id": edge_id,
            "fromNodeId": from_id,
            "fromAnchor": from_anchor,
            "toNodeId": to_id,
            "toAnchor": to_anchor,
            "style": "orthogonal",
            "color": color,
            "strokeWidth": stroke_width,
            "dashed": dashed,
            "arrowEnd": arrow_end,
        });
        if let Some(lbl) = label {
            edge_val["label"] = json!(lbl);
        }
        out_edges.push(edge_val);
    }

    let viewport_json = compute_fit_viewport(&out_nodes);
    let node_count = out_nodes.len();
    let edge_count = out_edges.len();
    let doc_val = json!({
        "version": 1,
        "nodes": out_nodes,
        "edges": out_edges,
        "strokes": [],
        "settings": {
            "showGrid": true
        }
    });

    ConvertedWhiteboardDoc {
        doc_json: doc_val.to_string(),
        viewport_json,
        node_count,
        edge_count,
    }
}

fn resolve_shape_colors(
    fill_raw: Option<&str>,
    border_raw: Option<&str>,
    font_raw: Option<&str>,
) -> (String, String, String) {
    let parsed_fill = fill_raw.and_then(parse_css_color);
    let parsed_border = border_raw.and_then(parse_css_color);
    let parsed_font = font_raw.and_then(parse_css_color);

    // 未设置自定义背景色的旧白底节点：适配为白板原生暗色中性卡片，保证高对比与统一质感
    let Some(fc) = parsed_fill else {
        let stroke = match parsed_border {
            Some(bc) if !bc.is_very_dark() => border_raw.unwrap().to_string(),
            _ => "#64748B".to_string(),
        };
        let text_color = match parsed_font {
            Some(tc) if !tc.is_very_dark() => font_raw.unwrap().to_string(),
            _ => "#EDF2FA".to_string(),
        };
        return ("#262D3E".to_string(), stroke, text_color);
    };

    // 用户显式选了白底：保持干净浅色卡片配深灰字与柔和灰边
    if fc.is_near_white() {
        let stroke = match parsed_border {
            Some(bc) if !bc.is_very_dark() => border_raw.unwrap().to_string(),
            _ => "#94A3B8".to_string(),
        };
        let text_color = match parsed_font {
            Some(tc) if tc.luminance() < 0.55 => font_raw.unwrap().to_string(),
            _ => "#1E293B".to_string(),
        };
        return ("#F8FAFC".to_string(), stroke, text_color);
    }

    // 彩色节点：完整保留用户原始配色，并保证边框与文字对比度清晰
    let fill = fill_raw.unwrap().to_string();
    let stroke = match parsed_border {
        Some(bc) if !bc.is_very_dark() => border_raw.unwrap().to_string(),
        _ => fc.to_rgb_string(),
    };
    let fill_lum = fc.luminance();
    let text_color = match parsed_font {
        Some(tc) if (tc.luminance() - fill_lum).abs() >= 0.28 => font_raw.unwrap().to_string(),
        _ => {
            if fill_lum > 0.62 {
                "#111827".to_string()
            } else {
                "#F8FAFC".to_string()
            }
        }
    };
    (fill, stroke, text_color)
}

fn compute_fit_viewport(nodes: &[Value]) -> String {
    if nodes.is_empty() {
        return r#"{"x":0,"y":0,"zoom":1}"#.to_string();
    }
    let mut min_x = f64::INFINITY;
    let mut min_y = f64::INFINITY;
    let mut max_x = f64::NEG_INFINITY;
    let mut max_y = f64::NEG_INFINITY;
    for n in nodes {
        let x = n.get("x").and_then(|v| v.as_f64()).unwrap_or(0.0);
        let y = n.get("y").and_then(|v| v.as_f64()).unwrap_or(0.0);
        let w = n.get("width").and_then(|v| v.as_f64()).unwrap_or(120.0);
        let h = n.get("height").and_then(|v| v.as_f64()).unwrap_or(80.0);
        min_x = min_x.min(x);
        min_y = min_y.min(y);
        max_x = max_x.max(x + w);
        max_y = max_y.max(y + h);
    }
    if !min_x.is_finite() || !min_y.is_finite() {
        return r#"{"x":0,"y":0,"zoom":1}"#.to_string();
    }
    let content_w = (max_x - min_x).max(120.0);
    let content_h = (max_y - min_y).max(80.0);
    let stage_w = 1120.0;
    let stage_h = 700.0;
    let zoom = ((stage_w - 140.0) / content_w)
        .min((stage_h - 140.0) / content_h)
        .clamp(0.35, 1.0);
    let cx = (min_x + max_x) * 0.5;
    let cy = (min_y + max_y) * 0.5;
    let vx = (stage_w * 0.5 - cx * zoom).round();
    let vy = (stage_h * 0.5 - cy * zoom).round();
    let zoom_rounded = (zoom * 100.0).round() / 100.0;
    json!({"x": vx, "y": vy, "zoom": zoom_rounded}).to_string()
}

fn ensure_migration_tables(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS whiteboard (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            kind TEXT NOT NULL DEFAULT 'normal',
            pinned INTEGER NOT NULL DEFAULT 0,
            node_count INTEGER NOT NULL DEFAULT 0,
            thumbnail TEXT NOT NULL DEFAULT '',
            viewport_json TEXT NOT NULL,
            doc_json TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS whiteboard_flowchart_migrations (
            flowchart_key TEXT PRIMARY KEY,
            board_id TEXT NOT NULL,
            migrated_at INTEGER NOT NULL
        );",
    )
    .map_err(|e| crate::tr_fmt!("初始化迁移表失败: {}", "初始化遷移表失敗: {}", "Failed to initialize migration table: {}", e))?;
    let _ = conn.execute(
        "ALTER TABLE whiteboard ADD COLUMN thumbnail TEXT NOT NULL DEFAULT ''",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE whiteboard ADD COLUMN kind TEXT NOT NULL DEFAULT 'normal'",
        [],
    );
    Ok(())
}

pub fn migrate_all_flowcharts(overwrite_existing: bool) -> Result<FlowchartMigrationReport, String> {
    let db_path = global_variable::get("PATH_DB_SAVE_PATH")
        .filter(|p| !p.trim().is_empty())
        .ok_or_else(|| crate::tr!("PATH_DB_SAVE_PATH 未初始化", "PATH_DB_SAVE_PATH 尚未初始化", "PATH_DB_SAVE_PATH is not initialized").to_string())?;
    migrate_all_flowcharts_at(Path::new(&db_path), overwrite_existing)
}

pub fn migrate_all_flowcharts_at(
    db_path: &Path,
    overwrite_existing: bool,
) -> Result<FlowchartMigrationReport, String> {
    // 先确保白板基础表结构已创建
    let _ = whiteboard::list_boards_at(db_path);
    let conn = crate::services::app_db::open_app_db_at(db_path)
        .map_err(|e| crate::tr_fmt!("打开数据库失败: {}", "開啟資料庫失敗: {}", "Failed to open database: {}", e))?;
    ensure_migration_tables(&conn)?;

    // 检查是否存在旧版 flowchart 表
    let has_flowchart_table: bool = conn
        .query_row(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'flowchart' LIMIT 1",
            [],
            |_| Ok(true),
        )
        .unwrap_or(false);
    if !has_flowchart_table {
        return Ok(FlowchartMigrationReport {
            total_flowcharts: 0,
            migrated_count: 0,
            updated_count: 0,
            skipped_count: 0,
            items: Vec::new(),
        });
    }

    let mut stmt = conn
        .prepare(
            "SELECT id, hash_id, title, config, update_time, create_time
             FROM flowchart
             WHERE is_delete = 0 OR is_delete IS NULL
             ORDER BY update_time DESC",
        )
        .map_err(|e| crate::tr_fmt!("读取旧流程图列表失败: {}", "讀取舊流程圖列表失敗: {}", "Failed to read legacy flowcharts: {}", e))?;

    struct RawFlowchartRow {
        id: i64,
        hash_id: String,
        title: String,
        config: String,
        update_time: i64,
        create_time: i64,
    }

    let rows = stmt
        .query_map([], |row| {
            Ok(RawFlowchartRow {
                id: row.get::<_, i64>(0).unwrap_or(0),
                hash_id: row.get::<_, Option<String>>(1)?.unwrap_or_default(),
                title: row.get::<_, Option<String>>(2)?.unwrap_or_default(),
                config: row.get::<_, Option<String>>(3)?.unwrap_or_default(),
                update_time: row.get::<_, Option<i64>>(4)?.unwrap_or(0),
                create_time: row.get::<_, Option<i64>>(5)?.unwrap_or(0),
            })
        })
        .map_err(|e| crate::tr_fmt!("解析旧流程图记录失败: {}", "解析舊流程圖紀錄失敗: {}", "Failed to parse legacy flowchart record: {}", e))?;

    let mut source_rows = Vec::new();
    for r in rows {
        if let Ok(item) = r {
            source_rows.push(item);
        }
    }

    let now = now_ms();
    let mut migrated_count = 0usize;
    let mut updated_count = 0usize;
    let mut skipped_count = 0usize;
    let mut report_items = Vec::with_capacity(source_rows.len());

    for fc in source_rows {
        let key = if !fc.hash_id.trim().is_empty() {
            fc.hash_id.trim().to_string()
        } else {
            format!("id_{}", fc.id)
        };
        let board_id = format!("fc_{key}");
        let title = if fc.title.trim().is_empty() {
            crate::tr_fmt!("流程图 {}", "流程圖 {}", "Flowchart {}", fc.id)
        } else {
            fc.title.trim().to_string()
        };

        let already_recorded: bool = conn
            .query_row(
                "SELECT 1 FROM whiteboard_flowchart_migrations WHERE flowchart_key = ?1 LIMIT 1",
                params![&key],
                |_| Ok(true),
            )
            .unwrap_or(false);
        let board_exists: bool = conn
            .query_row(
                "SELECT 1 FROM whiteboard WHERE id = ?1 LIMIT 1",
                params![&board_id],
                |_| Ok(true),
            )
            .unwrap_or(false);

        if !overwrite_existing && (already_recorded || board_exists) {
            skipped_count += 1;
            report_items.push(MigratedFlowchartItem {
                flowchart_id: fc.id,
                flowchart_key: key,
                board_id,
                title,
                node_count: 0,
                edge_count: 0,
                status: "skipped".to_string(),
            });
            continue;
        }

        let converted = convert_flowchart_config_to_whiteboard(&fc.config);
        let created_at = normalize_ts_ms(fc.create_time, now);
        let updated_at = normalize_ts_ms(fc.update_time, created_at);

        if board_exists {
            conn.execute(
                "UPDATE whiteboard
                 SET title = ?2, viewport_json = ?3, doc_json = ?4, node_count = ?5, thumbnail = '', updated_at = ?6
                 WHERE id = ?1",
                params![
                    &board_id,
                    &title,
                    &converted.viewport_json,
                    &converted.doc_json,
                    converted.node_count as i64,
                    now,
                ],
            )
            .map_err(|e| crate::tr_fmt!("更新迁移白板失败: {}", "更新遷移白板失敗: {}", "Failed to update migrated whiteboard: {}", e))?;
            updated_count += 1;
        } else {
            conn.execute(
                "INSERT INTO whiteboard (id, title, kind, pinned, node_count, thumbnail, viewport_json, doc_json, created_at, updated_at)
                 VALUES (?1, ?2, ?3, 0, ?4, '', ?5, ?6, ?7, ?8)",
                params![
                    &board_id,
                    &title,
                    BOARD_KIND_NORMAL,
                    converted.node_count as i64,
                    &converted.viewport_json,
                    &converted.doc_json,
                    created_at,
                    updated_at,
                ],
            )
            .map_err(|e| crate::tr_fmt!("写入迁移白板失败: {}", "寫入遷移白板失敗: {}", "Failed to write migrated whiteboard: {}", e))?;
            migrated_count += 1;
        }

        conn.execute(
            "INSERT INTO whiteboard_flowchart_migrations (flowchart_key, board_id, migrated_at)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(flowchart_key) DO UPDATE SET board_id = excluded.board_id, migrated_at = excluded.migrated_at",
            params![&key, &board_id, now],
        )
        .map_err(|e| crate::tr_fmt!("记录迁移状态失败: {}", "記錄遷移狀態失敗: {}", "Failed to record migration status: {}", e))?;

        report_items.push(MigratedFlowchartItem {
            flowchart_id: fc.id,
            flowchart_key: key,
            board_id,
            title,
            node_count: converted.node_count,
            edge_count: converted.edge_count,
            status: if board_exists { "updated".to_string() } else { "migrated".to_string() },
        });
    }

    Ok(FlowchartMigrationReport {
        total_flowcharts: report_items.len(),
        migrated_count,
        updated_count,
        skipped_count,
        items: report_items,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use uuid::Uuid;

    #[test]
    fn converts_shapes_groups_and_swaps_marker_start_edges() {
        let sample = json!({
            "nodes": [
                {
                    "id": "G1",
                    "type": "myGroup",
                    "position": { "x": 100, "y": 50 },
                    "style": { "width": 320, "height": 220 },
                    "data": { "label": "检索阶段", "styleFillColor": "RGBA(63,138,226,0.8)" },
                    "zIndex": 5000
                },
                {
                    "id": "N1",
                    "type": "rectangle",
                    "parentId": "G1",
                    "position": { "x": 20, "y": 40 },
                    "measured": { "width": 140, "height": 64 },
                    "data": { "label": "Query 改写", "styleFillColor": "#50A4EE", "styleFontColor": "#FFF" },
                    "zIndex": 1000
                },
                {
                    "id": "N2",
                    "type": "diamond",
                    "position": { "x": 500, "y": 90 },
                    "measured": { "width": 120, "height": 120 },
                    "data": { "label": "命中缓存?" },
                    "zIndex": 2000
                },
                {
                    "id": "N3",
                    "type": "text",
                    "position": { "x": 500, "y": 240 },
                    "measured": { "width": 120, "height": 36 },
                    "data": { "label": "备注说明" },
                    "zIndex": 3000
                }
            ],
            "edges": [
                {
                    "id": "E1",
                    "source": "N2",
                    "target": "N1",
                    "sourceHandle": "left-source",
                    "targetHandle": "right-target",
                    "markerStart": { "type": "arrowclosed", "color": "#333" },
                    "style": { "stroke": "#333", "strokeWidth": 1 },
                    "animated": true,
                    "data": { "label": "向量召回" }
                },
                {
                    "id": "E_orphan",
                    "source": "missing-1",
                    "target": "N1",
                    "sourceHandle": "right-source",
                    "targetHandle": "left-target"
                }
            ]
        });

        let res = convert_flowchart_config_to_whiteboard(&sample.to_string());
        assert_eq!(res.node_count, 4);
        assert_eq!(res.edge_count, 1);

        let doc: Value = serde_json::from_str(&res.doc_json).unwrap();
        let nodes = doc["nodes"].as_array().unwrap();
        // frame 必须在最底层（第一个）
        assert_eq!(nodes[0]["id"], "G1");
        assert_eq!(nodes[0]["type"], "frame");
        assert_eq!(nodes[0]["data"]["title"], "检索阶段");

        // N1 的绝对坐标 = parent(100,50) + rel(20,40) = (120,90)
        let n1 = nodes.iter().find(|n| n["id"] == "N1").unwrap();
        assert_eq!(n1["x"], 120.0);
        assert_eq!(n1["y"], 90.0);
        assert_eq!(n1["data"]["shape"], "rect");
        assert_eq!(n1["data"]["fill"], "#50A4EE");
        assert!(n1["zIndex"].as_i64().unwrap() > nodes[0]["zIndex"].as_i64().unwrap());

        // N2 默认未设颜色时转为暗色中性卡片
        let n2 = nodes.iter().find(|n| n["id"] == "N2").unwrap();
        assert_eq!(n2["data"]["shape"], "diamond");
        assert_eq!(n2["data"]["fill"], "#262D3E");
        assert_eq!(n2["data"]["textColor"], "#EDF2FA");

        // E1 有 markerStart（指向 N2），转换后应为 N1 -> N2 且 arrowEnd = true、dashed = true、orthogonal、亮色线条
        let edge = &doc["edges"][0];
        assert_eq!(edge["fromNodeId"], "N1");
        assert_eq!(edge["fromAnchor"], "right");
        assert_eq!(edge["toNodeId"], "N2");
        assert_eq!(edge["toAnchor"], "left");
        assert_eq!(edge["arrowEnd"], true);
        assert_eq!(edge["dashed"], true);
        assert_eq!(edge["style"], "orthogonal");
        assert_eq!(edge["color"], "#8FA3BF");
        assert_eq!(edge["label"], "向量召回");
    }

    #[test]
    fn migrates_sqlite_flowcharts_idempotently() {
        let tmp = std::env::temp_dir().join(format!("racoon_fc_mig_{}.sqlite3", Uuid::new_v4()));
        {
            let conn = Connection::open(&tmp).unwrap();
            conn.execute_batch(
                "CREATE TABLE flowchart (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    hash_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    is_delete INTEGER DEFAULT 0,
                    config TEXT NOT NULL,
                    thumb_url TEXT NOT NULL,
                    update_time INTEGER,
                    create_time INTEGER
                );",
            )
            .unwrap();
            let cfg = json!({
                "nodes": [
                    { "id": "A", "type": "rectangle", "position": { "x": 0, "y": 0 }, "measured": { "width": 120, "height": 60 }, "data": { "label": "开始" } }
                ],
                "edges": []
            })
            .to_string();
            conn.execute(
                "INSERT INTO flowchart (hash_id, title, is_delete, config, thumb_url, update_time, create_time)
                 VALUES ('abc123', 'RAG 架构图', 0, ?1, '', 1700000000000, 1700000000000)",
                params![cfg],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO flowchart (hash_id, title, is_delete, config, thumb_url, update_time, create_time)
                 VALUES ('del999', '已删除的图', 1, '{}', '', 1700000000000, 1700000000000)",
                [],
            )
            .unwrap();
        }

        let first = migrate_all_flowcharts_at(&tmp, false).unwrap();
        assert_eq!(first.total_flowcharts, 1);
        assert_eq!(first.migrated_count, 1);
        assert_eq!(first.skipped_count, 0);

        // 二次运行幂等跳过
        let second = migrate_all_flowcharts_at(&tmp, false).unwrap();
        assert_eq!(second.migrated_count, 0);
        assert_eq!(second.skipped_count, 1);

        // 手动强制覆盖同步
        let third = migrate_all_flowcharts_at(&tmp, true).unwrap();
        assert_eq!(third.updated_count, 1);

        let _ = fs::remove_file(&tmp);
    }
}
