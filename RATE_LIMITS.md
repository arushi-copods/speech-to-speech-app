# Rate Limit Handling Guide

## Problem

The app was hitting OpenAI rate limits because it was making **20 requests per minute** (one every 3 seconds) to the Whisper API. OpenAI's free tier typically allows only **3-20 requests per minute (RPM)**, which caused "rate limit exceeded" errors.

## Solution

We've implemented comprehensive rate limiting and retry logic:

### 1. **Rate Limiting**
- **Request limit**: Maximum 10 requests per minute (conservative limit)
- **Request tracking**: Tracks all API requests in the last 60 seconds
- **Automatic skipping**: Skips requests if rate limit is reached
- **User feedback**: Shows clear error messages when rate limited

### 2. **Exponential Backoff Retry**
- **Automatic retries**: Up to 3 retries for rate limit errors (429)
- **Exponential backoff**: Waits 1s, 2s, 4s between retries
- **Retry-After header**: Respects OpenAI's `retry-after` header if provided
- **Smart recovery**: Automatically resumes after rate limit window expires

### 3. **Request Optimization**
- **Increased interval**: Changed from 3 seconds to 5 seconds between chunks
  - **Before**: 20 requests/minute
  - **After**: 12 requests/minute (well within limits)
- **Minimum size check**: Only transcribes audio chunks > 1KB (skips silence)
- **Overlap prevention**: Prevents multiple simultaneous transcription requests

### 4. **Error Handling**
- **429 errors**: Automatically retries with exponential backoff
- **Other errors**: Falls back to alternative APIs (Groq, Together AI)
- **User messages**: Clear error messages explaining what happened

## Code Changes

### `src/useWhisperTranscription.ts`

**Added:**
- Rate limiting tracker (10 requests/minute)
- Exponential backoff retry logic
- Request overlap prevention
- Minimum audio size check (1KB)
- Better error messages

**Changed:**
- Interval: 3 seconds → 5 seconds
- Automatic retry on 429 errors
- Skips requests when rate limited

## Rate Limits by Tier

### OpenAI Free Tier
- **Whisper**: ~3-20 RPM (varies)
- **GPT**: ~3 RPM
- **TTS**: ~3 RPM

### OpenAI Paid Tier
- **Whisper**: 50+ RPM (depends on tier)
- **GPT**: 500+ RPM (depends on tier)
- **TTS**: 50+ RPM (depends on tier)

## Current Implementation

The app now:
1. ✅ Limits to 10 requests/minute (safe for free tier)
2. ✅ Processes chunks every 5 seconds (12 requests/minute max)
3. ✅ Automatically retries on 429 errors with exponential backoff
4. ✅ Skips empty/silent audio chunks
5. ✅ Prevents overlapping requests
6. ✅ Falls back to alternative APIs when rate limited

## Troubleshooting

### "Rate limit exceeded" error

**If you see this error:**
1. **Wait 1 minute** - The rate limit resets every minute
2. **Check your tier** - Free tier has lower limits
3. **Upgrade account** - Paid tiers have higher limits
4. **Reduce usage** - The app already optimizes requests

### Still hitting limits?

**Options:**
1. **Increase interval** - Edit `useWhisperTranscription.ts` line 236:
   ```typescript
   }, 10000); // Change to 10 seconds (6 requests/minute)
   ```

2. **Reduce rate limit** - Edit line 11:
   ```typescript
   const REQUEST_LIMIT_PER_MINUTE = 5; // More conservative
   ```

3. **Add voice activity detection** - Only transcribe when speech detected (advanced)

## Best Practices

1. **Monitor usage**: Check OpenAI dashboard for usage stats
2. **Use paid tier**: For production apps, upgrade to paid tier
3. **Batch requests**: Group multiple transcriptions when possible
4. **Cache results**: Don't re-transcribe the same audio
5. **Handle errors gracefully**: Always have fallback options

## Testing Rate Limits

To test rate limiting:
1. Start recording
2. Speak continuously for 2+ minutes
3. Watch console for rate limit messages
4. Verify automatic retry works
5. Check that app continues after rate limit window

## Future Improvements

- [ ] Voice Activity Detection (VAD) - Only transcribe when speech detected
- [ ] Request queuing - Queue requests instead of skipping
- [ ] Adaptive intervals - Adjust interval based on rate limit responses
- [ ] Usage monitoring - Track and display API usage
- [ ] User-configurable limits - Let users set their own rate limits

