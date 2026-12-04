use crate::store::Stored;
use rand::{RngCore, rngs::OsRng};
use scrypt::{Params, scrypt};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

pub fn random_hex<const N: usize>() -> String {
    let mut bytes = [0; N];
    OsRng.fill_bytes(&mut bytes);
    hex::encode(bytes)
}

fn derive(password: &str, salt: &str) -> [u8; 32] {
    // Existing Node scrypt records use the hex salt as UTF-8 text.
    let params = Params::new(14, 8, 1, 32).expect("valid scrypt parameters");
    let mut key = [0; 32];
    scrypt(password.as_bytes(), salt.as_bytes(), &params, &mut key).expect("32-byte key");
    key
}

pub fn verify(password: &str, bootstrap: &str, account: Option<&Stored>) -> bool {
    match account.map(|record| (&record.salt, &record.hash)) {
        Some((Some(salt), Some(hash))) => hex::encode(derive(password, salt))
            .as_bytes()
            .ct_eq(hash.as_bytes())
            .into(),
        None | Some((None, None)) => Sha256::digest(password)
            .ct_eq(&Sha256::digest(bootstrap))
            .into(),
        _ => false,
    }
}

pub fn encode(password: &str) -> (String, String) {
    let salt = random_hex::<16>();
    let hash = hex::encode(derive(password, &salt));
    (salt, hash)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn authenticates_existing_node_scrypt_records() {
        let record = Stored {
            salt: Some("00112233445566778899aabbccddeeff".into()),
            hash: Some("faa8fa315314f69372f35a615bf9433f5ec0a361a3d1c743e1c40bed19fd2345".into()),
            revision: 1,
        };
        assert!(verify("migration-test", "bootstrap", Some(&record)));
        assert!(!verify("bootstrap", "bootstrap", Some(&record)));
    }
}
