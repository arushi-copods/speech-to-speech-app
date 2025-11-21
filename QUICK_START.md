# Quick Start Guide - OpenAI Speech-to-Speech

## Setup (2 minutes)

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Add OpenAI API key:**
   Create `.env` file:
   ```env
   VITE_OPENAI_API_KEY=sk-your-key-here
   ```
   Get key from: https://platform.openai.com/api-keys

3. **Run the app:**
   ```bash
   npm run dev
   ```

4. **Start using:**
   - Click "Start Listening"
   - Grant microphone permission
   - Speak naturally!

## How It Works

```
You Speak → Whisper (STT) → GPT (Chat) → TTS (Speech) → Avatar Reacts
```

### Step-by-Step:

1. **Microphone Recording** (3-second chunks)
   - Browser captures audio via `getUserMedia()`
   - MediaRecorder creates WebM audio chunks

2. **Whisper Transcription**
   - Audio sent to OpenAI Whisper API
   - Returns transcribed text
   - Code: `src/useWhisperTranscription.ts`

3. **GPT Response**
   - Transcribed text sent to OpenAI GPT-4o-mini
   - Returns conversational response
   - Code: `src/App.tsx` → `callLLM()`

4. **Text-to-Speech**
   - GPT response sent to OpenAI TTS API
   - Returns MP3 audio
   - Code: `src/App.tsx` → `playResponse()`

5. **Avatar Animation**
   - Audio analyzed via Web Audio API
   - Avatar shader reacts to frequencies
   - Code: `src/useTtsAnalyser.ts` + `src/AvatarShaderPlane.tsx`

## API Usage Example

### Whisper Transcription:
```typescript
const formData = new FormData();
formData.append('file', audioFile);
formData.append('model', 'whisper-1');
formData.append('language', 'en');

const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
  method: 'POST',
  headers: {
    'Authorization': `Bearer ${apiKey}`,
  },
  body: formData,
});
```

### GPT Chat:
```typescript
const response = await fetch('https://api.openai.com/v1/chat/completions', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${apiKey}`
  },
  body: JSON.stringify({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: 'You are a helpful voice assistant.' },
      { role: 'user', content: userMessage }
    ],
    max_tokens: 150,
    temperature: 0.7
  })
});
```

### TTS:
```typescript
const response = await fetch('https://api.openai.com/v1/audio/speech', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${apiKey}`,
  },
  body: JSON.stringify({
    model: 'tts-1',
    voice: 'alloy',
    input: text,
  }),
});
```

## File Structure

- `src/App.tsx` - Main component, orchestrates workflow
- `src/useWhisperTranscription.ts` - Whisper API integration
- `src/useTtsAnalyser.ts` - Audio analysis for avatar
- `src/AvatarShaderPlane.tsx` - 3D avatar visualization

## Troubleshooting

**"OpenAI API key required"**
- Check `.env` file exists and has `VITE_OPENAI_API_KEY`
- Restart dev server after adding key

**"Microphone permission denied"**
- Click browser's lock icon → Site settings → Microphone → Allow

**"No transcription"**
- Check browser console for errors
- Verify API key is valid
- Check internet connection

**"Avatar not animating"**
- Check browser console for audio errors
- Ensure audio isn't muted
- Try clicking on page to unlock audio

## Cost Estimate

Per conversation turn (~3 seconds):
- Whisper: ~$0.00003
- GPT: ~$0.0001
- TTS: ~$0.0004
- **Total: ~$0.0005 per turn**

Very affordable for real-time conversations!

## Next Steps

- Read `WORKFLOW.md` for detailed technical documentation
- Read `SETUP.md` for complete setup instructions
- Customize avatar shader in `src/fragmentShader.glsl`
- Adjust TTS voice in `src/App.tsx` → `playResponse()`

