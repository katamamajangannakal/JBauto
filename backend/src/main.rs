mod api;
mod auth;
mod password;
mod store;

use auth::{Credentials, Service};
use std::{env, error::Error, net::SocketAddr, path::Path, sync::Arc};
use tokio::net::TcpListener;
use tower_http::services::ServeDir;

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    if Path::new(".env.local").exists() {
        dotenvy::from_filename(".env.local").map_err(|_| "Could not load .env.local")?;
    }
    let dealer = Credentials::from_env("DEALER")?;
    let admin = Credentials::from_env("SUPERADMIN")?;
    if dealer.username == admin.username {
        return Err("Dealer and superadmin usernames must differ".into());
    }
    let db_path = env::var("DEALER_DB").unwrap_or_else(|_| ".dealer-state.sqlite".into());
    let db = store::Store::open(Path::new(&db_path))?;
    let service = Arc::new(Service::new(
        dealer,
        admin,
        db,
        env::var("PUBLIC_ORIGIN").ok(),
    ));
    let app = api::routes(service).fallback_service(ServeDir::new("frontend/dist"));
    let address = env::var("DEALER_BIND").unwrap_or_else(|_| "127.0.0.1:3001".into());
    let listener = TcpListener::bind(address).await?;
    println!("Listening on http://{}", listener.local_addr()?);
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(async {
        let _ = tokio::signal::ctrl_c().await;
    })
    .await?;
    Ok(())
}
