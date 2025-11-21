import type { RefObject } from "react";
import { useEffect, useState } from "react";

// Store audio context globally to prevent multiple connections
const audioContextMap = new WeakMap<HTMLAudioElement, {
  context: AudioContext;
  source: MediaElementAudioSourceNode;
  analyser: AnalyserNode;
}>();

// Export function to get AudioContext from audio element
export function getAudioContextFromElement(audioEl: HTMLAudioElement | null): AudioContext | null {
  if (!audioEl) return null;
  const existing = audioContextMap.get(audioEl);
  return existing?.context || null;
}

export function useTtsAnalyser(
  audioRef: RefObject<HTMLAudioElement | null>
): AnalyserNode | null {
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);

  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl) {
      setAnalyser(null);
      return;
    }

    // Check if we already have a connection for this element
    // This prevents the "already connected" error in React StrictMode
    const existing = audioContextMap.get(audioEl);
    if (existing) {
      // Reuse existing analyser
      setAnalyser(existing.analyser);
      return;
    }

    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const source = audioCtx.createMediaElementSource(audioEl);
      const analyserNode = audioCtx.createAnalyser();
      
      analyserNode.fftSize = 2048;
      source.connect(analyserNode);
      analyserNode.connect(audioCtx.destination);

      // Store in WeakMap for reuse (prevents multiple connections to same element)
      audioContextMap.set(audioEl, {
        context: audioCtx,
        source,
        analyser: analyserNode,
      });

      setAnalyser(analyserNode);
    } catch (error) {
      // If element is already connected, try to get from WeakMap
      const existing = audioContextMap.get(audioEl);
      if (existing) {
        setAnalyser(existing.analyser);
      } else {
        console.warn('Failed to create audio analyser:', error);
        setAnalyser(null);
      }
    }

    // No cleanup - we want to keep the connection alive for the lifetime of the element
    // The WeakMap will automatically clean up when the element is garbage collected
  }, [audioRef]);

  return analyser;
}
