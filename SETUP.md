# Voice AI Avatar Setup

This app is a voice-activated AI assistant with an animated shader avatar that reacts to speech in real-time.

## How it works

1. **You speak** → OpenAI Whisper API transcribes your voice
2. **Text sent to GPT** → Gets intelligent response from OpenAI
3. **Response spoken back** → OpenAI TTS with avatar animation
4. **Avatar reacts** → Mouth moves and glows based on audio

## Setup

### 1. Install dependencies
```bash
npm install
```

### 2. Add OpenAI API Key (required for full functionality)

Create a `.env` file in the project root:

```env
VITE_OPENAI_API_KEY=sk-your-api-key-here
```

Get your API key from: https://platform.openai.com/api-keys

**The OpenAI API key is required for:**
- Speech-to-text transcription (Whisper)
- Chat completion (GPT)
- Text-to-speech (TTS)

**Without an API key**, the app cannot function. You can add fallback API keys (Groq, Together AI) for chat completion, but Whisper and TTS require OpenAI.

### 3. Run the app
```bash
npm run dev
```

### 4. Grant microphone permission
When the app loads, your browser will ask for microphone permission. Click "Allow".

## Usage

1. Click **"Start Listening"** button
2. Grant microphone permission when prompted
3. Speak naturally - the app will:
   - Record your speech in 3-second chunks
   - Transcribe using OpenAI Whisper
   - Get AI response from OpenAI GPT
   - Speak back using OpenAI TTS
   - Animate the avatar based on audio

**Example conversations:**
- **"What's the weather like?"** → GPT responds
- **"Tell me a joke"** → GPT responds
- **"Explain quantum physics"** → GPT responds

The avatar will animate its mouth and glow while speaking!

## Status Indicators

At the bottom of the screen:
- 🔵 **Blue dot** = Listening for your voice
- 🟡 **Yellow dot** = Thinking (GPT processing)
- 🟢 **Green dot** = Speaking (avatar animating)

## Customization

### Change the avatar shader
Edit `src/AvatarShaderPlane.tsx` - replace the `fragmentShader` with your own GLSL code.

### Use a different LLM
Edit the `callLLM` function in `src/App.tsx` to call any API you want (Claude, Gemini, local models, etc.)

### Adjust voice settings
In `src/App.tsx`, modify:
- `volume` - How loud (0-1)
- `rate` - How fast (0.5-2)
- `pitch` - Voice pitch (0.5-2)

## Troubleshooting

**"I hear nothing"** → Check browser audio isn't muted, volume is up

**"It's not listening"** → Check microphone permissions in browser settings

**"It just echoes back"** → Make sure your OpenAI API key is correctly set in `.env` and restart the dev server

**"No avatar visible"** → Check browser console for errors, refresh page

## Browser Support

Works best in:
- ✅ Chrome/Edge (full support)
- ✅ Safari (full support, may need user interaction for audio)
- ⚠️ Firefox (works but may have audio context issues)

## Technical Details

- **Transcription**: OpenAI Whisper API (processes 3-second audio chunks)
- **Chat**: OpenAI GPT-4o-mini (with fallbacks to Groq/Together AI)
- **TTS**: OpenAI TTS API (with fallback to Groq TTS or synthetic audio)
- **Avatar**: React Three Fiber with custom GLSL shaders

See `WORKFLOW.md` for complete technical documentation.

