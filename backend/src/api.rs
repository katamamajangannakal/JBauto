use crate::{
    auth::{ApiResult, Credentials, SESSION_SECONDS, Service, database_error, valid_username},
    password,
};
use axum::{
    Json, Router,
    extract::{ConnectInfo, DefaultBodyLimit, Request, State, rejection::JsonRejection},
    http::{HeaderMap, HeaderValue, Method, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::get,
};
use serde::Deserialize;
use serde_json::json;
use std::{net::SocketAddr, sync::Arc};

type App = Arc<Service>;
type Payload<T> = Result<Json<T>, JsonRejection>;

pub fn routes(service: App) -> Router {
    Router::new()
        .route("/api/session", get(session).post(login).delete(logout))
        .route("/api/agenda", get(agenda))
        .route(
            "/api/password-requests",
            get(inbox).post(request_reset).patch(review),
        )
        .layer(DefaultBodyLimit::max(8192))
        .layer(middleware::from_fn_with_state(service.clone(), protect_api))
        .with_state(service)
}

async fn protect_api(State(service): State<App>, req: Request, next: Next) -> Response {
    if req.method() != Method::GET
        && let Some(origin) = req.headers().get(header::ORIGIN)
    {
        let expected = service.public_origin.clone().unwrap_or_else(|| {
            format!(
                "http://{}",
                req.headers()
                    .get(header::HOST)
                    .and_then(|h| h.to_str().ok())
                    .unwrap_or("")
            )
        });
        if origin.as_bytes() != expected.as_bytes() {
            return StatusCode::FORBIDDEN.into_response();
        }
    }
    let mut response = next.run(req).await;
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

fn payload<T>(body: Payload<T>) -> ApiResult<T> {
    body.map(|Json(value)| value)
        .map_err(|err| match err.status() {
            StatusCode::UNPROCESSABLE_ENTITY => StatusCode::BAD_REQUEST,
            status => status,
        })
}

fn session_token(headers: &HeaderMap) -> String {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|value| value.split(';'))
        .find_map(|pair| pair.trim().strip_prefix("vinfast_session="))
        .unwrap_or("")
        .to_owned()
}

fn cookie(service: &Service, value: &str, age: u64) -> HeaderValue {
    let secure = if service
        .public_origin
        .as_deref()
        .is_some_and(|o| o.starts_with("https://"))
    {
        "; Secure"
    } else {
        ""
    };
    HeaderValue::from_str(&format!(
        "vinfast_session={value}; Path=/; HttpOnly; SameSite=Strict; Max-Age={age}{secure}"
    ))
    .expect("cookie contains only hex and static attributes")
}

async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> ApiResult<T> + Send + 'static,
) -> ApiResult<T> {
    tokio::task::spawn_blocking(f)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
}

async fn session(State(app): State<App>, headers: HeaderMap) -> ApiResult<Response> {
    let identity = blocking(move || app.identity(&session_token(&headers))).await?;
    Ok(match identity {
        Some(identity) => Json(identity).into_response(),
        None => Json(json!({"username": null, "role": null})).into_response(),
    })
}

async fn login(
    State(app): State<App>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    body: Payload<Credentials>,
) -> ApiResult<Response> {
    let credentials = payload(body)?;
    let service = app.clone();
    let (token, user) =
        blocking(move || service.login(credentials, peer.ip(), &session_token(&headers))).await?;
    Ok((
        [(header::SET_COOKIE, cookie(&app, &token, SESSION_SECONDS))],
        Json(user),
    )
        .into_response())
}

async fn logout(State(app): State<App>, headers: HeaderMap) -> Response {
    app.logout(&session_token(&headers));
    ([(header::SET_COOKIE, cookie(&app, "", 0))], Json(json!({}))).into_response()
}

async fn agenda(State(app): State<App>, headers: HeaderMap) -> ApiResult<Response> {
    blocking(move || app.identity(&session_token(&headers)))
        .await?
        .ok_or(StatusCode::UNAUTHORIZED)?;
    Ok((
        [(header::CONTENT_TYPE, "application/json")],
        include_str!("../data/agenda.json"),
    )
        .into_response())
}

#[derive(Deserialize)]
struct ResetRequest {
    username: String,
}

async fn request_reset(
    State(app): State<App>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    body: Payload<ResetRequest>,
) -> ApiResult<StatusCode> {
    let request = payload(body)?;
    blocking(move || {
        app.limit(peer.ip(), "recovery")?;
        if !valid_username(&request.username) {
            return Err(StatusCode::BAD_REQUEST);
        }
        if request.username.trim() == app.dealer.username {
            app.db
                .submit(&app.dealer.username)
                .map_err(database_error)?;
        }
        Ok(StatusCode::ACCEPTED)
    })
    .await
}

async fn inbox(State(app): State<App>, headers: HeaderMap) -> ApiResult<Response> {
    blocking(move || {
        app.require_admin(&session_token(&headers))?;
        let requests = app
            .db
            .pending(&app.dealer.username)
            .map_err(database_error)?;
        Ok(Json(requests).into_response())
    })
    .await
}

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "lowercase")]
enum Review {
    Dismiss { id: String },
    Reset { id: String, password: String },
}

async fn review(
    State(app): State<App>,
    headers: HeaderMap,
    body: Payload<Review>,
) -> ApiResult<StatusCode> {
    blocking(move || {
        app.require_admin(&session_token(&headers))?;
        let name = &app.dealer.username;
        let changed = match payload(body)? {
            Review::Dismiss { id } => app.db.dismiss(name, &id),
            Review::Reset { id, password } => {
                if !(12..=256).contains(&password.encode_utf16().count()) {
                    return Err(StatusCode::BAD_REQUEST);
                }
                let (salt, hash) = password::encode(&password);
                app.db.reset(name, &id, &salt, &hash)
            }
        }
        .map_err(database_error)?;
        if changed {
            Ok(StatusCode::OK)
        } else {
            Err(StatusCode::CONFLICT)
        }
    })
    .await
}
