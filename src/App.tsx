// src/App.tsx
import { useState, useEffect, useRef, Suspense } from 'react'
import { Canvas, extend } from '@react-three/fiber'
import { KTX2Loader } from 'three-stdlib'
// import AvatarShaderPlane from './AvatarShaderPlane'
import { useMicRecorder } from './useMicRecorder'
import './App.css'
import AvatarCharacterPlane from './AvatarCharacterPlane'
import { useAudioLevel } from './useAudioLevel'

// Extend Three.js with KTX2Loader
extend({ KTX2Loader })
//comment check

function App() {
  const [isListening, setIsListening] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [isSpeaking, setIsSpeaking] = useState(false)
  const selectedLanguage = 'en-US'
  const [selectedVoice, setSelectedVoice] = useState<SpeechSynthesisVoice | null>(null)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [volume, setVolume] = useState(1)
  const [rate, setRate] = useState(1)
  const [pitch, setPitch] = useState(1)
  const [conversation, setConversation] = useState<Array<{ role: string; content: string }>>([])
  const [isThinking, setIsThinking] = useState(false)
  const [status, setStatus] = useState('Idle')
  const [ktx2Ready, setKtx2Ready] = useState(false)

  const audioRef = useRef<HTMLAudioElement>(null)
  // Fix: Pass audioRef as RefObject<HTMLAudioElement> to useAudioLevel
  const mouthLevel = useAudioLevel(audioRef as React.RefObject<HTMLAudioElement>) // value between 0–1

  const openaiKey = import.meta.env.VITE_OPENAI_API_KEY
  
  // Set up KTX2 loader globally before Canvas initializes
  useEffect(() => {
    const setupKTX2 = async () => {
      try {
        const ktx2Loader = new KTX2Loader().setTranscoderPath('/basis/')
        ;(window as any).__ktx2Loader = ktx2Loader
        console.log('✅ KTX2 Loader pre-configured (local /basis/)')
        setKtx2Ready(true)
      } catch (err) {
        console.error('KTX2 setup failed:', err)
        setKtx2Ready(true) // Continue anyway
      }
    }
    setupKTX2()
  }, [])

  // ---- Microphone recording using your hook ----
  const { isRecording, startRecording, stopRecording } = useMicRecorder(
    async (blob: Blob) => {
      try {
        setStatus('Transcribing...')
        const text = await transcribeWithWhisper(blob)

        if (!text) {
          setStatus('Heard nothing (empty transcription)')
          return
        }

        setTranscript(text)
        setStatus('Thinking...')
        await handleUserMessage(text)
      } catch (err: any) {
        console.error('Transcription error:', err)
        setStatus(`Transcription error: ${err.message || 'Unknown error'}`)
      }
    },
    (errorMessage) => {
      console.error('Mic error:', errorMessage)
      setStatus(errorMessage)
    }
  )

  // Sync UI state with recording state
  useEffect(() => {
    setIsListening(isRecording)
    if (isRecording) {
      setStatus('Listening...')
    }
  }, [isRecording])

  // Load available voices (for optional browser SpeechSynthesis)
  useEffect(() => {
    const loadVoices = () => {
      const availableVoices = window.speechSynthesis.getVoices()
      setVoices(availableVoices)

      const defaultVoice =
        availableVoices.find((voice) =>
          voice.lang.startsWith(selectedLanguage.split('-')[0])
        ) || availableVoices[0]

      if (defaultVoice && !selectedVoice) {
        setSelectedVoice(defaultVoice)
      }
    }

    loadVoices()
    window.speechSynthesis.onvoiceschanged = loadVoices

    return () => {
      window.speechSynthesis.onvoiceschanged = null
    }
  }, [selectedLanguage, selectedVoice])

  // ---- Whisper transcription (OpenAI only) ----
  const transcribeWithWhisper = async (audioBlob: Blob): Promise<string> => {
    if (!openaiKey) {
      throw new Error('OpenAI API key not provided (VITE_OPENAI_API_KEY)')
    }

    console.log(`📤 Sending audio to Whisper: ${audioBlob.size} bytes`)

    const audioFile = new File([audioBlob], 'audio.webm', {
      type: audioBlob.type || 'audio/webm',
    })

    const formData = new FormData()
    formData.append('file', audioFile)
    formData.append('model', 'whisper-1')
    formData.append('language', selectedLanguage.split('-')[0]) // 'en' from 'en-US'

    const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${openaiKey}`,
      },
      body: formData,
    })

    if (!response.ok) {
      const errText = await response.text().catch(() => '')
      throw new Error(`Whisper error ${response.status}: ${errText}`)
    }

    const data = await response.json()
    console.log('📝 Whisper response:', data)

    return (data.text || '').trim()
  }

  // ---- LLM Call (OpenAI only) ----
  const callLLM = async (
    messages: Array<{ role: string; content: string }>
  ): Promise<string> => {
    const userMessage = messages[messages.length - 1].content

    if (!openaiKey) {
      return `I heard: "${userMessage}". Please add VITE_OPENAI_API_KEY to .env for full speech-to-speech functionality.`
    }

    try {
      console.log('💰 Using OpenAI for chat completion...')
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            {
              role: 'system',
              content:
                'You are a helpful voice assistant. Keep responses concise and conversational (under 50 words).',
            },
            ...messages,
          ],
          max_tokens: 150,
          temperature: 0.7,
        }),
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        console.warn('OpenAI API error:', response.status, errorData)
        return `I heard: "${userMessage}". API error ${response.status}.`
      }

      const data = await response.json()
      const content = data.choices?.[0]?.message?.content
      if (content) {
        console.log('✅ OpenAI response received')
        return content
      }

      return `I heard: "${userMessage}". No content in response.`
    } catch (error) {
      console.error('OpenAI failed:', error)
      return `I heard: "${userMessage}". Error contacting OpenAI.`
    }
  }

  // ---- Handle user message end-to-end ----
  const handleUserMessage = async (userMessage: string) => {
    try {
      setIsThinking(true)

      const newConversation = [...conversation, { role: 'user', content: userMessage }]
      setConversation(newConversation)

      const reply = await callLLM(newConversation)

      setConversation([...newConversation, { role: 'assistant', content: reply }])

      setStatus('Speaking...')
      await playResponse(reply)
      setStatus('Idle')
    } catch (error) {
      console.error('Error handling message:', error)
      setStatus('Error during reply')
    } finally {
      setIsThinking(false)
    }
  }

  // ---- Minimal TTS playback using OpenAI → <audio> ----
  const playResponse = async (text: string): Promise<void> => {
    if (!text.trim() || !audioRef.current) return

    setIsSpeaking(true)

    try {
      if (!openaiKey) {
        console.error('No OpenAI key for TTS')
        setIsSpeaking(false)
        return
      }

      console.log('💰 Using OpenAI TTS...')
      const res = await fetch('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: 'tts-1',
          voice: 'alloy',
          input: text,
        }),
      })

      if (!res.ok) {
        console.error('OpenAI TTS error:', res.status, await res.text())
        setIsSpeaking(false)
        return
      }

      const arrayBuffer = await res.arrayBuffer()
      const blob = new Blob([arrayBuffer], { type: 'audio/mpeg' })
      const url = URL.createObjectURL(blob)

      const el = audioRef.current
      el.src = url
      el.muted = false
      el.volume = volume
      el.preload = 'auto'

      el.onended = () => {
        console.log('✅ TTS playback ended')
        URL.revokeObjectURL(url)
        setIsSpeaking(false)
      }

      el.onerror = (e) => {
        console.error('❌ TTS playback error:', e)
        URL.revokeObjectURL(url)
        setIsSpeaking(false)
      }

      const startPlayback = async () => {
        try {
          console.log('▶️ Calling audio.play()...')
          await el.play()
          console.log('✅ Audio is playing')
        } catch (err) {
          console.error('❌ play() failed:', err)
          setStatus('Audio blocked: click the play button on the player')
        }
      }

      if (el.readyState >= 2) {
        startPlayback()
      } else {
        el.oncanplay = startPlayback
        el.load()
      }
    } catch (err) {
      console.error('TTS error:', err)
      setIsSpeaking(false)
    }
  }

  // ---- UI actions ----
  const toggleListening = () => {
    if (!openaiKey) {
      setStatus('⚠️ OpenAI API key required. Add VITE_OPENAI_API_KEY to .env')
      return
    }

    if (isListening) {
      stopRecording()
      setStatus('Paused')
    } else {
      startRecording()
      setStatus('Listening...')
    }
  }

  const speak = async () => {
    if (!transcript.trim()) return

    window.speechSynthesis.cancel()
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
    }

    await playResponse(transcript)
  }

  const clearTranscript = () => {
    setTranscript('')
    setConversation([])
  }

  const testMicrophone = async () => {
    try {
      setStatus('Testing microphone...')
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      setStatus('✅ Microphone works! Now use Start Listening.')
      stream.getTracks().forEach((t) => t.stop())
    } catch (err: any) {
      console.error('Microphone test failed:', err)
      let msg = 'Microphone test failed: '
      if (err.name === 'NotAllowedError') {
        msg +=
          'Permission denied. Click the 🔒 icon → Site settings → Microphone → Allow, then reload.'
      } else if (err.name === 'NotFoundError') {
        msg += 'No microphone detected.'
      } else if (err.name === 'NotReadableError') {
        msg += 'Microphone is in use by another app.'
      } else {
        msg += err.message || err.name || 'Unknown error'
      }
      setStatus(msg)
    }
  }

  return (
    <div className="app">
      {/* 🔊 Audio element – you can hide controls later if you want */}
      <audio
        ref={audioRef}
        controls
        style={{ position: 'fixed', bottom: 10, left: 10, zIndex: 9999 }}
      />

      {/* Avatar */}
      <div className="avatar-container">
        {ktx2Ready && <Canvas
          orthographic
          camera={{
            position: [10, 1.2, 10],
            zoom: 12,
            near: 0.1,
            far: 100,
          }}
          gl={{ 
            alpha: false, 
            antialias: true,
          }}
          onCreated={({ gl }) => {
            // Configure KTX2 loader for compressed textures (local transcoder)
            const existing = (window as any).__ktx2Loader as KTX2Loader | undefined
            const ktx2Loader =
              existing ??
              new KTX2Loader().setTranscoderPath('/basis/')

            ktx2Loader.detectSupport(gl)
            ;(window as any).__ktx2Loader = ktx2Loader
          }}
        >
          <Suspense fallback={null}>
            <AvatarCharacterPlane mouthOpen={mouthLevel} />
          </Suspense>
        </Canvas>}
      </div>

      {/* UI Overlay */}
      <div className="ui-overlay">
        <div className="container">
          <header>
            <h1>Voice AI Avatar</h1>
            <p className="subtitle">Speak naturally and watch the avatar respond</p>
          </header>

          <div className="controls-section">
            <div className="control-group">
              <label htmlFor="language">Language</label>
              <select id="language" value={selectedLanguage} disabled>
                <option value="en-US">English (US)</option>
              </select>
            </div>
            <div className="control-group">
              <label htmlFor="voice">Voice</label>
              <select
                id="voice"
                value={selectedVoice?.name || ''}
                onChange={(e) => {
                  const voice = voices.find((v) => v.name === e.target.value)
                  if (voice) setSelectedVoice(voice)
                }}
              >
                {voices.map((voice, index) => (
                  <option key={`${voice.name}-${voice.lang}-${index}`} value={voice.name}>
                    {voice.name} ({voice.lang})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="audio-controls">
            <div className="slider-group">
              <label>Volume: {Math.round(volume * 100)}%</label>
              <input
                type="range"
                min="0"
                max="1"
                step="0.1"
                value={volume}
                onChange={(e) => setVolume(parseFloat(e.target.value))}
              />
            </div>
            <div className="slider-group">
              <label>Rate: {rate.toFixed(1)}x</label>
              <input
                type="range"
                min="0.5"
                max="2"
                step="0.1"
                value={rate}
                onChange={(e) => setRate(parseFloat(e.target.value))}
              />
            </div>
            <div className="slider-group">
              <label>Pitch: {pitch.toFixed(1)}x</label>
              <input
                type="range"
                min="0.5"
                max="2"
                step="0.1"
                value={pitch}
                onChange={(e) => setPitch(parseFloat(e.target.value))}
              />
            </div>
          </div>

          <div className="action-buttons">
            <button
              className={`listen-btn ${isListening ? 'active' : ''}`}
              onClick={toggleListening}
              disabled={isSpeaking || isThinking}
            >
              {isListening && <span className="pulse"></span>}
              {isListening ? 'Stop Listening' : 'Start Listening'}
            </button>
            <button
              className="speak-btn"
              onClick={speak}
              disabled={!transcript.trim() || isSpeaking || isThinking || isListening}
            >
              Speak
            </button>
            <button
              className="record-btn"
              onClick={testMicrophone}
              disabled={isSpeaking || isThinking}
              title="Test microphone access directly"
            >
              Test Mic
            </button>
          </div>

          <div className="transcript-section">
            <div className="transcript-header">
              <h2>Transcript</h2>
              <button
                className="clear-btn"
                onClick={clearTranscript}
                disabled={!transcript.trim()}
              >
                Clear
              </button>
            </div>
            <div className="transcript-box">
              {transcript ? (
                transcript
              ) : (
                <span className="placeholder">Your speech will appear here...</span>
              )}
            </div>
          </div>

          <div className="status">
            <div
              className={`status-item ${isListening ? 'listening' : ''} ${
                isSpeaking ? 'speaking' : ''
              } ${isThinking ? 'recording' : ''}`}
            >
              <span className="status-dot"></span>
              <span>{status}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default App
