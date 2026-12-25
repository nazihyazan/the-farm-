//! Native desktop shell for The Farmer Was Rewritten.
//!
//! Starts an embedded farm HTTP server on localhost and opens the game UI in a
//! native GTK/WebKit window, so the whole game runs as a real desktop app with
//! no browser tabs or external server process to manage.

use farm_server::{start, ServerOptions};
use std::process::Command;
use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoop},
    window::{Icon, WindowBuilder},
};
use wry::{NewWindowResponse, WebViewBuilder};

fn main() {
    // Prefer PORT when explicitly set; otherwise let the OS pick a free port so
    // the desktop app never clashes with a running dev server or another copy.
    let mut options = ServerOptions::from_env(None);
    options.port = std::env::var("PORT")
        .ok()
        .and_then(|p| p.parse::<u16>().ok())
        .unwrap_or(0);
    let server = match start(options) {
        Ok(server) => server,
        Err(err) => {
            eprintln!("farm_desktop: {err}");
            std::process::exit(1);
        }
    };
    let url = format!("http://127.0.0.1:{}/?desktop=1", server.port());
    println!("farm_desktop: opening native window for {url}");
    if let Err(err) = run_window(&url) {
        eprintln!("farm_desktop: {err}");
        drop(server);
        std::process::exit(1);
    }
}

fn run_window(url: &str) -> Result<(), String> {
    let event_loop = EventLoop::new();
    let window = WindowBuilder::new()
        .with_title("The Farmer Was Rewritten — Rust Edition")
        .with_inner_size(LogicalSize::new(1500.0, 950.0))
        .with_min_inner_size(LogicalSize::new(1080.0, 700.0))
        .with_window_icon(app_icon())
        .build(&event_loop)
        .map_err(|e| format!("could not create the game window: {e}"))?;

    let origin = url
        .split('?')
        .next()
        .unwrap_or(url)
        .trim_end_matches('/')
        .to_string();
    let nav_origin = origin.clone();

    let builder = WebViewBuilder::new()
        .with_url(url)
        .with_initialization_script(
            "window.__FARM_DESKTOP__ = true; document.documentElement.classList.add('is-desktop');",
        )
        .with_navigation_handler(move |target| {
            if target.starts_with(&nav_origin)
                || target.starts_with("about:")
                || target.starts_with("data:")
            {
                true
            } else {
                open_external(&target);
                false
            }
        })
        .with_new_window_req_handler(|target, _features| {
            open_external(&target);
            NewWindowResponse::Deny
        });

    #[cfg(any(
        target_os = "linux",
        target_os = "dragonfly",
        target_os = "freebsd",
        target_os = "netbsd",
        target_os = "openbsd"
    ))]
    let webview = {
        use tao::platform::unix::WindowExtUnix;
        use wry::WebViewBuilderExtUnix;
        let vbox = window
            .default_vbox()
            .ok_or_else(|| "the game window has no GTK container".to_string())?;
        builder
            .build_gtk(vbox)
            .map_err(|e| format!("could not create the webview: {e}"))?
    };

    #[cfg(not(any(
        target_os = "linux",
        target_os = "dragonfly",
        target_os = "freebsd",
        target_os = "netbsd",
        target_os = "openbsd"
    )))]
    let webview = builder
        .build(&window)
        .map_err(|e| format!("could not create the webview: {e}"))?;

    println!("farm_desktop: ready — close the window to exit.");

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        if let Event::WindowEvent {
            event: WindowEvent::CloseRequested,
            ..
        } = event
        {
            *control_flow = ControlFlow::Exit;
        }
        // Keep the WebView alive for as long as the event loop runs.
        let _ = &webview;
    });
}

fn open_external(url: &str) {
    if !(url.starts_with("http://") || url.starts_with("https://") || url.starts_with("mailto:")) {
        return;
    }
    #[cfg(target_os = "linux")]
    {
        let _ = Command::new("xdg-open").arg(url).spawn();
    }
    #[cfg(target_os = "macos")]
    {
        let _ = Command::new("open").arg(url).spawn();
    }
    #[cfg(target_os = "windows")]
    {
        let _ = Command::new("explorer").arg(url).spawn();
    }
}

// ---------------------------------------------------------------------------
// Procedural low-poly window icon (faceted amber leaf on a dark forest tile)
// ---------------------------------------------------------------------------

fn app_icon() -> Option<Icon> {
    const SIZE: usize = 256;
    const SS: usize = 3;
    let mut rgba = vec![0u8; SIZE * SIZE * 4];
    let total = (SS * SS) as f32;
    for py in 0..SIZE {
        for px in 0..SIZE {
            let (mut r, mut g, mut b, mut a) = (0.0f32, 0.0f32, 0.0f32, 0.0f32);
            for sy in 0..SS {
                for sx in 0..SS {
                    let x = px as f32 + (sx as f32 + 0.5) / SS as f32;
                    let y = py as f32 + (sy as f32 + 0.5) / SS as f32;
                    let (cr, cg, cb, ca) = icon_sample(x, y);
                    r += cr * ca;
                    g += cg * ca;
                    b += cb * ca;
                    a += ca;
                }
            }
            let coverage = a / total;
            if coverage > 0.0 {
                let i = (py * SIZE + px) * 4;
                rgba[i] = (r / a).clamp(0.0, 255.0) as u8;
                rgba[i + 1] = (g / a).clamp(0.0, 255.0) as u8;
                rgba[i + 2] = (b / a).clamp(0.0, 255.0) as u8;
                rgba[i + 3] = (coverage * 255.0).round() as u8;
            }
        }
    }
    Icon::from_rgba(rgba, SIZE as u32, SIZE as u32).ok()
}

fn in_round_rect(x: f32, y: f32, half: f32, radius: f32) -> bool {
    let dx = (x - 128.0).abs();
    let dy = (y - 128.0).abs();
    if dx > half || dy > half {
        return false;
    }
    let qx = (dx - (half - radius)).max(0.0);
    let qy = (dy - (half - radius)).max(0.0);
    qx * qx + qy * qy <= radius * radius
}

fn in_triangle(px: f32, py: f32, a: (f32, f32), b: (f32, f32), c: (f32, f32)) -> bool {
    let sign = |p1: (f32, f32), p2: (f32, f32), p3: (f32, f32)| {
        (p1.0 - p3.0) * (p2.1 - p3.1) - (p2.0 - p3.0) * (p1.1 - p3.1)
    };
    let d1 = sign((px, py), a, b);
    let d2 = sign((px, py), b, c);
    let d3 = sign((px, py), c, a);
    let has_neg = d1 < 0.0 || d2 < 0.0 || d3 < 0.0;
    let has_pos = d1 > 0.0 || d2 > 0.0 || d3 > 0.0;
    !(has_neg && has_pos)
}

/// Returns straight (non-premultiplied) RGBA in 0..=255 for one sample.
fn icon_sample(x: f32, y: f32) -> (f32, f32, f32, f32) {
    if !in_round_rect(x, y, 122.0, 54.0) {
        return (0.0, 0.0, 0.0, 0.0);
    }
    // Dark forest gradient with a diagonal low-poly facet shift.
    let t = ((x + y) / 512.0).clamp(0.0, 1.0);
    let diag = (x - y) / 256.0;
    let (mut r, mut g, mut b) = (
        15.0 + 8.0 * (1.0 - t) + if diag > 0.2 { 7.0 } else { 0.0 },
        40.0 + 16.0 * (1.0 - t) + if diag > 0.2 { 10.0 } else { 0.0 },
        31.0 + 12.0 * (1.0 - t) + if diag > 0.2 { 8.0 } else { 0.0 },
    );
    // Thin inner border.
    if !in_round_rect(x, y, 114.0, 48.0) {
        return (88.0, 150.0, 126.0, 255.0);
    }
    // Stem.
    if in_triangle(x, y, (120.0, 208.0), (136.0, 208.0), (132.0, 164.0))
        && in_triangle(x, y, (120.0, 208.0), (132.0, 164.0), (124.0, 164.0))
    {
        let lit = x < 128.0;
        return (
            if lit { 155.0 } else { 78.0 },
            if lit { 226.0 } else { 178.0 },
            if lit { 200.0 } else { 156.0 },
            255.0,
        );
    }
    // Faceted leaf/diamond: four triangles around an off-centre fold.
    let top = (128.0, 26.0);
    let right = (214.0, 112.0);
    let bottom = (128.0, 196.0);
    let left = (42.0, 112.0);
    let mid = (128.0, 116.0);
    let facet = if in_triangle(x, y, mid, top, left) {
        Some((255.0, 208.0, 138.0))
    } else if in_triangle(x, y, mid, top, right) {
        Some((241.0, 154.0, 95.0))
    } else if in_triangle(x, y, mid, right, bottom) {
        Some((184.0, 88.0, 45.0))
    } else if in_triangle(x, y, mid, bottom, left) {
        Some((54.0, 143.0, 117.0))
    } else {
        None
    };
    if let Some((fr, fg, fb)) = facet {
        r = fr;
        g = fg;
        b = fb;
    }
    (r, g, b, 255.0)
}
