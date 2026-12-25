//! CLI entry point: serves the farm UI and Rust API on localhost.
//! The embeddable implementation lives in `lib.rs` and is shared with the
//! native desktop shell (`farm_desktop`).

fn main() {
    let options = farm_server::ServerOptions::from_env(None);
    match farm_server::start(options) {
        Ok(server) => server.join(),
        Err(err) => {
            eprintln!("{err}");
            std::process::exit(1);
        }
    }
}
