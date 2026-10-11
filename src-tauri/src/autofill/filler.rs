// autofill/filler.rs — Inject credentials into target window via SendInput
// Uses Unicode keystrokes (KEYEVENTF_UNICODE) so browser DOM input events trigger correctly.

use std::thread::sleep;
use std::time::Duration;
use zeroize::Zeroize;

#[cfg(windows)]
use windows::Win32::Foundation::HWND;
#[cfg(windows)]
use windows::Win32::UI::Input::KeyboardAndMouse::{
    SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT,
    KEYEVENTF_KEYUP, KEYEVENTF_UNICODE, VIRTUAL_KEY, VK_TAB,
};
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::SetForegroundWindow;

#[cfg(windows)]
pub fn fill_credentials(
    target_hwnd: isize,
    username: Option<&str>,
    password: &str,
    fill_password_only: bool,
) -> Result<(), String> {
    if target_hwnd != 0 {
        unsafe {
            let hwnd = HWND(target_hwnd as *mut _);
            let _ = SetForegroundWindow(hwnd);
        }
        // Give the OS time to restore focus to the target window and active input field
        sleep(Duration::from_millis(120));
    }

    if !fill_password_only {
        if let Some(user) = username {
            if !user.is_empty() {
                send_text(user);
                sleep(Duration::from_millis(30));
                send_tab();
                sleep(Duration::from_millis(60));
            }
        }
    }

    // Send password
    let mut pw_copy = password.to_string();
    send_text(&pw_copy);
    pw_copy.zeroize();

    Ok(())
}

#[cfg(not(windows))]
pub fn fill_credentials(
    _target_hwnd: isize,
    _username: Option<&str>,
    _password: &str,
    _fill_password_only: bool,
) -> Result<(), String> {
    Err("Autofill is only supported on Windows".into())
}

#[cfg(windows)]
fn send_text(text: &str) {
    for ch in text.encode_utf16() {
        let inputs = [
            INPUT {
                r#type: INPUT_KEYBOARD,
                Anonymous: INPUT_0 {
                    ki: KEYBDINPUT {
                        wVk: VIRTUAL_KEY(0),
                        wScan: ch,
                        dwFlags: KEYEVENTF_UNICODE,
                        time: 0,
                        dwExtraInfo: 0,
                    },
                },
            },
            INPUT {
                r#type: INPUT_KEYBOARD,
                Anonymous: INPUT_0 {
                    ki: KEYBDINPUT {
                        wVk: VIRTUAL_KEY(0),
                        wScan: ch,
                        dwFlags: KEYEVENTF_UNICODE | KEYEVENTF_KEYUP,
                        time: 0,
                        dwExtraInfo: 0,
                    },
                },
            },
        ];
        unsafe {
            SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
        }
        sleep(Duration::from_millis(8));
    }
}

#[cfg(windows)]
fn send_tab() {
    let inputs = [
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: VK_TAB,
                    wScan: 0,
                    dwFlags: windows::Win32::UI::Input::KeyboardAndMouse::KEYBD_EVENT_FLAGS(0),
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        },
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: VK_TAB,
                    wScan: 0,
                    dwFlags: KEYEVENTF_KEYUP,
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        },
    ];
    unsafe {
        SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }
}
