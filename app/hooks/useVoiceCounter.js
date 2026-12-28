"use client";

import { useCallback, useEffect, useRef, useState } from "react";

function countTargetMatches(transcript, targetWords) {
  const cleaned = targetWords
    .map((word) => word.toLocaleLowerCase().trim())
    .filter(Boolean);

  if (!cleaned.length || !transcript) {
    return { count: 0, lastMatch: "" };
  }

  const escaped = [...cleaned]
    .sort((a, b) => b.length - a.length)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

  const pattern = new RegExp(
    `(^|[\\s.,!?।،؛:;]+)(${escaped.join("|")})(?=$|[\\s.,!?।،؛:;]+)`,
    "gu"
  );

  const matches = [...transcript.matchAll(pattern)];
  const lastMatch =
    matches.length > 0 ? matches[matches.length - 1][2] : "";

  return { count: matches.length, lastMatch };
}

export default function useVoiceCounter({
  onCountIncrease,
  targetWords = ["ram", "राम", "radha", "राधा"],
  language = "hi-IN",
  minConfidence = 0.4,
  duplicateWindowMs = 600,
  maxPerMinute = 350, // Max 350 jaap/min (200ms per jaap)
}) {
  const minMsPerChant = Math.round(60000 / maxPerMinute);

  const recognitionRef = useRef(null);
  const enabledRef = useRef(false);
  const callbackRef = useRef(onCountIncrease);
  const wordsRef = useRef(targetWords);

  const silenceTimerRef = useRef(null);
  const restartTimerRef = useRef(null);
  const unclearTimerRef = useRef(null);

  const committedFinalsRef = useRef(new Set());
  const lastFinalRef = useRef({ text: "", time: 0 });
  const speechStartTimeRef = useRef(0);
  const lastCountTimeRef = useRef(0);
  const countHistoryRef = useRef([]);
  const gotResultInSpeechRef = useRef(false);

  const [supported, setSupported] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [lastMatchedWord, setLastMatchedWord] = useState("");
  const [lastSpokenWord, setLastSpokenWord] = useState("");
  const [voiceMessage, setVoiceMessage] = useState("");
  const [voiceWarning, setVoiceWarning] = useState(null);

  useEffect(() => {
    callbackRef.current = onCountIncrease;
    wordsRef.current = targetWords;
  }, [onCountIncrease, targetWords]);

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const clearUnclearTimer = useCallback(() => {
    if (unclearTimerRef.current) {
      clearTimeout(unclearTimerRef.current);
      unclearTimerRef.current = null;
    }
  }, []);

  const startSilenceTimer = useCallback(() => {
    clearSilenceTimer();
    silenceTimerRef.current = setTimeout(() => {
      if (enabledRef.current) {
        setVoiceMessage("No voice detected. The counter is still listening.");
      }
    }, 10000);
  }, [clearSilenceTimer]);

  // 👇 YAHAN HAI getMaxAllowedByTime (startSilenceTimer ke neeche)
  const getMaxAllowedByTime = useCallback(
    (now) => {
      // Pichle 60 seconds ka record rakho
      const oneMinuteAgo = now - 60000;
      countHistoryRef.current = countHistoryRef.current.filter(
        (timestamp) => timestamp > oneMinuteAgo
      );

      // 1 minute mein maxPerMinute (300) se zyada kabhi count nahi hoga
      const remainingInMinute = Math.max(
        0,
        maxPerMinute - countHistoryRef.current.length
      );

      if (remainingInMinute === 0) {
        return 0;
      }

      const timeSinceLastCount = now - lastCountTimeRef.current;
      if (lastCountTimeRef.current > 0 && timeSinceLastCount < minMsPerChant) {
        return 0;
      }

      const windowStart = Math.max(
        speechStartTimeRef.current,
        lastCountTimeRef.current
      );

      const allowedByElapsed =
        windowStart <= 0
          ? 1
          : Math.max(
              1,
              Math.floor(Math.max(0, now - windowStart) / minMsPerChant)
            );

      return Math.min(allowedByElapsed, remainingInMinute);
    },
    [maxPerMinute, minMsPerChant]
  );

  useEffect(() => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setSupported(false);
      setVoiceMessage("Voice recognition is not supported in this browser.");
      return;
    }

    const isAndroid = /Android/i.test(navigator.userAgent);
    const recognition = new SpeechRecognition();
    recognition.continuous = !isAndroid;
    recognition.interimResults = true;
    recognition.lang = language;
    recognitionRef.current = recognition;

    recognition.onstart = () => {
      if (!enabledRef.current) return;

      committedFinalsRef.current.clear();
      setPendingCount(0);
      setIsListening(true);
      setVoiceMessage("Listening...");
      startSilenceTimer();
    };

    recognition.onspeechstart = () => {
      if (!enabledRef.current) return;

      speechStartTimeRef.current = Date.now();
      gotResultInSpeechRef.current = false;
      clearUnclearTimer();
      setIsSpeaking(true);
      setVoiceMessage("Listening to your voice...");
      clearSilenceTimer();
    };

    recognition.onspeechend = () => {
      setIsSpeaking(false);

      if (!enabledRef.current) return;

      startSilenceTimer();

      clearUnclearTimer();
      unclearTimerRef.current = setTimeout(() => {
        if (enabledRef.current && !gotResultInSpeechRef.current) {
          setVoiceWarning({
            type: "unclear",
            text: "Voice was not clear enough to understand. Please speak closer to the mic.",
          });
        }
      }, 400);
    };

    recognition.onnomatch = () => {
      if (!enabledRef.current) return;

      setVoiceWarning({
        type: "unclear",
        text: "Could not understand your voice clearly. Please try speaking a bit louder.",
      });
    };

    recognition.onresult = (event) => {
      if (!enabledRef.current) return;

      gotResultInSpeechRef.current = true;
      clearUnclearTimer();

      const now = Date.now();
      if (speechStartTimeRef.current === 0) {
        speechStartTimeRef.current = now;
      }

      let newlyCommittedCount = 0;
      let latestInterimText = "";
      let latestInterimCount = 0;
      let latestMatch = "";
      let latestFinalText = "";
      let finalLowConfidence = false;
      let finalHadNoMatch = false;

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const rawTranscript = result[0]?.transcript?.trim() || "";
        const normalized = rawTranscript.toLocaleLowerCase();
        const confidence = result[0]?.confidence ?? 0;

        if (!normalized) continue;

        const { count: matchedTotal, lastMatch } = countTargetMatches(
          normalized,
          wordsRef.current
        );

        if (result.isFinal) {
          if (!committedFinalsRef.current.has(i)) {
            committedFinalsRef.current.add(i);

            const prev = lastFinalRef.current;
            const isWithinWindow = now - prev.time < duplicateWindowMs;

            if (isWithinWindow && normalized === prev.text) {
              continue;
            }

            let textToCount = normalized;
            if (
              isWithinWindow &&
              prev.text &&
              normalized.startsWith(`${prev.text} `)
            ) {
              textToCount = normalized.slice(prev.text.length).trim();
            }

            lastFinalRef.current = { text: normalized, time: now };
            latestFinalText = rawTranscript;

            if (confidence > 0 && confidence < minConfidence) {
              finalLowConfidence = true;
              continue;
            }

            const { count: finalMatches, lastMatch: finalMatch } =
              countTargetMatches(textToCount, wordsRef.current);

            if (finalMatch) {
              latestMatch = finalMatch;
            }

            if (finalMatches > 0) {
              const maxAllowed = getMaxAllowedByTime(now);
              const safeCount = Math.min(finalMatches, maxAllowed);

              if (safeCount > 0) {
                newlyCommittedCount += safeCount;
                lastCountTimeRef.current = now;
                speechStartTimeRef.current = now;

                for (let c = 0; c < safeCount; c++) {
                  countHistoryRef.current.push(now);
                }
              }
            } else if (matchedTotal === 0) {
              finalHadNoMatch = true;
            }
          }
        } else {
          if (lastMatch) {
            latestMatch = lastMatch;
          }
          latestInterimText = rawTranscript;
          const maxPreview = getMaxAllowedByTime(now);
          latestInterimCount = Math.min(matchedTotal, maxPreview);
        }
      }

      setPendingCount(latestInterimCount);

      const displaySource = latestInterimText || latestFinalText;
      if (displaySource) {
        const recentWords = displaySource.split(/\s+/).slice(-6).join(" ");
        setLiveTranscript(recentWords);
      }

      if (latestMatch) {
        setLastMatchedWord(latestMatch);
      }

      if (latestFinalText) {
        setLastSpokenWord(latestFinalText);
      }

      if (newlyCommittedCount > 0) {
        callbackRef.current?.(newlyCommittedCount);
        setVoiceWarning(null);
        setVoiceMessage(`Confirmed +${newlyCommittedCount}`);
      } else if (latestInterimCount > 0) {
        setVoiceWarning(null);
        setVoiceMessage(`Hearing +${latestInterimCount} live...`);
      } else if (finalLowConfidence) {
        setVoiceWarning({
          type: "unclear",
          text: `Voice was unclear ("${latestFinalText}"). Skipped to avoid wrong count.`,
        });
        setVoiceMessage("Voice unclear — count skipped.");
      } else if (finalHadNoMatch) {
        setVoiceWarning({
          type: "mismatch",
          text: `"${latestFinalText}" is not in the allowed names list (Ram, Radha, Shree Harivansh).`,
        });
        setVoiceMessage("Spoken name did not match the list.");
      }

      startSilenceTimer();
    };

    recognition.onerror = (event) => {
      setIsSpeaking(false);

      if (!enabledRef.current) return;

      if (event.error === "no-speech") {
        setVoiceMessage("No voice detected. The counter is still listening.");
        return;
      }

      if (
        event.error === "not-allowed" ||
        event.error === "service-not-allowed" ||
        event.error === "audio-capture"
      ) {
        enabledRef.current = false;
        setIsListening(false);
        setPendingCount(0);
        clearSilenceTimer();
        clearUnclearTimer();
        setVoiceWarning(null);
        setVoiceMessage(
          event.error === "audio-capture"
            ? "No microphone was found. Check your microphone."
            : "Microphone access was blocked. Allow access and enable the counter again."
        );
        return;
      }

      setVoiceWarning({
        type: "unclear",
        text: `Audio issue (${event.error}). Check your microphone or background noise.`,
      });
    };

    recognition.onend = () => {
      setIsSpeaking(false);
      setPendingCount(0);
      clearSilenceTimer();
      clearUnclearTimer();

      if (enabledRef.current) {
        const restartDelay = isAndroid ? 120 : 300;
        restartTimerRef.current = setTimeout(() => {
          if (!enabledRef.current) return;

          try {
            recognition.start();
          } catch {
            setVoiceMessage("Could not restart voice recognition.");
            enabledRef.current = false;
            setIsListening(false);
          }
        }, restartDelay);
      } else {
        setIsListening(false);
      }
    };

    return () => {
      enabledRef.current = false;
      clearSilenceTimer();
      clearUnclearTimer();
      clearTimeout(restartTimerRef.current);
      recognition.abort();
      recognitionRef.current = null;
    };
  }, [
    language,
    minConfidence,
    duplicateWindowMs,
    getMaxAllowedByTime,
    clearSilenceTimer,
    clearUnclearTimer,
    startSilenceTimer,
  ]);

  function startListening() {
    const recognition = recognitionRef.current;
    if (!recognition) return;

    clearTimeout(restartTimerRef.current);
    committedFinalsRef.current.clear();
    lastFinalRef.current = { text: "", time: 0 };
    speechStartTimeRef.current = 0;
    lastCountTimeRef.current = 0;
    countHistoryRef.current = [];
    enabledRef.current = true;
    setPendingCount(0);
    setVoiceWarning(null);
    setLiveTranscript("");
    setVoiceMessage("Starting microphone...");

    try {
      recognition.start();
    } catch {
      enabledRef.current = false;
      setIsListening(false);
      setVoiceMessage("Could not start the microphone. Please try again.");
    }
  }

  function stopListening() {
    enabledRef.current = false;
    clearTimeout(restartTimerRef.current);
    clearSilenceTimer();
    clearUnclearTimer();
    committedFinalsRef.current.clear();
    lastFinalRef.current = { text: "", time: 0 };
    speechStartTimeRef.current = 0;
    lastCountTimeRef.current = 0;
    countHistoryRef.current = [];

    recognitionRef.current?.abort();
    setIsListening(false);
    setIsSpeaking(false);
    setPendingCount(0);
    setLiveTranscript("");
    setVoiceWarning(null);
    setVoiceMessage("Voice counter is disabled.");
  }

  return {
    supported,
    isListening,
    isSpeaking,
    pendingCount,
    liveTranscript,
    lastMatchedWord,
    lastSpokenWord,
    voiceMessage,
    voiceWarning,
    startListening,
    stopListening,
  };
}