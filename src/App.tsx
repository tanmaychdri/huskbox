import { useEffect } from "react";
import { Routes, Route, Navigate, useNavigate } from "react-router-dom";
import { vaultExists, authCheckHelloAvailable } from "@/lib/tauri";
import { useVaultStore } from "@/stores/vault";
import { TitleBar } from "@/components/TitleBar";
import { ToastProvider } from "@/components/Toast";
import { OnboardingPage } from "@/pages/OnboardingPage";
import { UnlockPage } from "@/pages/UnlockPage";
import { VaultPage } from "@/pages/VaultPage";

export default function App() {
  const { status, setStatus, setHelloAvailable } = useVaultStore();
  const navigate = useNavigate();

  useEffect(() => {
    async function init() {
      try {
        const exists = await vaultExists();
        const hello = await authCheckHelloAvailable();
        setHelloAvailable(hello);

        if (!exists) {
          setStatus("no-vault");
          navigate("/onboarding");
        } else {
          setStatus("locked");
          navigate("/unlock");
        }
      } catch (e) {
        console.error("Init error:", e);
        setStatus("locked");
        navigate("/unlock");
      }
    }

    if (status === "unknown") {
      init();
    }
  }, [status, navigate, setStatus, setHelloAvailable]);

  return (
    <ToastProvider>
      <div
        className="flex flex-col w-full h-full"
        style={{ background: "transparent" }}
      >
        <TitleBar />
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden" style={{ background: "var(--bg)" }}>
          <Routes>
            <Route path="/onboarding" element={<OnboardingPage />} />
            <Route path="/unlock" element={<UnlockPage />} />
            <Route path="/vault/*" element={<VaultPage />} />
            <Route path="*" element={<Navigate to="/unlock" replace />} />
          </Routes>
        </div>
      </div>
    </ToastProvider>
  );
}
