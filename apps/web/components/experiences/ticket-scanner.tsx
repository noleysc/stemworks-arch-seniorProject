"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requestErrorMessage, requestJson } from "@/lib/http";
import { eventApi, type EventDesk } from "@/lib/experiences/event-desks";

export function TicketScanner({ slug, desk }: { slug: string; desk: EventDesk }) {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState(false);
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!camera) return;
    let active = true;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    async function start() {
      try {
        const { default: decode } = await import("jsqr");
        if (!active) return;
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (!active || !video.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const preview = video.current;
        preview.srcObject = stream;
        await preview.play();
        if (!active) return;
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Camera not supported");
        timer = setInterval(() => {
          if (!preview.videoWidth) return;
          const scale = Math.min(1, 640 / preview.videoWidth);
          canvas.width = Math.round(preview.videoWidth * scale);
          canvas.height = Math.round(preview.videoHeight * scale);
          context.drawImage(preview, 0, 0, canvas.width, canvas.height);
          const frame = context.getImageData(0, 0, canvas.width, canvas.height);
          const result = decode(frame.data, frame.width, frame.height);
          if (result?.data) {
            setCode(result.data.slice(0, 80));
            setCamera(false);
          }
        }, 200);
      } catch {
        if (active) {
          setError("Camera unavailable. Enter the confirmation code instead.");
          setCamera(false);
        }
      }
    }
    void start();
    return () => {
      active = false;
      clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [camera]);

  async function checkIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setNotice("");
    setError("");
    const fallback = "We couldn’t check in that ticket. Please try again.";
    try {
      const { name, alreadyCheckedIn } = await requestJson<{ name: string; alreadyCheckedIn: boolean }>(
        eventApi(`events/${slug}/scan`, desk),
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) },
        fallback,
      );
      setNotice(`${name} ${alreadyCheckedIn ? "is already checked in." : "checked in."}`);
      setCode("");
      router.refresh();
    } catch (failure) {
      setError(requestErrorMessage(failure, fallback));
    } finally {
      setPending(false);
    }
  }

  return (
    <details className="space-y-3 rounded-2xl border border-slate-900/10 bg-white/80 p-4">
      <summary className="cursor-pointer font-medium">Scan a ticket or enter a code</summary>
      <Button type="button" variant="outline" onClick={() => { setError(""); setCamera(!camera); }}>
        {camera ? "Close camera" : "Open camera"}
      </Button>
      {camera ? <video ref={video} muted playsInline className="max-h-64 rounded-xl" aria-label="Ticket camera preview" /> : null}
      <form onSubmit={checkIn} className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm">
          Confirmation code
          <Input value={code} onChange={(event) => setCode(event.target.value)} maxLength={80} required />
        </label>
        <Button disabled={pending || !code.trim()}>Check in ticket</Button>
      </form>
      {notice ? <p role="status" className="text-sm text-green-800">{notice}</p> : null}
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
    </details>
  );
}
