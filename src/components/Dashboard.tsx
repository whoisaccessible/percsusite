import React, { useState, useEffect } from 'react';
import { User, Zap, Key, ShieldCheck, AlertCircle, Clock, CheckCircle2 } from 'lucide-react';

// --- CONFIGURATION ---
const CONFIG = {
  API_URL: "/api", // Point to our local API routes
  API_SECRET: "percocetmeow123"     // Should only be used server-side in a real production app
};

interface AccountInfo {
  status: 'paid' | 'free';
  key?: string;
  duration?: '7d' | '30d' | 'lifetime';
  expiresAt?: string | null;
  linkedAt?: string | null;
}

export default function PercocetDashboard({ discordId, username }: { discordId: string; username: string }) {
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [keyInput, setKeyInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState({ text: "", type: "idle" as "idle" | "success" | "error" });
  const [timeLeft, setTimeLeft] = useState("");

  // 1. Fetch account status on load
  const fetchStatus = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${CONFIG.API_URL}/user-status/${discordId}`);
      const data = await res.json();
      setAccount(data);
    } catch (err) {
      setStatusMsg({ text: "Failed to connect to Panel API", type: "error" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, [discordId]);

  // 2. Live Countdown logic
  useEffect(() => {
    if (!account?.expiresAt) {
      setTimeLeft("");
      return;
    }
    const timer = setInterval(() => {
      const diff = new Date(account.expiresAt!).getTime() - Date.now();
      if (diff <= 0) {
        setTimeLeft("EXPIRED");
        clearInterval(timer);
        return;
      }
      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const secs = Math.floor((diff % (1000 * 60)) / 1000);
      setTimeLeft(`${days}d ${hours}h ${mins}m ${secs}s`);
    }, 1000);
    return () => clearInterval(timer);
  }, [account?.expiresAt]);

  // 3. Redeem logic
  const handleRedeem = async () => {
    if (!keyInput.trim()) return;
    setStatusMsg({ text: "Verifying key...", type: "idle" });

    try {
      // Step A: Check if key is even valid
      const checkRes = await fetch(`${CONFIG.API_URL}/key/${keyInput.trim().toUpperCase()}`);
      const checkData = await checkRes.json();

      if (checkRes.status === 404) {
        setStatusMsg({ text: "Invalid license key", type: "error" });
        return;
      }

      if (checkData.used) {
        setStatusMsg({ text: "This key has already been redeemed", type: "error" });
        return;
      }

      // Step B: Link it
      const linkRes = await fetch(`${CONFIG.API_URL}/link`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Secret': CONFIG.API_SECRET
        },
        body: JSON.stringify({ discordId, key: keyInput.trim().toUpperCase() })
      });

      if (linkRes.ok) {
        setStatusMsg({ text: "Key redeemed successfully!", type: "success" });
        setKeyInput("");
        fetchStatus(); // Refresh account data
      } else {
        setStatusMsg({ text: "Linking failed. Contact support.", type: "error" });
      }

    } catch (err) {
      setStatusMsg({ text: "Connection error", type: "error" });
    }
  };

  if (loading) return <div className="p-loader">Loading Account...</div>;

  return (
    <div className="perc-dash-container">
      <div className="perc-dash-glass">

        {/* Header */}
        <div className="dash-header">
          <div className="user-profile">
            <div className="user-avatar"><User size={20} /></div>
            <div className="user-meta">
              <span className="user-name">{username}</span>
              <span className="user-id">Discord ID: {discordId}</span>
            </div>
          </div>
          <div className={`plan-badge ${account?.status === 'paid' ? 'paid' : 'free'}`}>
            {account?.status === 'paid' ? <Zap size={12} /> : null}
            {account?.status === 'paid' ? 'PRO MEMBER' : 'FREE USER'}
          </div>
        </div>

        {/* Status Card */}
        <div className="dash-content">
          {account?.status === 'paid' ? (
            <div className="status-card active">
              <div className="card-row">
                <ShieldCheck className="icon-glow" size={18} />
                <div className="card-info">
                  <label>Current License</label>
                  <span className="key-display">{account.key}</span>
                </div>
              </div>
              <div className="card-row">
                <Clock size={18} />
                <div className="card-info">
                  <label>Time Remaining</label>
                  <span className="timer-display">{timeLeft || 'Lifetime'}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="status-card empty">
              <AlertCircle size={24} />
              <div className="empty-text">
                <h3>No Active License</h3>
                <p>Redeem a key below to unlock premium executor features.</p>
              </div>
            </div>
          )}

          {/* Redeem Section */}
          <div className="redeem-box">
            <div className="input-group">
              <Key size={16} />
              <input
                type="text"
                placeholder="PERC-XXXX-XXXX-XXXX"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
              />
            </div>
            <button className="redeem-btn" onClick={handleRedeem} disabled={!keyInput}>
              REDEEM KEY
            </button>
          </div>

          {statusMsg.text && (
            <div className={`status-banner ${statusMsg.type}`}>
              {statusMsg.type === 'success' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
              {statusMsg.text}
            </div>
          )}
        </div>

      </div>

      <style>{`
        .perc-dash-container {
          font-family: 'Inter', sans-serif;
          color: #fff;
          display: flex;
          justify-content: center;
          align-items: center;
          padding: 20px;
        }
        .perc-dash-glass {
          width: 100%;
          max-width: 450px;
          background: rgba(12, 12, 14, 0.8);
          backdrop-filter: blur(20px);
          border: 1px solid rgba(168, 85, 247, 0.2);
          border-radius: 24px;
          overflow: hidden;
          box-shadow: 0 20px 50px rgba(0,0,0,0.5);
        }
        .dash-header {
          padding: 24px;
          background: rgba(168, 85, 247, 0.05);
          border-bottom: 1px solid rgba(168, 85, 247, 0.1);
          display: flex;
          justify-content: space-between;
          align-items: center;
        }
        .user-profile { display: flex; gap: 12px; align-items: center; }
        .user-avatar { width: 40px; height: 40px; background: rgba(168, 85, 247, 0.2); border-radius: 12px; display: flex; align-items: center; justify-content: center; color: #A855F7; }
        .user-name { display: block; font-weight: 800; font-size: 15px; }
        .user-id { display: block; font-size: 10px; color: rgba(255,255,255,0.4); margin-top: 2px; }
        .plan-badge { padding: 4px 10px; border-radius: 20px; font-size: 9px; font-weight: 900; letter-spacing: 0.05em; display: flex; align-items: center; gap: 4px; }
        .plan-badge.free { background: rgba(255,255,255,0.05); color: rgba(255,255,255,0.4); }
        .plan-badge.paid { background: rgba(168, 85, 247, 0.2); color: #A855F7; border: 1px solid rgba(168, 85, 247, 0.3); }
        .dash-content { padding: 24px; display: flex; flexDirection: column; gap: 20px; }
        .status-card { padding: 20px; border-radius: 16px; display: flex; flexDirection: column; gap: 16px; border: 1px solid rgba(255,255,255,0.05); }
        .status-card.active { background: linear-gradient(135deg, rgba(168, 85, 247, 0.1) 0%, transparent 100%); border-color: rgba(168, 85, 247, 0.2); }
        .status-card.empty { text-align: center; color: rgba(255,255,255,0.3); padding: 40px 20px; }
        .empty-text h3 { color: #fff; margin: 10px 0 5px 0; font-size: 14px; }
        .empty-text p { font-size: 11px; }
        .card-row { display: flex; gap: 14px; align-items: center; }
        .card-info label { display: block; font-size: 9px; color: rgba(255,255,255,0.4); text-transform: uppercase; margin-bottom: 2px; }
        .key-display { font-family: 'JetBrains Mono', monospace; font-size: 13px; color: #A855F7; letter-spacing: 1px; }
        .timer-display { font-weight: 800; font-size: 13px; }
        .redeem-box { display: flex; flex-direction: column; gap: 10px; }
        .input-group { background: rgba(0,0,0,0.3); border: 1px solid rgba(255,255,255,0.05); border-radius: 12px; padding: 12px; display: flex; gap: 12px; align-items: center; }
        .input-group input { background: transparent; border: none; color: #fff; outline: none; font-size: 12px; width: 100%; font-family: 'JetBrains Mono', monospace; }
        .redeem-btn { background: #A855F7; color: #fff; border: none; border-radius: 12px; padding: 14px; font-size: 11px; font-weight: 900; letter-spacing: 0.1em; cursor: pointer; transition: all 0.2s; }
        .redeem-btn:hover:not(:disabled) { background: #9333EA; transform: translateY(-2px); }
        .redeem-btn:disabled { opacity: 0.3; cursor: not-allowed; }
        .status-banner { padding: 12px; border-radius: 10px; font-size: 11px; display: flex; gap: 8px; align-items: center; }
        .status-banner.success { background: rgba(34, 197, 94, 0.1); color: #22c55e; border: 1px solid rgba(34, 197, 94, 0.2); }
        .status-banner.error { background: rgba(239, 68, 68, 0.1); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.2); }
      `}</style>
    </div>
  );
}
