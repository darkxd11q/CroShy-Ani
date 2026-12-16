-- 012: Çoklu medya (karusel) desteği — mevcut tekli url/public_id/type kayıtlarıyla %100 geriye dönük uyumlu.
-- Bir anıda en fazla 3 medya (video yoksa en fazla 3 fotoğraf; video varsa en fazla 1 video + en fazla 2 fotoğraf).
alter table items add column if not exists media_items jsonb not null default '[]'::jsonb;
