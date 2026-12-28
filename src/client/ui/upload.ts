import { MAX_FILE_BYTES } from '../../shared/schema';
import { toast } from './escape';

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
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

  return (await file.text()).trim();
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

    if (file.type.startsWith('audio/')) {
      if (audEl) {
        if (activeAudioUrl) URL.revokeObjectURL(activeAudioUrl);
        activeAudioUrl = URL.createObjectURL(file);
        audEl.textContent = '';
        const audio = document.createElement('audio');
        audio.controls = true;
        audio.src = activeAudioUrl;
        const note = document.createElement('p');
        note.className = 'small';
        note.textContent =
          'Automatic transcription of uploaded audio is planned for Round 3. Play it and type or dictate the words below.';
        audEl.append(audio, note);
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

export function toggleDictation(
  button: HTMLButtonElement,
  msgEl: HTMLTextAreaElement | null,
  onUpdated: () => void
): void {
  const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Ctor) {
    toast('Dictation is not supported in this browser. Try Chrome.');
    return;
  }
  if (activeRecognition) {
    activeRecognition.stop();
    return;
  }
  try {
    const rec = new Ctor();
    activeRecognition = rec;
    rec.lang = 'en-IN';
    rec.continuous = true;
    rec.onresult = (e) => {
      if (!msgEl || e.results.length === 0) return;
      const last = e.results[e.results.length - 1];
      const transcript = last?.[0]?.transcript ?? '';
      if (transcript) {
        msgEl.value += (msgEl.value ? ' ' : '') + transcript;
        onUpdated();
      }
    };
    rec.onerror = () => {
      toast('The microphone could not be used. Check browser microphone permissions.');
    };
    rec.onend = () => {
      activeRecognition = null;
      button.textContent = '🎤 Dictate';
    };
    rec.start();
    button.textContent = '■ Stop dictation';
  } catch {
    activeRecognition = null;
    button.textContent = '🎤 Dictate';
    toast('The microphone could not be used. Check browser microphone permissions.');
  }
}
