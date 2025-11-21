// src/useMicRecorder.ts
import { useRef, useState } from 'react'

export function useMicRecorder(
  onStop: (blob: Blob) => void,
  onError?: (error: string) => void
) {
  const [isRecording, setIsRecording] = useState(false)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])

  const startRecording = async () => {
    if (isRecording) return
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : undefined,
      })
      mediaRecorderRef.current = mr
      chunksRef.current = []

      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }

      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' })
        mr.stream.getTracks().forEach((t) => t.stop())
        onStop(blob)
      }

      mr.start()
      setIsRecording(true)
    } catch (err: any) {
      console.error('getUserMedia / MediaRecorder error', err)
      setIsRecording(false)

      let errorMessage = 'Microphone access denied.'

      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        errorMessage =
          'Microphone permission denied. Click the 🔒 icon in the address bar → Site settings → Microphone → Allow, then reload.'
      } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
        errorMessage = 'No microphone found. Please connect a microphone.'
      } else if (err?.name === 'NotReadableError' || err?.name === 'TrackStartError') {
        errorMessage =
          'Microphone is being used by another app. Please close other apps using the mic.'
      } else if (err?.message) {
        errorMessage = `Microphone error: ${err.message}`
      }

      if (onError) {
        onError(errorMessage)
      } else {
        console.error(errorMessage)
      }
    }
  }

  const stopRecording = () => {
    if (!isRecording || !mediaRecorderRef.current) return
    mediaRecorderRef.current.stop()
    setIsRecording(false)
  }

  return { isRecording, startRecording, stopRecording }
}
