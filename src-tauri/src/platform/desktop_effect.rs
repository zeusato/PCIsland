//! Places a transparent, noninteractive child between the wallpaper and Explorer's icons.

use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Gdi::ScreenToClient;
use windows::Win32::UI::Input::KeyboardAndMouse::EnableWindow;
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowExW, GW_HWNDPREV, GWL_EXSTYLE, GWL_STYLE, GetParent, GetShellWindow, GetWindow,
    GetWindowLongPtrW, GetWindowRect, GetWindowThreadProcessId, HWND_TOP, IsWindowVisible,
    LWA_ALPHA, SMTO_ABORTIFHUNG, SW_HIDE, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_SHOWWINDOW,
    SendMessageTimeoutW, SetLayeredWindowAttributes, SetParent, SetWindowLongPtrW, SetWindowPos,
    ShowWindow, WS_CHILD, WS_EX_APPWINDOW, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
    WS_EX_TRANSPARENT, WS_POPUP,
};
use windows::core::{PCWSTR, w};

use super::window::{PhysRect, RawHwnd, primary_monitor};

#[derive(Clone, Copy, Debug)]
struct DesktopLayer {
    parent: HWND,
    after: HWND,
}

fn owner(hwnd: HWND) -> u32 {
    let mut pid = 0;
    // SAFETY: the OS validates the borrowed HWND and writes to a local PID.
    unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
    pid
}

fn child(parent: Option<HWND>, after: Option<HWND>, class: PCWSTR) -> Option<HWND> {
    // SAFETY: all class names are static, null-terminated strings.
    unsafe { FindWindowExW(parent, after, class, None).ok() }
}

fn find_layer(shell: HWND) -> Option<DesktopLayer> {
    let shell_pid = owner(shell);
    if shell_pid == 0 {
        return None;
    }
    let icon_class = w!("SHELLDLL_DefView");
    let worker_class = w!("WorkerW");
    // Windows 11's raised desktop uses siblings under Progman, with a layered
    // icon view above the wallpaper WorkerW. Do not reorder either Explorer HWND.
    if let Some(icons) = child(Some(shell), None, icon_class)
        && child(Some(shell), Some(icons), worker_class).is_some()
    {
        return Some(DesktopLayer {
            parent: shell,
            after: icons,
        });
    }

    // Before the raised desktop, the icon host and the wallpaper WorkerW are
    // separate top-level Explorer windows, in that order in the desktop z-stack.
    let mut host = child(Some(shell), None, icon_class).map(|_| shell);
    let mut worker = None;
    while host.is_none() {
        let next = child(None, worker, worker_class)?;
        if owner(next) == shell_pid && child(Some(next), None, icon_class).is_some() {
            host = Some(next);
        }
        worker = Some(next);
    }
    let mut after = host;
    loop {
        let next = child(None, after, worker_class)?;
        if owner(next) == shell_pid && child(Some(next), None, icon_class).is_none() {
            return Some(DesktopLayer {
                parent: next,
                after: HWND_TOP,
            });
        }
        after = Some(next);
    }
}

fn desktop_layer() -> Result<DesktopLayer, String> {
    // SAFETY: this retrieves Explorer's own shell HWND and requests its wallpaper
    // layer with scalar parameters only. A hung or absent shell fails closed.
    unsafe {
        let shell = GetShellWindow();
        if shell.is_invalid() {
            return Err("Explorer desktop is unavailable".into());
        }
        if let Some(layer) = find_layer(shell) {
            return Ok(layer);
        }
        SendMessageTimeoutW(
            shell,
            0x052c,
            WPARAM(0xd),
            LPARAM(1),
            SMTO_ABORTIFHUNG,
            500,
            None,
        );
        find_layer(shell).ok_or_else(|| "Explorer wallpaper layer is unavailable".into())
    }
}

/// Attaches only to Explorer's wallpaper stack and follows changes in its work area.
pub fn present(raw: RawHwnd) -> Result<(), String> {
    let layer = desktop_layer()?;
    let work = primary_monitor()
        .ok_or("primary monitor is unavailable")?
        .work_area;
    place(raw.hwnd(), layer, work)
}

fn place(hwnd: HWND, layer: DesktopLayer, area: PhysRect) -> Result<(), String> {
    if owner(hwnd) != std::process::id() {
        return Err("desktop effect window no longer exists".into());
    }
    let map_error = |e: windows::core::Error| e.to_string();
    // SAFETY: all mutating operations target our own live HWND. Explorer handles
    // are only a parent and a z-order anchor. HWND reuse is checked on every pass.
    unsafe {
        let attach = GetParent(hwnd).ok() != Some(layer.parent);
        if attach {
            let _ = ShowWindow(hwnd, SW_HIDE);
            let style = GetWindowLongPtrW(hwnd, GWL_STYLE);
            SetWindowLongPtrW(
                hwnd,
                GWL_STYLE,
                (style & !(WS_POPUP.0 as isize)) | WS_CHILD.0 as isize,
            );
            let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let flags = WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_LAYERED;
            SetWindowLongPtrW(
                hwnd,
                GWL_EXSTYLE,
                (ex & !(WS_EX_APPWINDOW.0 as isize)) | flags.0 as isize,
            );
            // SetParent returns the previous parent, also NULL on a successful
            // first attachment. Verify the postcondition instead of its return.
            let _ = SetParent(hwnd, Some(layer.parent));
            if GetParent(hwnd).ok() != Some(layer.parent) {
                return Err(format!(
                    "cannot attach desktop effect: {}",
                    windows::core::Error::from_thread()
                ));
            }
            let _ = EnableWindow(hwnd, false);
            SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA).map_err(map_error)?;
        }
        let mut bounds = RECT::default();
        let prev = GetWindow(hwnd, GW_HWNDPREV).unwrap_or_default();
        if !attach
            && prev == layer.after
            && IsWindowVisible(hwnd).as_bool()
            && GetWindowRect(hwnd, &mut bounds).is_ok()
            && PhysRect::from(bounds) == area
        {
            return Ok(());
        }
        let mut origin = POINT {
            x: area.left,
            y: area.top,
        };
        if !ScreenToClient(layer.parent, &mut origin).as_bool() {
            return Err("cannot map the desktop work area".into());
        }
        SetWindowPos(
            hwnd,
            Some(layer.after),
            origin.x,
            origin.y,
            area.width(),
            area.bottom - area.top,
            SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_FRAMECHANGED,
        )
        .map_err(map_error)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::Win32::UI::Input::KeyboardAndMouse::IsWindowEnabled;
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DestroyWindow, WINDOW_EX_STYLE,
    };

    #[test]
    #[ignore = "requires an interactive Explorer desktop"]
    fn attaches_a_noninteractive_child_below_the_icons() {
        let layer = desktop_layer().expect("Explorer wallpaper host");
        let area = primary_monitor().expect("primary monitor").work_area;
        // A one-pixel probe lets us verify the real shell without covering the user's desktop.
        let probe = PhysRect {
            right: area.left + 1,
            bottom: area.top + 1,
            ..area
        };
        // SAFETY: this thread creates, owns and destroys the temporary system-class window.
        unsafe {
            let hwnd = CreateWindowExW(
                WINDOW_EX_STYLE::default(),
                w!("STATIC"),
                None,
                WS_POPUP,
                0,
                0,
                1,
                1,
                None,
                None,
                None,
                None,
            )
            .expect("probe window");
            let placed = place(hwnd, layer, probe);
            let parent = GetParent(hwnd).ok();
            let previous = GetWindow(hwnd, GW_HWNDPREV).unwrap_or_default();
            let enabled = IsWindowEnabled(hwnd).as_bool();
            let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            DestroyWindow(hwnd).expect("destroy probe");
            placed.expect("attach probe");
            assert_eq!(parent, Some(layer.parent));
            assert_eq!(previous, layer.after);
            assert!(!enabled);
            assert_ne!(style & WS_EX_TRANSPARENT.0 as isize, 0);
        }
    }
}
