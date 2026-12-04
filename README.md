# JBauto Dealer Workspace

A mobile-friendly VinFast dealer portal with a shared activity calendar and a superadmin inbox for password recovery.

## Local development

Install Node.js 24 and stable Rust. On Windows, Rust's MSVC toolchain also needs the Visual Studio C++ Build Tools and Windows SDK.

1. Copy `.env.example` to `.env.local` in the repository root. Set distinct dealer and superadmin usernames and fill in both passwords. Existing installations can reuse their environment file and SQLite database.
2. Run `npm ci` from the repository root.
3. Run `npm run dev` and open [the development portal](http://localhost:5173). The first run compiles the Rust dependencies.

Vite forwards `/api` requests to Axum on port 3001. To run each process separately, use `npm run dev:api` and `npm run dev:web` in separate terminals.

## Structure

| Directory | Contents |
| --- | --- |
| `frontend/src/auth` | Sign-in form, username validation and recovery requests |
| `frontend/src/dashboard` | Dealer overview, calendar and reset inbox |
| `frontend/src/components` | Shared brand and UI components |
| `backend/src` | HTTP handlers, role checks, session management, password hashing and SQLite storage |
| `backend/data` | Sample schedule |
| `backend/tests` | HTTP integration test against the compiled Rust executable |

## Authentication and recovery

Dealers submit their username through **Forgot password?** below the sign-in form. A matching dealer account appears once in the superadmin's **Reset requests** inbox. The superadmin verifies the requester, sets a new password and shares it privately. Changing a password invalidates that dealer's existing sessions.

Sessions live in server memory for up to eight hours. Restarting the API requires signing in again. Pending requests and replacement password hashes persist in `.dealer-state.sqlite`. A stored password takes precedence over the initial password from the environment.

## Build and verification

- `npm test` runs Rust tests, frontend validation tests and the HTTP integration test against a temporary database.
- `cargo fmt --all --check` and `cargo clippy --all-targets --locked -- -D warnings` check the Rust source.
- `npm run build` builds the React frontend and release API binary.
- `npm run preview` serves the built frontend and API together at [the local release portal](http://127.0.0.1:3001). Stop the development API first if it is using that port.

Run the API from the repository root so it can find `.env.local`, the database and `frontend/dist`. To host behind an HTTPS reverse proxy, set `PUBLIC_ORIGIN` to the exact external origin, such as `https://dealer.example.com`. The API then uses secure session cookies and checks that origin for browser mutations. `DEALER_BIND` and `DEALER_DB` can override the listener address and database path.
