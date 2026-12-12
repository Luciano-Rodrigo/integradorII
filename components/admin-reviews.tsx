"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { CalendarDays, MessageSquare, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

type Photo = { id: string; url: string };
type Review = { id: string; rating: number; comment: string; created_at: string; author_name: string; receptor_name: string; photos: Photo[] };
type DraftPhoto = { key: string; id?: string; data?: string; url: string };

function localDateTime(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}

export default function AdminReviews() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [editing, setEditing] = useState<Review | null>(null);
  const [date, setDate] = useState("");
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch(`/api/admin/reviews?page=${page}&q=${encodeURIComponent(search)}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setReviews(data.reviews); setHasMore(data.hasMore);
    } catch (error) { setError(error instanceof Error ? error.message : "Não foi possível carregar os comentários."); }
    finally { setLoading(false); }
  }, [page, search]);
  useEffect(() => { void load(); }, [load]);

  function edit(review: Review) {
    setEditing(review); setDate(localDateTime(review.created_at));
    setPhotos(review.photos.map((photo) => ({ ...photo, key: photo.id })));
    setError(""); setSuccess("");
  }

  async function readPhotos(files: FileList | null, replaceKey?: string) {
    const selected = Array.from(files ?? []);
    if (!selected.length) return;
    if (selected.length + photos.length - (replaceKey ? 1 : 0) > 3) { setError("Use no máximo 3 fotos por comentário."); return; }
    if (selected.some((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024)) { setError("Escolha fotos JPG, PNG ou WebP de até 2 MB cada."); return; }
    setReading(true); setError("");
    try {
      const images = await Promise.all(selected.map((file) => new Promise<DraftPhoto>((resolve, reject) => {
        const reader = new FileReader(); reader.onerror = () => reject(new Error("Não foi possível ler a foto."));
        reader.onload = () => { const image = String(reader.result); resolve({ key: crypto.randomUUID(), data: image, url: image }); };
        reader.readAsDataURL(file);
      })));
      setPhotos((current) => replaceKey ? current.map((photo) => photo.key === replaceKey ? images[0] : photo) : [...current, ...images]);
    } catch (error) { setError(error instanceof Error ? error.message : "Não foi possível ler as fotos."); }
    finally { setReading(false); }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    if (!date || !Number.isFinite(new Date(date).getTime())) { setError("Informe uma data válida."); return; }
    setSaving(true); setError(""); setSuccess("");
    try {
      const response = await fetch(`/api/admin/reviews/${editing.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ createdAt: new Date(date).toISOString(), photos: photos.map((photo) => photo.data ? { data: photo.data } : { id: photo.id }) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Não foi possível salvar.");
      setEditing(null); setSuccess("Data e fotos do comentário atualizadas."); await load();
    } catch (error) { setError(error instanceof Error ? error.message : "Não foi possível salvar."); }
    finally { setSaving(false); }
  }

  return <section className="mb-10 rounded-3xl border border-[#d7e7df] bg-white p-5 shadow-sm sm:p-7">
    <h2 className="flex items-center gap-2 text-xl font-black text-[#1d4a3e]"><MessageSquare size={21} className="text-[#0a8766]"/>Comentários dos receptores</h2>
    <p className="mt-1 text-sm text-[#607970]">Administradores podem alterar a data e substituir ou excluir fotos de qualquer comentário.</p>
    {!editing && <form onSubmit={(event) => { event.preventDefault(); setPage(0); setSearch(query.trim()); }} className="mt-4 flex flex-col gap-2 sm:flex-row"><input aria-label="Buscar comentários" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Receptor, autor ou comentário" className="min-w-0 flex-1 rounded-xl border border-[#d3e4dc] px-3 py-2"/><Button type="submit" variant="outline" className="rounded-xl">Buscar</Button></form>}
    {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {success && <p role="status" className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}
    {editing ? <form onSubmit={save} className="mt-5"><fieldset disabled={saving || reading} className="space-y-4">
      <div className="rounded-xl bg-[#f1f8f4] p-4"><h3 className="font-bold">{editing.receptor_name}</h3><p className="text-sm text-[#607970]">{editing.author_name} · Nota {editing.rating}/5</p><p className="mt-2 whitespace-pre-wrap break-words text-sm">{editing.comment}</p></div>
      <label className="field"><span className="flex items-center gap-1"><CalendarDays size={16}/>Data e hora do comentário</span><input type="datetime-local" step="1" required value={date} onChange={(event) => setDate(event.target.value)}/><span className="mt-1 block text-xs font-normal">Horário local do seu dispositivo. A mudança atualiza a ordem dos comentários na plataforma.</span></label>
      <div><p className="text-sm font-bold">Fotos do comentário</p><div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">{photos.map((photo, index) => <div key={photo.key} className="min-w-0 rounded-xl border border-[#d8e7df] p-2"><img src={photo.url} alt={`Foto ${index + 1} do comentário`} className="h-32 w-full rounded-lg object-cover"/><label className="field mt-2">Trocar foto<input type="file" accept="image/jpeg,image/png,image/webp" className="text-xs" onChange={(event) => { void readPhotos(event.target.files, photo.key); event.target.value = ""; }}/></label><Button type="button" variant="ghost" className="mt-2 w-full text-red-700" onClick={() => setPhotos((current) => current.filter((item) => item.key !== photo.key))}><Trash2 size={16}/>Excluir foto</Button></div>)}</div>
      {photos.length < 3 && <label className="field mt-3">Adicionar fotos<input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={(event) => { void readPhotos(event.target.files); event.target.value = ""; }}/></label>}<p className="mt-2 text-xs text-[#607970]">Até 3 fotos, com 2 MB cada. As alterações nas fotos são aplicadas ao salvar.</p></div>
      <div className="flex flex-wrap gap-2"><Button type="submit" className="rounded-xl bg-[#0b765d] text-white">{saving ? "Salvando…" : reading ? "Lendo fotos…" : "Salvar alterações"}</Button><Button type="button" variant="outline" className="rounded-xl" onClick={() => { setEditing(null); setError(""); }}>Cancelar</Button></div>
    </fieldset></form> : loading ? <p className="mt-4 text-sm">Carregando comentários…</p> : <div className="mt-5 space-y-3">
      {reviews.map((review) => <article key={review.id} className="rounded-2xl border border-[#d8e7df] p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h3 className="font-bold text-[#1d4a3e]">{review.receptor_name}</h3><p className="text-sm text-[#607970]">{review.author_name} · Nota {review.rating}/5 · {new Date(review.created_at).toLocaleString("pt-BR")}</p></div><Button type="button" variant="outline" size="sm" className="rounded-xl" onClick={() => edit(review)}><Pencil size={15}/>Editar data e fotos</Button></div><p className="mt-3 whitespace-pre-wrap break-words text-sm text-[#48685d]">{review.comment}</p><div className="mt-3 flex flex-wrap gap-2">{review.photos.map((photo, index) => <img key={photo.id} src={photo.url} alt={`Foto ${index + 1} do comentário`} loading="lazy" className="size-20 rounded-xl object-cover"/>)}</div></article>)}
      {!reviews.length && <p className="text-sm text-[#607970]">Nenhum comentário encontrado.</p>}
      <div className="flex items-center gap-3"><Button type="button" variant="outline" disabled={page === 0} onClick={() => setPage((value) => value - 1)}>Anterior</Button><span className="text-sm">Página {page + 1}</span><Button type="button" variant="outline" disabled={!hasMore} onClick={() => setPage((value) => value + 1)}>Próxima</Button></div>
    </div>}
  </section>;
}
