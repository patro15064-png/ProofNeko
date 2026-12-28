export function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

let toastTimer: number | undefined;

export function toast(message: string, undo?: () => void): void {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = '';
  const span = document.createElement('span');
  span.textContent = message;
  el.append(span);
  if (undo) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Undo';
    btn.addEventListener('click', () => {
      undo();
      el.className = '';
    });
    el.append(btn);
  }
  el.className = 'show';
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.className = '';
  }, 6000);
}

export function askDialog(label: string, value?: string): Promise<string | boolean | null> {
  const dlg = document.getElementById('dlg') as HTMLDialogElement | null;
  if (!dlg) return Promise.resolve(null);

  dlg.textContent = '';
  const p = document.createElement('p');
  p.textContent = label;
  dlg.append(p);

  let textarea: HTMLTextAreaElement | null = null;
  if (value !== undefined) {
    textarea = document.createElement('textarea');
    textarea.rows = 3;
    textarea.value = value;
    dlg.append(textarea);
  }

  const acts = document.createElement('div');
  acts.className = 'acts';

  const okBtn = document.createElement('button');
  okBtn.type = 'button';
  okBtn.className = 'btn go';
  okBtn.textContent = 'OK';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.textContent = 'Cancel';

  acts.append(okBtn, cancelBtn);
  dlg.append(acts);
  dlg.showModal();

  return new Promise((resolve) => {
    const end = (v: string | boolean | null) => {
      dlg.oncancel = null;
      if (dlg.open) dlg.close();
      resolve(v);
    };
    okBtn.addEventListener('click', () => end(textarea ? textarea.value.trim() : true));
    cancelBtn.addEventListener('click', () => end(null));
    dlg.oncancel = () => end(null);
  });
}

export function copyText(text: string, okMessage: string): void {
  const fallback = () => {
    void askDialog('Copy this:', text);
  };
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(() => toast(okMessage), fallback);
  } else {
    fallback();
  }
}

export function downloadText(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
