"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import useVoiceCounter from "../../hooks/useVoiceCounter";

const ONE_LAKH = 100000;

const MILESTONES = [
  { value: 0, color: "#2563eb", name: "Blue" },
  { value: 1000, color: "#dc2626", name: "Red" },
  { value: 10000, color: "#db2777", name: "Pink" },
  { value: 20000, color: "#ea580c", name: "Orange" },
  { value: 30000, color: "#800000", name: "Maroon" },
  { value: 40000, color: "#2563eb", name: "Blue" },
  { value: 50000, color: "#dc2626", name: "Red" },
  { value: 60000, color: "#ca8a04", name: "Yellow" },
  { value: 70000, color: "#ea580c", name: "Orange" },
  { value: 80000, color: "#800000", name: "Maroon" },
  { value: 90000, color: "#db2777", name: "Pink" },
  { value: ONE_LAKH, color: "#16a34a", name: "Green (1 Lakh)" },
];

function getHindiDisplayName(matchedWord) {
  const word = (matchedWord || "").toLocaleLowerCase().trim();

  if (word === "ram" || word === "राम") {
    return "राम";
  }

  if (
    word === "radha" ||
    word === "राधा" ||
    word === "radhe" ||
    word === "राधे"
  ) {
    return "राधा";
  }

  if (word === "shree harivansh" || word === "श्री हरिवंश") {
    return "श्री हरिवंश";
  }

  return "राधा";
}

function getMilestoneProgress(count) {
  const value = Math.max(0, Number(count || 0));

  let currentIndex = 0;
  for (let i = 0; i < MILESTONES.length; i++) {
    if (value >= MILESTONES[i].value) {
      currentIndex = i;
    } else {
      break;
    }
  }

  const current = MILESTONES[currentIndex];
  const next = MILESTONES[currentIndex + 1] || null;

  const nextTierPercent = next
    ? Math.min(
        100,
        ((value - current.value) / (next.value - current.value)) * 100
      )
    : 100;

  const overallPercent = Math.min(100, (value / ONE_LAKH) * 100);

  return {
    current,
    next,
    nextTierPercent,
    remainingToNext: next ? next.value - value : 0,
    overallPercent,
    remainingToLakh: Math.max(0, ONE_LAKH - value),
    isOneLakhReached: value >= ONE_LAKH,
  };
}

export default function DashboardPage() {
  const router = useRouter();

  const [user, setUser] = useState(null);
  const [savedCount, setSavedCount] = useState(0);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [showDetails, setShowDetails] = useState(false);

  const {
    supported,
  isListening,
  isSpeaking,
  pendingCount = 0,
  liveTranscript,
  lastMatchedWord,
  lastSpokenWord,
  voiceMessage,
  voiceWarning,
  startListening,
  stopListening,
  } = useVoiceCounter({
    targetWords: [
      "ram",
      "राम",
      "radha",
      "राधा",
      "राधे",
      "Radhe",
      "shree harivansh",
      "श्री हरिवंश",
    ],
    language: "hi-IN",
    onCountIncrease: (amount) => {
      setCount((previous) => Number(previous || 0) + amount);
      setMessage("");
    },
  });

  useEffect(() => {
    const storedUser = localStorage.getItem("user");

    if (!storedUser) {
      router.push("/login");
      return;
    }

    try {
      const parsedUser = JSON.parse(storedUser);
      setUser(parsedUser);
      loadCount(parsedUser.userId);
    } catch {
      localStorage.removeItem("user");
      router.push("/login");
    }
  }, [router]);

  async function loadCount(userId) {
    try {
      const response = await fetch(`/api/count?userId=${userId}`);
      const data = await response.json();

      if (data.success) {
        const currentCount = Number(data.count);
        setCount(currentCount);
        setSavedCount(currentCount);
      }
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  }

  function increaseCount() {
    setCount((previous) => Number(previous || 0) + 1);
    setMessage("");
  }

  function handleCountInput(e) {
    const value = e.target.value;

    if (value === "") {
      setCount("");
      return;
    }

    const number = Number(value);

    if (number >= 0) {
      setCount(number);
    }

    setMessage("");
  }

  async function saveCount() {
    if (!user) return;

    const finalCount = Number(count);

    if (count === "" || !Number.isInteger(finalCount) || finalCount < 0) {
      setMessage("Please enter a valid count.");
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      const response = await fetch("/api/count", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId: user.userId,
          count: finalCount,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setMessage(data.message || "Unable to save count");
        return;
      }

      setSavedCount(Number(data.data.count));
      setMessage("Count saved successfully.");
    } catch (error) {
      console.error(error);
      setMessage("Something went wrong.");
    } finally {
      setSaving(false);
    }
  }

  function resetChanges() {
    setCount(savedCount);
    setMessage("");
  }

  const numericCount = Number(count || 0);
  const liveCount = numericCount + Number(pendingCount || 0);
  const hasChanges = numericCount !== Number(savedCount);
  const displayName = getHindiDisplayName(lastMatchedWord);
  const progress = getMilestoneProgress(numericCount);
  const isOneLakhReached = progress.isOneLakhReached;

  if (loading) {
    return <main className="loading-page">Loading dashboard...</main>;
  }

  return (
    <main className="dashboard">
      <section className="content">
        <div className="welcome">
          <span>DASHBOARD</span>
          <h1>Welcome, {user?.name}</h1>
          <p>Update your count locally and save it when you're ready.</p>
        </div>

        <div className="counter-layout">
          {/* COUNTER CARD */}
          <div
  className={`counter-card ${
    showDetails && isOneLakhReached ? "counter-card-lakh" : ""
  }`}
  onClick={increaseCount}
>
  {/* Eye Toggle Button */}
  <button
    type="button"
    className="eye-toggle"
    onClick={(e) => {
      e.stopPropagation();
      setShowDetails((prev) => !prev);
    }}
    aria-label={showDetails ? "Hide count details" : "Show count details"}
    title={showDetails ? "Hide details" : "Show details"}
  >
    {showDetails ? (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
        <line x1="1" y1="1" x2="23" y2="23" />
      </svg>
    ) : (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    )}
  </button>

  {!showDetails ? (
    <div className="simple-count-view">
      <span className="simple-count-text">Count</span>
    </div>
  ) : (
    <>
      {isOneLakhReached && (
        <div className="lakh-confetti" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
          <span />
          <span />
        </div>
      )}

      <span className="label">CURRENT COUNT</span>

      <strong
        key={displayName}
        className={`chant-name ${
          isOneLakhReached ? "chant-name-lakh" : ""
        }`}
        style={{ color: progress.current.color }}
      >
        {displayName}
      </strong>

      {isOneLakhReached && (
        <div className="lakh-badge">1 Lakh Completed!</div>
      )}

      <div
        className={`counter-number ${
          isOneLakhReached ? "counter-number-lakh" : ""
        }`}
      >
        {count === "" && pendingCount === 0
          ? 0
          : liveCount.toLocaleString("en-IN")}
      </div>

      {isListening && (
        <div className="live-pill">
          <span className="live-dot" />
          <span>{liveTranscript || "Listening live..."}</span>
        </div>
      )}

      {/* Milestone Progress Bars */}
      <div className="milestone-progress">
        <div className="progress-block">
          <div className="progress-header">
            {progress.next ? (
              <>
                <span>
                  Next:{" "}
                  <strong style={{ color: progress.next.color }}>
                    {progress.next.name}
                  </strong>{" "}
                  ({progress.next.value.toLocaleString("en-IN")})
                </span>
                <span className="progress-meta">
                  {progress.remainingToNext.toLocaleString("en-IN")} left
                </span>
              </>
            ) : (
              <>
                <span>All color tiers unlocked</span>
                <span className="progress-meta" style={{ color: "#16a34a" }}>
                  100%
                </span>
              </>
            )}
          </div>

          <div
            className="progress-track"
            role="progressbar"
            aria-label="Progress to next color tier"
            aria-valuenow={Math.round(progress.nextTierPercent)}
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <div
              className="progress-fill"
              style={{
                width: `${progress.nextTierPercent}%`,
                backgroundColor: progress.next
                  ? progress.next.color
                  : "#16a34a",
              }}
            />
          </div>
        </div>

        <div className="progress-block">
          <div className="progress-header">
            <span>1 Lakh Goal</span>
            <span className="progress-meta">
              {progress.overallPercent.toFixed(1)}%
            </span>
          </div>

          <div
            className="progress-track"
            role="progressbar"
            aria-label="Overall progress to 1 Lakh"
            aria-valuenow={Math.round(progress.overallPercent)}
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <div
              className={`progress-fill ${
                isOneLakhReached ? "progress-fill-lakh" : ""
              }`}
              style={{
                width: `${progress.overallPercent}%`,
                backgroundColor: isOneLakhReached ? "#16a34a" : "#2563eb",
              }}
            />
          </div>

          <div className="progress-subtext">
            {isOneLakhReached
              ? `${liveCount.toLocaleString("en-IN")} / 1,00,000 completed`
              : `${progress.remainingToLakh.toLocaleString("en-IN")} remaining to 1,00,000`}
          </div>
        </div>
      </div>
    </>
  )}
</div>

          {/* DIRECT INPUT CARD */}
          <div className="edit-card">
            <span className="label">SET COUNT DIRECTLY</span>
            <h2>Enter a count</h2>
            <p>
              You can directly enter the final count instead of tapping the card
              repeatedly.
            </p>

            <div className="input-group">
              <label htmlFor="count-input">Count</label>
              <input
                id="count-input"
                type="number"
                min="0"
                step="1"
                value={count}
                onChange={handleCountInput}
                placeholder="Enter count"
              />
            </div>

            <div className="saved-info">
              <span>Last saved count</span>
              <strong>{Number(savedCount || 0).toLocaleString("en-IN")}</strong>
            </div>

            {hasChanges && (
              <div className="unsaved">You have unsaved changes.</div>
            )}

            <div className="save-actions">
              <button
                className="reset-button"
                onClick={resetChanges}
                disabled={!hasChanges || saving}
              >
                Reset
              </button>

              <button
                className="save-button"
                onClick={saveCount}
                disabled={!hasChanges || saving}
              >
                {saving ? "Saving..." : "Save Count"}
              </button>
            </div>

            {message && (
              <div
                className={
                  message.includes("successfully")
                    ? "message success"
                    : "message error"
                }
              >
                {message}
              </div>
            )}
          </div>
        </div>

        {/* VOICE COUNTER CARD */}
        <div className="voice-card">
          <div className="voice-card-top">
            <div className="voice-card-header">
              <div className="voice-icon">🎤</div>
              <div>
                <span className="voice-label">VOICE COUNTER</span>
                <h2>Count by speaking</h2>
              </div>
            </div>

            <label className="voice-switch">
              <input
                type="checkbox"
                checked={isListening}
                disabled={!supported}
                onChange={(event) => {
                  if (event.target.checked) {
                    startListening();
                  } else {
                    stopListening();
                  }
                }}
                aria-label="Enable voice counter"
              />
              <span className="voice-switch-track" />
              <span className="voice-switch-text">
                {isListening ? "On" : "Off"}
              </span>
            </label>
          </div>

          <div
            className={`voice-waveform ${
              isSpeaking ? "voice-waveform-active" : ""
            }`}
            role="img"
            aria-label={isSpeaking ? "Speech detected" : "Waiting for speech"}
          >
            {Array.from({ length: 17 }, (_, index) => (
              <span key={index} />
            ))}
          </div>

          {isListening && (
            <div className="voice-live-stream" aria-live="polite">
              <span className="voice-live-tag">
                {isSpeaking ? "LIVE SPEAKING" : "LIVE TRANSCRIPT"}
              </span>
              <p className="voice-live-text">
                {liveTranscript ||
                  "Start chanting Ram, Radha, or Shree Harivansh..."}
              </p>
            </div>
          )}

          <p className="voice-description">
            Say <strong>Ram</strong>, <strong>Radha</strong>, or{" "}
            <strong>Shree Harivansh</strong> to increase the count live. When
            enabled, the counter keeps listening.
          </p>

          <div className="voice-info-grid">
            <div className="voice-info-box">
              <span>Status</span>
              <strong>
                {isSpeaking
                  ? "Speech detected"
                  : isListening
                    ? "Listening..."
                    : "Stopped"}
              </strong>
            </div>

            <div className="voice-info-box">
              <span>Last detected</span>
              <strong>{lastSpokenWord || "—"}</strong>
            </div>
          </div>

          {!supported && (
            <div className="voice-error">
              Voice recognition is not supported in this browser.
            </div>
          )}

          {voiceWarning && supported && (
            <div
              className={`voice-warning voice-warning-${voiceWarning.type}`}
              role="alert"
            >
              <strong>
                {voiceWarning.type === "unclear"
                  ? "Unclear Voice: "
                  : "Name Not Matched: "}
              </strong>
              {voiceWarning.text}
            </div>
          )}

          {voiceMessage && supported && (
            <div className="voice-message" role="status">
              {voiceMessage}
            </div>
          )}
        </div>
      </section>

      <style jsx>{`
        * {
          box-sizing: border-box;
        }

        .dashboard {
          min-height: 100vh;
          background: #f8fafc;
          font-family: Arial, Helvetica, sans-serif;
          color: #0f172a;
        }

        .content {
          width: 100%;
          max-width: 1100px;
          margin: auto;
          padding: 65px 24px;
        }

        .welcome {
          margin-bottom: 36px;
        }

        .welcome > span {
          color: #2563eb;
          font-size: 12px;
          font-weight: 800;
          letter-spacing: 1.5px;
        }

        .welcome h1 {
          margin: 10px 0 9px;
          font-size: 38px;
          letter-spacing: -1px;
        }

        .welcome p {
          margin: 0;
          color: #64748b;
        }

        .counter-layout {
          display: grid;
          grid-template-columns: minmax(300px, 440px) minmax(340px, 1fr);
          gap: 28px;
          align-items: stretch;
        }

        .counter-card,
        .edit-card {
          background: white;
          border: 1px solid #e8edf5;
          border-radius: 22px;
          box-shadow: 0 16px 40px rgba(15, 23, 42, 0.06);
        }

        .counter-card {
          position: relative;
          overflow: hidden;
          padding: 40px;
          text-align: center;
          cursor: pointer;
          user-select: none;
          transition: border-color 0.3s ease, box-shadow 0.3s ease;
        }

        .label {
          display: block;
          color: #64748b;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 1.5px;
        }

        .chant-name {
          display: block;
          margin-top: 12px;
          font-size: 38px;
          font-weight: 800;
          line-height: 1.2;
          transition: color 0.35s ease, transform 0.25s ease;
          animation: name-pop 0.25s ease;
        }

        @keyframes name-pop {
          0% {
            opacity: 0.5;
            transform: scale(0.9);
          }
          100% {
            opacity: 1;
            transform: scale(1);
          }
        }

        .counter-number {
          margin: 24px 0 16px;
          font-size: 68px;
          line-height: 1.05;
          font-weight: 800;
          color: #0f172a;
          word-break: break-word;
        }

        /* Live Streaming Pill */
        .live-pill {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          max-width: 100%;
          padding: 8px 14px;
          border-radius: 999px;
          background: #eff6ff;
          color: #1d4ed8;
          font-size: 14px;
          font-weight: 600;
        }

        .live-dot {
          width: 8px;
          height: 8px;
          flex: none;
          border-radius: 50%;
          background: #2563eb;
          animation: live-pulse 1.2s ease-in-out infinite;
        }

        @keyframes live-pulse {
          0%,
          100% {
            opacity: 1;
            transform: scale(1);
          }
          50% {
            opacity: 0.4;
            transform: scale(0.8);
          }
        }

        /* Milestone Progress Bars */
        .milestone-progress {
          margin-top: 26px;
          padding-top: 20px;
          border-top: 1px solid #edf2f7;
          display: flex;
          flex-direction: column;
          gap: 14px;
          text-align: left;
        }

        .progress-block {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .progress-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
          font-size: 12px;
          font-weight: 600;
          color: #475569;
        }

        .progress-meta {
          font-weight: 700;
          color: #0f172a;
          white-space: nowrap;
        }

        .progress-track {
          width: 100%;
          height: 8px;
          border-radius: 999px;
          background: #e2e8f0;
          overflow: hidden;
        }

        .progress-fill {
          height: 100%;
          border-radius: 999px;
          transition: width 0.35s ease, background-color 0.35s ease;
        }

        .progress-fill-lakh {
          background: linear-gradient(90deg, #16a34a, #22c55e, #16a34a);
        }

        .progress-subtext {
          font-size: 11px;
          color: #64748b;
          text-align: right;
        }

        /* 1 Lakh Celebration Styles */
        .counter-card-lakh {
          border-color: #86efac;
          background: linear-gradient(180deg, #f0fdf4 0%, #ffffff 65%);
          box-shadow: 0 18px 45px rgba(22, 163, 74, 0.18);
          animation: lakh-card-glow 2.2s ease-in-out infinite;
        }

        .chant-name-lakh {
          animation: lakh-name-pulse 1.8s ease-in-out infinite;
          text-shadow: 0 0 18px rgba(22, 163, 74, 0.35);
        }

        .lakh-badge {
          display: inline-block;
          margin-top: 10px;
          padding: 6px 14px;
          border-radius: 999px;
          background: #16a34a;
          color: #ffffff;
          font-size: 12px;
          font-weight: 800;
          letter-spacing: 0.6px;
          animation: lakh-badge-bounce 1.6s ease-in-out infinite;
        }

        .lakh-confetti {
          position: absolute;
          inset: 0;
          pointer-events: none;
        }

        .lakh-confetti span {
          position: absolute;
          top: -10px;
          width: 8px;
          height: 8px;
          border-radius: 50%;
          opacity: 0;
          animation: confetti-fall 2.6s linear infinite;
        }

        .lakh-confetti span:nth-child(1) {
          left: 12%;
          background: #16a34a;
          animation-delay: 0s;
        }
        .lakh-confetti span:nth-child(2) {
          left: 28%;
          background: #eab308;
          animation-delay: 0.4s;
        }
        .lakh-confetti span:nth-child(3) {
          left: 46%;
          background: #22c55e;
          animation-delay: 0.9s;
        }
        .lakh-confetti span:nth-child(4) {
          left: 64%;
          background: #f97316;
          animation-delay: 0.2s;
        }
        .lakh-confetti span:nth-child(5) {
          left: 78%;
          background: #16a34a;
          animation-delay: 0.7s;
        }
        .lakh-confetti span:nth-child(6) {
          left: 90%;
          background: #ec4899;
          animation-delay: 1.1s;
        }

        @keyframes lakh-card-glow {
          0%,
          100% {
            box-shadow: 0 16px 40px rgba(22, 163, 74, 0.14);
          }
          50% {
            box-shadow: 0 20px 50px rgba(22, 163, 74, 0.3);
          }
        }

        @keyframes lakh-name-pulse {
          0%,
          100% {
            transform: scale(1);
          }
          50% {
            transform: scale(1.08);
          }
        }

        @keyframes lakh-badge-bounce {
          0%,
          100% {
            transform: translateY(0);
          }
          50% {
            transform: translateY(-3px);
          }
        }

        @keyframes confetti-fall {
          0% {
            transform: translateY(0) scale(0.8);
            opacity: 0;
          }
          15% {
            opacity: 0.9;
          }
          100% {
            transform: translateY(280px) scale(1.1);
            opacity: 0;
          }
        }

        /* Direct Input Card */
        .edit-card {
          padding: 40px;
        }

        .edit-card h2 {
          margin: 10px 0 8px;
          font-size: 27px;
        }

        .edit-card > p {
          margin: 0 0 26px;
          color: #64748b;
          line-height: 1.6;
        }

        .input-group label {
          display: block;
          margin-bottom: 8px;
          color: #334155;
          font-size: 14px;
          font-weight: 700;
        }

        .input-group input {
          width: 100%;
          height: 55px;
          padding: 0 16px;
          border: 1px solid #dbe3ef;
          border-radius: 12px;
          background: #f8fafc;
          outline: none;
          font-size: 17px;
          font-weight: 600;
        }

        .input-group input:focus {
          border-color: #2563eb;
          background: white;
          box-shadow: 0 0 0 4px rgba(37, 99, 235, 0.08);
        }

        .saved-info {
          margin-top: 22px;
          padding: 15px 16px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          border-radius: 11px;
          background: #f8fafc;
          color: #64748b;
          font-size: 14px;
        }

        .saved-info strong {
          color: #0f172a;
          font-size: 18px;
        }

        .unsaved {
          margin-top: 16px;
          padding: 11px 13px;
          border-radius: 9px;
          background: #fffbeb;
          color: #92400e;
          font-size: 13px;
        }

        .save-actions {
          margin-top: 22px;
          display: grid;
          grid-template-columns: 120px 1fr;
          gap: 12px;
        }

        .save-actions button {
          height: 52px;
          border-radius: 11px;
          font-weight: 700;
          cursor: pointer;
        }

        .reset-button {
          border: 1px solid #dbe3ef;
          background: white;
          color: #475569;
        }

        .save-button {
          border: none;
          background: #2563eb;
          color: white;
        }

        .save-actions button:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        .message {
          margin-top: 16px;
          padding: 12px 14px;
          border-radius: 10px;
          font-size: 14px;
        }

        .success {
          background: #ecfdf5;
          color: #047857;
          border: 1px solid #a7f3d0;
        }

        .error {
          background: #fef2f2;
          color: #b91c1c;
          border: 1px solid #fecaca;
        }

        /* Voice Counter Card */
        .voice-card {
          margin-top: 28px;
          padding: 32px;
          background: #ffffff;
          border: 1px solid #e8edf5;
          border-radius: 22px;
          box-shadow: 0 16px 40px rgba(15, 23, 42, 0.05);
        }

        .voice-card-top {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 16px;
        }

        .voice-card-header {
          display: flex;
          align-items: center;
          gap: 14px;
        }

        .voice-icon {
          width: 52px;
          height: 52px;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 14px;
          background: #eff6ff;
          font-size: 24px;
        }

        .voice-label {
          color: #2563eb;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 1.4px;
        }

        .voice-card-header h2 {
          margin: 5px 0 0;
          color: #0f172a;
          font-size: 24px;
        }

        .voice-switch {
          display: inline-flex;
          align-items: center;
          gap: 9px;
          cursor: pointer;
          user-select: none;
        }

        .voice-switch input {
          position: absolute;
          opacity: 0;
          width: 1px;
          height: 1px;
        }

        .voice-switch-track {
          position: relative;
          width: 46px;
          height: 26px;
          flex: none;
          border-radius: 99px;
          background: #cbd5e1;
          transition: background 0.2s;
        }

        .voice-switch-track::after {
          content: "";
          position: absolute;
          top: 3px;
          left: 3px;
          width: 20px;
          height: 20px;
          border-radius: 50%;
          background: white;
          box-shadow: 0 1px 4px rgba(15, 23, 42, 0.2);
          transition: transform 0.2s;
        }

        .voice-switch input:checked + .voice-switch-track {
          background: #2563eb;
        }

        .voice-switch input:checked + .voice-switch-track::after {
          transform: translateX(20px);
        }

        .voice-switch input:focus-visible + .voice-switch-track {
          outline: 3px solid #93c5fd;
          outline-offset: 3px;
        }

        .voice-switch input:disabled + .voice-switch-track {
          opacity: 0.5;
          cursor: not-allowed;
        }

        .voice-switch-text {
          min-width: 24px;
          color: #334155;
          font-size: 13px;
          font-weight: 700;
        }

        .voice-waveform {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 4px;
          height: 38px;
          margin: 12px auto 0;
        }

        .voice-waveform span {
          width: 3px;
          height: 7px;
          border-radius: 99px;
          background: #bfdbfe;
        }

        .voice-waveform span:nth-child(3n + 1) {
          height: 13px;
        }

        .voice-waveform span:nth-child(4n + 2) {
          height: 21px;
        }

        .voice-waveform span:nth-child(5n + 3) {
          height: 29px;
        }

        .voice-waveform-active span {
          background: #2563eb;
          animation: voice-wave 0.7s ease-in-out infinite alternate;
        }

        .voice-waveform-active span:nth-child(3n + 1) {
          animation-delay: 100ms;
        }

        .voice-waveform-active span:nth-child(3n + 2) {
          animation-delay: 240ms;
        }

        .voice-waveform-active span:nth-child(3n) {
          animation-delay: 380ms;
        }

        @keyframes voice-wave {
          from {
            transform: scaleY(0.4);
          }
          to {
            transform: scaleY(1.5);
          }
        }

        .voice-live-stream {
          margin-top: 16px;
          padding: 14px 16px;
          border-radius: 12px;
          background: #f8fafc;
          border: 1px dashed #93c5fd;
          text-align: left;
        }

        .voice-live-tag {
          display: inline-block;
          margin-bottom: 6px;
          color: #2563eb;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 1px;
        }

        .voice-live-text {
          margin: 0;
          color: #0f172a;
          font-size: 16px;
          font-weight: 600;
          line-height: 1.5;
          min-height: 24px;
        }

        .voice-description {
          margin: 20px 0 22px;
          color: #64748b;
          font-size: 14px;
          line-height: 1.7;
        }

        .voice-description strong {
          color: #2563eb;
        }

        .voice-info-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 14px;
          margin-bottom: 20px;
        }

        .voice-info-box {
          padding: 16px;
          background: #f8fafc;
          border-radius: 12px;
          border: 1px solid #edf2f7;
        }

        .voice-info-box span {
          display: block;
          margin-bottom: 6px;
          color: #64748b;
          font-size: 12px;
          font-weight: 600;
        }

        .voice-info-box strong {
          color: #0f172a;
          font-size: 16px;
        }

        .voice-warning {
          margin-top: 14px;
          padding: 12px 14px;
          border-radius: 10px;
          font-size: 13px;
          line-height: 1.5;
        }

        .voice-warning-unclear {
          background: #fffbeb;
          color: #92400e;
          border: 1px solid #fcd34d;
        }

        .voice-warning-mismatch {
          background: #fff7ed;
          color: #9a3412;
          border: 1px solid #fdba74;
        }

        .voice-message {
          margin-top: 14px;
          padding: 12px 14px;
          border-radius: 10px;
          background: #eff6ff;
          color: #1d4ed8;
          font-size: 13px;
          font-weight: 600;
        }

        .voice-error {
          padding: 14px;
          border-radius: 10px;
          background: #fef2f2;
          color: #b91c1c;
          font-size: 14px;
          border: 1px solid #fecaca;
        }

        .loading-page {
          min-height: 100vh;
          display: flex;
          justify-content: center;
          align-items: center;
        }

        @media (prefers-reduced-motion: reduce) {
          .counter-card-lakh,
          .chant-name-lakh,
          .lakh-badge,
          .lakh-confetti span,
          .voice-waveform-active span,
          .live-dot {
            animation: none;
          }

          .progress-fill {
            transition: none;
          }
        }

        @media (max-width: 800px) {
          .counter-layout {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 600px) {
          .voice-card-top {
            align-items: center;
          }

          .voice-card-header h2 {
            font-size: 19px;
          }

          .voice-card {
            padding: 24px 20px;
          }

          .voice-info-grid {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 560px) {
          .content {
            padding: 40px 18px;
          }

          .welcome h1 {
            font-size: 30px;
          }

          .counter-card,
          .edit-card {
            padding: 28px 22px;
          }

          .counter-number {
            font-size: 54px;
          }
        }
          .eye-toggle {
  position: absolute;
  top: 18px;
  right: 18px;
  z-index: 2;
  width: 38px;
  height: 38px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid #e2e8f0;
  border-radius: 50%;
  background: #f8fafc;
  color: #475569;
  cursor: pointer;
  transition: background 0.2s ease, color 0.2s ease, border-color 0.2s ease;
}

.eye-toggle:hover {
  background: #eff6ff;
  color: #2563eb;
  border-color: #bfdbfe;
}

.simple-count-view {
  min-height: 220px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.simple-count-text {
  font-size: 32px;
  font-weight: 800;
  color: #334155;
  letter-spacing: 0.5px;
}

.counter-number-lakh {
  color: #16a34a;
}
      `}</style>
    </main>
  );
}