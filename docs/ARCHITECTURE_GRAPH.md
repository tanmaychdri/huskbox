# HuskBox (Kunji) — System Architecture & Dependency Graph

A structural visualization and relationship graph of the **HuskBox** offline password manager codebase (`.`).

---

## 1. High-Level Architecture Overview

HuskBox is divided into an isolated **Rust backend** (running inside Tauri 2.0 with strict zero-network CSP) and a **React 19 + TypeScript frontend** with two distinct window viewports (`main` and `popup`).

```mermaid
flowchart TB
    subgraph Host["Windows 10 / 11 Desktop"]
        direction TB
        subgraph Frontend["React 19 + Vite Frontend"]
            MainWin["Main Window (320x520 / 840x580)<br/>src/App.tsx"]
            PopupWin["Autofill Popup (350x280)<br/>src/popup/PopupApp.tsx"]
            ZStore["Zustand State Store<br/>src/stores/app.tsx"]
            FaceEng["Face ID Client Engine<br/>src/lib/faceId.ts"]
            TauriIPC["Tauri IPC Client<br/>src/lib/tauri.ts"]
        end

        subgraph Backend["Tauri 2.0 Rust Core"]
            Lib["App Runtime Coordinator<br/>src-tauri/src/lib.rs"]
            Commands["Tauri Command Dispatcher<br/>src-tauri/src/commands/mod.rs"]
            
            subgraph Crypto["Cryptographic Subsystem"]
                Argon["Argon2id Key Derivation<br/>src-tauri/src/crypto/kdf.rs"]
                Cipher["ChaCha20-Poly1305 AEAD<br/>src-tauri/src/crypto/cipher.rs"]
                Wrap["HKDF & Keywrap Engine<br/>src-tauri/src/crypto/keywrap.rs"]
            end

            subgraph Storage["Encrypted Storage Layer"]
                VaultStorage["Atomic JSON Vault<br/>src-tauri/src/vault/storage.rs"]
                KeysFile["Encrypted Keys File<br/>%APPDATA%/keys.json"]
                VaultFile["Encrypted Vault File<br/>%APPDATA%/vault.enc"]
            end

            subgraph AutofillEng["Autofill & Detection Engine"]
                Detector["Windows UI Automation<br/>src-tauri/src/autofill/detector.rs"]
                Filler["Win32 SendInput Keystroke Engine<br/>src-tauri/src/autofill/filler.rs"]
                Hotkeys["Global Hotkeys Listener<br/>src-tauri/src/autofill/mod.rs"]
            end
        end
    end

    MainWin --> ZStore
    PopupWin --> ZStore
    MainWin --> FaceEng
    PopupWin --> FaceEng
    ZStore --> TauriIPC
    FaceEng --> TauriIPC

    TauriIPC ==>|IPC Commands| Commands
    Commands --> Lib
    Commands --> Crypto
    Commands --> Storage
    Commands --> AutofillEng

    Detector -.->|Spawns / Updates| PopupWin
    Filler -.->|Injects Keystrokes| Host
```

---

## 2. Frontend Component & Page Hierarchy

The user interface is powered by React 19 with Tailwind CSS, Lucide icons, and Framer Motion.

```mermaid
graph TD
    Root["src/main.tsx"] --> App["src/App.tsx"]
    RootPop["src/popup/main.tsx"] --> PopApp["src/popup/PopupApp.tsx"]

    App --> AppRouter{"Vault Locked / Initialized?"}
    AppRouter -->|Uninitialized| Onboarding["src/pages/OnboardingPage.tsx"]
    AppRouter -->|Locked| Unlock["src/pages/UnlockPage.tsx"]
    AppRouter -->|Unlocked| Vault["src/pages/VaultPage.tsx"]

    Unlock --> FaceModal["FaceScannerModal.tsx"]
    Vault --> FaceModal
    PopApp --> FaceModal

    Vault --> TitleBar["components/TitleBar.tsx"]
    Vault --> Toast["components/Toast.tsx"]
    Vault --> EntryEditor["components/EntryEditor.tsx"]
    Vault --> Generator["components/GeneratorModal.tsx"]
    Vault --> CmdPalette["components/CommandPalette.tsx"]
    Vault --> Avatar["components/LetterAvatar.tsx"]

    PopApp --> PopAvatar["components/LetterAvatar.tsx"]
    PopApp --> PopEditor["components/EntryEditor.tsx"]
    PopApp --> PopGen["components/GeneratorModal.tsx"]

    EntryEditor --> Presets["src/lib/presets.ts"]
```

---

## 3. Cryptographic Key Hierarchy & Biometric Wrapping

All secrets are zeroized in RAM via `zeroize`. Secrets never cross into the frontend React memory space unless explicitly viewed.

```mermaid
flowchart TD
    subgraph MasterAuth["Master Credentials"]
        MP["Master Password (User String)"]
        PIN["Quick PIN (4-8 digits)"]
        FaceToken["Face ID Token (256-bit Hex)"]
    end

    subgraph Derivation["Key Derivation"]
        Argon2["Argon2id (64MB RAM, t=3, p=1)<br/>src-tauri/src/crypto/kdf.rs"]
        PinKDF["PBKDF2-HMAC-SHA256 (100k iters)<br/>src-tauri/src/crypto/keywrap.rs"]
        HKDF["HKDF-SHA256 Extract+Expand<br/>src-tauri/src/crypto/keywrap.rs"]
    end

    subgraph WrappingKeys["Wrapping Keys (In-Memory Only)"]
        MPK["Master Password Wrapping Key (256-bit)"]
        PINK["PIN Wrapping Key (256-bit)"]
        FACEK["Face ID Wrapping Key (256-bit)"]
    end

    subgraph MasterVaultKey["Target Protected Key"]
        MVK["Master Vault Key (256-bit Random CSPRNG)<br/>Zeroized on lock"]
    end

    subgraph DiskPayloads["Stored on Disk in keys.json"]
        EncMVK_MP["wrapped_vault_key (ChaCha20)"]
        EncMVK_PIN["pin_wrapped_vault_key (ChaCha20)"]
        EncMVK_FACE["face_wrapped_vault_key (ChaCha20)"]
    end

    subgraph VaultData["Encrypted Vault Payload"]
        ENCVAULT["vault.enc (ChaCha20-Poly1305 Ciphertext)"]
    end

    MP --> Argon2 --> MPK
    PIN --> PinKDF --> PINK
    FaceToken --> HKDF --> FACEK

    MPK -->|Encrypts / Decrypts| EncMVK_MP
    PINK -->|Encrypts / Decrypts| EncMVK_PIN
    FACEK -->|Encrypts / Decrypts| EncMVK_FACE

    EncMVK_MP -.->|Yields| MVK
    EncMVK_PIN -.->|Yields| MVK
    EncMVK_FACE -.->|Yields| MVK

    MVK ==>|Decrypts / Encrypts| ENCVAULT
```

---

## 4. Autofill & System Detection Pipeline

```mermaid
sequenceDiagram
    autonumber
    participant Win as Windows Desktop / Active Window
    participant Det as detector.rs (UI Automation)
    participant Core as commands/mod.rs (Rust Backend)
    participant Pop as popup/PopupApp.tsx (Tauri Webview)
    participant Fill as filler.rs (SendInput API)

    Win->>Det: User focuses browser or login input field
    Det->>Det: Inspect element using Windows UI Automation
    Det->>Core: Login form detected (domain / app title matched)
    Core->>Pop: Show non-intrusive floating popup window near field
    Pop-->>Pop: Display matched credentials or Face ID / PIN prompt
    User->>Pop: Clicks credential or scans face
    Pop->>Core: Request credential autofill(entry_id)
    Core->>Win: Bring target window to foreground (SetForegroundWindow)
    Core->>Fill: Dispatch FillPayload(username, password)
    Fill->>Win: SendInput(KEYEVENTF_UNICODE) tab/keystrokes
    Fill->>Core: Clear sensitive fields with zeroize
    Core->>Pop: Hide popup window
```

---

## 5. File & Module Mapping Matrix

| Subsystem | Source Path | Primary Role |
| :--- | :--- | :--- |
| **Rust Entry** | [`src-tauri/src/main.rs`](file:///c:/Users/Tanmay/Code/Projects/husk-box/src-tauri/src/main.rs) | Application bootstrapper |
| **Tauri Core** | [`src-tauri/src/lib.rs`](file:///c:/Users/Tanmay/Code/Projects/husk-box/src-tauri/src/lib.rs) | Tauri runtime setup, plugin registration, command dispatch |
| **Commands** | [`src-tauri/src/commands/mod.rs`](file:///c:/Users/Tanmay/Code/Projects/husk-box/src-tauri/src/commands/mod.rs) | IPC command endpoints for vault, auth, PIN, Face ID, autofill |
| **Crypto AEAD** | [`src-tauri/src/crypto/cipher.rs`](file:///c:/Users/Tanmay/Code/Projects/husk-box/src-tauri/src/crypto/cipher.rs) | ChaCha20-Poly1305 authenticated symmetric encryption |
| **Crypto KDF** | [`src-tauri/src/crypto/kdf.rs`](file:///c:/Users/Tanmay/Code/Projects/husk-box/src-tauri/src/crypto/kdf.rs) | Argon2id key derivation with salt management |
| **Crypto Keywrap** | [`src-tauri/src/crypto/keywrap.rs`](file:///c:/Users/Tanmay/Code/Projects/husk-box/src-tauri/src/crypto/keywrap.rs) | PIN PBKDF2 and Face ID HKDF key wrapping & unwrapping |
| **Vault Model** | [`src-tauri/src/vault/mod.rs`](file:///c:/Users/Tanmay/Code/Projects/husk-box/src-tauri/src/vault/mod.rs) | In-memory vault model, entries, folders, search filtering |
| **Vault Storage** | [`src-tauri/src/vault/storage.rs`](file:///c:/Users/Tanmay/Code/Projects/husk-box/src-tauri/src/vault/storage.rs) | Atomic file I/O for `vault.enc` and `keys.json` |
| **Autofill Detector** | [`src-tauri/src/autofill/detector.rs`](file:///c:/Users/Tanmay/Code/Projects/husk-box/src-tauri/src/autofill/detector.rs) | UI Automation thread monitoring focus & web inputs |
| **Autofill Filler** | [`src-tauri/src/autofill/filler.rs`](file:///c:/Users/Tanmay/Code/Projects/husk-box/src-tauri/src/autofill/filler.rs) | Win32 `SendInput` keystroke synthesizer |
| **Autofill Hotkeys** | [`src-tauri/src/autofill/mod.rs`](file:///c:/Users/Tanmay/Code/Projects/husk-box/src-tauri/src/autofill/mod.rs) | Global hotkeys (`Ctrl+\` and `Ctrl+Shift+\`) |
| **Frontend IPC** | [`src/lib/tauri.ts`](file:///c:/Users/Tanmay/Code/Projects/husk-box/src/lib/tauri.ts) | Strongly typed TypeScript wrappers around Tauri invoke calls |
| **Biometrics Engine** | [`src/lib/faceId.ts`](file:///c:/Users/Tanmay/Code/Projects/husk-box/src/lib/faceId.ts) | Client-side facial geometry detection, normalizer, Cosine similarity |
| **Biometrics UI** | [`src/components/FaceScannerModal.tsx`](file:///c:/Users/Tanmay/Code/Projects/husk-box/src/components/FaceScannerModal.tsx) | Circular HUD scanner, camera switcher, privacy shutter alert |
| **Preset Directory** | [`src/lib/presets.ts`](file:///c:/Users/Tanmay/Code/Projects/husk-box/src/lib/presets.ts) | 20+ major service presets (Google, Microsoft, GitHub, etc.) |
| **State Store** | [`src/stores/app.tsx`](file:///c:/Users/Tanmay/Code/Projects/husk-box/src/stores/app.tsx) | Zustand application state, auto-lock timer, vault cache |
| **Vault View** | [`src/pages/VaultPage.tsx`](file:///c:/Users/Tanmay/Code/Projects/husk-box/src/pages/VaultPage.tsx) | Primary password manager dashboard, categories, settings |
| **Autofill View** | [`src/popup/PopupApp.tsx`](file:///c:/Users/Tanmay/Code/Projects/husk-box/src/popup/PopupApp.tsx) | Floating desktop popup for instant 1-click credential insertion |
