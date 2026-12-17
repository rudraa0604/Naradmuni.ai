"use client";

import { useState } from "react";
import { CheckCircle2, Mic, ShieldCheck, Trash2 } from "lucide-react";

import {
  deleteVoiceProfile,
  enrollVoiceSamples,
  verifyVoiceTest,
} from "@/lib/api";

const ENROLL_SENTENCES = [
  "Hello Narad, Tata Motors ke share ke baare mein batao.",
  "Hello Narad, aaj market mein kaun badh raha hai?",
  "TCS aur Infosys ka research signal dikhao.",
  "Reliance ka long term trend aur risk batao.",
  "Meri watchlist open karo please.",
];

interface VoiceProfilePanelProps {
  initialEnrolled: boolean;
  onStatusChanged?: (enrolled: boolean) => void;
}

export function VoiceProfilePanel({
  initialEnrolled,
  onStatusChanged,
}: VoiceProfilePanelProps) {
  const [enrolled, setEnrolled] = useState(initialEnrolled);
  const [clips, setClips] = useState<Blob[]>([]);
  const [recordingIdx, setRecordingIdx] = useState<number | null>(null);
  const [testing, setTesting] = useState(false);
  const [consentChecked, setConsentChecked] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [testResult, setTestResult] = useState<{
    matched: boolean;
    similarity: number;
    threshold: number;
  } | null>(null);

  const recordClip = (durationMs = 3200): Promise<Blob> =>
    new Promise(async (resolve, reject) => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const rec = new MediaRecorder(stream);
        const chunks: BlobPart[] = [];
        rec.ondataavailable = (e) => {
          if (e.data.size > 0) chunks.push(e.data);
        };
        rec.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          resolve(new Blob(chunks, { type: rec.mimeType || "audio/webm" }));
        };
        rec.start();
        setTimeout(() => {
          if (rec.state === "recording") rec.stop();
        }, durationMs);
      } catch (e) {
        reject(e);
      }
    });

  const handleRecordSentence = async (idx: number) => {
    setRecordingIdx(idx);
    setStatusMsg("");
    try {
      const blob = await recordClip(3200);
      setClips((prev) => {
        const next = [...prev];
        next[idx] = blob;
        return next;
      });
    } catch {
      setStatusMsg("Microphone permission denied.");
    } finally {
      setRecordingIdx(null);
    }
  };

  const handleSaveOrUpdate = async () => {
    if (!consentChecked || clips.filter(Boolean).length < 5) return;
    setStatusMsg("Saving voiceprint embedding...");
    try {
      await enrollVoiceSamples(clips);
      setEnrolled(true);
      setTestResult(null);
      onStatusChanged?.(true);
      window.dispatchEvent(new CustomEvent("narad:voice-updated"));
      setStatusMsg(
        "Voiceprint saved! Raw audio was deleted immediately; only your numerical embedding is kept."
      );
    } catch (e) {
      setStatusMsg(
        e instanceof Error ? e.message : "Could not save voiceprint."
      );
    }
  };

  const handleTestVoice = async () => {
    setTesting(true);
    setStatusMsg("Speak for 3 seconds to test owner match...");
    setTestResult(null);
    try {
      const blob = await recordClip(3000);
      const res = await verifyVoiceTest(blob);
      setTestResult(res);
      setStatusMsg(
        res.matched
          ? `Owner voice verified (score ${res.similarity.toFixed(2)} >= ${res.threshold}).`
          : `Voice did not match (score ${res.similarity.toFixed(2)} < ${res.threshold}). Re-record in a quiet room.`
      );
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : "Voice test failed.");
    } finally {
      setTesting(false);
    }
  };

  const handleDelete = async () => {
    await deleteVoiceProfile();
    setEnrolled(false);
    setClips([]);
    setTestResult(null);
    onStatusChanged?.(false);
    window.dispatchEvent(new CustomEvent("narad:voice-updated"));
    setStatusMsg("Voiceprint deleted.");
  };

  return (
    <section
      aria-label="Owner Voice Profile"
      className="rounded-2xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-[#0F172A]">
            <Mic className="h-5 w-5 text-[#047857]" aria-hidden="true" />
            Owner Voice Recognition (Hello Narad)
          </h2>
          <p className="mt-1 text-xs text-[#475569]">
            Add or update your 5 voice samples so Narad responds only to your voice.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
            enrolled
              ? "bg-[#059669]/15 text-[#059669]"
              : "bg-[#94A3B8]/15 text-[#475569]"
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          {enrolled ? "Voice Lock Active" : "Not Enrolled"}
        </span>
      </div>

      <div className="mt-4 space-y-2.5">
        {ENROLL_SENTENCES.map((sentence, idx) => (
          <div
            key={idx}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] p-3 text-xs"
          >
            <span className="text-[#0F172A]">
              {idx + 1}. &ldquo;{sentence}&rdquo;
            </span>
            <button
              type="button"
              disabled={recordingIdx !== null || testing}
              onClick={() => handleRecordSentence(idx)}
              className="min-h-[38px] shrink-0 rounded-lg bg-[#ECFDF5] px-3.5 font-semibold text-[#047857] hover:brightness-110 disabled:opacity-50"
            >
              {recordingIdx === idx
                ? "Recording (3s)..."
                : clips[idx]
                ? "Re-record ✓"
                : "Record (3s)"}
            </button>
          </div>
        ))}
      </div>

      <label className="mt-4 flex items-start gap-2 text-xs text-[#475569]">
        <input
          type="checkbox"
          checked={consentChecked}
          onChange={(e) => setConsentChecked(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-[#047857]"
        />
        <span>
          I consent to storing only my numerical speaker embedding (raw audio is
          deleted immediately).
        </span>
      </label>

      {statusMsg && (
        <p className="mt-3 text-xs text-[#0369A1]" role="status">
          {statusMsg}
        </p>
      )}

      {testResult && (
        <p
          className={`mt-2 flex items-center gap-1.5 text-xs font-semibold ${
            testResult.matched ? "text-[#059669]" : "text-[#DC2626]"
          }`}
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          Similarity: {testResult.similarity.toFixed(2)} (threshold{" "}
          {testResult.threshold})
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2.5">
        <button
          type="button"
          disabled={!consentChecked || clips.filter(Boolean).length < 5}
          onClick={handleSaveOrUpdate}
          className="h-11 rounded-xl bg-[#047857] px-5 text-sm font-semibold text-white hover:bg-[#065F46] disabled:opacity-40"
        >
          {enrolled ? "Update Voiceprint" : "Save Voiceprint"}
        </button>

        {enrolled && (
          <>
            <button
              type="button"
              disabled={testing || recordingIdx !== null}
              onClick={handleTestVoice}
              className="h-11 rounded-xl border border-[#DCE5EF] bg-[#F8FAFC] px-4 text-sm font-medium text-[#0369A1] hover:border-[#047857] disabled:opacity-50"
            >
              {testing ? "Listening (3s)..." : "Test My Voice"}
            </button>
            <button
              type="button"
              onClick={handleDelete}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-[#DC2626]/40 bg-[#DC2626]/10 px-4 text-sm font-medium text-[#DC2626]"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Delete Voiceprint
            </button>
          </>
        )}
      </div>
    </section>
  );
}
