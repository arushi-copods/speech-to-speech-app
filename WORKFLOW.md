# Speech-to-Speech Real-Time Conversation Workflow

This document describes the complete workflow of the speech-to-speech application using OpenAI APIs.

## Overview

The application provides real-time speech-to-speech conversation using:
- **OpenAI Whisper API** for speech-to-text transcription
- **OpenAI GPT** for chat completion
- **OpenAI TTS** for text-to-speech synthesis
- **3D Avatar** that reacts to audio in real-time

## Complete Workflow

### 1. User Speaks → Audio Recording

**Component:** `useWhisperTranscription` hook

- User clicks "Start Listening" or grants microphone permission
- Browser requests microphone access via `getUserMedia()`
- `MediaRecorder` starts recording audio chunks
- Audio is recorded in WebM format with:
  - Echo cancellation enabled
  - Noise suppression enabled
  - Auto gain control enabled
  - 128kbps bitrate

**Code Location:** `src/useWhisperTranscription.ts`

```typescript
const stream = await navigator.mediaDevices.getUserMedia({
  audio: {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  },
})
```

### 2. Audio Chunks → Whisper Transcription

**Component:** `useWhisperTranscription` hook

- Every 3 seconds, accumulated audio chunks are:
  1. Stopped from recording
  2. Converted to a Blob
  3. Sent to OpenAI Whisper API
  4. Recording restarts for next chunk

**API Call:**
```typescript
const transcription = await openai.audio.transcriptions.create({
  file: audioFile,
  model: 'whisper-1',
  language: 'en', // or detected language
})
```

**Code Location:** `src/useWhisperTranscription.ts` → `transcribeAudio()`

### 3. Transcription → User Message

**Component:** `App.tsx` → `onTranscript` callback

- When Whisper returns final transcription:
  - Text is displayed in transcript box
  - Status updates to "Thinking..."
  - `handleUserMessage()` is called with the transcribed text

**Code Location:** `src/App.tsx` → `useWhisperTranscription` callback

### 4. User Message → GPT Response

**Component:** `App.tsx` → `callLLM()` function

**Priority Order:**
1. **OpenAI GPT** (prioritized for speech-to-speech workflow)
   - Model: `gpt-4o-mini`
   - Max tokens: 150
   - Temperature: 0.7
   - System prompt: "You are a helpful voice assistant. Keep responses concise and conversational (under 50 words)."

2. **Fallback to Groq** (if OpenAI fails or rate-limited)
3. **Fallback to Together AI** (if Groq fails)

**API Call:**
```typescript
const response = await fetch('https://api.openai.com/v1/chat/completions', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${openaiKey}`
  },
  body: JSON.stringify({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: '...' },
      ...conversationHistory
    ],
    max_tokens: 150,
    temperature: 0.7
  })
})
```

**Code Location:** `src/App.tsx` → `callLLM()`

### 5. GPT Response → Text-to-Speech

**Component:** `App.tsx` → `playResponse()` function

**Priority Order:**
1. **OpenAI TTS** (prioritized)
   - Model: `tts-1`
   - Voice: `alloy` (can be changed to: `echo`, `fable`, `onyx`, `nova`, `shimmer`)
   - Format: MP3

2. **Fallback to Groq TTS** (if OpenAI fails)
3. **Fallback to Synthetic Audio** (always works, drives avatar)

**API Call:**
```typescript
const res = await fetch('https://api.openai.com/v1/audio/speech', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${openaiKey}`,
  },
  body: JSON.stringify({
    model: 'tts-1',
    voice: 'alloy',
    input: text,
  }),
})
```

**Code Location:** `src/App.tsx` → `playResponse()`

### 6. Audio Playback → Avatar Animation

**Component:** `useTtsAnalyser` hook + `AvatarShaderPlane`

- Audio is played through hidden `<audio>` element
- `useTtsAnalyser` connects audio to Web Audio API `AnalyserNode`
- Analyser extracts frequency data in real-time
- Avatar shader plane reacts to audio frequencies:
  - Mouth opens/closes based on volume
  - Colors pulse with audio intensity
  - Smooth animations driven by FFT analysis

**Code Locations:**
- `src/useTtsAnalyser.ts` - Audio analysis setup
- `src/AvatarShaderPlane.tsx` - Avatar visualization
- `src/fragmentShader.glsl` - Shader that reacts to audio

### 7. Response Complete → Resume Listening

**Component:** `App.tsx` → `handleUserMessage()`

- After TTS playback completes:
  - Status updates to "Listening..."
  - Recording automatically restarts
  - Cycle repeats for next user input

## Real-Time Processing

The app processes audio in **3-second chunks** for near real-time transcription:

1. **0-3s**: Recording first chunk
2. **3s**: Stop, transcribe chunk 1, restart recording
3. **3-6s**: Recording second chunk (while chunk 1 is being transcribed)
4. **6s**: Stop, transcribe chunk 2, restart recording
5. **Continue...**

This provides a balance between:
- **Real-time feel**: Users see responses quickly
- **Accuracy**: Longer chunks = better transcription quality
- **Cost efficiency**: Fewer API calls than per-second transcription

## State Management

### Key States:
- `isListening`: Whether microphone is active
- `isRecording`: Whether MediaRecorder is recording
- `isSpeaking`: Whether TTS is playing
- `isThinking`: Whether LLM is processing
- `transcript`: Current transcribed text
- `conversation`: Full conversation history

### State Flow:
```
Idle → Listening → Recording → Thinking → Speaking → Listening (loop)
```

## Error Handling

### Microphone Errors:
- `NotAllowedError`: Permission denied → User guidance
- `NotFoundError`: No microphone → Device check guidance
- `NotReadableError`: Mic in use → Close other apps

### API Errors:
- **Whisper fails**: Error message shown, recording stops
- **GPT fails**: Falls back to Groq/Together AI
- **TTS fails**: Falls back to Groq TTS or synthetic audio
- **Rate limits**: Automatic fallback to alternative APIs

## Environment Variables

Required:
```env
VITE_OPENAI_API_KEY=sk-your-key-here
```

Optional (for fallbacks):
```env
VITE_GROQ_API_KEY=gsk-your-key-here
VITE_TOGETHER_API_KEY=your-key-here
```

## File Structure

```
src/
├── App.tsx                    # Main component, orchestrates workflow
├── useWhisperTranscription.ts # Whisper API integration
├── useTtsAnalyser.ts          # Audio analysis for avatar
├── AvatarShaderPlane.tsx      # 3D avatar component
├── fragmentShader.glsl        # Avatar shader code
└── vertexShader.glsl          # Avatar geometry
```

## API Costs (OpenAI)

- **Whisper**: ~$0.006 per minute of audio
- **GPT-4o-mini**: ~$0.15 per 1M input tokens, ~$0.60 per 1M output tokens
- **TTS**: ~$15 per 1M characters

**Example cost per conversation turn:**
- 3 seconds audio → ~$0.00003 (Whisper)
- ~50 words response → ~$0.0001 (GPT)
- ~50 words TTS → ~$0.0004 (TTS)
- **Total: ~$0.0005 per turn** (very affordable!)

## Performance Optimizations

1. **Chunked Transcription**: 3-second chunks balance speed and accuracy
2. **Automatic Fallbacks**: Seamless switching between APIs
3. **Audio Context Reuse**: Single AudioContext for all audio operations
4. **Blob URL Management**: Proper cleanup to prevent memory leaks
5. **State Synchronization**: Refs prevent stale closures in async operations

## Browser Compatibility

- ✅ Chrome/Edge: Full support
- ✅ Safari: Full support (may need user interaction for audio)
- ⚠️ Firefox: Works but may have audio context issues

## Next Steps / Improvements

1. **Streaming Transcription**: Use Whisper streaming API for true real-time
2. **Voice Activity Detection**: Only transcribe when speech detected
3. **Conversation Memory**: Persist conversation history
4. **Multiple Languages**: Auto-detect and switch languages
5. **Custom Voices**: Allow user to select TTS voice
6. **Audio Effects**: Add reverb, echo, etc. to avatar audio

