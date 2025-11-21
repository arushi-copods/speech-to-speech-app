// src/useAudioLevel.ts
import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

export function useAudioLevel(audioRef: RefObject<HTMLAudioElement>) {
  const [level, setLevel] = useState(0) // 0–1

  const audioContextRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null)
  const rafRef = useRef<number | null>(null)

  useEffect(() => {
    const el = audioRef.current
    if (!el) return

    const onPlay = async () => {
      if (!audioContextRef.current) {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
        audioContextRef.current = new AudioCtx()
      }
      const ctx = audioContextRef.current!

      if (ctx.state === 'suspended') {
        try {
          await ctx.resume()
        } catch {
          // ignore – will resume on next user gesture
        }
      }

      if (!analyserRef.current) {
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 1024
        analyser.smoothingTimeConstant = 0.3; // was 0.8 → much quicker attack
        analyserRef.current = analyser
      }

      const analyser = analyserRef.current!

      if (!sourceRef.current) {
        const srcNode = ctx.createMediaElementSource(el)
        sourceRef.current = srcNode
        srcNode.connect(analyser)
        analyser.connect(ctx.destination)
      }

      if (rafRef.current == null) {
        const dataArray = new Uint8Array(analyser.frequencyBinCount)

        const tick = () => {
          analyser.getByteFrequencyData(dataArray)

          let sum = 0
          for (let i = 0; i < dataArray.length; i++) sum += dataArray[i]
          const avg = sum / dataArray.length // 0–255
          let normalized = avg / 255 // 0–1

          // keep a bit of shaping but not too strong
          normalized = Math.pow(normalized, 1.2)

          // fast attack, slower release
          setLevel((prev) => {
            const attack = 0.2   // how fast it goes UP
            const release = 0.7  // how fast it goes DOWN
            if (normalized > prev) {
              return prev * attack + normalized * (1 - attack)
            } else {
              return prev * release + normalized * (1 - release)
            }
          })

          rafRef.current = requestAnimationFrame(tick)
        }

        tick()
      }
    }

    el.addEventListener('play', onPlay)

    return () => {
      el.removeEventListener('play', onPlay)
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    }
  }, [audioRef])

  return level
}
