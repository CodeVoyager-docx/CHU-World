import { FEEDBACK_CONFIG } from '../world/constants.js';
import { copyTextSafely } from './settingsModal.js';

const byId = id => document.getElementById(id);
const formats = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];

export function recordingOptions(Recorder) {
  const mimeType = formats.find(type => Recorder.isTypeSupported?.(type));
  return { videoBitsPerSecond: 1_800_000, ...(mimeType && { mimeType }) };
}

function download(file) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

async function asPng(file) {
  if (file.type === 'image/png') return file;
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
    const surface = document.createElement('canvas');
    surface.width = image.naturalWidth;
    surface.height = image.naturalHeight;
    surface.getContext('2d').drawImage(image, 0, 0);
    return new Promise((resolve, reject) => surface.toBlob(blob => blob ? resolve(blob) : reject(), 'image/png'));
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

function media(file, preview = false) {
  const video = file.type.startsWith('video/');
  const el = document.createElement(video ? 'video' : 'img');
  if (video) {
    el.playsInline = true;
    el.controls = preview;
    el.preload = 'metadata';
  } else el.alt = file.name;
  el.src = URL.createObjectURL(file);
  return el;
}

export class FeedbackModal {
  constructor(canvas, { notify, onChange }) {
    this.canvas = canvas;
    this.notify = message => {
      if (this.root.hidden) notify(message);
      else byId('feedback-note').textContent = message;
    };
    this.onChange = onChange;
    this.root = byId('feedback-modal');
    this.preview = byId('feedback-preview');
    this.bar = byId('record-bar');
    this.files = [];
    const input = byId('feedback-input');
    const form = byId('feedback-form');
    if (FEEDBACK_CONFIG.formUrl) form.href = FEEDBACK_CONFIG.formUrl;
    else {
      form.textContent = '复制内容 · 飞书表单链接待配置';
      form.setAttribute('role', 'button');
      form.tabIndex = 0;
      form.onkeydown = e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); form.click(); }
      };
      byId('feedback-note').textContent = '暂未接入飞书。请先复制描述、保存附件，关闭页面后草稿会清空。';
    }
    this.note = byId('feedback-note').textContent;
    form.onclick = () => this.copyReport(true);
    byId('feedback-copy').onclick = () => this.copyReport(false);
    byId('feedback-close').onclick = () => this.close();
    byId('feedback-add').onclick = () => input.click();
    input.onchange = () => {
      for (const file of input.files) {
        if (/^(image|video)\//.test(file.type)) this.add(file);
        else this.notify('仅支持图片和视频');
      }
      input.value = '';
    };
    byId('feedback-attachments').onclick = () => this.copyFiles(this.files);
    byId('feedback-photo').onclick = () => this.startPhoto();
    byId('feedback-record').onclick = () => this.record();
    byId('record-stop').onclick = () => this.stop();
    byId('record-retry').onclick = () => this.stop('retry');
    byId('record-cancel').onclick = () => this.stop('cancel');
    byId('preview-close').onclick = () => this.open();
    byId('preview-accept').onclick = () => {
      this.add(this.draft);
      this.open();
    };
    byId('preview-retry').onclick = () => {
      const photo = this.draft.type.startsWith('image/');
      this.open();
      if (photo) this.startPhoto();
      else this.record();
    };
  }

  get isOpen() {
    return !this.root.hidden || !this.preview.hidden || Boolean(this.pendingCapture);
  }

  get recording() {
    return Boolean(this.recorder);
  }

  handleEscape() {
    if (!this.preview.hidden || this.pendingCapture) this.open();
    else if (this.isOpen) this.close();
    else if (this.recording) this.stop();
    else return false;
    return true;
  }

  open(environment) {
    if (environment) byId('feedback-environment').textContent = environment;
    byId('feedback-note').textContent = this.note;
    this.pendingCapture = null;
    if (this.draft) {
      const player = byId('preview-media').firstChild;
      player.pause?.();
      URL.revokeObjectURL(player.src);
      player.remove();
      this.draft = null;
    }
    this.preview.hidden = true;
    this.root.hidden = false;
    this.onChange();
  }

  close() {
    if (this.draft || this.pendingCapture) this.open();
    this.root.hidden = true;
    this.onChange();
  }

  showPreview(blob, ext) {
    this.draft = new File([blob], 'CHU-' + Date.now() + '.' + ext, { type: blob.type });
    byId('preview-media').replaceChildren(media(this.draft, true));
    byId('preview-retry').textContent = ext === 'png' ? '重拍' : '重录';
    this.preview.hidden = false;
    this.onChange();
  }

  startPhoto() {
    this.pendingCapture = { queued: true };
    this.root.hidden = true;
  }

  // 仅在 present 同帧发起快照，异步编码期间继续拦截游戏输入。
  captureFrame() {
    const request = this.pendingCapture;
    if (!request.queued) return;
    request.queued = false;
    const finish = blob => {
      if (this.pendingCapture !== request) return;
      this.pendingCapture = null;
      if (blob) this.showPreview(blob, 'png');
      else {
        this.open();
        this.notify('截图失败，请用 ＋ 添加系统截图');
      }
    };
    try { this.canvas.toBlob(finish, 'image/png'); } catch { finish(null); }
  }

  record() {
    let stream;
    const release = () => stream?.getTracks().forEach(track => track.stop());
    const fail = () => {
      clearInterval(this.clock);
      clearTimeout(this.limit);
      this.recorder = null;
      this.bar.hidden = true;
      release();
      this.open();
      this.notify('当前浏览器无法录屏，请用 ＋ 添加本地视频');
    };
    try {
      stream = this.canvas.captureStream(30);
      const recorder = new MediaRecorder(stream, recordingOptions(MediaRecorder));
      this.recorder = recorder;
      const chunks = [];
      recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      recorder.onerror = fail;
      recorder.onstop = () => {
        if (this.recorder !== recorder) return;
        clearInterval(this.clock);
        clearTimeout(this.limit);
        release();
        this.recorder = null;
        this.bar.hidden = true;
        if (this.intent === 'retry') return this.record();
        if (this.intent === 'cancel') return this.open();
        if (!chunks.length) return fail();
        const type = chunks[0].type || recorder.mimeType;
        this.showPreview(new Blob(chunks, { type }), type.includes('mp4') ? 'mp4' : 'webm');
      };
      this.intent = null;
      recorder.start();
      const start = performance.now();
      const update = () => {
        const seconds = Math.min(30, Math.floor((performance.now() - start) / 1000));
        byId('record-time').textContent = '00:' + String(seconds).padStart(2, '0') + ' / 00:30';
      };
      update();
      this.clock = setInterval(update, 250);
      this.limit = setTimeout(() => this.stop(), 30000);
      this.root.hidden = true;
      this.bar.hidden = false;
      this.onChange();
    } catch { fail(); }
  }

  stop(intent = 'finish') {
    if (this.recorder?.state !== 'recording') return;
    this.intent = intent;
    this.recorder.stop();
  }

  add(file) {
    this.files.push(file);
    const copy = byId('feedback-attachments');
    copy.disabled = false;
    const card = document.createElement('article');
    const thumb = media(file);
    const label = document.createElement('small');
    label.textContent = (file.size / 1024).toFixed(1) + ' KB · ' + file.name;
    label.title = file.name;
    const row = document.createElement('div');
    row.className = 'feedback-row';
    const action = (name, click) => {
      const button = document.createElement('button');
      button.textContent = name;
      button.onclick = click;
      row.append(button);
    };
    if (file.type.startsWith('image/')) action('复制', () => this.copyFiles([file]));

    action('保存', () => download(file));
    action('×', () => {
      this.files.splice(this.files.indexOf(file), 1);
      URL.revokeObjectURL(thumb.src);
      card.remove();
      copy.disabled = !this.files.length;
    });
    card.append(thumb, label, row);
    byId('feedback-add').before(card);
    const list = byId('feedback-files');
    list.scrollLeft = list.scrollWidth;
  }

  async copyReport(link) {
    const text = [
      byId('feedback-description').value.trim() || '（未填写描述）',
      byId('feedback-environment').textContent,
      '附件　' + (this.files.map(file => file.name).join('、') || '无'),
    ].join('\n');
    if (await copyTextSafely(text, link)) {
      this.notify(FEEDBACK_CONFIG.formUrl ? '已复制 Bug 完整内容，到飞书表单直接粘贴即可'
        : '已复制 Bug 内容（飞书表单链接待配置）');
    } else {
      download(new File([text], 'CHU-feedback.txt', { type: 'text/plain' }));
      this.notify('浏览器限制了复制，已改用文本下载');
    }
  }

  async copyFiles(files) {
    const file = files[0];
    if (files.length === 1 && file.type.startsWith('image/') && navigator.clipboard?.write && window.ClipboardItem) {
      try {
        const data = new ClipboardItem({ 'image/png': asPng(file) });
        await navigator.clipboard.write([data]);
        this.notify('已复制图片，在飞书表单按 Ctrl+V 或 Cmd+V 粘贴');
        return;
      } catch { /* 权限或格式受限，保留原文件 */ }
    }
    files.forEach(download);
    this.notify('已请求下载附件，可拖入表单。若浏览器拦截，请逐个点保存。');
  }
}
