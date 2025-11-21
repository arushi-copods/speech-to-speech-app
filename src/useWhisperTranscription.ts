import { useRef, useState, useCallback } from 'react';

interface UseWhisperTranscriptionOptions {
  onTranscript: (text: string, isFinal: boolean) => void;
  onError?: (error: Error) => void;
  apiKey?: string;
  language?: string;
}

// Simplified rate limiting: Just prevent overlapping requests and respect server's retry-after
let isTranscribing = false; // Prevent overlapping requests
let nextAllowedTime = 0; // Timestamp when next request is allowed (based on server's retry-after)

export function useWhisperTranscription({
  onTranscript,
  onError,
  apiKey,
  language = 'en',
}: UseWhisperTranscriptionOptions) {
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const intervalRef = useRef<number | null>(null);

  const transcribeAudio = useCallback(
    async (audioBlob: Blob, retryCount = 0): Promise<void> => {
      if (!apiKey) {
        const error = new Error('OpenAI API key not provided');
        onError?.(error);
        return;
      }

      // Prevent overlapping requests
      if (isTranscribing) {
        console.log('⏳ Transcription already in progress, skipping...');
        return;
      }

      // Check if server told us to wait (from previous 429 with retry-after)
      if (Date.now() < nextAllowedTime) {
        const waitMs = nextAllowedTime - Date.now();
        const waitSec = Math.ceil(waitMs / 1000);
        console.warn(`⏸️ Rate limit: please wait ${waitSec}s before next request (server requested)`);
        onError?.(new Error(`Rate limit: please wait ${waitSec}s before next request.`));
        return;
      }

      isTranscribing = true;

      try {
        console.log(`📤 Transcribing audio: ${audioBlob.size} bytes, type: ${audioBlob.type}`);
        
        // Convert blob to File for OpenAI API
        const audioFile = new File([audioBlob], 'audio.webm', {
          type: audioBlob.type || 'audio/webm',
        });

        // Use FormData to send file to OpenAI Whisper API
        const formData = new FormData();
        formData.append('file', audioFile);
        formData.append('model', 'whisper-1');
        if (language) {
          formData.append('language', language);
        }

        console.log('📡 Sending request to OpenAI Whisper API...');
        const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
          },
          body: formData,
        });

        console.log(`📥 Response status: ${response.status} ${response.statusText}`);

        // Handle rate limit errors (429) - inspect the real error message from OpenAI
        if (response.status === 429) {
          // 👇 CRITICAL: Read the actual error body from OpenAI to see what's really wrong
          let serverMessage = 'Rate limit exceeded';
          try {
            const errorData = await response.json();
            console.warn('🔍 Whisper 429 error body:', errorData);
            
            if (errorData?.error?.message) {
              serverMessage = errorData.error.message;
              console.warn('📋 OpenAI error message:', serverMessage);
            }
            
            // Log the full error structure for debugging
            if (errorData?.error) {
              console.warn('📋 Full error object:', {
                message: errorData.error.message,
                type: errorData.error.type,
                code: errorData.error.code,
                param: errorData.error.param,
              });
            }
          } catch (parseError) {
            console.warn('⚠️ Could not parse 429 error body:', parseError);
          }
          
          // Get retry-after header (in seconds) from server
          const retryAfterHeader = response.headers.get('retry-after');
          let waitTimeSeconds: number;
          
          if (retryAfterHeader) {
            // Use the server's recommended wait time
            waitTimeSeconds = Math.max(parseInt(retryAfterHeader) || 60, 60);
            console.warn(`⏸️ Rate limit exceeded. Server says wait ${waitTimeSeconds}s (retry-after header)`);
          } else {
            // Default to 60 seconds if no retry-after header
            waitTimeSeconds = 60;
            console.warn(`⏸️ Rate limit exceeded. No retry-after header, defaulting to ${waitTimeSeconds}s`);
          }
          
          // Set next allowed time based on server's recommendation
          nextAllowedTime = Date.now() + (waitTimeSeconds * 1000);
          console.log(`⏸️ Next request allowed after: ${new Date(nextAllowedTime).toLocaleTimeString()}`);
          
          isTranscribing = false;
          // Use the real server message instead of generic one
          throw new Error(serverMessage);
        }

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          const errorMessage = errorData.error?.message || `HTTP ${response.status}: ${response.statusText}`;
          
          throw new Error(errorMessage);
        }

        const data = await response.json();
        console.log('📝 Transcription response:', data);
        
        if (data.text && data.text.trim()) {
          console.log(`✅ Transcription successful: "${data.text.trim()}"`);
          onTranscript(data.text.trim(), true);
        } else {
          console.warn('⚠️ Transcription returned empty text:', data);
        }
      } catch (error: any) {
        console.error('Whisper transcription error:', error);
        
        // Only call onError for non-rate-limit errors or final retry failure
        if (!error.message?.includes('Rate limit') || retryCount >= 3) {
          onError?.(error instanceof Error ? error : new Error(error?.message || 'Transcription failed'));
        }
      } finally {
        isTranscribing = false;
      }
    },
    [onTranscript, onError, language, apiKey]
  );

  const startRecording = useCallback(async () => {
    if (isRecording) return;

    try {
      // Get microphone stream
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      streamRef.current = stream;

      // Create MediaRecorder
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : 'audio/webm'; // fallback

      const mediaRecorder = new MediaRecorder(stream, {
        mimeType,
        audioBitsPerSecond: 128000,
      });

      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
          console.log(`📊 Audio chunk received: ${event.data.size} bytes (total chunks: ${chunksRef.current.length}, total size: ${chunksRef.current.reduce((sum, chunk) => sum + chunk.size, 0)} bytes)`);
        } else {
          console.log('⚠️ Empty data chunk received');
        }
      };

      mediaRecorder.onstop = async () => {
        // When recording stops, transcribe the accumulated audio
        if (chunksRef.current.length > 0) {
          const audioBlob = new Blob(chunksRef.current, { type: mimeType });
          await transcribeAudio(audioBlob);
          chunksRef.current = [];
        }
      };

      // Start recording with timeslice to get periodic data chunks
      // timeslice: 1000ms = get data every second
      mediaRecorder.start(1000);
      setIsRecording(true);
      console.log('🎙️ Recording started with 1s timeslice, waiting for audio chunks...');

      // OPTION 1: Continuous transcription (every 60 seconds)
      // Uncomment this block for continuous real-time transcription
      // WARNING: This can hit rate limits quickly on free tier accounts
      /*
      intervalRef.current = window.setInterval(async () => {
        // Skip if already transcribing or if no audio chunks
        if (isTranscribing || pendingTranscriptionRef.current) {
          console.log('⏳ Skipping: transcription in progress or pending');
          return;
        }

        if (chunksRef.current.length === 0) {
          console.log('⏭️ No audio chunks to process');
          return;
        }

        // Check if server told us to wait
        if (Date.now() < nextAllowedTime) {
          const waitTime = Math.ceil((nextAllowedTime - Date.now()) / 1000);
          console.log(`⏸️ Rate limit: Waiting ${waitTime}s before next request...`);
          return;
        }

        if (mediaRecorder.state === 'recording' && chunksRef.current.length > 0) {
          pendingTranscriptionRef.current = true;
          
          // Stop current recording to process chunk
          mediaRecorder.stop();
          console.log('🛑 Stopped recording to process chunk');

          // Create blob from current chunks
          const audioBlob = new Blob(chunksRef.current, { type: mimeType });
          console.log(`📦 Created audio blob: ${audioBlob.size} bytes, ${chunksRef.current.length} chunks`);
          
          // Only transcribe if blob has meaningful size
          if (audioBlob.size > 500) {
            console.log('🎤 Sending audio to Whisper API...');
            await transcribeAudio(audioBlob);
          } else {
            console.log(`⏭️ Skipping small audio chunk: ${audioBlob.size} bytes (likely silence)`);
          }
          
          // Clear chunks and restart recording
          chunksRef.current = [];
          pendingTranscriptionRef.current = false;
          
          // Restart recording for next chunk
          if (streamRef.current && streamRef.current.active) {
            console.log('▶️ Restarting recording for next chunk');
            mediaRecorder.start(1000);
          } else {
            console.warn('⚠️ Stream not active, cannot restart recording');
          }
        }
      }, 60000); // Process every 60 seconds (1 request/minute - very safe)
      */

      // OPTION 2: Push-to-talk mode (default - recommended)
      // Transcription only happens when user stops recording (via stopRecording())
      // This is much safer for rate limits and is the recommended pattern
      console.log('✅ Push-to-talk mode: Transcription will happen when you stop recording');

    } catch (error: any) {
      console.error('Failed to start recording:', error);
      setIsRecording(false);
      
      let errorMessage = 'Failed to access microphone';
      if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
        errorMessage = 'Microphone permission denied. Please allow microphone access.';
      } else if (error.name === 'NotFoundError') {
        errorMessage = 'No microphone found. Please connect a microphone.';
      } else if (error.name === 'NotReadableError') {
        errorMessage = 'Microphone is being used by another app.';
      }
      
      onError?.(error instanceof Error ? error : new Error(errorMessage));
    }
  }, [isRecording, transcribeAudio, onError]);

  const stopRecording = useCallback(() => {
    if (!isRecording || !mediaRecorderRef.current) return;

    // Clear interval
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }

    // Stop recording
    if (mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }

    // Stop all tracks
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    setIsRecording(false);
  }, [isRecording]);

  return {
    isRecording,
    startRecording,
    stopRecording,
  };
}
