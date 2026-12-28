// autofill/detector.rs — Detect active window, browser forms, and global autofill hotkeys.

use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition};

#[cfg(windows)]
use windows::Win32::Foundation::{HWND, POINT, RECT};
#[cfg(windows)]
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED,
};
#[cfg(windows)]
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_FORMAT, PROCESS_QUERY_LIMITED_INFORMATION,
};
#[cfg(windows)]
use windows::Win32::UI::Accessibility::{CUIAutomation, IUIAutomation, IUIAutomationElement};
#[cfg(windows)]
use windows::Win32::UI::Input::KeyboardAndMouse::{
    RegisterHotKey, MOD_ALT, MOD_CONTROL, MOD_SHIFT, MOD_NOREPEAT,
};
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::{
    GetCursorPos, GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId, PeekMessageW,
    MSG, PM_NOREMOVE, PM_REMOVE, WM_HOTKEY,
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

    loop {
        // 1. Process Hotkey messages
        unsafe {
            while PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE).as_bool() {
                if msg.message == WM_HOTKEY {
                    tracing::info!("Autofill hotkey triggered");
                    trigger_popup_at_cursor(&app, &detector_state, true);
                }
            }
        }

        // 2. Poll focused element if UIA is available
        if let Some(ref uia_client) = uia {
            let (hwnd, process_name, window_title, is_browser, _) = get_active_window_info();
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

                                trigger_popup_at_rect(&app, &detector_state, rect, false);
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
fn get_active_window_info() -> (isize, String, String, bool, String) {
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

    // Extract domain hint from window title (e.g. "GitHub: Let's build from here - Mozilla Firefox")
    let domain_hint = extract_domain_hint(&window_title, &process_name);

    (hwnd.0 as isize, process_name, window_title, is_browser, domain_hint)
}

fn extract_domain_hint(title: &str, process: &str) -> String {
    let lower = title.to_lowercase();
    for token in lower.split(|c: char| !c.is_alphanumeric() && c != '.') {
        if token.contains('.') && token.len() >= 4 && !token.ends_with('.') {
            return token.to_string();
        }
    }
    // Check known services in title
    for service in &[
        "github", "google", "amazon", "apple", "reddit", "twitter", "x.com",
        "microsoft", "netflix", "discord", "spotify", "slack", "gitlab",
        "facebook", "paypal", "dropbox", "linkedin", "notion", "figma",
        "chatgpt", "openai", "claude", "bitbucket", "jira", "atlassian",
        "zoom", "steam", "epic", "uber", "airbnb", "ebay"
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
fn trigger_popup_at_cursor(app: &AppHandle, detector_state: &Arc<DetectorState>, should_focus: bool) {
    let mut pt = POINT { x: 0, y: 0 };
    unsafe {
        let _ = GetCursorPos(&mut pt);
    }
    show_popup(app, detector_state, pt.x, pt.y + 12, should_focus);
}

#[cfg(windows)]
fn trigger_popup_at_rect(app: &AppHandle, detector_state: &Arc<DetectorState>, rect: RECT, should_focus: bool) {
    // If rect has zero or negative dimensions, fall back to cursor position
    if rect.right <= rect.left || rect.bottom <= rect.top {
        trigger_popup_at_cursor(app, detector_state, should_focus);
        return;
    }
    let x = rect.left;
    let y = rect.bottom + 6;
    show_popup(app, detector_state, x, y, should_focus);
}

#[cfg(windows)]
fn show_popup(app: &AppHandle, detector_state: &Arc<DetectorState>, x: i32, y: i32, should_focus: bool) {
    let (hwnd, process_name, window_title, is_browser, domain_hint) = get_active_window_info();

    // Ignore HuskBox's own windows
    if process_name.contains("huskbox") {
        return;
    }

    // Respect user-configured autofill exclusions (domains / apps)
    if let Some(state) = app.try_state::<crate::commands::AppState>() {
        if state.vault.is_excluded(&process_name, &domain_hint) {
            return;
        }
    }

    let context = AutofillContext {
        target_hwnd: hwnd,
        process_name,
        window_title,
        is_browser,
        domain_hint,
        timestamp_ms: std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64,
    };

    if let Ok(mut lock) = detector_state.current_context.lock() {
        *lock = Some(context.clone());
    }

    if let Some(popup) = app.get_webview_window("popup") {
        // Clamp coordinates within screen bounds
        let px = x.max(10);
        let py = y.max(10);
        let _ = popup.set_decorations(false);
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
    }
}
