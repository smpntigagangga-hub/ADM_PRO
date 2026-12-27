import { useState, type FormEvent } from 'react';
import { AlertCircle, Bot, Send } from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import type { AiStatus, PublicUser, WorkspaceSnapshot } from '../../types/domain';
import { PrintHeaderF4, PrintSignatureF4 } from '../common/PrintShellF4';

interface AiAssistantPageProps {
  readonly currentUser: PublicUser;
  readonly workspace: WorkspaceSnapshot;
  readonly aiStatus: AiStatus;
}

interface ChatItem {
  readonly role: 'user' | 'assistant';
  readonly text: string;
}

const QUICK_PROMPTS: readonly string[] = [
  'Buatkan ide pertanyaan pemantik untuk pembelajaran bermakna di SMP.',
  'Jelaskan langkah menyusun CP menjadi TP dan ATP secara urut.',
  'Berikan contoh rubrik asesmen formatif untuk diskusi kelompok.',
];

export function AiAssistantPage({
  currentUser,
  workspace,
  aiStatus,
}: AiAssistantPageProps) {
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<readonly ChatItem[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendPrompt = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed) return;
    setError(null);
    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setPrompt('');
    setIsSending(true);
    try {
      const res = await apiRequest<{ reply: string }>('/api/ai/chat', {
        method: 'POST',
        body: { prompt: trimmed },
      });
      setMessages((prev) => [...prev, { role: 'assistant', text: res.reply }]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menghubungi AI DeepSeek.');
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendPrompt(prompt);
  };

  return (
    <div className="space-y-6">
      <PrintHeaderF4
        title="Catatan Konsultasi AI Teaching Assistant (DeepSeek)"
        schoolProfile={workspace.school_profile}
      />

      <section className="rounded-2xl border border-slate-200 bg-white p-6 print-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                AI Teaching Assistant
              </h1>
              <p className="text-xs text-slate-600">
                Didukung AI DeepSeek melalui proxy server aman (API key tidak pernah dikirim ke browser).
              </p>
            </div>
          </div>
          <span
            className={`text-xs font-semibold ${
              aiStatus.configured ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {aiStatus.configured ? `Aktif · ${aiStatus.model}` : 'DEEPSEEK_API_KEY belum diset'}
          </span>
        </div>

        {!aiStatus.configured ? (
          <div className="no-print mt-4 rounded-xl bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900">
            Agar asisten DeepSeek dapat menjawab, tambahkan variabel{' '}
            <code className="font-mono font-bold">DEEPSEEK_API_KEY</code> pada file{' '}
            <code className="font-mono">.env</code> atau pengaturan Secrets di server.
          </div>
        ) : null}

        {error ? (
          <div className="no-print mt-4 flex items-start gap-2 rounded-xl bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="mt-5 space-y-3">
          {messages.length === 0 ? (
            <div className="no-print space-y-3 rounded-xl bg-slate-50 p-5">
              <p className="text-xs font-semibold text-slate-700">
                Contoh pertanyaan cepat:
              </p>
              <div className="flex flex-wrap gap-2">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendPrompt(q)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-left text-xs text-slate-700 hover:border-rose-300 hover:text-slate-900"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m, i) => (
              <div
                key={i}
                className={`rounded-2xl p-4 text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'ml-auto max-w-2xl bg-sky-600 text-white'
                    : 'mr-auto max-w-3xl bg-slate-100 text-slate-900'
                }`}
              >
                <p className="mb-1 text-[11px] font-semibold opacity-75">
                  {m.role === 'user' ? currentUser.name : 'AI DeepSeek'}
                </p>
                {m.text}
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleSubmit} className="no-print mt-5 flex gap-2">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Tulis pertanyaan seputar kurikulum, RPM, asesmen, atau pembelajaran..."
            className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm focus:border-rose-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isSending || prompt.trim().length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            <span>{isSending ? 'Mengirim...' : 'Kirim'}</span>
          </button>
        </form>
      </section>

      <PrintSignatureF4 schoolProfile={workspace.school_profile} currentUser={currentUser} />
    </div>
  );
}
