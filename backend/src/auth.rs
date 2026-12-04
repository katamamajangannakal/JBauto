use crate::{password, store::Store};
use axum::http::StatusCode;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    env,
    net::IpAddr,
    sync::Mutex,
    time::{Duration, Instant},
};

pub const SESSION_SECONDS: u64 = 8 * 60 * 60;
pub type ApiResult<T> = Result<T, StatusCode>;

pub fn valid_username(name: &str) -> bool {
    !name.trim().is_empty() && name.trim().encode_utf16().count() <= 64
}

#[derive(Deserialize)]
pub struct Credentials {
    pub username: String,
    pub password: String,
}

impl Credentials {
    pub fn from_env(prefix: &str) -> Result<Self, String> {
        let read = |field| {
            let key = format!("{prefix}_{field}");
            env::var(&key).map_err(|_| format!("Set {key} in .env.local or the environment"))
        };
        let result = Self {
            username: read("USERNAME")?.trim().into(),
            password: read("PASSWORD")?,
        };
        if !result.valid() {
            return Err(format!("Invalid {prefix} credentials"));
        }
        Ok(result)
    }

    pub fn valid(&self) -> bool {
        valid_username(&self.username) && (1..=256).contains(&self.password.encode_utf16().count())
    }
}

#[derive(Clone, Serialize)]
pub struct Identity {
    pub username: String,
    pub role: &'static str,
}

#[derive(Clone)]
struct Session {
    identity: Identity,
    expires: Instant,
    revision: i64,
}

type AttemptWindows = HashMap<(IpAddr, &'static str), (Instant, u8)>;

pub struct Service {
    pub dealer: Credentials,
    pub admin: Credentials,
    pub db: Store,
    pub public_origin: Option<String>,
    sessions: Mutex<HashMap<String, Session>>,
    attempts: Mutex<AttemptWindows>,
}

pub fn database_error(err: rusqlite::Error) -> StatusCode {
    eprintln!("Database operation failed: {err}");
    StatusCode::INTERNAL_SERVER_ERROR
}

impl Service {
    pub fn new(
        dealer: Credentials,
        admin: Credentials,
        db: Store,
        public_origin: Option<String>,
    ) -> Self {
        Self {
            dealer,
            admin,
            db,
            public_origin,
            sessions: Mutex::default(),
            attempts: Mutex::default(),
        }
    }

    pub fn limit(&self, ip: IpAddr, operation: &'static str) -> ApiResult<()> {
        let now = Instant::now();
        let mut attempts = self.attempts.lock().unwrap();
        attempts.retain(|_, (until, _)| *until > now);
        let (_, count) = attempts
            .entry((ip, operation))
            .or_insert((now + Duration::from_secs(300), 0));
        if *count >= 10 {
            return Err(StatusCode::TOO_MANY_REQUESTS);
        }
        *count += 1;
        Ok(())
    }

    pub fn login(
        &self,
        credentials: Credentials,
        ip: IpAddr,
        previous: &str,
    ) -> ApiResult<(String, Identity)> {
        self.limit(ip, "login")?;
        if !credentials.valid() {
            return Err(StatusCode::BAD_REQUEST);
        }
        let name = credentials.username.trim();
        let (configured, role, stored) = if name == self.admin.username {
            (&self.admin, "superadmin", None)
        } else {
            (
                &self.dealer,
                "dealer",
                self.db
                    .account(&self.dealer.username)
                    .map_err(database_error)?,
            )
        };
        if !password::verify(&credentials.password, &configured.password, stored.as_ref())
            || name != configured.username
        {
            return Err(StatusCode::UNAUTHORIZED);
        }
        self.attempts.lock().unwrap().remove(&(ip, "login"));
        let identity = Identity {
            username: name.into(),
            role,
        };
        let now = Instant::now();
        let mut sessions = self.sessions.lock().unwrap();
        sessions.retain(|_, session| session.expires > now);
        sessions.remove(previous);
        let token = password::random_hex::<32>();
        sessions.insert(
            token.clone(),
            Session {
                identity: identity.clone(),
                revision: stored.map_or(0, |s| s.revision),
                expires: now + Duration::from_secs(SESSION_SECONDS),
            },
        );
        Ok((token, identity))
    }

    pub fn logout(&self, token: &str) {
        self.sessions.lock().unwrap().remove(token);
    }

    pub fn identity(&self, token: &str) -> ApiResult<Option<Identity>> {
        let Some(session) = self.sessions.lock().unwrap().get(token).cloned() else {
            return Ok(None);
        };
        let valid = session.expires > Instant::now()
            && (session.identity.role == "superadmin"
                || self
                    .db
                    .account(&session.identity.username)
                    .map_err(database_error)?
                    .map_or(0, |a| a.revision)
                    == session.revision);
        if !valid {
            self.logout(token);
            return Ok(None);
        }
        Ok(Some(session.identity))
    }

    pub fn require_admin(&self, token: &str) -> ApiResult<()> {
        match self.identity(token)? {
            None => Err(StatusCode::UNAUTHORIZED),
            Some(user) if user.role == "superadmin" => Ok(()),
            _ => Err(StatusCode::FORBIDDEN),
        }
    }
}
