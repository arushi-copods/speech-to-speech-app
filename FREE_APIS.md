# 🆓 Free Speech-to-Speech API Setup Guide

This app now supports **multiple free APIs** for real-time AI responses! No more rate limits or quota issues.

## Quick Setup (Choose One)

### Option 1: Groq (Recommended - Fastest & Free) ⚡

**Why Groq?**
- ✅ **Completely FREE** (no credit card needed)
- ✅ **Very fast** responses (optimized for speed)
- ✅ **No rate limits** on free tier
- ✅ **High quality** Llama models

**Setup:**
1. Go to https://console.groq.com
2. Sign up (free, no credit card)
3. Go to API Keys → Create API Key
4. Copy your key
5. Add to `.env`:
   ```env
   VITE_GROQ_API_KEY=gsk_your_key_here
   ```

**That's it!** The app will automatically use Groq for AI responses.

---

### Option 2: Together AI (Free Credits) 🎁

**Why Together AI?**
- ✅ **Free credits** when you sign up
- ✅ **Multiple model options**
- ✅ **Good quality** responses

**Setup:**
1. Go to https://together.ai
2. Sign up (free credits included)
3. Go to API Keys → Create API Key
4. Add to `.env`:
   ```env
   VITE_TOGETHER_API_KEY=your_key_here
   ```

---

### Option 3: Hugging Face (Completely Free, No Key Needed) 🤗

**Why Hugging Face?**
- ✅ **100% free** - no signup required for basic models
- ✅ **No API key needed** (optional for better models)
- ✅ **Open source** models

**Setup:**
1. (Optional) Go to https://huggingface.co/settings/tokens
2. Create a token (free)
3. Add to `.env` (optional):
   ```env
   VITE_HUGGINGFACE_API_KEY=your_token_here
   ```

**Note:** Works without a key, but may be slower.

---

## How It Works

The app tries APIs in this order:

1. **Groq** (if `VITE_GROQ_API_KEY` is set) - Fastest, free
2. **Hugging Face** (always tries, key optional) - Free fallback
3. **Together AI** (if `VITE_TOGETHER_API_KEY` is set) - Free credits
4. **OpenAI** (if `VITE_OPENAI_API_KEY` is set) - Paid, but best quality

If all fail, it falls back to a simple echo response.

---

## Text-to-Speech (TTS)

For TTS, the app uses (in order):
1. **Groq TTS** (if `VITE_GROQ_API_KEY` is set) - FREE, fast, no rate limits! 🆓
2. **OpenAI TTS** (if `VITE_OPENAI_API_KEY` is set and not rate-limited)
3. **Synthetic Audio** (always works, no API needed) - drives avatar visualization
4. **SpeechSynthesis** (built-in browser TTS - optional, for user to hear)

**Note:** You need to accept Groq's TTS model terms first:
- Go to https://console.groq.com
- Visit the Playground
- Select the `playai-tts` model
- Accept the terms

The avatar will react to **any** audio playing through the `<audio>` element or BufferSource!

---

## Example .env File

```env
# Free APIs (recommended)
VITE_GROQ_API_KEY=gsk_your_groq_key_here

# Optional free alternatives
VITE_TOGETHER_API_KEY=your_together_key_here
VITE_HUGGINGFACE_API_KEY=your_hf_token_here

# Paid option (fallback)
VITE_OPENAI_API_KEY=sk-your_openai_key_here
```

---

## Which Should I Use?

**For best experience:** Use **Groq** - it's free, fast, and has no rate limits!

**For maximum quality:** Use **OpenAI** (but you'll hit rate limits on free tier)

**For completely free:** Use **Hugging Face** (no key needed, but slower)

---

## Troubleshooting

**"No API key" message?**
- Add at least one free API key to `.env`
- Restart your dev server after adding keys

**Still getting rate limits?**
- Make sure you added a **Groq** key (no rate limits!)
- Check console logs to see which API is being used

**Avatar not reacting?**
- Check browser console for audio playback logs
- Make sure audio isn't muted
- The avatar reacts to any audio playing through the `<audio>` element

---

## API Comparison

| API | Free? | Speed | Quality | Rate Limits |
|-----|-------|-------|---------|-------------|
| **Groq** | ✅ Yes | ⚡⚡⚡ Very Fast | ⭐⭐⭐⭐ Great | ❌ None |
| **Together AI** | ✅ Free Credits | ⚡⚡ Fast | ⭐⭐⭐⭐ Great | ⚠️ Credit-based |
| **Hugging Face** | ✅ Yes | ⚡ Slow | ⭐⭐⭐ Good | ⚠️ Queue-based |
| **OpenAI** | ❌ Paid | ⚡⚡ Fast | ⭐⭐⭐⭐⭐ Best | ⚠️ Rate limited |

**Recommendation:** Start with **Groq** for the best free experience! 🚀

