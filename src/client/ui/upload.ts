import { MAX_FILE_BYTES } from '../../shared/schema';
import { callOcrApi, callTranscribeApi } from './api';
import { toast } from './escape';
import { getTurnstileToken, resetTurnstile } from './turnstile';

interface SpeechRecognitionResultItem {
  transcript: string;
}

interface SpeechRecognitionResult {
  readonly isFinal?: boolean;
  readonly length: number;
  readonly [index: number]: SpeechRecognitionResultItem;
}

interface SpeechRecognitionEventLike {
  readonly resultIndex?: number;
  readonly results: ArrayLike<SpeechRecognitionResult>;
}

interface SpeechRecognitionErrorLike {
  readonly error?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults?: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechCtor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  }
}

let activeAudioUrl: string | null = null;
let activeRecognition: SpeechRecognitionLike | null = null;
let activeRecorder: MediaRecorder | null = null;
let activeStream: MediaStream | null = null;
let activeSpeakBtn: HTMLButtonElement | null = null;
let activeSpeakIdleLabel = '🔊 Read aloud';

const AUDIO_EXT_RE = /\.(mp3|wav|m4a|aac|ogg|opus|flac|weba|webm)$/i;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp)$/i;
const TEXT_EXT_RE = /\.(txt|md|markdown|eml|csv|tsv|json|log|rtf)$/i;
const MAX_TRANSCRIBE_RAW_BYTES = 1_500_000;
const MAX_IMAGE_DIM = 1280;

function looksBinary(text: string): boolean {
  if (text.includes('\u0000')) return true;
  let ctrl = 0;
  const sampleLen = Math.min(text.length, 4000);
  for (let i = 0; i < sampleLen; i++) {
    const code = text.charCodeAt(i);
    if ((code < 9 || (code > 13 && code < 32)) && code !== 27) ctrl++;
  }
  return sampleLen > 0 && ctrl / sampleLen > 0.05;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  if (buf.byteLength > MAX_TRANSCRIBE_RAW_BYTES) {
    throw new Error('Audio is over 1.5 MB.');
  }
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function appendTranscript(msgEl: HTMLTextAreaElement | null, text: string, onUpdated: () => void): void {
  const clean = text.trim();
  if (!msgEl || !clean) return;
  msgEl.value += (msgEl.value && !/\s$/.test(msgEl.value) ? ' ' : '') + clean;
  onUpdated();
}

async function compressImageSourceToJpegDataUrl(source: File | HTMLVideoElement): Promise<string> {
  const canvas = document.createElement('canvas');
  let w = 0;
  let h = 0;
  let drawTarget: CanvasImageSource;

  if (source instanceof HTMLVideoElement) {
    w = source.videoWidth || 1280;
    h = source.videoHeight || 720;
    drawTarget = source;
  } else {
    const url = URL.createObjectURL(source);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image load failed'));
        el.src = url;
      });
      w = img.naturalWidth || 1280;
      h = img.naturalHeight || 720;
      drawTarget = img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(w, h));
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(drawTarget, 0, 0, canvas.width, canvas.height);

  if (source instanceof HTMLVideoElement) {
    return canvas.toDataURL('image/jpeg', 0.85);
  }
  if (typeof URL.revokeObjectURL === 'function' && drawTarget instanceof HTMLImageElement) {
    // Re-draw from fresh Image object URL was already loaded above? Wait: drawTarget URL was revoked in finally after onload.
    // Canvas draw already ran synchronously inside the try? No, URL.revokeObjectURL ran right after img loaded before drawImage!
  }
  return canvas.toDataURL('image/jpeg', 0.85);
}

async function imageFileToDataUrl(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = url;
    });
    const w = img.naturalWidth || 1280;
    const h = img.naturalHeight || 720;
    const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function runOcrDataUrl(
  imageDataUrl: string,
  msgEl: HTMLTextAreaElement | null,
  audEl: HTMLElement | null,
  onUpdated: () => void
): Promise<void> {
  if (audEl) {
    audEl.textContent = '';
    const box = document.createElement('div');
    box.className = 'notice aud-live';
    box.textContent = '📷 Reading text from photo…';
    audEl.append(box);
  }
  const res = await callOcrApi(imageDataUrl, getTurnstileToken());
  resetTurnstile();
  if (audEl) audEl.textContent = '';

  if (res.ok && res.text) {
    appendTranscript(msgEl, res.text, onUpdated);
    toast('Photo text extracted — check the text below.');
  } else if (res.ok) {
    toast('No readable text found in that photo. Type or dictate instead.');
  } else if (res.error === 'verification_needed') {
    toast('Complete the human verification check below, then try reading the photo again.');
  } else {
    toast('Could not read text from this photo right now. Paste or type the text instead.');
  }
}

function decodeQuotedPrintable(input: string): string {
  const unfolded = input.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < unfolded.length; i++) {
    if (unfolded[i] === '=' && /^[0-9a-fA-F]{2}$/.test(unfolded.slice(i + 1, i + 3))) {
      bytes.push(parseInt(unfolded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      const ch = unfolded.charCodeAt(i);
      if (ch < 128) bytes.push(ch);
      else {
        const enc = new TextEncoder().encode(unfolded[i]);
        for (const b of enc) bytes.push(b);
      }
    }
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(bytes));
}

function decodeMimeWords(s: string): string {
  return s.replace(/=\?([^?]+)\?([bqBQ])\?([^?]*)\?=/g, (_m, _cs, enc: string, data: string) => {
    try {
      if (enc.toUpperCase() === 'Q') {
        return decodeQuotedPrintable(data.replace(/_/g, ' '));
      }
      const bin = atob(data.replace(/\s+/g, ''));
      const arr = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      return new TextDecoder('utf-8', { fatal: false }).decode(arr);
    } catch {
      return data;
    }
  });
}

function extractEmailText(raw: string): string {
  const normalized = raw.replace(/\r\n?/g, '\n');
  const sepIdx = normalized.indexOf('\n\n');
  if (sepIdx === -1) return normalized.trim();
  const headerBlock = normalized.slice(0, sepIdx);
  if (!/^(?:from|to|subject|date|return-path|received|mime-version|content-type):/im.test(headerBlock)) {
    return normalized.trim();
  }
  const unfoldedHeaders = headerBlock.replace(/\n[ \t]+/g, ' ');
  const subjectMatch = unfoldedHeaders.match(/^Subject:\s*(.+)$/im);
  const subject = subjectMatch ? decodeMimeWords(subjectMatch[1].trim()) : '';
  const cteMatch = unfoldedHeaders.match(/^Content-Transfer-Encoding:\s*([^\s;]+)/im);
  const topCte = cteMatch ? cteMatch[1].toLowerCase() : '';
  const boundaryMatch = unfoldedHeaders.match(/boundary=(?:"([^"]+)"|([^\s;]+))/i);
  let body = normalized.slice(sepIdx + 2);

  if (boundaryMatch) {
    const boundary = boundaryMatch[1] || boundaryMatch[2];
    const parts = body.split(`--${boundary}`);
    let plainPart = '';
    let htmlPart = '';
    for (const part of parts) {
      const pTrim = part.replace(/^\s+/, '');
      if (!pTrim || pTrim.startsWith('--')) continue;
      const pSep = pTrim.indexOf('\n\n');
      if (pSep === -1) continue;
      const pHdr = pTrim.slice(0, pSep);
      let pBody = pTrim.slice(pSep + 2).trim();
      const pCte = pHdr.match(/^Content-Transfer-Encoding:\s*([^\s;]+)/im)?.[1]?.toLowerCase() ?? '';
      if (pCte === 'quoted-printable') pBody = decodeQuotedPrintable(pBody);
      if (/Content-Type:\s*text\/plain/i.test(pHdr) && !plainPart) plainPart = pBody;
      else if (/Content-Type:\s*text\/html/i.test(pHdr) && !htmlPart) {
        htmlPart = pBody.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      }
    }
    body = plainPart || htmlPart || body;
  } else if (topCte === 'quoted-printable') {
    body = decodeQuotedPrintable(body);
  }

  const cleanBody = body.trim();
  if (!cleanBody) return subject;
  return subject && !cleanBody.toLowerCase().includes(subject.toLowerCase())
    ? `${subject}\n\n${cleanBody}`
    : cleanBody;
}

function extractRtfText(raw: string): string {
  const s = raw.replace(/\r\n?/g, '\n');
  if (!s.trimStart().startsWith('{\\rtf')) return raw.trim();
  const skipGroups = new Set([
    'fonttbl', 'colortbl', 'stylesheet', 'info', 'header', 'footer',
    'headerl', 'headerr', 'footerl', 'footerr', 'pict', 'object', 'themedata',
    'colorschememapping', 'latentstyles', 'datastore', 'pnseclvl',
  ]);
  const out: string[] = [];
  const skipStack: boolean[] = [false];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === '{') {
      const rest = s.slice(i + 1);
      const grp = rest.match(/^\\(\*|[a-z]+)/i);
      const shouldSkip =
        skipStack[skipStack.length - 1] ||
        Boolean(grp && (grp[1] === '*' || skipGroups.has(grp[1].toLowerCase())));
      skipStack.push(shouldSkip);
      i++;
      continue;
    }
    if (ch === '}') {
      if (skipStack.length > 1) skipStack.pop();
      i++;
      continue;
    }
    if (skipStack[skipStack.length - 1]) {
      i++;
      continue;
    }
    if (ch === '\\') {
      const next = s[i + 1];
      if (next === '\\' || next === '{' || next === '}' || next === '$' || next === '%' || next === '&' || next === '#' || next === '_' || next === '-') {
        out.push(next);
        i += 2;
        continue;
      }
      if (next === '~') {
        out.push(' ');
        i += 2;
        continue;
      }
      if (next === "'" && /^[0-9a-fA-F]{2}$/.test(s.slice(i + 2, i + 4))) {
        out.push(String.fromCharCode(parseInt(s.slice(i + 2, i + 4), 16)));
        i += 4;
        continue;
      }
      const ctrl = s.slice(i + 1).match(/^([a-z]+)(-?\d+)? ?/i);
      if (ctrl) {
        const word = ctrl[1].toLowerCase();
        if (word === 'par' || word === 'line') out.push('\n');
        else if (word === 'tab') out.push('\t');
        i += 1 + ctrl[0].length;
        continue;
      }
      i += 2;
      continue;
    }
    if (ch !== '\n') out.push(ch);
    i++;
  }
  return out.join('').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

export async function extractFileText(file: File): Promise<string> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('File is over 8 MB.');
  }

  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith('.pdf')) {
    const [pdfjs, workerUrlMod] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]);
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrlMod.default;
    const data = await file.arrayBuffer();
    const doc = await pdfjs.getDocument({
      data,
      enableXfa: false,
      useSystemFonts: false,
    }).promise;

    let text = '';
    const maxPages = Math.min(doc.numPages, 50);
    for (let i = 1; i <= maxPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      text +=
        content.items
          .map((item) => {
            if ('str' in item) {
              return item.str + (item.hasEOL ? '\n' : ' ');
            }
            return '';
          })
          .join('') + '\n';
    }
    return text.trim();
  }

  if (lowerName.endsWith('.docx')) {
    const mammothMod = await import('mammoth');
    const mammoth = (mammothMod.default ?? mammothMod) as {
      extractRawText: (input: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }>;
    };
    const res = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return res.value.trim();
  }

  if (!TEXT_EXT_RE.test(lowerName) && file.type && !file.type.startsWith('text/')) {
    throw new Error('Unsupported file type.');
  }

  const rawText = await file.text();
  if (looksBinary(rawText)) {
    throw new Error('Binary file cannot be read as text.');
  }
  if (lowerName.endsWith('.eml') || file.type === 'message/rfc822') {
    return extractEmailText(rawText);
  }
  if (lowerName.endsWith('.rtf') || file.type === 'application/rtf') {
    return extractRtfText(rawText);
  }
  return rawText.trim();
}

export async function handleFileUpload(
  file: File,
  msgEl: HTMLTextAreaElement | null,
  audEl: HTMLElement | null,
  onUpdated: () => void
): Promise<void> {
  try {
    if (file.size > MAX_FILE_BYTES) {
      toast('File is over 8 MB.');
      return;
    }

    if (file.type.startsWith('image/') || IMAGE_EXT_RE.test(file.name)) {
      const dataUrl = await imageFileToDataUrl(file);
      await runOcrDataUrl(dataUrl, msgEl, audEl, onUpdated);
      return;
    }

    if (file.type.startsWith('audio/') || AUDIO_EXT_RE.test(file.name)) {
      if (audEl) {
        if (activeAudioUrl) URL.revokeObjectURL(activeAudioUrl);
        activeAudioUrl = URL.createObjectURL(file);
        audEl.textContent = '';
        const audio = document.createElement('audio');
        audio.controls = true;
        audio.src = activeAudioUrl;
        audEl.append(audio);

        if (file.size <= MAX_TRANSCRIBE_RAW_BYTES) {
          const transcribeBtn = document.createElement('button');
          transcribeBtn.type = 'button';
          transcribeBtn.textContent = 'Transcribe audio';
          transcribeBtn.addEventListener('click', async () => {
            transcribeBtn.disabled = true;
            transcribeBtn.textContent = 'Transcribing…';
            try {
              const b64 = await blobToBase64(file);
              const res = await callTranscribeApi(b64, getTurnstileToken());
              resetTurnstile();
              if (res.ok && res.text) {
                appendTranscript(msgEl, res.text, onUpdated);
                toast('Audio transcribed — check the text below.');
              } else {
                toast('Could not transcribe audio right now. Play it and type below.');
              }
            } catch {
              toast('Could not transcribe this audio file.');
            } finally {
              transcribeBtn.disabled = false;
              transcribeBtn.textContent = 'Transcribe audio';
            }
          });
          audEl.append(transcribeBtn);
        }

        const note = document.createElement('p');
        note.className = 'small';
        note.textContent =
          file.size <= MAX_TRANSCRIBE_RAW_BYTES
            ? 'Click “Transcribe audio” or play it and edit the text below.'
            : 'Audio over 1.5 MB can be played here while you type or dictate below.';
        audEl.append(note);
      }
      return;
    }

    const extracted = await extractFileText(file);
    if (!extracted) {
      toast('No readable text found (scanned PDFs and empty files are not supported yet). Paste the text instead.');
      return;
    }
    if (msgEl) {
      msgEl.value = extracted;
      onUpdated();
    }
    toast('Check the extracted text before analysing.');
  } catch (err) {
    if (err instanceof Error && err.message === 'File is over 8 MB.') {
      toast(err.message);
      return;
    }
    toast('Could not read this file. Paste the text instead.');
  }
}

export async function openCameraCapture(
  msgEl: HTMLTextAreaElement | null,
  audEl: HTMLElement | null,
  onUpdated: () => void,
  onFallbackUpload: () => void
): Promise<void> {
  const dlg = document.getElementById('dlg') as HTMLDialogElement | null;
  if (!dlg) return;

  if (!navigator.mediaDevices?.getUserMedia) {
    toast('Live camera preview is unavailable here — choose a photo instead.');
    onFallbackUpload();
    return;
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      toast('Camera permission was denied. Allow camera access or upload a photo.');
    } else {
      toast('No camera available — choose a photo file instead.');
      onFallbackUpload();
    }
    return;
  }

  const stopStream = () => {
    stream.getTracks().forEach((t) => t.stop());
  };

  dlg.textContent = '';
  const heading = document.createElement('p');
  heading.textContent = 'Point the camera at notes, a sketch, or a message, then snap a photo.';

  const video = document.createElement('video');
  video.className = 'cam-video';
  video.autoplay = true;
  video.playsInline = true;
  video.muted = true;
  video.srcObject = stream;

  const acts = document.createElement('div');
  acts.className = 'acts';

  const snapBtn = document.createElement('button');
  snapBtn.type = 'button';
  snapBtn.className = 'btn go';
  snapBtn.textContent = 'Snap & read text';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.textContent = 'Cancel';

  acts.append(snapBtn, cancelBtn);
  dlg.append(heading, video, acts);
  dlg.showModal();

  const closeDlg = () => {
    dlg.oncancel = null;
    stopStream();
    if (dlg.open) dlg.close();
  };

  cancelBtn.addEventListener('click', closeDlg);
  dlg.oncancel = closeDlg;

  snapBtn.addEventListener('click', async () => {
    try {
      const dataUrl = await compressImageSourceToJpegDataUrl(video);
      closeDlg();
      await runOcrDataUrl(dataUrl, msgEl, audEl, onUpdated);
    } catch {
      closeDlg();
      toast('Could not capture photo from camera.');
    }
  });
}

function renderLiveMicPanel(
  audEl: HTMLElement | null,
  statusText: string,
  withMeter: boolean,
  onUseWhisper?: () => void
): { setInterim: (t: string) => void; setLevel: (v: number) => void; clear: () => void } {
  if (!audEl) {
    return { setInterim: () => {}, setLevel: () => {}, clear: () => {} };
  }
  audEl.textContent = '';
  const box = document.createElement('div');
  box.className = 'notice aud-live';

  const top = document.createElement('p');
  top.textContent = statusText;
  box.append(top);

  const meter = document.createElement('progress');
  meter.className = 'mic-meter';
  meter.max = 100;
  meter.value = 0;
  if (withMeter) box.append(meter);

  const interim = document.createElement('p');
  interim.className = 'small';
  interim.textContent = 'Speak clearly into your microphone…';
  box.append(interim);

  if (onUseWhisper) {
    const switchBtn = document.createElement('button');
    switchBtn.type = 'button';
    switchBtn.textContent = 'Record with Whisper instead';
    switchBtn.addEventListener('click', onUseWhisper);
    box.append(switchBtn);
  }

  audEl.append(box);
  return {
    setInterim: (t: string) => {
      interim.textContent = t || 'Speak clearly into your microphone…';
    },
    setLevel: (v: number) => {
      meter.value = Math.min(100, Math.max(0, Math.round(v)));
    },
    clear: () => {
      if (audEl.contains(box)) audEl.textContent = '';
    },
  };
}

async function startRecorderFallback(
  button: HTMLButtonElement,
  msgEl: HTMLTextAreaElement | null,
  audEl: HTMLElement | null,
  onUpdated: () => void
): Promise<void> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    toast('Microphone recording is not supported in this browser.');
    return;
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      toast('Microphone permission was denied. Allow mic access in browser settings.');
    } else if (name === 'NotFoundError') {
      toast('No microphone was found.');
    } else {
      toast('Could not start microphone recording.');
    }
    return;
  }

  activeStream = stream;
  const panel = renderLiveMicPanel(audEl, '🎙️ Recording voice… click “Stop dictation” when done.', true);

  let audioCtx: AudioContext | null = null;
  let meterRaf = 0;
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      audioCtx = new Ctx();
      const src = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      const updateMeter = () => {
        if (!activeRecorder) return;
        analyser.getByteFrequencyData(buf);
        const avg = buf.reduce((s, n) => s + n, 0) / Math.max(1, buf.length);
        panel.setLevel(Math.min(100, avg * 2.2));
        meterRaf = requestAnimationFrame(updateMeter);
      };
      meterRaf = requestAnimationFrame(updateMeter);
    }
  } catch {
    // Ignore optional AudioContext meter errors
  }

  const chunks: BlobPart[] = [];
  const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : MediaRecorder.isTypeSupported('audio/webm')
      ? 'audio/webm'
      : '';
  const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  activeRecorder = recorder;

  const stopTracks = () => {
    cancelAnimationFrame(meterRaf);
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    stream.getTracks().forEach((t) => t.stop());
    if (activeStream === stream) activeStream = null;
  };

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  recorder.onstop = async () => {
    activeRecorder = null;
    stopTracks();
    panel.setInterim('Transcribing recorded audio…');
    button.disabled = true;
    button.textContent = 'Transcribing…';
    try {
      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
      if (blob.size === 0) {
        toast('No audio was recorded. Speak clearly and try again.');
        return;
      }
      const b64 = await blobToBase64(blob);
      const res = await callTranscribeApi(b64, getTurnstileToken());
      resetTurnstile();
      if (res.ok && res.text) {
        appendTranscript(msgEl, res.text, onUpdated);
        toast('Dictation transcribed.');
      } else if (res.ok) {
        toast('No speech detected in the recording.');
      } else if (res.error === 'verification_needed') {
        toast('Complete the human verification check below, then try dictating again.');
      } else {
        toast('Voice transcription service is unavailable right now. Type or paste your text instead.');
      }
    } catch (err) {
      toast(
        err instanceof Error && err.message.includes('1.5 MB')
          ? 'Recording was too long (over 1.5 MB).'
          : 'Could not transcribe recording.'
      );
    } finally {
      panel.clear();
      button.disabled = false;
      button.textContent = '🎤 Dictate';
    }
  };

  recorder.onerror = () => {
    activeRecorder = null;
    stopTracks();
    panel.clear();
    button.disabled = false;
    button.textContent = '🎤 Dictate';
    toast('Microphone recording failed.');
  };

  recorder.start();
  button.textContent = '■ Stop dictation';
}

export function toggleDictation(
  button: HTMLButtonElement,
  msgEl: HTMLTextAreaElement | null,
  onUpdated: () => void,
  audEl: HTMLElement | null = null
): void {
  if (activeRecorder) {
    activeRecorder.stop();
    return;
  }
  if (activeRecognition) {
    activeRecognition.stop();
    return;
  }

  const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Ctor) {
    void startRecorderFallback(button, msgEl, audEl, onUpdated);
    return;
  }

  let switchedToRecorder = false;
  let receivedAnyResult = false;
  const panel = renderLiveMicPanel(audEl, '🎤 Listening… speak into your mic.', false, () => {
    switchedToRecorder = true;
    try {
      activeRecognition?.stop();
    } catch {
      // Ignore stop error
    }
    activeRecognition = null;
    void startRecorderFallback(button, msgEl, audEl, onUpdated);
  });

  try {
    const rec = new Ctor();
    activeRecognition = rec;
    rec.lang = navigator.language?.startsWith('en') ? navigator.language : 'en-US';
    rec.continuous = true;
    rec.interimResults = true;

    rec.onresult = (e) => {
      receivedAnyResult = true;
      const startIdx = e.resultIndex ?? 0;
      let interimText = '';
      for (let i = startIdx; i < e.results.length; i++) {
        const item = e.results[i];
        const transcript = item?.[0]?.transcript ?? '';
        if (item?.isFinal) {
          appendTranscript(msgEl, transcript, onUpdated);
        } else {
          interimText += transcript;
        }
      }
      panel.setInterim(interimText ? `Hearing: “${interimText.trim()}”` : 'Listening…');
    };

    rec.onerror = (ev) => {
      const errCode = ev?.error ?? '';
      activeRecognition = null;
      button.textContent = '🎤 Dictate';
      if (errCode === 'network' || errCode === 'service-not-allowed' || (errCode === 'no-speech' && !receivedAnyResult)) {
        switchedToRecorder = true;
        panel.clear();
        void startRecorderFallback(button, msgEl, audEl, onUpdated);
        return;
      }
      panel.clear();
      if (errCode === 'not-allowed' || errCode === 'permission-denied') {
        toast('Microphone access was denied. Allow mic permission in browser settings.');
      } else if (errCode === 'audio-capture') {
        toast('No microphone was found.');
      } else if (errCode !== 'aborted') {
        toast('The microphone could not be used. Check browser microphone permissions.');
      }
    };

    rec.onend = () => {
      activeRecognition = null;
      if (!switchedToRecorder) {
        panel.clear();
        button.textContent = '🎤 Dictate';
      }
    };

    rec.start();
    button.textContent = '■ Stop dictation';
  } catch {
    activeRecognition = null;
    panel.clear();
    button.textContent = '🎤 Dictate';
    void startRecorderFallback(button, msgEl, audEl, onUpdated);
  }
}

export function stopSpeaking(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore synthesis cancel errors
    }
  }
  if (activeSpeakBtn) {
    activeSpeakBtn.textContent = activeSpeakIdleLabel;
    activeSpeakBtn.setAttribute('aria-pressed', 'false');
    activeSpeakBtn = null;
  }
}

export function toggleSpeakText(
  button: HTMLButtonElement,
  text: string,
  idleLabel = '🔊 Read aloud'
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    toast('Voice read-aloud is not supported in this browser.');
    return;
  }

  const wasSame = activeSpeakBtn === button && window.speechSynthesis.speaking;
  stopSpeaking();
  if (wasSame) return;

  const clean = text.trim();
  if (!clean) {
    toast('There is no text to read aloud yet.');
    return;
  }

  const utter = new SpeechSynthesisUtterance(clean.slice(0, 4000));
  utter.lang = navigator.language?.startsWith('en') ? navigator.language : 'en-US';
  activeSpeakBtn = button;
  activeSpeakIdleLabel = idleLabel;
  button.textContent = '■ Stop voice';
  button.setAttribute('aria-pressed', 'true');

  utter.onend = () => {
    if (activeSpeakBtn === button) stopSpeaking();
  };
  utter.onerror = () => {
    if (activeSpeakBtn === button) stopSpeaking();
  };

  window.speechSynthesis.speak(utter);
}
