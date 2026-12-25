use eframe::egui;
use rust_farm::app::RustFarmApp;

fn main() -> eframe::Result<()> {
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title("Rust Farm")
            .with_inner_size([1280.0, 800.0])
            .with_min_inner_size([960.0, 640.0]),
        ..Default::default()
    };
    eframe::run_native(
        "Rust Farm",
        options,
        Box::new(|cc| Ok(Box::new(RustFarmApp::new(cc)))),
    )
}
