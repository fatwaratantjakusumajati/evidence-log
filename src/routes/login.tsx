import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Eye, EyeOff, Loader2, Lock, User } from "lucide-react";
import { toast } from "sonner";
import { login, isAuthenticated } from "@/lib/auth";
import warehouseVideo from "@/assets/warehouse-bg.mp4";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [{ title: "Login - Arsip Bukti Kejadian" }],
  }),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (isAuthenticated()) {
      navigate({ to: "/dashboard" });
    }
  }, [navigate]);
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      toast.warning("Username dan password wajib diisi");
      return;
    }
    setIsLoading(true);
    try {
      await login(username.trim(), password);
      toast.success("Login berhasil");
      navigate({ to: "/dashboard" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal login");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      {/* Background Video */}
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10">
        <video
          src={warehouseVideo}
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          disableRemotePlayback
          disablePictureInPicture
          className="h-full w-full object-cover filter-[brightness(0.55)_contrast(1.1)_saturate(0.85)]"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/50 to-black/80" />
        <div className="absolute inset-0 backdrop-blur-[2px]" />
      </div>

      {/* Login Card */}
      <div className="relative w-full max-w-sm rounded-2xl border border-white/15 bg-[#13130e]/85 p-8 text-slate-100 shadow-2xl backdrop-blur-xl">
        <div className="mb-4 flex items-center justify-center gap-2">
          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-300">
            Warehouse Intelligence · Akses Sistem
          </span>
        </div>
        <div className="flex flex-col items-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-indigo-400/30 bg-indigo-500/15 text-indigo-300 shadow-inner">
            <User className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold text-white font-space">Masuk ke Control Room</h1>
          <p className="mt-1 text-xs text-slate-400">
            Pantau aktivitas kendaraan, PO, & kamera secara real-time
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
          {/* Username Field */}
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3 transition-colors focus-within:border-indigo-400/60 focus-within:bg-white/10">
            <User className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              type="text"
              placeholder="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
              disabled={isLoading}
              autoComplete="username"
            />
          </div>

          {/* Password Field */}
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3 transition-colors focus-within:border-indigo-400/60 focus-within:bg-white/10">
            <Lock className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              type={showPassword ? "text" : "password"}
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
              disabled={isLoading}
              autoComplete="current-password"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="shrink-0 text-slate-400 hover:text-white transition-colors"
              tabIndex={-1}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isLoading}
            className="mt-2 flex items-center justify-center gap-2 rounded-xl bg-[#4338ca] py-3 text-sm font-semibold font-space text-white shadow-lg shadow-indigo-950/50 transition-all hover:bg-[#3730a3] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Memproses...
              </>
            ) : (
              "Masuk"
            )}
          </button>
        </form>
      </div>
    </main>
  );
}
