use crate::models::{EnvVarStatus, NpmrcEntry, NpmrcEntryKind};
use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use chrono::Utc;
use sha2::{Digest, Sha256};

pub const MANAGED_HEADER_PREFIX: &str = "; [npmrc-studio] Managed by npmrc Studio | updated: ";

#[derive(Debug, Clone)]
pub struct ParsedNpmrc {
    pub managed_by_app: bool,
    pub last_managed_at: Option<String>,
    pub entries: Vec<NpmrcEntry>,
}

pub fn is_secret_key(key: &str, sub_key: Option<&str>) -> bool {
    if let Some(sk) = sub_key {
        let lower = sk.to_lowercase();
        if matches!(
            lower.as_str(),
            "_password" | "_authtoken" | "_auth" | "password" | "token" | "otp" | "key"
        ) {
            return true;
        }
    }
    let lower_key = key.to_lowercase();
    matches!(
        lower_key.as_str(),
        "_password" | "_authtoken" | "_auth" | "password" | "otp"
    ) || lower_key.ends_with(":_password")
        || lower_key.ends_with(":_authtoken")
        || lower_key.ends_with(":_auth")
}

pub fn extract_env_vars(value: &str) -> Vec<String> {
    let mut vars = Vec::new();
    let bytes = value.as_bytes();
    let mut i = 0;
    while i + 2 < bytes.len() {
        if bytes[i] == b'$' && bytes[i + 1] == b'{' {
            if let Some(rel_end) = value[i + 2..].find('}') {
                let name = &value[i + 2..i + 2 + rel_end];
                if !name.is_empty()
                    && name
                        .chars()
                        .all(|c| c.is_ascii_alphanumeric() || c == '_')
                {
                    vars.push(name.to_string());
                }
                i = i + 2 + rel_end + 1;
                continue;
            }
        }
        i += 1;
    }
    vars
}

pub fn is_valid_base64_utf8(value: &str) -> bool {
    let trimmed = value.trim();
    if trimmed.is_empty() || trimmed.len() < 4 || trimmed.len() % 4 != 0 {
        return false;
    }
    if let Ok(decoded) = STANDARD.decode(trimmed) {
        if decoded.is_empty() {
            return false;
        }
        std::str::from_utf8(&decoded).is_ok()
    } else {
        false
    }
}

pub fn encode_base64_utf8(plain: &str) -> String {
    STANDARD.encode(plain.as_bytes())
}

pub fn decode_base64_utf8(encoded: &str) -> Result<String, String> {
    let trimmed = encoded.trim();
    let bytes = STANDARD
        .decode(trimmed)
        .map_err(|e| format!("Invalid Base64: {}", e))?;
    String::from_utf8(bytes).map_err(|e| format!("Decoded bytes are not valid UTF-8: {}", e))
}

pub fn fingerprint_secret(value: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(value.as_bytes());
    let hex_str = hex::encode(hasher.finalize());
    hex_str[..12].to_string()
}

pub fn classify_key(raw_key: &str) -> (NpmrcEntryKind, Option<String>, Option<String>, Option<String>) {
    let key = raw_key.trim();

    if key.starts_with("//") {
        // Format: //registry.host/path/:_authToken or //registry.host/:_password
        if let Some(idx) = key.rfind("/:") {
            let prefix = key[..=idx].to_string(); // includes trailing slash e.g. //host/
            let sub = key[idx + 2..].to_string();
            return (NpmrcEntryKind::RegistryAuth, Some(prefix), None, Some(sub));
        } else if let Some(idx) = key.rfind(':') {
            let prefix = key[..idx].to_string();
            let sub = key[idx + 1..].to_string();
            return (NpmrcEntryKind::RegistryAuth, Some(prefix), None, Some(sub));
        }
        return (NpmrcEntryKind::RegistryAuth, Some(key.to_string()), None, None);
    }

    if key.starts_with('@') {
        if let Some(colon_idx) = key.find(':') {
            let scope = key[..colon_idx].to_string();
            let sub = key[colon_idx + 1..].to_string();
            return (NpmrcEntryKind::ScopedRegistry, None, Some(scope), Some(sub));
        }
    }

    if key.ends_with("[]") {
        return (NpmrcEntryKind::ArrayItem, None, None, None);
    }

    (NpmrcEntryKind::Standard, None, None, None)
}

pub fn compute_env_var_statuses(vars: &[String]) -> Vec<EnvVarStatus> {
    vars.iter()
        .map(|name| EnvVarStatus {
            name: name.clone(),
            is_set: std::env::var(name).map(|v| !v.is_empty()).unwrap_or(false),
        })
        .collect()
}

fn is_valid_npmrc_key_token(key: &str) -> bool {
    if key.is_empty() {
        return false;
    }
    key.chars().all(|c| {
        c.is_ascii_alphanumeric()
            || matches!(c, '_' | '-' | '.' | ':' | '/' | '@' | '[' | ']')
    })
}

fn try_parse_commented_rule(trimmed: &str) -> Option<(String, String)> {
    let body = trimmed
        .strip_prefix(';')
        .or_else(|| trimmed.strip_prefix('#'))?
        .trim_start();
    if body.is_empty() || body.contains("[npmrc-studio]") {
        return None;
    }
    let eq_idx = body.find('=')?;
    let key = body[..eq_idx].trim();
    if !is_valid_npmrc_key_token(key) {
        return None;
    }
    let raw_val = body[eq_idx + 1..].trim();
    Some((key.to_string(), strip_matching_quotes(raw_val)))
}

pub fn parse_npmrc(content: &str) -> ParsedNpmrc {
    let mut managed_by_app = false;
    let mut last_managed_at: Option<String> = None;
    let mut entries = Vec::new();

    for (idx, raw_line_raw) in content.lines().enumerate() {
        let line_number = idx + 1;
        let raw_line = raw_line_raw.trim_end_matches('\r').to_string();
        let trimmed = raw_line.trim();

        if trimmed.is_empty() {
            entries.push(NpmrcEntry {
                id: format!("line-{}", line_number),
                line_number,
                raw_line,
                kind: NpmrcEntryKind::Blank,
                disabled: false,
                key: None,
                value: None,
                registry_prefix: None,
                scope: None,
                sub_key: None,
                is_secret: false,
                is_base64_candidate: false,
                env_vars: vec![],
                env_var_statuses: vec![],
            });
            continue;
        }

        if trimmed.starts_with('#') || trimmed.starts_with(';') {
            if trimmed.contains("[npmrc-studio]") {
                managed_by_app = true;
                if let Some(pos) = trimmed.find("updated:") {
                    let ts = trimmed[pos + "updated:".len()..].trim().to_string();
                    if !ts.is_empty() {
                        last_managed_at = Some(ts);
                    }
                }
            } else if let Some((key, value)) = try_parse_commented_rule(trimmed) {
                let (kind, registry_prefix, scope, sub_key) = classify_key(&key);
                let is_secret = is_secret_key(&key, sub_key.as_deref());
                let env_vars = extract_env_vars(&value);
                let env_var_statuses = compute_env_var_statuses(&env_vars);
                let is_base64_candidate = is_secret && is_valid_base64_utf8(&value);

                entries.push(NpmrcEntry {
                    id: format!("line-{}", line_number),
                    line_number,
                    raw_line,
                    kind,
                    disabled: true,
                    key: Some(key),
                    value: Some(value),
                    registry_prefix,
                    scope,
                    sub_key,
                    is_secret,
                    is_base64_candidate,
                    env_vars,
                    env_var_statuses,
                });
                continue;
            }
            entries.push(NpmrcEntry {
                id: format!("line-{}", line_number),
                line_number,
                raw_line,
                kind: NpmrcEntryKind::Comment,
                disabled: false,
                key: None,
                value: None,
                registry_prefix: None,
                scope: None,
                sub_key: None,
                is_secret: false,
                is_base64_candidate: false,
                env_vars: vec![],
                env_var_statuses: vec![],
            });
            continue;
        }

        // Split on the FIRST '=' only so Base64 padding '==' is preserved cleanly.
        if let Some(eq_idx) = trimmed.find('=') {
            let key = trimmed[..eq_idx].trim().to_string();
            let raw_val = trimmed[eq_idx + 1..].trim();
            let value = strip_matching_quotes(raw_val);

            let (kind, registry_prefix, scope, sub_key) = classify_key(&key);
            let is_secret = is_secret_key(&key, sub_key.as_deref());
            let env_vars = extract_env_vars(&value);
            let env_var_statuses = compute_env_var_statuses(&env_vars);
            let is_base64_candidate = is_secret && is_valid_base64_utf8(&value);

            entries.push(NpmrcEntry {
                id: format!("line-{}", line_number),
                line_number,
                raw_line,
                kind,
                disabled: false,
                key: Some(key),
                value: Some(value),
                registry_prefix,
                scope,
                sub_key,
                is_secret,
                is_base64_candidate,
                env_vars,
                env_var_statuses,
            });
        } else {
            // Bare key in npmrc defaults to boolean true
            let key = trimmed.to_string();
            let (kind, registry_prefix, scope, sub_key) = classify_key(&key);
            entries.push(NpmrcEntry {
                id: format!("line-{}", line_number),
                line_number,
                raw_line,
                kind,
                disabled: false,
                key: Some(key),
                value: Some("true".to_string()),
                registry_prefix,
                scope,
                sub_key,
                is_secret: false,
                is_base64_candidate: false,
                env_vars: vec![],
                env_var_statuses: vec![],
            });
        }
    }

    ParsedNpmrc {
        managed_by_app,
        last_managed_at,
        entries,
    }
}

fn strip_matching_quotes(val: &str) -> String {
    if val.len() >= 2
        && ((val.starts_with('"') && val.ends_with('"'))
            || (val.starts_with('\'') && val.ends_with('\'')))
    {
        val[1..val.len() - 1].to_string()
    } else {
        val.to_string()
    }
}

fn detect_line_ending(content: &str) -> &'static str {
    if content.contains("\r\n") {
        "\r\n"
    } else {
        "\n"
    }
}

/// Stamps or updates the `; [npmrc-studio]` comment at line 1 of the file.
pub fn stamp_managed_header(content: &str) -> String {
    let eol = detect_line_ending(content);
    let now = Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
    let header_line = format!("{}{}", MANAGED_HEADER_PREFIX, now);

    let mut lines: Vec<String> = content
        .lines()
        .map(|l| l.trim_end_matches('\r').to_string())
        .collect();

    if let Some(first) = lines.first_mut() {
        if first.trim_start().starts_with(';') && first.contains("[npmrc-studio]") {
            *first = header_line;
        } else if first.trim_start().starts_with('#') && first.contains("[npmrc-studio]") {
            *first = header_line;
        } else {
            lines.insert(0, header_line);
        }
    } else {
        lines.push(header_line);
    }

    let mut out = lines.join(eol);
    if !out.ends_with(eol) {
        out.push_str(eol);
    }
    out
}

/// Updates an existing key in place (preserving comments and ordering) or appends it,
/// and stamps the `[npmrc-studio]` managed header comment.
pub fn upsert_entry(content: &str, key: &str, value: &str, line_number_hint: Option<usize>) -> String {
    let eol = detect_line_ending(content);
    let trimmed_key = key.trim();
    let new_line = format!("{}={}", trimmed_key, value);

    let mut lines: Vec<String> = if content.is_empty() {
        Vec::new()
    } else {
        content
            .lines()
            .map(|l| l.trim_end_matches('\r').to_string())
            .collect()
    };

    let mut replaced = false;

    if let Some(hint) = line_number_hint {
        if hint >= 1 && hint <= lines.len() {
            let candidate = lines[hint - 1].trim();
            if !candidate.starts_with('#') && !candidate.starts_with(';') {
                if let Some(eq_idx) = candidate.find('=') {
                    if candidate[..eq_idx].trim() == trimmed_key {
                        lines[hint - 1] = new_line.clone();
                        replaced = true;
                    }
                }
            }
        }
    }

    if !replaced && !trimmed_key.ends_with("[]") {
        // Update the last occurrence if key already exists
        for line in lines.iter_mut().rev() {
            let t = line.trim();
            if t.is_empty() || t.starts_with('#') || t.starts_with(';') {
                continue;
            }
            if let Some(eq_idx) = t.find('=') {
                if t[..eq_idx].trim() == trimmed_key {
                    *line = new_line.clone();
                    replaced = true;
                    break;
                }
            } else if t == trimmed_key {
                *line = new_line.clone();
                replaced = true;
                break;
            }
        }
    }

    if !replaced {
        lines.push(new_line);
    }

    let joined = lines.join(eol);
    stamp_managed_header(&joined)
}

/// Deletes an entry by line number (if matching) or by key name, and stamps the managed header.
pub fn delete_entry(content: &str, key: &str, line_number_hint: Option<usize>) -> String {
    let eol = detect_line_ending(content);
    let trimmed_key = key.trim();

    let mut lines: Vec<String> = content
        .lines()
        .map(|l| l.trim_end_matches('\r').to_string())
        .collect();

    let mut removed = false;
    if let Some(hint) = line_number_hint {
        if hint >= 1 && hint <= lines.len() {
            let t = lines[hint - 1].trim();
            if !t.contains("[npmrc-studio]") {
                let candidate = t
                    .strip_prefix(';')
                    .or_else(|| t.strip_prefix('#'))
                    .map(|s| s.trim())
                    .unwrap_or(t);
                let line_key = candidate.find('=').map(|i| candidate[..i].trim()).unwrap_or(candidate);
                if line_key == trimmed_key {
                    lines.remove(hint - 1);
                    removed = true;
                }
            }
        }
    }

    if !removed {
        lines.retain(|l| {
            let t = l.trim();
            if t.is_empty() || t.starts_with('#') || t.starts_with(';') {
                return true;
            }
            let line_key = t.find('=').map(|i| t[..i].trim()).unwrap_or(t);
            line_key != trimmed_key
        });
    }

    let joined = lines.join(eol);
    stamp_managed_header(&joined)
}

/// Reorders active rule lines according to `ordered_line_numbers` (1-based).
/// Comments and blank lines remain in their original positions while the selected
/// rule slots are filled in the new order, then the `[npmrc-studio]` header is stamped.
pub fn reorder_entries(content: &str, ordered_line_numbers: &[usize]) -> String {
    let eol = detect_line_ending(content);
    let mut lines: Vec<String> = content
        .lines()
        .map(|l| l.trim_end_matches('\r').to_string())
        .collect();

    let mut seen = std::collections::HashSet::new();
    let mut valid_order: Vec<usize> = Vec::new();
    for &ln in ordered_line_numbers {
        if ln >= 1 && ln <= lines.len() && seen.insert(ln) {
            valid_order.push(ln);
        }
    }

    if valid_order.len() < 2 {
        return stamp_managed_header(content);
    }

    let mut sorted_slots = valid_order.clone();
    sorted_slots.sort_unstable();

    let reordered_lines: Vec<String> = valid_order
        .iter()
        .map(|&ln| lines[ln - 1].clone())
        .collect();

    for (slot_ln, line_text) in sorted_slots.into_iter().zip(reordered_lines.into_iter()) {
        lines[slot_ln - 1] = line_text;
    }

    let joined = lines.join(eol);
    stamp_managed_header(&joined)
}

/// Comments (`; `) or uncomments the specified 1-based line numbers and stamps the header.
pub fn toggle_entries_disabled(content: &str, line_numbers: &[usize], disable: bool) -> String {
    let eol = detect_line_ending(content);
    let mut lines: Vec<String> = content
        .lines()
        .map(|l| l.trim_end_matches('\r').to_string())
        .collect();

    for &ln in line_numbers {
        if ln == 0 || ln > lines.len() {
            continue;
        }
        let line = &lines[ln - 1];
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.contains("[npmrc-studio]") {
            continue;
        }
        if disable {
            if !trimmed.starts_with(';') && !trimmed.starts_with('#') {
                lines[ln - 1] = format!("; {}", trimmed);
            }
        } else if let Some(rest) = trimmed.strip_prefix(';').or_else(|| trimmed.strip_prefix('#')) {
            lines[ln - 1] = rest.trim_start().to_string();
        }
    }

    let joined = lines.join(eol);
    stamp_managed_header(&joined)
}

/// Renames the key at a specific 1-based line number while preserving its value and comment state.
pub fn rename_entry_key(content: &str, line_number: usize, new_key: &str) -> String {
    let eol = detect_line_ending(content);
    let mut lines: Vec<String> = content
        .lines()
        .map(|l| l.trim_end_matches('\r').to_string())
        .collect();

    if line_number >= 1 && line_number <= lines.len() {
        let trimmed = lines[line_number - 1].trim();
        let (prefix, body) = if let Some(rest) = trimmed.strip_prefix(';') {
            ("; ", rest.trim_start())
        } else if let Some(rest) = trimmed.strip_prefix('#') {
            ("# ", rest.trim_start())
        } else {
            ("", trimmed)
        };
        if let Some(eq_idx) = body.find('=') {
            let val_part = &body[eq_idx + 1..];
            lines[line_number - 1] = format!("{}{}={}", prefix, new_key.trim(), val_part);
        }
    }

    let joined = lines.join(eol);
    stamp_managed_header(&joined)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_preserves_base64_padding_and_comments() {
        let b64_with_padding = encode_base64_utf8("dummy-pat-123");
        assert!(b64_with_padding.ends_with("=="));
        let sample = format!(
            "; initial comment\n//example.pkgs.visualstudio.com/_packaging/feed/npm/registry/:_password={}\nregistry=https://registry.npmjs.org/\n@myorg:registry=https://npm.pkg.github.com\n",
            b64_with_padding
        );
        let parsed = parse_npmrc(&sample);
        assert!(!parsed.managed_by_app);
        assert_eq!(parsed.entries.len(), 4);

        let pw = &parsed.entries[1];
        assert_eq!(pw.kind, NpmrcEntryKind::RegistryAuth);
        assert!(pw.is_secret);
        assert_eq!(pw.value.as_deref(), Some(b64_with_padding.as_str()));
        assert_eq!(pw.sub_key.as_deref(), Some("_password"));
        assert!(pw.is_base64_candidate);

        let scoped = &parsed.entries[3];
        assert_eq!(scoped.kind, NpmrcEntryKind::ScopedRegistry);
        assert_eq!(scoped.scope.as_deref(), Some("@myorg"));
    }

    #[test]
    fn test_base64_roundtrip() {
        let secret = "dummy-pat-token-xyz-999!";
        let encoded = encode_base64_utf8(secret);
        let decoded = decode_base64_utf8(&encoded).unwrap();
        assert_eq!(decoded, secret);
    }

    #[test]
    fn test_upsert_and_delete_stamps_header() {
        let initial = "registry=https://registry.npmjs.org/\n";
        let updated = upsert_entry(initial, "save-exact", "true", None);
        assert!(updated.starts_with(MANAGED_HEADER_PREFIX));
        assert!(updated.contains("save-exact=true"));

        let parsed = parse_npmrc(&updated);
        assert!(parsed.managed_by_app);
        assert!(parsed.last_managed_at.is_some());

        let deleted = delete_entry(&updated, "save-exact", None);
        assert!(!deleted.contains("save-exact=true"));
        assert!(deleted.starts_with(MANAGED_HEADER_PREFIX));
    }

    #[test]
    fn test_env_var_detection() {
        let sample = "//registry.npmjs.org/:_authToken=${NPM_TOKEN}\n";
        let parsed = parse_npmrc(sample);
        assert_eq!(parsed.entries[0].env_vars, vec!["NPM_TOKEN".to_string()]);
    }

    #[test]
    fn test_reorder_entries_preserves_comments_and_order() {
        let sample = "; top comment\nregistry=https://registry.npmjs.org/\n; middle comment\nsave-exact=true\nloglevel=warn\n";
        // Lines: 1=comment, 2=registry, 3=comment, 4=save-exact, 5=loglevel
        let reordered = reorder_entries(sample, &[5, 2, 4]);
        assert!(reordered.starts_with(MANAGED_HEADER_PREFIX));
        let lines: Vec<&str> = reordered.lines().collect();
        // Header inserted at line 0 because sample didn't have [npmrc-studio] header
        assert_eq!(lines[1], "; top comment");
        assert_eq!(lines[2], "loglevel=warn");
        assert_eq!(lines[3], "; middle comment");
        assert_eq!(lines[4], "registry=https://registry.npmjs.org/");
        assert_eq!(lines[5], "save-exact=true");
    }

    #[test]
    fn test_disabled_rules_and_prose_comments() {
        let sample = "; This is an unencrypted authentication token.\n; proxy=http://proxy.internal:8080\n# save-exact=true\n";
        let parsed = parse_npmrc(sample);
        assert_eq!(parsed.entries[0].kind, NpmrcEntryKind::Comment);
        assert!(!parsed.entries[0].disabled);

        assert_eq!(parsed.entries[1].kind, NpmrcEntryKind::Standard);
        assert!(parsed.entries[1].disabled);
        assert_eq!(parsed.entries[1].key.as_deref(), Some("proxy"));

        assert_eq!(parsed.entries[2].kind, NpmrcEntryKind::Standard);
        assert!(parsed.entries[2].disabled);
        assert_eq!(parsed.entries[2].key.as_deref(), Some("save-exact"));

        let reenabled = toggle_entries_disabled(sample, &[2], false);
        assert!(reenabled.contains("\nproxy=http://proxy.internal:8080"));
        let redisabled = toggle_entries_disabled(&reenabled, &[3], true);
        assert!(redisabled.contains("\n; proxy=http://proxy.internal:8080"));
    }

    #[test]
    fn test_rename_entry_key() {
        let sample = "//https://npm.pkg.github.com/:_authToken=dummy\n";
        let fixed = rename_entry_key(sample, 1, "//npm.pkg.github.com/:_authToken");
        assert!(fixed.contains("//npm.pkg.github.com/:_authToken=dummy"));
    }
}
