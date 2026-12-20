import {useEffect, useRef, useState} from 'react';
import {Loader2, Mic, MicOff, Send, Volume2, VolumeX} from 'lucide-react';
import type {AnalyzeResponse, VoiceQaTurn} from '../types';

function base64ToWavUrl(base64: string, mimeType = 'audio/wav'): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], {type: mimeType});
  return URL.createObjectURL(blob);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Unable to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

interface TumorBoardVoiceQaProps {
  analysisResult: AnalyzeResponse;
}

export function TumorBoardVoiceQa({analysisResult}: TumorBoardVoiceQaProps) {
  const [turns, setTurns] = useState<VoiceQaTurn[]>([]);
  const [textInput, setTextInput] = useState('');
  const [speakReplies, setSpeakReplies] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const createdUrlsRef = useRef<string[]>([]);

  const caseSignature = `${analysisResult.tumorBoardReport.caseId}::${analysisResult.analyzedAt}`;

  // Clean up audio object URLs on case change or unmount
  useEffect(() => {
    setTurns([]);
    setErrorMsg(null);
    for (const url of createdUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    createdUrlsRef.current = [];
  }, [caseSignature]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      for (const url of createdUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
    };
  }, []);

  const primaryGene =
    analysisResult.classifications.find((c) => c.gene && c.gene !== 'UNKNOWN')?.gene || 'TP53';

  const quickPrompts = [
    `What functional assay would upgrade the ${primaryGene} variant?`,
    'Are there FDA-approved targeted therapies supported by this case?',
    'Should we recommend germline confirmation and cascade family testing?',
    'Summarize the main evidence gaps or limitations for tumor board review.',
  ];

  const buildCaseContext = () => ({
    caseId: analysisResult.tumorBoardReport.caseId,
    assembly: analysisResult.assembly,
    headline: analysisResult.tumorBoardReport.headline,
    variants: analysisResult.classifications.slice(0, 8).map((c) => ({
      variant: c.variant,
      gene: c.gene,
      hgvs: c.hgvs,
      tier: c.tier,
      acmgCodes: c.acmgCodes,
      confidence: c.confidence,
      gnomadAf: c.gnomadAf,
      alphaGenomeMode: c.alphaGenomeMode,
      rationale: c.rationale,
    })),
  });

  const submitQuestion = async (payload: {
    question?: string;
    audioBase64?: string;
    mimeType?: string;
    fromVoice?: boolean;
  }) => {
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const response = await fetch('/api/studio/voice-qa', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          question: payload.question,
          audioBase64: payload.audioBase64,
          mimeType: payload.mimeType,
          speakResponse: speakReplies,
          caseContext: buildCaseContext(),
          history: turns.slice(-5).map((t) => ({question: t.question, answer: t.answer})),
        }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        transcript?: string;
        answer?: string;
        mimeType?: string;
        audioBase64?: string | null;
        error?: string;
      };
      if (!response.ok || !data.ok || !data.answer) {
        throw new Error(data.error || `Voice Q&A failed (${response.status})`);
      }

      let audioUrl: string | null = null;
      if (data.audioBase64) {
        audioUrl = base64ToWavUrl(data.audioBase64, data.mimeType || 'audio/wav');
        createdUrlsRef.current.push(audioUrl);
      }

      const nextTurn: VoiceQaTurn = {
        id: `${Date.now()}`,
        question: data.transcript || payload.question || 'Voice question',
        answer: data.answer,
        audioUrl,
        createdAt: new Date().toLocaleTimeString(),
        fromVoice: payload.fromVoice,
      };
      setTurns((prev) => [...prev, nextTurn]);
      setTextInput('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach Tumor Board Q&A.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleRecording = async () => {
    setErrorMsg(null);
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMsg('Microphone recording is not supported in this browser. Type your question below instead.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, {mimeType})
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, {type: recorder.mimeType || 'audio/webm'});
        if (blob.size < 300) {
          setErrorMsg('Recording was too short. Please click Speak, ask your question, then click Stop & Ask.');
          return;
        }
        try {
          const base64 = await blobToBase64(blob);
          await submitQuestion({
            audioBase64: base64,
            mimeType: blob.type || 'audio/webm',
            fromVoice: true,
          });
        } catch {
          setErrorMsg('Failed to encode microphone audio.');
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setErrorMsg('Microphone permission was denied or unavailable. You can still ask questions by typing below.');
    }
  };

  return (
    <div className="border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Interactive Voice &amp; Clinical Q&amp;A with the Tumor Board Chair
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Speak or type follow-up questions grounded strictly in this case&apos;s ACMG evidence. Voice input is transcribed and answered aloud.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSpeakReplies((prev) => !prev)}
          className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          {speakReplies ? (
            <>
              <Volume2 className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
              Spoken Replies On
            </>
          ) : (
            <>
              <VolumeX className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              Text Only
            </>
          )}
        </button>
      </div>

      {/* Starter clinical question chips */}
      <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-3">
        <p className="mb-2 text-[11px] font-medium text-slate-500">
          Suggested clinical follow-up questions:
        </p>
        <div className="flex flex-wrap gap-2">
          {quickPrompts.map((q) => (
            <button
              key={q}
              type="button"
              disabled={isSubmitting || isRecording}
              onClick={() => void submitQuestion({question: q})}
              className="cursor-pointer border border-slate-300 bg-white px-2.5 py-1 text-left text-xs text-slate-700 transition-colors hover:border-[#2563EB] hover:text-[#2563EB] disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* Conversation Log */}
      <div className="max-h-[420px] space-y-4 overflow-y-auto p-5">
        {turns.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            Click <span className="font-semibold text-slate-800">Speak Question</span> or pick a suggested prompt above to start a case-grounded Tumor Board Q&amp;A session.
          </p>
        ) : (
          turns.map((turn) => (
            <div key={turn.id} className="space-y-2.5 border-b border-slate-100 pb-4 last:border-b-0 last:pb-0">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-xs font-semibold text-slate-900">
                  Clinician{turn.fromVoice ? ' (Voice)' : ''}:{' '}
                  <span className="font-normal text-slate-800">{turn.question}</span>
                </p>
                <span className="font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
                  {turn.createdAt}
                </span>
              </div>

              <div className="border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
                <p className="font-mono text-[11px] font-semibold text-[#2563EB]">
                  Tumor Board Chair
                </p>
                <p className="text-xs leading-relaxed text-slate-800">
                  {turn.answer}
                </p>
                {turn.audioUrl && (
                  <audio controls autoPlay src={turn.audioUrl} className="h-8 w-full">
                    Your browser does not support audio playback.
                  </audio>
                )}
              </div>
            </div>
          ))
        )}

        {isSubmitting && (
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2563EB]" aria-hidden="true" />
            Consulting case evidence and synthesizing Tumor Board response…
          </div>
        )}
      </div>

      {errorMsg && (
        <div role="alert" className="border-t border-red-200 bg-red-50 px-5 py-2.5 text-xs font-medium text-red-800">
          {errorMsg}
        </div>
      )}

      {/* Voice + Text Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (textInput.trim().length >= 3 && !isSubmitting) {
            void submitQuestion({question: textInput.trim()});
          }
        }}
        className="flex flex-wrap items-center gap-2 border-t border-slate-200 bg-slate-50 p-4"
      >
        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => void handleToggleRecording()}
          className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap px-3.5 py-2 text-xs font-medium transition-colors disabled:opacity-50 ${
            isRecording
              ? 'bg-red-700 text-white hover:bg-red-800'
              : 'border border-[#2563EB] bg-white text-[#2563EB] hover:bg-blue-50'
          }`}
        >
          {isRecording ? (
            <>
              <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
              Stop &amp; Ask
            </>
          ) : (
            <>
              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
              Speak Question
            </>
          )}
        </button>

        <input
          type="text"
          value={textInput}
          onChange={(e) => setTextInput(e.target.value)}
          disabled={isSubmitting || isRecording}
          placeholder={
            isRecording
              ? 'Listening… click Stop & Ask when finished speaking'
              : 'Or type a clinical follow-up question about this case…'
          }
          aria-label="Ask Tumor Board follow-up question"
          className="min-w-[220px] flex-1 border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none disabled:bg-slate-100"
        />

        <button
          type="submit"
          disabled={isSubmitting || isRecording || textInput.trim().length < 3}
          className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap bg-[#2563EB] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          Ask Board
        </button>
      </form>
    </div>
  );
}
