//! Lifetime of the optional desktop music surface. The window starts hidden and
//! only Explorer's verified wallpaper layer may reveal it.
#![forbid(unsafe_code)]

use std::time::Duration;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tokio::sync::watch;

use crate::platform::{desktop_effect, window::RawHwnd};

const LABEL: &str = "desktop-effect";

fn surface(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    if let Some(window) = app.get_webview_window(LABEL) {
        return Ok(window);
    }
    WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("desktop-effect.html".into()))
        // WebView2 requires matching environment options for windows sharing the app profile.
        .additional_browser_args(crate::modules::island::APP_BROWSER_ARGS)
        .inner_size(1., 1.)
        .visible(false)
        .focused(false)
        .focusable(false)
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .skip_taskbar(true)
        .disable_drag_drop_handler()
        .build()
}

/// Keeps the renderer alive while requested, and lets audio capture start only
/// after its window is successfully attached to a live desktop.
pub fn setup(app: AppHandle, mut playback: watch::Receiver<bool>, visibility: watch::Sender<bool>) {
    tauri::async_runtime::spawn(async move {
        let mut last_error = None;
        loop {
            let requested = *playback.borrow_and_update();
            if !requested {
                visibility.send_replace(false);
                if let Some(window) = app.get_webview_window(LABEL) {
                    // Hide immediately since WM_CLOSE can be queued on the UI thread.
                    let _ = window.hide();
                    let _ = window.destroy();
                }
                if playback.changed().await.is_err() {
                    break;
                }
                continue;
            }
            let placed = surface(&app).map_err(|e| e.to_string()).and_then(|window| {
                if !*playback.borrow() {
                    return Ok(false);
                }
                let hwnd = RawHwnd::from_hwnd(window.hwnd().map_err(|e| e.to_string())?);
                if let Err(e) = desktop_effect::present(hwnd) {
                    let _ = window.hide();
                    return Err(e);
                }
                Ok(true)
            });
            let error = placed.as_ref().err();
            if error != last_error.as_ref() {
                if let Some(error) = error {
                    tracing::warn!(%error, "desktop effect attachment unavailable");
                } else {
                    tracing::debug!("desktop effect attachment recovered");
                }
                last_error = error.cloned();
            }
            let visible = placed.unwrap_or(false);
            visibility.send_if_modified(|current| {
                let changed = *current != visible;
                *current = visible;
                changed
            });
            // Explorer can recreate the wallpaper host without a monitor event.
            // Validate parent, stacking and work area only while music is active.
            tokio::select! {
                changed = playback.changed() => if changed.is_err() { break; },
                _ = tokio::time::sleep(Duration::from_secs(2)) => {}
            }
        }
        visibility.send_replace(false);
        if let Some(window) = app.get_webview_window(LABEL) {
            let _ = window.destroy();
        }
    });
}
