// autofill/detector.rs — Detect active window, browser forms, and global autofill hotkeys.

use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition};

#[cfg(windows)]
use windows::Win32::Foundation::{HWND, POINT, RECT};
#[cfg(windows)]
use windows::Win32::Graphics::Gdi::{
    GetMonitorInfoW, MonitorFromPoint, MONITORINFO, MONITOR_DEFAULTTONEAREST,
};
#[cfg(windows)]
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED,
};
#[cfg(windows)]
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_FORMAT, PROCESS_QUERY_LIMITED_INFORMATION,
};
#[cfg(windows)]
use windows::Win32::UI::Accessibility::{
    CUIAutomation, IUIAutomation, IUIAutomationElement, IUIAutomationValuePattern,
    TreeScope_Descendants, UIA_ControlTypePropertyId, UIA_EditControlTypeId,
    UIA_ValuePatternId,
};
#[cfg(windows)]
use windows::Win32::UI::Input::KeyboardAndMouse::{
    RegisterHotKey, MOD_ALT, MOD_CONTROL, MOD_SHIFT, MOD_NOREPEAT,
};
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::{
    GetCursorPos, GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId, IsIconic,
    IsWindow, PeekMessageW, MSG, PM_NOREMOVE, PM_REMOVE, WM_HOTKEY,
};

#[derive(Clone, Debug, Default, serde::Serialize)]
pub struct AutofillContext {
    pub target_hwnd: isize,
    pub process_name: String,
    pub window_title: String,
    pub is_browser: bool,
    pub domain_hint: String,
    pub timestamp_ms: u64,
}

pub struct DetectorState {
    pub current_context: Mutex<Option<AutofillContext>>,
}

impl Default for DetectorState {
    fn default() -> Self {
        Self::new()
    }
}

impl DetectorState {
    pub fn new() -> Self {
        Self {
            current_context: Mutex::new(None),
        }
    }
}

/// Start background autofill detector service.
pub fn start_autofill_service(app: AppHandle, detector_state: Arc<DetectorState>) {
    thread::spawn(move || {
        #[cfg(windows)]
        run_detector_loop(app, detector_state);
    });
}

#[cfg(windows)]
struct ActivePopupTarget {
    hwnd: isize,
    domain_hint: String,
    window_title: String,
    is_browser: bool,
    opened_at: Instant,
    opened_by_hotkey: bool,
    login_miss_count: u8,
}

#[cfg(windows)]
fn hide_popup(app: &AppHandle) {
    if let Some(popup) = app.get_webview_window("popup") {
        let _ = popup.hide();
    }
}

#[cfg(windows)]
fn run_detector_loop(app: AppHandle, detector_state: Arc<DetectorState>) {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }

    let mut msg: MSG = MSG::default();
    // Force creation of thread message queue so RegisterHotKey with HWND(null) succeeds
    unsafe {
        let _ = PeekMessageW(&mut msg, None, 0, 0, PM_NOREMOVE);
    }

    // Register global hotkeys:
    // 1: Ctrl+Alt+K
    // 2: Ctrl+Shift+L
    unsafe {
        let r1 = RegisterHotKey(HWND(std::ptr::null_mut()), 1, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT, 0x4B); // 'K'
        let r2 = RegisterHotKey(HWND(std::ptr::null_mut()), 2, MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT, 0x4C); // 'L'
        tracing::info!("Registered autofill hotkeys: r1={:?}, r2={:?}", r1, r2);
    }

    let uia: Option<IUIAutomation> = unsafe {
        CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).ok()
    };

    let mut last_detected_rect = RECT { left: 0, top: 0, right: 0, bottom: 0 };
    let mut last_detection_time = Instant::now() - Duration::from_secs(10);
    let mut active_target: Option<ActivePopupTarget> = None;

    loop {
        // 1. Process Hotkey messages
        unsafe {
            while PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE).as_bool() {
                if msg.message == WM_HOTKEY {
                    tracing::info!("Autofill hotkey triggered");
                    if let Some(target) =
                        trigger_popup_at_cursor(&app, &detector_state, uia.as_ref(), true)
                    {
                        active_target = Some(target);
                    }
                }
            }
        }

        let (hwnd, process_name, window_title, is_browser, _) = get_active_window_info(None);

        // 2. Auto-hide popup when the login page / target window disappears
        let popup_visible = app
            .get_webview_window("popup")
            .and_then(|p| p.is_visible().ok())
            .unwrap_or(false);

        if !popup_visible {
            if active_target.is_some() {
                active_target = None;
                last_detected_rect = RECT { left: 0, top: 0, right: 0, bottom: 0 };
            }
        } else if let Some(ref mut target) = active_target {
            let target_hwnd = HWND(target.hwnd as *mut std::ffi::c_void);
            let target_gone = unsafe { !IsWindow(target_hwnd).as_bool() || IsIconic(target_hwnd).as_bool() };

            if target_gone {
                hide_popup(&app);
                active_target = None;
                last_detected_rect = RECT { left: 0, top: 0, right: 0, bottom: 0 };
            } else if !process_name.contains("huskbox") {
                if hwnd != target.hwnd {
                    // User switched to a different window / app or closed the login window
                    hide_popup(&app);
                    active_target = None;
                    last_detected_rect = RECT { left: 0, top: 0, right: 0, bottom: 0 };
                } else {
                    let current_hint = if target.is_browser {
                        uia.as_ref()
                            .and_then(|c| read_browser_url_host(c, target_hwnd))
                            .unwrap_or_else(|| extract_domain_hint(&window_title, &process_name))
                    } else {
                        extract_domain_hint(&window_title, &process_name)
                    };

                    let navigated_away = target.is_browser
                        && !target.domain_hint.is_empty()
                        && !current_hint.is_empty()
                        && current_hint != target.domain_hint;

                    if navigated_away {
                        hide_popup(&app);
                        active_target = None;
                        last_detected_rect = RECT { left: 0, top: 0, right: 0, bottom: 0 };
                    } else if !target.opened_by_hotkey
                        && target.opened_at.elapsed() > Duration::from_millis(750)
                    {
                        let still_on_login_field = uia
                            .as_ref()
                            .and_then(|c| unsafe { c.GetFocusedElement().ok() })
                            .is_some_and(|el| is_login_input(&el, is_browser, &window_title));

                        let title_changed = !window_title.is_empty()
                            && !target.window_title.is_empty()
                            && window_title != target.window_title;

                        if still_on_login_field {
                            target.login_miss_count = 0;
                            target.window_title = window_title.clone();
                        } else if title_changed {
                            // Page title changed on the same domain and login field is gone (e.g. signed in on SPA)
                            hide_popup(&app);
                            active_target = None;
                            last_detected_rect = RECT { left: 0, top: 0, right: 0, bottom: 0 };
                        } else {
                            target.login_miss_count = target.login_miss_count.saturating_add(1);
                            if target.login_miss_count >= 2 {
                                hide_popup(&app);
                                active_target = None;
                                last_detected_rect = RECT { left: 0, top: 0, right: 0, bottom: 0 };
                            }
                        }
                    }
                }
            }
        }

        // 3. Poll focused element if UIA is available
        if let Some(ref uia_client) = uia {
            if !process_name.contains("huskbox") && hwnd != 0 {
                if let Ok(element) = unsafe { uia_client.GetFocusedElement() } {
                    if is_login_input(&element, is_browser, &window_title) {
                        if let Ok(rect) = unsafe { element.CurrentBoundingRectangle() } {
                            let is_same_rect = rect.left == last_detected_rect.left
                                && rect.top == last_detected_rect.top
                                && rect.right == last_detected_rect.right;

                            let now = Instant::now();
                            if !is_same_rect || now.duration_since(last_detection_time) > Duration::from_secs(6) {
                                last_detected_rect = rect;
                                last_detection_time = now;

                                if let Some(target) = trigger_popup_at_rect(
                                    &app,
                                    &detector_state,
                                    uia.as_ref(),
                                    rect,
                                    false,
                                ) {
                                    active_target = Some(target);
                                }
                            }
                        }
                    }
                }
            }
        }

        thread::sleep(Duration::from_millis(250));
    }

    #[allow(unreachable_code)]
    unsafe {
        CoUninitialize();
    }
}

#[cfg(windows)]
fn is_login_input(
    element: &IUIAutomationElement,
    is_browser: bool,
    window_title: &str,
) -> bool {
    // 1. Password field check (always true)
    if unsafe { element.CurrentIsPassword() }
        .unwrap_or(windows::Win32::Foundation::BOOL(0))
        .as_bool()
    {
        return true;
    }

    // 2. Control type check: must be Edit control (50004)
    let ctrl_type = unsafe { element.CurrentControlType() }.unwrap_or_default().0;
    if ctrl_type != 50004 {
        return false;
    }

    // 3. Name, AutomationId, ClassName
    let name = unsafe { element.CurrentName() }
        .map(|b| b.to_string().to_lowercase())
        .unwrap_or_default();
    let auto_id = unsafe { element.CurrentAutomationId() }
        .map(|b| b.to_string().to_lowercase())
        .unwrap_or_default();

    // Ignore browser address bar or search inputs
    if name.contains("address")
        || name.contains("url")
        || name.contains("search")
        || name.contains("find")
        || auto_id.contains("urlbar")
        || auto_id.contains("search")
        || auto_id.contains("address")
    {
        return false;
    }

    // Common username / login identifiers
    let login_keywords = [
        "user", "email", "login", "account", "identifier", "member",
        "sign in", "signin", "log in", "auth", "phone", "pass", "credential",
        "usuario", "identifiant", "benutzer",
    ];

    for kw in &login_keywords {
        if name.contains(kw) || auto_id.contains(kw) {
            return true;
        }
    }

    // If active window is a browser on a login/auth page, any edit control is a match
    if is_browser {
        let title_lower = window_title.to_lowercase();
        let page_is_login = title_lower.contains("log in")
            || title_lower.contains("login")
            || title_lower.contains("sign in")
            || title_lower.contains("signin")
            || title_lower.contains("auth")
            || title_lower.contains("account");

        if page_is_login {
            return true;
        }
    }

    false
}

#[cfg(windows)]
fn extract_host_from_url(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.contains(' ') {
        return None;
    }
    let without_scheme = trimmed
        .strip_prefix("https://")
        .or_else(|| trimmed.strip_prefix("http://"))
        .unwrap_or(trimmed);
    let authority = without_scheme
        .split(['/', '?', '#'])
        .next()
        .unwrap_or("")
        .trim();
    let host_port = authority.rsplit('@').next().unwrap_or(authority);
    let host = host_port
        .split(':')
        .next()
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    let host = host.strip_prefix("www.").unwrap_or(&host).to_string();

    if host == "localhost" {
        return Some(host);
    }
    if let Some((left, tld)) = host.rsplit_once('.') {
        if !left.is_empty()
            && tld.len() >= 2
            && tld.len() <= 12
            && tld.chars().all(|c| c.is_ascii_alphabetic())
        {
            return Some(host);
        }
    }
    None
}

#[cfg(windows)]
fn read_browser_url_host(uia_client: &IUIAutomation, hwnd: HWND) -> Option<String> {
    let root = unsafe { uia_client.ElementFromHandle(hwnd) }.ok()?;
    let edit_variant = windows::core::VARIANT::from(UIA_EditControlTypeId.0);
    let cond = unsafe { uia_client.CreatePropertyCondition(UIA_ControlTypePropertyId, &edit_variant) }.ok()?;
    let elements = unsafe { root.FindAll(TreeScope_Descendants, &cond) }.ok()?;
    let count = unsafe { elements.Length() }.ok()?.min(24);

    for i in 0..count {
        let Ok(el) = (unsafe { elements.GetElement(i) }) else {
            continue;
        };
        let name = unsafe { el.CurrentName() }
            .map(|b| b.to_string().to_ascii_lowercase())
            .unwrap_or_default();
        let auto_id = unsafe { el.CurrentAutomationId() }
            .map(|b| b.to_string().to_ascii_lowercase())
            .unwrap_or_default();

        let looks_like_url_bar = auto_id.contains("urlbar")
            || auto_id.contains("address")
            || name.contains("address and search bar")
            || name.contains("enter address")
            || name.contains("address bar")
            || name.contains("search or enter website");

        if !looks_like_url_bar {
            continue;
        }

        if let Ok(pattern) = unsafe { el.GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId) } {
            if let Ok(val) = unsafe { pattern.CurrentValue() } {
                let url = val.to_string();
                if let Some(host) = extract_host_from_url(&url) {
                    return Some(host);
                }
            }
        }
    }
    None
}

#[cfg(windows)]
fn get_active_window_info(uia_client: Option<&IUIAutomation>) -> (isize, String, String, bool, String) {
    let hwnd = unsafe { GetForegroundWindow() };
    if hwnd.0.is_null() {
        return (0, String::new(), String::new(), false, String::new());
    }

    let mut title_buf = [0u16; 512];
    let len = unsafe { GetWindowTextW(hwnd, &mut title_buf) };
    let window_title = String::from_utf16_lossy(&title_buf[..len as usize]);

    let mut pid: u32 = 0;
    unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };

    let mut process_name = String::new();
    if pid > 0 {
        if let Ok(handle) = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) } {
            let mut img_buf = [0u16; 1024];
            let mut img_len = img_buf.len() as u32;
            if unsafe {
                QueryFullProcessImageNameW(handle, PROCESS_NAME_FORMAT(0), windows::core::PWSTR(img_buf.as_mut_ptr()), &mut img_len)
            }.is_ok() {
                let full_path = String::from_utf16_lossy(&img_buf[..img_len as usize]);
                if let Some(name) = full_path.split('\\').next_back() {
                    process_name = name.to_lowercase();
                }
            }
        }
    }

    let is_browser = process_name.contains("firefox")
        || process_name.contains("chrome")
        || process_name.contains("msedge")
        || process_name.contains("brave")
        || process_name.contains("opera");

    // Prefer the real URL host from the browser address bar when available
    let domain_hint = if is_browser {
        uia_client
            .and_then(|c| read_browser_url_host(c, hwnd))
            .unwrap_or_else(|| extract_domain_hint(&window_title, &process_name))
    } else {
        extract_domain_hint(&window_title, &process_name)
    };

    (hwnd.0 as isize, process_name, window_title, is_browser, domain_hint)
}

fn extract_domain_hint(title: &str, process: &str) -> String {
    let lower = title.to_lowercase();
    for token in lower.split(|c: char| !c.is_alphanumeric() && c != '.' && c != '-') {
        let trimmed = token.trim_matches(|c: char| c == '.' || c == '-');
        if let Some((host, tld)) = trimmed.rsplit_once('.') {
            if !host.is_empty()
                && tld.len() >= 2
                && tld.len() <= 12
                && tld.chars().all(|c| c.is_ascii_alphabetic())
                && !matches!(tld, "html" | "htm" | "php" | "asp" | "jsp" | "exe" | "pdf" | "txt")
            {
                return trimmed.to_string();
            }
        }
    }
    // Check known services in title
    for service in &[
        "github", "google", "amazon", "apple", "reddit", "twitter", "x.com",
        "microsoft", "netflix", "discord", "spotify", "slack", "gitlab",
        "facebook", "paypal", "dropbox", "linkedin", "notion", "figma",
        "chatgpt", "openai", "claude", "bitbucket", "jira", "atlassian",
        "zoom", "steam", "epic", "uber", "airbnb", "ebay", "instagram",
        "whatsapp", "telegram", "proton", "twitch", "youtube", "adobe",
    ] {
        if lower.contains(service) {
            return service.to_string();
        }
    }
    if !process.is_empty() {
        return process.replace(".exe", "");
    }
    "app".to_string()
}

#[cfg(windows)]
fn trigger_popup_at_cursor(
    app: &AppHandle,
    detector_state: &Arc<DetectorState>,
    uia_client: Option<&IUIAutomation>,
    should_focus: bool,
) -> Option<ActivePopupTarget> {
    let mut pt = POINT { x: 0, y: 0 };
    unsafe {
        let _ = GetCursorPos(&mut pt);
    }
    show_popup(app, detector_state, uia_client, pt.x, pt.y + 12, None, should_focus)
}

#[cfg(windows)]
fn trigger_popup_at_rect(
    app: &AppHandle,
    detector_state: &Arc<DetectorState>,
    uia_client: Option<&IUIAutomation>,
    rect: RECT,
    should_focus: bool,
) -> Option<ActivePopupTarget> {
    // If rect has zero or negative dimensions, fall back to cursor position
    if rect.right <= rect.left || rect.bottom <= rect.top {
        return trigger_popup_at_cursor(app, detector_state, uia_client, should_focus);
    }
    show_popup(app, detector_state, uia_client, rect.left, rect.bottom + 6, Some(rect), should_focus)
}

#[cfg(windows)]
fn clamp_to_monitor_work_area(
    x: i32,
    y: i32,
    anchor_rect: Option<RECT>,
    popup_w: i32,
    popup_h: i32,
) -> (i32, i32) {
    let anchor_pt = match anchor_rect {
        Some(r) => POINT {
            x: (r.left + r.right) / 2,
            y: (r.top + r.bottom) / 2,
        },
        None => POINT { x, y },
    };

    let monitor = unsafe { MonitorFromPoint(anchor_pt, MONITOR_DEFAULTTONEAREST) };
    let mut info = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };

    if !unsafe { GetMonitorInfoW(monitor, &mut info) }.as_bool() {
        return (x.max(8), y.max(8));
    }

    let work = info.rcWork;
    let margin = 8;

    let mut px = x;
    if px + popup_w > work.right - margin {
        px = work.right - margin - popup_w;
    }
    if px < work.left + margin {
        px = work.left + margin;
    }

    let mut py = y;
    // Flip above the input field if placing below would clip off the bottom of the screen
    if py + popup_h > work.bottom - margin {
        if let Some(r) = anchor_rect {
            let above_y = r.top - popup_h - 6;
            if above_y >= work.top + margin {
                py = above_y;
            } else {
                py = work.bottom - margin - popup_h;
            }
        } else {
            py = work.bottom - margin - popup_h;
        }
    }
    if py < work.top + margin {
        py = work.top + margin;
    }

    (px, py)
}

#[cfg(windows)]
fn show_popup(
    app: &AppHandle,
    detector_state: &Arc<DetectorState>,
    uia_client: Option<&IUIAutomation>,
    x: i32,
    y: i32,
    anchor_rect: Option<RECT>,
    should_focus: bool,
) -> Option<ActivePopupTarget> {
    let (hwnd, process_name, window_title, is_browser, domain_hint) =
        get_active_window_info(uia_client);

    // Ignore HuskBox's own windows
    if process_name.contains("huskbox") {
        return None;
    }

    // Respect user-configured autofill exclusions (domains / apps)
    if let Some(state) = app.try_state::<crate::commands::AppState>() {
        if state.vault.is_excluded(&process_name, &domain_hint) {
            return None;
        }
    }

    let context = AutofillContext {
        target_hwnd: hwnd,
        process_name,
        window_title: window_title.clone(),
        is_browser,
        domain_hint: domain_hint.clone(),
        timestamp_ms: std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64,
    };

    if let Ok(mut lock) = detector_state.current_context.lock() {
        *lock = Some(context.clone());
    }

    if let Some(popup) = app.get_webview_window("popup") {
        let scale = popup.scale_factor().unwrap_or(1.0);
        let (popup_w, popup_h) = popup
            .outer_size()
            .map(|s| (s.width as i32, s.height as i32))
            .unwrap_or(((360.0 * scale) as i32, (260.0 * scale) as i32));

        let (px, py) = clamp_to_monitor_work_area(x, y, anchor_rect, popup_w, popup_h);
        let _ = popup.set_decorations(false);
        let _ = popup.set_shadow(false);
        let _ = popup.set_position(PhysicalPosition::new(px, py));
        if let Some(state) = app.try_state::<crate::commands::AppState>() {
            let protected = state.settings.load().capture_protection;
            let _ = popup.set_content_protected(protected);
        }
        let _ = popup.show();
        if should_focus {
            let _ = popup.set_focus();
        }
        let _ = app.emit("autofill-context", context);
        return Some(ActivePopupTarget {
            hwnd,
            domain_hint,
            window_title,
            is_browser,
            opened_at: Instant::now(),
            opened_by_hotkey: should_focus,
            login_miss_count: 0,
        });
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_extract_domain_hint_ignores_non_domains() {
        assert_eq!(
            extract_domain_hint("Sign in to GitHub · github.com - Google Chrome", "chrome.exe"),
            "github.com"
        );
        assert_eq!(
            extract_domain_hint("Mr. Smith v2.1 - Sign in - Microsoft Edge", "msedge.exe"),
            "microsoft"
        );
        assert_eq!(
            extract_domain_hint("index.html - Visual Studio Code", "code.exe"),
            "code"
        );
    }
}
