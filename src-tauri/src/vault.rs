use crate::config_store::get_app_data_dir;
use crate::models::{BackupMetadata, DiffLine, VaultMode, VaultStatus};
use crate::npmrc_parser::parse_npmrc;
use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use argon2::Argon2;
use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use chrono::Utc;
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use uuid::Uuid;

const KEYRING_SERVICE: &str = "npmrc-studio";
const KEYRING_ACCOUNT: &str = "vault-master-key";
const ENCRYPTION_SCHEME: &str = "AES-256-GCM";

#[derive(Debug, Serialize, Deserialize)]
struct EncryptedBlobEnvelope {
    v: u8,
    alg: String,
    nonce_b64: String,
    ciphertext_b64: String,
}

#[derive(Debug, Serialize, Deserialize)]
struct PassphraseVerifier {
    salt_b64: String,
    nonce_b64: String,
    check_b64: String,
}

pub struct VaultManager {
    vault_dir: PathBuf,
    master_key: Mutex<Option<[u8; 32]>>,
    last_error: Mutex<Option<String>>,
}

impl VaultManager {
    pub fn new(vault_dir: PathBuf) -> Self {
        Self {
            vault_dir,
            master_key: Mutex::new(None),
            last_error: Mutex::new(None),
        }
    }

    pub fn default_instance() -> Self {
        Self::new(get_app_data_dir().join("vault"))
    }

    fn blobs_dir(&self) -> PathBuf {
        self.vault_dir.join("blobs")
    }

    fn index_path(&self) -> PathBuf {
        self.vault_dir.join("index.json")
    }

    fn verifier_path(&self) -> PathBuf {
        self.vault_dir.join("verifier.json")
    }

    fn ensure_dirs(&self) -> Result<(), String> {
        fs::create_dir_all(self.blobs_dir())
            .map_err(|e| format!("Failed to create vault directories: {}", e))
    }

    fn set_error(&self, err: Option<String>) {
        if let Ok(mut guard) = self.last_error.lock() {
            *guard = err;
        }
    }

    /// Attempts to load or create a 32-byte master key in the OS Keychain.
    pub fn ensure_keychain_key(&self) -> Result<[u8; 32], String> {
        if let Ok(guard) = self.master_key.lock() {
            if let Some(key) = *guard {
                return Ok(key);
            }
        }

        let entry = keyring::Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT)
            .map_err(|e| format!("Keyring init failed: {}", e))?;

        match entry.get_password() {
            Ok(hex_key) => {
                let bytes = hex::decode(hex_key.trim())
                    .map_err(|e| format!("Invalid key in OS Keychain: {}", e))?;
                if bytes.len() != 32 {
                    return Err("Stored keychain master key has unexpected length".to_string());
                }
                let mut arr = [0u8; 32];
                arr.copy_from_slice(&bytes);
                if let Ok(mut guard) = self.master_key.lock() {
                    *guard = Some(arr);
                }
                self.set_error(None);
                Ok(arr)
            }
            Err(keyring::Error::NoEntry) => {
                let mut arr = [0u8; 32];
                rand::thread_rng().fill_bytes(&mut arr);
                let hex_key = hex::encode(arr);
                entry
                    .set_password(&hex_key)
                    .map_err(|e| format!("Failed to store master key in OS Keychain: {}", e))?;
                if let Ok(mut guard) = self.master_key.lock() {
                    *guard = Some(arr);
                }
                self.set_error(None);
                Ok(arr)
            }
            Err(e) => {
                let msg = format!("OS Keychain access error: {}", e);
                self.set_error(Some(msg.clone()));
                Err(msg)
            }
        }
    }

    pub fn has_keychain_key(&self) -> bool {
        if let Ok(entry) = keyring::Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT) {
            matches!(entry.get_password(), Ok(_))
        } else {
            false
        }
    }

    pub fn unlock_with_passphrase(&self, passphrase: &str) -> Result<(), String> {
        if passphrase.trim().len() < 4 {
            return Err("Passphrase must be at least 4 characters".to_string());
        }
        self.ensure_dirs()?;
        let v_path = self.verifier_path();

        if v_path.exists() {
            let raw = fs::read_to_string(&v_path)
                .map_err(|e| format!("Failed to read passphrase verifier: {}", e))?;
            let verifier: PassphraseVerifier = serde_json::from_str(&raw)
                .map_err(|e| format!("Invalid passphrase verifier: {}", e))?;
            let salt = STANDARD
                .decode(&verifier.salt_b64)
                .map_err(|e| format!("Invalid salt: {}", e))?;
            let derived = derive_argon2_key(passphrase, &salt)?;
            let nonce_bytes = STANDARD
                .decode(&verifier.nonce_b64)
                .map_err(|e| format!("Invalid verifier nonce: {}", e))?;
            let ct = STANDARD
                .decode(&verifier.check_b64)
                .map_err(|e| format!("Invalid verifier check: {}", e))?;

            let cipher = Aes256Gcm::new_from_slice(&derived)
                .map_err(|e| format!("Cipher init failed: {}", e))?;
            let nonce = Nonce::from_slice(&nonce_bytes);
            let plaintext = cipher
                .decrypt(
                    nonce,
                    Payload {
                        msg: &ct,
                        aad: b"npmrc-studio-passphrase-verifier",
                    },
                )
                .map_err(|_| "Incorrect vault passphrase".to_string())?;

            if plaintext != b"npmrc-studio-verified-v1" {
                return Err("Incorrect vault passphrase".to_string());
            }

            if let Ok(mut guard) = self.master_key.lock() {
                *guard = Some(derived);
            }
            self.set_error(None);
            Ok(())
        } else {
            let mut salt = [0u8; 16];
            rand::thread_rng().fill_bytes(&mut salt);
            let derived = derive_argon2_key(passphrase, &salt)?;

            let mut nonce_bytes = [0u8; 12];
            rand::thread_rng().fill_bytes(&mut nonce_bytes);
            let cipher = Aes256Gcm::new_from_slice(&derived)
                .map_err(|e| format!("Cipher init failed: {}", e))?;
            let nonce = Nonce::from_slice(&nonce_bytes);
            let ct = cipher
                .encrypt(
                    nonce,
                    Payload {
                        msg: b"npmrc-studio-verified-v1",
                        aad: b"npmrc-studio-passphrase-verifier",
                    },
                )
                .map_err(|e| format!("Failed to encrypt verifier: {}", e))?;

            let verifier = PassphraseVerifier {
                salt_b64: STANDARD.encode(salt),
                nonce_b64: STANDARD.encode(nonce_bytes),
                check_b64: STANDARD.encode(ct),
            };
            let json = serde_json::to_string_pretty(&verifier)
                .map_err(|e| format!("Failed to serialize verifier: {}", e))?;
            fs::write(&v_path, json).map_err(|e| format!("Failed to write verifier: {}", e))?;

            if let Ok(mut guard) = self.master_key.lock() {
                *guard = Some(derived);
            }
            self.set_error(None);
            Ok(())
        }
    }

    pub fn resolve_active_key(&self, mode: &VaultMode) -> Result<[u8; 32], String> {
        if let Ok(guard) = self.master_key.lock() {
            if let Some(k) = *guard {
                return Ok(k);
            }
        }
        match mode {
            VaultMode::Keychain => self.ensure_keychain_key(),
            VaultMode::Passphrase => Err("Vault is locked. Enter your passphrase to unlock.".to_string()),
        }
    }

    pub fn status(&self, mode: &VaultMode) -> VaultStatus {
        let unlocked = if let Ok(guard) = self.master_key.lock() {
            if guard.is_some() {
                true
            } else if *mode == VaultMode::Keychain {
                drop(guard);
                self.ensure_keychain_key().is_ok()
            } else {
                false
            }
        } else {
            false
        };

        let backup_count = self.load_index().map(|v| v.len()).unwrap_or(0);
        let last_error = self.last_error.lock().ok().and_then(|g| g.clone());

        VaultStatus {
            unlocked,
            mode: mode.clone(),
            has_keychain_key: self.has_keychain_key(),
            has_passphrase_verifier: self.verifier_path().exists(),
            backup_count,
            vault_dir: self.vault_dir.to_string_lossy().to_string(),
            last_error,
        }
    }

    fn load_index(&self) -> Result<Vec<BackupMetadata>, String> {
        let p = self.index_path();
        if !p.exists() {
            return Ok(vec![]);
        }
        let raw = fs::read_to_string(&p).map_err(|e| format!("Failed to read vault index: {}", e))?;
        serde_json::from_str(&raw).map_err(|e| format!("Failed to parse vault index: {}", e))
    }

    fn save_index(&self, entries: &[BackupMetadata]) -> Result<(), String> {
        self.ensure_dirs()?;
        let json = serde_json::to_string_pretty(entries)
            .map_err(|e| format!("Failed to serialize vault index: {}", e))?;
        fs::write(self.index_path(), json)
            .map_err(|e| format!("Failed to write vault index: {}", e))
    }

    pub fn create_backup_with_key(
        &self,
        key: &[u8; 32],
        file_path: &str,
        content: &str,
        note: &str,
    ) -> Result<BackupMetadata, String> {
        self.ensure_dirs()?;
        let id = Uuid::new_v4().to_string();
        let file_path_hash = sha256_hex(file_path.as_bytes());
        let content_sha = sha256_hex(content.as_bytes());
        let parsed = parse_npmrc(content);

        let aad = format!("npmrc-studio:v1:{}:{}", file_path_hash, id);
        let mut nonce_bytes = [0u8; 12];
        rand::thread_rng().fill_bytes(&mut nonce_bytes);

        let cipher =
            Aes256Gcm::new_from_slice(key).map_err(|e| format!("Cipher init failed: {}", e))?;
        let nonce = Nonce::from_slice(&nonce_bytes);
        let ciphertext = cipher
            .encrypt(
                nonce,
                Payload {
                    msg: content.as_bytes(),
                    aad: aad.as_bytes(),
                },
            )
            .map_err(|e| format!("Backup encryption failed: {}", e))?;

        let envelope = EncryptedBlobEnvelope {
            v: 1,
            alg: ENCRYPTION_SCHEME.to_string(),
            nonce_b64: STANDARD.encode(nonce_bytes),
            ciphertext_b64: STANDARD.encode(ciphertext),
        };

        let blob_path = self.blobs_dir().join(format!("{}.enc", id));
        let blob_json = serde_json::to_string(&envelope)
            .map_err(|e| format!("Failed to serialize encrypted blob: {}", e))?;
        fs::write(&blob_path, blob_json)
            .map_err(|e| format!("Failed to write encrypted blob: {}", e))?;

        let meta = BackupMetadata {
            id,
            file_path: file_path.to_string(),
            file_path_hash,
            created_at: Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true),
            size_bytes: content.len(),
            sha256: content_sha,
            managed_by_app: parsed.managed_by_app,
            note: note.to_string(),
            encryption_scheme: ENCRYPTION_SCHEME.to_string(),
        };

        let mut index = self.load_index()?;
        index.insert(0, meta.clone());
        self.save_index(&index)?;

        Ok(meta)
    }

    pub fn create_backup(
        &self,
        mode: &VaultMode,
        file_path: &str,
        content: &str,
        note: &str,
    ) -> Result<BackupMetadata, String> {
        let key = self.resolve_active_key(mode)?;
        self.create_backup_with_key(&key, file_path, content, note)
    }

    pub fn list_backups(&self, file_path_filter: Option<&str>) -> Result<Vec<BackupMetadata>, String> {
        let mut index = self.load_index()?;
        if let Some(filter) = file_path_filter {
            let trimmed = filter.trim();
            if !trimmed.is_empty() {
                let target_lower = trimmed.to_lowercase();
                index.retain(|b| b.file_path.to_lowercase() == target_lower);
            }
        }
        Ok(index)
    }

    pub fn decrypt_backup_with_key(&self, key: &[u8; 32], id: &str) -> Result<String, String> {
        let index = self.load_index()?;
        let meta = index
            .into_iter()
            .find(|b| b.id == id)
            .ok_or_else(|| format!("Backup {} not found", id))?;

        let blob_path = self.blobs_dir().join(format!("{}.enc", id));
        let raw_blob = fs::read_to_string(&blob_path)
            .map_err(|e| format!("Failed to read encrypted backup blob: {}", e))?;
        let envelope: EncryptedBlobEnvelope = serde_json::from_str(&raw_blob)
            .map_err(|e| format!("Failed to parse encrypted backup blob: {}", e))?;

        let nonce_bytes = STANDARD
            .decode(&envelope.nonce_b64)
            .map_err(|e| format!("Invalid nonce encoding: {}", e))?;
        let ciphertext = STANDARD
            .decode(&envelope.ciphertext_b64)
            .map_err(|e| format!("Invalid ciphertext encoding: {}", e))?;

        let aad = format!("npmrc-studio:v1:{}:{}", meta.file_path_hash, meta.id);
        let cipher =
            Aes256Gcm::new_from_slice(key).map_err(|e| format!("Cipher init failed: {}", e))?;
        let nonce = Nonce::from_slice(&nonce_bytes);
        let plaintext = cipher
            .decrypt(
                nonce,
                Payload {
                    msg: &ciphertext,
                    aad: aad.as_bytes(),
                },
            )
            .map_err(|_| "Failed to decrypt backup (wrong key or tampered data)".to_string())?;

        String::from_utf8(plaintext)
            .map_err(|e| format!("Decrypted backup is not valid UTF-8: {}", e))
    }

    pub fn decrypt_backup(&self, mode: &VaultMode, id: &str) -> Result<String, String> {
        let key = self.resolve_active_key(mode)?;
        self.decrypt_backup_with_key(&key, id)
    }

    pub fn delete_backup(&self, id: &str) -> Result<(), String> {
        let mut index = self.load_index()?;
        let before = index.len();
        index.retain(|b| b.id != id);
        if index.len() == before {
            return Err(format!("Backup {} not found", id));
        }
        self.save_index(&index)?;
        let blob_path = self.blobs_dir().join(format!("{}.enc", id));
        if blob_path.exists() {
            let _ = fs::remove_file(blob_path);
        }
        Ok(())
    }

    pub fn get_metadata(&self, id: &str) -> Result<BackupMetadata, String> {
        self.load_index()?
            .into_iter()
            .find(|b| b.id == id)
            .ok_or_else(|| format!("Backup {} not found", id))
    }
}

fn derive_argon2_key(passphrase: &str, salt: &[u8]) -> Result<[u8; 32], String> {
    let mut out = [0u8; 32];
    Argon2::default()
        .hash_password_into(passphrase.as_bytes(), salt, &mut out)
        .map_err(|e| format!("Argon2 key derivation failed: {}", e))?;
    Ok(out)
}

fn sha256_hex(data: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(data);
    hex::encode(hasher.finalize())
}

/// Simple LCS line diff between `old_text` and `new_text`.
pub fn compute_line_diff(old_text: &str, new_text: &str) -> Vec<DiffLine> {
    let old_lines: Vec<&str> = old_text.lines().map(|l| l.trim_end_matches('\r')).collect();
    let new_lines: Vec<&str> = new_text.lines().map(|l| l.trim_end_matches('\r')).collect();

    let n = old_lines.len();
    let m = new_lines.len();
    let mut dp = vec![vec![0usize; m + 1]; n + 1];

    for i in (0..n).rev() {
        for j in (0..m).rev() {
            if old_lines[i] == new_lines[j] {
                dp[i][j] = 1 + dp[i + 1][j + 1];
            } else {
                dp[i][j] = dp[i + 1][j].max(dp[i][j + 1]);
            }
        }
    }

    let mut result = Vec::new();
    let (mut i, mut j) = (0usize, 0usize);
    while i < n && j < m {
        if old_lines[i] == new_lines[j] {
            result.push(DiffLine {
                kind: "unchanged".to_string(),
                old_line: Some(i + 1),
                new_line: Some(j + 1),
                content: old_lines[i].to_string(),
            });
            i += 1;
            j += 1;
        } else if dp[i + 1][j] >= dp[i][j + 1] {
            result.push(DiffLine {
                kind: "removed".to_string(),
                old_line: Some(i + 1),
                new_line: None,
                content: old_lines[i].to_string(),
            });
            i += 1;
        } else {
            result.push(DiffLine {
                kind: "added".to_string(),
                old_line: None,
                new_line: Some(j + 1),
                content: new_lines[j].to_string(),
            });
            j += 1;
        }
    }
    while i < n {
        result.push(DiffLine {
            kind: "removed".to_string(),
            old_line: Some(i + 1),
            new_line: None,
            content: old_lines[i].to_string(),
        });
        i += 1;
    }
    while j < m {
        result.push(DiffLine {
            kind: "added".to_string(),
            old_line: None,
            new_line: Some(j + 1),
            content: new_lines[j].to_string(),
        });
        j += 1;
    }

    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn test_encrypted_vault_roundtrip_and_no_plaintext_on_disk() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("npmrc_vault_test_{}", nanos));
        let vault = VaultManager::new(dir.clone());

        let mut key = [0u8; 32];
        rand::thread_rng().fill_bytes(&mut key);

        let secret_content = "//example.com/:_password=SUPER_SECRET_DUMMY_PASSWORD_VALUE==\n";
        let meta = vault
            .create_backup_with_key(&key, "/tmp/demo/.npmrc", secret_content, "unit test")
            .unwrap();

        // Ensure raw blob and index on disk do NOT contain plaintext secret
        let blob_raw = fs::read_to_string(dir.join("blobs").join(format!("{}.enc", meta.id))).unwrap();
        let index_raw = fs::read_to_string(dir.join("index.json")).unwrap();
        assert!(!blob_raw.contains("SUPER_SECRET_DUMMY_PASSWORD_VALUE"));
        assert!(!index_raw.contains("SUPER_SECRET_DUMMY_PASSWORD_VALUE"));

        // Decrypt with valid key works
        let decrypted = vault.decrypt_backup_with_key(&key, &meta.id).unwrap();
        assert_eq!(decrypted, secret_content);

        // Decrypt with wrong key fails
        let wrong_key = [7u8; 32];
        assert!(vault.decrypt_backup_with_key(&wrong_key, &meta.id).is_err());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_passphrase_unlock_rejects_wrong_passphrase() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("npmrc_passphrase_test_{}", nanos));
        let vault = VaultManager::new(dir.clone());

        vault.unlock_with_passphrase("correct-horse-battery").unwrap();
        // Reset in-memory key to simulate restart
        *vault.master_key.lock().unwrap() = None;

        assert!(vault.unlock_with_passphrase("wrong-passphrase").is_err());
        assert!(vault.unlock_with_passphrase("correct-horse-battery").is_ok());

        let _ = fs::remove_dir_all(&dir);
    }
}
