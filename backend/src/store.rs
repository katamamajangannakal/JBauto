use rusqlite::{Connection, OptionalExtension, Result, params};
use serde::Serialize;
use std::{
    path::Path,
    sync::{Mutex, MutexGuard},
    time::Duration,
};

pub struct Store(Mutex<Connection>);

pub struct Stored {
    pub salt: Option<String>,
    pub hash: Option<String>,
    pub revision: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    id: String,
    username: String,
    requested_at: String,
}

impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        let db = Connection::open(path)?;
        db.busy_timeout(Duration::from_secs(3))?;
        db.execute_batch(
            "CREATE TABLE IF NOT EXISTS recovery (
          username TEXT PRIMARY KEY, id TEXT UNIQUE, requestedAt TEXT,
          salt TEXT, hash TEXT, revision INTEGER NOT NULL DEFAULT 0
        )",
        )?;
        Ok(Self(Mutex::new(db)))
    }

    fn db(&self) -> MutexGuard<'_, Connection> {
        self.0.lock().unwrap_or_else(|err| err.into_inner())
    }

    pub fn account(&self, name: &str) -> Result<Option<Stored>> {
        self.db()
            .query_row(
                "SELECT salt, hash, revision FROM recovery WHERE username=?1",
                [name],
                |row| {
                    Ok(Stored {
                        salt: row.get(0)?,
                        hash: row.get(1)?,
                        revision: row.get(2)?,
                    })
                },
            )
            .optional()
    }

    pub fn submit(&self, name: &str) -> Result<()> {
        self.db().execute(
            "INSERT INTO recovery(username, id, requestedAt)
          VALUES (?1, lower(hex(randomblob(16))), strftime('%Y-%m-%dT%H:%M:%fZ','now'))
          ON CONFLICT(username) DO UPDATE SET id=excluded.id, requestedAt=excluded.requestedAt
          WHERE recovery.id IS NULL",
            [name],
        )?;
        Ok(())
    }

    pub fn pending(&self, name: &str) -> Result<Vec<Request>> {
        let db = self.db();
        let mut stmt = db.prepare(
            "SELECT id, username, requestedAt FROM recovery WHERE username=?1 AND id IS NOT NULL",
        )?;
        stmt.query_map([name], |row| {
            Ok(Request {
                id: row.get(0)?,
                username: row.get(1)?,
                requested_at: row.get(2)?,
            })
        })?
        .collect()
    }

    pub fn dismiss(&self, name: &str, id: &str) -> Result<bool> {
        Ok(self.db().execute(
            "UPDATE recovery SET id=NULL, requestedAt=NULL WHERE username=?1 AND id=?2",
            [name, id],
        )? == 1)
    }

    pub fn reset(&self, name: &str, id: &str, salt: &str, hash: &str) -> Result<bool> {
        Ok(self.db().execute(
            "UPDATE recovery SET id=NULL, requestedAt=NULL, salt=?1, hash=?2, revision=revision+1
            WHERE username=?3 AND id=?4",
            params![salt, hash, name, id],
        )? == 1)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pending_request_survives_restart_and_only_current_id_can_be_dismissed() {
        let path = std::env::temp_dir().join(format!(
            "jbauto-{}.sqlite",
            crate::password::random_hex::<16>()
        ));
        {
            let store = Store::open(&path).unwrap();
            store.submit("dealer").unwrap();
        }
        {
            let store = Store::open(&path).unwrap();
            let requests = store.pending("dealer").unwrap();
            assert_eq!(requests.len(), 1);
            assert!(!store.dismiss("dealer", "stale").unwrap());
            assert!(store.dismiss("dealer", &requests[0].id).unwrap());
            assert!(store.pending("dealer").unwrap().is_empty());
            assert_eq!(store.account("dealer").unwrap().unwrap().revision, 0);
        }
        std::fs::remove_file(path).unwrap();
    }
}
