"use client";

import { useCallback, useEffect, useRef, useState } from "react";

function countTargetMatches(transcript, targetWords) {
  const cleaned = targetWords
    .map((word) => word.toLocaleLowerCase().trim())
    .filter(Boolean);

  if (!cleaned.length || !transcript) {
    return { count: 0, lastMatch: "" };
  }

  // Sort longest first so multi-word phrases like "श्री हरिवंश" match as a single unit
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
  minConfidence = 0.75,
  duplicateWindowMs = 1000,
}) {
  const recognitionRef = useRef(null);
  const enabledRef = useRef(false);
  const callbackRef = useRef(onCountIncrease);
  const wordsRef = useRef(targetWords);

  const silenceTimerRef = useRef(null);
  const restartTimerRef = useRef(null);
  const unclearTimerRef = useRef(null);

  // Prevents any finalized result index from ever being committed twice
  const committedFinalsRef = useRef(new Set());
  // Tracks the last finalized transcript + timestamp to catch Android Chrome double-fires
  const lastFinalRef = useRef({ text: "", time: 0 });
  const gotResultInSpeechRef = useRef(false);

  const [supported, setSupported] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [lastMatchedWord, setLastMatchedWord] = useState("");
  const [lastSpokenWord, setLastSpokenWord] = useState("");
  const [voiceMessage, setVoiceMessage] = useState("");
  // { type: "unclear" | "mismatch", text: string } | null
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

  useEffect(() => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setSupported(false);
      setVoiceMessage("Voice recognition is not supported in this browser.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = language;
    recognitionRef.current = recognition;

    recognition.onstart = () => {
      if (!enabledRef.current) return;

      // Keep lastFinalRef across auto-restarts so echoed finals right after a restart are filtered
      committedFinalsRef.current.clear();
      setPendingCount(0);
      setIsListening(true);
      setVoiceMessage("Listening...");
      startSilenceTimer();
    };

    recognition.onspeechstart = () => {
      if (!enabledRef.current) return;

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

            const now = Date.now();
            const prev = lastFinalRef.current;
            const isWithinWindow = now - prev.time < duplicateWindowMs;

            // 1. Ignore exact duplicate emitted almost instantly by Android Chrome
            if (isWithinWindow && normalized === prev.text) {
              continue;
            }

            // 2. Handle cumulative prefix bug (e.g. "राधा राधा" -> "राधा राधा राधा")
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

            const { count: finalMatches, lastMatch: finalMatch } =
              countTargetMatches(textToCount, wordsRef.current);

            if (finalMatch) {
              latestMatch = finalMatch;
            }

            if (finalMatches > 0) {
              newlyCommittedCount += finalMatches;
            } else if (matchedTotal === 0) {
              if (confidence > 0 && confidence < minConfidence) {
                finalLowConfidence = true;
              } else {
                finalHadNoMatch = true;
              }
            }
          }
        } else {
          // Use only the latest interim slot instead of summing overlapping slots
          if (lastMatch) {
            latestMatch = lastMatch;
          }
          latestInterimText = rawTranscript;
          latestInterimCount = matchedTotal;
        }
      }

      setPendingCount(latestInterimCount);

      // Keep the live pill short (last 6 words) so it never overflows the card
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
          text: `Voice was unclear ("${latestFinalText}"). Please speak clearly near the mic.`,
        });
        setVoiceMessage("Voice unclear — waiting for clear speech.");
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
        // Keep isListening true during auto-restart so the UI switch doesn't flicker
        restartTimerRef.current = setTimeout(() => {
          if (!enabledRef.current) return;

          try {
            recognition.start();
          } catch {
            setVoiceMessage("Could not restart voice recognition.");
            enabledRef.current = false;
            setIsListening(false);
          }
        }, 400);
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