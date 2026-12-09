"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type Review = { id: string; receptor_id: string; receptor_name: string; author_name: string; rating: number; comment: string; created_at: string; photos: string[] };
export const REVIEWS_UPDATED = "descarte-reviews-updated";

function ReviewCard({ review, onOpen }: { review: Review; onOpen?: (id: string) => void }) {
  return <article className="min-w-0 rounded-2xl border border-[#d8e7df] bg-white p-4">
    <div className="flex flex-wrap justify-between gap-2"><span className="font-bold text-[#184538]">{review.author_name}</span><span aria-label={`Nota ${review.rating} de 5`} className="flex items-center gap-1 text-amber-600"><Star size={16} fill="currentColor"/>{review.rating}/5</span></div>
    {onOpen && <button type="button" onClick={() => onOpen(`receptor-${review.receptor_id}`)} className="mt-1 text-left text-sm font-bold text-[#0b765d] underline underline-offset-2">{review.receptor_name}</button>}
    <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-[#48685d]">{review.comment}</p>
    {!!review.photos.length && <div className="mt-3 flex gap-2 overflow-x-auto">{review.photos.map((photo, index) => <a href={photo} target="_blank" rel="noreferrer" key={photo} aria-label={`Abrir foto ${index + 1} do comentário`}><img src={photo} alt={`Foto ${index + 1} compartilhada por ${review.author_name}`} loading="lazy" className="h-24 w-24 shrink-0 rounded-xl object-cover"/></a>)}</div>}
    <p className="mt-3 text-xs text-[#6b837a]">{new Date(review.created_at).toLocaleDateString("pt-BR")}</p>
  </article>;
}

export function LatestReviews({ onOpen }: { onOpen: (id: string) => void }) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/reviews", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setReviews(data.reviews); setError("");
    } catch { setError("Não foi possível carregar os últimos comentários."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); window.addEventListener(REVIEWS_UPDATED, load); return () => window.removeEventListener(REVIEWS_UPDATED, load); }, [load]);
  return <section className="mx-auto max-w-[1500px] px-4 py-8 sm:px-5 md:px-9"><h2 className="text-xl font-black text-[#184538]">Últimos comentários</h2><p className="mt-1 text-sm text-[#607970]">Experiências recentes da comunidade nos locais de descarte.</p>
    {loading ? <p className="mt-4 text-sm">Carregando comentários…</p> : error ? <div role="status" className="mt-4 text-sm text-red-700">{error} <button type="button" onClick={() => void load()} className="underline">Tentar novamente</button></div> : reviews.length ? <div className="mt-5 grid gap-4 md:grid-cols-3">{reviews.map((review) => <ReviewCard review={review} onOpen={onOpen} key={review.id}/>)}</div> : <p className="mt-4 rounded-2xl border border-dashed border-[#bdd7cb] bg-white p-6 text-sm text-[#607970]">Ainda não há comentários. Abra o perfil de um receptor e compartilhe sua experiência.</p>}
  </section>;
}

export function ReceptorReviews({ receptorId, authenticated, onLogin }: { receptorId: string; authenticated: boolean; onLogin: () => void }) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [total, setTotal] = useState(0);
  const [average, setAverage] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [readingPhotos, setReadingPhotos] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);

  const load = useCallback(async (nextPage = 0) => {
    setLoading(true);
    try {
      const response = await fetch(`/api/reviews?receptorId=${encodeURIComponent(receptorId.replace(/^receptor-/, ""))}&page=${nextPage}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setReviews((current) => nextPage === 0 ? data.reviews : [...current, ...data.reviews]); setTotal(data.total); setAverage(data.average); setPage(nextPage);
    } catch { setError("Não foi possível carregar os comentários. Tente novamente."); }
    finally { setLoading(false); }
  }, [receptorId]);
  useEffect(() => { void load(); }, [load]);

  async function readPhotos(files: FileList | null) {
    const selected = Array.from(files ?? []);
    if (!selected.length) return;
    if (selected.length + photos.length > 3) { setError("Adicione no máximo 3 fotos por comentário."); return; }
    if (selected.some((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024)) { setError("Use fotos JPG, PNG ou WebP de até 2 MB cada."); return; }
    setReadingPhotos(true); setError("");
    try {
      const images = await Promise.all(selected.map((file) => new Promise<string>((resolve, reject) => {
        const reader = new FileReader(); reader.onerror = () => reject(new Error("Falha ao ler foto")); reader.onload = () => resolve(String(reader.result)); reader.readAsDataURL(file);
      })));
      setPhotos((current) => [...current, ...images]);
    } catch { setError("Não foi possível ler as fotos selecionadas."); }
    finally { setReadingPhotos(false); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault(); setError(""); setSuccess("");
    if (!rating) { setError("Escolha uma nota de 1 a 5 estrelas."); return; }
    setSaving(true);
    try {
      const response = await fetch("/api/reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ receptorId: receptorId.replace(/^receptor-/, ""), rating, comment, photos }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Não foi possível publicar.");
      setRating(0); setComment(""); setPhotos([]); setSuccess("Avaliação publicada!"); await load(); window.dispatchEvent(new Event(REVIEWS_UPDATED));
    } catch (error) { setError(error instanceof Error ? error.message : "Não foi possível publicar sua avaliação."); }
    finally { setSaving(false); }
  }

  return <section className="mt-6 border-t border-[#d7e7df] pt-5"><h3 className="text-lg font-black text-[#184538]">Avaliações e comentários</h3><p className="mt-1 text-sm text-[#607970]">{total ? `${average?.toLocaleString("pt-BR")} / 5 · ${total} avaliação(ões)` : "Seja a primeira pessoa a avaliar este local."}</p>
    {authenticated ? <form onSubmit={submit} className="mt-4 space-y-3 rounded-2xl bg-[#f1f8f4] p-4"><fieldset><legend className="text-sm font-bold text-[#3d6659]">Sua nota</legend><div className="mt-1 flex gap-1">{[1,2,3,4,5].map((value) => <button key={value} type="button" disabled={saving} aria-label={`${value} estrela${value > 1 ? "s" : ""}`} aria-pressed={rating === value} onClick={() => setRating(value)} className="grid size-11 place-items-center rounded-lg text-amber-600 focus-visible:ring-2 focus-visible:ring-emerald-600"><Star size={27} fill={rating >= value ? "currentColor" : "none"}/></button>)}</div></fieldset>
      <label className="field">Seu comentário<textarea required maxLength={2000} rows={3} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Conte como foi sua experiência com o descarte neste local."/></label>
      <label className="field">Fotos (opcional)<input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={saving || readingPhotos} onChange={(event) => { void readPhotos(event.target.files); event.target.value = ""; }}/><span className="mt-1 block text-xs font-normal">Até 3 fotos de 2 MB cada.</span></label>
      {!!photos.length && <div className="flex flex-wrap gap-2">{photos.map((photo, index) => <div key={index} className="relative"><img src={photo} alt={`Prévia ${index + 1}`} className="size-20 rounded-lg object-cover"/><button type="button" disabled={saving} aria-label={`Remover foto ${index + 1}`} onClick={() => setPhotos((current) => current.filter((_, i) => i !== index))} className="absolute right-0 top-0 grid size-8 place-items-center rounded-lg bg-white text-red-700"><X size={16}/></button></div>)}</div>}
      <Button type="submit" disabled={saving || readingPhotos} className="rounded-xl bg-[#0b765d] text-white">{saving ? "Publicando…" : readingPhotos ? "Carregando fotos…" : "Publicar avaliação"}</Button>
    </form> : <div className="mt-4 rounded-2xl bg-[#f1f8f4] p-4"><p className="text-sm text-[#48685d]">Entre ou crie uma conta para dar sua nota, comentar e enviar fotos.</p><Button type="button" onClick={onLogin} className="mt-3 rounded-xl bg-[#0b765d] text-white">Entrar ou criar conta</Button></div>}
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}{success && <p role="status" className="mt-3 text-sm text-emerald-700">{success}</p>}
    <div className="mt-5 space-y-3">{reviews.map((review) => <ReviewCard key={review.id} review={review}/>)}</div>
    {loading ? <p className="mt-3 text-sm">Carregando comentários…</p> : reviews.length < total && <Button type="button" variant="outline" onClick={() => void load(page + 1)} className="mt-3 rounded-xl">Ver mais comentários</Button>}
  </section>;
}
