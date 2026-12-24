// AI Media Studio v2.4 — Görsel, Animasyon ve 3D stüdyoları (AI Studio sekmeleri).
// AI PC’deki ajan (ai_agent.py) ComfyUI üzerinde Z-Image Turbo, Qwen Image Edit 2511, Wan 2.2 ve Hunyuan3D çalıştırır.
// Bu modül yalnızca /ai-api.php ile konuşur; ai-studio-ui.js içindeki boş panelleri doldurur.
(() => {
 'use strict';
 const $ = id => document.getElementById(id);
 const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const say = m => (typeof window.toast === 'function' ? window.toast(m) : console.log(m));
 const sleep = ms => new Promise(ok => setTimeout(ok, ms));
 const fmtSec = s => { s = Math.max(0, Math.round(s)); if (s < 60) return s + ' sn'; const m = Math.floor(s / 60), r = s % 60; return m < 60 ? `${m} dk${r ? ' ' + r + ' sn' : ''}` : `${Math.floor(m / 60)} sa ${m % 60} dk`; };
 const I = (n, z = 16) => (window.AIIcon ? window.AIIcon(n, z) : '');
 // Hata bildirimleri çarpı ile kapatılır (ayrıca 2 dk sonra kendiliğinden kalkar).
 const ERRX = `<button type="button" class="ams-err-x" title="Bildirimi kapat" aria-label="Kapat">×</button>`;
 document.addEventListener('click', e => { const x = e.target.closest('.ams-err-x'); if (x) x.closest('.ams-err')?.remove(); });
 const randSeed = () => Math.floor(Math.random() * 900000000) + 10000000;

 async function api(route, body, q = '') {
  const opts = body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) };
  const r = await fetch('/ai-api.php?route=' + route + q, { credentials: 'same-origin', ...opts, headers: { 'Content-Type': 'application/json' } });
  let d = {};
  try { d = await r.json(); } catch {}
  if (!r.ok) throw new Error(d.error || ('Sunucu hatası (' + r.status + ')'));
  return d;
 }

 // ---------------------------------------------------------------- state
 let online = false, caps = {}, cloud = { text: [], image: [], video: [], upscale: [], tts: [] }, owner = !!(window.accountSettings?.owner || window.accountSettings?.admin || window.studioIdentity?.owner);
 const CLOUD_ENG = ['gemini', 'openai', 'higgsfield', 'magnific'];
 const cloudUp = () => (cloud.upscale || []).some(x => x.id === 'magnific');
 // Bulut video motorları: Veo (Gemini API) ve Higgsfield (Kling / Seedance …).
 const isCV = e => e === 'veo' || e === 'higgsfield';
 const hasCV = e => (cloud.video || []).some(x => x.id === e);
 const isCloud = e => CLOUD_ENG.includes(e);
 const cloudImg = e => cloud.image.some(x => x.id === e);
 const cloudTxt = p => cloud.text.some(x => x.provider === p);
 const cloudModel = e => cloud.image.find(x => x.id === e)?.model || '';
 const GS = { image: 'cinematic', video: 'cinematic' };
 const S = {
  mode: 't2i', style: 'photo', format: '3:2', w: 1216, h: 832, quality: 'draft', engine: 'auto', engOpen: true, count: 1,
  seed: '', era: 'modern', detail: '',
  refs: { t2i: [], adult: [], cast: [], likeness: [null, null, null], montage: [null, null, null], edit: [null], convert: [null], upscale: [null], rmbg: [null] },
 };
 const V = { mode: 'i2v', start: null, end: null, engine: 'auto', engOpen: true, sound: true, soundPrompt: '', aspect: '16:9', duration: 3, quality: 'draft', camera: 'Auto', speed: 1.0, style: '', seed: '' };
 const D = { image: null, quality: 'high', seed: '', views: { left: null, back: null, right: null } };
 const MV = [['left', 'Sol'], ['back', 'Arka'], ['right', 'Sağ']];
 const mvOn = () => !!D.image && MV.some(([k]) => D.views[k]);
 const mvCap = () => !(caps.agent && !caps.hy3dmv);
 const busy = { image: false, video: false, d3: false, audio: false };

 // Measured durations make the time estimates honest after the first few runs.
 const TKEY = 'ams_timing_v1';
 const timing = (() => { try { return JSON.parse(localStorage.getItem(TKEY) || '{}'); } catch { return {}; } })();
 function learn(key, sec) { if (!key || !(sec >= 3)) return; const old = timing[key]; timing[key] = old ? old * 0.6 + sec * 0.4 : sec; try { localStorage.setItem(TKEY, JSON.stringify(timing)); } catch {} }

 const HKEY = 'ams_prompt_history_v1';
 const history = () => { try { return JSON.parse(localStorage.getItem(HKEY) || '[]'); } catch { return []; } };
 function saveHistory(h) { try { localStorage.setItem(HKEY, JSON.stringify(h)); } catch {} renderHistory(); }
 function forget(prompt, mode) { const h = history(); const n = h.filter(x => !(x.prompt === prompt && (!mode || x.mode === mode))); if (n.length !== h.length) saveHistory(n); }
 function remember(item) { const h = history().filter(x => !(x.prompt === item.prompt && x.mode === item.mode)); h.unshift(item); try { localStorage.setItem(HKEY, JSON.stringify(h.slice(0, 12))); } catch {} renderHistory(); }

 // ---------------------------------------------------------------- catalogues
 const IDP = {
  outfit: ['Kıyafet', [['', 'Fotoğraftaki gibi'], ['a dark navy suit, white shirt and tie', 'Takım elbise + kravat'], ['a dark blazer and plain shirt, no tie', 'Ceket + gömlek'], ['a plain white collared shirt', 'Beyaz gömlek'], ['a plain dark crew-neck sweater', 'Koyu kazak'], ['a plain t-shirt', 'Düz tişört'], ['a modest plain blouse', 'Sade bluz'], ['a school uniform', 'Okul üniforması'], ['a police uniform', 'Polis üniforması'], ['a military uniform', 'Asker üniforması'], ['a doctor\'s white coat', 'Doktor önlüğü'], ['worn, cheap everyday clothes', 'Eskimiş günlük kıyafet']]],
  hair: ['Saç', [['', 'Fotoğraftaki gibi'], ['neatly combed and tidy', 'Taranmış, düzgün'], ['short and neatly trimmed', 'Kısa, tıraşlı'], ['tied back in a neat ponytail', 'Arkada toplu'], ['in a tight bun', 'Topuz'], ['slicked back', 'Geriye taranmış'], ['side-parted classic cut', 'Yandan ayrık klasik'], ['slightly messy, unkempt', 'Dağınık, bakımsız'], ['shaved head', 'Kazınmış'], ['graying hair', 'Kırlaşmış']]],
  groom: ['Sakal / bakım', [['', 'Fotoğraftaki gibi'], ['clean-shaven', 'Sinekkaydı tıraş'], ['short neat stubble', 'Kirli sakal'], ['full trimmed beard', 'Düzgün sakal'], ['a mustache only', 'Yalnız bıyık'], ['natural light makeup', 'Hafif makyaj'], ['no makeup, tired look', 'Makyajsız, yorgun']]],
  bg: ['Fon', [['white', 'Beyaz'], ['light gray', 'Açık gri'], ['light blue', 'Açık mavi'], ['cream', 'Krem'], ['red', 'Kırmızı (eski tip)']]],
  look: ['Görünüm', [['', 'Güncel dijital'], ['slightly washed-out cheap photo-booth print look', 'Fotoğraf kabini baskısı'], ['1990s analog ID photo look, soft focus, slight color cast', '90\'lar analog'], ['1970s faded color ID photo look', '70\'ler soluk renk'], ['black and white vintage ID photo', 'Siyah-beyaz eski']]],
 };
 const ADULT_OPTIONS = {
  genre: ['Kategori / Tür', [
   ['photo_real', 'Fotogerçekçi Porno / Realism'],
   ['hentai_2d', 'Hentai / 2D Anime & Manga'],
   ['render_3d', '3D CGI / Render Erotizm'],
   ['retro_90s', 'Vintage 80s/90s Erotik (Analog Film)'],
   ['art_boudoir', 'Sanatsal Nü / Boudoir & Estetik'],
   ['cosplay', 'Cosplay Erotik']
  ]],
  prod: ['Çekim & Prodüksiyon Tarzı', [
   ['auto', 'Otomatik / Doğal'],
   ['amateur_phone', 'Amatör / Telefon Kamerası (Ev yapımı, ayna, flaşlı)'],
   ['amateur_candid', 'Amatör / Spontan & Samimi (Candid)'],
   ['pov_male', 'POV · Birinci Şahıs (Erkek Gözünden)'],
   ['pov_female', 'POV · Birinci Şahıs (Kadın Gözünden)'],
   ['pro_studio', 'Profesyonel Stüdyo & Işıklandırma'],
   ['cinematic', 'Sinematik Erotizm (Loş & Dramatik Işık)'],
   ['vintage_vhs', '90\'lar VHS Kaset & Nostaljik Çekim']
  ]],
  pose: ['Cinsel Pozisyon', [
   ['auto', 'Otomatik (Tarife göre serbest)'],
   ['missionary', 'Misyoner · Yüz Yüze Birleşim (Missionary)'],
   ['doggystyle', 'Arkadan Birleşim · Doggystyle'],
   ['cowgirl', 'Kadın Üstte · Cowgirl'],
   ['rev_cowgirl', 'Kadın Üstte Ters · Reverse Cowgirl'],
   ['standing', 'Ayakta Birleşme · Duvara Yaslanmış'],
   ['spooning', 'Kaşık / Yan Yana · Spooning'],
   ['sixtynine', '69 Pozisyonu (Karşılıklı Oral)'],
   ['edge_bed', 'Yatak / Koltuk Kenarında Birleşme'],
   ['lap_straddle', 'Kucakta Oturarak Birleşme'],
   ['oral_f', 'Oral Birleşim · Kadına (Cunnilingus)'],
   ['oral_m', 'Oral Birleşim · Erkeğe (Fellatio / Blowjob)'],
   ['deepthroat', 'Oral · Derin Oral (Deepthroat)'],
   ['double_pen', 'Çift Penetrasyon (Double Penetration)'],
   ['foreplay', 'Tutkulu Ön Sevişme & Islak Öpüşme'],
   ['sensual_massage', 'Şehvetli Masaj & Dokunma'],
   ['anal_sex', 'Anal Birleşim (Anal Intercourse)']
  ]],
  skin: ['Doğallık & Ten / Cilt Ayarı', [
   ['natural_matte', 'Doğal Mat Ten (Yağsız, parlamasız, gerçek gözenekler)'],
   ['authentic_real', 'Ultra Doğal Cilt Dokusu (Gerçek gözenekler, benler)'],
   ['subtle_glow', 'Hafif Parlak / Şehvetli Işıltı'],
   ['sweaty_passion', 'Terli & Tutkulu (Aşk teri, sıcak ten)'],
   ['wet_shower', 'Islak / Duş Sonrası (Su damlaları)']
  ]],
  cast: ['Karakter Dinamiği / Kadro', [
   ['hetero_pair', '1 Erkek + 1 Kadın (Heteroseksüel Çift)'],
   ['lesbian_pair', '2 Kadın (Lezbiyen Çift)'],
   ['solo_f', '1 Kadın (Solo Nü / Şehvetli)'],
   ['solo_m', '1 Erkek (Solo)'],
   ['threesome_ffm', '1 Erkek + 2 Kadın (Threesome FFM)'],
   ['threesome_mmf', '2 Erkek + 1 Kadın (Threesome MMF)'],
   ['group', 'Çoklu / Grup']
  ]],
  age: ['Yaş Grubu & Eşleşme', [
   ['young_adult', 'Genç Yetişkin (18-24)'],
   ['adult_25_35', 'Yetişkin (25-34)'],
   ['milf_mature', 'Olgun Kadın / MILF (35-48)'],
   ['elder', 'Yaşlı / Mature (50+)'],
   ['age_gap_my', 'Olgun Erkek & Genç Kadın'],
   ['age_gap_ym', 'Olgun Kadın & Genç Erkek']
  ]],
  body: ['Vücut Tipi & Fizik', [
   ['auto', 'Otomatik / Doğal'],
   ['natural_fit', 'Doğal & Orantılı'],
   ['athletic', 'Atletik & Fit'],
   ['curvy', 'Kıvrımlı / Dolgun (Curvy)'],
   ['petite', 'İnce & Zarif (Petite)'],
   ['muscular_m', 'Kaslı Erkek & Fit Kadın']
  ]],
  setting: ['Mekân & Işık Atmosferi', [
   ['auto', 'Otomatik (Tarife göre)'],
   ['bedroom_dim', 'Loş Yatak Odası & Abajur Işığı'],
   ['luxury_hotel', 'Lüks Otel Süiti & Ayna'],
   ['candle_warm', 'Sıcak Mum Işığı & Gölgeler'],
   ['window_daylight', 'Doğal Pencere Işığı (Sabah/Gündüz)'],
   ['neon_club', 'Gece Kulübü / Neon Loş Işık'],
   ['shower_bath', 'Duş / Buharlı Lüks Banyo'],
   ['outdoor_secluded', 'Gizli Teras / Gün Batımı'],
   ['motel_retro', '90lar Retro Motel Odası']
  ]],
  gaze: ['Bakış & İfade', [
   ['camera_eye', 'Kameraya Doğrudan Bakış (Göz Teması)'],
   ['closed_ecstasy', 'Gözleri Kapalı · Kendinden Geçmiş / Zevk İfadesi'],
   ['looking_partner', 'Partnerine Aşkla & Şehvetle Bakan'],
   ['naughty_smile', 'Cilveli / Şehvetli Gülümseme']
  ]]
 };
 const ADULT_PRESETS = [
  ['amateur_home', '📱 Amatör Ev Çekimi', { genre: 'photo_real', prod: 'amateur_phone', skin: 'authentic_real', setting: 'bedroom_dim', body: 'natural_fit', gaze: 'camera_eye' }, 'Gerçekçi amatör ev çekimi, doğal pencere ve oda ışığı, samimi an'],
  ['luxury_hotel', '🏨 Lüks Otel Süiti', { genre: 'photo_real', prod: 'cinematic', skin: 'natural_matte', setting: 'luxury_hotel', body: 'curvy', gaze: 'looking_partner' }, 'Lüks otel odasında ayna karşısında tutkulu çift, sıcak loş ışık'],
  ['pro_studio', '🎥 Stüdyo Prodüksiyon', { genre: 'photo_real', prod: 'pro_studio', skin: 'natural_matte', setting: 'bedroom_dim', body: 'athletic', gaze: 'closed_ecstasy' }, 'Profesyonel stüdyo ışığında net anatomik detay, keskin odak'],
  ['pov_close', '👁️ POV Yakın Plan', { genre: 'photo_real', prod: 'pov_male', skin: 'authentic_real', setting: 'bedroom_dim', body: 'natural_fit', gaze: 'camera_eye' }, 'Birinci şahıs POV yakın plan, kameraya doğrudan bakan tutkulu ifade'],
  ['hentai_art', '🎨 Hentai / 2D Anime', { genre: 'hentai_2d', prod: 'pro_studio', skin: 'subtle_glow', setting: 'bedroom_dim', body: 'curvy', gaze: 'closed_ecstasy' }, 'Yüksek kaliteli sansürsüz anime hentai illüstrasyonu, canlı renkler'],
  ['vhs_retro', '📼 90lar VHS Retro', { genre: 'retro_90s', prod: 'vintage_vhs', skin: 'authentic_real', setting: 'motel_retro', body: 'natural_fit', gaze: 'naughty_smile' }, '1990lar vintage VHS erotik film karesi, analog sıcak tonlar']
 ];
 const ADULT_QUICK_TAGS = [
  'doğal mat ten, gözenekli gerçekçi cilt',
  'kusursuz yüz ve el anatomisi, 5 parmak',
  'yatak odasında loş sıcak ışık',
  '35mm sinematik lens, sığ alan derinliği',
  'yoğun tutku ve göz teması',
  'ayna yansımasıyla geniş açı'
 ];

 // Moda özel hızlı ayarlar: tümü tarayıcıda İngilizce metin olarak tarife eklenir (ajan sürümünden bağımsız).
 const TL_LAYOUT = [['', 'Otomatik'], ['two_rows', '2 sıra: arkada ayakta, önde oturan'], ['one_row', 'Tek sıra yan yana'], ['center_elders', 'Ortada büyükler, yanlarda gençler'], ['semi', 'Yarım daire'], ['pyramid', 'Piramit (ortada en yüksek)'], ['candid', 'Doğal dağınık, samimi']];
 const TL_LAYOUT_EN = { two_rows: 'arranged in two rows, the back row standing and the front row seated', one_row: 'standing side by side in a single row facing the camera', center_elders: 'the eldest people seated in the center with younger people standing on both sides', semi: 'arranged in a gentle semicircle around the center', pyramid: 'pyramid arrangement with the tallest person in the middle and others stepping down to the sides', candid: 'naturally clustered, relaxed and candid, overlapping slightly' };
 const TL_OUTFIT = [['', 'Otomatik'], ['ottoman', 'Osmanlı (fes, entari)'], ['republic', 'Erken Cumhuriyet (1930’lar)'], ['ww1', '1. Dünya Savaşı askeri'], ['ww2', '2. Dünya Savaşı askeri'], ['1950s', '1950’ler'], ['1970s', '1970’ler'], ['1990s', '1990’lar'], ['victorian', 'Viktorya dönemi'], ['medieval', 'Orta Çağ'], ['modern_suit', 'Modern takım elbise']];
 const TL_OUTFIT_EN = { ottoman: 'wearing authentic late Ottoman Empire clothing of the period (fez, traditional robe or uniform)', republic: 'wearing early Turkish Republic 1930s clothing', ww1: 'wearing an authentic World War I era military uniform', ww2: 'wearing an authentic World War II era military uniform', '1950s': 'wearing 1950s clothing', '1970s': 'wearing 1970s clothing and hairstyle', '1990s': 'wearing 1990s clothing', victorian: 'wearing Victorian era clothing', medieval: 'wearing medieval clothing', modern_suit: 'wearing a well-fitted modern suit' };
 const TL_KEEP = [['', 'Normal'], ['strict', 'Yüzü kesin koru'], ['loose', 'Esnek (sanatsal serbestlik)']];
 const TL_KEEP_EN = { strict: 'preserve the exact facial identity, bone structure, eyes, nose and mouth of the reference person without any alteration or beautification', loose: 'keep the person recognizable while allowing artistic interpretation' };
 const TL_BLEND = [['light', 'Işığı eşitle'], ['scale', 'Ölçeği uyumla'], ['shadow', 'Gölgeleri ekle'], ['grain', 'Film greni / renk dokusu eşitle']];
 const TL_BLEND_EN = { light: 'match the lighting direction, color temperature and intensity across all elements', scale: 'keep realistic relative scale and perspective between elements', shadow: 'add natural contact shadows and cast shadows so elements sit in the scene', grain: 'unify grain, color grade, sharpness and noise so it reads as a single photograph' };
 const TL_EDIT = [['color', 'Renklendir'], ['restore', 'Eski fotoğrafı onar'], ['bg', 'Arka planı değiştir (yüz aynı)'], ['outfit', 'Kıyafeti değiştir'], ['night', 'Gündüzü geceye çevir'], ['remove', 'Nesneyi sil'], ['sharp', 'Netleştir / temizle'], ['winter', 'Kışa çevir']];
 const TL_EDIT_P = { color: 'Siyah beyaz fotoğrafı doğal, dönemine uygun renklerle renklendir; yüzleri ve kompozisyonu aynen koru', restore: 'Bu eski fotoğrafı onar: çizikleri, lekeleri, kırışıkları ve tozu temizle, yüzleri koru, ayrıntıyı netleştir', bg: 'Yüzü ve kişiyi hiç değiştirmeden arka planı şununla değiştir: ', outfit: 'Kişinin yüzünü ve pozunu koruyarak kıyafetini şununla değiştir: ', night: 'Sahneyi gündüzden geceye çevir, yapay ışıkları yak, kompozisyonu koru', remove: 'Görselden şu nesneyi doğal biçimde sil ve boşluğu arka planla doldur: ', sharp: 'Görüntüyü netleştir, gürültü ve bulanıklığı temizle, doğal dokuyu koru', winter: 'Mevsimi kışa çevir, kar yağıyor, diğer her şeyi koru' };
 const TL_CONV = [['oil_portrait_photo', 'Yağlıboya portre'], ['oil_classic', 'Yağlıboya klasik'], ['oil_baroque', 'Yağlıboya Barok'], ['oil_impasto', 'Yağlıboya kalın'], ['pencil_charcoal', 'Kömür kalem'], ['pencil_graphite', 'Kurşun kalem'], ['pencil_ink', 'Mürekkep çizim'], ['watercolor', 'Suluboya'], ['pastel', 'Pastel'], ['engraving', 'Gravür'], ['comic', 'Çizgi roman'], ['anime', 'Anime'], ['sepia', 'Sepya eski fotoğraf'], ['bw_docu', 'Siyah-beyaz'], ['noir', 'Film noir']];
 const MODES = {
  t2i: { icon: I('sparkles', 15), name: 'Metinden Görsel', desc: 'Tarifinizi sıfırdan görsele çevirir.',
   tip: 'Kaynak görsel eklemezseniz sıfırdan üretilir; eklerseniz tarif ve seçtiğiniz stil / çekim / efekt ayarları o görsele uygulanır (yüz ve kompozisyon korunur). Öznenin ne olduğunu, nerede durduğunu, ışığı ve havayı tek paragrafta anlatın. Afiş için “üstte başlık boşluğu bırak” gibi yerleşim notları ekleyin.',
   slots: [['Kaynak görsel (isteğe bağlı)', 'Eklersen seçimlerin bu görsele uygulanır', false]], ph: 'Örn: Ahşap masada duran mat siyah seramik kahve fincanı, yanında kahve çekirdekleri, sabah penceresinden gelen yumuşak ışık',
   chips: ['Beyaz zeminde ürün çekimi, yumuşak gölge', 'Film afişi kompozisyonu, üstte başlık için boşluk', 'Minimal maskot karakter, düz renkler', 'Modern ofiste doğal ışıkta ekip toplantısı'] },
  adult: { adminOnly: true, icon: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`, name: 'Yetişkin', desc: 'Özel yetişkin, erotizm ve pornografi stüdyosu (Yalnızca Yönetici)',
   tip: 'Tarifinizi ve aşağıdaki ayrıntılı pozisyon, tür, çekim tarzı, ten doğallığı ve karakter ayarlarını belirleyin. Fotogerçekçi, Hentai ve vintage üretim desteklenir.',
   slots: [], ph: 'Örn: İki yetişkin sevgilinin yatak odasında tutkulu ve samimi anı, loş sıcak ışık, gerçekçi doğal ten dokusu',
   chips: ['Yatak odasında loş ışıkta tutkulu çift, sinematik ve doğal', 'Amatör ev yapımı fotoğraf, doğal flaş ışığı, samimi an', 'Stüdyo ışığında estetik ve sanatsal nü kompozisyon', 'Anime / Hentai tarzında detaylı ve renkli illüstrasyon', '90lar vintage VHS erotik estetiği, nostaljik renk tonları'] },
  likeness: { icon: I('scan', 15), name: 'Portre Benzetme', desc: 'Yüzü koruyarak yeni sahne, kıyafet veya stil üretir.',
   tip: 'En iyi sonuç: önden, net, iyi ışıklı, tek kişilik yüz fotoğrafı. İkinci kutuya farklı açıdan bir fotoğraf eklemek benzerliği belirgin artırır. Tarifte yalnızca değişmesini istediğinizi yazın.',
   slots: [['Yüz fotoğrafı', 'Önden · net · tek kişi', true], ['Ek açı (önerilir)', 'Profil veya ¾ açı', false], ['Kıyafet / stil', 'İsteğe bağlı', false]],
   ph: 'Örn: Lacivert takım elbiseli kurumsal vesikalık portre, gri stüdyo fonu, yumuşak ışık',
   chips: ['Kurumsal vesikalık, lacivert takım, gri fon', 'Yağmurlu gece, neon ışıklı sinematik portre', 'Rönesans yağlı boya portre', 'Pixar tarzı 3D animasyon karakteri', 'Süper kahraman kostümü, şehir manzarası', 'Gün batımında dış çekim düğün portresi'] },
  cast: { icon: I('user', 15), name: 'Kadro', desc: 'Birden çok kişiyi kendi portreleriyle eşler: grup fotoğrafındaki her kişiye ya da yeni sahneye.',
   tip: 'İki yol: (1) Bir sahne / grup fotoğrafı ekleyin, yüzlere tıklayıp kişileri numaralandırın ve her numaraya o kişinin portresini bağlayın. (2) Fotoğrafsız: kişileri ekleyip konumlarını seçin, sahneyi tarifte anlatın. Her kişiye 2–3 farklı açıdan net yüz fotoğrafı benzerliği belirgin artırır.',
   slots: [], ph: 'Sahne: ne oluyor, nerede, kim ne yapıyor? Örn: Üç arkadaş gece yağmurda neon tabelalı bir sokakta yürüyor, 1 numara şemsiye tutuyor',
   chips: ['Aile fotoğrafı, stüdyo fonu, herkes kameraya bakıyor', 'Kurumsal ekip fotoğrafı, modern ofis', 'Film afişi: kişiler kahramanca poz veriyor', 'Düğün masası, sıcak akşam ışığı'] },
  montage: { icon: I('layers', 15), name: 'Fotomontaj', desc: '2–3 görseli tek, tutarlı bir sahnede birleştirir.',
   tip: 'Görselleri numarasıyla anın: “Görsel 1’deki kişi, Görsel 2’deki ürünü tutuyor”. Işık, perspektif ve gölgeler otomatik eşitlenir.',
   slots: [['Görsel 1', 'Ana kişi / sahne', true], ['Görsel 2', 'Eklenecek öğe / mekân', true], ['Görsel 3', 'İsteğe bağlı', false]],
   ph: 'Örn: Görsel 1’deki kadın, Görsel 2’deki parfüm şişesini iki eliyle tutuyor; arka plan Görsel 3’teki plaj',
   chips: ['Görsel 1’deki kişi Görsel 2’deki ürünü elinde tutuyor', 'Görsel 1’deki kişiyi Görsel 2’deki mekâna yerleştir', 'İki kişiyi aynı karede yan yana, aynı ışıkta göster', 'Ürünü sahnenin ortasına gerçekçi gölgeyle yerleştir'] },
  edit: { icon: I('pen', 15), name: 'Düzenle', desc: 'Görseli yazılı talimatla değiştirir, gerisini korur.',
   tip: 'Tek seferde tek değişiklik isteyin; sonucu referans yapıp sıradaki değişikliği uygulayın. Böylece kimlik ve kompozisyon bozulmaz.',
   slots: [['Düzenlenecek görsel', '', true]], ph: 'Örn: Arka planı kaldır ve saf beyaz stüdyo zemini yap',
   chips: ['Arka planı kaldır, saf beyaz zemin', 'Işığı altın saat gün batımı yap', 'Kıyafeti siyah deri ceket yap', 'Görseldeki yazıları temizle', 'Mevsimi kışa çevir, kar yağıyor', 'Saç rengini platin sarı yap'] },
  convert: { icon: I('refresh', 15), name: 'Dönüştür', desc: 'Fotoğrafı yağlıboya, karakalem, kömür, suluboya gibi bir tarza çevirir; yüz, poz ve kompozisyon korunur.',
   tip: 'Fotoğrafı ekleyin, aşağıdan dönüştürme türünü seçin ve üretin. İsterseniz tarife ek istek yazın (örn. sıcak tonlar, kalın fırça izi). Yüz ve kompozisyon korunur; yalnız çizim / boyama tarzı değişir.',
   slots: [['Dönüştürülecek fotoğraf', 'Net bir fotoğraf', true]], ph: 'İsteğe bağlı ek istek: örn. sıcak tonlar, belirgin fırça izi, kâğıt dokusu', chips: [] },
  upscale: { icon: I('upscale', 15), name: 'Büyüt', desc: '4 kata kadar büyütür (en uzun kenar 4096 px). SeedVR2 AI PC’de ayrıntı ekler, ücretsizdir.',
   tip: 'Baskı ve büyük ekran için. Yapay zekâ ayrıntıyı yeniden çizer; yüzlerde önce Talimatla Düzenle ile kusurları giderin, sonra büyütün.',
   slots: [['Büyütülecek görsel', '', true]], ph: '', chips: [], noPrompt: true },
  rmbg: { icon: I('scissors', 15), name: 'Arka Plan Sil', desc: 'Kişiyi ya da ürünü dekupe eder; saydam PNG verir (AI PC, ücretsiz).',
   tip: 'Fotomontaj ve 3D için ideal. Saç telleri ve yarı saydam kenarlar korunur. Sonucu “Referans” ile montaja ya da “3D” ile 3D stüdyosuna gönderebilirsiniz.',
   slots: [['Dekupe edilecek görsel', 'Kişi · ürün · nesne', true]], ph: '', chips: [], noPrompt: true },
 };
 // Stil kartı önizlemeleri: her stilin karakterini anlatan küçük vektör çizimler (80×60).
 const SA = (defs, body) => `<svg viewBox="0 0 80 60" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg"><defs>${defs}</defs>${body}</svg>`;
 const LG = (id, a, b, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
 const RG = (id, a, b, cx = .5, cy = .5, r = .6) => `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>`;
 const STYLE_ART = {
  photo: SA(LG('a', '#8fb3d9', '#f3d9b5') + LG('b', '#4d6b52', '#22352a'), `<rect width="80" height="60" fill="url(#a)"/><circle cx="58" cy="20" r="7" fill="#fff4d6" opacity=".9"/><path d="M0 44 18 26l12 12 10-9 18 17 22-14v28H0z" fill="#5f7d8f" opacity=".7"/><path d="M0 50 14 40l14 8 16-10 18 12 18-6v16H0z" fill="url(#b)"/>`),
  product: SA(RG('a', '#ffffff', '#cfd2d8', .5, .35, .75) + LG('b', '#3a3f4a', '#111318', 1, 0), `<rect width="80" height="60" fill="url(#a)"/><ellipse cx="40" cy="50" rx="18" ry="3.5" fill="#000" opacity=".18"/><rect x="32" y="16" width="16" height="33" rx="4" fill="url(#b)"/><rect x="36" y="10" width="8" height="7" rx="1.5" fill="#c9a86a"/><rect x="34.5" y="19" width="2.5" height="26" rx="1.2" fill="#fff" opacity=".35"/><rect x="35" y="28" width="10" height="7" rx="1" fill="#e7e2d6"/>`),
  poster: SA('', `<rect width="80" height="60" fill="#14151a"/><circle cx="56" cy="34" r="20" fill="#e11d48"/><rect x="-6" y="38" width="60" height="9" fill="#f59e0b" transform="rotate(-18 24 42)"/><rect x="8" y="8" width="34" height="5" rx="1" fill="#f8fafc"/><rect x="8" y="16" width="22" height="3" rx="1" fill="#f8fafc" opacity=".6"/><rect x="8" y="50" width="16" height="2.5" rx="1" fill="#f8fafc" opacity=".5"/>`),
  portrait: SA(RG('a', '#5b4636', '#1b1410', .3, .25, .9) + LG('b', '#e9bf9f', '#b07a5a'), `<rect width="80" height="60" fill="url(#a)"/><path d="M22 60c2-12 9-17 18-17s16 5 18 17z" fill="#2c2f3a"/><ellipse cx="40" cy="27" rx="10" ry="12.5" fill="url(#b)"/><path d="M29 25c0-10 6-14 11-14 7 0 12 5 11 15-2-6-6-8-11-8s-9 2-11 7z" fill="#2a1b12"/><path d="M50 22c3 5 3 11 0 15" stroke="#ffd9a0" stroke-width="1.4" fill="none" opacity=".8"/>`),
  cinematic: SA(LG('a', '#0c3b3f', '#e8742a', 1, 1), `<rect width="80" height="60" fill="url(#a)"/><rect width="80" height="9" fill="#050505"/><rect y="51" width="80" height="9" fill="#050505"/><circle cx="60" cy="30" r="9" fill="#ffb35c" opacity=".55"/><path d="M0 44h80v7H0z" fill="#06191b" opacity=".85"/><path d="M24 44v-15l2-2 2 2v15z" fill="#06191b"/><circle cx="26" cy="25" r="2.4" fill="#06191b"/>`),
  illustration: SA(LG('a', '#6d28d9', '#f472b6', 1, 1), `<rect width="80" height="60" fill="url(#a)"/><circle cx="20" cy="18" r="8" fill="#fde68a"/><path d="M0 48c12-10 22-12 34-6s22 4 46-8v26H0z" fill="#3b0764" opacity=".55"/><path d="M0 54c16-8 30-6 44-2s24 2 36-4v12H0z" fill="#1e1b4b"/><path d="M52 40c2-10 8-14 10-14s4 6 2 14z" fill="#22c55e"/><path d="M60 26v18" stroke="#14532d" stroke-width="1.2"/>`),
  flat: SA('', `<rect width="80" height="60" fill="#f1efe7"/><rect x="8" y="10" width="26" height="26" rx="13" fill="#2563eb"/><path d="M40 46 54 18l14 28z" fill="#facc15"/><rect x="14" y="40" width="22" height="12" rx="2" fill="#f43f5e"/><circle cx="62" cy="14" r="4" fill="#111827"/>`),
  render3d: SA(RG('a', '#2b2d42', '#0e0f1a', .5, .4, .8) + RG('b', '#f5f3ff', '#6d28d9', .35, .3, .7) + RG('c', '#fde68a', '#d97706', .35, .3, .7), `<rect width="80" height="60" fill="url(#a)"/><ellipse cx="40" cy="50" rx="24" ry="4" fill="#000" opacity=".45"/><circle cx="34" cy="33" r="15" fill="url(#b)"/><circle cx="56" cy="40" r="8" fill="url(#c)"/><ellipse cx="29" cy="26" rx="4" ry="2.5" fill="#fff" opacity=".7"/>`),
  anime: SA(LG('a', '#7dd3fc', '#fbcfe8'), `<rect width="80" height="60" fill="url(#a)"/><path d="M8 22c4-6 12-6 15-1 4-4 12-2 12 4H8z" fill="#fff" opacity=".9"/><path d="M48 14c3-4 9-4 11 0 3-2 8 0 8 3H48z" fill="#fff" opacity=".85"/><path d="M0 46c10-4 18-3 26 0l8-10 9 10c10-3 22-4 37 0v14H0z" fill="#6366f1" opacity=".55"/><path d="M0 52c20-4 40-4 80 0v8H0z" fill="#312e81"/><g fill="#fff"><circle cx="20" cy="40" r=".7"/><circle cx="60" cy="34" r=".7"/></g>`),
  cartoon: SA('', `<rect width="80" height="60" fill="#fb923c"/><circle cx="62" cy="14" r="22" fill="#fdba74" opacity=".6"/><circle cx="40" cy="32" r="16" fill="#fde047" stroke="#1f2937" stroke-width="2"/><circle cx="34" cy="28" r="3" fill="#fff" stroke="#1f2937" stroke-width="1.5"/><circle cx="46" cy="28" r="3" fill="#fff" stroke="#1f2937" stroke-width="1.5"/><circle cx="35" cy="28.5" r="1.3" fill="#1f2937"/><circle cx="47" cy="28.5" r="1.3" fill="#1f2937"/><path d="M33 36q7 7 14 0" stroke="#1f2937" stroke-width="2" fill="#ef4444"/>`),
  watercolor: SA('<filter id="f"><feTurbulence baseFrequency=".06" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale="6"/><feGaussianBlur stdDeviation="1.2"/></filter>', `<rect width="80" height="60" fill="#fbf7ef"/><g filter="url(#f)" opacity=".75"><circle cx="24" cy="26" r="15" fill="#7dd3fc"/><circle cx="50" cy="34" r="16" fill="#f9a8d4"/><circle cx="40" cy="18" r="10" fill="#fde68a"/><circle cx="62" cy="16" r="8" fill="#a7f3d0"/></g>`),
  free: SA('<linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d4f84b"/><stop offset=".35" stop-color="#38bdf8"/><stop offset=".7" stop-color="#a78bfa"/><stop offset="1" stop-color="#f472b6"/></linearGradient>', `<rect width="80" height="60" fill="url(#a)"/><path d="M40 14l3.5 9.5L53 27l-9.5 3.5L40 40l-3.5-9.5L27 27l9.5-3.5z" fill="#fff" opacity=".9"/><circle cx="58" cy="42" r="2" fill="#fff" opacity=".8"/><circle cx="20" cy="16" r="1.5" fill="#fff" opacity=".8"/>`),
  war_epic: SA(LG('a', '#2a1a10', '#f59e0b') + RG('b', '#fff3c4', '#f97316', .5, .5, .5), `<rect width="80" height="60" fill="url(#a)"/><circle cx="54" cy="30" r="13" fill="url(#b)" opacity=".85"/><path d="M38 30c4-10 26-12 32 0 6 4 4 12-4 12H40c-8 0-8-8-2-12z" fill="#57534e" opacity=".6"/><path d="M0 48h80v12H0z" fill="#1c1410"/><g fill="#0c0806"><path d="M12 48v-9l2-3 2 3v9z"/><circle cx="14" cy="34.5" r="1.8"/><path d="M14 38l7-4" stroke="#0c0806" stroke-width="1"/><path d="M24 48v-8l2-3 2 3v8z"/><circle cx="26" cy="35.5" r="1.7"/><path d="M58 48l4-8h10l4 8z"/><path d="M64 40h-6" stroke="#0c0806" stroke-width="1.5"/></g>`),
  war_gritty: SA(LG('a', '#57534e', '#27272a') + RG('b', '#a8a29e', '#44403c', .5, .45, .55), `<rect width="80" height="60" fill="url(#a)"/><circle cx="40" cy="30" r="22" fill="url(#b)" opacity=".5"/><path d="M27 34c0-10 6-16 13-16s13 6 13 16z" fill="#3f4636"/><path d="M24 34h32v3H24z" fill="#2b3026"/><path d="M33 37v8c0 4 14 4 14 0v-8" fill="#2a2420" opacity=".8"/><g fill="#d6d3d1" opacity=".35"><circle cx="12" cy="12" r=".8"/><circle cx="66" cy="20" r=".8"/><circle cx="18" cy="50" r=".8"/><circle cx="70" cy="48" r=".8"/></g><rect width="80" height="60" fill="#78716c" opacity=".12"/>`),
  war_archival: SA(LG('a', '#d6d3d1', '#57534e') + '<filter id="g"><feTurbulence baseFrequency=".9" numOctaves="1" seed="5"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .35 0"/><feBlend in="SourceGraphic" mode="multiply"/></filter>', `<g filter="url(#g)"><rect width="80" height="60" fill="url(#a)"/><path d="M0 44h80v16H0z" fill="#44403c"/><g fill="#1c1917"><path d="M16 44v-10l2-3 2 3v10z"/><circle cx="18" cy="29.5" r="2"/><path d="M28 44v-9l2-3 2 3v9z"/><circle cx="30" cy="30.5" r="1.8"/><path d="M48 44l3-6h14l3 6z"/><path d="M58 38h10" stroke="#1c1917" stroke-width="1.5"/></g></g><rect x="1" y="1" width="78" height="58" fill="none" stroke="#fafaf9" stroke-width="2"/>`),
  war_night: SA(LG('a', '#020617', '#1e3a8a'), `<rect width="80" height="60" fill="url(#a)"/><circle cx="62" cy="14" r="3" fill="#fde68a"/><circle cx="62" cy="14" r="9" fill="#f59e0b" opacity=".25"/><g stroke-width="1.2" stroke-linecap="round"><path d="M6 40 30 24" stroke="#fbbf24"/><path d="M12 46 38 30" stroke="#f97316" opacity=".8"/><path d="M78 36 54 26" stroke="#ef4444" opacity=".8"/></g><path d="M0 46c14-4 26-2 40 0s26 0 40-2v16H0z" fill="#030712"/><circle cx="30" cy="44" r="3" fill="#fbbf24" opacity=".7"/>`),
 };
 // Aynı sayfada birden çok SVG olduğu için gradyan/filtre kimlikleri stil anahtarıyla öneklenir.
 for (const k of Object.keys(STYLE_ART)) STYLE_ART[k] = STYLE_ART[k].replace(/id="/g, `id="sa-${k}-`).replace(/url\(#/g, `url(#sa-${k}-`);
 const STYLES = [
  ['photo', 'linear-gradient(140deg,#5d6b7e,#c9b49a 70%,#efe2cf)', 'Fotoğraf'], ['product', 'radial-gradient(circle at 50% 60%,#ffffff,#d6d3d1 55%,#8f8a85)', 'Ürün'], ['poster', 'linear-gradient(150deg,#111 0 35%,#e11d48 35% 70%,#f59e0b 70%)', 'Afiş'], ['portrait', 'radial-gradient(circle at 50% 40%,#e7b899,#8a5a44 60%,#2a1d17)', 'Portre'],
  ['cinematic', 'linear-gradient(140deg,#0b4f4c,#155e63 40%,#f97316)', 'Sinematik'], ['illustration', 'linear-gradient(140deg,#7c3aed,#db2777 60%,#fbbf24)', 'İllüstrasyon'], ['flat', 'linear-gradient(135deg,#2563eb 0 50%,#facc15 50% 75%,#f43f5e 75%)', 'Vektör'], ['render3d', 'radial-gradient(circle at 35% 30%,#e0e7ff,#6366f1 45%,#1e1b4b)', '3D Render'],
  ['anime', 'linear-gradient(160deg,#fbcfe8,#a5b4fc 60%,#67e8f9)', 'Anime'], ['cartoon', 'radial-gradient(circle at 30% 35%,#fde047 0 25%,transparent 26%),linear-gradient(140deg,#fb7185,#f97316)', 'Karikatür'], ['watercolor', 'radial-gradient(circle at 25% 35%,#bae6fd,transparent 55%),radial-gradient(circle at 75% 65%,#fbcfe8,transparent 55%),#fef9ef', 'Suluboya'], ['free', 'conic-gradient(from 210deg,#d4f84b,#38bdf8,#a78bfa,#f472b6,#d4f84b)', 'Serbest'],
  ['war_epic', 'linear-gradient(170deg,#1c1917,#7c2d12 55%,#fbbf24)', 'Epik savaş'], ['war_gritty', 'linear-gradient(170deg,#27272a,#57534e 60%,#a8a29e)', 'Sert gerçekçi'], ['war_archival', 'linear-gradient(170deg,#0c0a09,#78716c 70%,#d6d3d1)', 'Arşiv / 2. DS'], ['war_night', 'radial-gradient(circle at 70% 30%,#f59e0b,transparent 25%),linear-gradient(170deg,#020617,#1e3a8a)', 'Gece çatışması'],
  ['oil_classic', 'radial-gradient(circle at 30% 30%,#e9c46a,transparent 40%),linear-gradient(150deg,#6b3f1d,#b5651d 55%,#e9c46a)', 'Yağlıboya · klasik'], ['oil_impasto', 'repeating-linear-gradient(35deg,#d97706 0 7px,#b91c1c 7px 14px,#1d4ed8 14px 21px,#eab308 21px 28px)', 'Yağlıboya · kalın (impasto)'], ['oil_baroque', 'radial-gradient(circle at 35% 35%,#d6a15f,#4a2c17 45%,#0b0705)', 'Yağlıboya · Barok'], ['oil_impress', 'radial-gradient(circle at 25% 30%,#fde68a,transparent 35%),radial-gradient(circle at 70% 70%,#93c5fd,transparent 40%),linear-gradient(140deg,#a7f3d0,#fbcfe8)', 'Yağlıboya · empresyonist'], ['oil_knife', 'linear-gradient(170deg,#1e3a5f 0 40%,#c2410c 40% 62%,#365314 62%)', 'Yağlıboya · palet bıçağı'], ['oil_realist', 'linear-gradient(150deg,#3b2a20,#8c6a4a 55%,#d9b98a)', 'Yağlıboya · gerçekçi portre'],
  ['pencil', 'linear-gradient(135deg,#f5f5f4,#a8a29e 60%,#57534e)', 'Karakalem'], ['comic', 'radial-gradient(circle at 70% 30%,#fde047 0 18%,transparent 19%),linear-gradient(140deg,#ef4444,#1d4ed8)', 'Çizgi roman'],
  ['sensual', 'linear-gradient(160deg,#4c0519,#be123c 55%,#fda4af)', 'Sensüel / sanatsal'], ['sensual_nude', 'linear-gradient(160deg,#881337,#e11d48 55%,#ffe4e6)', 'Çıplak / Sanatsal Nü'], ['glamour', 'linear-gradient(160deg,#1c1917,#a16207 55%,#fde68a)', 'Glamur / moda'],
  ['tjfilm', 'linear-gradient(160deg,#1e293b,#334155 50%,#94a3b8)', 'TJ Film · 35mm'], ['grainscape', 'linear-gradient(160deg,#44403c,#78716c 50%,#d6d3d1)', 'Grainscape Ultrareal'], ['arr26_retro', 'linear-gradient(160deg,#7c2d12,#ea580c 50%,#fde047)', 'ARR26 Retro · 70s'], ['revival90s', 'linear-gradient(160deg,#1e1b4b,#4338ca 50%,#f43f5e)', 'Revival 90s · Flaşlı'], ['flux_film', 'linear-gradient(160deg,#0f172a,#334155 50%,#38bdf8)', 'Flux Film Camera'],
  ['poster_graphic', 'linear-gradient(150deg,#0f172a 0 40%,#ef4444 40% 70%,#f59e0b 70%)', 'Grafik Afiş'], ['poster_vintage', 'linear-gradient(150deg,#78350f,#d97706 60%,#fef3c7)', 'Vintage Afiş'], ['poster_bauhaus', 'linear-gradient(135deg,#dc2626 0 33%,#2563eb 33% 66%,#facc15 66%)', 'Bauhaus Afiş'],
  ['mont_modern', 'linear-gradient(135deg,#475569,#94a3b8 50%,#e2e8f0)', 'Fotomontaj · günümüz'],
  ['mont_historic', 'linear-gradient(135deg,#292524,#78716c 55%,#d6d3d1)', 'Fotomontaj · tarihî'],
  ['family_modern', 'linear-gradient(135deg,#fde68a,#fb923c 60%,#be185d)', 'Aile fotoğrafı · modern'],
  ['family_vintage', 'linear-gradient(135deg,#78350f,#b45309 55%,#fde68a)', 'Aile fotoğrafı · eski albüm'],
  ['family_studio', 'linear-gradient(135deg,#1e293b,#64748b 55%,#e2e8f0)', 'Aile · stüdyo portre'],
  ['sepia', 'linear-gradient(135deg,#3b2a1a,#8b6b43 55%,#e7d3a8)', 'Sepya eski fotoğraf'],
  ['bw_docu', 'linear-gradient(135deg,#0a0a0a,#737373 60%,#f5f5f5)', 'Siyah-beyaz belgesel'],
  ['war_photo_ww1', 'linear-gradient(170deg,#1c1917,#57534e 55%,#a8a29e)', 'Savaş fotoğrafı · 1. DS'],
  ['war_photo_korea', 'linear-gradient(170deg,#0f172a,#475569 55%,#cbd5e1)', 'Savaş muhabiri · modern'],
  ['war_color_ww2', 'linear-gradient(170deg,#3f3f1c,#6b7280 55%,#d4d4d8)', 'Renkli 2. DS fotoğrafı'],
  ['pencil_charcoal', 'linear-gradient(135deg,#0c0a09,#44403c 55%,#d6d3d1)', 'Kömür kalem'],
  ['pencil_graphite', 'linear-gradient(135deg,#fafaf9,#a8a29e 60%,#57534e)', 'Kurşun kalem · ince'],
  ['pencil_ink', 'linear-gradient(135deg,#fafaf9,#1c1917 70%)', 'Mürekkep çizim'],
  ['pastel', 'linear-gradient(135deg,#fbcfe8,#fde68a 50%,#a5f3fc)', 'Pastel boya'],
  ['oil_portrait_photo', 'linear-gradient(150deg,#2b1d14,#7c5a3c 55%,#e0bb8a)', 'Fotoğraftan yağlıboya portre'],
  ['oil_landscape', 'linear-gradient(170deg,#1d4ed8,#65a30d 60%,#a16207)', 'Yağlıboya manzara'],
  ['gouache', 'linear-gradient(135deg,#ef4444,#f59e0b 50%,#10b981)', 'Guaj / akrilik'],
  ['engraving', 'linear-gradient(135deg,#f5f5f4,#292524)', 'Gravür / tahta baskı'],
  ['noir', 'linear-gradient(135deg,#000,#404040 60%,#e5e5e5)', 'Film noir'],
  ['news_photo', 'linear-gradient(135deg,#1e3a8a,#64748b 55%,#e5e7eb)', 'Haber fotoğrafı'],
  ['passport_id', 'linear-gradient(135deg,#e2e8f0,#94a3b8 60%,#f8fafc)', 'Vesikalık / kimlik'],
  ['gore_horror', 'linear-gradient(170deg,#0a0a0a,#450a0a 55%,#b91c1c)', 'Korku · kanlı'], ['gore_visceral', 'linear-gradient(170deg,#1c1917,#7f1d1d 60%,#dc2626)', 'Vahşet · sert gerçekçi'], ['gore_darkfantasy', 'linear-gradient(170deg,#0f172a,#4c1d95 50%,#991b1b)', 'Karanlık fantezi · kanlı'], ['gore_slasher', 'linear-gradient(170deg,#111827,#b91c1c 45%,#fef2f2 46% 50%,#111827 51%)', 'B-film / slasher'],
 ];
 const STYLE_CATS = [['pop', 'Popüler'], ['mont', 'Montaj & Aile'], ['photo', 'Fotoğraf'], ['analog', 'Retro & Analog'], ['poster', 'Afiş & Grafik'], ['oil', 'Yağlıboya'], ['pen', 'Kalem & Kömür'], ['draw', 'Çizim / sanat'], ['war', 'Savaş'], ['gore', 'Kanlı'], ['sens', 'Sensüel & Nü'], ['all', 'Tümü']];
 const styleFavs = () => { try { const a = JSON.parse(localStorage.getItem('sd-style-favs') || '[]'); return Array.isArray(a) ? a.filter(x => typeof x === 'string') : []; } catch { return []; } };
 const toggleStyleFav = k => { try { const a = styleFavs(); const i = a.indexOf(k); if (i >= 0) a.splice(i, 1); else a.push(k); localStorage.setItem('sd-style-favs', JSON.stringify(a)); } catch {} };
 const STYLE_CAT_KEYS = {
  mont: ['mont_modern', 'mont_historic', 'family_modern', 'family_vintage', 'family_studio', 'sepia', 'bw_docu', 'news_photo', 'noir', 'passport_id'],
  pen: ['pencil', 'pencil_charcoal', 'pencil_graphite', 'pencil_ink', 'pastel', 'engraving', 'comic'],
  pop: ['photo', 'mont_modern', 'mont_historic', 'family_modern', 'war_gritty', 'war_archival', 'oil_portrait_photo', 'pencil_charcoal', 'portrait', 'cinematic', 'sepia', 'free'],
  photo: ['photo', 'portrait', 'product', 'cinematic', 'poster', 'glamour'],
  analog: ['tjfilm', 'grainscape', 'arr26_retro', 'revival90s', 'flux_film', 'photo'],
  poster: ['poster', 'poster_graphic', 'poster_vintage', 'poster_bauhaus', 'flat', 'illustration'],
  oil: ['oil_classic', 'oil_impasto', 'oil_baroque', 'oil_impress', 'oil_knife', 'oil_realist', 'oil_portrait_photo', 'oil_landscape', 'gouache'],
  draw: ['illustration', 'flat', 'render3d', 'anime', 'cartoon', 'watercolor', 'pencil', 'comic', 'poster', 'poster_graphic', 'poster_vintage', 'poster_bauhaus'],
  war: ['war_epic', 'war_gritty', 'war_archival', 'war_night', 'war_photo_ww1', 'war_photo_korea', 'war_color_ww2'],
  gore: ['gore_horror', 'gore_visceral', 'gore_darkfantasy', 'gore_slasher'],
  sens: ['sensual', 'sensual_nude', 'glamour'],
 };
 const STYLE_BASE = {mont_modern: 'photo', mont_historic: 'free', family_modern: 'photo', family_vintage: 'photo', family_studio: 'portrait', sepia: 'free', bw_docu: 'free', war_photo_ww1: 'war_archival', war_photo_korea: 'war_gritty', war_color_ww2: 'war_gritty', pencil_charcoal: 'pencil', pencil_graphite: 'pencil', pencil_ink: 'pencil', pastel: 'watercolor', oil_portrait_photo: 'oil_realist', oil_landscape: 'oil_classic', gouache: 'illustration', engraving: 'pencil', noir: 'free', news_photo: 'photo', passport_id: 'portrait'};
 const STYLE_X_EN = {
   mont_modern: 'seamless photorealistic composite photograph, perfectly matched lighting, shadows, perspective, color grade and film grain across all elements, no visible edges or cut-out halos, contemporary documentary realism',
   mont_historic: 'seamless photorealistic historical photo composite, period-accurate clothing, architecture and props, authentic vintage camera characteristics, matched grain, tonality and lens softness, convincing archival photograph',
   family_modern: 'natural warm family photograph, genuine relaxed expressions, soft natural light, true-to-life skin tones, candid yet well composed, contemporary home or outdoor setting',
   family_vintage: 'vintage family album photograph, faded warm colors, soft focus, light film grain, period clothing and furnishings, slightly yellowed print look',
   family_studio: 'formal studio family portrait, neatly arranged group, soft key light with fill, plain painted backdrop, sharp faces, professional retouch-free realism',
   sepia: 'antique sepia-toned photograph, 19th and early 20th century albumen print look, soft vignette, fine cracks and fading, period-accurate detail',
   bw_docu: 'black and white documentary photograph, high tonal range, natural grain, photojournalism realism, strong but natural contrast',
   war_photo_ww1: 'authentic World War I era trench photograph, glass plate negative look, soft focus, vignette, mud and barbed wire, period-accurate uniforms and gear',
   war_photo_korea: 'modern war correspondent photograph, telephoto compression, natural light, dust, authentic uniforms and equipment, unposed documentary realism',
   war_color_ww2: 'colorized-look World War II photograph, muted olive and khaki palette, period-accurate uniforms, vehicles and weapons, natural film grain',
   pencil_charcoal: 'charcoal drawing on textured paper, rich velvety blacks, smudged soft tonal gradients, expressive hatching, visible paper grain',
   pencil_graphite: 'fine graphite pencil drawing, detailed cross-hatching, precise delicate lines, realistic shading, white paper',
   pencil_ink: 'pen and ink drawing, fine crosshatched lines, stippling, high contrast black ink on cream paper, engraved illustration look',
   pastel: 'soft pastel chalk drawing on toned paper, velvety blended color, visible chalk texture, gentle highlights',
   oil_portrait_photo: 'convert into a realistic oil painting portrait, preserve exact likeness, composition and pose, fine glazed brushwork, canvas texture, warm studio lighting',
   oil_landscape: 'traditional oil painting landscape, layered brushwork, rich natural palette, canvas texture, atmospheric depth',
   gouache: 'gouache and acrylic painting, flat opaque color areas, visible brush edges, matte finish, bold harmonious palette',
   engraving: 'antique engraving, woodcut print look, fine parallel line shading, black ink on aged paper, period book illustration',
   noir: 'film noir still, hard directional light, deep shadows, venetian blind patterns, black and white, 1940s atmosphere',
   news_photo: 'press agency news photograph, candid unposed moment, available light, slightly grainy, sharp decisive composition, true-to-life colors',
   passport_id: 'plain studio ID-style portrait, neutral expression, even frontal lighting, plain light background, sharp face'
 };
  // Savaş filmi stilleri: ajan 2.4.2'de de var; eski ajan stil okumadığı için tarayıcı bu metni tarife ekler.
 const WAR_STYLE_EN = {
  war_epic: 'epic war film still, large-scale battlefield, dramatic smoke and fire, volumetric light through dust, anamorphic widescreen',
  war_gritty: 'gritty realistic war film still, desaturated bleach-bypass grade, handheld combat camera feel, motion blur, dirt and debris, visceral realism',
  war_archival: 'authentic WWII-era archival war photograph, black and white, heavy film grain, period-accurate uniforms and equipment',
  war_night: 'night battle from a war film, tracer fire, muzzle flashes and flares lighting the smoke, deep shadows, cinematic tension',
 };
 const WAR_CHIPS = ['Siperde mevzilenmiş askerler, yakında top mermisi patlıyor', 'Çamurlu cephede ilerleyen tank ve piyade', 'Sahile çıkarma, dalgalar ve yoğun ateş altında askerler', 'Yıkık şehirde sokak çatışması, toz ve moloz', 'Gökyüzünde it dalaşı yapan savaş uçakları', 'Yaralı askeri sürükleyen sıhhiyeci, etrafta duman', 'Gece baskını, işaret fişeği ve iz mermileri', 'Komutan yüzü yakın plan, kir ve ter, arkada ateş'];
 // Savaş sahnelerinde şiddet yoğunluğu (yalnız savaş stilleriyle gösterilir; tarife İngilizce eklenir).
 // Türkçe tarifte “kan” geçiyorsa çeviri / düzenleme modeli bunu suya çevirebiliyor: İngilizce açık tarif eklenir.
 const bloodHint = t => /(^|[^a-zçğıöşü])(kan|kanlı|kanı|kanın|kandan|kanlar|kanları|kanama|kanamalı|kanıyor|kanlar içinde)(?![a-zçğıöşü])/i.test(String(t || '')) ? ' The liquid is dark red blood, not water: realistic film special-effects blood, red color clearly visible' : '';
 const GORE = {
  low: ['Hafif', 'Kan yok · toz ve duman', 'no blood, dust, smoke and debris only, intense but clean action'],
  cinematic: ['Sinematik', 'Kir, yara, ölçülü kan', 'realistic war film violence, dirt, sweat, minor wounds and some blood, R-rated war movie intensity'],
  graphic: ['Yoğun', 'Kan sıçraması, ağır yaralar', 'graphic war film violence, blood splatter, realistic gory battle wounds, blood-soaked uniforms, brutal aftermath of combat, practical special effects makeup realism'],
 };
 const GORE_CHIPS = ['Kan sıçramış üniformalar ve yüzler', 'Yaralı askerler, kanlı sargılar', 'Çatışma sonrası savaş alanı, düşmüş askerler', 'Patlamayla savrulan askerler, kan ve toz', 'Sahra hastanesinde ağır yaralılar', 'Süngü hücumu, yakın dövüş'];
 const WEAPON_CHIPS = ['2. Dünya Savaşı dönemi sürgülü tüfek ve miğferli piyade', 'Kum torbası arkasında ağır makineli tüfek mevzisi', 'Ateş eden obüs bataryası, namlu ağzı alevi', 'Çamurlu yolda ilerleyen tank kolu', 'Alçak irtifada uçan pervaneli savaş uçakları', 'Modern taarruz tüfekli özel kuvvetler timi', 'Omzunda roketatar taşıyan asker', 'Savaş gemisinden top atışı, denizde duman'];
 const WEAPON_PROP_CHIPS = ['Siyah zeminde dönem tüfeği, film prop ürün çekimi', 'Ahşap masada tabanca ve fişekler, sinematik ışık', 'Askeri teçhizat flat lay: miğfer, matara, telsiz, fişeklik'];
 const WAR_MOTION_CHIPS = ['Arkada patlama, şok dalgası ve yükselen toz bulutu', 'Askerler siperden çıkıp ileri koşuyor', 'Sarsıntılı el kamerası, yakın patlamalarla titreyen kadraj', 'Tank namlusu ateş ediyor, geri tepme ve duman', 'Ağır çekimde uçuşan kıvılcımlar ve moloz', 'Bayrak duman içinde dalgalanıyor, dramatik ağır çekim'];
 const FORMATS = [
  ['auto', 'Kaynak', 0, 0], ['1:1', 'Kare', 1024, 1024], ['4:5', 'Instagram', 896, 1120], ['9:16', 'Story', 768, 1344], ['16:9', 'Yatay', 1344, 768],
  ['3:2', 'Fotoğraf', 1216, 832], ['2:3', 'Poster', 832, 1248], ['A4', 'A4 dikey', 864, 1216], ['21:9', 'Banner', 1536, 640], ['custom', 'Özel', 0, 0],
 ];
 const ERAS = [['modern', 'Günümüz'], ['near_future', 'Yakın gelecek (2050)'], ['cyberpunk', 'Gelecek · siberpunk'], ['far_future', 'Uzak gelecek · bilim kurgu'], ['post_apoc', 'Kıyamet sonrası'], ['2000s', '2000\'ler'], ['1990s', '1990\'lar'], ['1980s', '1980\'ler'], ['1970s', '1970\'ler'], ['1960s', '1960\'lar'], ['1950s', '1950\'ler'], ['1940s', '1940\'lar · Noir'], ['1930s', '1930\'lar'], ['1920s', '1920\'ler'], ['1900s', '1900\'ler başı'], ['1800s', '19. yüzyıl'], ['ottoman', 'Osmanlı (16.–17. yy)'], ['renaissance', 'Rönesans'], ['medieval', 'Orta Çağ'], ['ancient', 'Antik Çağ'], ['stone_age', 'Taş Devri']];
 const PHOTO = {
  scene: ['Sahne türü', [['', 'Otomatik'], ['family', 'Aile fotoğrafı'], ['group', 'Grup / toplu fotoğraf'], ['wedding', 'Düğün / nişan'], ['school', 'Okul / sınıf fotoğrafı'], ['street', 'Sokak / belgesel'], ['reportage', 'Foto-muhabir (olay yeri)'], ['monument', 'Anıt / tarihî mekân önünde'], ['interior', 'İç mekân yaşam'], ['workplace', 'İş / atölye'], ['military_group', 'Askerî birlik fotoğrafı'], ['ceremony', 'Tören / resmî geçit']]],
  shot: ['Çekim planı', [['', 'Otomatik'], ['portrait', 'Yakın portre'], ['medium', 'Bel plan'], ['full', 'Boy plan'], ['environmental', 'Geniş / ortamla'], ['macro', 'Makro'], ['top_down', 'Tepeden (flat lay)'], ['high_angle', 'Yüksek açı'], ['low_angle', 'Alt açı']]],
  lens: ['Objektif', [['', 'Otomatik'], ['24mm', '24mm geniş'], ['35mm', '35mm sinematik'], ['50mm', '50mm doğal'], ['85mm', '85mm portre · bokeh'], ['105mm', '105mm makro'], ['135mm', '135mm tele']]],
  lighting: ['Işık', [['', 'Otomatik'], ['studio_softbox', 'Stüdyo softbox'], ['golden_hour', 'Altın saat'], ['window_light', 'Pencere ışığı'], ['rembrandt', 'Rembrandt'], ['high_key', 'High-key (aydınlık)'], ['low_key', 'Low-key (karanlık)'], ['neon_rim', 'Neon kenar ışığı'], ['candlelight', 'Mum ışığı'], ['overcast', 'Bulutlu gün'], ['night_city', 'Gece · şehir ışıkları'], ['moonlight', 'Ay ışığı'], ['blue_hour', 'Mavi saat'], ['sunset', 'Gün batımı'], ['sunrise', 'Gün doğumu'], ['street_lamp', 'Sokak lambası'], ['rain_night', 'Yağmurlu gece'], ['fire_glow', 'Ateş / şömine'], ['stage_spot', 'Sahne spotu'], ['foggy', 'Sisli'], ['boudoir', 'Loş / sıcak yatak odası ışığı'], ['sensual_shadows', 'Vücut hatlarını belirginleştiren gölgeler'], ['red_neon', 'Kırmızı loş neon']]],
  film: ['Renk / film', [['', 'Otomatik'], ['portra400', 'Kodak Portra 400'], ['cinestill800t', 'CineStill 800T'], ['fuji400h', 'Fuji 400H'], ['hasselblad', 'Hasselblad orta format'], ['leica', 'Leica'], ['tri_x', 'Tri-X siyah-beyaz'], ['tjfilm', 'TJ Film Stili · 35mm sinematik'], ['grainscape', 'Grainscape Ultrareal'], ['arr26', 'ARR26 Analog Retro · 70s-80s'], ['revival90s', 'Revival 90s · Flaşlı çekim'], ['flux_film', 'Flux Film Camera · Leica/Hasselblad']]],
  tod: ['Gün saati', [['', 'Otomatik'], ['dawn', 'Şafak'], ['morning', 'Sabah'], ['noon', 'Öğle (sert güneş)'], ['afternoon', 'Öğleden sonra'], ['sunset', 'Gün batımı'], ['blue_hour', 'Mavi saat'], ['night', 'Gece'], ['overcast', 'Kapalı gün · yumuşak ışık']]],
  wear: ['Eskitme / yıpranma', [['', 'Yok'], ['light', 'Hafif solmuş'], ['faded', 'Solmuş renkler'], ['scratched', 'Çizik ve tozlu'], ['creased', 'Katlanmış / buruşuk baskı'], ['water', 'Su lekeli'], ['torn', 'Yırtık kenarlı'], ['polaroid', 'Polaroid çerçeve'], ['negative', 'Negatif film şeridi']]],
  qual: ['Fotoğrafçı kalitesi', [['', 'Otomatik'], ['film_amateur', 'Filmli makine · amatör'], ['film_pro', 'Filmli makine · profesyonel'], ['phone_amateur', 'Cep telefonu · amatör'], ['phone_pro', 'Cep telefonu · profesyonel'], ['dslr_pro', 'Profesyonel makine (dijital)'], ['current', 'Güncel (modern dijital)']]],
  people: ['Kişi sayısı', [['', 'Otomatik'], ['1', '1 kişi'], ['2', '2 kişi'], ['3', '3 kişi'], ['4', '4 kişi'], ['5', '5 kişi'], ['6', '6 kişi'], ['8', '8 kişi'], ['10', '10 kişi'], ['crowd', 'Kalabalık'], ['custom', 'Rakam yaz…']]],
  angle: ['Kamera açısı', [['', 'Otomatik'], ['eye', 'Göz hizası'], ['low', 'Alttan (kahraman)'], ['high', 'Üstten'], ['birds', 'Kuş bakışı / drone'], ['worms', 'Yerden'], ['dutch', 'Eğik (Dutch)'], ['ots', 'Omuz üstü'], ['profile', 'Profil'], ['back', 'Arkadan']]],
  comp: ['Kompozisyon', [['', 'Otomatik'], ['center', 'Ortalanmış'], ['thirds', 'Üçler kuralı'], ['negative', 'Boşluklu (yazı alanı)'], ['leading', 'Yönlendiren çizgiler'], ['framed', 'Çerçeve içinde'], ['closeup', 'Sıkı kadraj'], ['wide', 'Geniş manzara']]],
  depth: ['Alan derinliği', [['', 'Otomatik'], ['shallow', 'Sığ · bulanık arka plan'], ['deep', 'Derin · her şey net'], ['tilt', 'Tilt-shift minyatür'], ['motion', 'Hareket bulanıklığı']]],
  bgd: ['Arka plan netliği / fon', [['', 'Otomatik'], ['sharp', 'Tam net · her şey keskin'], ['sharp_max', 'Maksimum net · özne küçük, tüm ortam keskin'], ['slight', 'Hafif bulanık'], ['blur', 'Bulanık (bokeh)'], ['extreme', 'Çok bulanık · yalnız özne net'], ['x_tilt', 'Tilt-shift minyatür'], ['x_motion', 'Hareket bulanıklığı'], ['detailed', 'Detaylı / zengin arka plan'], ['simple', 'Sade arka plan'], ['white', 'Beyaz stüdyo fonu'], ['black', 'Siyah fon'], ['gray', 'Gri stüdyo fonu'], ['color', 'Düz renkli fon'], ['gradient', 'Gradyan fon']]],
  palette: ['Renk paleti', [['', 'Otomatik'], ['warm', 'Sıcak tonlar'], ['cool', 'Soğuk tonlar'], ['pastel', 'Pastel'], ['vivid', 'Canlı / doygun'], ['muted', 'Soluk / mat'], ['mono', 'Tek renk'], ['bw', 'Siyah-beyaz'], ['teal_orange', 'Teal & turuncu'], ['earth', 'Toprak tonları'], ['neon', 'Neon']]],
  mood: ['Atmosfer', [['', 'Otomatik'], ['calm', 'Sakin / huzurlu'], ['dramatic', 'Dramatik'], ['joyful', 'Neşeli'], ['mysterious', 'Gizemli'], ['romantic', 'Romantik'], ['epic', 'Epik'], ['melancholy', 'Hüzünlü'], ['dark', 'Karanlık / gerilimli'], ['luxury', 'Lüks / premium'], ['minimal', 'Minimal / sade'], ['sensual', 'Sensüel / baştan çıkarıcı'], ['flirty', 'Flörtöz / çapkın'], ['erotic', 'Erotik / tutkulu'], ['intimate', 'Samimi / mahrem']]],
  weather: ['Hava', [['', 'Otomatik'], ['sunny', 'Güneşli'], ['cloudy', 'Bulutlu'], ['rain', 'Yağmur'], ['snow', 'Kar'], ['fog', 'Sis'], ['storm', 'Fırtına'], ['wind', 'Rüzgâr'], ['dust', 'Toz / pus']]],
  sunfx: ['Güneş efekti', [['', 'Yok / otomatik'], ['flare', 'Lens flare (parlama)'], ['starburst', 'Yıldız ışık patlaması'], ['backlit_sun', 'Güneş arkadan · kenar ışığı'], ['god_rays', 'Güneş ışınları (god rays)'], ['blown_sun', 'Patlamış güneş · aşırı pozlama'], ['sun_peek', 'Ağaç / bina ardından güneş'], ['golden_haze', 'Altın sis · sıcak pus'], ['sun_dust', 'Işıkta uçuşan toz']]],
  flash: ['Flaş efekti', [['', 'Yok / otomatik'], ['direct', 'Doğrudan flaş · sert gölge'], ['burst', 'Flaş patlaması'], ['paparazzi', 'Paparazzi flaşları'], ['night_flash', 'Gece flaşlı çekim'], ['fill', 'Dolgu flaşı · gündüz'], ['ring', 'Halka flaş'], ['blown_flash', 'Flaştan yanmış yüzey'], ['party', 'Parti / kulüp flaşı']]],
  burn: ['Fotoğraf yanması', [['', 'Yok'], ['light_leak', 'Film ışık sızması (kırmızı-turuncu)'], ['film_burn', 'Film yanığı · kenar yanması'], ['overexp', 'Aşırı pozlama · yanık ışık'], ['washed', 'Soluk beyazlaşmış parlak alanlar'], ['cross', 'Çapraz işlem renk kayması'], ['sunburn_edge', 'Güneş yanığı kenar vinyeti'], ['double', 'Çift pozlama']]],
  glow: ['Parıltı / bloom', [['', 'Yok'], ['bloom', 'Bloom · yumuşak parıltı'], ['halation', 'Halation · kırmızı hale'], ['dreamy', 'Rüya gibi yumuşak sis'], ['anamorphic', 'Anamorfik mavi yatay çizgi'], ['neon_bloom', 'Neon parıltı'], ['backlight_haze', 'Arkadan ışık sisi'], ['sparkle', 'Parıldayan ışık noktaları (bokeh)']]],
  fxint: ['Efekt şiddeti', [['', 'Orta'], ['subtle', 'Hafif'], ['strong', 'Güçlü / dramatik']]],
  expr: ['Yüz ifadesi', [['', 'Otomatik'], ['smile', 'Güler yüzlü'], ['laugh', 'Kahkaha atan'], ['soft_smile', 'Hafif tebessüm'], ['serious', 'Ciddi'], ['angry', 'Sinirli'], ['frown', 'Çatık kaşlı'], ['sad', 'Mutsuz / üzgün'], ['crying', 'Ağlayan'], ['surprised', 'Şaşkın'], ['scared', 'Korkmuş'], ['thoughtful', 'Düşünceli'], ['confident', 'Kendinden emin'], ['tired', 'Yorgun'], ['shy', 'Utangaç'], ['determined', 'Kararlı'], ['proud', 'Gururlu'], ['disgusted', 'Tiksinmiş'], ['neutral', 'Nötr'], ['sultry', 'Baştan çıkarıcı'], ['flirty', 'Flörtöz'], ['pout', 'Dudak büküş'], ['aroused', 'Şehvetli / uyarılmış'], ['pleasure', 'Zevk alan / buğulu'], ['ecstasy', 'Kendinden geçmiş'], ['biting_lip', 'Dudak ısıran'], ['whispering', 'Fısıldayan']]],
  view: ['Figür yönü', [['', 'Otomatik'], ['front', 'Önden'], ['three_q', 'Üç çeyrek (¾)'], ['side_l', 'Yandan · sola dönük'], ['side_r', 'Yandan · sağa dönük'], ['back', 'Arkadan'], ['back_three_q', 'Arkadan ¾'], ['over_shoulder', 'Omuz üstünden bakış']]],
  hairstyle: ['Saç biçimi', [['', 'Otomatik'], ['short', 'Kısa'], ['long', 'Uzun'], ['curly', 'Kıvırcık'], ['wavy', 'Dalgalı'], ['braid', 'Örgü'], ['ponytail', 'At kuyruğu'], ['bun', 'Topuz'], ['slick', 'Geriye taralı'], ['buzz', 'Kısa kesim (asker)'], ['headscarf', 'Başörtülü'], ['hat', 'Şapkalı']]],
  beard: ['Sakal / bıyık', [['', 'Otomatik'], ['clean', 'Tıraşlı'], ['stubble', 'Kirli sakal'], ['short_beard', 'Kısa sakal'], ['full_beard', 'Gür sakal'], ['mustache', 'Bıyık'], ['handlebar', 'Kıvrık bıyık (dönem)'], ['goatee', 'Keçi sakalı']]],
  acc: ['Aksesuar', [['', 'Yok / otomatik'], ['glasses', 'Gözlük'], ['sunglasses', 'Güneş gözlüğü'], ['hat', 'Şapka'], ['fez', 'Fes / kalpak'], ['helmet', 'Miğfer'], ['scarf', 'Atkı / eşarp'], ['watch', 'Saat / mücevher'], ['medals', 'Madalya / rütbe'], ['bag', 'Çanta / sırt çantası']]],
  hair: ['Saç rengi', [['', 'Otomatik'], ['blonde', 'Sarışın'], ['platinum', 'Platin sarısı'], ['light_brown', 'Kumral'], ['brown', 'Kahverengi'], ['black', 'Siyah'], ['red', 'Kızıl'], ['auburn', 'Kestane kızılı'], ['gray', 'Kır / gri'], ['white', 'Beyaz'], ['bald', 'Kel'], ['custom', 'Özel renk…']]],
  gaze: ['Bakış', [['', 'Otomatik'], ['camera', 'Kameraya bakıyor'], ['away', 'Uzağa bakıyor'], ['down', 'Aşağı bakıyor'], ['up', 'Yukarı bakıyor'], ['side', 'Yana bakıyor'], ['closed', 'Gözler kapalı'], ['sexy', 'Seksi / baştan çıkarıcı'], ['half_closed', 'Yarı kapalı süzgün gözler'], ['intense', 'Yoğun / delici']]],
  pose: ['Duruş / hareket', [['', 'Otomatik'], ['standing', 'Ayakta'], ['sitting', 'Oturuyor'], ['walking', 'Yürüyor'], ['running', 'Koşuyor'], ['arms_crossed', 'Kollar kavuşturulmuş'], ['hands_pockets', 'Eller cepte'], ['leaning', 'Yaslanmış'], ['pointing', 'İşaret ediyor'], ['working', 'Çalışıyor'], ['talking', 'Konuşuyor'], ['dancing', 'Dans ediyor'], ['lying', 'Uzanmış'], ['lean_wall', 'Duvara yaslanmış'], ['hair_touch', 'Eliyle saçını okşuyor'], ['nude_artistic', 'Çıplak sanatsal poz']]],
  age: ['Yaş', [['', 'Otomatik'], ['child', 'Çocuk'], ['teen', 'Genç (ergen)'], ['young', 'Genç yetişkin'], ['adult', 'Yetişkin'], ['middle', 'Orta yaş'], ['elder', 'Yaşlı']]],
  outfit: ['Kıyafet', [['', 'Otomatik'], ['nude', 'Giysisiz / Çıplak (Nude)'], ['topless', 'Üstü çıplak (Topless)'], ['bottomless', 'Altı çıplak'], ['sheer_lingerie', 'Transparan tül iç çamaşırı'], ['sensual_lace', 'Dantelli seksi iç çamaşırı'], ['unbuttoned_shirt', 'Önü açık gömlek'], ['silk_robe_open', 'Açık ipek sabahlık'], ['wet_look', 'Islak transparan kıyafet'], ['casual', 'Günlük'], ['business', 'İş / takım elbise'], ['elegant', 'Şık / davet'], ['sport', 'Spor'], ['uniform', 'Üniforma / iş kıyafeti'], ['traditional', 'Geleneksel'], ['winter', 'Kışlık'], ['summer', 'Yazlık'], ['street', 'Sokak modası'], ['swim_bikini', 'Bikini'], ['swim_one', 'Mayo'], ['swim_shorts', 'Deniz şortu'], ['underwear', 'İç giyim'], ['evening_slit', 'Yırtmaçlı gece elbisesi'], ['silk_robe', 'İpek sabahlık'], ['satin_dress', 'Saten elbise']]],
 };
 const QUALITIES = { preview: [I('eye', 15), 'Önizleme', '768 px · en hızlı'], draft: [I('bolt', 15), 'Hızlı', '6 adım'], high: [I('gauge', 15), 'En iyi', '8 adım · önerilen'] };
 const VIDEO_SHOT = {
  shot: ['Çekim ölçeği', [
   ['', 'Otomatik'],
   ['extreme_closeup', 'Aşırı yakın (Macro/Göz/Doku)'],
   ['closeup_face', 'Yakın yüz planı (Close-up)'],
   ['medium_shot', 'Bel plan (Medium shot)'],
   ['full_body', 'Tam boy (Full body)'],
   ['wide_cinematic', 'Geniş sinematik plan (Wide)'],
   ['macro_detail', 'Makro detay planı'],
   ['drone_aerial', 'Hava / Drone çekimi'],
   ['low_angle_hero', 'Alt açı / Heybetli (Hero)']
  ]],
  lens: ['Objektif / Lens', [
   ['', 'Otomatik'],
   ['35mm_cine', '35mm Sinematik Lens'],
   ['50mm_natural', '50mm Doğal İnsan Gözü'],
   ['85mm_portrait', '85mm Portre & Bokeh'],
   ['24mm_wide', '24mm Geniş Açı'],
   ['anamorphic', 'Anamorfik Sinema Lensi (Oval bokeh)']
  ]],
  lighting: ['Işıklandırma', [
   ['', 'Otomatik'],
   ['cinematic_dramatic', 'Dramatik Sinematik Işık'],
   ['golden_hour', 'Altın Saat (Golden Hour)'],
   ['soft_diffused', 'Yumuşak Difüze Stüdyo Işığı'],
   ['neon_cyber', 'Siber Neon / Gece Işıltısı'],
   ['candle_warm', 'Sıcak Mum Işığı'],
   ['moody_lowkey', 'Low-Key / Film Noir'],
   ['natural_daylight', 'Doğal Gün Işığı'],
   ['overcast_soft', 'Bulutlu Yumuşak Gün Işığı']
  ]],
  atmosphere: ['Atmosfer & Ruh Hali', [
   ['', 'Otomatik'],
   ['cinematic_epic', 'Epik Sinematik Atmosfer'],
   ['romantic_sensual', 'Romantik & Duygusal'],
   ['suspense_thrill', 'Gerilim / Gizemli'],
   ['nostalgic_vintage', '90lar Analog Nostalji'],
   ['energetic_action', 'Yüksek Enerjili Aksiyon'],
   ['calm_peaceful', 'Sakin & Dingin'],
   ['erotic_passion', 'Tutkulu & Şehvetli']
  ]],
  motion_feel: ['Hareket & Fizik Hissi', [
   ['', 'Otomatik'],
   ['smooth_glide', 'Pürüzsüz Gimbal Süzülüşü'],
   ['handheld_shaky', 'Gerçekçi El Kamerası (Hafif titreşim)'],
   ['slow_motion', 'Ağır Çekim (Slow Motion)'],
   ['hair_wind_flow', 'Rüzgârda Saç & Kumaş Fiziği'],
   ['micro_breath', 'Mikro Hareketler (Nefes & Göz kırpma)'],
   ['bullet_time', 'Bullet-Time 360 Dönüş'],
   ['hyper_speed', 'Hızlı Dinamik Akış']
  ]],
  weather: ['Hava & Çevre', [
   ['', 'Otomatik'],
   ['clear', 'Açık & Berrak'],
   ['rain_wet_ground', 'Yağmurlu & Islak Zemin'],
   ['foggy_mist', 'Yoğun Sis & Duman'],
   ['snow_falling', 'Hafif Kar Yağışı'],
   ['wind_storm', 'Rüzgarlı & Fırtınalı'],
   ['dust_particles', 'Işıkta Uçuşan Toz Zerrecikleri']
  ]],
  color_grade: ['Renk & Film Tonu', [
   ['', 'Otomatik'],
   ['teal_orange', 'Teal & Orange (Klasik Sinema)'],
   ['kodak_vision3', 'Kodak Vision3 500T 35mm Film'],
   ['moody_dark', 'Moody / Desature Karanlık Sinema'],
   ['vivid_rich', 'Canlı & Doygun Renkler'],
   ['vintage_vhs', '90lar VHS Kaset Renkleri'],
   ['classic_bw', 'Klasik Yüksek Kontrast Siyah-Beyaz']
  ]]
 };
 const ENGINE_CATS = {
  all: '🌟 Tümü',
  fast: '⚡ Hızlı & Temel',
  flux: '🔥 Flux & Krea',
  cloud: '☁️ Bulut',
  anime: '🎨 Anime & Sanat',
  multitask: '🧠 Çoklu & Metin',
  adult: '🔞 Yetişkin'
 };
 const ENGINE_CAT_MAP = {
  flux: ['flux_krea', 'fluxedup', 'flux_uncensored', 'chroma'],
  adult: ['fluxedup', 'flux_uncensored', 'chroma', 'pony_realism', 'big_love', 'lustify', 'bigasp'],
  fast: ['zimage', 'zimage_nsfw', 'zimagegguf', 'realvis', 'juggernaut'],
  multitask: ['qwen', 'qwenedit'],
  anime: ['illustrious', 'pony_v6', 'zl_oil', 'zl_vangogh'],
  cloud: ['gemini', 'openai', 'higgsfield', 'hfcli', 'tvmcp', 'magnific']
 };
 const ENGINES = {
  auto: ['Otomatik', 'Moda ve tarife göre en iyi model'],
  flux_krea: ['FLUX.1 Krea [dev]', 'Belgesel, doku, çamur ve fotoğrafik gerçekçilik · AI PC'],
  qwen: ['Qwen-Image', 'Kalabalık sahneler, çok öğeli kompozisyonlar ve tabelalar · AI PC'],
  chroma: ['Chroma Unlocked v5.0', 'Flux 1.0 sansürsüz & sınırsız üretim · en yüksek detay · AI PC'],
  pony_realism: ['Pony Realism v2.2', 'SDXL tabanlı fotogerçekçi yetişkin ve portre modeli · AI PC'],
  big_love: ['Big Love XL v3', 'SDXL tabanlı tutkulu çift, aşk ve samimiyet sahneleri · AI PC'],
  lustify: ['Lustify v2.0', 'SDXL NSFW model · optimize edilmiş mat ten ve anatomik koruma'],
  bigasp: ['BigASP v2.5', 'SDXL sansürsüz model · 35mm fotoğraf optimizasyonlu'],
  realvis: ['RealVisXL v5.0', 'SDXL ultra fotogerçekçi portre ve detay modeli'],
  illustrious: ['Illustrious-XL v1.1', 'SDXL dünya standardı anime / manga & Hentai modeli · AI PC'],
  pony_v6: ['Pony Diffusion V6 XL', 'SDXL anime ve çok yönlü illüstrasyon modeli · AI PC'],
  fluxedup: ['Fluxed Up', 'En yüksek fotogerçekçilik ve kusursuz çift anatomisi · AI PC'],
  flux_uncensored: ['Flux Uncensored v2', 'Flux + Sansürsüz LoRA · kusursuz çift birleşimi · AI PC'],
  zimage_nsfw: ['Z-Image Turbo (Sansürsüz)', 'Z-Image Turbo filtresiz & sansürsüz üretim modeli'],
  juggernaut: ['Juggernaut XL', 'SDXL tabanlı fotogerçekçi model · metinden görsel'],
  zimage: ['Z-Image Turbo', 'Fotogerçekçi metinden görsel · ultra hızlı'],
  zimagegguf: ['Z-Image Turbo · GGUF', 'Nicemlenmiş (Q8) model · daha az bellek kullanır'],
  zl_oil: ['Yağlıboya (LoRA)', 'Z-Image Turbo + yağlıboya LoRA · kalın fırça, tuval dokusu'],
  zl_vangogh: ['Van Gogh stili (LoRA)', 'Z-Image Turbo + Van Gogh LoRA · girdaplı fırça'],
  qwenedit: ['Qwen Image Edit', 'Portre benzetme, kadro, montaj ve düzenleme'],
  gemini: ['Gemini · Nano Banana', 'Güçlü portre benzetme, düzenleme ve yazı'],
  openai: ['GPT Image', 'ChatGPT görsel modeli · yazı ve kompozisyon'],
  higgsfield: ['Higgsfield', 'Higgsfield API · çoklu referanslı düzenleme'],
  hfcli: ['Higgsfield (hesabım)', 'Üyelik kredinizle: Nano Banana, Seedream, GPT Image, FLUX…'],
  tvmcp: ['TopView (hesabım)', 'Üyelik kredinizle: GPT Image 2, Seedream, Nano Banana, Midjourney, Imagen…'],
  seedvr2: ['SeedVR2', 'Ayrıntı ekleyen yerel büyütme · ücretsiz'],
  ultrasharp: ['4x-UltraSharp', 'Hızlı yerel büyütme · ücretsiz'],
  magnific: ['Magnific', 'Ayrıntı ekleyen profesyonel büyütme (Creative / Precision)'],
  rmbg: ['BiRefNet', 'Yerel arka plan silme · ücretsiz']
 };
 const UP_ENG = ['auto', 'seedvr2', 'ultrasharp', 'magnific'];
 const ADMIN_ENGINES = new Set(['big_love', 'lustify', 'bigasp']);
 // Higgsfield (hesabım): AI PC'deki Higgsfield aracı kullanıcının kendi üyeliğiyle üretir; kredi hesabından düşer.
 const HF_IMG = [['nano_banana_pro', 'Nano Banana Pro · ≈2 kredi'], ['nano_banana_2_1', 'Nano Banana 2.1'], ['seedream_5_5', 'Seedream 5.5'], ['gpt_image_2_6', 'GPT Image 2.6'], ['flux_3_image', 'FLUX 3'], ['text2image_soul_v2', 'Higgsfield Soul 2.0'], ['nano_banana_2_lite', 'Nano Banana 2 Lite · ≈1 kredi'], ['seedream_v5_lite', 'Seedream 5.0 Lite · ≈1 kredi'], ['z_image', 'Z Image · ≈0,15 kredi (referanssız)']];
 const HF_VID = [['kling4_0', 'Kling 4.0 · ≈32 kredi'], ['kling_4_0_flash', 'Kling 4.0 Flash · ≈30 kredi'], ['kling3_0', 'Kling 3.0'], ['seedance_2_5', 'Seedance 2.5'], ['seedance_2_0_mini', 'Seedance 2.0 Mini · ≈5 kredi'], ['veo3_1', 'Veo 3.1'], ['veo3_1_lite', 'Veo 3.1 Lite · ≈12 kredi'], ['wan3_0', 'Wan 3.0']];
 // Hesap motorları (kredi): Higgsfield (komut satırı aracı) + TopView (MCP). Model listeleri AI PC'den gelir (caps.hfmodels / caps.tvmodels:
 // "i~kimlik~Ad|v~kimlik~Ad"); liste henüz gelmediyse Higgsfield için yukarıdaki sabit liste kullanılır.
 const ACC = e => e === 'hfcli' || e === 'tvmcp';
 const accModels = (eng, kind) => {
  const raw = String(eng === 'tvmcp' ? (caps.tvmodels || '') : (caps.hfmodels || ''));
  const out = raw.split('|').map(x => x.split('~')).filter(x => x.length >= 2 && x[0] === kind && x[1]).map(x => [x[1], x[2] || x[1]]);
  return out.length ? out : (eng === 'tvmcp' ? [] : (kind === 'i' ? HF_IMG : HF_VID));
 };
 const accFirst = (eng, kind) => (accModels(eng, kind)[0] || [''])[0];
 const accSel = (id, eng, kind, cur) => {
  const list = accModels(eng, kind), name = eng === 'tvmcp' ? 'TopView' : 'Higgsfield';
  if (!list.length) return `<small style="display:block;margin-top:8px;color:var(--k-dim);font-size:11px">${name} model listesi AI PC’den bekleniyor… (bir dakika içinde gelir)</small>`;
  if (!list.some(([k]) => k === cur)) cur = list[0][0];
  return `<div style="margin-top:8px"><span class="ams-lbl" style="margin-top:0">${name} modeli · ${list.length} seçenek</span><select class="ams-sel" id="${id}" style="width:100%">${list.map(([k, l]) => `<option value="${esc(k)}" ${k === cur ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select><small style="display:block;margin-top:6px;color:var(--k-dim);font-size:11px;line-height:1.45">Üretim ${name} hesabınızın kredisinden düşer. Çekim ayarları ve stil tarife eklenir; üretim sürerken AI PC başka iş yapabilir.</small></div>`;
 };
 const hfSel = (id, list, cur) => `<div style="margin-top:8px"><span class="ams-lbl" style="margin-top:0">Higgsfield modeli</span><select class="ams-sel" id="${id}" style="width:100%">${list.map(([k, l]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select><small style="display:block;margin-top:6px;color:var(--k-dim);font-size:11px;line-height:1.45">Üretim Higgsfield hesabınızın kredisinden düşer (yazılan değerler yaklaşık).</small></div>`;
 const BASE_SEC = { flux_krea: { preview: 150, draft: 175, high: 235, ultra: 235 }, qwen: { preview: 100, draft: 125, high: 150, ultra: 150 }, chroma: { preview: 25, draft: 35, high: 50, ultra: 50 }, pony_realism: { preview: 20, draft: 30, high: 45, ultra: 45 }, big_love: { preview: 20, draft: 30, high: 45, ultra: 45 }, illustrious: { preview: 20, draft: 30, high: 45, ultra: 45 }, pony_v6: { preview: 20, draft: 30, high: 45, ultra: 45 }, zimage_nsfw: { preview: 16, draft: 30, high: 38, ultra: 38 }, juggernaut: { preview: 20, draft: 30, high: 45, ultra: 45 }, realvis: { preview: 20, draft: 30, high: 45, ultra: 45 }, bigasp: { preview: 20, draft: 30, high: 45, ultra: 45 }, lustify: { preview: 20, draft: 30, high: 45, ultra: 45 }, fluxedup: { preview: 160, draft: 190, high: 250, ultra: 250 }, flux_uncensored: { preview: 150, draft: 180, high: 235, ultra: 235 }, zl_oil: { preview: 18, draft: 32, high: 42, ultra: 42 }, zl_vangogh: { preview: 18, draft: 32, high: 42, ultra: 42 }, zimage: { preview: 16, draft: 30, high: 38, ultra: 38 }, zimagegguf: { preview: 18, draft: 32, high: 42, ultra: 42 }, qwenedit: { draft: 150, high: 190, ultra: 290 }, upscale: { draft: 40, high: 40, ultra: 40 }, gemini: { draft: 20, high: 35, ultra: 60 }, openai: { draft: 35, high: 70, ultra: 110 }, higgsfield: { draft: 40, high: 60, ultra: 90 }, hfcli: { preview: 35, draft: 35, high: 50, ultra: 50 }, tvmcp: { preview: 40, draft: 40, high: 60, ultra: 60 }, magnific: { draft: 90, high: 90, ultra: 90 }, seedvr2: { draft: 120, high: 120, ultra: 120 }, ultrasharp: { draft: 40, high: 40, ultra: 40 }, rmbg: { draft: 15, high: 15, ultra: 15 } };
 const CAMERAS = [['Auto', 'Otomatik (sahneye göre)'], ['Static', 'Sabit'], ['Zoom In', 'Yaklaş (dolly in)'], ['Zoom Out', 'Uzaklaş (dolly out)'], ['Pan Left', '⬅️ Sola pan'], ['Pan Right', 'Sağa pan'], ['Pan Up', 'Yukarı tilt'], ['Pan Down', 'Aşağı tilt'], ['ClockWise (CW)', 'Etrafında dön (orbit)'], ['Tracking', 'Takip çekimi'], ['Crane Up', 'Vinç yükselişi'], ['Handheld', 'El kamerası']];
 const MOTION_CHIPS = ['Hafif nefes alma, göz kırpma ve doğal mimikler', 'Saçlar ve kıyafet rüzgârda hafifçe dalgalanıyor', 'Kişi kameraya dönüp gülümsüyor', 'Logo ışıltıyla beliriyor, parçacıklar dağılıyor', 'Ürün kendi ekseninde yavaşça dönüyor', 'Sinematik yürüyüş, arka plan hafif bulanık', 'Çizgi film karakteri el sallıyor, abartılı animasyon'];

 function resolveEngine(mode, wanted) {
  if (mode === 'convert') mode = 'edit';
  const ref = ['likeness', 'montage', 'edit', 'cast'].includes(mode);
  if (mode === 'rmbg') return 'rmbg';
  if (mode === 'upscale') {
   // Yerel önce: SeedVR2 → 4x-UltraSharp; bulut (ücretli) yalnız seçilirse ya da AI PC kapalıysa.
   if (wanted === 'magnific' && cloudUp()) return 'magnific';
   if (isCloud(wanted) && cloudImg(wanted)) return wanted;
   if (wanted === 'seedvr2' && online && caps.seedvr2) return 'seedvr2';
   if (wanted === 'ultrasharp' && online && (!caps.agent || caps.upscaler)) return 'ultrasharp';
   if (online && caps.seedvr2) return 'seedvr2';
   if (online && (!caps.agent || caps.upscaler)) return 'ultrasharp';
   if (cloudUp()) return 'magnific';
   if (cloud.image.length) return cloud.image[0].id;
   return 'ultrasharp';
  }
  if (wanted === 'hfcli' && online && caps.hfcli) return 'hfcli';
  if (wanted === 'tvmcp' && online && caps.tvmcp) return 'tvmcp';
  if (ACC(wanted) || wanted === 'magnific') wanted = 'auto';
  if (isCloud(wanted) && cloudImg(wanted)) return wanted;
  if (!online && cloud.image.length) return cloud.image[0].id;
  if (!owner && ADMIN_ENGINES.has(wanted)) wanted = 'auto';
  if (wanted !== 'auto' && (caps[wanted] || wanted.startsWith('ckpt_')) && !(ref && /^(zimage|zimagegguf|zimage_nsfw|zl_|juggernaut|realvis|bigasp|lustify|fluxedup|flux_uncensored|chroma|pony_realism|big_love|illustrious|pony_v6|ckpt_)/.test(wanted))) return wanted;
  if (mode === 'adult') {
   const g = $('amsAd_genre')?.value || 'photo_real';
   if (g === 'hentai_2d') {
    const animeOrder = ['illustrious', 'pony_v6', 'bigasp', 'lustify'];
    for (const e of animeOrder) if (caps[e]) return e;
   }
   const adultOrder = ['fluxedup', 'flux_uncensored', 'chroma', 'flux_krea', 'pony_realism', 'big_love', 'realvis', 'bigasp', 'lustify', 'zimage_nsfw'];
   for (const e of adultOrder) if (caps[e]) return e;
  }
  const isCrowdOrText = /kalabalık|asker|tank|uçak|tabela|rozet|yazı|tabelası|yazısı|levha|pankart|poster text|signboard|crowd of|soldiers|squad|multi-character/i.test(document.getElementById('amsPrompt')?.value || '');
  const isKreaStyle = /belgesel|çamur|kir|doku|fotoğraf gerçekçiliği|gerçekçi doku|fotogerçekçi portre|belgesel fotoğrafı|documentary|mud|dirt|gritty realistic|hyper-realistic skin/i.test(document.getElementById('amsPrompt')?.value || '');
  if (isCrowdOrText && caps.qwen) return 'qwen';
  if (isKreaStyle && caps.flux_krea) return 'flux_krea';
  const isAdult = /nude|topless|bottomless|sensual|erotic|seks|sex|çıplak|seviş|lezbiyen|boudoir/i.test((S.outfit || '') + ' ' + (S.pose || '') + ' ' + (S.mood || '') + ' ' + (S.style || '') + ' ' + (document.getElementById('amsPrompt')?.value || ''));
  const isIntercourse = /cinsel birleşim|cinsel ilişki|seks sahnesi|seks yapan|sevişme|penetrasyon|misyoner|doggystyle|cowgirl|intercourse|fucking|having sex|oral|blowjob|anal/i.test((S.pose || '') + ' ' + (document.getElementById('amsPrompt')?.value || '')) || (S.pose || '').startsWith('sex_') || (S.pose || '').startsWith('oral_');
  const order = ref ? ['qwenedit'] : isIntercourse ? ['fluxedup', 'flux_uncensored', 'chroma', 'flux_krea', 'pony_realism', 'big_love', 'realvis', 'bigasp', 'lustify', 'zimage_nsfw', 'juggernaut', 'zimage'] : isAdult ? ['fluxedup', 'flux_uncensored', 'chroma', 'flux_krea', 'pony_realism', 'big_love', 'zimage_nsfw', 'realvis', 'bigasp', 'lustify', 'juggernaut', 'zimage'] : ['zimage', 'zimagegguf', 'zimage_nsfw', 'juggernaut', 'realvis', 'flux_krea', 'qwen', 'bigasp', 'lustify', 'chroma', 'fluxedup'];   // 2.18.13: Otomatik önce hızlı Z-Image (ajan 2.14.76 ile aynı sıra)
  for (const e of order) if (caps[e] && (owner || !ADMIN_ENGINES.has(e))) return e;
  return ref ? 'qwenedit' : 'zimage';
 }
 function estImage(mode, engine, quality) { const e = resolveEngine(mode, engine); const k = `img:${e}:${mode === 'upscale' ? 'high' : quality}`; return { sec: timing[k] || BASE_SEC[e]?.[quality] || 60, key: k, measured: !!timing[k] }; }
 function estVideo() { const ltx = resolveVideoEngine() === 'ltx'; const k = `vid:${ltx ? 'ltx:' : ''}${V.quality}:${V.aspect}`; const per = timing[k] || (ltx ? (V.quality === 'high' ? 200 : 60) : V.quality === 'high' ? 420 : 110); return { sec: per * V.duration, key: k, measured: !!timing[k] }; }
 function est3d() { const k = `3d:${D.quality}`; return { sec: timing[k] || (D.quality === 'high' ? 480 : 180), key: k, measured: !!timing[k] }; }

 // ---------------------------------------------------------------- image helpers
 function readFile(f) { return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error('Dosya okunamadı.')); r.readAsDataURL(f); }); }
 async function prepImage(src, maxEdge = 1536, keepPng = false) {
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Görsel açılamadı.')); i.src = src; });
  const s = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * s)), h = Math.max(1, Math.round(img.naturalHeight * s));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  const png = keepPng || /^data:image\/png/.test(src);
  if (!png) { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); }
  x.drawImage(img, 0, 0, w, h);
  let data = png ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.92);
  if (data.length > 5500000) data = c.toDataURL('image/jpeg', 0.88);
  return { data, w, h, ow: img.naturalWidth, oh: img.naturalHeight };
 }
 async function fileToRef(file, maxEdge, keepPng) {
  if (!file || !/^image\//.test(file.type)) throw new Error('Lütfen bir görsel dosyası seçin.');
  const p = await prepImage(await readFile(file), maxEdge, keepPng);
  return { ...p, name: file.name || 'gorsel.png' };
 }
 function download(dataUri, name) { const a = document.createElement('a'); a.href = dataUri; a.download = name || 'studio'; document.body.append(a); a.click(); a.remove(); }
 function openTab(t) { const b = document.querySelector(`.ai-nav-tab[data-tab="${t}"]`); if (b) b.click(); }

 // Generic "drop slot": click, drag & drop or paste an image.
 function bindSlot(el, onFile) {
  const input = el.querySelector('input[type=file]');
  el.addEventListener('click', async e => {
   if (e.target.closest('.ams-slot-x')) return;
   if (e.target.closest('.ams-slot-gal')) { e.stopPropagation(); const f = await pickFromGallery(); if (f) onFile(f); return; }
   input.click();
  });
  input.addEventListener('change', () => { if (input.files[0]) onFile(input.files[0]); input.value = ''; });
  el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('drag'); });
  el.addEventListener('dragleave', () => el.classList.remove('drag'));
  el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('drag'); const f = e.dataTransfer.files[0]; if (f) onFile(f); });
 }
 function slotInner(ref, label, hint, required) {
  return ref ? `<img src="${ref.data}" alt=""><button type="button" class="ams-slot-x" title="Kaldır">${I('x', 13)}</button><span class="ams-slot-cap">${esc(label)} · ${ref.ow}×${ref.oh}</span>`
   : `<div class="ams-slot-empty"><b>${I('imagePlus', 20)}</b><span>${esc(label)}${required ? ' <i>*</i>' : ''}</span><small>${esc(hint || 'Tıkla, sürükle veya yapıştır')}</small></div><button type="button" class="ams-slot-gal" title="Medya Galerisi’ndeki (daha önce ürettiğiniz) görsellerden seç">${I('hdd', 12)} Galeriden</button>`;
 }
 // Referans kutuları: bilgisayardan yüklemenin yanında, AI PC'deki Medya Galerisi'nden (önceki üretimler) de seçilebilir.
 function pickFromGallery() {
  return new Promise(done => {
   const files = ((window.StudioAI?.getState?.()?.workspace) || []).filter(f => /\.(png|jpe?g|webp)$/i.test(f.name || '')).sort((a, b) => (b.mtime || 0) - (a.mtime || 0)).slice(0, 120);
   const d = document.createElement('div'); d.className = 'ams-galpick';
   d.innerHTML = `<div class="ams-galpick-box"><div class="ams-row sp" style="margin-bottom:10px"><h3 style="margin:0;font-size:15px;display:flex;gap:8px;align-items:center">${I('hdd', 17)} Galeriden görsel seç</h3><button type="button" class="ams-btn" data-close>${I('x', 14)}</button></div>${files.length ? `<div class="ams-galpick-grid">${files.map((f, i) => `<button type="button" data-i="${i}" title="${esc(f.name)}">${f.thumb ? `<img src="${f.thumb}" alt="" loading="lazy">` : I('image', 26)}<small>${esc(f.name)}</small></button>`).join('')}</div>` : `<p style="color:var(--k-mut);margin:20px 0">${online ? 'Galeride henüz görsel yok.' : 'AI PC çevrimdışı: galeri okunamıyor.'}</p>`}</div>`;
   const close = v => { d.remove(); done(v); };
   d.addEventListener('click', async e => {
    if (e.target === d || e.target.closest('[data-close]')) return close(null);
    const b = e.target.closest('[data-i]'); if (!b || d.dataset.busy) return;
    const f = files[+b.dataset.i]; d.dataset.busy = '1'; b.style.outline = '2px solid var(--k-acc)'; b.querySelector('small').textContent = 'Açılıyor…';
    try {
     const r = await readLocal(f.name, 0); const uri = r.image || r.content;
     if (!/^data:image\//.test(uri || '')) throw new Error('Görsel okunamadı.');
     const blob = await (await fetch(uri)).blob();
     close(new File([blob], f.name, { type: blob.type || 'image/png' }));
    } catch (err) { say('Galeriden alınamadı: ' + err.message); delete d.dataset.busy; b.style.outline = ''; b.querySelector('small').textContent = f.name; }
   });
   document.body.append(d);
  });
 }

 // ---------------------------------------------------------------- CSS
 const css = document.createElement('style');
 css.textContent = `
.ams{--k-bg:#09090b;--k-panel:#0f0f11;--k-panel2:#141417;--k-raise:#1a1a1e;--k-hover:#212126;--k-line:rgba(255,255,255,.065);--k-line2:rgba(255,255,255,.11);--k-txt:#f1f1f3;--k-mut:#a0a0aa;--k-dim:#6c6c76;--k-acc:#d4f84b;--k-acc-ink:#101204;--k-acc-soft:rgba(212,248,75,.10);--k-acc-line:rgba(212,248,75,.42);--k-ok:#4ade80;--k-warn:#f5c451;--k-bad:#f87171;
 --bg:var(--k-bg);--card:var(--k-panel);--card2:var(--k-panel2);--line:var(--k-line);--line2:var(--k-line2);--mut:var(--k-mut);--txt:var(--k-txt);--acc:var(--k-acc);--acc2:var(--k-acc);--ok:var(--k-ok);--warn:var(--k-warn);--bad:var(--k-bad);
 color:var(--k-txt);font-size:13px;font-family:'Inter',ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;-webkit-font-smoothing:antialiased;line-height:1.45}
.ams *{box-sizing:border-box}
.ams [hidden]{display:none!important}
.ams button{font-family:inherit}
.ams input[type=range],.ams input[type=checkbox]{accent-color:var(--k-acc)}
.ams ::-webkit-scrollbar{width:8px;height:8px}.ams ::-webkit-scrollbar-thumb{background:#2a2a30;border-radius:8px}.ams ::-webkit-scrollbar-track{background:transparent}
/* başlık */
.ams-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px}
.ams-h{display:flex;align-items:center;gap:12px;min-width:0}
.ams-h-ic{width:38px;height:38px;border-radius:11px;background:var(--k-acc-soft);border:1px solid var(--k-acc-line);color:var(--k-acc);display:flex;align-items:center;justify-content:center;flex-shrink:0}
.ams-head h3{margin:0;font-size:17px;font-weight:650;letter-spacing:-.35px}
.ams-head p{margin:2px 0 0;color:var(--k-mut);font-size:12px;max-width:680px;line-height:1.5}
.ams-caps{display:flex;gap:5px;flex-wrap:wrap;align-items:center}
.ams-cap{font-size:10.5px;font-weight:500;padding:4px 8px;border-radius:6px;border:1px solid var(--k-line2);color:var(--k-mut);background:var(--k-panel2);white-space:nowrap;display:inline-flex;align-items:center;gap:5px}
.ams-cap::before{content:'';width:6px;height:6px;border-radius:50%;background:var(--k-dim)}
.ams-cap.on{color:var(--k-txt)}.ams-cap.on::before{background:var(--k-ok)}.ams-cap.off{opacity:.55}
.ams-cap.cloud::before{background:#7dd3fc}
.ams-ban{flex-basis:100%}
.ams-banner{border:1px solid rgba(245,196,81,.28);background:rgba(245,196,81,.06);color:#f6dfa0;border-radius:10px;padding:10px 12px;font-size:12px;line-height:1.6;display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap}
.ams-banner.bad{border-color:rgba(248,113,113,.3);background:rgba(248,113,113,.06);color:#fecaca}
.ams-banner code{background:#050506;border:1px solid var(--k-line2);padding:2px 7px;border-radius:6px;font-size:11px;color:var(--k-txt);user-select:all}
.ams-banner button{margin-left:4px;font-size:11px;padding:3px 8px;border-radius:6px;border:1px solid var(--k-line2);background:var(--k-raise);color:var(--k-txt);cursor:pointer}
/* mod sekmeleri */
.ams-modes{display:flex;gap:2px;margin-bottom:14px;background:var(--k-panel);border:1px solid var(--k-line);border-radius:11px;padding:3px;overflow-x:auto;scrollbar-width:none}
.ams-modes::-webkit-scrollbar{display:none}
.ams-mode{flex:1 1 0;min-width:max-content;display:flex;align-items:center;justify-content:center;gap:7px;background:transparent;border:0;border-radius:8px;padding:9px 14px;color:var(--k-mut);cursor:pointer;font-size:12.5px;font-weight:500;transition:background .15s,color .15s;text-align:left}
.ams-mode:hover{color:var(--k-txt);background:var(--k-raise)}
.ams-mode.active{background:var(--k-raise);color:var(--k-txt);box-shadow:inset 0 0 0 1px var(--k-line2)}
.ams-mode.active .ai-ic{color:var(--k-acc)}
.ams-mode b{font-weight:500}.ams-mode span{white-space:nowrap}
/* yerleşim */
.ams-grid{display:grid;grid-template-columns:minmax(390px,460px) minmax(0,1fr);gap:16px;align-items:start}
@media(max-width:1080px){.ams-grid{grid-template-columns:1fr}}
.ams-side{position:relative;display:flex;flex-direction:column;background:var(--k-panel);border:1px solid var(--k-line);border-radius:14px}
.ams-side-scroll{padding:4px 0}
.ams-side .ams-card{background:transparent;border:0;border-bottom:1px solid var(--k-line);border-radius:0;margin:0;padding:14px 16px}
.ams-side .ams-card:last-child{border-bottom:0}
.ams-side-foot{position:sticky;bottom:0;z-index:4;padding:12px 14px;border-top:1px solid var(--k-line);background:rgba(15,15,17,.92);backdrop-filter:blur(10px);border-radius:0 0 14px 14px}
#amsModes{flex-wrap:wrap}
.ams-card.col>*:not(.ams-h4){display:none}
.ams-h4.cl{cursor:pointer;user-select:none}
.ams-h4.cl::after{content:'';flex:none;width:7px;height:7px;margin:0 2px 3px 4px;border-right:2px solid var(--k-dim);border-bottom:2px solid var(--k-dim);transform:rotate(45deg);transition:transform .15s}
.ams-card.col .ams-h4.cl::after{transform:rotate(-45deg);margin-bottom:0}
.ams-bdg{display:inline-block;vertical-align:middle;margin-left:8px;padding:2px 8px;border-radius:99px;background:rgba(190,242,100,.14);color:#bef264;font-size:10.5px;font-weight:600;letter-spacing:0;text-transform:none;max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#amsSum{display:flex;gap:8px;align-items:center;font-size:11.5px;color:var(--k-mut);margin:0 0 9px;line-height:1.4}
#amsSum span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#amsSum button{flex:none;display:inline-flex;gap:5px;align-items:center;background:var(--k-panel2);border:1px solid var(--k-line2);color:var(--k-txt);border-radius:8px;padding:4px 9px;font:inherit;font-size:11.5px;cursor:pointer}
#amsToRes{display:none!important}
@media(max-width:1080px){#amsToRes{display:inline-flex!important}}
.ams-grid>div:first-child>.ams-go{position:sticky;bottom:10px;z-index:4}
.ams-card{background:var(--k-panel);border:1px solid var(--k-line);border-radius:14px;padding:14px 16px;margin-bottom:12px}
.ams-card h4,.ams-h4{margin:0 0 10px;font-size:10.5px;font-weight:650;text-transform:uppercase;letter-spacing:.09em;color:var(--k-dim);display:flex;justify-content:space-between;align-items:center;gap:8px}
.ams-card h4 small,.ams-h4 small{text-transform:none;letter-spacing:0;color:var(--k-dim);font-weight:500;font-size:11px}
.ams-tip{font-size:11.5px;color:var(--k-mut);line-height:1.55;margin-bottom:10px;padding-left:10px;border-left:2px solid var(--k-acc-line)}
/* tarif */
.ams-prompt{background:var(--k-panel2);border:1px solid var(--k-line2);border-radius:12px;transition:border-color .15s,box-shadow .15s}
.ams-prompt:focus-within{border-color:var(--k-acc-line);box-shadow:0 0 0 3px var(--k-acc-soft)}
.ams-prompt .ams-ta{border:0;background:transparent;min-height:118px;box-shadow:none}
.ams-prompt-bar{display:flex;align-items:center;gap:4px;padding:6px 8px;border-top:1px solid var(--k-line)}
.ams-kbd{margin-left:auto;font-size:10.5px;color:var(--k-dim)}
.ams-kbd kbd,.ams kbd{font:inherit;font-size:10px;background:var(--k-raise);border:1px solid var(--k-line2);border-bottom-width:2px;border-radius:4px;padding:0 4px;color:var(--k-mut)}
.ams-ta{width:100%;min-height:96px;resize:vertical;background:var(--k-panel2);border:1px solid var(--k-line2);border-radius:10px;color:var(--k-txt);padding:11px 12px;font:inherit;font-size:13.5px;line-height:1.55;outline:none}
.ams-ta::placeholder,.ams-in::placeholder{color:#55555e}
.ams-ta:focus,.ams-in:focus,.ams-sel:focus{border-color:var(--k-acc-line)}
.ams-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.ams-row.sp{justify-content:space-between}
.ams-chips{display:flex;gap:5px;flex-wrap:wrap;margin-top:10px}
.ams-chip{font-size:11.5px;padding:5px 9px;border-radius:7px;border:1px solid var(--k-line);background:var(--k-panel2);color:var(--k-mut);cursor:pointer;transition:all .15s;text-align:left;line-height:1.35}
.ams-chip:hover{border-color:var(--k-line2);color:var(--k-txt);background:var(--k-raise)}
.ams-hist{display:flex;gap:5px;overflow-x:auto;padding-bottom:2px;margin-top:10px;align-items:center}
.ams-hist .ams-chip{white-space:nowrap;max-width:220px;overflow:hidden;text-overflow:ellipsis;flex-shrink:0;display:inline-flex;align-items:center;gap:5px}
.ams-hhead{position:sticky;left:0;z-index:2;display:inline-flex;align-items:center;gap:5px;flex-shrink:0;background:var(--k-panel,#111);padding-right:4px}.ams-hchip{display:inline-flex;align-items:center;flex-shrink:0;border:1px solid var(--k-line);border-radius:7px;background:var(--k-panel2)}.ams-hchip .ams-chip{border:0;background:transparent;padding-right:3px}
.ams-hx{border:0;background:transparent;color:var(--k-dim);cursor:pointer;padding:4px 8px 4px 2px;font-size:11px;display:inline-flex}.ams-hx:hover{color:var(--k-bad)}
/* düğmeler */
.ams-btn{font-size:12px;padding:6px 11px;border-radius:8px;border:1px solid var(--k-line2);background:var(--k-raise);color:var(--k-txt);cursor:pointer;display:inline-flex;align-items:center;gap:6px;white-space:nowrap;font-weight:500;transition:background .15s,border-color .15s}
.ams-btn:hover{border-color:rgba(255,255,255,.18);background:var(--k-hover)}.ams-btn.danger{color:#fca5a5}.ams-btn:disabled{opacity:.45;cursor:not-allowed}
.ams-btn.acc{background:var(--k-acc);color:var(--k-acc-ink);border-color:transparent;font-weight:650}.ams-btn.acc:hover{filter:brightness(1.06)}
.ams-ib{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 9px;border-radius:8px;border:1px solid transparent;background:transparent;color:var(--k-mut);cursor:pointer;font-size:12px;font-weight:500}
.ams-ib:hover{background:var(--k-raise);color:var(--k-txt);border-color:var(--k-line)}.ams-ib:disabled{opacity:.45;cursor:not-allowed}
.ams-seg{display:flex;gap:2px;background:var(--k-bg);border:1px solid var(--k-line);border-radius:9px;padding:2px}
.ams-seg button{flex:1 1 0;min-width:0;background:transparent;border:0;color:var(--k-mut);font-size:12px;font-weight:500;padding:7px 8px;border-radius:7px;cursor:pointer;line-height:1.25;display:flex;flex-direction:column;align-items:center;gap:1px}
.ams-seg button .ai-ic{margin-bottom:2px}
.ams-seg button small{display:block;font-size:10px;font-weight:450;color:var(--k-dim)}
.ams-seg button:hover{color:var(--k-txt)}
.ams-seg button.active{background:var(--k-raise);color:var(--k-txt);box-shadow:inset 0 0 0 1px var(--k-line2)}
.ams-seg button.active .ai-ic{color:var(--k-acc)}
.ams-seg button:disabled{opacity:.3;cursor:not-allowed}
/* stil kartları */
.ams-stcats{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:9px}
.ams-stcats button{border:1px solid var(--k-line);background:var(--k-panel2);color:var(--k-mut);border-radius:999px;padding:4px 10px;font-size:11.5px;font-weight:500;cursor:pointer;white-space:nowrap}
.ams-stcats button:hover{color:var(--k-txt)}
.ams-stcats button.on{background:var(--k-acc);border-color:var(--k-acc);color:#0b0f05;font-weight:600}
.ams-styles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;max-height:300px;overflow-y:auto;overflow-x:hidden;padding:2px 3px 2px 2px;scrollbar-width:thin}
.ams-styles .ams-style{min-width:0}
.ams-eng-more{background:none;border:0;color:#94a3b8;font-size:11.5px;padding:6px 2px 0;cursor:pointer;display:inline-flex;align-items:center;gap:5px}
.ams-eng-more:hover{color:#e2e8f0}
.ams-chips[hidden]{display:none!important}
.ams-style{border:0;background:transparent;padding:0;color:var(--k-mut);cursor:pointer;font-size:10px;font-weight:500;text-align:left;display:flex;flex-direction:column;gap:3px;line-height:1.2}
.ams-style i{display:block;aspect-ratio:3/2;border-radius:7px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.08);transition:box-shadow .15s,transform .15s;position:relative;overflow:hidden}
.ams-style i svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.ams-style i::after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,transparent 55%,rgba(0,0,0,.35))}
.ams-tlbtns{display:flex;flex-wrap:wrap;gap:5px;margin:4px 0 8px}.ams-tlbtns .ams-chip.on{background:var(--k-acc);border-color:var(--k-acc);color:#0b0f05;font-weight:600}.ams-tlchk{display:grid;grid-template-columns:1fr 1fr;gap:6px;font-size:12px;color:var(--k-mut)}.ams-tlchk label{display:flex;align-items:center;gap:6px;cursor:pointer}
.ams-bgnote{margin:6px 0 0;font-size:11px;line-height:1.45;color:var(--k-dim)}.ams-bgnote:empty{display:none}
.ams-slots.one.ams-compact .ams-slot{aspect-ratio:auto;min-height:64px;height:64px}.ams-slots.one.ams-compact .ams-slot.filled{height:auto;aspect-ratio:16/10}
.ams-star{position:absolute;top:2px;right:3px;z-index:3;font-size:14px;line-height:1;color:rgba(255,255,255,.75);text-shadow:0 1px 3px rgba(0,0,0,.7);cursor:pointer;font-weight:400}.ams-star.on{color:#facc15}.ams-star:hover{color:#fde047}
.ams-style:hover{color:var(--k-txt)}.ams-style:hover i{transform:translateY(-1px)}
.ams-style.active{color:var(--k-txt)}.ams-style.active i{box-shadow:0 0 0 2px var(--k-acc),inset 0 0 0 1px rgba(0,0,0,.3)}
.ams-style span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* format */
.ams-formats{display:grid;grid-template-columns:repeat(5,1fr);gap:6px}
.ams-fmt{border:1px solid var(--k-line);background:var(--k-panel2);border-radius:9px;padding:9px 4px 7px;color:var(--k-mut);cursor:pointer;font-size:11px;font-weight:500;display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center}
.ams-fmt i{display:block;border:1.5px solid currentColor;border-radius:3px;opacity:.75}
.ams-fmt span{line-height:1.15}.ams-fmt small{display:block;color:var(--k-dim);font-size:9.5px;font-weight:450}
.ams-fmt:hover{color:var(--k-txt);border-color:var(--k-line2)}
.ams-fmt.active{border-color:var(--k-acc-line);background:var(--k-acc-soft);color:var(--k-txt)}.ams-fmt.active i{color:var(--k-acc);opacity:1}
/* motor listesi */
.ams-engines{display:grid;gap:4px;grid-template-columns:minmax(0,1fr)}
.ams-eng-cats{display:flex;flex-wrap:wrap;gap:5px;padding-bottom:4px;margin-bottom:6px}
.ams-eng-cats::-webkit-scrollbar{display:none}
.ams-eng-cat{white-space:nowrap;font-size:11px;padding:3px 8px;border-radius:14px;border:1px solid var(--k-line2);background:var(--k-panel2);color:var(--k-dim);cursor:pointer;transition:.15s}
.ams-eng-cat:hover{color:var(--k-txt);border-color:var(--k-line)}
.ams-eng-cat.active{color:var(--k-acc);background:var(--k-acc-soft);border-color:var(--k-acc-line);font-weight:600}
.ams-eng-showcase{padding:8px 10px;border-radius:8px;background:var(--k-raise);border:1px solid var(--k-line2);margin-bottom:6px}
.ams-eng-showcase b{display:block;font-size:12px;color:var(--k-txt)}
.ams-eng-showcase small{display:block;font-size:10.5px;color:var(--k-dim);line-height:1.4}
.ams-eng-off{margin-top:6px}.ams-eng-off>summary{cursor:pointer;list-style:none;font-size:11px;color:var(--k-dim);padding:6px 4px;user-select:none}.ams-eng-off>summary::-webkit-details-marker{display:none}.ams-eng-off>summary::before{content:'▸ '}.ams-eng-off[open]>summary::before{content:'▾ '}.ams-eng-offl{display:flex;flex-direction:column;gap:4px}.ams-eng-offl .ams-eng{padding:5px 8px;opacity:.9}.ams-eng-offl .ams-eng-t small{display:none}
.ams-eng-list{max-height:340px;overflow-y:auto;display:flex;flex-direction:column;gap:4px;padding-right:2px}
.ams-eng-list>*,.ams-eng-offl>*{flex-shrink:0}.ams-eng{flex-shrink:0;min-height:46px}.ams-eng-offl .ams-eng{min-height:34px}
.ams-side,.ams-side-scroll,.ams-side .ams-card,.ams-canvas{min-width:0}
.ams-side{overflow:clip}
.ams-eng{min-width:0;display:flex;align-items:center;gap:10px;width:100%;text-align:left;background:var(--k-panel2);border:1px solid var(--k-line);border-radius:10px;padding:8px 10px;color:var(--k-txt);cursor:pointer;transition:border-color .15s,background .15s}
.ams-eng:hover{border-color:var(--k-line2);background:var(--k-raise)}
.ams-eng.active{border-color:var(--k-acc-line);background:var(--k-acc-soft)}
.ams-eng:disabled{opacity:.38;cursor:not-allowed}
.ams-eng-ic{width:28px;height:28px;border-radius:8px;background:var(--k-raise);display:flex;align-items:center;justify-content:center;color:var(--k-mut);flex-shrink:0}
.ams-eng.active .ams-eng-ic{color:var(--k-acc);background:rgba(0,0,0,.25)}
.ams-eng-t{flex:1;min-width:0}.ams-eng-t b{display:block;font-size:12.5px;font-weight:600}.ams-eng-t small{display:block;font-size:10.5px;color:var(--k-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ams-eng-tag{font-size:9.5px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:var(--k-dim);border:1px solid var(--k-line2);border-radius:5px;padding:1px 5px}
.ams-eng-tag.cloud{color:#a5e1fb;border-color:rgba(125,211,252,.3)}
/* girişler */
.ams-in,.ams-sel{background:var(--k-panel2);border:1px solid var(--k-line2);color:var(--k-txt);border-radius:8px;padding:7px 9px;font:inherit;font-size:12.5px;outline:none}
.ams-sel{appearance:none;-webkit-appearance:none;padding-right:26px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23a0a0aa' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 8px center}
.ams-sel option,.ams-sel optgroup{background:#141417;color:#f1f1f3}
.ams-lbl{font-size:11px;color:var(--k-dim);margin:12px 0 6px;display:block;font-weight:500}
details.ams-adv>summary{cursor:pointer;color:var(--k-mut);font-size:12.5px;font-weight:500;list-style:none;display:flex;align-items:center;gap:8px}
details.ams-adv>summary::-webkit-details-marker{display:none}
details.ams-adv>summary .ai-ic:last-child{margin-left:auto;transition:transform .2s}
details.ams-adv[open]>summary .ai-ic:last-child{transform:rotate(180deg)}
details.ams-adv>summary:hover{color:var(--k-txt)}
/* üret */
.ams-go{width:100%;border:0;border-radius:11px;padding:12px 14px;font-size:14px;font-weight:650;color:var(--k-acc-ink);cursor:pointer;background:var(--k-acc);display:grid;grid-template-columns:1fr auto;align-items:center;column-gap:8px;text-align:left;transition:filter .15s,transform .1s;box-shadow:0 6px 24px rgba(212,248,75,.12)}
.ams-go>span:first-child{grid-column:1}.ams-go>.ai-ic{grid-column:2;grid-row:1}
.ams-go:hover{filter:brightness(1.05)}.ams-go:active{transform:translateY(1px)}
.ams-go:disabled{background:var(--k-raise);color:var(--k-dim);cursor:not-allowed;box-shadow:none}
.ams-go small{grid-column:1/-1;display:block;font-size:11px;font-weight:500;color:rgba(16,18,4,.68);margin-top:2px}
.ams-go:disabled small{color:var(--k-dim)}
/* referans kutuları */
.ams-slots{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.ams-slots.one{grid-template-columns:1fr}
.ams-slot{position:relative;aspect-ratio:1;border:1px dashed rgba(255,255,255,.16);border-radius:11px;background:var(--k-panel2);cursor:pointer;overflow:hidden;display:flex;align-items:center;justify-content:center;transition:border-color .15s,background .15s}
.ams-slots.one .ams-slot{aspect-ratio:16/10}
.ams-slot:hover,.ams-slot.drag{border-color:var(--k-acc-line);background:var(--k-raise)}
.ams-slot.filled{border-style:solid;border-color:var(--k-line2)}
.ams-slot img{width:100%;height:100%;object-fit:cover}.ams-slots.one .ams-slot img{object-fit:contain;background:#050506}
.ams-slot-empty{text-align:center;padding:8px;color:var(--k-dim);display:flex;flex-direction:column;gap:4px;align-items:center}
.ams-slot-empty b{color:var(--k-mut);font-weight:400;display:flex}.ams-slot-empty span{font-size:11px;color:var(--k-txt);font-weight:500}.ams-slot-empty i{color:var(--k-acc);font-style:normal}.ams-slot-empty small{font-size:10px}
.ams-slot-gal{position:absolute;right:5px;bottom:5px;display:inline-flex;gap:4px;align-items:center;font-size:10px;font-weight:600;padding:3px 6px;border-radius:6px;border:1px solid var(--k-line2);background:rgba(9,9,11,.8);color:var(--k-mut);cursor:pointer}.ams-slot-gal:hover{color:var(--k-txt);border-color:var(--k-acc-line)}
.ams-galpick{position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.66);display:flex;align-items:center;justify-content:center;padding:18px}.ams-galpick-box{width:min(920px,100%);max-height:86vh;overflow:auto;background:var(--k-panel,#141417);border:1px solid var(--k-line2,#333);border-radius:16px;padding:16px;color:var(--k-txt,#eee)}.ams-galpick-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:8px}.ams-galpick-grid button{display:flex;flex-direction:column;gap:4px;align-items:center;justify-content:center;background:var(--k-panel2,#1b1b20);border:1px solid var(--k-line,#2a2a30);border-radius:10px;padding:5px;cursor:pointer;color:var(--k-dim,#888);min-height:118px}.ams-galpick-grid button:hover{border-color:var(--k-acc-line,#aaa)}.ams-galpick-grid img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:7px}.ams-galpick-grid small{font-size:9.5px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ams-slot-x{position:absolute;top:6px;right:6px;width:24px;height:24px;border-radius:7px;border:0;background:rgba(9,9,11,.75);color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(6px)}
.ams-slot-cap{position:absolute;left:0;right:0;bottom:0;padding:14px 8px 5px;font-size:10px;font-weight:500;background:linear-gradient(transparent,rgba(0,0,0,.85));color:#e4e4e7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* tuval */
.ams-canvas{min-width:0}
.ams-canvas-bar{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;flex-wrap:wrap}
.ams-canvas-bar b{font-size:13px;font-weight:600}.ams-canvas-bar small{color:var(--k-dim);font-size:11.5px;margin-left:8px}
.ams-dens{display:inline-flex}.ams-dens button{flex:0 0 auto;width:30px;padding:5px 0}
.ams-queue{display:grid;gap:8px;margin-bottom:12px}.ams-queue:empty{display:none;margin:0}
.ams-results{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,var(--ams-col,280px)),1fr));gap:12px}
.ams-results>.ams-empty{grid-column:1 / -1}
@media(max-width:768px){.ams-results{grid-template-columns:1fr}}
.ams-res{container-type:inline-size;break-inside:avoid;margin:0 0 12px;background:var(--k-panel);border:1px solid var(--k-line);border-radius:13px;overflow:hidden;display:flex;flex-direction:column;transition:border-color .15s;animation:amsIn .35s ease}
@keyframes amsIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.ams-res:hover{border-color:var(--k-line2)}
.ams-res.fav{border-color:rgba(245,196,81,.45)}
.ams-res-media{position:relative;background:#050506;display:block;cursor:zoom-in;line-height:0}
.ams-res-media img,.ams-res-media video{width:100%;height:auto;display:block;max-height:none}
.ams-res-tools{position:absolute;top:8px;right:8px;display:flex;gap:4px;opacity:0;transform:translateY(-3px);transition:opacity .15s,transform .15s}
.ams-res-media:hover .ams-res-tools,.ams-res:focus-within .ams-res-tools{opacity:1;transform:none}
.ams-tb{width:32px;height:32px;border-radius:9px;border:1px solid rgba(255,255,255,.12);background:rgba(12,12,14,.72);backdrop-filter:blur(10px);color:#f4f4f5;display:flex;align-items:center;justify-content:center;cursor:pointer;transition:background .15s}
.ams-tb:hover{background:rgba(40,40,46,.9)}.ams-tb.on{color:var(--k-warn)}
.ams-res-cap{position:absolute;left:0;right:0;bottom:0;padding:26px 10px 8px;background:linear-gradient(transparent,rgba(0,0,0,.78));display:flex;gap:5px;flex-wrap:wrap;opacity:0;transition:opacity .15s;line-height:1.3;pointer-events:none}
.ams-res-media:hover .ams-res-cap{opacity:1}
.ams-res-cap span{font-size:10.5px;font-weight:500;color:#f4f4f5;background:rgba(255,255,255,.12);backdrop-filter:blur(6px);padding:2px 6px;border-radius:5px}
.ams-res-body{padding:10px 12px 11px;display:flex;flex-direction:column;gap:8px}
.ams-res-prompt{font-size:12px;color:var(--k-mut);line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ams-meta{display:flex;gap:4px;flex-wrap:wrap}.ams-meta span{font-size:10.5px;padding:2px 6px;border-radius:5px;background:var(--k-panel2);border:1px solid var(--k-line);color:var(--k-mut);display:inline-flex;align-items:center;gap:4px}
.ams-acts{display:flex;gap:2px;flex-wrap:wrap;align-items:center}
.ams-acts .ams-ib{height:28px;padding:0 7px;font-size:11.5px}
.ams-acts .ams-ib.danger:hover{color:var(--k-bad)}
.ams-acts .sp{flex:1}
.ams-acts{flex-wrap:nowrap}
@container (max-width:330px){.ams-acts .ams-ib span{display:none}}
.ams-fix{border-top:1px solid var(--k-line);padding-top:10px}
.ams-note{font-size:11.5px;color:#f6dfa0;background:rgba(245,196,81,.06);border:1px solid rgba(245,196,81,.25);border-radius:8px;padding:6px 9px}
/* ilerleme */
.ams-prog{background:var(--k-panel);border:1px solid var(--k-line2);border-radius:12px;padding:10px 12px;display:grid;grid-template-columns:48px 1fr auto;gap:4px 12px;align-items:center}
.ams-prog-thumb{grid-row:1/4;width:48px;height:48px;border-radius:9px;background:linear-gradient(110deg,#17171a 30%,#26262c 50%,#17171a 70%);background-size:200% 100%;animation:amsShim 1.4s linear infinite;display:flex;align-items:center;justify-content:center;color:var(--k-acc)}
@keyframes amsShim{to{background-position:-200% 0}}
.ams-prog-top{display:contents}.ams-prog-top b{font-size:12.5px;font-weight:600;color:var(--k-txt);display:flex;align-items:center;gap:6px;min-width:0}
.ams-prog-top .ams-btn{grid-column:3;grid-row:1/4}
.ams-bar{grid-column:2;height:4px;background:var(--k-raise);border-radius:4px;overflow:hidden}.ams-bar i{display:block;height:100%;width:0;background:var(--k-acc);transition:width .8s;border-radius:4px}
.ams-prog small{grid-column:2;color:var(--k-dim);font-size:11px}
.ams-err{background:rgba(248,113,113,.06);border:1px solid rgba(248,113,113,.28);color:#fecaca;border-radius:10px;padding:10px 40px 10px 12px;position:relative;font-size:12px;margin-bottom:10px}
.ams-st-face{position:relative;flex:0 0 46px;width:46px;height:46px;border-radius:10px;border:1px dashed rgba(255,255,255,.18);background:var(--k-panel2);display:flex;align-items:center;justify-content:center;color:var(--k-dim);cursor:pointer;overflow:visible}.ams-st-face:hover{border-color:var(--k-acc-line);color:var(--k-txt)}.ams-st-face.has{border-style:solid}.ams-st-face img{width:100%;height:100%;object-fit:cover;border-radius:9px}.ams-st-face i{position:absolute;left:2px;bottom:2px;font-style:normal;font-size:8.5px;background:rgba(0,0,0,.7);color:#fff;padding:0 3px;border-radius:3px}.ams-st-facex{position:absolute;right:-6px;top:-6px;width:17px;height:17px;border-radius:50%;border:0;background:#3a3a42;color:#fff;font-size:12px;line-height:1;cursor:pointer;padding:0}
#amsChips,#amsVChips,#amsAChips{display:none!important}
.ams-err-x{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:28px;height:28px;border:0;border-radius:7px;background:transparent;color:#fecaca;font-size:20px;line-height:1;cursor:pointer}.ams-err-x:hover{background:rgba(248,113,113,.18)}
.ams-empty{border:1px dashed rgba(255,255,255,.1);border-radius:14px;padding:56px 22px;text-align:center;color:var(--k-dim);line-height:1.7;background:radial-gradient(ellipse at 50% 0%,rgba(212,248,75,.05),transparent 60%)}
.ams-empty .ai-ic{color:var(--k-acc);margin-bottom:10px}
.ams-empty b{display:block;color:var(--k-txt);font-size:15px;font-weight:600;margin-bottom:4px}
.ams-check{list-style:none;margin:0;padding:0;display:grid;gap:6px;font-size:12px;color:var(--k-mut)}.ams-check li::before{content:'';display:inline-block;width:5px;height:5px;border-radius:50%;background:var(--k-acc);margin-right:8px;vertical-align:middle}
.ams-viewer{width:100%;height:480px;border-radius:12px;background:radial-gradient(circle at 50% 40%,#1c1c21,#060607)}
.ams-vframes{display:grid;grid-template-columns:1fr;gap:8px}.ams-vframes .ams-slot{aspect-ratio:16/10}
.ams-vframes.two{grid-template-columns:1fr 26px 1fr;align-items:center}.ams-vframes.two .ams-slot{aspect-ratio:1}
.ams-vframes-arrow{display:flex;justify-content:center;color:var(--k-acc)}
.ams-vframes .ams-slot img{object-fit:contain;background:#050506}
.ams-cast-base{position:relative;border:1px dashed rgba(255,255,255,.16);border-radius:11px;background:var(--k-panel2);min-height:120px;display:flex;align-items:center;justify-content:center;overflow:hidden;cursor:pointer}
.ams-cast-base.filled{border-style:solid;border-color:var(--k-line2);cursor:crosshair;display:block;min-height:0}
.ams-cast-base img{display:block;width:100%;height:auto;user-select:none}
.ams-cast-pin{position:absolute;transform:translate(-50%,-50%);width:28px;height:28px;border-radius:50%;border:2px solid #0b0b0c;background:var(--c);color:#0b0b0c;font-weight:700;font-size:13px;display:flex;align-items:center;justify-content:center;cursor:grab;box-shadow:0 0 0 2px var(--c),0 4px 14px rgba(0,0,0,.5);padding:0;touch-action:none}
.ams-cast-list{display:grid;gap:8px;margin-top:10px}
.ams-cast-p{border:1px solid var(--k-line);border-left:3px solid var(--c);border-radius:10px;padding:8px;background:var(--k-panel2)}
.ams-cast-no{width:24px;height:24px;border-radius:50%;background:var(--c);color:#0b0b0c;font-weight:700;font-size:12px;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.ams-cast-pos{font-size:10.5px;color:var(--k-dim);white-space:nowrap}
.ams-cast-photos{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:6px}
.ams-cast-photos .ams-slot{aspect-ratio:1}
.ams-png{margin-top:4px;padding:10px 12px;border:1px solid var(--k-line);border-radius:10px;background:var(--k-panel2)}
.ams-viewer.light{background:radial-gradient(circle at 50% 40%,#ffffff,#d6dbe4)}
/* ayar penceresi */
.ams-cs{position:fixed;inset:0;background:rgba(5,5,6,.8);backdrop-filter:blur(6px);z-index:9998;display:flex;align-items:flex-start;justify-content:center;padding:28px 20px;overflow:auto}
.ams-cs .ams-cs-box{background:var(--k-panel);border:1px solid var(--k-line2);border-radius:16px;padding:20px;width:min(760px,100%);box-shadow:0 30px 80px rgba(0,0,0,.6)}
.ams-cs .ams-card{background:var(--k-panel2)}
.ams-cs .ams-in,.ams-cs .ams-sel{width:100%;box-sizing:border-box}
.ams-cs .ams-cs-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ams-cs details{margin-top:8px;color:var(--k-mut);font-size:12px}.ams-cs details summary{cursor:pointer}
.ams-cs a{color:var(--k-acc)}
.ams-queued{opacity:.75}.ams-queued .ams-bar{display:none}
.ams-acts.ams-vacts{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.ams-acts.ams-vacts .sp{flex:1}
.ams-optsep{grid-column:1/-1;font-size:10.5px;font-weight:650;text-transform:uppercase;letter-spacing:.09em;color:var(--k-dim);margin-top:6px;padding-top:8px;border-top:1px solid var(--k-line)}
.ams-optgrid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.ams-opt{display:flex;flex-direction:column;gap:3px;min-width:0}.ams-opt>span:first-child{font-size:10.5px;color:var(--k-dim);font-weight:600;letter-spacing:.02em}.ams-opt .ams-sel{width:100%}.ams-opt .ams-sel.set{border-color:var(--k-acc);color:var(--k-txt)}
.ams-pick{position:fixed;z-index:10001;background:var(--k-panel,#141417);border:1px solid var(--k-line,rgba(255,255,255,.12));border-radius:10px;padding:8px;display:flex;gap:6px;align-items:center;box-shadow:0 16px 40px rgba(0,0,0,.6);font-family:Inter,system-ui,sans-serif;color:var(--k-txt,#f1f1f3);font-size:12px}.ams-pick b{font-weight:600;margin:0 4px}.ams-pick button{display:flex;flex-direction:column;align-items:center;gap:1px;min-width:62px;padding:6px 8px;border-radius:8px;border:1px solid var(--k-line,rgba(255,255,255,.12));background:transparent;color:inherit;cursor:pointer;font-weight:600}.ams-pick button:hover:not(:disabled){border-color:var(--k-acc,#d7f24b)}.ams-pick button:disabled{opacity:.35;cursor:default}.ams-pick small{font-weight:400;color:var(--k-dim,#888);font-size:10px}
.ams-jobs{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:10px;padding:8px 10px;border:1px solid var(--k-line);border-radius:10px;background:var(--k-panel2);font-size:11.5px;color:var(--k-mut)}.ams-jobs b{display:inline-flex;gap:5px;align-items:center;color:var(--k-txt);font-weight:600}.ams-jobs span{padding:3px 8px;border-radius:999px;border:1px solid var(--k-line)}.ams-jobs span.running{border-color:var(--k-acc);color:var(--k-txt)}.ams-jobs span.mine{font-weight:600;color:var(--k-txt)}.ams-jobs small{flex-basis:100%;color:var(--k-dim);font-size:10.5px}
/* görüntüleyici */
.ams-lb{position:fixed;inset:0;background:rgba(5,5,6,.95);z-index:9999;display:flex;align-items:center;justify-content:center;padding:24px;cursor:zoom-out}
.ams-lb img,.ams-lb video{max-width:96vw;max-height:92vh;border-radius:8px;box-shadow:0 20px 60px rgba(0,0,0,.6)}
.ams-vw{position:fixed;inset:0;z-index:9999;background:rgba(5,5,6,.96);backdrop-filter:blur(10px);display:grid;grid-template-columns:minmax(0,1fr) 340px;color:var(--k-txt);font-family:'Inter',ui-sans-serif,system-ui,sans-serif;font-size:13px}
@media(max-width:900px){.ams-vw{grid-template-columns:1fr;grid-template-rows:1fr auto}}
.ams-vw-stage{position:relative;overflow:auto;display:flex;align-items:center;justify-content:center;padding:56px 24px 24px}
.ams-vw-stage.fit img{max-width:100%;max-height:calc(100vh - 90px);object-fit:contain;cursor:zoom-in}
.ams-vw-stage:not(.fit){align-items:flex-start;justify-content:flex-start}.ams-vw-stage:not(.fit) img{max-width:none;margin:auto;cursor:zoom-out}
.ams-vw-stage img{border-radius:6px;display:block;box-shadow:0 20px 60px rgba(0,0,0,.5)}
.ams-vw-top{position:absolute;top:12px;left:16px;right:16px;display:flex;justify-content:space-between;align-items:center;gap:8px;z-index:2;pointer-events:none}
.ams-vw-top>*{pointer-events:auto}
.ams-vw-nav{position:absolute;top:50%;transform:translateY(-50%);z-index:2}.ams-vw-nav.l{left:14px}.ams-vw-nav.r{right:14px}
.ams-vw-side{background:var(--k-panel);border-left:1px solid var(--k-line);padding:20px 18px;overflow-y:auto;display:flex;flex-direction:column;gap:16px}
.ams-vw-side h4{margin:0 0 8px;font-size:10.5px;font-weight:650;text-transform:uppercase;letter-spacing:.09em;color:var(--k-dim);display:flex;justify-content:space-between;align-items:center}
.ams-vw-prompt{font-size:12.5px;line-height:1.6;color:var(--k-txt);background:var(--k-panel2);border:1px solid var(--k-line);border-radius:10px;padding:10px 12px;max-height:220px;overflow:auto;white-space:pre-wrap;word-break:break-word}
.ams-vw-meta{display:grid;grid-template-columns:auto 1fr;gap:7px 14px;font-size:12px}.ams-vw-meta dt{color:var(--k-dim)}.ams-vw-meta dd{margin:0;color:var(--k-txt);text-align:right;word-break:break-all}
.ams-vw-acts{display:grid;grid-template-columns:1fr 1fr;gap:6px}.ams-vw-acts .ams-btn{justify-content:flex-start;padding:9px 10px}
.ams-vw-acts .ams-btn.wide{grid-column:1/-1;justify-content:center}
.ams-cmp{position:relative;display:inline-block;max-width:100%;line-height:0;user-select:none}
.ams-cmp img{max-width:100%;max-height:calc(100vh - 90px)}
.ams-cmp .ams-cmp-a{position:absolute;inset:0;overflow:hidden;width:50%;border-right:2px solid var(--k-acc)}
.ams-cmp .ams-cmp-a img{max-width:none;height:100%;width:auto}
.ams-cmp input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:ew-resize;margin:0}
.ams-cmp-lbl{position:absolute;top:10px;font-size:10.5px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;background:rgba(0,0,0,.6);padding:3px 7px;border-radius:5px;line-height:1.3}
`;
 document.head.append(css);

 function lightbox(src, isVideo) {
  const d = document.createElement('div'); d.className = 'ams-lb';
  d.innerHTML = isVideo ? `<video src="${src}" controls autoplay loop></video>` : `<img src="${src}" alt="">`;
  d.addEventListener('click', e => { if (e.target === d) d.remove(); });
  document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { d.remove(); document.removeEventListener('keydown', k); } });
  document.body.append(d);
 }

 // ---------------------------------------------------------------- capability banner
 function capsHTML(kind) {
  const c = (k, label) => `<span class="ams-cap ${caps[k] ? 'on' : 'off'}" title="${caps[k] ? 'Kurulu' : 'Kurulu değil'}">${label}</span>`;
  const cl = (kind === 'image' ? cloud.image.map(x => `<span class="ams-cap on cloud" title="${esc(x.model)}">${esc(x.label)}</span>`).join('') : '') + (owner ? `<button type="button" class="ams-btn" data-cloudset style="padding:4px 9px;font-size:11px">${I('key', 13)} API ayarları</button>` : '');
  if (!caps.agent) return cl;
  if (kind === 'image') return cl + c('zimage', 'Z-Image Turbo') + c('qwenedit', 'Qwen Image Edit') + ('seedvr2' in caps ? c('seedvr2', 'SeedVR2') : c('upscaler', '4K büyütme')) + ('rmbg' in caps ? c('rmbg', 'Arka plan sil') : '');
  if (kind === 'video') return cl + c('wan5b', 'Wan 2.2 · 5B') + ('ltx' in caps ? c('ltx', 'LTX-2.5 · sesli') : '') + c('mp4', 'MP4 çıktı');
  if (kind === 'audio') return c('tts', 'Piper Türkçe') + c('ttsClone', 'Doğal ses · klon') + c('stt', 'Whisper altyazı');
  return cl + c('hy3d', 'Hunyuan3D') + c('hy3dFull', 'Tam boy ağırlıklar');
 }
 function bannerHTML(kind) {
  const copy = t => `<code>${esc(t)}</code><button type="button" data-copy="${esc(t)}">Kopyala</button>`;
  if (!online && kind === 'image' && cloud.image.length) return `<div class="ams-banner">${I('cloud', 15)} AI PC çevrimdışı — bulut motorları (${esc(cloud.image.map(x => x.label).join(', '))}) ile üretim yapılabilir.</div>`;
  if (kind === 'audio') {
   if (!online) return `<div class="ams-banner bad">${I('alert', 15)} AI PC şu anda çevrimdışı. Ses stüdyosu tamamen AI PC’de çalışır (bulut kullanılmaz, ücretsizdir).</div>`;
   if (!caps.agent || !('tts' in caps)) return `<div class="ams-banner">${I('arrowUp', 15)} Ses stüdyosu için AI PC ajanını 2.10'a güncelleyin: ${copy('zsh scripts/macos/update-ai-agent.sh')}</div>`;
   if (!caps.tts && !caps.ttsClone && !caps.stt) return `<div class="ams-banner">${I('info', 15)} Ses modelleri AI PC’de kurulu değil. StudioDrive klasöründe çalıştırın: ${copy('zsh scripts/macos/install-ai-models.sh')}</div>`;
   return '';
  }
  if (!online) return `<div class="ams-banner bad">${I('alert', 15)} AI PC şu anda çevrimdışı. AI PC’nin açık ve uyanık olduğundan, ajan ile ComfyUI'nin çalıştığından emin olun.</div>`;
  if (!caps.agent) return `<div class="ams-banner">${I('arrowUp', 15)} AI PC’deki AI ajanı eski sürümde; yeni modlar (portre benzetme, fotomontaj, kalite seviyeleri) için güncelleyin. StudioDrive klasöründe: ${copy('zsh scripts/macos/update-ai-agent.sh')}</div>`;
  if (!caps.comfy) return `<div class="ams-banner bad">${I('alert', 15)} AI PC’de ComfyUI çalışmıyor (127.0.0.1:8188). ComfyUI'yi başlatın; birkaç saniye içinde bu uyarı kalkar.</div>`;
  const miss = kind === 'image' ? (!caps.zimage || !caps.qwenedit) : kind === 'video' ? (!caps.wan5b && !caps.ltx) : !caps.hy3d;
  return miss ? `<div class="ams-banner">${I('info', 15)} Bu stüdyonun bazı modelleri kurulu değil. AI PC’de StudioDrive klasöründe çalıştırın: ${copy('zsh scripts/macos/install-ai-models.sh')}</div>` : '';
 }
 function bindCopy(root) { root.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.copy); say('Komut kopyalandı.'); } catch { say('Kopyalanamadı; metni seçip kopyalayın.'); } }); }
 function refreshChrome() {
  for (const [kind, id] of [['image', 'amsImgTop'], ['video', 'amsVidTop'], ['d3', 'ams3dTop'], ['image', 'amsStoryTop'], ['audio', 'amsAudTop']]) {
   const el = $(id); if (!el) continue;
   el.querySelector('.ams-caps').innerHTML = capsHTML(kind === 'd3' ? '3d' : kind);
   el.querySelector('.ams-ban').innerHTML = bannerHTML(kind === 'd3' ? '3d' : kind);
   bindCopy(el);
   el.querySelectorAll('[data-cloudset]').forEach(b => b.onclick = openCloudSettings);
  }
  renderEngineSeg(); renderVEngine(); updateImageGo(); updateVideoGo(); update3dGo(); paintAudio(); if (typeof renderModeButtons === 'function') renderModeButtons(); if (typeof paintStoryButtons === 'function') paintStoryButtons();
 }

 // ---------------------------------------------------------------- job runner
 function progressCard(title, est, icon = 'sparkles') {
  const el = document.createElement('div'); el.className = 'ams-prog';
  el.innerHTML = `<div class="ams-prog-thumb">${I(icon, 18)}</div><div class="ams-prog-top"><b>${title}</b><button type="button" class="ams-btn" title="Durdur">${I('stop', 13)} Durdur</button></div><div class="ams-bar"><i></i></div><small>Gönderiliyor…</small>`;
  const t0 = Date.now(); let id = null, cancelled = false, state = 'queued', queue = 0, runStart = null;
  const small = el.querySelector('small'), bar = el.querySelector('.ams-bar i'), btn = el.querySelector('button');
  const tick = setInterval(() => {
   const el2 = (Date.now() - t0) / 1000;
   if (state === 'queued') { small.textContent = queue > 0 ? `Sırada · önünde ${queue} iş var · ${fmtSec(el2)}` : `AI PC’ye iletiliyor… · ${fmtSec(el2)}`; return; }
   const run = (Date.now() - (runStart || t0)) / 1000;
   bar.style.width = Math.min(96, run / est.sec * 100).toFixed(1) + '%';
   small.textContent = `Üretiliyor · ${fmtSec(run)} / tahmini ${fmtSec(est.sec)}${est.measured ? ' (ölçülen)' : ''}${run > est.sec * 1.3 ? ' · ilk çalıştırmada model yükleniyor olabilir' : ''}`;
  }, 1000);
  btn.onclick = async () => { cancelled = true; btn.disabled = true; btn.textContent = 'Durduruluyor…'; try { if (id) await api('cancel', { id }); } catch {} };
  return {
   el, setId: v => id = v, get cancelled() { return cancelled; },
   status(r) { if (r.status === 'running' && state !== 'running') { state = 'running'; runStart = Date.now(); } queue = r.queue || 0; if (r.jobs) paintJobs(r.jobs); },
   runSeconds: () => ((Date.now() - (runStart || t0)) / 1000),
   done() { clearInterval(tick); el.remove(); },
  };
 }
 const LOCAL_JOBS = new Set(), SEEN_JOBS = new Set();
 // 2.18.13: iş bitince bildirim (sekme arkadayken ya da masaüstü uygulaması küçültülmüşken).
 function askNotify() { try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch { } }
 document.addEventListener('click', e => { if (e.target.closest?.('#amsGo,#amsVGo,#ams3dGo,#amsAGo,#amsStWrite,.ams-go')) askNotify(); }, true);
 function notifyDone(title, text) {
  try {
   if (!('Notification' in window) || Notification.permission !== 'granted' || (!document.hidden && document.hasFocus())) return;
   const n = new Notification(title, { body: text || '', tag: 'studio-ai-job', icon: '/assets/logo.png' });
   n.onclick = () => { window.focus(); n.close(); };
  } catch { }
 }
 const JOB_NAMES = { 'generate-image': 'Görsel', 'generate-video': 'Video', 'generate-3d': '3D model', 'generate-audio': 'Ses' };
 async function runJob(route, body, ui, maxMinutes, every) {
  const job = route ? await api(route, body) : { id: body.id }; ui.setId(job.id); LOCAL_JOBS.add(job.id);
  let t0 = Date.now(), fails = 0, buf = '', off = 0, started = false;
  // Sırada bekleme süresi sayılmaz (sunucu 4 saate kadar sırada tutar); süre sınırı iş AI PC'de başlayınca işler.
  while (Date.now() - t0 < (started ? maxMinutes : 250) * 60000) {
   await sleep(buf ? 300 : every);
   if (ui.cancelled) return null;
   let r;
   // Büyük sonuçlar parça parça gelir: ofsetle biriktirilir, yalnız iş bitince çözülür.
   try { r = await api('poll', undefined, '&id=' + encodeURIComponent(job.id) + '&offset=' + off); fails = 0; }
   catch (e) { if (++fails > 6) throw e; continue; }
   if (r.text) { buf += r.text; off = r.offset || buf.length; }
   ui.status(r);
   if (!started && r.status === 'running') { started = true; t0 = Date.now(); }
   if (r.status === 'done') {
    if (!buf) return null;
    const res = JSON.parse(buf);
    if (res?.meta?.cloud) window.dispatchEvent(new Event('studio-cloud-media'));
    notifyDone((JOB_NAMES[route] || 'Üretim') + ' hazır', String(body?.histPrompt || body?.prompt || body?.text || '').slice(0, 90));
    return res;
   }
   if (r.status === 'error') { notifyDone((JOB_NAMES[route] || 'Üretim') + ' başarısız', String(r.error || '').slice(0, 90)); throw new Error(r.error || 'Üretim başarısız oldu.'); }
   if (r.status === 'cancelled') return null;
  }
  throw new Error('Yanıt beklenenden uzun sürdü; sonuç hazır olunca StudioAI Medya Galerisi\'nde görünecek.');
 }
 async function readLocal(fn, preview = 0) {
  if (window.StudioAI?.readLocalFile) return window.StudioAI.readLocalFile(fn, 180, preview);
  const j = await api('read-local', { filename: fn, preview });
  let buf = '', off = 0;
  for (let i = 0; i < 450; i++) {
   await sleep(400);
   const r = await api('poll', undefined, '&id=' + encodeURIComponent(j.id) + '&offset=' + off);
   if (r.text) { buf += r.text; off = r.offset || buf.length; }
   if (r.status === 'done') { if (!buf) throw new Error('Dosya bulunamadı.'); return JSON.parse(buf); }
   if (r.status === 'error') throw new Error(r.error || 'Dosya okunamadı.');
  }
  throw new Error('Dosya zamanında gelmedi.');
 }
 async function deleteRemote(fn, card) {
  const ok = window.studioConfirm ? await window.studioConfirm(`"${fn}" AI PC’den kalıcı olarak silinsin mi?`) : confirm('Silinsin mi?');
  if (!ok) return false;
  try { await api('delete-local', { filename: fn, target: 'all' }); api('delete-local', { filename: fn + '.meta.json', target: 'all' }).catch(() => {}); card.remove(); say('Dosya silindi.'); window.StudioAI?.refreshStatus?.(); return true; }
  catch (e) { say('Silinemedi: ' + e.message); return false; }
 }

 // =================================================================== IMAGE STUDIO
 function mountImage(panel) {
  panel.innerHTML = `<div class="ams" id="amsImg">
  <div class="ams-head" id="amsImgTop"><div class="ams-h"><div class="ams-h-ic">${I('image', 19)}</div><div><h3>Görsel Stüdyosu</h3><p>Metinden görsel, portre benzetme, fotomontaj, talimatla düzenleme ve 4K büyütme — yerel modeller ve bulut motorları.</p></div></div><div class="ams-caps"></div><div class="ams-ban"></div></div>
  <div class="ams-modes" id="amsModes">${['t2i', 'likeness', 'IDP', 'cast', 'montage', 'edit', 'convert', 'upscale', 'rmbg', 'adult'].map(k => k === 'IDP' ? `<button type="button" class="ams-mode" data-mode="likeness" data-idp="1" title="Bir kişinin fotoğrafından vesikalık: yüz korunur, kıyafet ve saç düzenlenir (dizi / film aksesuarı için)">${I('user', 15)}<span>Vesikalık</span></button>` : (!MODES[k] || (MODES[k].adminOnly && !owner)) ? '' : `<button type="button" class="ams-mode" data-mode="${k}" title="${esc(MODES[k].desc)}">${MODES[k].icon}<span>${MODES[k].name}</span></button>`).join('')}</div>
  <div class="ams-grid">
   <div class="ams-side">
    <div class="ams-side-scroll">
     <div class="ams-card" id="amsPromptCard"><div class="ams-h4"><span>Tarif</span><small id="amsCount">0 / 4000</small></div>
      <div class="ams-prompt"><textarea class="ams-ta" id="amsPrompt" maxlength="4000"></textarea>
       <div class="ams-prompt-bar"><button type="button" class="ams-ib" id="amsEnhance" title="Tarifi yapay zekâ ile ayrıntılandır">${I('wand', 15)}<span>Geliştir</span></button><select class="ams-sel" id="amsEnhModel" title="Tarifi hangi yapay zekâ geliştirsin?" style="max-width:150px;height:26px;font-size:11.5px"><option value="">Otomatik</option></select><button type="button" class="ams-ib" id="amsClear" title="Tarifi temizle">${I('x', 15)}</button><span class="ams-kbd"><kbd>Ctrl</kbd> <kbd>⏎</kbd> üret</span></div>
      </div>
      <div class="ams-chips" id="amsChips"></div>
      <div class="ams-hist" id="amsHist"></div>
     </div>
     <div class="ams-card" id="amsCastCard" hidden><div class="ams-h4"><span>Kadro</span><small id="amsCastHint"></small></div><div class="ams-tip" id="amsCastTip"></div><div id="amsCastBox"></div></div>
     <div class="ams-card" id="amsRefCard"><div class="ams-h4"><span>Referans görseller</span><small id="amsRefHint"></small></div><div class="ams-tip" id="amsTip"></div><div class="ams-slots" id="amsSlots"></div></div>
     <div class="ams-card" id="amsToolsCard" hidden><div class="ams-h4"><span id="amsToolsT">Hızlı ayarlar</span><small id="amsToolsS"></small></div>
      <div id="amsTlCast" hidden><label class="ams-opt"><span>Yerleşim şablonu</span><select class="ams-sel" id="amsTl_layout">${TL_LAYOUT.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label></div>
      <div id="amsTlLike" hidden><div class="ams-optgrid"><label class="ams-opt"><span>Dönem kıyafeti</span><select class="ams-sel" id="amsTl_outfit">${TL_OUTFIT.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label><label class="ams-opt"><span>Yüz benzerliği</span><select class="ams-sel" id="amsTl_keep">${TL_KEEP.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label></div></div>
      <div id="amsTlMont" hidden><div class="ams-tlchk">${TL_BLEND.map(([v, t]) => `<label><input type="checkbox" data-blend="${v}" checked> ${t}</label>`).join('')}</div></div>
      <div id="amsTlEdit" hidden><div id="amsTlEditQ"><span class="ams-lbl">Tek tıkla işlem</span><div class="ams-tlbtns">${TL_EDIT.map(([k, t]) => `<button type="button" class="ams-chip" data-tl-edit="${k}">${t}</button>`).join('')}</div></div>
       <div id="amsTlConv"><span class="ams-lbl">Dönüştürme türü</span><div class="ams-tlbtns" id="amsTlConvB">${TL_CONV.map(([k, t]) => `<button type="button" class="ams-chip" data-tl-conv="${k}">${t}</button>`).join('')}</div></div></div>
     </div>
     <div class="ams-card" id="amsIdCard" hidden><div class="ams-h4"><span>Vesikalık</span><small>yüz korunur · 50×60 mm oran</small></div><p id="amsIdHf" style="margin:0 0 10px;color:var(--k-mut);font-size:11.5px;line-height:1.5">Daha doğal, fotoğraf gibi sonuç için aşağıdan <b>Motoru değiştir → Higgsfield (hesabım) → Nano Banana Pro</b> seçin (≈2 kredi). Yerel motor ücretsizdir ama cildi yapay gösterebilir.</p>
      <div class="ams-optgrid">${Object.entries(IDP).map(([k, [l, opts]]) => `<label class="ams-opt"><span>${l}</span><select class="ams-sel" id="amsId_${k}">${opts.map(([v, t]) => `<option value="${esc(v)}">${t}</option>`).join('')}</select></label>`).join('')}</div>
      <p style="margin:8px 0 0;color:var(--k-dim);font-size:11px;line-height:1.5">Yukarıya kişinin net bir yüz fotoğrafını ekleyin. Dönem dizileri için “Çekim ayarları → Dönem” seçimini de kullanabilirsiniz. Sonuç yapay zekâ üretimidir; aksesuar / tasarım içindir, resmî belgede kullanılmaz.</p>
     </div>
     <div class="ams-card" id="amsAdultCard" hidden><div class="ams-h4"><span>Yetişkin & Erotizm İçerik Stüdyosu</span><small>Yalnızca Yönetici</small><button type="button" class="ams-ib" id="amsAdultReset" title="Varsayılanlara dön" style="margin-left:auto">${I('refresh', 13)}</button></div>
      <div style="font-size:11px;line-height:1.45;padding:7px 10px;border-radius:8px;background:rgba(244,63,94,.08);border:1px solid rgba(244,63,94,.25);color:#fda4af;margin-bottom:10px">🔒 <b>Yönetici Gizliliği Aktif:</b> Bu bölümde üretilen görseller otomatik olarak yalnızca sizin Medya Galerinizde görünür; diğer kullanıcılar bu bölümü ve çıktıları göremez.</div>
      <span class="ams-lbl" style="margin-top:0">Hızlı Senaryo Şablonları (tek tıkla ayarlar)</span>
      <div class="ams-chips" id="amsAdultPresets" style="margin-bottom:10px">${ADULT_PRESETS.map(([id, lbl]) => `<button type="button" class="ams-chip" data-adpre="${id}">${lbl}</button>`).join('')}</div>
      <div class="ams-optgrid">${Object.entries(ADULT_OPTIONS).map(([k, [l, opts]]) => `<label class="ams-opt"><span>${l}</span><select class="ams-sel" id="amsAd_${k}">${opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>`).join('')}</div>
      <span class="ams-lbl" style="margin-top:10px">Tarife Hızlı Detay Ekle</span>
      <div class="ams-chips" id="amsAdultTags">${ADULT_QUICK_TAGS.map(t => `<button type="button" class="ams-chip" data-adtag="${esc(t)}">+ ${esc(t)}</button>`).join('')}</div>
     </div>
     <div class="ams-card" id="amsStyleCard"><div class="ams-h4"><span>Stil</span><small id="amsStyleLbl"></small></div><div class="ams-stcats" id="amsStCats">${STYLE_CATS.map(([k, l]) => `<button type="button" data-cat="${k}">${l}</button>`).join('')}</div><div class="ams-styles" id="amsStyles"></div>
      <div id="amsGoreWrap" style="display:none"><span class="ams-lbl">Şiddet yoğunluğu</span><div class="ams-seg" id="amsGore">${Object.entries(GORE).map(([k, [l, d]]) => `<button type="button" data-g="${k}">${l}<small>${d}</small></button>`).join('')}</div></div></div>
     <div class="ams-card" id="amsEraCard"><div class="ams-h4"><span>Dönem / film görünümü</span></div><label class="ams-opt"><select class="ams-sel" id="amsEra">${ERAS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label></div>
     <div class="ams-card" id="amsBgCard"><div class="ams-h4"><span>Arka plan</span><small id="amsBgHint"></small></div>
      <div class="ams-slots one ams-compact" id="amsBgSlot"></div>
      <label class="ams-opt" style="margin-top:8px"><span>${PHOTO.bgd[0]}</span><select class="ams-sel" id="amsP_bgd">${PHOTO.bgd[1].map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label><select id="amsP_depth" hidden>${PHOTO.depth[1].map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select><p class="ams-bgnote" id="amsBgNote"></p>
     </div>
     <div class="ams-card" id="amsFmtCard"><div class="ams-h4"><span>En-boy oranı</span><small id="amsFmtLbl"></small></div>
      <div class="ams-formats" id="amsFormats">${FORMATS.map(([k, l, w, h]) => { const r = w && h ? w / h : 1; const bw = r >= 1 ? 18 : Math.round(18 * r), bh = r >= 1 ? Math.round(18 / r) : 18; return `<button type="button" class="ams-fmt" data-fmt="${k}" title="${esc(k === 'custom' ? 'Özel boyut' : k === 'auto' ? 'Kaynak fotoğrafın ölçüsü (fotoğraf yoksa 1:1)' : l + ' · ' + w + '×' + h)}"><i style="width:${k === 'custom' ? 16 : k === 'auto' ? 15 : bw}px;height:${k === 'custom' ? 12 : k === 'auto' ? 15 : bh}px;${k === 'custom' ? 'border-style:dashed' : k === 'auto' ? 'border-style:dotted;border-radius:50%' : ''}"></i><span>${esc(k === 'custom' ? 'Özel' : k === 'auto' ? 'Otomatik' : k)}<small>${esc(k === 'custom' ? 'W×H' : l)}</small></span></button>`; }).join('')}</div>
      <div class="ams-row" id="amsCustom" style="display:none;margin-top:8px"><input class="ams-in" id="amsW" type="number" min="256" max="2048" step="16" value="1024" style="width:90px"> × <input class="ams-in" id="amsH" type="number" min="256" max="2048" step="16" value="1024" style="width:90px"><small style="color:#64748b">16'nın katı · 256–2048</small></div>
     </div>
     <div class="ams-card"><div class="ams-h4"><span>Model</span><small id="amsEngLbl"></small></div>
      <div class="ams-engines" id="amsEngine"></div>
      <span class="ams-lbl">Kalite</span><div class="ams-seg" id="amsQuality">${Object.entries(QUALITIES).map(([k, [i, l, s]]) => `<button type="button" data-q="${k}">${i}${l}<small>${s}</small></button>`).join('')}</div>
      <span class="ams-lbl">Adet</span><div class="ams-seg" id="amsNum">${[1, 2, 3, 4].map(n => `<button type="button" data-n="${n}">${n}</button>`).join('')}</div>
      <label id="amsFaceDetailWrap" style="display:none;margin-top:10px;align-items:center;gap:8px;font-size:12px;color:var(--k-mut);cursor:pointer" title="ComfyUI Impact Pack FaceDetailer ile yüz ve el detaylarını üretim sonrası otomatik netleştirir"><input type="checkbox" id="amsFaceDetail"> <span>✨ Yüz &amp; El Netleştir <small style="color:var(--k-dim)">(FaceDetailer · SDXL/Flux)</small></span></label>
     </div>
     <div class="ams-card" id="amsShotCard"><div class="ams-h4"><span>Çekim ayarları</span><small id="amsShotLbl"></small><button type="button" class="ams-ib" id="amsShotReset" title="Hepsini Otomatik yap" style="margin-left:auto">${I('refresh', 13)}</button></div>
      <div class="ams-optgrid">${Object.entries(PHOTO).filter(([k]) => k !== 'bgd' && k !== 'depth').map(([k, [l, opts]]) => `${k === 'sunfx' ? '<div class="ams-optsep">Işık &amp; güneş efektleri</div>' : ''}${k === 'expr' ? '<div class="ams-optsep">Kişi</div>' : ''}<label class="ams-opt"><span>${l}</span><select class="ams-sel" id="amsP_${k}">${opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>`).join('')}
       <div class="ams-optsep">Diğer · tohum, notlar</div>
       <label class="ams-opt" style="grid-column:1/-1"><span>Tohum (seed) · aynı sayı = aynı sahne varyasyonu</span><span class="ams-row" style="gap:6px"><input class="ams-in" id="amsSeed" placeholder="Rastgele" style="flex:1;min-width:0"><button type="button" class="ams-btn" id="amsSeedRand" title="Rastgele sayı"></button></span></label>
       <label class="ams-opt" style="grid-column:1/-1"><span>Ek notlar · renk kodları, marka tonu, kaçınılacaklar</span><textarea class="ams-ta" id="amsDetail" style="min-height:52px" maxlength="1000" placeholder="Örn: kurumsal renkler #0F2A4A ve #F2B705, sade kompozisyon; kaçın: yazı, filigran"></textarea></label>
      </div>
     </div>
    </div>
    <div class="ams-side-foot"><div id="amsSum"><span id="amsSumT"></span><button type="button" id="amsToRes" title="Sonuçlara git">${I('image', 13)} Sonuçlar</button><button type="button" id="amsResetAll" title="Tüm ayarları varsayılana döndür (tarif kalır)">${I('refresh', 13)} Sıfırla</button></div><button type="button" class="ams-go" id="amsGo"><span>Üret</span>${I('sparkles', 18)}<small id="amsGoSub"></small></button></div>
   </div>
   <div class="ams-canvas">
    <div class="ams-canvas-bar"><div><b>Sonuçlar</b><small id="amsResCount"></small></div><div class="ams-row"><div class="ams-seg ams-dens" id="amsDens" title="Izgara boyutu"><button type="button" data-d="200" title="Küçük">${I('gridSm', 14)}</button><button type="button" data-d="280" title="Orta">${I('grid', 14)}</button><button type="button" data-d="420" title="Büyük">${I('gridLg', 14)}</button></div><button type="button" class="ams-ib" id="amsDlAll" title="Bu oturumdaki tüm sonuçları indir">${I('download', 15)}<span>Tümünü indir</span></button></div></div>
    <div id="amsQueue" class="ams-queue"></div>
    <div class="ams-results" id="amsResults"><div class="ams-empty" id="amsEmpty">${I('sparkles', 28)}<b>Üretime hazır</b>Soldan bir mod seçin, tarifinizi yazın ve <kbd>Ctrl</kbd> <kbd>⏎</kbd> ile üretin.<br>Portre benzetmede önce yüz fotoğrafını ekleyin; sonuçlar burada akış olarak birikir.</div></div>
   </div>
  </div></div>`;

  $('amsModes').addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (!b) return; const wasIdp = S.idp; S.idp = !!b.dataset.idp; if (wasIdp && !S.idp) leaveIdPhoto(); setMode(b.dataset.mode); if (S.idp) { applyIdPhoto(); $('amsIdCard').scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }); } });
  { const rs = () => {
    const favs = styleFavs();
    STYLE_CAT_KEYS.pop = favs.filter(k => STYLES.some(x => x[0] === k));
    if (S.styleCat === 'pop' && !favs.length) S.styleCat = 'all';
    { const cats = favs.length ? [['pop', '★ Popüler'], ...STYLE_CATS.filter(c => c[0] !== 'pop' && c[0] !== 'all'), ['all', 'Tümü']] : [['all', 'Tümü'], ...STYLE_CATS.filter(c => c[0] !== 'pop' && c[0] !== 'all')];
      $('amsStCats').innerHTML = cats.map(([k, l]) => `<button type="button" data-cat="${k}">${l}</button>`).join(''); }
    const keys = S.styleCat === 'all' ? STYLES.map(x => x[0]) : STYLE_CAT_KEYS[S.styleCat] || [];
    $('amsStyles').innerHTML = keys.map(k => STYLES.find(x => x[0] === k)).filter(Boolean).map(([k, i, l]) => `<button type="button" class="ams-style" data-style="${k}" title="${l}"><i style="background:${i}">${STYLE_ART[k] || ''}<b class="ams-star${favs.includes(k) ? ' on' : ''}" data-star="${k}" title="${favs.includes(k) ? 'Popülerden çıkar' : 'Popülere ekle'}">${favs.includes(k) ? '★' : '☆'}</b></i><span>${l}</span></button>`).join('');
    document.querySelectorAll('#amsStCats button').forEach(b => b.classList.toggle('on', b.dataset.cat === S.styleCat));
    if (S._catSeen !== S.style && S.styleCat !== 'all' && !(STYLE_CAT_KEYS[S.styleCat] || []).includes(S.style)) { S.styleCat = Object.keys(STYLE_CAT_KEYS).find(c => STYLE_CAT_KEYS[c].includes(S.style)) || 'all'; window.__amsRenderStyles?.(); }
  S._catSeen = S.style;
  document.querySelectorAll('#amsStyles .ams-style').forEach(b => b.classList.toggle('active', b.dataset.style === S.style));
   };
   window.__amsRenderStyles = rs; S.styleCat = S.styleCat || (styleFavs().length ? 'pop' : 'all');
   $('amsStCats').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (!b) return; S.styleCat = b.dataset.cat; rs(); });
   rs(); }
  $('amsStyles').addEventListener('click', e => { const st = e.target.closest('[data-star]'); if (st) { e.preventDefault(); e.stopPropagation(); toggleStyleFav(st.dataset.star); window.__amsRenderStyles?.(); return; } const b = e.target.closest('[data-style]'); if (!b) return; S.style = b.dataset.style; renderChips(); paintImage(); });
  $('amsToolsCard').addEventListener('click', e => {
   const ed = e.target.closest('[data-tl-edit]'), cv = e.target.closest('[data-tl-conv]'), pr = $('amsPrompt');
   if (ed) { pr.value = TL_EDIT_P[ed.dataset.tlEdit]; pr.oninput?.(); pr.focus(); if (/: $/.test(pr.value)) pr.setSelectionRange(pr.value.length, pr.value.length); }
   if (cv) { const k = cv.dataset.tlConv; S.style = k; window.__amsRenderStyles?.(); renderChips(); paintImage(); }
  });
  $('amsToolsCard').addEventListener('change', () => { try { paintImage(); } catch {} });
  $('amsFormats').addEventListener('click', e => { const b = e.target.closest('[data-fmt]'); if (!b) return; S._fmtUser = 1; setFormat(b.dataset.fmt); });
  $('amsGore').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (!b) return; GS.image = b.dataset.g; renderChips(); paintImage(); });
  $('amsQuality').addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (!b) return; S.quality = b.dataset.q; paintImage(); });
  $('amsEngine').addEventListener('change', e => { if (e.target.id === 'amsHfModel') S.hfModel = e.target.value; if (e.target.id === 'amsTvModel') S.tvModel = e.target.value; });
  $('amsEngine').addEventListener('input', e => {
   if (e.target.id === 'amsEngFilter') {
    S.engSearch = e.target.value;
    renderEngineSeg();
    const inp = $('amsEngFilter'); if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
   }
  });
  $('amsEngine').addEventListener('click', e => {
   if (e.target.closest('select') || e.target.closest('input')) return;
   const catBtn = e.target.closest('[data-ecat]');
   if (catBtn) { S.engCat = catBtn.dataset.ecat; renderEngineSeg(); return; }
   if (e.target.closest('[data-engclose]')) { S.engOpen = false; renderEngineSeg(); return; }
   if (e.target.closest('[data-engmore]')) { S.engOpen = true; renderEngineSeg(); return; }
   const b = e.target.closest('[data-e]'); if (!b || b.disabled) return;
   S.engine = b.dataset.e; paintImage();
  });
  $('amsNum').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (!b) return; S.count = +b.dataset.n; paintImage(); });
  $('amsW').oninput = $('amsH').oninput = () => { S.w = +$('amsW').value || 1024; S.h = +$('amsH').value || 1024; updateImageGo(); $('amsFmtLbl').textContent = `${S.w} × ${S.h}`; };
  $('amsPrompt').oninput = () => { $('amsCount').textContent = `${$('amsPrompt').value.length} / 4000`; $('amsChips').hidden = !!$('amsPrompt').value.trim(); updateImageGo(); };
  $('amsClear').onclick = () => { $('amsPrompt').value = ''; $('amsPrompt').oninput(); };
  $('amsSeedRand').onclick = () => { $('amsSeed').value = randSeed(); };
  const paintShot = () => { let n = 0; document.querySelectorAll('#amsShotCard select, #amsEraCard select, #amsBgCard select').forEach(el => { const on = !!el.value && el.value !== 'modern'; el.classList.toggle('set', on); if (on) n++; }); $('amsShotLbl').textContent = n ? `${n} seçim` : 'hepsi otomatik'; const bv = $('amsP_bgd')?.value, bn = $('amsBgNote'); if (bn) bn.textContent = bv === 'sharp' ? 'Tam net: önden arkaya keskin. Kadraj ayarı seçmediysen geniş plana çevrilir.' : bv === 'sharp_max' ? 'Maksimum net: özne küçük kalır, tüm ortam keskin çıkar (en güçlü seçenek). Kaliteyi “En iyi” yapmak ayrıntıyı artırır.' : ''; };
  // Saç rengi → “Özel renk…”: renk seçici / renk kodu (#rrggbb). Model renk kodu okumadığı için AI PC bunu renk adına çevirir.
  { const ps = $('amsP_people'); if (ps) { const w = document.createElement('input'); w.id = 'amsPeopleN'; w.type = 'number'; w.min = 1; w.max = 99; w.placeholder = 'Kişi sayısı (1–99)'; w.className = 'ams-in'; w.style.cssText = 'margin-top:6px;display:none'; ps.parentElement.append(w); ps.addEventListener('change', () => { w.style.display = ps.value === 'custom' ? '' : 'none'; }); } }
  { const hs = $('amsP_hair'); if (hs) { const w = document.createElement('span'); w.id = 'amsHairW'; w.hidden = true; w.style.cssText = 'display:flex;gap:6px;margin-top:6px;align-items:center';
    w.innerHTML = '<input type="color" id="amsHairHex" value="#e8c66b" style="flex:0 0 40px;height:30px;padding:0;border:1px solid var(--k-line2);border-radius:7px;background:none;cursor:pointer"><input class="ams-in" id="amsHairTxt" value="#e8c66b" maxlength="7" placeholder="#rrggbb" style="flex:1;min-width:0;padding:6px 8px;font-size:12px">';
    hs.parentElement.append(w);
    w.querySelector('#amsHairHex').addEventListener('input', e => { $('amsHairTxt').value = e.target.value; });
    w.querySelector('#amsHairTxt').addEventListener('input', e => { let v = e.target.value.trim(); if (/^[0-9a-f]{6}$/i.test(v)) v = '#' + v; if (/^#[0-9a-f]{6}$/i.test(v)) $('amsHairHex').value = v.toLowerCase(); });
    w.addEventListener('change', e => e.stopPropagation()); } }
  $('amsShotCard').addEventListener('change', () => { const w = $('amsHairW'); if (w) { const on = $('amsP_hair').value === 'custom'; w.hidden = !on; w.style.display = on ? 'flex' : 'none'; } });
  $('amsShotCard').addEventListener('change', paintShot); $('amsEraCard').addEventListener('change', paintShot); $('amsBgCard').addEventListener('change', paintShot);
  // Daralt / aç kartlar + seçim rozetleri + tek tuşla sıfırla + Üret altında ayar özeti
  { let col = {}; try { col = JSON.parse(localStorage.getItem('sd-ams-col') || 'null') || { amsEraCard: 1, amsShotCard: 1 }; } catch { col = { amsEraCard: 1, amsShotCard: 1 }; }
    for (const id of ['amsStyleCard', 'amsEraCard', 'amsBgCard', 'amsShotCard']) {
     const c = $(id), h = c?.querySelector('.ams-h4'); if (!h) continue;
     h.classList.add('cl'); c.classList.toggle('col', !!col[id]);
     const sp = h.querySelector('span'); if (sp) sp.insertAdjacentHTML('beforeend', `<i class="ams-bdg" id="amsBdg_${id}" style="display:none"></i>`);
     h.addEventListener('click', e => { if (e.target.closest('button,input,select,a')) return; c.classList.toggle('col'); col[id] = c.classList.contains('col') ? 1 : 0; try { localStorage.setItem('sd-ams-col', JSON.stringify(col)); } catch {} });
     c.addEventListener('change', updateBadges); c.addEventListener('input', updateBadges);
    }
    $('amsResetAll').onclick = resetAll;
    $('amsToRes').onclick = () => $('amsResults')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('amsShotReset').onclick = () => { document.querySelectorAll('#amsShotCard select, #amsEraCard select, #amsBgCard select').forEach(el => { el.value = el.id === 'amsEra' ? 'modern' : ''; }); $('amsSeed').value = ''; S.bgRef = null; renderBgSlot(); paintShot(); };
  setTimeout(paintShot, 0);
  $('amsIdCard').addEventListener('change', applyIdPhoto);
  $('amsAdultReset')?.addEventListener('click', () => {
   for (const [k, [, opts]] of Object.entries(ADULT_OPTIONS)) { const el = $('amsAd_' + k); if (el && opts[0]) el.value = opts[0][0]; }
   say('Yetişkin stüdyosu ayarları sıfırlandı.');
  });
  $('amsAdultPresets')?.addEventListener('click', e => {
   const b = e.target.closest('[data-adpre]'); if (!b) return;
   const p = ADULT_PRESETS.find(x => x[0] === b.dataset.adpre); if (!p) return;
   for (const [k, val] of Object.entries(p[2])) { const el = $('amsAd_' + k); if (el) el.value = val; }
   const ta = $('amsPrompt'); if (ta && !ta.value.trim()) { ta.value = p[3]; ta.oninput(); }
   paintImage(); say(`${p[1]} şablonu uygulandı.`);
  });
  $('amsAdultTags')?.addEventListener('click', e => {
   const b = e.target.closest('[data-adtag]'); if (!b) return;
   const ta = $('amsPrompt'); if (!ta) return;
   const t = b.dataset.adtag;
   if (!ta.value.toLowerCase().includes(t.toLowerCase())) { ta.value = ta.value.trim() ? ta.value.trim() + ', ' + t : t; ta.oninput(); }
   ta.focus();
  });
  $('amsChips').addEventListener('click', e => { const c = e.target.closest('.ams-chip'); if (!c) return; const ta = $('amsPrompt'); ta.value = ta.value.trim() ? ta.value.trim() + ', ' + c.textContent : c.textContent; ta.oninput(); ta.focus(); });
  $('amsHist').addEventListener('click', async e => {
   const x = e.target.closest('[data-hx]');
   if (x) { const h = history(); h.splice(+x.dataset.hx, 1); saveHistory(h); say('Etiket silindi.'); return; }
   if (e.target.closest('[data-hclear]')) { const ok = window.studioConfirm ? await window.studioConfirm('Tüm son tarif etiketleri silinsin mi?') : confirm('Tümü silinsin mi?'); if (ok) { saveHistory([]); say('Etiketler temizlendi.'); } return; }
   const c = e.target.closest('[data-h]'); if (!c) return; const h = history()[+c.dataset.h]; if (h) applySettings(h, true);
  });
  $('amsEnhance').onclick = enhancePrompt;
  { const es = $('amsEnhModel'); if (es) { paintEnhSel(); es.addEventListener('pointerdown', paintEnhSel); es.addEventListener('focus', paintEnhSel); es.addEventListener('change', () => { try { localStorage.setItem('sd-enh-model', es.value); } catch { } }); } }
  $('amsGo').onclick = generateImage;
  $('amsPrompt').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); generateImage(); } });
  const dens = (() => { try { return localStorage.getItem('ams_density') || '280'; } catch { return '280'; } })();
  const setDens = d => { $('amsResults').style.setProperty('--ams-col', d + 'px'); document.querySelectorAll('#amsDens button').forEach(b => b.classList.toggle('active', b.dataset.d === d)); try { localStorage.setItem('ams_density', d); } catch {} };
  setDens(dens);
  $('amsDens').addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (b) setDens(b.dataset.d); });
  $('amsDlAll').onclick = async () => { const cards = [...document.querySelectorAll('#amsResults .ams-res')]; if (!cards.length) return say('Bu oturumda sonuç yok.'); for (const c of cards) { c._act('dl'); await sleep(450); } };
  document.addEventListener('paste', e => {
   if (!panel.classList.contains('active')) return;
   const f = [...(e.clipboardData?.files || [])].find(x => /^image\//.test(x.type)); if (!f) return;
   if (S.mode === 'cast') { (async () => { try { CAST.base = await fileToRef(f, 1536); renderCast(); updateImageGo(); } catch (er) { say(er.message); } })(); e.preventDefault(); return; }
   const refs = S.refs[S.mode]; if (!refs.length) setMode('edit');
   const idx = Math.max(0, S.refs[S.mode].findIndex(x => !x));
   setRef(idx, f); e.preventDefault();
  });
  setMode('t2i'); setFormat('3:2'); renderHistory();
 }

 // Vesikalık hazır ayarı: Portre benzetme motorunu kullanır, tarifi ve kadrajı seçimlere göre kurar.
 // Vesikalıktan çıkınca: otomatik yazılan tarif ve ön ayarlar (stil, boyut, çekim seçimleri) temizlenir; başka sekmelere taşınmaz.
 function leaveIdPhoto() {
  const pr = $('amsPrompt'); if (pr && S._idpText && pr.value === S._idpText) { pr.value = ''; pr.oninput?.(); }
  S._idpText = ''; if (S.style === 'portrait') S.style = 'photo';
  for (const k of ['shot', 'lighting', 'gaze', 'expr']) if ($('amsP_' + k)) $('amsP_' + k).value = '';
  S._fmtUser = 0; setFormat('3:2'); $('amsShotCard')?.dispatchEvent(new Event('change'));
 }
 function applyIdPhoto() {
  const v = k => $('amsId_' + k)?.value || '';
  const parts = ['Biometric passport-style ID photo of the same person, head and shoulders, facing the camera straight on, centered, neutral expression with closed mouth, both ears and full face clearly visible, even shadowless frontal studio lighting, sharp focus, no accessories covering the face, a real unretouched photograph: natural skin texture with visible pores and fine lines, natural matte skin, no beauty filter, no airbrushing, no plastic or waxy look',
   v('outfit') && `wearing ${v('outfit')}`, v('hair') && `hair: ${v('hair')}`, v('groom') && v('groom'), `plain ${v('bg') || 'white'} seamless background`, v('look') && v('look')].filter(Boolean);
  $('amsPrompt').value = S._idpText = parts.join(', '); $('amsPrompt').oninput?.();
  S.style = 'portrait'; $('amsW').value = 800; $('amsH').value = 960; setFormat('custom');
  for (const [k, val] of [['shot', 'portrait'], ['lighting', 'studio_softbox'], ['gaze', 'camera'], ['expr', 'neutral']]) if ($('amsP_' + k)) $('amsP_' + k).value = val;
  $('amsShotCard')?.dispatchEvent(new Event('change'));
  paintImage();
 }
 function setMode(m) {
  if (m === 'adult' && !owner) m = 't2i';
  S.mode = m; const M = MODES[m] || MODES.t2i;
  $('amsTip').textContent = M.tip;
  $('amsRefCard').style.display = M.slots.length ? '' : 'none';
  $('amsCastCard').hidden = m !== 'cast'; if (m === 'cast') { $('amsCastTip').textContent = M.tip; renderCast(); }
  if ($('amsAdultCard')) $('amsAdultCard').hidden = m !== 'adult';
  $('amsRefHint').textContent = m === 'montage' ? 'en az 2' : m === 't2i' ? 'isteğe bağlı' : M.slots.length ? 'en az 1' : '';
  $('amsPromptCard').style.display = M.noPrompt ? 'none' : '';
  $('amsStyleCard').style.display = m === 'upscale' || m === 'rmbg' ? 'none' : '';
  $('amsFmtCard').style.display = m === 'upscale' || m === 'rmbg' ? 'none' : '';
  // Çekim ayarları (dönem, ışık, kişi…) ve adet yalnız görüntü üreten modlarda anlamlı; arka plan silme/büyütmede gizlenir.
  { const plain = m === 'rmbg' || m === 'upscale' || m === 'convert'; if ($('amsShotCard')) $('amsShotCard').style.display = plain ? 'none' : ''; for (const id of ['amsEraCard', 'amsBgCard']) if ($(id)) $(id).style.display = plain ? 'none' : ''; const nm = $('amsNum'); if (nm) { nm.style.display = plain ? 'none' : ''; if (nm.previousElementSibling) nm.previousElementSibling.style.display = plain ? 'none' : ''; }
    // Mod değişince önceki modun dönem seçimi taşınmaz: varsayılan Otomatik (modern); gerekirse kullanıcı seçer.
    if (S._lastMode && S._lastMode !== m && !S._fmtUser) { const ed = ['edit', 'convert', 'likeness', 'montage', 'cast', 'upscale', 'rmbg'].includes(m); if (ed && S.format === '3:2') setFormat('auto'); else if (!ed && S.format === 'auto') setFormat('3:2'); }
    if (S._lastMode && S._lastMode !== m && $('amsEra')) { $('amsEra').value = 'modern'; $('amsShotCard')?.dispatchEvent(new Event('change')); } S._lastMode = m; }
  $('amsPrompt').placeholder = M.ph;
  renderChips();
  if ((m === 'likeness' || m === 'cast') && S.style === 'photo') S.style = 'portrait';
  renderSlots(); paintImage();
 }
 function renderChips() {
  const war = S.style.startsWith('war_') && S.mode !== 'upscale';
  const list = [...(war && S.mode === 't2i' && GS.image === 'graphic' ? GORE_CHIPS : []), ...(war ? [...WAR_CHIPS, ...WEAPON_CHIPS] : []), ...(S.style === 'product' && S.mode === 't2i' ? WEAPON_PROP_CHIPS : []), ...MODES[S.mode].chips];
  // Öneriler yalnız başlangıç için: en fazla 3 kısa örnek, tarif yazılınca gizlenir.
  $('amsChips').innerHTML = list.slice(0, 3).map(c => `<button type="button" class="ams-chip">${esc(c)}</button>`).join('');
  $('amsChips').hidden = !!$('amsPrompt').value.trim();
 }
 function renderSlots() {
  const M = MODES[S.mode], wrap = $('amsSlots'), refs = S.refs[S.mode];
  wrap.className = 'ams-slots' + (M.slots.length === 1 ? ' one' : '');
  wrap.innerHTML = M.slots.map(([l, h, req], i) => `<div class="ams-slot ${req ? 'req' : ''} ${refs[i] ? 'filled' : ''}" data-i="${i}"><input type="file" accept="image/*" hidden>${slotInner(refs[i], l, h, req)}</div>`).join('');
  wrap.querySelectorAll('.ams-slot').forEach(el => {
   const i = +el.dataset.i;
   bindSlot(el, f => setRef(i, f));
   el.querySelector('.ams-slot-x')?.addEventListener('click', e => { e.stopPropagation(); S.refs[S.mode][i] = null; if (S.mode === 't2i' && !S.refs.t2i.some(Boolean) && S.format === 'auto') setFormat('3:2'); renderSlots(); updateImageGo(); });
   el.querySelector('img')?.addEventListener('dblclick', e => { e.stopPropagation(); lightbox(refs[i].data); });
  });
 }
 async function setRef(i, fileOrRef) {
  try {
   const ref = fileOrRef instanceof Blob ? await fileToRef(fileOrRef, S.mode === 'upscale' ? 2048 : 1536) : fileOrRef;
   S.refs[S.mode][i] = ref; if (S.mode === 't2i') { S._fmtUser = 0; setFormat('auto'); } renderSlots(); updateImageGo();
  } catch (e) { say(e.message); }
 }
 // Otomatik ölçü: kaynak fotoğraf (düzenleme/büyütme/benzetme/montajda ilk görsel, Kadro'da sahne fotoğrafı) varsa onun oranı
 // ~1 MP'ye ölçeklenir; düzenleme ve büyütmede kaynağın kendi boyutu korunur. Fotoğraf yoksa 1:1.
 function autoSource() {
  if (S.mode === 'cast') return CAST.base || null;
  return (S.refs[S.mode] || []).find(Boolean) || ((S.mode === 't2i' || S.mode === 'edit') && S.bgRef) || null;
 }
 function autoDims() {
  const src = autoSource(), r16 = v => Math.max(256, Math.min(2048, Math.round(v / 16) * 16));
  if (!src || !src.w || !src.h) return null;
  if (S.mode === 'edit' || S.mode === 'convert' || S.mode === 'upscale' || S.mode === 't2i') {
   const k = Math.min(1, 2048 / Math.max(src.w, src.h));
   return [r16(src.w * k), r16(src.h * k)];
  }
  const k = Math.sqrt(1048576 / (src.w * src.h));
  return [r16(src.w * k), r16(src.h * k)];
 }
 function syncAuto() {
  if (S.format !== 'auto') return;
  const d = autoDims(); [S.w, S.h] = d || [1024, 1024];
 }
 // Seçilen ölçü kaynak fotoğrafın oranından belirgin farklıysa modele sahneyi yeni çerçeveye göre yeniden kurmasını söyler.
 function reframeHint(mode) {
  if (S.format === 'auto' || !['edit', 'likeness', 'montage', 'cast'].includes(mode)) return '';
  const src = autoSource(); if (!src || !src.w || !src.h) return '';
  const a = src.w / src.h, b = S.w / S.h;
  if (Math.abs(Math.log(a / b)) < 0.08) return '';
  const g = (x, y) => y ? g(y, x % y) : x, d = g(S.w, S.h), ar = /^\d+:\d+$/.test(S.format) ? S.format : `${S.w / d}:${S.h / d}`;
  return `Reframe for a ${ar} ${b > 1.05 ? 'landscape' : b < 0.95 ? 'portrait' : 'square'} frame (${S.w}×${S.h}): recompose and naturally extend the scene to fill the new frame, keep the subject, faces and proportions undistorted, no stretching, no borders`;
 }
 function setFormat(k) {
  S.format = k; const f = FORMATS.find(x => x[0] === k);
  $('amsCustom').style.display = k === 'custom' ? 'flex' : 'none';
  if (k === 'auto') syncAuto(); else if (k !== 'custom') { S.w = f[2]; S.h = f[3]; } else { S.w = +$('amsW').value || 1024; S.h = +$('amsH').value || 1024; }
  paintImage();
 }
 function renderEngineSeg() {
  const seg = $('amsEngine'); if (!seg) return;
  if (!owner && ADMIN_ENGINES.has(S.engine)) S.engine = 'auto';
  const ref = ['likeness', 'montage', 'edit', 'cast'].includes(S.mode);
  const resolved = resolveEngine(S.mode, S.engine);
  const collapsed = S.engine === 'auto' && !S.engOpen;
  let allEngines = Object.entries(ENGINES);
  if (caps.custom_ckpts && typeof caps.custom_ckpts === 'string') {
   caps.custom_ckpts.split(':').filter(Boolean).forEach(slug => {
    const k = 'ckpt_' + slug;
    if (!ENGINES[k]) allEngines.push([k, [slug.replace(/_/g, ' '), 'Özel SDXL Checkpoint']]);
   });
  }
  if (collapsed) {
   const curItem = ENGINES[S.engine] || [S.engine, ''];
   const resItem = ENGINES[resolved] || [resolved, ''];
   const sub = `Şu an: ${resItem[0]}`;
   seg.innerHTML = `<button type="button" class="ams-eng active" data-e="auto" title="Otomatik motor seçimi"><span class="ams-eng-ic">${I('target', 15)}</span><span class="ams-eng-t"><b>Otomatik</b><small>${esc(sub)}</small></span></button><button type="button" class="ams-eng-more" data-engmore style="margin-top:4px">${I('chevronDown', 13)} Motoru değiştir (${allEngines.length} model)</button>`;
   seg.parentElement.style.display = S.mode === 'rmbg' ? 'none' : '';
   const lbl = $('amsEngLbl'); if (lbl) lbl.textContent = ENGINES[resolved]?.[0] || resolved;
  const fdw = $('amsFaceDetailWrap'); if (fdw) fdw.style.display = (caps.facedetail && S.mode !== 'upscale' && S.mode !== 'rmbg' && !isCloud(resolved) && !/^(zimage|zl_|qwen)/.test(resolved)) ? 'flex' : 'none';
   return;
  }
  const curItem = ENGINES[S.engine] || [S.engine, ''];
  const resItem = ENGINES[resolved] || [resolved, ''];
  const curCat = S.engCat || 'all';
  const catKeys = curCat === 'all' ? null : (ENGINE_CAT_MAP[curCat] || []);
  const filterLow = (S.engSearch || '').trim().toLowerCase();

  const showcaseHTML = `<div class="ams-eng-showcase"><b>Seçili: ${esc(curItem[0])}${S.engine === 'auto' ? ` (${esc(resItem[0])})` : ''}</b><small>${esc(curItem[1] || '')}</small></div>`;
  const catHTML = `<div class="ams-eng-cats">${Object.entries(ENGINE_CATS).map(([ck, cl]) => `<button type="button" class="ams-eng-cat ${curCat === ck ? 'active' : ''}" data-ecat="${ck}">${cl}</button>`).join('')}</div>`;
  const searchHTML = `<div style="position:relative;margin-bottom:6px"><input type="text" class="ams-in" id="amsEngFilter" placeholder="🔍 Motor veya özellik ara..." value="${esc(S.engSearch || '')}" style="width:100%;font-size:12px;padding:6px 8px"></div>`;

  // Modeller isim sırasına göre (Otomatik hep en üstte)
  allEngines = allEngines.slice().sort((a, b) => (a[0] === 'auto' ? -1 : b[0] === 'auto' ? 1 : String(a[1][0]).localeCompare(String(b[1][0]), 'tr', { sensitivity: 'base' })));
  const engRows = allEngines.map(([k, [l, d]]) => {
   if (k === 'rmbg') return '';
   if (!owner && ADMIN_ENGINES.has(k)) return '';
   if (k === 'hfcli' && (!caps.hfcli || S.mode === 'upscale')) return '';
   if (k === 'tvmcp' && (!caps.tvmcp || S.mode === 'upscale')) return '';
   if (S.mode === 'upscale' && !UP_ENG.includes(k) && !isCloud(k)) return '';
   if (S.mode !== 'upscale' && (k === 'seedvr2' || k === 'ultrasharp')) return '';
   if (k === 'magnific') { if (S.mode !== 'upscale' || !cloudUp()) return ''; }
   else if (isCloud(k) && !cloudImg(k)) return '';
   if (k !== 'auto' && catKeys && !catKeys.includes(k) && !(k.startsWith('ckpt_') && curCat === 'all')) return '';
   if (filterLow && !l.toLowerCase().includes(filterLow) && !d.toLowerCase().includes(filterLow)) return '';
   const installed = k === 'auto' || isCloud(k) || (online && (!caps.agent || (k.startsWith('ckpt_') ? true : caps[k === 'ultrasharp' ? 'upscaler' : k])));
   if (k === 'zimagegguf' && !caps.zimagegguf) return '';
   if (k.startsWith('zl_') && !caps[k]) return '';
   const unfit = ref && /^(zimage|zimagegguf|zimage_nsfw|zl_|juggernaut|realvis|bigasp|lustify|fluxedup|flux_uncensored|chroma|pony_realism|big_love|illustrious|pony_v6|ckpt_)/.test(k);
   const why = !installed ? (online ? 'Kurulu değil (İndirmek için ComfyUI checkpoints klasörüne ekleyin)' : 'AI PC çevrimdışı') : unfit ? 'Bu mod referans görsel ister' : '';
   const sub = k === 'auto' ? `Şu an: ${ENGINES[resolved]?.[0] || resolved}` : isCloud(k) ? `${d} · ${cloudModel(k)}` : d;
   const rowHtml = `<button type="button" class="ams-eng ${S.engine === k ? 'active' : ''}" data-e="${k}" title="${esc(why || d)}" ${installed && !unfit ? '' : 'disabled'}><span class="ams-eng-ic">${I(k === 'auto' ? 'target' : isCloud(k) ? 'cloud' : 'cpu', 15)}</span><span class="ams-eng-t"><b>${esc(l)}</b><small>${esc(why || sub)}</small></span>${k === 'auto' ? '' : `<span class="ams-eng-tag ${isCloud(k) ? 'cloud' : ''}" title="${isCloud(k) ? 'Bulut API · kullanım başına ücretli' : 'AI PC’de çalışır · ücretsiz'}">${isCloud(k) ? 'Ücretli' : ACC(k) ? 'Kredi' : installed ? 'Yerel' : 'İndirilebilir'}</span>`}</button>`;
   return [installed, rowHtml];
  }).filter(Boolean);
  // Görünüm: kurulu motorlar üstte, kurulu olmayanlar katlanır bir bölümde (yalnız sunum; motor durumu/ayarlar değişmez).
  const okRows = engRows.filter(r => r[0]).map(r => r[1]).join('');
  const offRows = engRows.filter(r => !r[0]);
  const offOpen = (window.__amsEngOff || filterLow) ? ' open' : '';
  const buttonsHTML = okRows + (offRows.length ? `<details class="ams-eng-off"${offOpen} ontoggle="window.__amsEngOff=this.open"><summary>Kurulu olmayanlar (${offRows.length})</summary><div class="ams-eng-offl">${offRows.map(r => r[1]).join('')}</div></details>` : '');

  const listHTML = `<div class="ams-eng-list">${buttonsHTML || '<small style="color:var(--k-dim);padding:8px">Bu kategoride aranan motor bulunamadı.</small>'}</div>`;
  const hfBlock = S.engine === 'hfcli' && caps.hfcli ? accSel('amsHfModel', 'hfcli', 'i', S.hfModel) : S.engine === 'tvmcp' && caps.tvmcp ? accSel('amsTvModel', 'tvmcp', 'i', S.tvModel) : '';
  const closeBtn = `<button type="button" class="ams-eng-more" data-engclose style="margin-top:4px">${I('chevronUp', 13)} Motor listesini daralt</button>`;

  seg.innerHTML = showcaseHTML + catHTML + searchHTML + listHTML + hfBlock + closeBtn;
  seg.parentElement.style.display = S.mode === 'rmbg' ? 'none' : '';
  const lbl = $('amsEngLbl'); if (lbl) lbl.textContent = ENGINES[resolved]?.[0] || resolved;
  const fdw = $('amsFaceDetailWrap'); if (fdw) fdw.style.display = (caps.facedetail && S.mode !== 'upscale' && S.mode !== 'rmbg' && !isCloud(resolved) && !/^(zimage|zl_|qwen)/.test(resolved)) ? 'flex' : 'none';
 }
 function renderModeButtons() {
  const bar = $('amsModes'); if (!bar) return;
  bar.innerHTML = ['t2i', 'likeness', 'IDP', 'cast', 'montage', 'edit', 'convert', 'upscale', 'rmbg', 'adult'].map(k => k === 'IDP'
   ? `<button type="button" class="ams-mode ${S.idp ? 'active' : ''}" data-mode="likeness" data-idp="1" title="Bir kişinin fotoğrafından vesikalık: yüz korunur, kıyafet ve saç düzenlenir">${I('user', 15)}<span>Vesikalık</span></button>`
   : (!MODES[k] || (MODES[k].adminOnly && !owner)) ? '' : `<button type="button" class="ams-mode ${S.mode === k && !S.idp ? 'active' : ''}" data-mode="${k}" title="${esc(MODES[k].desc)}">${MODES[k].icon}<span>${MODES[k].name}</span></button>`).join('');
 }

 function modeExtra() {
  const v = id => $(id)?.value || '';
  const out = [];
  if (S.mode === 'cast') out.push(TL_LAYOUT_EN[v('amsTl_layout')]);
  if (S.mode === 'likeness' && !S.idp) { out.push(TL_OUTFIT_EN[v('amsTl_outfit')]); out.push(TL_KEEP_EN[v('amsTl_keep')]); }
  if (S.mode === 'montage') document.querySelectorAll('#amsTlMont input[data-blend]:checked').forEach(c => out.push(TL_BLEND_EN[c.dataset.blend]));
  return out.filter(Boolean).join(', ');
 }

 function renderBgSlot() {
  const wrap = $('amsBgSlot'); if (!wrap) return;
  const on = S.mode === 't2i' || S.mode === 'edit', key = (on ? 1 : 0) + ':' + (S.bgRef ? S.bgRef.data.length : 0);
  if (S._bgKey === key) return; S._bgKey = key;
  wrap.style.display = on ? '' : 'none'; $('amsBgHint').textContent = on ? 'referans isteğe bağlı' : '';
  if (!on) { wrap.innerHTML = ''; return; }
  wrap.innerHTML = `<div class="ams-slot ${S.bgRef ? 'filled' : ''}"><input type="file" accept="image/*" hidden>${slotInner(S.bgRef, 'Arka plan görseli (isteğe bağlı)', 'Eklersen sahne bu arka planda kurulur', false)}</div>`;
  const el = wrap.firstElementChild;
  bindSlot(el, async f => { try { const ref = f instanceof Blob ? await fileToRef(f, 1536) : f; S.bgRef = ref; if (S.mode === 't2i' && !S.refs.t2i.some(Boolean)) { S._fmtUser = 0; setFormat('auto'); } renderBgSlot(); updateImageGo(); } catch (e) { say(e.message); } });
  el.querySelector('.ams-slot-x')?.addEventListener('click', e => { e.stopPropagation(); S.bgRef = null; if (S.mode === 't2i' && !S.refs.t2i.some(Boolean) && S.format === 'auto') setFormat('3:2'); renderBgSlot(); updateImageGo(); });
  el.querySelector('img')?.addEventListener('dblclick', e => { e.stopPropagation(); lightbox(S.bgRef.data); });
 }
 function paintTools() {
  renderBgSlot();
  const c = $('amsToolsCard'); if (!c) return;
  const m = S.mode, on = { amsTlCast: m === 'cast', amsTlLike: m === 'likeness' && !S.idp, amsTlMont: m === 'montage', amsTlEdit: m === 'edit' || m === 'convert' };
  for (const [id, f] of Object.entries(on)) $(id).hidden = !f;
  c.hidden = !Object.values(on).some(Boolean);
  $('amsTlEditQ').hidden = m !== 'edit'; $('amsTlConv').hidden = m !== 'convert'; document.querySelectorAll('#amsTlConvB [data-tl-conv]').forEach(b => b.classList.toggle('on', b.dataset.tlConv === S.style));
  $('amsToolsT').textContent = m === 'convert' ? 'Dönüştürme türü' : m === 'cast' ? 'Kadro yerleşimi' : m === 'likeness' ? 'Kıyafet ve benzerlik' : m === 'montage' ? 'Montaj uyumu' : 'Hızlı işlemler';
  $('amsToolsS').textContent = m === 'edit' ? 'tarifi doldurur' : m === 'convert' ? 'tek tıkla seç' : 'tarife eklenir';
 }
 function paintImage() {
  renderModeButtons(); paintTools();
  if ($('amsIdCard')) $('amsIdCard').hidden = !(S.mode === 'likeness' && S.idp);
  if ($('amsAdultCard')) $('amsAdultCard').hidden = S.mode !== 'adult';
  document.querySelectorAll('#amsStyles .ams-style').forEach(b => b.classList.toggle('active', b.dataset.style === S.style));
  if ($('amsStyleLbl')) $('amsStyleLbl').textContent = STYLES.find(x => x[0] === S.style)?.[2] || '';
  // Şiddet yoğunluğu yalnız metinden üretimde: fotoğraf referanslı modlarda (gerçek kişiler) uygulanmaz.
  $('amsGoreWrap').style.display = S.style.startsWith('war_') && S.mode === 't2i' ? '' : 'none';
  document.querySelectorAll('#amsGore button').forEach(b => b.classList.toggle('active', b.dataset.g === GS.image));
  document.querySelectorAll('#amsFormats .ams-fmt').forEach(b => b.classList.toggle('active', b.dataset.fmt === S.format));
  const cloudSel = isCloud(resolveEngine(S.mode, S.engine));
  if (!QUALITIES[S.quality]) S.quality = 'high';
  document.querySelectorAll('#amsQuality button').forEach(b => { b.classList.toggle('active', b.dataset.q === S.quality); b.disabled = !!(b.dataset.q === 'ultra' && caps.agent && !caps.upscaler && !cloudSel); b.title = b.disabled ? '4x-UltraSharp büyütme modeli kurulu değil' : ''; });
  document.querySelectorAll('#amsNum button').forEach(b => b.classList.toggle('active', +b.dataset.n === S.count));
  renderEngineSeg(); updateImageGo();
 }
 function imageReadyError() {
  const M = MODES[S.mode], refs = S.refs[S.mode].filter(Boolean).length;
  if (!online && !isCloud(resolveEngine(S.mode, S.engine))) return 'AI PC çevrimdışı';
  if (S.mode === 'rmbg' && caps.agent && !caps.rmbg) return 'Arka plan silme aracı AI PC’de kurulu değil';
  if (S.mode !== 't2i' && M.slots.length && refs < (S.mode === 'montage' ? 2 : 1)) return S.mode === 'montage' ? 'En az 2 görsel ekleyin' : 'Referans görsel ekleyin';
  if (S.mode === 'cast') { const ok = CAST.persons.filter(p => p.photos.some(Boolean)); if (!ok.length) return 'En az bir kişiye portre ekleyin'; if (!CAST.base && !$('amsPrompt').value.trim()) return 'Sahneyi tarif edin'; }
  if ((S.mode === 't2i' && !refs) || S.mode === 'adult') { if (!$('amsPrompt').value.trim()) return 'Tarif yazın'; }
  if (S.mode === 'edit' && !$('amsPrompt').value.trim()) return 'Ne değişsin, yazın';
  if (S.mode === 'convert' && !TL_CONV.some(c => c[0] === S.style)) return 'Dönüştürme türünü seçin';
  if (S.format === 'custom' && (S.w < 256 || S.h < 256 || S.w > 2048 || S.h > 2048)) return 'Özel boyut 256–2048 olmalı';
  return '';
 }
 function updateBadges() {
  const set = (id, t) => { const b = $('amsBdg_' + id); if (b) { b.textContent = t || ''; b.style.display = t ? '' : 'none'; } };
  const stN = STYLES.find(x => x[0] === S.style)?.[2] || '', era = $('amsEra'), bg = $('amsP_bgd');
  const eraT = era && era.value && era.value !== 'modern' ? era.selectedOptions[0]?.textContent.trim() : '';
  const bgT = (bg && bg.value ? bg.selectedOptions[0]?.textContent.trim() : '') + (S.bgRef ? (bg && bg.value ? ' + ' : '') + 'görsel' : '');
  const nShot = [...document.querySelectorAll('#amsShotCard select')].filter(e => e.value).length;
  set('amsStyleCard', stN); set('amsEraCard', eraT); set('amsBgCard', bgT); set('amsShotCard', nShot ? nShot + ' seçili' : '');
  const t = $('amsSumT'); if (t) t.textContent = [stN, eraT, bgT && 'Arka plan: ' + bgT, nShot ? 'Çekim: ' + nShot : '', S.w && S.h ? `${S.w}×${S.h}` : ''].filter(Boolean).join(' · ');
 }
 function resetAll() {
  S.style = 'photo'; S.quality = 'draft'; S.count = 1;
  $('amsShotReset').onclick();
  if ($('amsDetail')) $('amsDetail').value = ''; S.detail = '';
  S._fmtUser = 0; setFormat(autoSource() ? 'auto' : '3:2');
  paintImage(); say('Ayarlar varsayılana döndü (tarif korundu).');
 }
 function updateImageGo() {
  updateBadges();
  const go = $('amsGo'); if (!go) return;
  syncAuto();
  if ($('amsFmtLbl')) $('amsFmtLbl').textContent = S.format === 'auto' ? (autoSource() ? `Kaynaktan · ${S.w} × ${S.h}` : `${S.w} × ${S.h} · fotoğraf yok`) : `${S.w} × ${S.h}`;
  const err = imageReadyError(), est = estImage(S.mode, S.engine, S.quality);
  const eng = resolveEngine(S.mode, S.engine);
  go.disabled = !!err;
  go.firstChild.textContent = (busy.image ? 'Sıraya ekle · ' : '') + (S.mode === 'upscale' ? 'Büyüt' : S.mode === 'rmbg' ? 'Arka planı sil' : `${S.count > 1 ? S.count + ' görsel ' : ''}Üret`) + (ACTIVE.image ? ` (${ACTIVE.image} iş sürüyor)` : '');
  $('amsGoSub').textContent = err || `${ENGINES[eng]?.[0] || eng}${isCloud(eng) ? ' (' + cloudModel(eng) + ') · ücretli' : ACC(eng) ? ' · hesap kredisi' : ' · ücretsiz'}${S.mode === 'rmbg' ? '' : ' · ' + QUALITIES[S.quality][1]} · görsel başına ~${fmtSec(est.sec)}${!isCloud(eng) && !ACC(eng) && JOBS_NOW.length ? ` · AI PC’de ${JOBS_NOW.length} iş var, önce onlar bitecek` : ''}`;
 }
 function renderHistory() {
  const el = $('amsHist'); if (!el) return;
  const h = history();
  el.innerHTML = h.length ? `<span class="ams-hhead"><small style="color:var(--k-dim);display:inline-flex">${I('history', 14)}</small><button type="button" class="ams-chip" data-hclear title="Tüm son tarif etiketlerini sil" style="flex-shrink:0">${I('broom', 13)} Temizle</button></span>` + h.map((x, i) => `<span class="ams-hchip"><button type="button" class="ams-chip" data-h="${i}" title="${esc(x.prompt)} — ayarları yükle">${MODES[x.mode]?.icon || ''} ${esc(x.prompt || MODES[x.mode]?.name || '')}</button><button type="button" class="ams-hx" data-hx="${i}" title="Bu etiketi sil">${I('x', 12)}</button></span>`).join('') : '';
 }

 // Tarif geliştirme: talimat tarayıcıda seçimlerle kurulur ve sohbet kanalıyla en iyi dil modeline gider
 // (bulut varsa Claude > ChatGPT > Gemini, yoksa AI PC’deki en güçlü yerel model). Ajan sürümünden bağımsızdır.
 const STYLE_EN = {
  photo: 'photorealistic photograph, natural true-to-life detail and color', product: 'professional commercial product photography, clean studio set, controlled reflections',
  poster: 'bold graphic poster design with strong layout and hierarchy', portrait: 'professional portrait photography, flattering light, sharp eyes, natural skin texture',
  cinematic: 'cinematic film still, motivated dramatic lighting, professional color grade', illustration: 'richly detailed digital illustration',
  flat: 'flat vector illustration, clean geometric shapes, limited palette', render3d: 'high-end 3D render, physically based materials, global illumination',
  anime: 'anime illustration, clean line art, cel shading', cartoon: 'cartoon style, expressive characters, bold clean outlines', watercolor: 'watercolor painting, soft washes, visible paper texture', free: '',
  oil_classic: 'classical oil painting on canvas, rich layered pigment, visible fine brushwork, warm old-master palette, museum quality',
  oil_impasto: 'thick impasto oil painting, heavy textured brush strokes, palette-knife ridges of paint, vivid expressive color, visible canvas',
  oil_baroque: 'Baroque oil painting in the manner of Rembrandt and Caravaggio, dramatic chiaroscuro, deep shadows, glowing warm highlights, old-master glazing',
  oil_impress: 'impressionist oil painting, loose broken brush strokes, dappled light, vibrant atmospheric color, plein-air feel',
  oil_knife: 'palette knife oil painting, bold flat slabs of thick paint, strong color blocks, sculpted paint texture, expressive landscape',
  oil_realist: 'hyper-detailed realist oil portrait painting, smooth blended brushwork, lifelike skin tones with subtle glazing, fine art academic technique',
  pencil: 'detailed graphite pencil drawing, fine hatching and shading, realistic tonal gradation, paper texture', comic: 'comic book illustration, bold ink outlines, halftone shading, dynamic composition, vivid flat colors',
  sensual: 'sensual fine-art photograph, intimate romantic mood, soft warm low light, elegant pose',
  glamour: 'high-fashion glamour editorial photograph of an adult model, luxurious styling, polished lighting, magazine cover quality',
  gore_horror: 'graphic horror film still, blood splatter and gore, dark unsettling atmosphere, practical special effects makeup realism, cinematic dread',
  gore_visceral: 'visceral brutal realism, graphic violence aftermath, realistic wounds and blood, harsh unflinching documentary look',
  gore_darkfantasy: 'dark fantasy battle scene, blood-soaked armor, gruesome fantasy violence, grim painterly cinematic style',
  gore_slasher: '1980s slasher B-movie still, blood-spattered, harsh flash lighting, grindhouse film grain, practical gore effects',
 };
 function peopleVal() { const v = $('amsP_people')?.value || ''; if (v === 'custom') { const n = parseInt($('amsPeopleN')?.value, 10); return n > 0 ? String(Math.min(n, 99)) : ''; } return v; }
 function peopleEn() { const v = peopleVal(); return v === 'crowd' ? 'a large crowd of many people' : v ? `exactly ${v} ${v === '1' ? 'person' : 'people'} in the frame` : ''; }
 const PHOTO_X = {
  scene: { family: 'natural family photograph, relatives posed or gathered together with genuine warmth', group: 'group photograph, everyone clearly visible and arranged in rows', wedding: 'wedding or engagement photograph, celebratory mood', school: 'school class photograph, students and teacher in neat rows', street: 'candid street documentary photograph', reportage: 'photojournalism on location, decisive moment, unposed', monument: 'people photographed in front of a landmark or historic monument, subject and place both clear', interior: 'candid indoor lifestyle scene, natural home details', workplace: 'people at work in a workshop or office, authentic tools and setting', military_group: 'formal military unit group photograph, uniformed soldiers arranged in ranks', ceremony: 'official ceremony or parade, formal arrangement and flags' },
  tod: { dawn: 'at dawn, soft pink and blue pre-sunrise light', morning: 'in the morning, fresh low-angle sunlight', noon: 'at midday under hard overhead sun, short shadows', afternoon: 'in the late afternoon, warm directional sunlight', sunset: 'at sunset, glowing orange light, long shadows', blue_hour: 'at blue hour, deep blue twilight sky', night: 'at night, artificial light sources and darkness', overcast: 'on an overcast day, soft diffuse even light' },
  wear: { light: 'slightly faded print', faded: 'faded washed-out colors with a color cast', scratched: 'dust specks, scratches and emulsion damage', creased: 'creased and folded print with white crease lines', water: 'water stains and discolored patches', torn: 'torn and worn edges of the print', polaroid: 'instant Polaroid print with white frame', negative: 'strip of developed film negative with sprocket holes' },
  sunfx: { flare: 'visible anamorphic lens flare from the sun, glowing flare streaks and ghosting', starburst: 'bright sun starburst with sharp diffraction spikes', backlit_sun: 'sun behind the subject creating a glowing rim light and luminous edges', god_rays: 'volumetric sun rays (god rays) streaming through the scene', blown_sun: 'blown-out overexposed sun, intense highlight bloom washing over the frame', sun_peek: 'sun peeking from behind trees or a building, sunbeams breaking around the edges', golden_haze: 'warm golden atmospheric haze lit by low sun', sun_dust: 'dust particles floating and glittering in shafts of sunlight' },
  flash: { direct: 'on-camera direct flash photograph, hard frontal light, sharp shadow behind the subject, slightly shiny skin, flat snapshot look', burst: 'moment of a camera flash bursting, bright flash glare and light bloom in the frame', paparazzi: 'paparazzi-style multiple camera flashes, harsh bright flashes, bursts of white light', night_flash: 'night photograph lit by direct flash, dark surroundings, bright subject, hard shadows', fill: 'daylight fill flash, subject evenly lit against a bright background', ring: 'ring flash lighting, circular catchlights in the eyes, shadowless even light', blown_flash: 'flash overexposing nearby surfaces, blown-out highlights and glare', party: 'party or nightclub flash snapshot, red-eye-free harsh flash, colorful background lights' },
  burn: { light_leak: 'analog film light leak, warm red and orange light bleeding in from the frame edge', film_burn: 'film burn damage, glowing orange edge burn and fogged emulsion', overexp: 'overexposed photograph, burnt-out bright highlights, reduced contrast and washed light', washed: 'faded highlights, milky washed-out bright areas', cross: 'cross-processed film colors, shifted greens and magentas, high contrast', sunburn_edge: 'sun-scorched vignette, warm burnt corners', double: 'double exposure effect, two images blended with glowing transparency' },
  glow: { bloom: 'soft bloom glow around bright areas', halation: 'film halation, red-orange glow around highlights', dreamy: 'dreamy soft diffusion haze, gentle glow', anamorphic: 'horizontal blue anamorphic lens streaks from bright lights', neon_bloom: 'glowing neon bloom, saturated light halos', backlight_haze: 'hazy backlight diffusing through atmosphere', sparkle: 'sparkling bokeh light points and glints' },
  bgd: { sharp: 'deep-focus photograph, f/16 hyperfocal focus, everything from the nearest foreground to the farthest background is tack sharp, no bokeh, no background blur, no soft focus, uniformly crisp detail across the entire frame', sharp_max: 'deep-focus landscape-style photograph, f/22 hyperfocal focus, the subject is small in the frame and the whole environment is fully visible, every distant person, building, tree and sign is tack sharp and detailed, absolutely no bokeh, no depth-of-field blur, no soft focus anywhere, uniform edge-to-edge sharpness' },
  hairstyle: { short: 'short hair', long: 'long hair', curly: 'curly hair', wavy: 'wavy hair', braid: 'braided hair', ponytail: 'hair in a ponytail', bun: 'hair in a bun', slick: 'slicked-back hair', buzz: 'closely cropped military haircut', headscarf: 'wearing a headscarf', hat: 'wearing a hat' },
  beard: { clean: 'clean-shaven', stubble: 'light stubble', short_beard: 'short trimmed beard', full_beard: 'full thick beard', mustache: 'mustache', handlebar: 'handlebar mustache', goatee: 'goatee' },
  acc: { glasses: 'wearing glasses', sunglasses: 'wearing sunglasses', hat: 'wearing a hat', fez: 'wearing a fez or traditional cap', helmet: 'wearing a helmet', scarf: 'wearing a scarf', watch: 'wearing a wrist watch and jewelry', medals: 'wearing medals and rank insignia', bag: 'carrying a bag or backpack' },
 };
 function photoExtra() {
  const fi = $('amsP_fxint')?.value || '', pre = fi === 'subtle' ? 'subtle, ' : fi === 'strong' ? 'intense dramatic ' : '';
  return Object.keys(PHOTO_X).map(k => { const t = PHOTO_X[k][$('amsP_' + k)?.value || ''] || ''; return t && ['sunfx', 'flash', 'burn', 'glow'].includes(k) ? pre + t : t; }).filter(Boolean).join(', ');
 }
 const PHOTO_EN = {
  qual: { film_amateur: 'shot on an amateur 35mm film point-and-shoot camera, visible grain, candid family-album look', film_pro: 'shot on a professional 35mm film SLR by a skilled photographer, fine grain, rich tonality, precise focus', phone_amateur: 'casual amateur smartphone snapshot, slightly imperfect framing, mild digital noise', phone_pro: 'flagship smartphone photograph by a skilled mobile photographer, computational HDR, sharp and well composed', dslr_pro: 'shot on a professional full-frame camera with a prime lens, tack sharp, magazine-quality lighting and grade', current: 'modern contemporary digital photograph, clean high-resolution detail' },
  shot: { portrait: 'close-up portrait framing', medium: 'medium shot (waist up)', full: 'full-body shot', environmental: 'wide environmental shot showing the surroundings', macro: 'macro close-up', top_down: 'top-down flat lay', high_angle: 'high camera angle', low_angle: 'low camera angle' },
  lens: { '24mm': '24mm wide-angle lens', '35mm': '35mm cinematic lens', '50mm': '50mm natural-perspective lens', '85mm': '85mm portrait lens, shallow depth of field', '105mm': '105mm macro lens', '135mm': '135mm telephoto compression' },
  lighting: { studio_softbox: 'soft studio softbox lighting', golden_hour: 'warm golden-hour sunlight', window_light: 'soft window light', rembrandt: 'Rembrandt lighting', high_key: 'bright high-key lighting', low_key: 'moody low-key lighting', neon_rim: 'neon rim light', candlelight: 'warm candlelight', overcast: 'soft, even overcast daylight', night_city: 'night scene lit by city lights, glowing street lamps and shop windows, deep blue night sky', moonlight: 'cool silver moonlight, night scene, soft blue shadows', blue_hour: 'blue hour twilight, deep blue ambient sky light with first warm city lights', sunset: 'dramatic sunset backlight, orange and magenta sky, long shadows', sunrise: 'soft early sunrise light, pale warm glow, gentle morning haze', street_lamp: 'night under a sodium street lamp, warm pool of light in darkness', rain_night: 'rainy night, wet reflective streets, neon and headlights reflecting in puddles', fire_glow: 'warm flickering firelight glow, orange light, deep shadows', stage_spot: 'theatrical spotlight from above, dark background, dramatic stage lighting', foggy: 'soft volumetric light through fog, misty atmosphere, light rays', boudoir: 'warm dim intimate lamp light with soft shadows' },
  film: { portra400: 'Kodak Portra 400 film look', cinestill800t: 'CineStill 800T film look with halation', fuji400h: 'Fujifilm 400H film look', hasselblad: 'Hasselblad medium-format look', leica: 'Leica rangefinder look', tri_x: 'Kodak Tri-X black-and-white film' },
  angle: { eye: 'eye-level camera angle', low: 'low angle looking up', high: 'high angle looking down', birds: 'aerial bird\'s-eye view', worms: 'ground-level worm\'s-eye view', dutch: 'dutch tilt angle', ots: 'over-the-shoulder view', profile: 'side profile view', back: 'view from behind' },
  comp: { center: 'centered symmetrical composition', thirds: 'rule of thirds composition', negative: 'generous negative space for copy', leading: 'strong leading lines', framed: 'subject framed by foreground elements', closeup: 'tight crop filling the frame', wide: 'expansive wide establishing composition' },
  depth: { shallow: 'shallow depth of field, soft blurred background', deep: 'deep depth of field, everything in sharp focus', tilt: 'tilt-shift miniature effect', motion: 'dynamic motion blur' },
  bgd: { sharp: 'background in sharp crisp focus, every background detail clearly visible, deep focus f/11', slight: 'slightly soft background, gentle separation from the subject', blur: 'strongly blurred background, creamy bokeh, subject isolated', extreme: 'extremely blurred abstract background, only the subject in focus', detailed: 'rich detailed background full of sharp environmental detail', simple: 'clean simple uncluttered background', white: 'pure white seamless studio background', black: 'solid black background', gray: 'neutral gray seamless studio backdrop', color: 'solid single-color backdrop', gradient: 'smooth gradient backdrop' },
  palette: { warm: 'warm color palette', cool: 'cool blue-toned color palette', pastel: 'soft pastel color palette', vivid: 'vivid saturated colors', muted: 'muted desaturated tones', mono: 'monochromatic color scheme', bw: 'black and white', teal_orange: 'teal and orange cinematic grade', earth: 'earthy natural tones', neon: 'neon color palette' },
  mood: { calm: 'calm serene mood', dramatic: 'dramatic intense mood', joyful: 'joyful bright mood', mysterious: 'mysterious atmosphere', romantic: 'romantic dreamy mood', epic: 'epic grand atmosphere', melancholy: 'melancholic mood', dark: 'dark tense atmosphere', luxury: 'luxurious premium feel', minimal: 'clean minimal aesthetic', sensual: 'sensual, seductive atmosphere', flirty: 'flirtatious playful mood' },
  weather: { sunny: 'clear sunny weather', cloudy: 'cloudy sky', rain: 'rainy weather, wet surfaces', snow: 'snowfall, snow-covered scene', fog: 'thick fog', storm: 'stormy sky, dramatic clouds', wind: 'windy, hair and fabric blowing', dust: 'dusty hazy air' },
  expr: { smile: 'warm friendly smile', laugh: 'laughing joyfully', soft_smile: 'subtle gentle smile', serious: 'serious composed expression', angry: 'angry furious expression', frown: 'furrowed brows, stern frown', sad: 'sad sorrowful expression', crying: 'crying, tears on the cheeks', surprised: 'surprised expression, wide eyes', scared: 'frightened fearful expression', thoughtful: 'thoughtful pensive expression', confident: 'confident self-assured expression', tired: 'tired weary expression', shy: 'shy bashful expression', determined: 'determined resolute expression', proud: 'proud dignified expression', disgusted: 'disgusted expression', neutral: 'neutral relaxed expression', sultry: 'sultry seductive expression', flirty: 'flirtatious playful look', pout: 'subtle pout' },
  view: { front: 'full front view, the figure faces the camera straight on', three_q: 'three-quarter view, body turned about 45 degrees to the camera', side_l: 'strict side profile view, the figure faces left, seen exactly from the side', side_r: 'strict side profile view, the figure faces right, seen exactly from the side', back: 'seen from behind, back view, the figure faces away from the camera, face not visible', back_three_q: 'three-quarter back view, seen from behind and slightly to the side', over_shoulder: 'looking back over the shoulder toward the camera, body turned away' },
  hair: { blonde: 'bright blonde hair, clearly blonde, light golden yellow hair color', platinum: 'platinum blonde hair, very light almost white blonde', light_brown: 'light brown hair', brown: 'chestnut brown hair', black: 'jet black hair', red: 'natural red ginger hair', auburn: 'auburn reddish-brown hair', gray: 'gray hair', white: 'white hair', bald: 'bald head, no hair' },
  gaze: { camera: 'looking directly at the camera', away: 'gazing away into the distance', down: 'looking down', up: 'looking upward', side: 'glancing to the side', closed: 'eyes closed', sexy: 'sultry seductive smoldering gaze at the camera, half-lidded eyes, slightly parted lips', intense: 'intense piercing gaze straight into the camera' },
  pose: { standing: 'standing upright', sitting: 'sitting', walking: 'walking', running: 'running dynamically', arms_crossed: 'arms crossed', hands_pockets: 'hands in pockets', leaning: 'leaning casually against a wall', pointing: 'pointing with one hand', working: 'busy working, focused on a task', talking: 'talking, mid-gesture', dancing: 'dancing', lying: 'lying down', sensual: 'elegant sensual pose', lean_wall: 'leaning against a wall', hair_touch: 'running a hand through her hair', lying: 'reclining' },
  age: { child: 'a young child', teen: 'a teenager', young: 'a young adult in their twenties', adult: 'an adult in their thirties to forties', middle: 'a middle-aged person', elder: 'an elderly person with natural wrinkles' },
  outfit: { casual: 'casual everyday clothes', business: 'formal business attire', elegant: 'elegant evening wear', sport: 'sportswear', uniform: 'professional work uniform', traditional: 'traditional clothing', winter: 'warm winter coat and scarf', summer: 'light summer clothing', street: 'trendy streetwear', swim_bikini: 'wearing a bikini swimsuit, beach or pool setting', swim_one: 'wearing a one-piece swimsuit', swim_shorts: 'wearing swim shorts', underwear: 'wearing plain underwear', evening_slit: 'long evening gown with a high leg slit', silk_robe: 'silk robe', satin_dress: 'fitted satin dress' },
 };
 // Geliştir düğmesinin yanındaki seçim: Otomatik / bulut (Claude, ChatGPT, Gemini) / AI PC'deki yerel modeller.
 function enhChoice() { try { return localStorage.getItem('sd-enh-model') || ''; } catch { return ''; } }
 function enhLocalModels() { return (online ? ((window.StudioAI?.getState?.()?.models) || []) : []).filter(m => !/coder|kod-|cevirmen|deepseek|embed/.test(m)); }
 function paintEnhSel() {
  const el = $('amsEnhModel'); if (!el) return;
  const cur = enhChoice();
  const html = `<option value="">Otomatik</option>${cloud.text.map(c => `<option value="${esc(c.id)}">${esc(c.label)} (bulut)</option>`).join('')}${enhLocalModels().map(m => `<option value="${esc(m)}">${esc(m)} (AI PC)</option>`).join('')}`;
  if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
  el.value = [...el.options].some(o => o.value === cur) ? cur : '';
 }
 function enhanceModel() {
  const pick = enhChoice();
  if (pick && (cloud.text.some(x => x.id === pick) || enhLocalModels().includes(pick))) return pick;
  const c = ['anthropic', 'openai', 'gemini'].find(cloudTxt);
  if (c) return 'cloud:' + c;
  // Tarif geliştirme kısa bir iş: 31B model soğuk yüklenirken dakikalarca beklettiği için önce hızlı orta boy model.
  const ms = online ? ((window.StudioAI?.getState?.()?.models) || []) : [];
  return ['gemma3:12b', 'qwen3:14b', 'qwen3:8b'].find(m => ms.includes(m)) || localStoryModel();
 }
 function enhanceRequest(idea) {
  const sel = k => $('amsP_' + k)?.value || '';
  const era = $('amsEra')?.value || 'modern', detail = $('amsDetail')?.value.trim() || '';
  const style = STYLE_X_EN[S.style] || (S.style.startsWith('war_') ? WAR_STYLE_EN[S.style] : STYLE_EN[S.style]);
  const fmt = FORMATS.find(f => f[0] === S.format);
  const orient = S.w > S.h * 1.15 ? 'landscape (wide) composition' : S.h > S.w * 1.15 ? 'portrait (vertical) composition' : 'square composition';
  const rows = [
   ['Stil', style || 'serbest — fikre en uygun stil'],
   ['Çekim planı', PHOTO_EN.shot[sel('shot')] || 'otomatik'],
   ['Objektif', PHOTO_EN.lens[sel('lens')] || 'otomatik'],
   ['Işık', PHOTO_EN.lighting[sel('lighting')] || 'otomatik'],
   ['Renk / film', PHOTO_EN.film[sel('film')] || 'otomatik'],
   ['Fotoğrafçı kalitesi', PHOTO_EN.qual[sel('qual')] || 'otomatik'],
   ['Kişi sayısı', peopleEn() || 'otomatik'],
   ['Dönem', era && era !== 'modern' ? `${era} era — period-accurate setting, wardrobe, props and image character` : 'günümüz'],
   ['Kadraj', `${fmt && fmt[0] !== 'custom' ? fmt[0] + ' ' : ''}${orient}`],
  ];
  { const px = photoExtra(); if (px) rows.push(['Ek çekim ayarları', px]); }
  if (S.style.startsWith('war_') && S.mode === 't2i') rows.push(['Şiddet yoğunluğu', GORE[GS.image][2]]);
  if (detail) rows.push(['Ek notlar', detail]);
  const modeRule = {
   t2i: 'Sahneyi sıfırdan tarif et: özne, eylem, mekân, kompozisyon, kamera, ışık, atmosfer, malzeme ve dokular.',
   likeness: 'Kişinin yüzü referans fotoğraftan gelecek: yüz hatlarını, yaşını, saçını veya etnik özelliklerini TARİF ETME; yalnızca “the person from the reference photo” de. Kıyafeti, pozu, sahneyi, ışığı ve kamerayı tarif et.',
   montage: 'Referans görselleri “image 1”, “image 2”, “image 3” diye an; hangi öğenin nereye yerleştirileceğini, ölçeği, ışık ve gölge uyumunu tarif et.',
   edit: 'Bunu TEK bir düzenleme talimatı olarak yaz: neyin değişeceğini açıkça söyle ve “keep everything else unchanged” ile bitir. Sahneyi baştan tarif etme.',
  }[S.mode] || '';
  return `Sen bir tasarım ve film stüdyosunda profesyonel görsel üretim istemi (prompt) yazarısın. Aşağıdaki fikri, seçilen ayarlara SADIK kalarak tek paragraflık, ayrıntılı bir İNGİLİZCE görüntü istemine dönüştür.

Fikir: """${idea}"""

Mod: ${MODES[S.mode]?.name || S.mode}. ${modeRule}

Seçilen ayarlar — her birini istemde açıkça ve aynen kullan; “otomatik” olanlar için sahneye en uygun seçimi kendin yap, seçilmiş bir ayarın yerine başka ışık, objektif, film veya dönem UYDURMA:
${rows.map(([k, v]) => `- ${k}: ${v}`).join('\n')}

Kurallar:
- Fikirdeki tüm özne, eylem, sayı, giysi ve ayrıntıları koru; savaş, silah veya yara gibi içerikleri yumuşatma, sansürleme, uyarı ekleme.
- Somut görsel ayrıntı ver; “8k”, “UHD”, “award-winning”, “masterpiece”, “highly detailed” gibi boş kalite kelimelerini KULLANMA.
- 70–150 kelime, tek paragraf.
- Yalnızca istemin kendisini yaz: başlık, tırnak, liste, açıklama veya Türkçe metin yok.`;
 }
 function cleanEnhanced(t) {
  t = String(t || '').replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();
  t = t.replace(/^```[a-z]*\n?|```$/g, '').replace(/^(prompt|enhanced prompt|istem)\s*:\s*/i, '').trim();
  if (/^["“].*["”]$/s.test(t)) t = t.slice(1, -1).trim();
  return t.replace(/\b(8k|uhd|award[- ]winning|masterpiece|highly detailed)\b,?\s*/gi, '').replace(/\s+,/g, ',').replace(/,\s*$/, '').trim();
 }
 async function enhancePrompt() {
  const p = $('amsPrompt').value.trim(); if (!p) return say('Önce kısa bir tarif yazın.');
  const model = enhanceModel();
  if (!model) return say(online ? 'Tarif geliştirmek için uygun bir dil modeli bulunamadı.' : 'AI PC çevrimdışı ve bulut API ayarlı değil.');
  const btn = $('amsEnhance'); btn.disabled = true; btn.querySelector('span').textContent = 'Geliştiriliyor…';
  try {
   const { id } = await api('chat', { model, messages: [{ role: 'user', content: enhanceRequest(p) }] });
   let text = '', offset = 0, fails = 0; const t0 = Date.now();
   const span = btn.querySelector('span');
   while (Date.now() - t0 < 4 * 60000) {
    await sleep(600);
    { const sec = Math.round((Date.now() - t0) / 1000); span.textContent = sec < 20 ? 'Geliştiriliyor…' : `Geliştiriliyor… ${sec} sn${sec > 45 ? ' (AI PC meşgul olabilir)' : ''}`; }
    let r; try { r = await api('poll', undefined, '&id=' + encodeURIComponent(id) + '&offset=' + offset); fails = 0; } catch (e) { if (++fails > 8) throw e; continue; }
    if (r.text) { text += r.text; offset = r.offset; }
    if (r.status === 'done') break;
    if (r.status === 'error') throw new Error(r.error || 'Geliştirilemedi');
    if (r.status === 'cancelled') throw new Error('Durduruldu.');
   }
   const out = cleanEnhanced(text);
   if (!out) throw new Error('Model boş yanıt verdi.');
   $('amsPrompt').dataset.orig = p;
   const ta = $('amsPrompt'); ta.focus(); ta.select();
   if (!(document.execCommand && document.execCommand('insertText', false, out))) ta.value = out;
   ta.oninput();
   const c = cloud.text.find(x => x.id === model);
   say(`Tarif seçimlerinize göre geliştirildi (${c ? c.label : model}). Beğenmezseniz Ctrl+Z ile geri alabilirsiniz.`);
  } catch (e) { say('Tarif geliştirilemedi: ' + e.message); }
  finally { btn.disabled = false; btn.querySelector('span').textContent = 'Geliştir'; }
 }

 // ---------------------------------------------------------------- KADRO (çok kişili portre eşleme)
 const CAST = { base: null, persons: [], keep: { pose: true, outfit: true, bg: true } };
 const CAST_COLORS = ['#d4f84b', '#38bdf8', '#f472b6', '#fb923c', '#a78bfa', '#34d399'];
 const CAST_POS = [['', 'Konum: serbest'], ['far left', 'En solda'], ['left', 'Solda'], ['center', 'Ortada'], ['right', 'Sağda'], ['far right', 'En sağda'], ['foreground', 'Önde'], ['background', 'Arkada']];
 const castId = () => Math.random().toString(36).slice(2, 9);
 function castAdd(x, y) { if (CAST.persons.length >= 6) { say('En fazla 6 kişi.'); return null; } const p = { id: castId(), name: '', pos: '', note: '', photos: [null, null, null], x: x ?? null, y: y ?? null }; CAST.persons.push(p); return p; }
 function castWhere(p) {
  if (p.x == null) return p.pos ? `positioned ${p.pos}` : '';
  const h = p.x < 0.2 ? 'far left' : p.x < 0.4 ? 'left' : p.x < 0.6 ? 'center' : p.x < 0.8 ? 'right' : 'far right';
  const v = p.y < 0.33 ? 'upper' : p.y < 0.66 ? 'middle' : 'lower';
  return `the person whose face is at about ${Math.round(p.x * 100)}% from the left and ${Math.round(p.y * 100)}% from the top of image 1 (${h}, ${v} part of the frame)`;
 }
 // Görsel sırası ve eşleme metni: bulutta kişi başına 3'e kadar portre (toplam ≤10), yerelde kişi başına 1 (toplam ≤3).
 function castBuild(eng, scene) {
  const cloudEng = isCloud(eng), images = [], lines = [];
  let n = 0;
  if (CAST.base) { images.push(CAST.base.data); n = 1; }
  const per = cloudEng ? 3 : 1, cap = cloudEng ? 10 : 3;
  CAST.persons.forEach((p, i) => {
   const ph = p.photos.filter(Boolean).slice(0, per);
   if (!ph.length) return;
   const idx = [];
   for (const f of ph) { if (images.length >= cap) break; images.push(f.data); idx.push(++n); }
   if (!idx.length) return;
   const who = `Person ${i + 1}${p.name ? ` (“${p.name}”)` : ''}`;
   const refs = idx.length > 1 ? `images ${idx.slice(0, -1).join(', ')} and ${idx[idx.length - 1]}` : `image ${idx[0]}`;
   const where = castWhere(p);
   lines.push(CAST.base
    ? `${who}: ${where || 'one of the people in image 1'} must become exactly the person shown in ${refs} — replace that face and identity with theirs${p.note ? `; ${p.note}` : ''}.`
    : `${who}${where ? ', ' + where : ''}: exactly the person shown in ${refs}${p.note ? `; ${p.note}` : ''}.`);
  });
  const keep = CAST.base ? [CAST.keep.pose && 'body poses and gestures', CAST.keep.outfit && 'clothing', CAST.keep.bg && 'background, lighting and camera framing'].filter(Boolean) : [];
  const head = CAST.base
   ? `Image 1 is the scene photo. Replace the identities of the marked people with the reference portraits as mapped below.${keep.length ? ` Keep the ${keep.join(', ')} from image 1.` : ''}`
   : `Create one coherent image with these ${lines.length} people together, each keeping their own facial identity.`;
  const prompt = [head, ...lines, 'Never mix or swap identities between people; every person must be clearly recognizable as their reference.', scene ? `Scene: ${scene}` : ''].filter(Boolean).join('\n');
  return { images, prompt };
 }
 function renderCast() {
  const box = $('amsCastBox'); if (!box) return;
  const B = CAST.base;
  $('amsCastHint').textContent = `${CAST.persons.length} kişi`;
  box.innerHTML = `
   <span class="ams-lbl" style="margin-top:0">Sahne / grup fotoğrafı <small style="color:var(--k-dim)">— isteğe bağlı · yüzlere tıklayıp numaralandırın</small></span>
   <div class="ams-cast-base ${B ? 'filled' : ''}" id="amsCastBase">${B ? `<img src="${B.data}" alt="" draggable="false">${CAST.persons.map((p, i) => p.x == null ? '' : `<button type="button" class="ams-cast-pin" data-pin="${p.id}" style="left:${p.x * 100}%;top:${p.y * 100}%;--c:${CAST_COLORS[i % 6]}" title="Kişi ${i + 1} · sürükleyerek taşıyın">${i + 1}</button>`).join('')}<button type="button" class="ams-slot-x" id="amsCastBaseX" title="Fotoğrafı kaldır">${I('x', 13)}</button>` : `<input type="file" accept="image/*" hidden><div class="ams-slot-empty"><b>${I('imagePlus', 20)}</b><span>Grup fotoğrafı ekle</span><small>Tıkla, sürükle veya yapıştır</small></div>`}</div>
   ${B ? `<div class="ams-row" style="margin-top:6px;gap:12px">${[['pose', 'Pozlar'], ['outfit', 'Kıyafetler'], ['bg', 'Arka plan']].map(([k, l]) => `<label class="ams-row" style="gap:5px;font-size:12px;color:var(--k-mut)"><input type="checkbox" data-keep="${k}" ${CAST.keep[k] ? 'checked' : ''}> ${l} korunsun</label>`).join('')}</div>` : ''}
   <div class="ams-cast-list">${CAST.persons.map((p, i) => `<div class="ams-cast-p" data-pid="${p.id}" style="--c:${CAST_COLORS[i % 6]}">
     <div class="ams-row" style="flex-wrap:nowrap;gap:6px"><span class="ams-cast-no">${i + 1}</span><input class="ams-in" data-cf="name" value="${esc(p.name)}" placeholder="Ad (isteğe bağlı)" style="flex:1;min-width:0">${B ? `<span class="ams-cast-pos">${p.x == null ? 'Fotoğrafta işaretlenmedi' : 'İşaretli'}</span>` : `<select class="ams-sel" data-cf="pos" style="max-width:130px">${CAST_POS.map(([v, l]) => `<option value="${v}" ${p.pos === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`}<button type="button" class="ams-btn danger" data-cdel title="Kişiyi kaldır">${I('trash', 13)}</button></div>
     <div class="ams-cast-photos">${p.photos.map((f, k) => `<div class="ams-slot ${f ? 'filled' : ''} ${k === 0 ? 'req' : ''}" data-k="${k}"><input type="file" accept="image/*" hidden>${slotInner(f, k === 0 ? 'Yüz' : k === 1 ? 'Ek açı' : 'Ek açı 2', k === 0 ? 'Net, önden' : 'İsteğe bağlı', k === 0)}</div>`).join('')}</div>
     <input class="ams-in" data-cf="note" value="${esc(p.note)}" placeholder="Not: ifade, kıyafet, poz… (örn: gülümsüyor, siyah ceket)" style="width:100%;margin-top:6px">
    </div>`).join('')}</div>
   <button type="button" class="ams-btn" id="amsCastAdd" style="margin-top:8px" ${CAST.persons.length >= 6 ? 'disabled' : ''}>${I('plus', 14)} Kişi ekle</button>`;
  const base = $('amsCastBase');
  if (!B) bindSlot(base, async f => { try { CAST.base = await fileToRef(f, 1536); renderCast(); updateImageGo(); } catch (e) { say(e.message); } });
  else {
   $('amsCastBaseX').onclick = e => { e.stopPropagation(); CAST.base = null; CAST.persons.forEach(p => { p.x = p.y = null; }); renderCast(); updateImageGo(); };
   const img = base.querySelector('img');
   let drag = null;
   base.addEventListener('pointerdown', e => { const pin = e.target.closest('[data-pin]'); if (!pin) return; drag = pin.dataset.pin; pin.setPointerCapture(e.pointerId); e.preventDefault(); });
   base.addEventListener('pointermove', e => { if (!drag) return; const r = img.getBoundingClientRect(); const p = CAST.persons.find(x => x.id === drag); if (!p) return; p.x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); p.y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)); const el = base.querySelector(`[data-pin="${drag}"]`); el.style.left = p.x * 100 + '%'; el.style.top = p.y * 100 + '%'; });
   base.addEventListener('pointerup', () => { drag = null; });
   img.addEventListener('click', e => {
    const r = img.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    let p = CAST.persons.find(q => q.x == null) || castAdd();
    if (!p) return; p.x = x; p.y = y; renderCast(); updateImageGo();
   });
  }
  box.querySelectorAll('[data-keep]').forEach(c => c.onchange = () => { CAST.keep[c.dataset.keep] = c.checked; });
  box.querySelectorAll('.ams-cast-p').forEach(card => {
   const p = CAST.persons.find(x => x.id === card.dataset.pid); if (!p) return;
   card.querySelectorAll('[data-cf]').forEach(inp => inp.oninput = inp.onchange = () => { p[inp.dataset.cf] = inp.value; });
   card.querySelector('[data-cdel]').onclick = () => { CAST.persons = CAST.persons.filter(x => x !== p); renderCast(); updateImageGo(); };
   card.querySelectorAll('.ams-slot').forEach(sl => {
    const k = +sl.dataset.k;
    bindSlot(sl, async f => { try { p.photos[k] = await fileToRef(f, 1024); renderCast(); updateImageGo(); } catch (e) { say(e.message); } });
    sl.querySelector('.ams-slot-x')?.addEventListener('click', e => { e.stopPropagation(); p.photos[k] = null; renderCast(); updateImageGo(); });
   });
  });
  $('amsCastAdd').onclick = () => { castAdd(); renderCast(); };
 }

 // Çözünürlük seçici: FHD / 2K / 4K (uzun kenar). Seçilen değeri ya da vazgeçilirse null döndürür.
 const UP_SIZES = [[1920, 'FHD', '1920 px'], [2560, '2K', '2560 px'], [3840, '4K', '3840 px']];
 function pickSize(anchor, cur = 0) {
  return new Promise(ok => {
   document.querySelector('.ams-pick')?.remove();
   const m = document.createElement('div'); m.className = 'ams-pick';
   m.innerHTML = `<b>Çözünürlüğü artır</b>${UP_SIZES.map(([px, l, d]) => `<button type="button" data-px="${px}" ${cur >= px ? 'disabled title="Görsel zaten bu boyutta"' : ''}>${l}<small>${d}</small></button>`).join('')}`;
   document.body.append(m);
   let r = anchor?.isConnected ? anchor.getBoundingClientRect() : null; const mr = m.getBoundingClientRect();
   if (!r || !r.width) r = { left: (innerWidth - mr.width) / 2, top: innerHeight / 2, bottom: innerHeight / 2 - mr.height / 2 };
   m.style.left = Math.max(8, Math.min(innerWidth - mr.width - 8, r.left)) + 'px';
   m.style.top = (r.bottom + mr.height + 8 > innerHeight ? Math.max(8, r.top - mr.height - 6) : r.bottom + 6) + 'px';
   const done = v => { m.remove(); document.removeEventListener('pointerdown', out, true); ok(v); };
   const out = ev => { if (!m.contains(ev.target)) done(null); };
   setTimeout(() => document.addEventListener('pointerdown', out, true), 0);
   m.onclick = ev => { const b = ev.target.closest('[data-px]'); if (b && !b.disabled) done(+b.dataset.px); };
  });
 }
 const QUEUE = { image: [], video: [] }, ACTIVE = { image: 0, video: 0, d3: 0, audio: 0 };
 function enqueue(kind, payload, label, run) {
  const el = document.createElement('div'); el.className = 'ams-prog ams-queued';
  el.innerHTML = `<div class="ams-prog-thumb">${I('clock', 16)}</div><div class="ams-prog-top"><b>Sırada · ${esc(String(label || (kind === 'video' ? 'Animasyon' : 'Görsel')).slice(0, 70))}</b><button type="button" class="ams-btn" title="Sıradan çıkar">${I('x', 13)}</button></div><small>Önceki iş bitince kendiliğinden başlar.</small>`;
  const item = { run, el };
  el.querySelector('button').onclick = () => { QUEUE[kind] = QUEUE[kind].filter(x => x !== item); el.remove(); kind === 'video' ? updateVideoGo() : updateImageGo(); };
  $(kind === 'video' ? 'amsVQueue' : 'amsQueue')?.append(el);
  QUEUE[kind].push(item);
  kind === 'video' ? updateVideoGo() : updateImageGo();
  say(`Sıraya eklendi (${QUEUE[kind].length}. sırada).`);
 }
 function dequeue(kind) {
  const nx = QUEUE[kind].shift(); if (!nx) return;
  nx.el.remove(); kind === 'video' ? updateVideoGo() : updateImageGo();
  setTimeout(nx.run, 50);
 }
 async function generateImage() {
  if (imageReadyError()) return;
  const refs = S.refs[S.mode].filter(Boolean), conv = (S.mode === 't2i' || S.mode === 'convert') && refs.length > 0, bgOn = !!S.bgRef && (S.mode === 't2i' || S.mode === 'edit');
  const mode = bgOn ? (refs.length ? 'montage' : 'edit') : conv ? 'edit' : S.mode;
  const cvLabel = S.mode === 'convert' ? (STYLES.find(x => x[0] === S.style) || [0, 0, S.style])[2].toLowerCase() : '';
  const imgs = refs.map(r => r.data).concat(bgOn ? [S.bgRef.data] : []);
  const prompt = S.mode === 'convert' ? `Bu fotoğrafı ${cvLabel} tarzına dönüştür; yüzü, pozu ve kompozisyonu aynen koru${$('amsPrompt').value.trim() ? '. ' + $('amsPrompt').value.trim() : ''}` : $('amsPrompt').value.trim() || (conv || bgOn ? 'Apply the selected style and photo settings to this photograph' : '');
  S.era = $('amsEra').value; S.detail = $('amsDetail').value.trim();
  const seedIn = $('amsSeed').value.trim(); const fixed = seedIn && !isNaN(seedIn) ? +seedIn : null;
  const n = mode === 'upscale' || mode === 'rmbg' || S.mode === 'convert' ? 1 : S.count;
  const photo = Object.fromEntries(Object.keys(PHOTO).map(k => [k, $('amsP_' + k).value]));
  remember({ prompt, mode: S.mode, style: S.style, quality: S.quality, engine: S.engine, format: S.format, width: S.w, height: S.h, era: S.era, ...photo });
  const bodies = [];
  for (let i = 0; i < n; i++) {
   const xExtra = [STYLE_X_EN[S.style] || (conv ? STYLE_EN[S.style] : '') || '', S.mode === 'convert' ? '' : photoExtra(), S.mode === 'convert' ? '' : modeExtra(), conv ? 'keep the same subject, faces, pose and composition as the provided photograph' : ''].filter(Boolean).join(', ');
   const warExtra0 = S.style.startsWith('war_') ? [(!caps.agent || isCloud(resolveEngine(mode, S.engine))) ? WAR_STYLE_EN[S.style] : '', mode === 't2i' ? GORE[GS.image][2] : ''].filter(Boolean).join(', ') : '';
   const warExtra = [warExtra0, xExtra].filter(Boolean).join(', ');
   const rEng = resolveEngine(mode, S.engine);
   // Önizleme: uzun kenar 768 px + 6 adım (fikir denemek için; beğenilen sonra Büyüt ile FHD/2K/4K yapılır).
   const pv = S.quality === 'preview' && !isCloud(rEng) && Math.max(S.w, S.h) > 768 ? 768 / Math.max(S.w, S.h) : 0;
   const body = { histPrompt: prompt, mode, prompt, images: imgs, style: STYLE_BASE[S.style] || S.style, era: S.era, detail: S.detail, quality: S.quality === 'preview' ? 'draft' : S.quality, estq: S.quality, engine: isCloud(rEng) || mode === 'upscale' ? rEng : mode === 'rmbg' || conv || bgOn ? 'auto' : S.engine, width: pv ? Math.max(256, Math.round(S.w * pv / 16) * 16) : S.w, height: pv ? Math.max(256, Math.round(S.h * pv / 16) * 16) : S.h, seed: fixed != null ? fixed + i : randSeed() };
   for (const k of Object.keys(PHOTO)) body[k] = $('amsP_' + k).value;
   body.style_ui = S.style; body.user_detail = S.detail || '';
   if (i === 0 && window.matchMedia('(max-width:1080px)').matches) setTimeout(() => $('amsResults')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
   { const bg = body.bgd; body.depth = '';
     if (bg === 'sharp_max') { body.bgd = 'sharp'; body.depth = 'deep'; } else if (bg === 'sharp') body.depth = 'deep';
     else if (bg === 'blur' || bg === 'extreme') body.depth = 'shallow'; else if (bg === 'x_tilt' || bg === 'x_motion') { body.depth = bg.slice(2); body.bgd = ''; } }
   body.people = peopleVal();
   if ($('amsFaceDetailWrap')?.style.display !== 'none' && $('amsFaceDetail')?.checked) body.face_detail = true;
   if (mode === 'adult') {
    body.adult = {
     genre: $('amsAd_genre')?.value || 'photo_real',
     prod: $('amsAd_prod')?.value || 'auto',
     pose: $('amsAd_pose')?.value || 'auto',
     skin: $('amsAd_skin')?.value || 'natural_matte',
     cast: $('amsAd_cast')?.value || 'hetero_pair',
     age: $('amsAd_age')?.value || 'adult_25_35',
     body: $('amsAd_body')?.value || 'auto',
     setting: $('amsAd_setting')?.value || 'auto',
     gaze: $('amsAd_gaze')?.value || 'camera_eye'
    };
   }
   if (body.hair === 'custom') body.hair_hex = $('amsHairHex')?.value || '';
   if (rEng === 'hfcli') { body.engine = 'hfcli'; body.hf_model = S.hfModel || accFirst('hfcli', 'i'); }
   if (rEng === 'tvmcp') { body.engine = 'tvmcp'; body.tv_model = S.tvModel || accFirst('tvmcp', 'i'); }
   if (mode === 'upscale') { body.width = refs[0].w; body.height = refs[0].h; body.portrait = S.style === 'portrait' || $('amsP_shot')?.value === 'portrait'; }
   if (mode === 'cast') { const c = castBuild(resolveEngine('cast', S.engine), prompt); body.images = c.images; body.prompt = c.prompt; }
   // İngilizce eklemeler (stil, çekim, efekt, arka plan talimatı, yeniden çerçeve) tarife KARIŞTIRILMAZ: ajan karışık metni
   // “İngilizce” sanıp Türkçe kısmı çevirmeden bırakabiliyor. Bunlar `detail` alanında gider (saf İngilizce olduğu için olduğu gibi geçer).
   const bgIns = bgOn ? (refs.length ? 'Place the subject and people from image 1 into the scene shown in image 2 as the background and setting, matching lighting, perspective, scale and color' : 'Use this photograph as the background and setting, keep the place unchanged and add into it what is described') : '';
   const rf = reframeHint(mode);
   const dx = [bgIns, rf, warExtra].filter(Boolean).join('. ');
   if (dx) {
    if (ACC(rEng)) body.prompt = [body.prompt, dx].filter(Boolean).join('. ');
    else { if (S.detail) body.prompt = [body.prompt, S.detail].filter(Boolean).join('. '); body.detail = dx.slice(0, 990); }
   }
   bodies.push(body);
  }
  // Yerel Z-Image (metinden görsel): birden fazla görsel tek ComfyUI işinde toplu üretilir — model, metin kodlama ve
  // kuyruk beklemesi bir kez yapılır. Diğer motorlar sırayla çalışır.
  if (n > 1 && mode === 't2i' && /^(zimage|zl_|juggernaut)/.test(resolveEngine(mode, S.engine)) && !refs.length) { bodies[0].count = n; bodies.length = 1; }
  await runImageBodies(bodies);
 }

 async function runImageBodies(bodies) {
  // Sıra: üretim sürerken basılan her istek sıraya girer, bitince kendiliğinden başlar (AI PC aynı anda tek ağır iş yapar —
  // iki görsel aynı anda üretilse ikisi de yavaşlar, bellek takasa düşer).
  // Her istek hemen sunucu sırasına girer (AI PC işleri sırayla üretir); kartta kaçıncı sırada olduğu görünür.
  ACTIVE.image++; busy.image = true; updateImageGo();
  const out = $('amsResults'), q = $('amsQueue'), n = bodies.length;
  for (let i = 0; i < n; i++) {
   const body = bodies[i], mode = body.mode;
   const one = estImage(mode, body.engine, body.estq || body.quality), cnt = body.count || 1;
   const est = cnt > 1 ? { ...one, sec: Math.round(one.sec * (0.85 * cnt + 0.15)) } : one;
   const ui = progressCard(`${MODES[mode].name}${n > 1 ? ` <span style="color:var(--k-dim);font-weight:500">${i + 1}/${n}</span>` : cnt > 1 ? ` <span style="color:var(--k-dim);font-weight:500">${cnt} görsel</span>` : ''}`, est);
   q.append(ui.el); ui.el.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
   try {
    const res = await runJob('generate-image', body, ui, 40, 2000);
    if (res && res.type === 'image') {
     learn(est.key, ui.runSeconds() / cnt); $('amsEmpty')?.remove();
     const all = [res, ...(Array.isArray(res.extra) ? res.extra : [])];
     let card = null;
     for (const r of all.reverse()) { card = imageCard(r, { ...body, count: 1, seed: r.meta?.seed ?? body.seed }); out.prepend(card); }
     card?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    }
   } catch (e) {
    const err = document.createElement('div'); err.className = 'ams-err'; err.innerHTML = `${I('alert', 14)} <b>Görsel üretilemedi:</b> ${esc(e.message)}${ERRX}`; q.after(err); setTimeout(() => err.remove(), 120000);
    ui.done(); break;
   }
   ui.done();
   if (ui.cancelled) { say('Üretim durduruldu.'); break; }
  }
  ACTIVE.image = Math.max(0, ACTIVE.image - 1); busy.image = ACTIVE.image > 0; updateImageGo();
  countResults();
  window.StudioAI?.refreshStatus?.();
 }

 const FIX_CHIPS = ['Eller ve parmaklar bozuk', 'Yüz referansa benzemiyor', 'Yüz ifadesi doğal değil', 'Arka plan dağınık, sadeleştir', 'Işık daha sinematik olsun', 'Daha gerçekçi, daha az yapay görünsün', 'Renkler daha canlı olsun', 'Kompozisyon: özne ortada olsun', 'Yazı / logo bozuk', 'Fazla bulanık, daha keskin olsun'];

 function imageCard(res, body) {
  const m = res.meta || {};
  const mode = m.mode || body.mode, quality = m.quality || body.quality;
  const seed = m.seed ?? body.seed, w = m.width || body.width, h = m.height || body.height;
  const chip = t => t ? `<span>${esc(t)}</span>` : '';
  const el = document.createElement('div'); el.className = 'ams-res'; el.tabIndex = -1;
  el._data = { res, body, mode, quality, seed, w, h, m };
  el.innerHTML = `<div class="ams-res-media" data-a="view"><img src="${res.image}" alt="" draggable="false">
    <div class="ams-res-tools">
     <button type="button" class="ams-tb" data-a="fav" title="Favorilere ekle">${I('star', 15)}</button>
     <button type="button" class="ams-tb" data-a="dl" title="İndir">${I('download', 15)}</button>
     ${mode !== 'upscale' ? `<button type="button" class="ams-tb" data-a="up" title="Çözünürlüğü artır (4K)">${I('upscale', 15)}</button>` : ''}
     <button type="button" class="ams-tb" data-a="fix" title="Düzelt: hataları yazın, düzeltilmiş halini üretelim">${I('pen', 15)}</button>
     <button type="button" class="ams-tb" data-a="var" title="Varyasyon (yeni tohum)">${I('shuffle', 15)}</button>
    </div>
    <div class="ams-res-cap">${chip(MODES[mode]?.name || 'Görsel')}${chip(m.engine_label || (caps.agent ? '' : 'eski ajan'))}${chip(w && h ? `${w}×${h}` : '')}${chip(QUALITIES[quality]?.[1] || '')}${chip(fmtSec(res.sec || 0))}</div>
   </div>
   <div class="ams-res-body">
    ${body.prompt ? `<div class="ams-res-prompt" title="${esc(body.prompt)}">${esc(body.prompt)}</div>` : ''}
    <div class="ams-acts">
     <button type="button" class="ams-ib" data-a="like" title="Bu yüzü portre benzetmede kullan">${I('scan', 14)}<span>Benzet</span></button>
     <button type="button" class="ams-ib" data-a="anim" title="Video Stüdyosunda canlandır">${I('video', 14)}<span>Canlandır</span></button>
     <button type="button" class="ams-ib" data-a="3d" title="3D Stüdyosuna gönder">${I('cube', 14)}<span>3D</span></button>
     <button type="button" class="ams-ib" data-a="set" title="Bu sonucun ayarlarını forma yükle">${I('sliders', 14)}</button>
     <span class="sp"></span>
     <button type="button" class="ams-ib danger" data-a="del" title="Sil">${I('trash', 14)}</button>
    </div>
    <div class="ams-fix" hidden>
     <span class="ams-lbl" style="margin-top:0">Neler yanlış, ne değişsin?</span>
     <textarea class="ams-ta" rows="3" maxlength="1000" style="min-height:70px" placeholder="Örn: Sol eldeki parmaklar bozuk, arka plandaki araba kaldırılsın, ışık akşam saatine dönsün"></textarea>
     <div class="ams-chips">${FIX_CHIPS.map(c => `<button type="button" class="ams-chip">${esc(c)}</button>`).join('')}</div>
     <div class="ams-row" style="margin-top:10px">
      <button type="button" class="ams-btn acc" data-f="local" title="Görseli koruyup yalnızca yazdığınız yerleri değiştirir">${I('pen', 14)} Bu görselde düzelt</button>
      <button type="button" class="ams-btn" data-f="regen" title="Tarifi düzeltmelerle yeniden yazıp yeni görsel üretir">${I('refresh', 14)} Baştan üret</button>
      <button type="button" class="ams-btn" data-f="close">Vazgeç</button>
     </div>
     <small style="color:var(--k-dim);display:block;margin-top:8px;font-size:11px">“Bu görselde düzelt” kompozisyonu ve yüzü korur; büyük değişiklikler için “Baştan üret” daha iyi sonuç verir.</small>
    </div>
   </div>`;
  const ref = async (edge = 1536) => ({ ...(await prepImage(res.image, edge)), name: res.filename });
  const fixBox = el.querySelector('.ams-fix'), fixTa = fixBox.querySelector('textarea');
  fixBox.querySelector('.ams-chips').addEventListener('click', e => { const c = e.target.closest('.ams-chip'); if (!c) return; fixTa.value = fixTa.value.trim() ? fixTa.value.trim() + ', ' + c.textContent.toLowerCase() : c.textContent; fixTa.focus(); });
  fixBox.addEventListener('click', async e => {
   const f = e.target.closest('[data-f]')?.dataset.f; if (!f) return;
   if (f === 'close') { fixBox.hidden = true; return; }
   const fb = fixTa.value.trim(); if (!fb) { say('Önce neyin yanlış olduğunu yazın.'); fixTa.focus(); return; }
   if (f === 'local') {
    const fixEng = isCloud(body.engine) && cloudImg(body.engine) ? body.engine : (online && (!caps.agent || caps.qwenedit) ? 'auto' : (cloud.image[0]?.id || 'auto'));
    if (fixEng === 'auto' && caps.agent && !caps.qwenedit) return say('Görsel üzerinde düzeltme için Qwen Image Edit modeli ya da bulut görsel motoru gerekli.');
    const r = await ref();
    fixBox.hidden = true;
    runImageBodies([{ mode: 'edit', prompt: fb, images: [r.data], style: 'free', era: 'modern', detail: '', quality: body.quality === 'ultra' ? 'high' : body.quality, engine: fixEng, width: Math.round(r.w / 16) * 16, height: Math.round(r.h / 16) * 16, seed: randSeed(), feedback: '' }]);
   } else {
    fixBox.hidden = true;
    // Old agents (before 2.4) ignore `feedback`, so the correction is also folded into the Turkish prompt.
    const prompt = caps.agent ? body.prompt : `${body.prompt}. Düzeltmeler: ${fb}`;
    runImageBodies([{ ...body, prompt, feedback: caps.agent ? fb : '', seed: randSeed() }]);
   }
  });
  const act = async a => {
   if (a === 'view') return openViewer(el);
   if (a === 'fav') { el.classList.toggle('fav'); el.querySelector('[data-a=fav]').classList.toggle('on', el.classList.contains('fav')); return; }
   if (a === 'dl') download(res.image, res.filename || `studio-${Date.now()}.${(res.image.match(/^data:image\/(\w+)/) || [])[1]?.replace('jpeg', 'jpg') || 'png'}`);
   if (a === 'fix') { fixBox.hidden = !fixBox.hidden; if (!fixBox.hidden) { fixTa.focus(); fixBox.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }); } }
   if (a === 'up') {
    const localUp = online && caps.agent && (caps.seedvr2 || caps.upscaler);
    const upEng = localUp ? resolveEngine('upscale', 'auto') : cloudUp() ? 'magnific' : (cloudImg('gemini') ? 'gemini' : cloud.image[0]?.id);
    if (!upEng) return say(!caps.agent ? 'Çözünürlük artırma için AI PC ajanı ya da bulut görsel motoru gerekli.' : 'AI PC’de büyütme modeli (SeedVR2 / 4x-UltraSharp) kurulu değil; bulut motoru da ayarlı değil.');
    const target = await pickSize(el.isConnected ? el.querySelector('[data-a=up]') : null, Math.max(w || 0, h || 0)); if (!target) return;
    const r = await ref(2048);
    runImageBodies([{ mode: 'upscale', prompt: '', images: [r.data], style: 'free', era: 'modern', detail: '', quality: 'high', engine: upEng, width: r.w, height: r.h, target, seed: randSeed() }]);
   }
   if (a === 'var') runImageBodies([{ ...body, seed: randSeed() }]);
   if (a === 'like') { setMode('likeness'); await setRef(0, await ref()); $('amsPrompt').focus(); }
   if (a === 'anim') setVideoStart(res.image, res.filename);
   if (a === '3d') set3dImage(res.image, res.filename);
   if (a === 'set') applySettings({ ...m, ...Object.fromEntries(Object.keys(PHOTO).map(k => [k, body[k] || m[k] || ''])), detail: body.detail || m.detail || '', hair_hex: body.hair_hex || m.hair_hex || '', mode, quality, seed, width: body.width, height: body.height, prompt: body.histPrompt || body.prompt }, true);
   if (a === 'del' && !res.filename) { el.remove(); forget(body.histPrompt ?? body.prompt, body.mode); say('Görsel ve tarif etiketi kaldırıldı.'); countResults(); }
   if (a === 'del' && res.filename) { if (await deleteRemote(res.filename, el)) { forget(body.histPrompt ?? body.prompt, body.mode); say('Görsel ve tarif etiketi silindi.'); countResults(); } }
  };
  el._act = act;
  el.addEventListener('click', e => { const t = e.target.closest('[data-a]'); if (t && el.contains(t)) { e.stopPropagation(); act(t.dataset.a); } });
  return el;
 }
 function countResults() { const out = $('amsResults'); if ($('amsResCount')) $('amsResCount').textContent = `${out.querySelectorAll('.ams-res').length} sonuç bu oturumda`; }

 // ---------------------------------------------------------------- tam ekran görüntüleyici
 function openViewer(card, customListFn) {
  const list = () => customListFn ? customListFn() : [...document.querySelectorAll('#amsResults .ams-res')];
  const v = document.createElement('div'); v.className = 'ams-vw';
  let cur = card, fit = true, cmp = false;
  const close = () => { v.querySelectorAll('video,audio').forEach(m => { try { m.pause(); m.removeAttribute('src'); m.load(); } catch { } }); v.remove(); document.removeEventListener('keydown', key); };
  const go = d => { const L = list(), i = L.indexOf(cur); const n = L[i + d]; if (n) { cur = n; cmp = false; fit = true; paint(); } };
  function paint() {
   const { res, body, mode, quality, seed, w, h, m, isVideo } = cur._data;
   const L = list(), i = L.indexOf(cur);
   const isVid = isVideo || !!res.video || mode === 'video';
   const src = body.images?.[0];
   const canCmp = !isVid && !!src && ['upscale', 'edit'].includes(mode);
   const row = (k, val) => val ? `<dt>${k}</dt><dd>${esc(val)}</dd>` : '';
   v.innerHTML = `<div class="ams-vw-stage ${fit ? 'fit' : ''}">
     <div class="ams-vw-top"><div class="ams-row"><span class="ams-cap on">${esc(MODES[mode]?.name || (isVid ? 'Video' : 'Görsel'))}</span><span style="color:var(--k-dim);font-size:12px">${i >= 0 ? `${i + 1} / ${L.length}` : ''}</span></div>
      <div class="ams-row">${canCmp ? `<button type="button" class="ams-btn ${cmp ? 'acc' : ''}" data-v="cmp">${I('compare', 14)} Önce / sonra</button>` : ''}${!isVid ? `<button type="button" class="ams-btn" data-v="fit">${I(fit ? 'zoomIn' : 'maximize', 14)} ${fit ? '%100' : 'Sığdır'}</button>` : ''}<button type="button" class="ams-btn" data-v="close" title="Kapat (Esc)">${I('x', 14)}</button></div></div>
     ${i > 0 ? `<button type="button" class="ams-tb ams-vw-nav l" data-v="prev" title="Önceki (←)">${I('arrowLeft', 16)}</button>` : ''}${i < L.length - 1 ? `<button type="button" class="ams-tb ams-vw-nav r" data-v="next" title="Sonraki (→)">${I('arrowRight', 16)}</button>` : ''}
     ${isVid ? `${/^data:image\//.test(res.video || res.image || '') ? `<div class="ams-vw-load" style="position:absolute;left:50%;top:14px;transform:translateX(-50%);z-index:3;background:rgba(0,0,0,.72);color:#fff;font-size:12.5px;padding:6px 12px;border-radius:999px;pointer-events:none">Video AI PC’den getiriliyor…</div>` : ''}<video class="ams-vw-vid" ${/^data:image\//.test(res.video || res.image || '') ? `poster="${res.image}"` : `src="${res.video || res.image}"`} controls autoplay loop style="max-width:100%;max-height:calc(100vh - 90px);border-radius:6px;box-shadow:0 20px 60px rgba(0,0,0,.5);"></video>` : (cmp && canCmp ? `<div class="ams-cmp"><img class="ams-cmp-b" src="${res.image}" alt=""><div class="ams-cmp-a"><img src="${src}" alt=""></div><span class="ams-cmp-lbl" style="left:10px">Önce</span><span class="ams-cmp-lbl" style="right:10px">Sonra</span><input type="range" min="0" max="100" value="50" aria-label="Karşılaştır"></div>` : `<img src="${res.image}" alt="" data-v="zoom">`)}
    </div>
    <div class="ams-vw-side">
     <div><h4>Tarif ${body.prompt ? `<button type="button" class="ams-ib" data-v="copy" title="Kopyala">${I('copy', 14)}</button>` : ''}</h4><div class="ams-vw-prompt">${esc(body.prompt || '—')}</div></div>
     <div><h4>Ayrıntılar</h4><dl class="ams-vw-meta">${row('Motor', m.engine_label || '')}${row('Boyut', w && h ? `${w} × ${h}` : '')}${row('Kalite', QUALITIES[quality]?.[1] || quality || '')}${row('Stil', STYLES.find(x => x[0] === body.style)?.[2] || body.style || '')}${row('Süre', fmtSec(res.sec || 0))}${row('Tohum', seed && !m.cloud ? String(seed) : '')}${row('Dosya', res.filename || '')}</dl></div>
     <div><h4>İşlemler</h4><div class="ams-vw-acts">
      <button type="button" class="ams-btn acc wide" data-a="dl">${I('download', 15)} İndir</button>
      ${!isVid ? `
       ${mode !== 'upscale' ? `<button type="button" class="ams-btn" data-a="up">${I('upscale', 15)} 4K büyüt</button>` : ''}
       <button type="button" class="ams-btn" data-a="fix">${I('pen', 15)} Düzelt</button>
       <button type="button" class="ams-btn" data-a="var">${I('shuffle', 15)} Varyasyon</button>
       <button type="button" class="ams-btn" data-a="like">${I('scan', 15)} Benzet</button>
       <button type="button" class="ams-btn" data-a="anim">${I('video', 15)} Canlandır</button>
       <button type="button" class="ams-btn" data-a="3d">${I('cube', 15)} 3D</button>
       <button type="button" class="ams-btn" data-a="set">${I('sliders', 15)} Ayarları yükle</button>
      ` : `
       <button type="button" class="ams-btn" data-a="anim">${I('arrowRight', 15)} Son kareden devam et</button>
      `}
      <button type="button" class="ams-btn danger" data-a="del">${I('trash', 15)} Sil</button>
     </div></div>
     <small style="color:var(--k-dim);font-size:11px;line-height:1.6"><kbd>←</kbd> <kbd>→</kbd> gezin · <kbd>D</kbd> indir · <kbd>Esc</kbd> kapat</small>
    </div>`;
   const cm = v.querySelector('.ams-cmp');
   if (cm) {
    const b = cm.querySelector('.ams-cmp-b'), a = cm.querySelector('.ams-cmp-a'), ai = a.querySelector('img'), r = cm.querySelector('input');
    const sync = () => { ai.style.width = b.clientWidth + 'px'; ai.style.height = b.clientHeight + 'px'; };
    b.onload = sync; sync(); r.oninput = () => { a.style.width = r.value + '%'; };
   }
   if (cur._data.needsHiRes && cur._data.res.filename) {
    const fn = cur._data.res.filename;
    window.StudioAI?.readLocalFile?.(fn, 120, 1920).then(d => {
     if (d && (d.image || d.video) && cur._data.res.filename === fn) {
      if (!v.isConnected) { if (d.video) cur._data.res.video = d.video; if (d.image) cur._data.res.image = d.image; cur._data.needsHiRes = false; return; }   // görüntüleyici kapandıysa videoyu başlatma (ses arkada çalmasın)
      if (d.image) {
       cur._data.res.image = d.image;
       const simg = v.querySelector('.ams-vw-stage img');
       if (simg) simg.src = d.image;
      }
      if (d.video) {
       cur._data.res.video = d.video;
       const svid = v.querySelector('.ams-vw-stage video');
       if (svid) { svid.src = d.video; svid.play?.().catch(() => { }); }
       v.querySelector('.ams-vw-load')?.remove();
      }
      cur._data.needsHiRes = false;
     }
    }).catch(e => { const l = v.querySelector('.ams-vw-load'); if (l && cur._data.res.filename === fn) l.textContent = 'Video getirilemedi: ' + ((e && e.message) || 'bilinmeyen hata') + ' — kapatıp yeniden açın.'; });
   }
   if (!cur._data.body?.prompt && cur._data.res.filename) {
    const fn = cur._data.res.filename;
    window.StudioAI?.readLocalFile?.(fn + '.meta.json', 30).then(d => {
     let meta = null;
     try { meta = JSON.parse(d.content); } catch {}
     if (meta && cur._data.res.filename === fn) {
      cur._data.body.prompt = meta.prompt || meta.prompt_en || '';
      cur._data.body.style = meta.style || '';
      cur._data.w = cur._data.w || meta.width;
      cur._data.h = cur._data.h || meta.height;
      cur._data.seed = cur._data.seed !== undefined && cur._data.seed !== '' ? cur._data.seed : meta.seed;
      cur._data.quality = cur._data.quality || meta.quality;
      cur._data.m.engine_label = meta.engine_label || meta.engine || cur._data.m.engine_label;
      const prBox = v.querySelector('.ams-vw-prompt');
      if (prBox) { prBox.textContent = meta.prompt || meta.prompt_en || '—'; const tr = /[çğıöşüÇĞİÖŞÜ]/; if (meta.prompt_en && tr.test(meta.prompt || '') && tr.test(meta.prompt_en)) prBox.textContent += '\n⚠ Tarif İngilizceye çevrilemedi; motora Türkçe gitti. Sonuç tariften sapmış olabilir.'; }
      const dlMeta = v.querySelector('.ams-vw-meta');
      if (dlMeta) dlMeta.innerHTML = `${row('Motor', cur._data.m.engine_label || '')}${row('Boyut', cur._data.w && cur._data.h ? `${cur._data.w} × ${cur._data.h}` : '')}${row('Kalite', QUALITIES[cur._data.quality]?.[1] || cur._data.quality || '')}${row('Stil', STYLES.find(x => x[0] === cur._data.body.style)?.[2] || cur._data.body.style || '')}${row('Süre', fmtSec(cur._data.res.sec || 0))}${row('Tohum', cur._data.seed && !cur._data.m.cloud ? String(cur._data.seed) : '')}${row('Dosya', cur._data.res.filename || '')}`;
     }
    }).catch(() => {});
   }
  }
  v.addEventListener('click', async e => {
   const t = e.target.closest('[data-v],[data-a]');
   if (!t) { if (e.target === v.querySelector('.ams-vw-stage')) close(); return; }
   const k = t.dataset.v;
   if (k === 'close') return close();
   if (k === 'prev') return go(-1);
   if (k === 'next') return go(1);
   if (k === 'fit' || k === 'zoom') {
    // %100 görünüm: görsel ortada açılır, tıklanan nokta ekranın ortasına getirilir (eskiden sol üst köşeye yapışıyordu).
    let rx = .5, ry = .5;
    if (fit && t.tagName === 'IMG') { const r = t.getBoundingClientRect(); rx = (e.clientX - r.left) / r.width; ry = (e.clientY - r.top) / r.height; }
    fit = !fit; paint();
    if (!fit) {
     const st = v.querySelector('.ams-vw-stage'), ni = st?.querySelector('img');
     const center = () => { st.scrollLeft = ni.offsetLeft + rx * ni.offsetWidth - st.clientWidth / 2; st.scrollTop = ni.offsetTop + ry * ni.offsetHeight - st.clientHeight / 2; };
     if (ni) ni.complete ? center() : ni.addEventListener('load', center, { once: true });
    }
    return;
   }
   if (k === 'cmp') { cmp = !cmp; return paint(); }
   if (k === 'copy') { try { await navigator.clipboard.writeText(cur._data.body.prompt || ''); say('Tarif kopyalandı.'); } catch {} return; }
   const a = t.dataset.a; if (!a) return;
   if (['fix', 'like', 'anim', '3d', 'set', 'del', 'up', 'var'].includes(a)) close();
   if (a === 'fix') cur.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
   cur._act(a);
  });
  function key(e) {
   if (e.key === 'Escape') close();
   else if (e.key === 'ArrowLeft') go(-1);
   else if (e.key === 'ArrowRight') go(1);
   else if (e.key.toLowerCase() === 'd' && !e.ctrlKey && !e.metaKey) cur._act('dl');
  }
  document.addEventListener('keydown', key);
  document.body.append(v); paint();
 }

 function openMediaViewer(filename, listNames) {
  const getGalFiles = () => (typeof window.StudioAI?.getFiles === 'function' ? window.StudioAI.getFiles() : (window.StudioAI?.getState?.()?.workspace || []));
  const files = getGalFiles();
  const names = (Array.isArray(listNames) && listNames.length ? listNames : [filename]).filter(n => {
   const e = (n || '').split('.').pop().toLowerCase();
   return ['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'webm', 'mov'].includes(e);
  });
  if (!names.includes(filename)) names.unshift(filename);
  const cache = new Map();
  function makeVirtual(fn) {
   if (cache.has(fn)) return cache.get(fn);
   const f = files.find(x => x && x.name === fn) || { name: fn };
   const ext = fn.split('.').pop().toLowerCase();
   const isVid = ['mp4', 'webm', 'mov'].includes(ext);
   const meta = f.meta || {};
   const cloud = typeof isCloudFile === 'function' ? isCloudFile(fn) : !!f.cloud;
   const initSrc = cloud ? `/ai-api.php?route=cloud-file&name=${encodeURIComponent(fn)}` : (f.thumb || '');
   const it = {
    _data: {
     res: { image: initSrc, video: isVid ? initSrc : '', filename: fn, sec: meta.sec || meta.elapsed || 0 },
     body: { prompt: meta.prompt || meta.prompt_en || '', style: meta.style || '', images: [] },
     mode: meta.mode || (isVid ? 'video' : 'generate'),
     quality: meta.quality || 'high',
     seed: meta.seed !== undefined ? meta.seed : '',
     w: meta.width || '',
     h: meta.height || '',
     m: { engine_label: meta.engine_label || meta.engine || (cloud ? 'Bulut' : 'AI PC'), cloud },
     isVideo: isVid,
     needsHiRes: !cloud
    },
    _act: async a => {
     if (a === 'dl') {
      if (window.StudioAI?.downloadWorkspaceFile) window.StudioAI.downloadWorkspaceFile(fn);
      else download(it._data.res.image || it._data.res.video, fn);
      return;
     }
     if (a === 'del') {
      if (window.StudioAI?.galDeleteMany) window.StudioAI.galDeleteMany([fn]);
      return;
     }
     if (a === 'set') {
      applySettings(meta, true);
      return;
     }
     if (a === 'anim') {
      if (isVid) {
       if (window.StudioAI?.continueVideo) window.StudioAI.continueVideo(fn, it._data.res.video);
      } else {
       setVideoStart(it._data.res.image, fn);
       openTab('video');
      }
      return;
     }
     if (a === '3d') {
      set3dImage(it._data.res.image, fn);
      openTab('3d');
      return;
     }
     if (a === 'like') {
      setMode('likeness');
      await setRef(0, await prepImage(it._data.res.image, 1536));
      openTab('image');
      $('amsPrompt')?.focus();
      return;
     }
     if (a === 'fix') {
      setMode('edit');
      await setRef(0, await prepImage(it._data.res.image, 1536));
      openTab('image');
      return;
     }
     if (a === 'var') {
      applySettings(meta, false);
      $('amsSeed').value = randSeed();
      openTab('image');
      generateImage();
      return;
     }
     if (a === 'up') {
      const localUp = online && caps.agent && (caps.seedvr2 || caps.upscaler);
      const upEng = localUp ? resolveEngine('upscale', 'auto') : cloudUp() ? 'magnific' : (cloudImg('gemini') ? 'gemini' : cloud.image[0]?.id);
      if (!upEng) return say(!caps.agent ? 'Çözünürlük artırma için AI PC ajanı ya da bulut görsel motoru gerekli.' : 'AI PC’de büyütme modeli (SeedVR2 / 4x-UltraSharp) kurulu değil; bulut motoru da ayarlı değil.');
      const r = await prepImage(it._data.res.image, 2048, true);
      runImageBodies([{ mode: 'upscale', prompt: '', images: [r.data], style: 'free', era: 'modern', detail: '', quality: 'high', engine: upEng, width: r.w, height: r.h, target: 3840, seed: randSeed() }]);
      return;
     }
    }
   };
   cache.set(fn, it);
   return it;
  }
  const startItem = makeVirtual(filename);
  openViewer(startItem, () => names.map(makeVirtual));
 }

 function applySettings(meta, jump = true) {
  if (meta && typeof meta.content === 'string') { try { meta = JSON.parse(meta.content); } catch {} }
  if (!meta || typeof meta !== 'object') return;
  if (meta.mode && MODES[meta.mode]) setMode(meta.mode);
  if (typeof meta.prompt === 'string') { $('amsPrompt').value = meta.prompt; $('amsPrompt').oninput(); }
  { const sk = meta.style_ui && STYLES.some(s => s[0] === meta.style_ui) ? meta.style_ui : meta.style; if (sk && STYLES.some(s => s[0] === sk)) S.style = sk; }
  if (meta.quality && QUALITIES[meta.quality]) S.quality = meta.quality;
  if (meta.engine && ENGINES[meta.engine]) S.engine = meta.engine;
  if (meta.era) $('amsEra').value = meta.era;
  // Çekim ayarları: kayıtta olanlar yüklenir, olmayanlar Otomatik'e döner (önceki seçimler karışmasın).
  for (const k of Object.keys(PHOTO)) { const v = typeof meta[k] === 'string' ? meta[k] : ''; $('amsP_' + k).value = v && $('amsP_' + k).querySelector(`option[value="${CSS.escape(v)}"]`) ? v : ''; }
  if (/^\d{1,2}$/.test(meta.people || '') && $('amsP_people') && !$('amsP_people').querySelector(`option[value="${meta.people}"]`)) { $('amsP_people').value = 'custom'; if ($('amsPeopleN')) $('amsPeopleN').value = meta.people; }
  if ($('amsDetail')) { $('amsDetail').value = typeof meta.user_detail === 'string' ? meta.user_detail : ''; S.detail = $('amsDetail').value; }
  if (/^#[0-9a-f]{6}$/i.test(meta.hair_hex || '') && $('amsHairHex')) { $('amsHairHex').value = meta.hair_hex.toLowerCase(); $('amsHairTxt').value = meta.hair_hex.toLowerCase(); }
  $('amsShotCard')?.dispatchEvent(new Event('change'));
  if (meta.seed !== undefined) $('amsSeed').value = meta.seed;
  const fmt = meta.format || FORMATS.find(f => f[2] === meta.width && f[3] === meta.height)?.[0];
  if (fmt && fmt !== 'custom') setFormat(fmt);
  else if (meta.width && meta.height && meta.width <= 2048 && meta.height <= 2048) { $('amsW').value = meta.width; $('amsH').value = meta.height; setFormat('custom'); }
  paintImage();
  if (jump) { openTab('image'); say('Ayarlar Görsel Stüdyosuna yüklendi.'); }
 }

 // =================================================================== ANIMATION / VIDEO STUDIO
 function mountVideo(panel) {
  panel.innerHTML = `<div class="ams" id="amsVid">
  <div class="ams-head" id="amsVidTop"><div class="ams-h"><div class="ams-h-ic">${I('video', 19)}</div><div><h3>Animasyon ve video</h3><p>Bir tasarımı, portreyi veya ürünü canlandırın ya da metinden kısa sahne üretin. Wan 2.2 kaliteli sessiz video, LTX-2.5 hızlı ve sesli video üretir · 24 fps; sonuç MP4 olarak indirilir ve galeriye kaydedilir.</p></div></div><div class="ams-caps"></div><div class="ams-ban" style="flex-basis:100%"></div></div>
  <div class="ams-modes" id="amsVModes"><button type="button" class="ams-mode" data-vm="i2v" title="Başlangıç karesinden animasyon; kimlik ve stil korunur.">${I('image', 15)}<span>Görseli canlandır</span></button><button type="button" class="ams-mode" data-vm="flf" title="Başlangıç ve bitiş karesini verin; aradaki hareket üretilsin.">${I('compare', 15)}<span>Başlangıç → bitiş</span></button><button type="button" class="ams-mode" data-vm="t2v" title="Tarifinizden sıfırdan kısa sahne.">${I('type', 15)}<span>Metinden video</span></button></div>
  <div class="ams-grid">
   <div>
    <div class="ams-card" id="amsVStartCard"><h4><span id="amsVFramesTitle">Başlangıç karesi</span> <small>zorunlu</small></h4><div class="ams-tip" id="amsVFramesTip"></div><div class="ams-vframes" id="amsVSlot"></div>
     <div id="amsVEndTools" hidden><div class="ams-row" style="margin-top:8px"><button type="button" class="ams-btn" id="amsVSwap" title="Başlangıç ile bitişi yer değiştir">${I('shuffle', 14)} Yer değiştir</button></div>
      <span class="ams-lbl">Bitiş karesini başlangıçtan üret (tutarlılık için önerilir)</span>
      <div class="ams-row" style="flex-wrap:nowrap"><input class="ams-in" id="amsVEndPrompt" style="flex:1" placeholder="Örn: Kadın kameraya dönmüş, gülümsüyor; arka plan aynı"><button type="button" class="ams-btn acc" id="amsVEndGen">${I('sparkles', 14)} Üret</button></div>
      <div id="amsVEndProg"></div></div></div>
    <div class="ams-card" id="amsVEngineCard"><h4>Video motoru <small id="amsVEngLbl"></small></h4><div class="ams-engines" id="amsVEngine"></div></div>
    <div class="ams-card" id="amsVSoundCard" hidden><h4>Ses <small>görüntüyle birlikte üretilir</small></h4><div class="ams-seg" id="amsVSound"><button type="button" data-snd="1">${I('wave', 15)}Sesli<small>ortam · efekt · konuşma</small></button><button type="button" data-snd="0">${I('x', 15)}Sessiz<small>yalnız görüntü</small></button></div>
     <div id="amsVSoundWrap"><span class="ams-lbl">Ses tarifi (isteğe bağlı)</span><input class="ams-in" id="amsVSoundPrompt" maxlength="400" style="width:100%" placeholder="Örn: dalga sesi ve martılar; kadın “Merhaba!” diyor"><div class="ams-tip" style="margin-top:6px">Boş bırakılırsa sahneye uygun ortam sesi üretilir. Konuşma için söylenecek sözü tırnak içinde yazın.</div></div></div>
    <div class="ams-card"><h4>Hareket tarifi</h4><textarea class="ams-ta" id="amsVPrompt" maxlength="2000" placeholder="Ne hareket etsin? Örn: Kadın yavaşça kameraya dönüp gülümsüyor, saçları rüzgârda dalgalanıyor"></textarea>
     <div class="ams-chips" id="amsVChips"></div></div>
    <div class="ams-card"><h4>Kamera ve tempo</h4>
     <span class="ams-lbl" style="margin-top:0">Kamera hareketi</span><select class="ams-sel" id="amsVCam" style="width:100%">${CAMERAS.map(([k, l]) => `<option value="${esc(k)}">${l}</option>`).join('')}</select>
     <span class="ams-lbl">Hareket temposu</span><div class="ams-seg" id="amsVSpeed"><button type="button" data-s="0.5">Yavaş</button><button type="button" data-s="1">Normal</button><button type="button" data-s="1.5">Dinamik</button></div>
     <div id="amsVGoreWrap" style="display:none"><span class="ams-lbl">Şiddet yoğunluğu</span><div class="ams-seg" id="amsVGore">${Object.entries(GORE).map(([k, [l, d]]) => `<button type="button" data-g="${k}">${l}<small>${d}</small></button>`).join('')}</div></div>
     <span class="ams-lbl">Stil</span><select class="ams-sel" id="amsVStyle" style="width:100%"><option value="">Görselin kendi stili</option>${STYLES.filter(s => s[0] !== 'free').map(([k, i, l]) => `<option value="${k}"> ${l}</option>`).join('')}</select>
    </div>
    <div class="ams-card" id="amsVShotCard"><h4>Sinematik ve çekim ayarları <small>isteğe bağlı</small></h4>
     <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
      <div><span class="ams-lbl" style="margin-top:0">Çekim ölçeği</span><select class="ams-sel" id="amsV_shot" style="width:100%">${VIDEO_SHOT.shot[1].map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
      <div><span class="ams-lbl" style="margin-top:0">Objektif / Lens</span><select class="ams-sel" id="amsV_lens" style="width:100%">${VIDEO_SHOT.lens[1].map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
      <div><span class="ams-lbl" style="margin-top:0">Işıklandırma</span><select class="ams-sel" id="amsV_lighting" style="width:100%">${VIDEO_SHOT.lighting[1].map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
      <div><span class="ams-lbl" style="margin-top:0">Atmosfer</span><select class="ams-sel" id="amsV_atmosphere" style="width:100%">${VIDEO_SHOT.atmosphere[1].map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
      <div><span class="ams-lbl" style="margin-top:0">Fizik / Hareket</span><select class="ams-sel" id="amsV_motion_feel" style="width:100%">${VIDEO_SHOT.motion_feel[1].map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
      <div><span class="ams-lbl" style="margin-top:0">Hava & Çevre</span><select class="ams-sel" id="amsV_weather" style="width:100%">${VIDEO_SHOT.weather[1].map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
     </div>
     <div style="margin-top:8px"><span class="ams-lbl" style="margin-top:0">Renk & Film Tonu</span><select class="ams-sel" id="amsV_color_grade" style="width:100%">${VIDEO_SHOT.color_grade[1].map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
    </div>
    <div class="ams-card"><h4>Format ve kalite</h4>
     <span class="ams-lbl" style="margin-top:0">En-boy</span><div class="ams-seg" id="amsVAspect">${[['16:9', 'Yatay'], ['9:16', 'Dikey / Reels'], ['1:1', 'Kare'], ['4:5', 'Instagram']].map(([k, l]) => `<button type="button" data-ar="${k}">${k}<small>${l}</small></button>`).join('')}</div>
     <span class="ams-lbl">Süre</span><div class="ams-seg" id="amsVDur">${[2, 3, 4, 5].map(d => `<button type="button" data-d="${d}">${d} sn<small>${d * 24 + 1} kare</small></button>`).join('')}</div>
     <span class="ams-lbl">Kalite</span><div class="ams-seg" id="amsVQ"><button type="button" data-vq="draft">${I('bolt', 15)}Taslak<small>480p · 20 adım</small></button><button type="button" data-vq="high">${I('gauge', 15)}Yüksek<small>720p · 30 adım</small></button></div>
     <details class="ams-adv" style="margin-top:12px"><summary>Gelişmiş</summary><span class="ams-lbl">Tohum (seed)</span><input class="ams-in" id="amsVSeed" placeholder="Rastgele" style="width:100%"></details>
    </div>
    <button type="button" class="ams-go" id="amsVGo"><span>Animasyonu üret</span>${I('play', 17)}<small id="amsVGoSub"></small></button>
   </div>
   <div>
    <div class="ams-row sp" style="margin-bottom:10px"><b style="font-size:13px">Sonuçlar</b><small style="color:#64748b">Taslakla hareketi deneyin, beğenince aynı tohumla Yüksek kalitede üretin.</small></div>
    <div id="amsVQueue" style="display:grid;gap:10px;margin-bottom:12px"></div>
    <div class="ams-results" id="amsVResults" style="grid-template-columns:repeat(2,minmax(0,1fr))"><div class="ams-empty" id="amsVEmpty"><b>Henüz animasyon yok</b>Bir başlangıç karesi ekleyin, hareketi tarif edin ve kamerayı seçin.<br><b style="font-size:12px;display:inline;color:#94a3b8">İpucu:</b> “Son kareden devam” ile sahneleri ardı ardına bağlayarak uzun animasyon kurabilirsiniz.</div></div>
   </div>
  </div></div>`;
  $('amsVModes').addEventListener('click', e => { const b = e.target.closest('[data-vm]'); if (!b) return; V.mode = b.dataset.vm; paintVideo(); });
  $('amsVSpeed').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; V.speed = +b.dataset.s; paintVideo(); });
  $('amsVAspect').addEventListener('click', e => { const b = e.target.closest('[data-ar]'); if (!b) return; V.aspect = b.dataset.ar; paintVideo(); });
  $('amsVDur').addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (!b) return; V.duration = +b.dataset.d; paintVideo(); });
  $('amsVQ').addEventListener('click', e => { const b = e.target.closest('[data-vq]'); if (!b) return; V.quality = b.dataset.vq; paintVideo(); });
  $('amsVCam').onchange = () => { V.camera = $('amsVCam').value; };
  $('amsVStyle').onchange = () => { V.style = $('amsVStyle').value; paintVideo(); };
  $('amsVGore').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (!b) return; GS.video = b.dataset.g; paintVideo(); });
  $('amsVPrompt').oninput = () => { renderVChips(); updateVideoGo(); };
  $('amsVChips').addEventListener('click', e => { const c = e.target.closest('.ams-chip'); if (!c) return; const ta = $('amsVPrompt'); ta.value = ta.value.trim() ? ta.value.trim() + ', ' + c.textContent : c.textContent; updateVideoGo(); });
  $('amsVGo').onclick = generateVideo;
  $('amsVEngine').addEventListener('change', e => { if (e.target.id === 'amsVHfModel') V.hfModel = e.target.value; if (e.target.id === 'amsVTvModel') V.tvModel = e.target.value; });
  $('amsVEngine').addEventListener('click', e => { if (e.target.closest('select')) return; if (e.target.closest('[data-engmore]')) { V.engOpen = true; paintVideo(); return; } const b = e.target.closest('[data-ve]'); if (!b || b.disabled) return; V.engine = b.dataset.ve; paintVideo(); });
  $('amsVSwap').onclick = () => { [V.start, V.end] = [V.end, V.start]; paintVideo(); };
  $('amsVEndGen').onclick = genEndFrame;
  $('amsVSound').addEventListener('click', e => { const b = e.target.closest('[data-snd]'); if (!b) return; V.sound = b.dataset.snd === '1'; paintVideo(); });
  $('amsVSoundPrompt').oninput = () => { V.soundPrompt = $('amsVSoundPrompt').value; };
  mountMotionPresets();
  paintVideo();
 }
 function renderVChips() {
  const box = $('amsVChips'); if (!box) return;
  const war = (V.style || '').startsWith('war_');
  const list = war ? WAR_MOTION_CHIPS : V.mode === 't2v' ? [MOTION_CHIPS[5], MOTION_CHIPS[3], MOTION_CHIPS[4]] : MOTION_CHIPS;
  box.innerHTML = list.slice(0, 3).map(c => `<button type="button" class="ams-chip">${esc(c)}</button>`).join('');
  box.hidden = !!$('amsVPrompt').value.trim();
 }
 function renderVSlot() {
  const w = $('amsVSlot'); if (!w) return;
  const flf = V.mode === 'flf';
  w.className = 'ams-vframes' + (flf ? ' two' : '');
  const slot = (key, label, hint) => `<div class="ams-slot req ${V[key] ? 'filled' : ''}" data-k="${key}"><input type="file" accept="image/*" hidden>${slotInner(V[key], label, hint, true)}</div>`;
  w.innerHTML = slot('start', 'Başlangıç karesi', flf ? 'İlk kare' : 'Tasarım, portre veya ürün görseli') + (flf ? `<div class="ams-vframes-arrow">${I('arrowRight', 18)}</div>` + slot('end', 'Bitiş karesi', 'Son kare') : '');
  w.querySelectorAll('.ams-slot').forEach(el => {
   const k = el.dataset.k;
   bindSlot(el, async f => { try { V[k] = await fileToRef(f, 1536); if (V.mode === 't2v') V.mode = k === 'end' ? 'flf' : 'i2v'; paintVideo(); } catch (e) { say(e.message); } });
   el.querySelector('.ams-slot-x')?.addEventListener('click', e => { e.stopPropagation(); V[k] = null; paintVideo(); });
   el.querySelector('img')?.addEventListener('dblclick', e => { e.stopPropagation(); lightbox(V[k].data); });
  });
 }
 const VIDEO_ENGINES = {
  auto: ['Otomatik', 'Metinden: LTX (sesli) · Görselden: Wan 2.2'],
  local: ['Wan 2.2 (AI PC)', 'Kalite · sessiz · 5B başlangıç karesi, 14B başlangıç → bitiş'],
  ltx: ['LTX-2.5 (AI PC)', 'Hızlı · sesli · metinden, görselden, başlangıç → bitiş'],
  veo: ['Veo · Google', 'Bulut · başlangıç → bitiş, 4/6/8 sn, sesli'],
  higgsfield: ['Higgsfield', 'Bulut · Kling / Seedance, başlangıç → bitiş, 5–10 sn'],
  hfcli: ['Higgsfield (hesabım)', 'Üyelik kredinizle: Kling 4.0, Seedance 2.5, Veo 3.1, Wan 3.0'],
  tvmcp: ['TopView (hesabım)', 'Üyelik kredinizle: Seedance 2.5, Kling 4.0, Veo 3.1, Topview T1…'],
 };
 function cloudVideoModel(e = 'veo') { return (cloud.video || []).find(x => x.id === e)?.model || ''; }
 function resolveVideoEngine() {
  const firstCV = hasCV('veo') ? 'veo' : hasCV('higgsfield') ? 'higgsfield' : '';
  if (V.engine === 'hfcli' && online && caps.hfcli) return 'hfcli';
  if (V.engine === 'tvmcp' && online && caps.tvmcp) return 'tvmcp';
  if (isCV(V.engine) && hasCV(V.engine)) return V.engine;
  if (V.engine === 'local' && online) return 'local';
  if (V.engine === 'ltx' && online && caps.ltx) return 'ltx';
  // Otomatik: LTX-2.5 kuruluysa her modda önce o (8 adım, sesli; Wan 2.2 16–25 adım, 14B başlangıç→bitiş çok daha ağır).
  if (V.engine === 'auto' && online && caps.ltx) return 'ltx';
  if (V.mode === 'flf') return online && caps.wan14flf ? 'local' : online && caps.ltx ? 'ltx' : firstCV || 'local';
  if (online && caps.agent && !caps.wan5b && caps.ltx) return 'ltx';
  if (V.mode === 't2v' && !online) return hasCV('veo') ? 'veo' : 'local';
  return online ? 'local' : firstCV || 'local';
 }
 function renderVEngine() {
  const box = $('amsVEngine'); if (!box) return;
  const eng = resolveVideoEngine();
  const collapsed = V.engine === 'auto' && !V.engOpen;
  box.innerHTML = Object.entries(VIDEO_ENGINES).map(([k, [l, d]]) => {
   if (isCV(k) && !hasCV(k)) return '';
   if (collapsed && k !== 'auto') return '';
   if (k === 'hfcli' && !(online && caps.hfcli)) return '';
   if (k === 'tvmcp' && !(online && caps.tvmcp)) return '';
   if (k === 'ltx' && !caps.ltx) return '';
   const off = (k === 'local' || k === 'ltx') && !online ? 'AI PC çevrimdışı' : k === 'local' && V.mode === 'flf' && caps.agent && !caps.wan14flf ? '14B FLF kurulu değil — yalnız başlangıç karesi kullanılır' : '';
   const sub = k === 'auto' ? `Şu an: ${VIDEO_ENGINES[eng][0]}` : isCV(k) ? `${d} · ${cloudVideoModel(k)}` : d;
   return `<button type="button" class="ams-eng ${V.engine === k ? 'active' : ''}" data-ve="${k}" ${(k === 'local' || k === 'ltx') && !online ? 'disabled' : ''} title="${esc(off || d)}"><span class="ams-eng-ic">${I(k === 'auto' ? 'target' : isCV(k) ? 'cloud' : 'cpu', 15)}</span><span class="ams-eng-t"><b>${esc(l)}</b><small>${esc(off || sub)}</small></span>${k === 'auto' ? '' : `<span class="ams-eng-tag ${isCV(k) ? 'cloud' : ''}">${isCV(k) ? 'Bulut' : ACC(k) ? 'Kredi' : 'Yerel'}</span>`}</button>`;
  }).join('') + (V.engine === 'hfcli' && online && caps.hfcli ? accSel('amsVHfModel', 'hfcli', 'v', V.hfModel) : V.engine === 'tvmcp' && online && caps.tvmcp ? accSel('amsVTvModel', 'tvmcp', 'v', V.tvModel) : '') + (collapsed ? `<button type="button" class="ams-eng-more" data-engmore>${I('chevronDown', 13)} Motoru değiştir</button>` : '');
  $('amsVEngLbl').textContent = VIDEO_ENGINES[eng][0];
  // Süre seçenekleri motora göre: Veo 4/6/8 sn, yerel 2–5 sn.
  const durs = eng === 'veo' ? [4, 6, 8] : eng === 'higgsfield' || ACC(eng) ? [5, 8, 10] : [2, 3, 4, 5];
  if (!durs.includes(V.duration)) V.duration = eng === 'veo' ? 8 : eng === 'higgsfield' || ACC(eng) ? 5 : 3;
  const fps = isCV(eng) ? 24 : V.mode === 'flf' ? 16 : 24;
  $('amsVDur').innerHTML = durs.map(d => `<button type="button" data-d="${d}" class="${V.duration === d ? 'active' : ''}">${d} sn<small>${isCV(eng) || ACC(eng) ? VIDEO_ENGINES[eng][0].split(' ')[0] : d * fps + 1 + ' kare'}</small></button>`).join('');
  $('amsVQ').parentElement && ($('amsVQ').style.display = isCV(eng) ? 'none' : '');
  const qs = ACC(eng) ? ['720p', '1080p'] : eng === 'ltx' ? ['352p · 8 adım', '576p · 8 adım'] : ['480p · 16 adım', '720p · 25 adım'];
  $('amsVQ').querySelectorAll('small').forEach((el, i) => { el.textContent = qs[i]; });
  // Ses: LTX-2.5 ve Veo görüntüyle birlikte ses üretir.
  const sndCard = $('amsVSoundCard');
  if (sndCard) {
   sndCard.hidden = !(eng === 'ltx' || eng === 'veo');
   $('amsVSound').querySelectorAll('button').forEach(b => b.classList.toggle('active', (b.dataset.snd === '1') === V.sound));
   $('amsVSoundWrap').style.display = V.sound && eng === 'ltx' ? '' : 'none';
   if (eng === 'veo') $('amsVSound').querySelector('[data-snd="0"]').disabled = true; else $('amsVSound').querySelector('[data-snd="0"]').disabled = false;
  }
 }
 async function genEndFrame() {
  if (!V.start) return say('Önce başlangıç karesini ekleyin.');
  const instr = $('amsVEndPrompt').value.trim(); if (!instr) return say('Bitişte neyin değişeceğini yazın.');
  const eng = cloudImg('gemini') ? 'gemini' : cloud.image[0]?.id || (online && (!caps.agent || caps.qwenedit) ? 'auto' : '');
  if (!eng) return say('Bitiş karesi üretmek için Qwen Image Edit modeli ya da bulut görsel motoru gerekli.');
  const box = $('amsVEndProg'), btn = $('amsVEndGen'); btn.disabled = true;
  const ui = progressCard('Bitiş karesi', estImage('edit', eng, 'high'), 'image'); box.replaceChildren(ui.el);
  try {
   const r = V.start;
   const res = await runJob('generate-image', { mode: 'edit', prompt: instr + bloodHint(instr) + '. Keep the same characters, identity, outfit, setting, lighting and art style; this is the final frame of the same shot.', images: [r.data], style: 'free', era: 'modern', detail: '', quality: 'high', engine: eng, width: Math.round((r.w || 1024) / 16) * 16, height: Math.round((r.h || 1024) / 16) * 16, seed: randSeed() }, ui, 30, 2000);
   if (res && res.image) { V.end = await prepImage(res.image, 1536); V.end.name = 'bitis.png'; paintVideo(); say('Bitiş karesi hazır.'); }
  } catch (e) { say('Bitiş karesi üretilemedi: ' + e.message); }
  finally { ui.done(); btn.disabled = false; }
 }
 function paintVideo() {
  document.querySelectorAll('#amsVModes .ams-mode').forEach(b => b.classList.toggle('active', b.dataset.vm === V.mode));
  document.querySelectorAll('#amsVSpeed button').forEach(b => b.classList.toggle('active', +b.dataset.s === V.speed));
  document.querySelectorAll('#amsVAspect button').forEach(b => b.classList.toggle('active', b.dataset.ar === V.aspect));
  document.querySelectorAll('#amsVDur button').forEach(b => b.classList.toggle('active', +b.dataset.d === V.duration));
  document.querySelectorAll('#amsVQ button').forEach(b => b.classList.toggle('active', b.dataset.vq === V.quality));
  if ($('amsVStartCard')) $('amsVStartCard').style.display = V.mode === 't2v' ? 'none' : '';
  if ($('amsVFramesTitle')) { $('amsVFramesTitle').textContent = V.mode === 'flf' ? 'Başlangıç ve bitiş kareleri' : 'Başlangıç karesi'; $('amsVFramesTip').textContent = V.mode === 'flf' ? 'Video ilk kareden başlar ve tam olarak son kareye varır; aradaki hareket tarife göre üretilir. Kareler aynı karakter ve sahneden olmalı — bitişi aşağıdan başlangıçtan üretmek en tutarlı sonucu verir.' : 'Animasyon bu kareden başlar ve karakter, renk, stil boyunca korunur. Görsel Stüdyosundaki sonuçlardan “Canlandır” ile de gönderebilirsiniz.'; $('amsVEndTools').hidden = V.mode !== 'flf'; }
  renderVEngine();
  if ($('amsVGoreWrap')) { $('amsVGoreWrap').style.display = (V.style || '').startsWith('war_') && V.mode === 't2v' ? '' : 'none'; document.querySelectorAll('#amsVGore button').forEach(b => b.classList.toggle('active', b.dataset.g === GS.video)); }
  renderVSlot(); renderVChips(); updateVideoGo();
 }
 function videoReadyError() {
  const eng = resolveVideoEngine();
  if (!online && !isCV(eng)) return 'AI PC çevrimdışı';
  if (eng === 'higgsfield' && V.mode === 't2v') return 'Higgsfield için başlangıç karesi gerekli';
  if ((V.mode === 'i2v' || V.mode === 'flf') && !V.start) return 'Başlangıç karesi ekleyin';
  if (V.mode === 'flf' && !V.end) return 'Bitiş karesi ekleyin';
  if (V.mode === 't2v' && !$('amsVPrompt').value.trim()) return 'Sahneyi tarif edin';
  return '';
 }
 function updateVideoGo() {
  const go = $('amsVGo'); if (!go) return;
  const err = videoReadyError(), est = estVideo();
  go.disabled = !!err;
  go.firstChild.textContent = (busy.video ? 'Sıraya ekle · ' : '') + 'Animasyonu üret' + (ACTIVE.video ? ` (${ACTIVE.video} iş sürüyor)` : '');
  const eng = resolveVideoEngine();
  $('amsVGoSub').textContent = err || (isCV(eng) ? `${VIDEO_ENGINES[eng][0]} · ${V.duration} sn · ${V.aspect}${V.mode === 'flf' ? ' · başlangıç → bitiş' : ''}` : `${eng === 'ltx' ? 'LTX-2.5 · ' : ''}${V.duration} sn · ${V.aspect} · ${eng === 'ltx' ? (V.quality === 'high' ? '576p' : '352p') + (V.sound ? ' · sesli' : ' · sessiz') : V.quality === 'high' ? '720p' : '480p'}${V.mode === 'flf' ? (eng === 'ltx' ? ' · başlangıç → bitiş' : ' · 14B başlangıç → bitiş') : ''} · yaklaşık ${fmtSec(est.sec)}`);
 }
 async function generateVideo() {
  if (videoReadyError()) return;
  const seedIn = $('amsVSeed').value.trim();
  const vp = $('amsVPrompt').value.trim(), vs = $('amsVStyle').value;
  const vExtra = vs.startsWith('war_') ? [(!caps.agent || isCV(resolveVideoEngine())) ? WAR_STYLE_EN[vs] : '', V.mode === 't2v' ? GORE[GS.video][2] : ''].filter(Boolean).join(', ') : '';
  const body = { prompt: vExtra ? `${vp}, ${vExtra}` : vp, image: V.mode !== 't2v' && V.start ? V.start.data : '', end_image: V.mode === 'flf' && V.end ? V.end.data : '', engine: resolveVideoEngine(), camera_pose: $('amsVCam').value, speed: V.speed, duration_sec: V.duration, quality: V.quality, aspect: V.aspect, style: $('amsVStyle').value, seed: seedIn && !isNaN(seedIn) ? +seedIn : randSeed(), sound: V.sound, sound_prompt: V.sound ? V.soundPrompt.trim() : '' };
  const vShotOpts = {};
  ['shot', 'lens', 'lighting', 'atmosphere', 'motion_feel', 'weather', 'color_grade'].forEach(k => {
   const el = $('amsV_' + k);
   if (el && el.value) vShotOpts[k] = el.value;
  });
  body.video_shot_options = vShotOpts;
  if (body.engine === 'hfcli') body.hf_model = V.hfModel || accFirst('hfcli', 'v');
  if (body.engine === 'tvmcp') body.tv_model = V.tvModel || accFirst('tvmcp', 'v');
  await runVideoBody(body, []);
 }
 // ---------------------------------------------------------------- Video düzenleme + yükleme + hareket ön ayarları
 const MOTION_PRESETS = [
  ['Araç', [['Araba ilerliyor', 'the car drives forward along the road, wheels turning, subtle motion blur, camera follows smoothly'], ['Araba virajı alıyor', 'the car takes a smooth curve, dust and light reflections moving'], ['Araç yaklaşıyor', 'the vehicle approaches the camera and passes by, natural motion blur'], ['Trafik akıyor', 'traffic flows steadily, headlights and tail lights streaking']]],
  ['Su', [['Su akıyor', 'water flows naturally, gentle ripples and flowing reflections'], ['Dalgalar', 'waves roll in and break softly on the shore, foam and sparkles on the water'], ['Yağmur', 'rain falls steadily, droplets splash and ripple on surfaces'], ['Şelale', 'waterfall cascades with mist rising, continuous flowing motion']]],
  ['Doğa', [['Rüzgâr', 'wind gently moves the trees, grass and leaves, clouds drift slowly'], ['Bulutlar', 'time-lapse clouds drifting across the sky, light changing softly'], ['Kar yağıyor', 'snow falls gently, soft flakes drifting down'], ['Ateş / duman', 'fire flickers and smoke rises and curls naturally'], ['Gün batımı', 'the sun slowly sets, light and shadows shift, warm glow spreading']]],
  ['İnsan', [['Gülümsüyor', 'the person slowly smiles and blinks naturally, subtle head movement'], ['Yürüyor', 'the person walks forward naturally, clothes and hair moving'], ['Kameraya dönüyor', 'the person turns toward the camera and looks into the lens'], ['Saç savruluyor', 'hair and clothes sway in the breeze, soft natural breathing']]],
  ['Kamera', [['Yavaş yaklaş', 'slow smooth dolly-in toward the subject'], ['Geri çekil', 'slow smooth pull-back revealing the scene'], ['Yana kay', 'smooth lateral tracking shot, parallax between foreground and background'], ['Orbit', 'camera slowly orbits around the subject'], ['Drone', 'cinematic drone shot rising and moving forward over the scene']]],
 ];
 function mountMotionPresets() {
  const ta = $('amsVPrompt'); if (!ta || $('amsVPresets')) return;
  const card = ta.closest('.ams-card'); if (!card) return;
  card.insertAdjacentHTML('afterend', `<div class="ams-card" id="amsVPresets"><h4>Hazır hareketler <small>tek tıkla tarife eklenir</small></h4>${MOTION_PRESETS.map(([g, items]) => `<div class="ams-lbl" style="margin-top:6px">${g}</div><div class="ams-chips" style="display:flex;flex-wrap:wrap;gap:6px">${items.map(([l, t]) => `<button type="button" class="ams-btn" data-mp="${esc(t)}">${esc(l)}</button>`).join('')}</div>`).join('')}</div>
   <div class="ams-card" id="amsVEditCard"><h4>Video düzenle <small>kendi videonu yükle ya da sonuçlardan seç</small></h4><div class="ams-tip">Kırp, hız, ters çevir, döngü, ses ekle/sil, en-boy, renk, solma. AI PC’de ffmpeg ile hızlıca yapılır.</div><div class="ams-row"><button type="button" class="ams-btn acc" id="amsVEditUp">${I('upload', 14)} Video yükle ve düzenle</button><input type="file" id="amsVEditFile" accept="video/*" hidden></div><div id="amsVEditProg"></div></div>`);
  $('amsVPresets').addEventListener('click', e => { const b = e.target.closest('[data-mp]'); if (!b) return; ta.value = ta.value.trim() ? ta.value.trim() + ', ' + b.dataset.mp : b.dataset.mp; ta.dispatchEvent(new Event('input')); say('Hareket tarife eklendi.'); });
  $('amsVEditUp').onclick = () => $('amsVEditFile').click();
  $('amsVEditFile').onchange = async e => {
   const f = e.target.files[0]; e.target.value = ''; if (!f) return;
   const box = $('amsVEditProg');
   try {
    const name = await uploadToAiPc(f, p => { box.textContent = `AI PC’ye yükleniyor… %${p}`; });
    box.textContent = ''; openVideoEdit(URL.createObjectURL(f), name);
   } catch (err) { box.innerHTML = `<div class="ams-err">${I('alert', 14)} ${esc(err.message)}${ERRX}</div>`; }
  };
 }
 // Tarayıcıdan AI PC'ye parçalı yükleme (en fazla ~1 GB); AI PC'deki dosya adı döner.
 async function uploadToAiPc(file, onProg) {
  if (file.size > 1024 * 1024 * 1024) throw new Error('Dosya çok büyük (en fazla 1 GB).');
  const CH = 1.5 * 1024 * 1024, parts = Math.max(1, Math.ceil(file.size / CH)), uid = Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
  const b64 = async blob => { const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000)); return btoa(s); };
  let last = '';
  for (let p = 1; p <= parts; p++) {
   const content = await b64(file.slice((p - 1) * CH, p * CH));
   const r = await fetch('/ai-api.php?route=save-local', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ filename: file.name, content, b64: true, part: p, parts, upload_id: uid }) });
   const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Yükleme başarısız');
   let st = '', text = '', t0 = Date.now();
   while (Date.now() - t0 < 120000) {
    await sleep(350);
    const q = await fetch(`/ai-api.php?route=poll&id=${encodeURIComponent(j.id)}&offset=0`, { credentials: 'same-origin' }).then(x => x.json()).catch(() => ({}));
    st = q.status || ''; text = q.text || '';
    if (q.error) throw new Error(q.error);
    if (st === 'done' || st === 'error' || st === 'cancelled') break;
   }
   if (st !== 'done') throw new Error('AI PC yüklemeyi tamamlamadı.');
   last = text; onProg?.(Math.round(p * 100 / parts));
  }
  const m = /YUKLENDI:(.+)$/.exec(last.trim()); if (!m) throw new Error('Yükleme doğrulanamadı.');
  return m[1].trim();
 }
 function openVideoEdit(previewSrc, name, srcMeta = {}) {
  document.getElementById('amsVEdit')?.remove();
  if (!document.getElementById('amsVEditCss')) { const st = document.createElement('style'); st.id = 'amsVEditCss'; st.textContent = '.ams-ved{position:fixed;inset:0;z-index:9998;background:rgba(5,5,6,.92);display:flex;align-items:center;justify-content:center;padding:16px}.ams-ved-in{background:var(--k-panel,#12151d);border:1px solid var(--k-line,#232a38);border-radius:14px;max-width:980px;width:100%;max-height:94vh;overflow:auto;display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:16px;padding:18px}.ams-ved video{width:100%;border-radius:10px;background:#000;max-height:60vh}.ams-ved-f{display:grid;grid-template-columns:1fr 1fr;gap:10px}.ams-ved-f label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--k-dim,#94a3b8)}.ams-ved-f .w{grid-column:1/-1}.ams-ved-t{display:flex;flex-wrap:wrap;gap:6px;grid-column:1/-1}@media(max-width:800px){.ams-ved-in{grid-template-columns:1fr}}'; document.head.append(st); }
  const el = document.createElement('div'); el.className = 'ams-ved'; el.id = 'amsVEdit';
  el.innerHTML = `<div class="ams-ved-in"><div><video id="avdV" src="${previewSrc}" controls playsinline></video><div class="ams-tip" id="avdInfo" style="margin-top:6px"></div></div>
   <div><h4 style="margin:0 0 10px">Video düzenle</h4><div class="ams-ved-f">
    <label>Başlangıç (sn)<input class="ams-in" type="number" id="avdS" min="0" step="0.1" value="0"></label>
    <label>Bitiş (sn)<input class="ams-in" type="number" id="avdE" min="0" step="0.1" value="0"></label>
    <label>Hız<select class="ams-sel" id="avdSp">${[[0.25, '0.25× çok yavaş'], [0.5, '0.5× yavaş'], [0.75, '0.75×'], [1, '1× normal'], [1.5, '1.5×'], [2, '2× hızlı'], [3, '3×'], [4, '4× çok hızlı']].map(([v, t]) => `<option value="${v}" ${v === 1 ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label>Döngü<select class="ams-sel" id="avdLoop">${[1, 2, 3, 4, 6].map(n => `<option value="${n}">${n === 1 ? 'Yok' : n + ' kez'}</option>`).join('')}</select></label>
    <label>En-boy (ortadan kırp)<select class="ams-sel" id="avdRatio"><option value="">Olduğu gibi</option><option>16:9</option><option>9:16</option><option>1:1</option><option>4:5</option><option>21:9</option></select></label>
    <label>Renk<select class="ams-sel" id="avdLook"><option value="">Doğal</option><option value="bw">Siyah-beyaz</option><option value="sepia">Sepya</option><option value="warm">Sıcak</option><option value="cool">Soğuk</option><option value="vivid">Canlı</option><option value="cinema">Sinematik</option><option value="fade">Solgun</option></select></label>
    <label>Son kareyi beklet (sn)<select class="ams-sel" id="avdHold"><option value="0">Yok</option><option value="1">1 sn</option><option value="2">2 sn</option><option value="3">3 sn</option><option value="5">5 sn</option></select></label>
    <label>Ses<select class="ams-sel" id="avdAud"><option value="keep">Olduğu gibi</option><option value="mute">Sessiz yap</option></select></label>
    <div class="ams-ved-t"><label style="flex-direction:row;gap:6px;align-items:center"><input type="checkbox" id="avdRev"> Ters çevir</label><label style="flex-direction:row;gap:6px;align-items:center"><input type="checkbox" id="avdFlip"> Ayna (sağ-sol)</label><label style="flex-direction:row;gap:6px;align-items:center"><input type="checkbox" id="avdFade"> Açılış/kapanış solması</label></div>
    <div class="w"><button type="button" class="ams-btn" id="avdMusic">${I('upload', 14)} Müzik / ses dosyası ekle</button> <span id="avdMusicName" class="ams-tip"></span><input type="file" id="avdMusicF" accept="audio/*" hidden></div>
   </div><div class="ams-row" style="margin-top:14px"><button type="button" class="ams-btn acc" id="avdGo">${I('wand', 14)} Düzenle</button><button type="button" class="ams-btn" id="avdX">Kapat</button></div></div></div>`;
  document.body.append(el);
  const v = el.querySelector('#avdV'), q = id => el.querySelector('#' + id);
  v.addEventListener('loadedmetadata', () => { q('avdE').value = (v.duration || 0).toFixed(1); q('avdInfo').textContent = `${v.videoWidth}×${v.videoHeight} · ${(v.duration || 0).toFixed(1)} sn`; });
  let music = '';
  q('avdMusic').onclick = () => q('avdMusicF').click();
  q('avdMusicF').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { q('avdMusicName').textContent = 'Yükleniyor…'; music = await uploadToAiPc(f); q('avdMusicName').textContent = f.name; } catch (err) { q('avdMusicName').textContent = err.message; } };
  q('avdX').onclick = () => el.remove();
  el.addEventListener('click', e => { if (e.target === el) el.remove(); });
  q('avdGo').onclick = async () => {
   const dur = v.duration || 0, vedit = {
    src: name, start: +q('avdS').value || 0, end: +q('avdE').value >= dur - 0.05 ? 0 : (+q('avdE').value || 0), speed: +q('avdSp').value, loop: +q('avdLoop').value, ratio: q('avdRatio').value, look: q('avdLook').value,
    hold: +q('avdHold').value, mute: q('avdAud').value === 'mute', reverse: q('avdRev').checked, flip: q('avdFlip').checked, fade: q('avdFade').checked, audio: music, avol: 0.8,
   };
   el.remove(); openTab('video');
   await runVideoBody({ vedit, concat: [name, name], prompt: '', engine: 'local', duration_sec: 3, quality: 'high', aspect: srcMeta.aspect || '16:9' }, [], 'Video düzenleniyor');
  };
 }
 // chain: “Son kareden devam” ile art arda üretilen parçaların dosya adları (birleştirme için).
 async function runVideoBody(body, chain, title) {
  ACTIVE.video++; busy.video = true; updateVideoGo();
  const concat = Array.isArray(body.concat) && body.concat.length > 1;
  const est = concat ? { sec: 20 + 4 * body.concat.length, key: 'vid:concat', measured: false } : estVideoFor(body);
  const ui = progressCard(title || `${body.duration_sec} sn animasyon · ${body.engine === 'ltx' ? 'LTX-2.5 · ' : ''}${body.quality === 'high' ? 'Yüksek' : 'Taslak'}${chain.length ? ` · ${chain.length + 1}. parça` : ''}`, est, 'video');
  $('amsVQueue').append(ui.el); ui.el.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  let card = null;
  try {
   const res = await runJob('generate-video', body, ui, concat ? 20 : isCV(body.engine) ? 14 : body.engine === 'ltx' ? (body.quality === 'high' ? 100 : 50) : body.quality === 'high' ? 160 : 70, 4000);
   if (res && res.type === 'video') {
    if (!concat) learn(est.key, ui.runSeconds() / (body.duration_sec || 1));
    $('amsVEmpty')?.remove();
    card = videoCard(res, body, concat ? [] : res.filename ? [...chain, res.filename] : []);
    card._chain = concat ? [] : res.filename ? [...chain, res.filename] : [];
    $('amsVResults').prepend(card); card.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    say(body.vedit ? 'Video düzenlendi.' : body.upscale ? 'Video büyütüldü.' : concat ? 'Parçalar tek videoda birleştirildi.' : 'Animasyon hazır.');
   }
  } catch (e) {
   const err = document.createElement('div'); err.className = 'ams-err'; err.innerHTML = `${I('alert', 14)} <b>${body.vedit ? 'Düzenlenemedi' : concat ? 'Birleştirilemedi' : 'Animasyon üretilemedi'}:</b> ${esc(e.message)}${ERRX}`; $('amsVQueue').after(err); setTimeout(() => err.remove(), 120000);
  } finally { ui.done(); ACTIVE.video = Math.max(0, ACTIVE.video - 1); busy.video = ACTIVE.video > 0; updateVideoGo(); window.StudioAI?.refreshStatus?.(); }
  return card;
 }
 async function extendVideo(vid, body, chain, n) {
  const engine = body.engine === 'local' || body.engine === 'ltx' || isCV(body.engine) ? body.engine : resolveVideoEngine();
  let v = vid, ch = chain;
  for (let i = 0; i < n; i++) {
   if (v.readyState < 1) await new Promise((ok, no) => { v.addEventListener('loadedmetadata', ok, { once: true }); setTimeout(() => no(Error('Video yüklenemedi.')), 20000); });
   const f = await grabFrame(v, true), st = await prepImage(f, 1536);
   const card = await runVideoBody({ ...body, engine, image: st.data, end_image: '', seed: randSeed() }, ch);
   if (!card || !card._chain?.length) throw Error(`${i + 1}. parça üretilemedi.`);
   ch = card._chain; v = card.querySelector('video');
  }
  if (ch.length > 1) await runVideoBody({ concat: ch, prompt: '', engine: 'local', duration_sec: 3, quality: body.quality, aspect: body.aspect }, [], `${ch.length} parça birleştiriliyor`);
 }
 function estVideoFor(body) {
  const ltx = body.engine === 'ltx', k = `vid:${ltx ? 'ltx:' : ''}${body.quality}:${body.aspect}`;
  const per = timing[k] || (ltx ? (body.quality === 'high' ? 200 : 60) : body.quality === 'high' ? 420 : 110);
  return { sec: per * (body.duration_sec || 3), key: k, measured: !!timing[k] };
 }
 function grabFrame(video, atEnd) {
  return new Promise((ok, no) => {
   const draw = () => { try { const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight; c.getContext('2d').drawImage(video, 0, 0); ok(c.toDataURL('image/jpeg', 0.95)); } catch (e) { no(e); } };
   if (!atEnd) return draw();
   video.pause();
   const h = () => { video.removeEventListener('seeked', h); draw(); };
   video.addEventListener('seeked', h);
   video.currentTime = Math.max(0, (video.duration || 0) - 0.06);
  });
 }
 function videoCard(res, body, chain = []) {
  const m = res.meta || {}, isMp4 = /^data:video/.test(res.video), local = !isCV(body.engine) && !m.cloud;
  const el = document.createElement('div'); el.className = 'ams-res';
  const canNext = isMp4 && !body.concat;
  el.innerHTML = `<div class="ams-res-media" style="cursor:default">${isMp4 ? `<video src="${res.video}" controls loop playsinline></video>` : `<img src="${res.video}" alt="">`}</div>
   <div class="ams-res-body">
    <div class="ams-meta">${m.engine || m.engine_label ? `<span>${esc(m.engine_label || m.engine)}</span>` : ''}${m.width ? `<span>${m.width}×${m.height}</span>` : ''}<span>${m.duration || body.duration_sec || '?'} sn${m.fps ? ` · ${m.fps} fps` : ''}</span>${m.sound ? `<span>${I('wave', 12)} sesli</span>` : ''}${chain.length > 1 ? `<span>${chain.length}. parça</span>` : ''}<span>${fmtSec(res.sec || 0)}</span>${m.seed != null ? `<span>#${esc(m.seed)}</span>` : ''}</div>
    ${(res.notes || []).map(n => `<div class="ams-note">${I('info', 13)} ${esc(n)}</div>`).join('')}
    ${body.prompt ? `<div class="ams-res-prompt">${esc(body.prompt)}</div>` : ''}
    <div class="ams-acts ams-vacts">
     ${canNext ? `<button type="button" class="ams-btn acc" data-a="cont" title="Son kareden devam eden yeni parçayı hemen üret (aynı tarif ve ayarlar)">${I('arrowRight', 14)} Devam et</button>` : ''}
     ${canNext && local ? `<button type="button" class="ams-btn" data-a="ext" title="Son kareden art arda yeni parçalar üretir ve hepsini tek videoda birleştirir">${I('plus', 14)} Uzat</button>` : ''}
     ${canNext && local && chain.length > 1 ? `<button type="button" class="ams-btn" data-a="join" title="${chain.length} parçayı tek videoda birleştir">${I('video', 14)} Birleştir (${chain.length})</button>` : ''}
     <span class="sp"></span>
     <button type="button" class="ams-ib" data-a="dl" title="İndir">${I('download', 15)}</button>
     ${canNext ? `<button type="button" class="ams-ib" data-a="next" title="Son kareyi forma al (hareketi değiştirip kendin üret)">${I('pen', 15)}</button><button type="button" class="ams-ib" data-a="frame" title="Şu anki kareyi Görsel Stüdyosuna gönder">${I('image', 15)}</button>` : ''}
     ${isMp4 && local && res.filename ? `<button type="button" class="ams-ib" data-a="vedit" title="Düzenle: kırp, hız, ters, döngü, ses, renk">${I('scissors', 15)}</button>` : ''}
     ${isMp4 && local && res.filename ? `<button type="button" class="ams-ib" data-a="vup" title="Çözünürlüğü artır (FHD / 2K / 4K)">${I('upscale', 15)}</button>` : ''}
     ${!body.concat && body.quality !== 'high' ? `<button type="button" class="ams-ib" data-a="hq" title="Aynı tohum ve ayarlarla Yüksek kalitede üret">${I('gauge', 15)}</button>` : ''}
     <button type="button" class="ams-ib danger" data-a="del" title="Sil">${I('trash', 15)}</button>
    </div>
   </div>`;
  const vid = el.querySelector('video');
  el.querySelector('.ams-acts').addEventListener('click', async e => {
   const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
   try {
    if (a === 'dl') download(res.video, res.filename);
    if (a === 'cont') {
     const f = await grabFrame(vid, true), st = await prepImage(f, 1536);
     const engine = body.engine === 'local' || body.engine === 'ltx' || isCV(body.engine) ? body.engine : resolveVideoEngine();
     await runVideoBody({ ...body, engine, image: st.data, end_image: '', seed: randSeed() }, chain);
    }
    if (a === 'ext') {
     const btn = e.target.closest('[data-a]'); document.getElementById('amsExtPop')?.remove();
     const pop = document.createElement('div'); pop.id = 'amsExtPop'; const r = btn.getBoundingClientRect(), d = body.duration_sec || 3;
     pop.style.cssText = `position:fixed;z-index:9999;left:${Math.max(8, Math.min(innerWidth - 230, r.left))}px;top:${Math.min(innerHeight - 150, r.bottom + 6)}px;background:#12151d;border:1px solid #232a38;border-radius:10px;padding:6px;display:grid;gap:4px;width:220px;box-shadow:0 12px 30px rgba(0,0,0,.5)`;
     pop.innerHTML = [1, 2, 3, 4].map(n => `<button type="button" class="ams-btn" data-n="${n}" style="justify-content:flex-start">+${n} parça · toplam ≈ ${(chain.length + n) * d} sn</button>`).join('');
     document.body.append(pop);
     const close = ev => { if (!pop.contains(ev.target)) { pop.remove(); document.removeEventListener('mousedown', close, true); } };
     setTimeout(() => document.addEventListener('mousedown', close, true), 0);
     pop.onclick = ev => { const n = +ev.target.closest('[data-n]')?.dataset.n; if (!n) return; pop.remove(); document.removeEventListener('mousedown', close, true); extendVideo(vid, body, chain, n).catch(er => say('Uzatılamadı: ' + er.message)); };
    }
    if (a === 'vedit') openVideoEdit(res.video, res.filename, { aspect: body.aspect });
    if (a === 'vup') { const target = await pickSize(e.target.closest('[data-a]'), Math.max(m.width || 0, m.height || 0)); if (target) await runVideoBody({ upscale: res.filename, target, prompt: '', engine: 'local', duration_sec: 3, quality: body.quality, aspect: body.aspect, concat: [res.filename, res.filename] }, [], `Video büyütülüyor · ${UP_SIZES.find(x => x[0] === target)[1]}`); }
    if (a === 'join') await runVideoBody({ concat: chain, prompt: '', engine: 'local', duration_sec: 3, quality: body.quality, aspect: body.aspect }, [], `${chain.length} parça birleştiriliyor`);
    if (a === 'next') { const f = await grabFrame(vid, true); V.start = { ...(await prepImage(f, 1536)), name: 'son-kare.jpg' }; V.mode = 'i2v'; paintVideo(); $('amsVPrompt').focus(); say('Son kare yeni animasyonun başlangıcı yapıldı; devam hareketini yazın.'); window.scrollTo?.(0, 0); }
    if (a === 'frame') { const f = await grabFrame(vid, false); addReference(f, 'video-karesi.jpg'); }
    if (a === 'hq') {
     V.quality = 'high'; V.aspect = body.aspect; V.duration = body.duration_sec; V.speed = body.speed; if (body.engine === 'ltx') V.engine = 'ltx'; if ('sound' in body) V.sound = !!body.sound;
     $('amsVSeed').value = body.seed ?? ''; $('amsVPrompt').value = body.prompt || ''; $('amsVCam').value = body.camera_pose || 'Auto'; $('amsVStyle').value = body.style || '';
     paintVideo(); say('Aynı tohum ve ayarlar yüklendi, Yüksek kalite seçildi. Başlangıç karesini kontrol edip üretin.');
    }
    if (a === 'del') { if (res.filename) deleteRemote(res.filename, el); else el.remove(); }
   } catch (err) { say('İşlem yapılamadı: ' + err.message); }
  });
  return el;
 }
 async function setVideoStart(data, name) {
  try { V.start = { ...(await prepImage(data, 1536)), name: name || 'baslangic.png' }; V.mode = 'i2v'; paintVideo(); openTab('video'); say('Görsel, animasyonun başlangıç karesi yapıldı.'); }
  catch (e) { say(e.message); }
 }

 // =================================================================== 3D STUDIO
 function mount3d(panel) {
  panel.innerHTML = `<div class="ams" id="ams3d">
  <div class="ams-head" id="ams3dTop"><div class="ams-h"><div class="ams-h-ic">${I('cube', 19)}</div><div><h3>3D Stüdyosu</h3><p>Tek bir nesnenin fotoğrafından dokulu 3D model (.GLB) üretir ya da kendi 3D modelinizi (GLB, OBJ, FBX, STL…) açıp istediğiniz açıdan şeffaf PNG alır. Modeli döndürüp inceleyin, indirin; Blender, Cinema 4D, After Effects ve web için kullanın.</p></div></div><div class="ams-caps"></div><div class="ams-ban" style="flex-basis:100%"></div></div>
  <div class="ams-grid">
   <div>
    <div class="ams-card"><h4>Kendi 3D modelin <small style="color:var(--k-dim);font-weight:500">görüntüle · PNG al</small></h4>
     <div class="ams-slot" id="ams3dOwn" style="aspect-ratio:auto;min-height:78px"><input type="file" accept=".glb,.gltf,.obj,.fbx,.stl,.ply" hidden><div class="ams-slot-empty"><b>${I('cube', 20)}</b><span>3D model aç</span><small>GLB · GLTF · OBJ · FBX · STL · PLY — tıkla ya da sürükle</small></div></div>
     <p style="margin:8px 0 0;color:var(--k-dim);font-size:11.5px;line-height:1.5">Model yalnız bu tarayıcıda açılır, sunucuya yüklenmez. Açıyı ayarlayıp şeffaf PNG indirin.</p></div>
    <div class="ams-card"><h4>Metinden 3D <small>tarif → görsel → model</small></h4>
     <textarea class="ams-ta" id="ams3dTxt" rows="2" maxlength="400" placeholder="Örn: eski pirinç gemici feneri / ahşap oyuncak at / fütüristik kask" style="width:100%"></textarea>
     <button type="button" class="ams-btn acc" id="ams3dTxtGo" style="width:100%;justify-content:center;margin-top:8px">${I('sparkles', 14)} Tariften 3D üret</button>
     <small style="display:block;margin-top:6px;color:var(--k-dim);font-size:11.5px;line-height:1.45">Önce nesnenin sade fonlu görseli üretilir (~30 sn), sonra 3D modele çevrilir. Görseli beğenmezsen aşağıdaki kutudan değiştirip yeniden üretebilirsin.</small></div>
    <div class="ams-card"><h4>Nesne fotoğrafı</h4><div class="ams-slots one" id="ams3dSlot"></div></div>
    <div class="ams-card"><h4>Malzeme / PBR <small>doku haritaları · patina</small></h4>
     <p style="margin:0 0 8px;color:var(--k-mut);font-size:12px;line-height:1.5">Bir fotoğraftan ya da tariften albedo, normal, yükseklik, pürüzlülük, metalik ve AO haritaları çıkarır; pas, bakır yeşili, kir gibi patina ekler; dikişsiz hazırlar.</p>
     <button type="button" class="ams-btn" id="ams3dMat" style="width:100%;justify-content:center">${I('layers', 14)} Malzeme stüdyosunu aç</button></div>
    <div class="ams-card" id="ams3dMvCard"><h4>Çok açılı <small>isteğe bağlı · daha doğru model</small></h4>
     <p style="margin:0 0 8px;color:var(--k-mut);font-size:12px;line-height:1.5">Aynı nesnenin başka açılardan fotoğrafları varsa ekleyin: arka ve yanlar tahmin edilmez, fotoğraftan alınır. Yukarıdaki fotoğraf <b>ön</b> sayılır; en az bir açı daha ekleyin.</p>
     <div id="ams3dMv" style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px"></div>
     <small id="ams3dMvNote" style="display:block;margin-top:8px;color:var(--k-dim);font-size:11.5px;line-height:1.45"></small>
     <button type="button" class="ams-btn" id="ams3dVid" style="width:100%;justify-content:center;margin-top:10px">${I('video', 14)} Videodan 3D (kişi / nesne)</button><input type="file" id="ams3dVidIn" accept="video/*" hidden>
     <small style="display:block;margin-top:6px;color:var(--k-dim);font-size:11.5px;line-height:1.45">Kişinin ya da nesnenin etrafında dönülerek çekilmiş (ya da kendi etrafında döndüğü) bir videodan ön, sol, arka, sağ kareleri seçin; model bu açılardan üretilir.</small></div>
    <div class="ams-card"><h4>Hazırlık</h4><label style="display:flex;gap:8px;align-items:flex-start;font-size:12.5px;color:var(--k-txt);cursor:pointer;line-height:1.45"><input type="checkbox" id="ams3dClean" checked style="margin-top:2px"><span>Arka planı otomatik sil <small style="display:block;color:var(--k-dim)">Önerilir: fotoğraftaki bina, kalabalık ve zemin modele karışmaz; yalnız öndeki kişi ya da nesne 3D yapılır (+10–20 sn).</small></span></label></div><div class="ams-card"><h4>İyi sonuç için</h4><ul class="ams-check"><li>Tek nesne, tamamı kadrajda</li><li>Sade veya şeffaf arka plan (PNG)</li><li>Yumuşak, gölgesiz ışık</li><li>Hafif yukarıdan ¾ açı</li><li>Yansıtıcı / şeffaf yüzeylerden kaçının</li></ul></div>
    <div class="ams-card"><h4>Kalite</h4><div class="ams-seg" id="ams3dQ"><button type="button" data-q="draft">${I('bolt', 15)}Taslak<small>256 ızgara · 2K doku</small></button><button type="button" data-q="high">${I('gauge', 15)}Yüksek<small>384 ızgara · 4K doku</small></button></div>
     <details class="ams-adv" style="margin-top:12px"><summary>Gelişmiş</summary><span class="ams-lbl">Tohum (seed)</span><input class="ams-in" id="ams3dSeed" placeholder="42" style="width:100%"></details></div>
    <button type="button" class="ams-go" id="ams3dGo"><span>3D model üret</span>${I('cube', 17)}<small id="ams3dGoSub"></small></button>
    <button type="button" class="ams-btn" id="ams3dSample" style="width:100%;justify-content:center;margin-top:8px">${I('eye', 14)} Örnek modeli görüntüle</button>
   </div>
   <div><div id="ams3dQueue" style="display:grid;gap:10px;margin-bottom:12px"></div><div id="ams3dOut"><div class="ams-empty">${I('cube', 28)}<b>Henüz model yok</b>Bir nesne fotoğrafından model üretin, Görsel Stüdyosu'ndaki bir sonuçtan “3D” ile gönderin ya da soldan kendi 3D modelinizi açın.</div></div></div>
  </div></div>`;
  $('ams3dQ').addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (!b) return; D.quality = b.dataset.q; paint3d(); });
  $('ams3dGo').onclick = () => generate3d(false);
  $('ams3dMat').onclick = () => window.AIMaterial ? window.AIMaterial.open(D.image?.data, D.image?.name) : say('Malzeme stüdyosu yüklenemedi.');
  $('ams3dTxtGo').onclick = text3d;
  $('ams3dVid').onclick = () => $('ams3dVidIn').click();
  $('ams3dVidIn').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) openVideo3d(f); };
  bindOwn3d($('ams3dOwn'));
  $('ams3dSample').onclick = () => generate3d(true);
  paint3d();
 }
 // GLB → SketchUp: Collada (.dae) + doku, ZIP içinde. target > 0 ise köşe kümeleme ile yüz sayısı azaltılır
 // (SketchUp yüz binlerce yüzeyde çok yavaşlar). Yalnız sıkıştırılmamış GLB (Hunyuan3D çıktısı) okunur.
 async function glbRead(src) {
  const buf = await (await fetch(src)).arrayBuffer(), dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546C67) throw Error('GLB dosyası değil.');
  const jl = dv.getUint32(12, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))), bin0 = 20 + jl + 8;
  if ((J.extensionsRequired || []).length) throw Error('Sıkıştırılmış GLB desteklenmiyor.');
  const TYPE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const acc = i => { const a = J.accessors[i], bv = J.bufferViews[a.bufferView], n = TYPE[a.type], ct = a.componentType, sz = ct === 5126 || ct === 5125 ? 4 : ct === 5123 ? 2 : 1, stride = bv.byteStride || sz * n, o = bin0 + (bv.byteOffset || 0) + (a.byteOffset || 0), out = ct === 5126 ? new Float32Array(a.count * n) : new Uint32Array(a.count * n);
   for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) { const p = o + k * stride + c * sz; out[k * n + c] = ct === 5126 ? dv.getFloat32(p, true) : ct === 5125 ? dv.getUint32(p, true) : ct === 5123 ? dv.getUint16(p, true) : dv.getUint8(p); } return out; };
  let P = [], T = [], F = [], hasUV = true, base = 0, tex = null;
  for (const m of J.meshes || []) for (const pr of m.primitives || []) {
   if (pr.mode != null && pr.mode !== 4) continue;
   const pos = acc(pr.attributes.POSITION), uv = pr.attributes.TEXCOORD_0 != null ? acc(pr.attributes.TEXCOORD_0) : null, nv = pos.length / 3, idx = pr.indices != null ? acc(pr.indices) : Uint32Array.from({ length: nv }, (_, i) => i);
   if (!uv) hasUV = false;
   for (let i = 0; i < nv; i++) { P.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); T.push(uv ? uv[i * 2] : 0, uv ? 1 - uv[i * 2 + 1] : 0); }
   for (let i = 0; i < idx.length; i++) F.push(idx[i] + base);
   base += nv;
   const ti = J.materials?.[pr.material]?.pbrMetallicRoughness?.baseColorTexture?.index;
   if (tex == null && ti != null) { const im = J.images?.[J.textures?.[ti]?.source ?? ti]; if (im && im.bufferView != null) { const bv = J.bufferViews[im.bufferView]; tex = { data: new Uint8Array(buf, bin0 + (bv.byteOffset || 0), bv.byteLength), ext: /jpe?g/.test(im.mimeType || '') ? 'jpg' : 'png' }; } }
  }
  if (!F.length) throw Error('Modelde üçgen bulunamadı.');
  return { P, T, F, tex, hasUV };
 }
 // UV haritası: modelin UV açılımını (tel kafes) şeffaf PNG olarak çizer; dokuyla birlikte ZIP verir (Photoshop'ta boyamak için).
 async function glbUvPack(src, filename) {
  const G = await glbRead(src); if (!G.hasUV) throw Error('Bu modelde UV açılımı yok (dokusuz geometri).');
  const S = 4096, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
  x.strokeStyle = '#000'; x.lineWidth = 1; x.beginPath();
  const { T, F } = G; for (let i = 0; i < F.length; i += 3) { const a = F[i] * 2, b = F[i + 1] * 2, d = F[i + 2] * 2; x.moveTo(T[a] * S, (1 - T[a + 1]) * S); x.lineTo(T[b] * S, (1 - T[b + 1]) * S); x.lineTo(T[d] * S, (1 - T[d + 1]) * S); x.closePath(); if (i % 60000 === 0 && i) { x.stroke(); x.beginPath(); } }
  x.stroke();
  const blob = await new Promise(r => c.toBlob(r, 'image/png')), nm = (filename || 'model').replace(/\.[a-z0-9]+$/i, '').replace(/[^\w-]+/g, '_') || 'model';
  const files = [[nm + '-uv-haritasi.png', new Uint8Array(await blob.arrayBuffer())]]; if (G.tex) files.push([nm + '-doku.' + G.tex.ext, G.tex.data]);
  files.push(['OKU-BENI.txt', new TextEncoder().encode('uv-haritasi.png: modelin UV acilimi (4096 px, seffaf zemin).\r\nDoku dosyasini Photoshop / Affinity ile acip UV haritasini ust katman olarak koyun, boyayin; ayni adla kaydedip modelde dokuyu degistirin.\r\n')]);
  if (!window.AIMaterial?._zip) throw Error('ZIP aracı yüklenemedi.');
  return { blob: window.AIMaterial._zip(files), name: nm + '-UV.zip', tris: F.length / 3 };
 }
 async function glbToSketchup(src, filename, target) {
  let { P, T, F, tex, hasUV } = await glbRead(src);
  let nv = P.length / 3;
  if (target > 0 && F.length / 3 > target * 1.15) {
   let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < nv; i++) for (let c = 0; c < 3; c++) { const v = P[i * 3 + c]; if (v < mn[c]) mn[c] = v; if (v > mx[c]) mx[c] = v; }
   const ext = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1;
   let best = null, lo = 8, hi = 400;
   const run = g => { const cell = ext / g, map = new Map(), rem = new Uint32Array(nv), cnt = [], sp = [], st = []; let n = 0;
    for (let i = 0; i < nv; i++) { const key = Math.floor((P[i * 3] - mn[0]) / cell) + ',' + Math.floor((P[i * 3 + 1] - mn[1]) / cell) + ',' + Math.floor((P[i * 3 + 2] - mn[2]) / cell) + (hasUV ? ',' + Math.floor(T[i * 2] * 24) + ',' + Math.floor(T[i * 2 + 1] * 24) : ''); let id = map.get(key); if (id === undefined) { id = n++; map.set(key, id); cnt.push(0); sp.push(0, 0, 0); st.push(0, 0); } rem[i] = id; cnt[id]++; sp[id * 3] += P[i * 3]; sp[id * 3 + 1] += P[i * 3 + 1]; sp[id * 3 + 2] += P[i * 3 + 2]; st[id * 2] += T[i * 2]; st[id * 2 + 1] += T[i * 2 + 1]; }
    const f = []; for (let i = 0; i < F.length; i += 3) { const a = rem[F[i]], b = rem[F[i + 1]], c = rem[F[i + 2]]; if (a !== b && b !== c && a !== c) f.push(a, b, c); }
    for (let i = 0; i < n; i++) { sp[i * 3] /= cnt[i]; sp[i * 3 + 1] /= cnt[i]; sp[i * 3 + 2] /= cnt[i]; st[i * 2] /= cnt[i]; st[i * 2 + 1] /= cnt[i]; }
    return { P: sp, T: st, F: f }; };
   for (let it = 0; it < 7; it++) { const g = Math.round((lo + hi) / 2), r = run(g); if (r.F.length / 3 > target) hi = g; else { lo = g; best = r; } if (hi - lo < 3) break; }
   if (!best) best = run(lo);
   P = best.P; T = best.T; F = best.F; nv = P.length / 3;
  }
  const r5 = v => +v.toFixed(5), nm = (filename || 'model').replace(/\.[a-z0-9]+$/i, '').replace(/[^\w-]+/g, '_') || 'model', tn = nm + '-doku.' + (tex ? tex.ext : 'png');
  const farr = (a, map) => { const o = new Array(a.length); for (let i = 0; i < a.length; i++) o[i] = map(a[i]); return o.join(' '); };
  const dae = `<?xml version="1.0" encoding="utf-8"?>
<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1"><asset><contributor><authoring_tool>StudioDrive AI Studio</authoring_tool></contributor><unit name="meter" meter="1"/><up_axis>Y_UP</up_axis></asset>
${tex ? `<library_images><image id="tex" name="tex"><init_from>${tn}</init_from></image></library_images>` : ''}
<library_effects><effect id="fx"><profile_COMMON>${tex ? '<newparam sid="surf"><surface type="2D"><init_from>tex</init_from></surface></newparam><newparam sid="samp"><sampler2D><source>surf</source></sampler2D></newparam>' : ''}<technique sid="common"><lambert><diffuse>${tex ? '<texture texture="samp" texcoord="UV0"/>' : '<color>0.8 0.8 0.8 1</color>'}</diffuse></lambert></technique></profile_COMMON></effect></library_effects>
<library_materials><material id="mat" name="Model"><instance_effect url="#fx"/></material></library_materials>
<library_geometries><geometry id="geo" name="${nm}"><mesh>
<source id="pos"><float_array id="pos-a" count="${P.length}">${farr(P, r5)}</float_array><technique_common><accessor source="#pos-a" count="${nv}" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common></source>
<source id="uv"><float_array id="uv-a" count="${T.length}">${farr(T, r5)}</float_array><technique_common><accessor source="#uv-a" count="${nv}" stride="2"><param name="S" type="float"/><param name="T" type="float"/></accessor></technique_common></source>
<vertices id="vtx"><input semantic="POSITION" source="#pos"/></vertices>
<triangles material="m" count="${F.length / 3}"><input semantic="VERTEX" source="#vtx" offset="0"/><input semantic="TEXCOORD" source="#uv" offset="0" set="0"/><p>${F.join(' ')}</p></triangles>
</mesh></geometry></library_geometries>
<library_visual_scenes><visual_scene id="scene"><node id="node" name="${nm}"><instance_geometry url="#geo"><bind_material><technique_common><instance_material symbol="m" target="#mat"><bind_vertex_input semantic="UV0" input_semantic="TEXCOORD" input_set="0"/></instance_material></technique_common></bind_material></instance_geometry></node></visual_scene></library_visual_scenes>
<scene><instance_visual_scene url="#scene"/></scene></COLLADA>
`;
  const files = [[nm + '.dae', new TextEncoder().encode(dae)]]; if (tex) files.push([tn, tex.data]);
  files.push(['OKU-BENI.txt', new TextEncoder().encode('SketchUp: Dosya > Ice Aktar > COLLADA (*.dae) secip ' + nm + '.dae dosyasini acin.\r\nDoku dosyasi (' + tn + ') .dae ile ayni klasorde kalmali.\r\nBirim metre; model yaklasik 1 m boyundadir, Olcek araciyla boyutlandirin.\r\n')]);
  if (!window.AIMaterial?._zip) throw Error('ZIP aracı yüklenemedi.');
  return { blob: window.AIMaterial._zip(files), name: nm + '-SketchUp.zip', tris: F.length / 3 };
 }
 function openVideo3d(file) {
  document.getElementById('amsV3d')?.remove();
  const url = URL.createObjectURL(file), ov = document.createElement('div'); ov.id = 'amsV3d';
  const SL = [['front', 'Ön'], ['left', 'Sol'], ['back', 'Arka'], ['right', 'Sağ']], pick = {};
  ov.style.cssText = 'position:fixed;inset:0;z-index:9998;background:rgba(5,5,6,.94);display:flex;align-items:center;justify-content:center;padding:14px;color:#e5e7eb;font-family:Inter,system-ui,sans-serif';
  const bs = 'background:#1b2130;border:1px solid #2b3446;color:#e5e7eb;border-radius:9px;padding:8px 12px;font:inherit;font-size:12.5px;cursor:pointer';
  ov.innerHTML = `<div style="background:#12151d;border:1px solid #232a38;border-radius:14px;max-width:980px;width:100%;max-height:94vh;overflow:auto;padding:16px;display:grid;gap:12px">
   <div style="display:flex;justify-content:space-between;align-items:center"><h3 style="margin:0;font-size:16px">Videodan 3D — açıları seç</h3><button type="button" data-x style="${bs}">Kapat</button></div>
   <div style="font-size:12px;color:#94a3b8;line-height:1.5">Videoyu kaydırıp kişinin/nesnenin tam <b>önden</b>, <b>soldan</b>, <b>arkadan</b> ve <b>sağdan</b> göründüğü anlarda ilgili düğmeye basın. En az ön + bir açı gerekir. “Otomatik” videoyu dört eşit parçaya böler (tam bir tur dönen videolar için).</div>
   <video src="${url}" muted playsinline preload="auto" style="width:100%;max-height:46vh;background:#000;border-radius:10px"></video>
   <input type="range" min="0" max="1000" value="0" style="width:100%">
   <div style="display:flex;gap:8px;flex-wrap:wrap">${SL.map(([k, l]) => `<button type="button" data-k="${k}" style="${bs}">${l} olarak al</button>`).join('')}<button type="button" data-auto style="${bs}">Otomatik (tam tur)</button></div>
   <div data-th style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px">${SL.map(([k, l]) => `<div style="text-align:center;font-size:11.5px;color:#94a3b8"><div data-t="${k}" style="aspect-ratio:1;background:#0d1017;border:1px dashed #2b3446;border-radius:10px;background-size:contain;background-repeat:no-repeat;background-position:center"></div>${l}</div>`).join('')}</div>
   <div style="display:flex;gap:8px;justify-content:flex-end;align-items:center"><span data-msg style="font-size:12px;color:#fcd34d;margin-right:auto"></span><button type="button" data-ok style="${bs};background:#2563eb;border-color:#2563eb;color:#fff">Açıları kullan ve 3D üret</button></div></div>`;
  document.body.append(ov);
  const v = ov.querySelector('video'), r = ov.querySelector('input[type=range]'), msg = t => { ov.querySelector('[data-msg]').textContent = t; };
  const close = () => { URL.revokeObjectURL(url); ov.remove(); };
  ov.querySelector('[data-x]').onclick = close;
  const seek = t => new Promise(ok => { const h = () => { v.removeEventListener('seeked', h); ok(); }; v.addEventListener('seeked', h); v.currentTime = Math.max(0, Math.min((v.duration || 1) - 0.05, t)); setTimeout(ok, 2500); });
  const grab = () => { const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0); return c.toDataURL('image/jpeg', 0.93); };
  const setPick = (k, data) => { pick[k] = data; ov.querySelector(`[data-t="${k}"]`).style.backgroundImage = `url(${data})`; };
  r.oninput = () => { if (v.duration) v.currentTime = v.duration * r.value / 1000; };
  v.addEventListener('error', () => msg('Bu video tarayıcıda açılamadı (MP4 / H.264 deneyin).'));
  ov.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { if (!v.videoWidth) return msg('Video henüz yüklenmedi.'); try { setPick(b.dataset.k, grab()); msg(''); } catch (e) { msg(e.message); } });
  ov.querySelector('[data-auto]').onclick = async () => { if (!v.duration) return msg('Video henüz yüklenmedi.'); const d = v.duration; for (const [i, [k]] of SL.entries()) { await seek(d * i / 4 + 0.02); setPick(k, grab()); } msg('Dört açı alındı; yanlış olanı elle değiştirebilirsiniz.'); };
  ov.querySelector('[data-ok]').onclick = async () => {
   if (!pick.front) return msg('Önce “Ön” karesini seçin.'); if (!pick.left && !pick.back && !pick.right) return msg('En az bir açı daha seçin.');
   try {
    const base = (file.name || 'video').replace(/\.[a-z0-9]+$/i, '').slice(0, 40);
    D.image = { ...(await prepImage(pick.front, 1024, true)), name: base + '-on.png' }; D.views = { left: null, back: null, right: null };
    for (const k of ['left', 'back', 'right']) if (pick[k]) D.views[k] = { ...(await prepImage(pick[k], 1024, true)), name: base + '-' + k + '.png' };
    close(); paint3d();
    if (!mvCap()) return say('Çok açılı model AI PC’de kurulu değil; yalnız ön kareden üretilecek. “3D model üret”e basın.');
    await generate3d(false);
   } catch (e) { msg(e.message); }
  };
 }
 async function text3d() {
  const q = ($('ams3dTxt')?.value || '').trim(); if (!q) return say('Önce nesneyi tarif edin.');
  const btn = $('ams3dTxtGo'); if (btn.disabled) return; btn.disabled = true;
  try {
   const full = `${q}, single object, full object in frame, centered, three-quarter view, plain white studio background, soft even lighting, no shadow on background, product photo, highly detailed, no text`;
   const res = await runImageJob({ histPrompt: q, mode: 't2i', prompt: full, images: [], style: 'free', era: 'modern', detail: 'high', quality: 'draft', estq: 'draft', engine: 'auto', width: 1024, height: 1024, seed: Math.floor(Math.random() * 900000000) + 10000000 }, $('ams3dQueue'), 'Metinden 3D: görsel');
   if (!res?.image) throw Error('Görsel üretilemedi.');
   D.image = { ...(await prepImage(res.image, 1024, true)), name: (q.slice(0, 40).replace(/[^\wığüşöçİĞÜŞÖÇ -]/g, '') || 'nesne') + '.png' }; D.views = { left: null, back: null, right: null };
   const c = $('ams3dClean'); if (c) c.checked = true;
   paint3d(); await generate3d(false);
  } catch (e) { say('Metinden 3D olmadı: ' + e.message); } finally { btn.disabled = false; }
 }
 function paint3d() {
  const mv = $('ams3dMv');
  if (mv) {
   mv.innerHTML = MV.map(([k, l]) => `<div class="ams-slot ${D.views[k] ? 'filled' : ''}" data-v="${k}"><input type="file" accept="image/*" hidden>${slotInner(D.views[k], l, 'Ekle')}</div>`).join('');
   mv.querySelectorAll('.ams-slot').forEach(el => { const k = el.dataset.v; bindSlot(el, async f => { try { D.views[k] = await fileToRef(f, 1024, true); paint3d(); } catch (e) { say(e.message); } }); el.querySelector('.ams-slot-x')?.addEventListener('click', e => { e.stopPropagation(); D.views[k] = null; paint3d(); }); });
   $('ams3dMvNote').textContent = !mvCap() ? 'Çok açılı model AI PC’de henüz kurulu değil; tek fotoğrafla üretilir.' : mvOn() ? `Çok açılı üretim: ön + ${MV.filter(([k]) => D.views[k]).map(([, l]) => l.toLowerCase()).join(', ')}.` : 'Açılar boşsa tek fotoğraftan üretilir.';
  }
  document.querySelectorAll('#ams3dQ button').forEach(b => b.classList.toggle('active', b.dataset.q === D.quality));
  const w = $('ams3dSlot'); if (!w) return;
  w.innerHTML = `<div class="ams-slot req ${D.image ? 'filled' : ''}"><input type="file" accept="image/*" hidden>${slotInner(D.image, 'Nesne fotoğrafı', 'PNG şeffaf arka plan idealdir', true)}</div>`;
  const el = w.firstChild;
  bindSlot(el, async f => { try { D.image = await fileToRef(f, 1024, true); paint3d(); } catch (e) { say(e.message); } });
  el.querySelector('.ams-slot-x')?.addEventListener('click', e => { e.stopPropagation(); D.image = null; paint3d(); });
  update3dGo();
 }
 function update3dGo() {
  const go = $('ams3dGo'); if (!go) return;
  const err = !online ? 'AI PC çevrimdışı' : caps.agent && 'hy3d' in caps && !caps.hy3d ? 'Hunyuan3D AI PC’de kurulu değil' : !D.image ? 'Nesne fotoğrafı ekleyin' : '';
  go.disabled = !!err;
  go.firstChild.textContent = (busy.d3 ? 'Sıraya ekle · ' : '') + '3D model üret' + (ACTIVE.d3 ? ` (${ACTIVE.d3} iş sürüyor)` : '');
  $('ams3dGoSub').textContent = err || `${D.quality === 'high' ? 'Yüksek' : 'Taslak'} · yaklaşık ${fmtSec(est3d().sec)}`;
 }
 async function generate3d(sample) {
  if (!sample && !D.image) return;
  ACTIVE.d3++; busy.d3 = true; update3dGo();
  const est = sample ? { sec: 5, key: '', measured: false } : est3d();
  const ui = progressCard(sample ? 'Örnek model' : `3D model · ${D.quality === 'high' ? 'Yüksek' : 'Taslak'}`, est, 'cube');
  $('ams3dQueue').append(ui.el);
  try {
   const seedIn = $('ams3dSeed').value.trim();
   // Arka planı dolu fotoğraflarda Hunyuan3D sahnenin tamamını tek nesne sanıp bozuk model verir: önce arka plan silinir.
   let src = sample ? null : D.image.data;
   if (!sample && !(mvOn() && mvCap()) && $('ams3dClean')?.checked && !D.image.cut && !(caps.agent && 'rmbg' in caps && !caps.rmbg)) {
    try {
     const cut = await runJob('generate-image', { mode: 'rmbg', prompt: '', images: [src], style: 'free', era: 'modern', detail: '', quality: 'high', engine: 'auto', width: D.image.w || 1024, height: D.image.h || 1024, seed: 1 }, ui, 20, 2000);
     if (ui.cancelled) return;
     if (cut?.image) { src = cut.image; D.image.cutData = src; }
    } catch (e) { say('Arka plan silinemedi, fotoğraf olduğu gibi kullanılıyor: ' + e.message); }
   }
   const body = sample ? { sample: true } : { image: src, name: D.image.name, quality: D.quality, seed: seedIn && !isNaN(seedIn) ? +seedIn : 42 };
   // Çok açılı: fotoğraflar olduğu gibi gider; arka planı AI PC her açı için kendisi siler ve ortalar.
   if (!sample && mvOn() && mvCap()) { body.image = D.image.data; body.views = { front: D.image.data }; for (const [k] of MV) if (D.views[k]) body.views[k] = D.views[k].data; }
   const res = await runJob('generate-3d', body, ui, 75, 3000);
   if (res && res.type === '3d') { if (!sample) learn(est.key, ui.runSeconds()); show3d(res); }
  } catch (e) { $('ams3dOut').innerHTML = `<div class="ams-err">${I('alert', 14)} <b>3D model üretilemedi:</b> ${esc(e.message)}${ERRX}</div>`; }
  finally { ui.done(); ACTIVE.d3 = Math.max(0, ACTIVE.d3 - 1); busy.d3 = ACTIVE.d3 > 0; update3dGo(); window.StudioAI?.refreshStatus?.(); }
 }
 function show3d(res) {
  const out = $('ams3dOut'); if (!out) return;
  const m = res.meta || {};
  out.innerHTML = `<div class="ams-res"><div style="padding:10px;position:relative">
    <model-viewer class="ams-viewer" id="ams3dViewer" src="${res.glb}" camera-controls auto-rotate shadow-intensity="1" exposure="1" environment-image="neutral" touch-action="pan-y" ar alt="3D model"></model-viewer></div>
   <div class="ams-res-body">
    <div class="ams-meta"><span>${esc(res.filename)}</span>${res.is_sample ? '<span>Örnek</span>' : ''}${m.quality ? `<span>${m.quality === 'high' ? 'Yüksek' : 'Taslak'}</span>` : ''}${m.textured === false ? '<span>Dokusuz</span>' : ''}<span>${fmtSec(res.sec || 0)}</span></div>
    ${(res.notes || []).map(n => `<div class="ams-note">${I('info', 13)} ${esc(n)}</div>`).join('')}
    <div class="ams-row"><label class="ams-row" style="gap:6px;font-size:12px;color:#cbd5e1"><input type="checkbox" id="ams3dRot" checked> Otomatik dön</label>
     <label class="ams-row" style="gap:6px;font-size:12px;color:#cbd5e1">Pozlama <input type="range" id="ams3dExp" min="0.3" max="2.5" step="0.1" value="1"></label>
     <button type="button" class="ams-btn" id="ams3dBg">${I('contrast', 14)} Önizleme zemini</button></div>
    <div class="ams-row" id="ams3dCams" style="gap:6px;flex-wrap:wrap"><span class="ams-lbl" style="margin:0">Açı</span>${[['0deg 75deg 105%', 'Ön'], ['90deg 75deg 105%', 'Sağ'], ['180deg 75deg 105%', 'Arka'], ['-90deg 75deg 105%', 'Sol'], ['0deg 0deg 105%', 'Üst'], ['35deg 60deg 105%', '¾']].map(([o, l]) => `<button type="button" class="ams-btn" data-orbit="${o}">${l}</button>`).join('')}</div>
    <div class="ams-png"><span class="ams-lbl" style="margin:0 0 6px">Şeffaf PNG — görüntüleyicideki açıdan</span>
     <div class="ams-row"><select class="ams-sel" id="ams3dPngSize" title="Çıktı boyutu"><option value="0">Ekran boyutu</option><option value="2048" selected>2048 px</option><option value="4096">4096 px</option></select>
      <label class="ams-row" style="gap:6px;font-size:12px;color:var(--k-mut)"><input type="checkbox" id="ams3dPngShadow"> Zemin gölgesi</label>
      <button type="button" class="ams-btn acc" id="ams3dPng">${I('image', 14)} PNG indir</button></div></div>
    <div class="ams-acts"><button type="button" class="ams-btn" id="ams3dDl">${I('download', 14)} GLB indir</button><button type="button" class="ams-btn acc" id="ams3dSkp" title="SketchUp: Dosya → İçe Aktar → COLLADA (.dae). Doku dosyası aynı klasörde kalmalı.">${I('cube', 14)} SketchUp (DAE)</button> <button type="button" class="ams-btn" id="ams3dUv" title="Modelin UV açılımı (tel kafes PNG) + doku dosyası: Photoshop’ta boyamak için">UV haritası</button><button type="button" class="ams-btn" id="ams3dSkpF" title="Tüm ayrıntı (yüz sayısı çok yüksek; SketchUp yavaşlayabilir)">DAE · tam ayrıntı</button>${!res.is_sample && !res.local ? '<button type="button" class="ams-btn danger" id="ams3dDel">Sil</button>' : ''}</div>
   </div></div>`;
  const mv = $('ams3dViewer');
  $('ams3dRot').onchange = e => { if (e.target.checked) mv.setAttribute('auto-rotate', ''); else mv.removeAttribute('auto-rotate'); };
  $('ams3dExp').oninput = e => mv.setAttribute('exposure', e.target.value);
  $('ams3dBg').onclick = () => mv.classList.toggle('light');
  $('ams3dCams').onclick = e => { const b = e.target.closest('[data-orbit]'); if (!b) return; $('ams3dRot').checked = false; mv.removeAttribute('auto-rotate'); mv.cameraOrbit = b.dataset.orbit; mv.fieldOfView = 'auto'; mv.jumpCameraToGoal?.(); };
  $('ams3dDl').onclick = () => download(res.glb, res.filename);
  const skp = async (target, btn) => { if (btn.disabled) return; btn.disabled = true; say('SketchUp paketi hazırlanıyor…'); try { await new Promise(r => setTimeout(r, 30)); const out = await glbToSketchup(res.glb, res.filename, target); const u = URL.createObjectURL(out.blob); download(u, out.name); setTimeout(() => URL.revokeObjectURL(u), 60000); say(`SketchUp paketi indirildi: ${out.tris.toLocaleString('tr-TR')} üçgen. ZIP’i açın → SketchUp: Dosya → İçe Aktar → .dae`); } catch (e) { say('SketchUp çıktısı alınamadı: ' + e.message); } finally { btn.disabled = false; } };
  $('ams3dSkp').onclick = e => skp(40000, e.currentTarget);
  $('ams3dSkpF').onclick = e => skp(0, e.currentTarget);
  $('ams3dUv').onclick = async e => { const btn = e.currentTarget; if (btn.disabled) return; btn.disabled = true; say('UV haritası hazırlanıyor…'); try { await new Promise(r => setTimeout(r, 30)); const out = await glbUvPack(res.glb, res.filename); const u = URL.createObjectURL(out.blob); download(u, out.name); setTimeout(() => URL.revokeObjectURL(u), 60000); say('UV haritası + doku indirildi (ZIP).'); } catch (er) { say('UV haritası alınamadı: ' + er.message); } finally { btn.disabled = false; } };
  $('ams3dPng').onclick = async () => {
   const btn = $('ams3dPng'); btn.disabled = true;
   try { await snapPng(mv, +$('ams3dPngSize').value, $('ams3dPngShadow').checked, (res.filename || 'model').replace(/\.[^.]+$/, '')); }
   catch (e) { say('PNG alınamadı: ' + e.message); }
   finally { btn.disabled = false; }
  };
  if ($('ams3dDel')) $('ams3dDel').onclick = () => deleteRemote(res.filename, out.firstElementChild);
 }
 // model-viewer tuvali şeffaftır (skybox yok): o anki kamera açısı arka plansız PNG olarak alınır.
 // Büyük çıktı için görüntüleyici geçici olarak büyütülür (kapsayıcı kırpar, düzen kaymaz).
 async function snapPng(mv, longEdge, shadow, base) {
  if (!mv || typeof mv.toBlob !== 'function') throw new Error('3D görüntüleyici hazır değil.');
  const wrap = mv.parentElement, rect = mv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  const keep = { rot: mv.hasAttribute('auto-rotate'), shadow: mv.getAttribute('shadow-intensity'), w: mv.style.width, h: mv.style.height, wrapH: wrap.style.height, wrapO: wrap.style.overflow };
  mv.removeAttribute('auto-rotate');
  if (!shadow) mv.setAttribute('shadow-intensity', '0');
  if (longEdge) {
   const k = longEdge / (Math.max(rect.width, rect.height) * dpr);
   wrap.style.height = wrap.offsetHeight + 'px'; wrap.style.overflow = 'hidden';
   mv.style.width = Math.round(rect.width * k) + 'px'; mv.style.height = Math.round(rect.height * k) + 'px';
  }
  try {
   await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); await sleep(450);
   const blob = await mv.toBlob({ mimeType: 'image/png' });
   const url = URL.createObjectURL(blob);
   const a = document.createElement('a'); a.href = url; a.download = `${base}-${Date.now()}.png`; document.body.append(a); a.click(); a.remove();
   setTimeout(() => URL.revokeObjectURL(url), 4000);
   say('Şeffaf PNG indirildi.');
  } finally {
   mv.style.width = keep.w; mv.style.height = keep.h; wrap.style.height = keep.wrapH; wrap.style.overflow = keep.wrapO;
   if (keep.shadow != null) mv.setAttribute('shadow-intensity', keep.shadow);
   if (keep.rot && $('ams3dRot')?.checked) mv.setAttribute('auto-rotate', '');
  }
 }
 // Kendi 3D modelin: GLB/GLTF doğrudan; OBJ/FBX/STL/PLY tarayıcıda three.js ile GLB'ye çevrilir (sunucuya gitmez).
 let own3dUrl = null;
 function bindOwn3d(el) {
  if (!el) return;
  const input = el.querySelector('input');
  el.addEventListener('click', () => input.click());
  input.addEventListener('change', () => { if (input.files[0]) openOwn3d(input.files[0]); input.value = ''; });
  el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('drag'); });
  el.addEventListener('dragleave', () => el.classList.remove('drag'));
  el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('drag'); const f = e.dataTransfer.files[0]; if (f) openOwn3d(f); });
 }
 async function openOwn3d(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (!['glb', 'gltf', 'obj', 'fbx', 'stl', 'ply'].includes(ext)) return say('Desteklenen biçimler: GLB, GLTF, OBJ, FBX, STL, PLY.');
  if (file.size > 400 * 1048576) return say('Dosya çok büyük (en fazla 400 MB).');
  say(ext === 'glb' || ext === 'gltf' ? 'Model açılıyor…' : 'Model GLB’ye çevriliyor…');
  try {
   let blob = file;
   if (!['glb', 'gltf'].includes(ext)) blob = await convertTo3dGlb(file, ext);
   if (own3dUrl) URL.revokeObjectURL(own3dUrl);
   own3dUrl = URL.createObjectURL(blob);
   show3d({ type: '3d', glb: own3dUrl, filename: file.name.replace(/\.[^.]+$/, '') + '.glb', sec: 0, meta: {}, local: true, notes: ext === 'obj' ? ['OBJ malzeme (.mtl) dosyası olmadan gri gösterilir.'] : (ext === 'gltf' ? ['GLTF dışarıdaki dokulara bağlıysa dokular görünmeyebilir; tek dosya için GLB kullanın.'] : []) });
   $('ams3dOut')?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  } catch (e) { say('Model açılamadı: ' + e.message); }
 }
 async function convertTo3dGlb(file, ext) {
  const V = '0.170.0', base = `https://esm.sh/three@${V}`;
  const [THREE, L, X] = await Promise.all([
   import(base),
   import(`${base}/examples/jsm/loaders/${{ obj: 'OBJLoader', fbx: 'FBXLoader', stl: 'STLLoader', ply: 'PLYLoader' }[ext]}.js`),
   import(`${base}/examples/jsm/exporters/GLTFExporter.js`),
  ]).catch(() => { throw new Error('3D dönüştürücü yüklenemedi (internet bağlantısını kontrol edin).'); });
  let obj;
  if (ext === 'obj') obj = new L.OBJLoader().parse(await file.text());
  else if (ext === 'fbx') obj = new L.FBXLoader().parse(await file.arrayBuffer(), '');
  else {
   const geo = (ext === 'stl' ? new L.STLLoader() : new L.PLYLoader()).parse(await file.arrayBuffer());
   if (!geo.attributes.normal) geo.computeVertexNormals();
   const mat = new THREE.MeshStandardMaterial({ color: 0xbfc4cc, roughness: 0.55, metalness: 0.05, vertexColors: !!geo.attributes.color });
   obj = new THREE.Mesh(geo, mat);
  }
  obj.traverse(o => { if (o.isMesh && !o.material) o.material = new THREE.MeshStandardMaterial({ color: 0xbfc4cc }); });
  const out = await new X.GLTFExporter().parseAsync(obj, { binary: true, onlyVisible: true });
  return new Blob([out], { type: 'model/gltf-binary' });
 }
 async function set3dImage(data, name) { try { D.image = { ...(await prepImage(data, 1024, true)), name: name || 'nesne.png' }; paint3d(); openTab('3d'); say('Görsel 3D Stüdyosuna aktarıldı.'); } catch (e) { say(e.message); } }
 async function open3DFile(fn) {
  openTab('3d'); say('Model AI PC’den getiriliyor…');
  try { const r = await readLocal(fn); if (r.glb) show3d({ type: '3d', glb: r.glb, filename: fn, sec: 0, meta: {} }); else say('Bu dosya görüntülenemiyor.'); }
  catch (e) { say('Model açılamadı: ' + e.message); }
 }

 // =================================================================== STORY / STORYBOARD STUDIO
 // Konudan hikaye + karakter kartları + sahne listesi yazdırır (AI PC’deki dil modeli), sonra sahneleri
 // sırayla, aynı karakter tarifleri / stil / tohumla üretir. Storyboard tarayıcıda saklanır (görseller AI PC’de).
 const STKEY = 'ams_story_v1';
 const ST = (() => { try { return JSON.parse(localStorage.getItem(STKEY) || 'null'); } catch { return null; } })() || {
  topic: '', count: 8, tone: 'sinematik', style: 'cinematic', format: '16:9', quality: 'high', seed: '', consistency: 'text',
  title: '', story: '', characters: [], scenes: [],
 };
 if (!ST.frames) ST.frames = 'pair';
 const STVID = {};            // sahne id → {video, filename}
 const STIMG = {};            // sahne id → {image, filename} (yalnız bu oturumda)
 const storyRun = { active: false, stop: false };
 const saveStory = () => { try { localStorage.setItem(STKEY, JSON.stringify(ST)); } catch {} };
 const sid = () => Math.random().toString(36).slice(2, 10);
 const TONES = [['sinematik', 'Sinematik dram'], ['aksiyon', 'Aksiyon / savaş'], ['masal', 'Çocuk masalı'], ['gerilim', 'Gerilim / korku'], ['komedi', 'Komedi'], ['reklam', 'Reklam / marka hikâyesi'], ['belgesel', 'Belgesel / tarihî']];
 // Uzun, tutarlı hikâye için en büyük genel model önce; çevirmen/kod gibi özel modeller ve küçük 3B en sona.
 const LLM_PREF = ['gemma4:31b', 'gemma3:27b', 'qwen3:32b', 'qwen3:30b', 'qwen3:14b', 'gemma3:12b', 'qwen2.5:14b', 'qwen2.5:7b', 'qwen3:8b', 'gemma3:4b', 'qwen2.5:3b'];
 function localStoryModel() {
  const models = online ? ((window.StudioAI?.getState?.()?.models) || []) : [];
  return LLM_PREF.find(m => models.includes(m)) || models.find(m => !/coder|kod-|cevirmen|deepseek|70b|embed/.test(m)) || models[0] || '';
 }
 // Yazar: bulut modelleri (Claude > ChatGPT > Gemini) uzun, tutarlı hikâyede yerel modellerden çok daha iyidir.
 function storyModel() {
  const w = ST.writer || '';
  if (w.startsWith('cloud:') && cloudTxt(w.slice(6))) return w;
  if (w === 'local') return localStoryModel();
  const c = ['anthropic', 'openai', 'gemini'].find(cloudTxt);
  return c ? 'cloud:' + c : localStoryModel();
 }
 const storyModelLabel = m => { const c = cloud.text.find(x => x.id === m); return c ? `${c.label} (${c.model}, bulut)` : m; };
 function storyEngine() { const e = ST.engine || 'auto'; if (isCloud(e)) return cloudImg(e) ? e : 'auto'; return !online && cloud.image.length ? cloud.image[0].id : 'auto'; }

 function storyPrompt() {
  return `Bir görsel storyboard hazırla. Konu: "${ST.topic}". Ton: ${TONES.find(t => t[0] === ST.tone)?.[1] || ST.tone}. Tam olarak ${ST.count} sahne olsun.
Yanıtı AŞAĞIDAKİ BİÇİMDE ver; başka hiçbir şey yazma, markdown kullanma:

BAŞLIK: <hikâyenin Türkçe başlığı>
HİKAYE:
<Türkçe, 2-4 paragraf hikâye>
KARAKTERLER:
- <Ad> | <İngilizce, değişmeyen görünüm tarifi: yaş, cinsiyet, yüz, saç, ten, beden, kıyafet, ayırt edici özellik>
SAHNELER:
SAHNE 1
AD: <Türkçe kısa sahne başlığı>
ANLATIM: <Türkçe 1-2 cümle anlatım>
${ST.frames === 'pair'
 ? `BAŞLANGIÇ: <İngilizce BAŞLANGIÇ karesi: kim, ne yapıyor, nerede, kamera açısı, ışık, atmosfer; karakterleri adıyla an>
BİTİŞ: <İngilizce BİTİŞ karesi: aynı çekimin sonu — aynı mekân ve karakterler; poz, ifade, konum veya eylemin sonucu ne değişti>`
 : `GÖRSEL: <İngilizce görsel tarif: kim, ne yapıyor, nerede, kamera açısı, ışık, atmosfer; karakterleri adıyla an>`}
SAHNE 2
(aynı satırlar; her sahne için tekrarla)

Kurallar: Karakter tarifleri her sahnede aynı kalacak kadar ayrıntılı olsun. Sahne tarifleri tek kare fotoğraf/illüstrasyon olarak çizilebilir olsun.${ST.frames === 'pair' ? ' Her sahne bir video çekimidir: başlangıç ve bitiş kareleri aynı çekimin ilk ve son anıdır, aralarındaki değişiklik birkaç saniyelik bir hareketle gerçekleşebilir olmalı; bir sahnenin bitişi bir sonrakinin başlangıcına doğal olarak bağlanabilir.' : ''} Sahneler hikâye sırasını izlesin ve ${ST.count} adet olsun. Her sahnede AD, ANLATIM${ST.frames === 'pair' ? ', BAŞLANGIÇ ve BİTİŞ' : ' ve GÖRSEL'} satırlarının HEPSİ dolu olsun; BAŞLIK ve HİKAYE bölümlerini atlama.`;
 }
 function parseStory(text) {
  const t = text.replace(/\r/g, '').replace(/\*\*/g, '').replace(/^#+\s*/gm, '');
  const grab = (re) => (t.match(re) || [])[1]?.trim() || '';
  const title = grab(/BA[ŞS]LIK\s*:\s*(.+)/i);
  const story = grab(/H[İI]KAYE\s*:?\s*\n([\s\S]*?)\n\s*KARAKTERLER/i);
  const charBlock = grab(/KARAKTERLER\s*:?\s*\n([\s\S]*?)\n\s*SAHNELER/i);
  const sceneBlock = grab(/SAHNELER\s*:?\s*\n([\s\S]*)$/i);
  const characters = charBlock.split('\n').map(l => l.replace(/^[-*•\s]+/, '').trim()).filter(l => l.includes('|'))
   .map(l => { const [name, ...rest] = l.split('|'); return { id: sid(), name: name.trim(), look: rest.join('|').trim() }; }).filter(c => c.name && c.look);
  const scenes = [];
  // Yeni biçim: “SAHNE n” başlıklı bloklar, içinde AD / ANLATIM / BAŞLANGIÇ (ya da GÖRSEL) / BİTİŞ satırları.
  const blocks = (sceneBlock || t).split(/^\s*SAHNE\s*\d+\b[ \t]*[-–:.]?[ \t]*/gim);
  const heads = [...(sceneBlock || t).matchAll(/^\s*SAHNE\s*\d+\b[ \t]*[-–:.]?[ \t]*(.*)$/gim)].map(m => m[1].trim());
  const field = (b, re) => { const m = b.match(new RegExp('^\\s*(?:' + re + ')\\s*[:：]\\s*([\\s\\S]*?)(?=^\\s*(?:AD|BA[ŞS]LIK|ANLATIM|BA[ŞS]LANGI[ÇC]|G[ÖO]RSEL|B[İI]T[İI][ŞS]|START|END)\\s*[:：]|$(?![\\s\\S]))', 'im')); return m ? m[1].replace(/\s+/g, ' ').trim() : ''; };
  if (blocks.length > 1) for (let i = 1; i < blocks.length; i++) {
   const b = blocks[i], head = heads[i - 1] || '';
   const prompt = field(b, 'BA[ŞS]LANGI[ÇC](?: KARES[İI])?|G[ÖO]RSEL|START'), endPrompt = field(b, 'B[İI]T[İI][ŞS](?: KARES[İI])?|END');
   const title = field(b, 'AD|BA[ŞS]LIK') || head.split(/\n/)[0].slice(0, 80), text = field(b, 'ANLATIM') || title;
   if (prompt) scenes.push({ id: sid(), title: title || `Sahne ${i}`, text, prompt, ...(endPrompt ? { endPrompt } : {}) });
  }
  if (!scenes.length) for (const line of sceneBlock.split('\n')) {
   const m = line.match(/^\s*(?:Sahne\s*)?(\d+)[.)\-:]\s*(.+)$/i);
   if (!m) { if (scenes.length && line.trim()) scenes[scenes.length - 1].prompt += ' ' + line.trim(); continue; }
   const parts = m[2].split('|').map(x => x.trim());
   if (parts.length >= 4) scenes.push({ id: sid(), title: parts[0], text: parts[1], prompt: parts[2], endPrompt: parts.slice(3).join(', ') });
   else if (parts.length === 3) scenes.push({ id: sid(), title: parts[0], text: parts[1], prompt: parts[2] });
   else if (parts.length === 2) scenes.push({ id: sid(), title: parts[0].slice(0, 60), text: parts[0], prompt: parts[1] });
   else scenes.push({ id: sid(), title: parts[0].slice(0, 60), text: parts[0], prompt: parts[0] });
  }
  return { title, story, characters, scenes };
 }

 function mountStory(panel) {
  panel.innerHTML = `<div class="ams" id="amsStory">
  <div class="ams-head" id="amsStoryTop"><div class="ams-h"><div class="ams-h-ic">${I('book', 19)}</div><div><h3>Hikâye ve storyboard</h3><p>Konuyu yazın; yapay zekâ hikâyeyi, karakter kartlarını ve sahne listesini hazırlasın. Sahneleri düzenleyin, sonra hepsi sırayla, aynı karakterler ve aynı stille üretilsin.</p></div></div><div class="ams-caps"></div><div class="ams-ban" style="flex-basis:100%"></div></div>
  <div class="ams-grid">
   <div>
    <div class="ams-card"><h4>1 · Konu</h4>
     <textarea class="ams-ta" id="amsStTopic" maxlength="3000" placeholder="Örn: 1943 kışında Doğu Cephesi'nde kuşatılmış bir piyade bölüğünün son gecesi; genç bir telsizci ile yaşlı çavuşun dostluğu"></textarea>
     <span class="ams-lbl">Ton</span><select class="ams-sel" id="amsStTone" style="width:100%">${TONES.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
     <span class="ams-lbl">Sahne sayısı: <b id="amsStCountLbl"></b></span><input type="range" id="amsStCount" min="4" max="20" step="1" style="width:100%">
     <span class="ams-lbl">Yazar model</span><select class="ams-sel" id="amsStWriter" style="width:100%"></select>
     <button type="button" class="ams-go" id="amsStWrite" style="margin-top:12px"><span>Hikâyeyi ve sahneleri yaz</span>${I('pen', 17)}<small id="amsStWriteSub"></small></button>
    </div>
    <div class="ams-card"><h4>3 · Görsel ayarları</h4>
     <span class="ams-lbl" style="margin-top:0">Stil</span><select class="ams-sel" id="amsStStyle" style="width:100%">${STYLES.map(([k, i, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
     <span class="ams-lbl">Format</span><select class="ams-sel" id="amsStFormat" style="width:100%">${FORMATS.filter(f => f[2]).map(([k, l, w, h]) => `<option value="${k}">${k} · ${l} (${w}×${h})</option>`).join('')}</select>
     <span class="ams-lbl">Görsel motoru</span><select class="ams-sel" id="amsStEngine" style="width:100%"></select>
     <span class="ams-lbl">Kalite</span><div class="ams-seg" id="amsStQ">${Object.entries(QUALITIES).filter(([k]) => k !== 'preview').map(([k, [i, l]]) => `<button type="button" data-q="${k}">${i} ${l}</button>`).join('')}</div>
     <span class="ams-lbl">Kare yapısı</span><div class="ams-seg" id="amsStFrames"><button type="button" data-fr="single">${I('image', 15)}Tek kare<small>Her sahneye bir görsel</small></button><button type="button" data-fr="pair">${I('compare', 15)}Başlangıç + bitiş<small>Videoya hazır</small></button></div>
     <span class="ams-lbl">Karakter tutarlılığı</span><div class="ams-seg" id="amsStCons"><button type="button" data-c="text">Tarif + tohum<small>Her motorla</small></button><button type="button" data-c="ref">1. sahne referans<small>Qwen Edit / bulut · yüz korunur</small></button></div>
     <span class="ams-lbl">Ana tohum (seed) — tüm sahnelerde aynı başlangıç</span><div class="ams-row"><input class="ams-in" id="amsStSeed" placeholder="Otomatik" style="flex:1"><button type="button" class="ams-btn" id="amsStSeedR"></button></div>
    </div>
   </div>
   <div>
    <div class="ams-card" id="amsStEditor" hidden>
     <h4>2 · Hikâye ve karakterler <small><button type="button" class="ams-btn" id="amsStReset">${I('trash', 13)} Temizle</button></small></h4>
     <input class="ams-in" id="amsStTitle" style="width:100%;font-size:15px;font-weight:600;margin-bottom:8px" placeholder="Başlık">
     <textarea class="ams-ta" id="amsStText" style="min-height:120px" placeholder="Hikâye"></textarea>
     <span class="ams-lbl">Karakter kartları — soldaki kutuya portre ekleyin: karakter her sahnede o yüzle çıkar. Eklemezseniz ilk üretimde tariften bir portre oluşturulur ve hep o kullanılır.</span>
     <div id="amsStChars" style="display:grid;gap:6px"></div>
     <button type="button" class="ams-btn" id="amsStAddChar" style="margin-top:6px">${I('plus', 14)} Karakter ekle</button>
    </div>
    <div class="ams-row sp" style="margin:4px 0 10px"><b style="font-size:13px" id="amsStScTitle">Sahneler</b>
     <div class="ams-row"><button type="button" class="ams-btn" id="amsStAddScene">${I('plus', 14)} Sahne</button><button type="button" class="ams-btn" id="amsStExport">${I('download', 14)} Storyboard (.md)</button><button type="button" class="ams-btn" id="amsStDlAll">${I('download', 14)} Görseller</button><button type="button" class="ams-btn" id="amsStAnimAll" title="Kareleri hazır sahneleri sırayla videoya çevir">${I('video', 14)} Tümünü canlandır</button><button type="button" class="ams-btn danger" id="amsStStop" hidden>${I('stop', 13)} Durdur</button><button type="button" class="ams-go" id="amsStRun" style="width:auto;padding:9px 16px;font-size:13px;margin:0;display:inline-flex;box-shadow:none">Sırayla üret</button></div></div>
    <div id="amsStScenes" style="display:grid;gap:10px"><div class="ams-empty">${I('book', 28)}<b>Henüz storyboard yok</b>Soldan konuyu yazıp “Hikâyeyi ve sahneleri yaz”a basın. İsterseniz sahneleri elle de ekleyebilirsiniz.</div></div>
   </div>
  </div></div>`;
  const bind = (id, ev, fn) => $(id).addEventListener(ev, fn);
  $('amsStTopic').value = ST.topic; $('amsStTone').value = ST.tone; $('amsStCount').value = ST.count; $('amsStStyle').value = ST.style; $('amsStFormat').value = ST.format; $('amsStSeed').value = ST.seed;
  bind('amsStTopic', 'input', () => { ST.topic = $('amsStTopic').value; saveStory(); paintStoryButtons(); });
  bind('amsStTone', 'change', () => { ST.tone = $('amsStTone').value; saveStory(); });
  bind('amsStWriter', 'change', () => { ST.writer = $('amsStWriter').value; saveStory(); paintStoryButtons(); });
  bind('amsStEngine', 'change', () => { ST.engine = $('amsStEngine').value; saveStory(); paintStoryButtons(); });
  bind('amsStCount', 'input', () => { ST.count = +$('amsStCount').value; $('amsStCountLbl').textContent = ST.count; saveStory(); });
  bind('amsStStyle', 'change', () => { ST.style = $('amsStStyle').value; saveStory(); });
  bind('amsStFormat', 'change', () => { ST.format = $('amsStFormat').value; saveStory(); });
  bind('amsStSeed', 'input', () => { ST.seed = $('amsStSeed').value.trim(); saveStory(); });
  bind('amsStSeedR', 'click', () => { $('amsStSeed').value = ST.seed = String(randSeed()); saveStory(); });
  bind('amsStQ', 'click', e => { const b = e.target.closest('[data-q]'); if (!b) return; ST.quality = b.dataset.q; saveStory(); paintStoryButtons(); });
  bind('amsStFrames', 'click', e => { const b = e.target.closest('[data-fr]'); if (!b) return; ST.frames = b.dataset.fr; saveStory(); renderStory(); });
  bind('amsStAnimAll', 'click', () => animateStory());
  bind('amsStCons', 'click', e => { const b = e.target.closest('[data-c]'); if (!b) return; ST.consistency = b.dataset.c; saveStory(); paintStoryButtons(); });
  bind('amsStTitle', 'input', () => { ST.title = $('amsStTitle').value; saveStory(); });
  bind('amsStText', 'input', () => { ST.story = $('amsStText').value; saveStory(); });
  bind('amsStAddChar', 'click', () => { ST.characters.push({ id: sid(), name: '', look: '' }); saveStory(); renderStory(); });
  bind('amsStAddScene', 'click', () => { ST.scenes.push({ id: sid(), title: 'Yeni sahne', text: '', prompt: '' }); saveStory(); renderStory(); });
  bind('amsStReset', 'click', async () => { const ok = window.studioConfirm ? await window.studioConfirm('Hikâye, karakterler ve sahne listesi silinsin mi? (Üretilmiş görseller AI PC’de kalır.)') : confirm('Silinsin mi?'); if (!ok) return; Object.assign(ST, { title: '', story: '', characters: [], scenes: [] }); saveStory(); renderStory(); });
  bind('amsStWrite', 'click', writeStory);
  bind('amsStRun', 'click', () => runStory());
  bind('amsStStop', 'click', () => { storyRun.stop = true; $('amsStStop').textContent = 'Durduruluyor…'; });
  bind('amsStExport', 'click', exportStory);
  bind('amsStDlAll', 'click', async () => { let n = 0; for (const [i, sc] of ST.scenes.entries()) { const im = STIMG[sc.id]; if (im) { download(im.image, `${String(i + 1).padStart(2, '0')}-${(sc.title || 'sahne').replace(/[^\wçğıöşüÇĞİÖŞÜ-]+/g, '-')}.png`); n++; await sleep(350); } } say(n ? `${n} görsel indiriliyor.` : 'Bu oturumda üretilmiş görsel yok.'); });
  $('amsStChars').addEventListener('input', e => { const row = e.target.closest('[data-cid]'); if (!row) return; const c = ST.characters.find(x => x.id === row.dataset.cid); if (!c || !e.target.dataset.f) return; c[e.target.dataset.f] = e.target.value; saveStory(); });
  $('amsStChars').addEventListener('click', e => {
   const fx = e.target.closest('[data-facex]');
   if (fx) { const c = ST.characters.find(x => x.id === fx.dataset.facex); if (c) { delete c.portrait; delete c.autoFace; saveStory(); renderStory(); } return; }
   const fc = e.target.closest('[data-face]'); if (fc) fc.querySelector('input[type=file]').click();
  });
  $('amsStChars').addEventListener('change', async e => {
   if (e.target.type !== 'file') return;
   const c = ST.characters.find(x => x.id === e.target.closest('[data-face]')?.dataset.face), f = e.target.files[0]; e.target.value = '';
   if (!c || !f) return;
   try { c.portrait = await faceJpeg(await readFile(f)); c.autoFace = false; saveStory(); renderStory(); say(`${c.name || 'Karakter'} portresi eklendi: sahnelerde bu yüz kullanılacak.`); } catch (err) { say(err.message); }
  });
  $('amsStChars').addEventListener('click', e => { const x = e.target.closest('[data-cdel]'); if (!x) return; ST.characters = ST.characters.filter(c => c.id !== x.dataset.cdel); saveStory(); renderStory(); });
  $('amsStScenes').addEventListener('input', e => { const card = e.target.closest('[data-sid]'); if (!card || !e.target.dataset.f) return; const sc = ST.scenes.find(x => x.id === card.dataset.sid); if (sc) { sc[e.target.dataset.f] = e.target.value; saveStory(); } });
  $('amsStScenes').addEventListener('click', sceneAction);
  renderStory();
 }

 function paintStoryButtons() {
  if (!$('amsStRun')) return;
  $('amsStCountLbl').textContent = ST.count;
  document.querySelectorAll('#amsStQ button').forEach(b => b.classList.toggle('active', b.dataset.q === ST.quality));
  const eng = storyEngine();
  document.querySelectorAll('#amsStFrames button').forEach(b => b.classList.toggle('active', b.dataset.fr === ST.frames));
  if ($('amsStAnimAll')) $('amsStAnimAll').disabled = storyRun.active || !ST.scenes.some(x => STIMG[x.id]);
  document.querySelectorAll('#amsStCons button').forEach(b => { b.classList.toggle('active', b.dataset.c === ST.consistency); if (b.dataset.c === 'ref') b.disabled = !isCloud(eng) && !!(caps.agent && !caps.qwenedit); });
  const wSel = $('amsStWriter'), eSel = $('amsStEngine');
  wSel.innerHTML = `<option value="">Otomatik (en iyisi)</option>${cloud.text.map(c => `<option value="${esc(c.id)}">${esc(c.label)} · ${esc(c.model)} (bulut)</option>`).join('')}<option value="local">Yerel (AI PC)</option>`;
  wSel.value = ST.writer || '';
  eSel.innerHTML = `<option value="auto">${online || !cloud.image.length ? 'Yerel (AI PC)' : 'Otomatik — AI PC kapalı, bulut kullanılacak'}</option>${cloud.image.map(c => `<option value="${esc(c.id)}">${esc(c.label)} · ${esc(c.model)} (bulut)</option>`).join('')}`;
  eSel.value = isCloud(ST.engine) && cloudImg(ST.engine) ? ST.engine : 'auto';
  const busyNow = storyRun.active;
  const model = storyModel();
  $('amsStWrite').disabled = busyNow || !ST.topic.trim() || !model;
  $('amsStWriteSub').textContent = !model ? (online ? 'Dil modeli bulunamadı' : 'AI PC çevrimdışı · bulut API ayarlı değil') : !ST.topic.trim() ? 'Konuyu yazın' : `${ST.count} sahne · yazar: ${storyModelLabel(model)}`;
  const todo = ST.scenes.filter(s => !STIMG[s.id]).length;
  $('amsStRun').disabled = busyNow || (!online && !isCloud(eng)) || !ST.scenes.length;
  $('amsStRun').textContent = busyNow ? 'Üretiliyor…' : todo && todo < ST.scenes.length ? `Kalan ${todo} sahneyi üret` : (ST.scenes.length ? `${ST.scenes.length} sahneyi sırayla üret` : 'Sırayla üret');
  $('amsStStop').hidden = !busyNow;
 }

 function renderStory() {
  if (!$('amsStScenes')) return;
  $('amsStEditor').hidden = !(ST.story || ST.characters.length || ST.scenes.length);
  $('amsStTitle').value = ST.title; $('amsStText').value = ST.story;
  renderStoryChars();
  $('amsStScTitle').textContent = ST.scenes.length ? `Sahneler (${ST.scenes.length})` : 'Sahneler';
  if (!ST.scenes.length) { $('amsStScenes').innerHTML = `<div class="ams-empty">${I('book', 28)}<b>Henüz storyboard yok</b>Soldan konuyu yazıp “Hikâyeyi ve sahneleri yaz”a basın. İsterseniz sahneleri elle de ekleyebilirsiniz.</div>`; paintStoryButtons(); return; }
  $('amsStScenes').innerHTML = ST.scenes.map((sc, i) => sceneCard(sc, i)).join('');
  paintStoryButtons();
 }
 function sceneCard(sc, i) {
  const im = STIMG[sc.id], en = STIMG[sc.id + ':end'], vid = STVID[sc.id], pair = ST.frames === 'pair';
  const frame = (img, key, label) => `<div class="ams-st-frame" data-act="zoom" data-k="${key}">${img ? `<img src="${img.image}" alt="">` : key === 'start' && sc.filename ? `<button type="button" class="ams-btn" data-act="fetch">${I('download', 14)} AI PC’den getir</button>` : `<span>${I(key === 'end' ? 'compare' : 'image', 20)}${label}</span>`}<em>${label}</em></div>`;
  return `<div class="ams-res ams-st-card ${pair ? 'pair' : ''}" data-sid="${sc.id}">
   <div class="ams-st-media">
    <div class="ams-st-frames">${frame(im, 'start', pair ? 'Başlangıç' : `Sahne ${i + 1}`)}${pair ? frame(en, 'end', 'Bitiş') : ''}</div>
    ${vid ? `<video src="${vid.video}" controls loop playsinline class="ams-st-video"></video>` : ''}
    <div class="ams-st-prog"></div>
   </div>
   <div class="ams-res-body">
    <div class="ams-row sp" style="flex-wrap:nowrap"><b style="font-size:13px">${i + 1}.</b><input class="ams-in" data-f="title" value="${esc(sc.title)}" style="flex:1;min-width:0"><div class="ams-row" style="gap:4px;flex-wrap:nowrap"><button type="button" class="ams-btn" data-act="up" title="Yukarı taşı">${I('arrowUp', 13)}</button><button type="button" class="ams-btn" data-act="down" title="Aşağı taşı">${I('arrowDown', 13)}</button><button type="button" class="ams-btn danger" data-act="del" title="Sahneyi sil">${I('trash', 13)}</button></div></div>
    <textarea class="ams-ta" data-f="text" style="min-height:40px" placeholder="Anlatım (Türkçe)">${esc(sc.text)}</textarea>
    <div class="ams-st-prompts ${pair ? 'pair' : ''}"><label><span class="ams-lbl" style="margin:0 0 4px">${pair ? 'Başlangıç karesi' : 'Görsel tarifi'}</span><textarea class="ams-ta" data-f="prompt" style="min-height:64px;font-size:12.5px" placeholder="İngilizce veya Türkçe">${esc(sc.prompt)}</textarea></label>${pair ? `<label><span class="ams-lbl" style="margin:0 0 4px">Bitiş karesi — sahnenin sonunda ne değişiyor?</span><textarea class="ams-ta" data-f="endPrompt" style="min-height:64px;font-size:12.5px" placeholder="Örn: Ali telsizi bırakmış, siperden dışarı bakıyor; uzakta işaret fişeği">${esc(sc.endPrompt || '')}</textarea></label>` : ''}</div>
    <div class="ams-acts" style="flex-wrap:wrap">
     <button type="button" class="ams-btn ${im ? '' : 'acc'}" data-act="gen">${im ? I('refresh', 14) + ' Yeniden üret' : I('sparkles', 14) + (pair ? ' Kareleri üret' : ' Bu sahneyi üret')}</button>
     ${pair && im ? `<button type="button" class="ams-btn" data-act="genend">${I('compare', 14)} ${en ? 'Bitişi yenile' : 'Bitişi üret'}</button>` : ''}
     ${im ? `<button type="button" class="ams-btn ${pair && en && !vid ? 'acc' : ''}" data-act="anim">${I('video', 14)} ${vid ? 'Yeniden canlandır' : 'Canlandır'}</button><button type="button" class="ams-btn" data-act="fix">${I('pen', 14)} Düzelt</button><button type="button" class="ams-btn" data-act="dl" title="Kareleri ve videoyu indir">${I('download', 14)}</button><button type="button" class="ams-btn" data-act="toimg" title="Görsel Stüdyosuna gönder">${I('image', 14)}</button>` : ''}
    </div>
   </div></div>`;
 }

 async function writeStory() {
  const model = storyModel(); if (!model || !ST.topic.trim()) return;
  if (ST.scenes.length) { const ok = window.studioConfirm ? await window.studioConfirm('Mevcut storyboard yenisiyle değiştirilsin mi?') : confirm('Değiştirilsin mi?'); if (!ok) return; }
  const btn = $('amsStWrite'); btn.disabled = true; btn.firstChild.textContent = 'Yazılıyor…';
  let text = '';
  const ask = async (content, label) => {
   let out = '';
   const { id } = await api('chat', { model, messages: [{ role: 'user', content }] });
   let offset = 0, fails = 0;
   const t0 = Date.now();
   while (Date.now() - t0 < 15 * 60000) {
    await sleep(600);
    let r; try { r = await api('poll', undefined, '&id=' + encodeURIComponent(id) + '&offset=' + offset); fails = 0; } catch (e) { if (++fails > 8) throw e; continue; }
    if (r.text) { out += r.text; offset = r.offset; $('amsStWriteSub').textContent = `${label}… ${out.length} karakter`; }
    if (r.status === 'done') break;
    if (r.status === 'error') throw new Error(r.error || 'Hikâye yazılamadı.');
    if (r.status === 'cancelled') throw new Error('Durduruldu.');
   }
   return out;
  };
  const weak = r => r.scenes.length < Math.min(3, ST.count) || (!r.title && !r.story);
  try {
   text = await ask(storyPrompt(), 'Yazılıyor');
   let res = parseStory(text);
   // Model biçime uymadıysa (başlık/hikâye boş, sahneler eksik) bir kez daha, daha sıkı uyarıyla denenir.
   if (weak(res)) {
    const t2 = await ask(storyPrompt() + '\n\nÖNEMLİ: Önceki yanıt biçime uymadı. Yalnızca yukarıdaki biçimi kullan: BAŞLIK:, HİKAYE:, KARAKTERLER:, SAHNELER: bölümleri ve her sahne için “SAHNE n” başlığı altında etiketli satırlar. Açıklama, giriş cümlesi ya da markdown yazma.', 'Yeniden yazılıyor');
    const r2 = parseStory(t2); if (r2.scenes.length >= res.scenes.length) { res = r2; text = t2; }
   }
   // Başlangıç→bitiş modunda bitiş karesi boş kalan sahneler için yalnız bitişler ayrıca istenir.
   if (ST.frames === 'pair' && res.scenes.some(x => !x.endPrompt)) {
    try {
     const miss = res.scenes.map((x, i) => [i + 1, x]).filter(([, x]) => !x.endPrompt);
     const t3 = await ask(`Aşağıdaki sahnelerin her biri bir video çekimidir. Her biri için yalnızca BİTİŞ karesini İngilizce yaz: aynı mekân ve karakterler, çekimin son anı; poz, ifade, konum ya da eylemin sonucu ne değişti. Her satır “numara: tarif” biçiminde olsun, başka hiçbir şey yazma.\n\n${miss.map(([n, x]) => `${n}: ${x.title} — başlangıç karesi: ${x.prompt}`).join('\n')}`, 'Bitiş kareleri yazılıyor');
     for (const m of t3.matchAll(/^\s*(\d+)\s*[:.)-]\s*(.+)$/gm)) { const sc = res.scenes[+m[1] - 1]; if (sc && !sc.endPrompt) sc.endPrompt = m[2].replace(/\*\*/g, '').trim(); }
    } catch {}
   }
   Object.keys(STIMG).forEach(k => delete STIMG[k]);
   Object.assign(ST, { title: res.title, story: res.story, characters: res.characters, scenes: res.scenes.slice(0, 20) });
   if (!ST.seed) ST.seed = String(randSeed());
   $('amsStSeed').value = ST.seed;
   saveStory(); renderStory();
   say(`${ST.scenes.length} sahnelik storyboard hazır. Düzenleyip “Sırayla üret”e basın.`);
  } catch (e) { say('Hikâye: ' + e.message); }
  finally { btn.firstChild.textContent = 'Hikâyeyi ve sahneleri yaz'; paintStoryButtons(); }
 }

 // Karakter portreleri: her karakterin tek bir yüzü olur ve sahnelerde o yüz kullanılır. Portre yüklenmemişse
 // karakterin görünüm tarifinden bir kez üretilir ve saklanır (aynı karakter her sahnede aynı yüzle çıkar).
 function renderStoryChars() {
  if (!$('amsStChars')) return;
  $('amsStChars').innerHTML = ST.characters.map(c => `<div class="ams-row" data-cid="${c.id}" style="align-items:flex-start;flex-wrap:nowrap"><div class="ams-st-face ${c.portrait ? 'has' : ''}" data-face="${c.id}" title="${c.portrait ? (c.autoFace ? 'Otomatik üretilen portre — tıklayıp kendi fotoğrafınızla değiştirin' : 'Portre — değiştirmek için tıklayın') : 'Portre ekle: bu karakter her sahnede aynı yüzle çıkar (eklemezseniz ilk üretimde otomatik oluşturulur)'}"><input type="file" accept="image/*" hidden>${c.portrait ? `<img src="${c.portrait}" alt=""><button type="button" class="ams-st-facex" data-facex="${c.id}" title="Portreyi kaldır">×</button>${c.autoFace ? '<i>oto</i>' : ''}` : I('user', 20)}</div><input class="ams-in" data-f="name" value="${esc(c.name)}" placeholder="Ad" style="width:120px"><textarea class="ams-ta" data-f="look" style="min-height:44px;flex:1" placeholder="Görünüm (İngilizce): 30s man, short black hair, scar on left cheek, olive WWII uniform…">${esc(c.look)}</textarea><button type="button" class="ams-btn danger" data-cdel="${c.id}" title="Karakteri sil">✕</button></div>`).join('');
 }
 async function faceJpeg(src) {
  const img = await new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('Portre açılamadı.')); im.src = src; });
  const k = Math.min(1, 768 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.88);
 }
 const faceCap = () => isCloud(storyEngine()) || (online && (!caps.agent || caps.qwenedit));
 function sceneChars(sc) {
  const low = (sc.prompt + ' ' + sc.text + ' ' + sc.title).toLowerCase();
  return ST.characters.filter(c => c.name && low.includes(c.name.toLowerCase()));
 }
 async function ensurePortraits(sc, slot) {
  if (!faceCap() || !online) return;
  for (const c of sceneChars(sc).slice(0, 3)) {
   if (c.portrait || !c.look) continue;
   const body = { histPrompt: `${c.name} portre`, mode: 't2i', prompt: `Head and shoulders portrait of ${c.name}: ${c.look}. Neutral calm expression, looking at the camera, soft even light, plain light gray studio background, sharp focus on the face. No text`, images: [], style: ST.style, era: 'modern', detail: '', quality: 'high', engine: isCloud(storyEngine()) ? storyEngine() : 'auto', width: 768, height: 768, seed: (/^\d+$/.test(ST.seed) ? +ST.seed : 12345678) + 7000 + ST.characters.indexOf(c) };
   const ui = progressCard(`Karakter portresi · ${esc(c.name)}`, estImage('t2i', body.engine, 'high'), 'user');
   ui.el.style.padding = '8px 10px'; if (slot) { slot.innerHTML = ''; slot.append(ui.el); }
   try {
    const res = await runJob('generate-image', body, ui, 40, 2000);
    if (res?.image) { c.portrait = await faceJpeg(res.image); c.autoFace = true; saveStory(); }
   } finally { ui.done(); }
  }
 }
 function sceneBody(sc, i, refData) {
  const f = FORMATS.find(x => x[0] === ST.format) || FORMATS.find(x => x[0] === '16:9');
  const low = (sc.prompt + ' ' + sc.text + ' ' + sc.title).toLowerCase();
  const chars = ST.characters.filter(c => c.name && c.look);
  const used = chars.filter(c => low.includes(c.name.toLowerCase()));
  const sheet = (used.length ? used : chars).map(c => `${c.name} is ${c.look}`).join('; ');
  const eng = storyEngine();
  const warStyle = (!caps.agent || isCloud(eng)) && WAR_STYLE_EN[ST.style] ? WAR_STYLE_EN[ST.style] : '';
  // Storyboard kareleri videoya girdi olur: görselde yazı, altyazı, başlık olmamalı. Tırnak içi metin, markdown ve
  // “Sahne 1 - …” gibi başlıklar tariften temizlenir (model bunları kareye yazı olarak basıyordu) ve yazısız kare istenir.
  const clean = t => String(t || '').replace(/!?\[[^\]]*\]/g, ' ').replace(/["“”«»]/g, '').replace(/\b(?:sahne|scene)\s*\d+\s*[-–:.]?/gi, ' ').replace(/\s+/g, ' ').trim();
  const NOTEXT = 'Clean cinematic film still with no text of any kind: no captions, no subtitles, no titles, no speech bubbles, no logos, no watermarks, no letters or numbers anywhere in the frame';
  const prompt = [NOTEXT, clean(sc.prompt || sc.text), sheet ? `The characters look the same in every scene: ${sheet}` : '', warStyle, 'purely visual image without any written words'].filter(Boolean).join('. ');
  const base = /^\d+$/.test(ST.seed) ? +ST.seed : 12345678;
  // Portresi olan karakterler: yüzler portrelerden alınır (yerelde Qwen Image Edit, bulutta çok kişili eşleme).
  const faces = faceCap() ? used.filter(c => c.portrait).slice(0, isCloud(eng) ? 6 : 3) : [];
  if (faces.length) {
   const lines = faces.map((c, k) => `${c.name}: exactly the person shown in image ${k + 1} — the same face and identity${c.look ? `; ${c.look}` : ''}.`);
   const p2 = [`Create one new coherent film still. The reference image${faces.length > 1 ? 's are portraits' : ' is a portrait'} used only for the face and identity of the people below; do not copy the portrait background, pose or framing.`, ...lines, 'Never mix or swap identities between people.', `Scene: ${clean(sc.prompt || sc.text)}`, NOTEXT, warStyle].filter(Boolean).join('\n');
   return { histPrompt: sc.title, mode: 'cast', prompt: p2, images: faces.map(c => c.portrait), style: ST.style, era: 'modern', detail: '', quality: ST.quality, engine: eng, width: f[2], height: f[3], seed: base + i };
  }
  return { histPrompt: sc.title, mode: refData ? 'likeness' : 't2i', prompt, images: refData ? [refData] : [], style: ST.style, era: 'modern', detail: '', quality: ST.quality, engine: eng, width: f[2], height: f[3], seed: base + i };
 }
 async function genScene(sc, i, refData) {
  const card = document.querySelector(`#amsStScenes [data-sid="${sc.id}"]`);
  const slot = card?.querySelector('.ams-st-prog');
  try { await ensurePortraits(sc, slot); renderStoryChars(); } catch (e) { say('Karakter portresi üretilemedi, sahne tarifle üretiliyor: ' + e.message); }
  const body0 = sceneBody(sc, i, refData);
  const est = estImage(body0.mode === 'cast' ? (body0.images.length > 1 ? 'montage' : 'likeness') : body0.mode, storyEngine(), ST.quality);
  const ui = progressCard(`Sahne ${i + 1}: ${esc(sc.title || '')}`, est);
  ui.el.style.padding = '8px 10px';
  if (slot) { slot.innerHTML = ''; slot.append(ui.el); }
  try {
   const res = await runJob('generate-image', body0, ui, 40, 2000);
   if (res && res.type === 'image') { learn(est.key, ui.runSeconds()); STIMG[sc.id] = { image: res.image, filename: res.filename }; sc.filename = res.filename; delete STIMG[sc.id + ':end']; delete STVID[sc.id]; saveStory(); return true; }
   return false;
  } finally { ui.done(); }
 }
 // Bitiş karesi: tutarlılık için başlangıç karesinin düzenlenmiş hâli (Qwen Image Edit / bulut); düzenleme yoksa aynı tohumla metinden.
 async function genSceneEnd(sc, i) {
  const start = STIMG[sc.id]; if (!start) return false;
  const card = document.querySelector(`#amsStScenes [data-sid="${sc.id}"]`), slot = card?.querySelector('.ams-st-prog');
  const se = storyEngine();
  const canEdit = isCloud(se) || (online && (!caps.agent || caps.qwenedit));
  const eng = isCloud(se) ? se : canEdit ? 'auto' : se;
  const f = FORMATS.find(x => x[0] === ST.format) || FORMATS.find(x => x[0] === '16:9');
  const what = (sc.endPrompt || '').trim() || 'the end of the same moment, a natural continuation of the action';
  const body = canEdit
   ? { histPrompt: sc.title + ' (bitiş)', mode: 'edit', prompt: `${what}${bloodHint(what)}. No text, captions, subtitles or titles anywhere in the image. This is the final frame of the same shot: keep exactly the same characters (identity, face, outfit), location, camera framing, lighting and art style; change only what is described.`, images: [(await prepImage(start.image, 1536)).data], style: 'free', era: 'modern', detail: '', quality: ST.quality === 'ultra' ? 'high' : ST.quality, engine: eng, width: f[2], height: f[3], seed: randSeed() }
   : { ...sceneBody({ ...sc, prompt: what + '. ' + (sc.prompt || '') }, i, null), histPrompt: sc.title + ' (bitiş)' };
  const ui = progressCard(`Sahne ${i + 1} · bitiş karesi`, estImage(body.mode, eng, body.quality), 'compare');
  ui.el.style.padding = '8px 10px'; if (slot) { slot.innerHTML = ''; slot.append(ui.el); }
  try {
   const res = await runJob('generate-image', body, ui, 40, 2000);
   if (res && res.type === 'image') { STIMG[sc.id + ':end'] = { image: res.image, filename: res.filename }; delete STVID[sc.id]; return true; }
   return false;
  } finally { ui.done(); }
 }
 function storyVideoEngine() {
  if (online && caps.wan14flf) return 'local';
  if (online && caps.ltx) return 'ltx';
  if (hasCV('veo')) return 'veo';
  if (hasCV('higgsfield')) return 'higgsfield';
  return online ? 'local' : '';
 }
 async function animScene(sc, i) {
  const a = STIMG[sc.id], b = STIMG[sc.id + ':end']; if (!a) return false;
  const eng = storyVideoEngine(); if (!eng) throw new Error('AI PC çevrimdışı ve Veo ayarlı değil.');
  const fm = FORMATS.find(x => x[0] === ST.format);
  const ar = ['16:9', '9:16', '1:1', '4:5'].includes(ST.format) ? ST.format : fm && fm[3] > fm[2] ? '9:16' : '16:9';
  const card = document.querySelector(`#amsStScenes [data-sid="${sc.id}"]`), slot = card?.querySelector('.ams-st-prog');
  const motion = b ? `${sc.text || ''}. Start: ${sc.prompt || ''}. End: ${sc.endPrompt || ''}` : `${sc.text || ''}. ${sc.prompt || ''}`;
  const body = { prompt: motion.slice(0, 1900), image: (await prepImage(a.image, 1536)).data, end_image: b ? (await prepImage(b.image, 1536)).data : '', engine: eng, camera_pose: 'Static', speed: 1, duration_sec: eng === 'veo' ? 8 : 5, quality: 'draft', aspect: ar, style: ST.style, seed: (/^\d+$/.test(ST.seed) ? +ST.seed : 12345678) + i };
  const ui = progressCard(`Sahne ${i + 1} · video${b ? ' (başlangıç → bitiş)' : ''}`, { sec: isCV(eng) ? 120 : 600, key: '', measured: false }, 'video');
  ui.el.style.padding = '8px 10px'; if (slot) { slot.innerHTML = ''; slot.append(ui.el); }
  try {
   const res = await runJob('generate-video', body, ui, isCV(eng) ? 14 : 120, 4000);
   if (res && res.type === 'video') { STVID[sc.id] = { video: res.video, filename: res.filename }; (res.notes || []).forEach(n => say(n)); return true; }
   return false;
  } finally { ui.done(); }
 }
 async function animateStory(onlyIds) {
  if (storyRun.active) return;
  storyRun.active = true; storyRun.stop = false; paintStoryButtons();
  let done = 0, failed = 0;
  try {
   for (const [i, sc] of ST.scenes.entries()) {
    if (storyRun.stop) break;
    if (onlyIds ? !onlyIds.includes(sc.id) : (!STIMG[sc.id] || STVID[sc.id])) continue;
    try { if (await animScene(sc, i)) done++; else if (storyRun.stop) break; }
    catch (e) { failed++; say(`Sahne ${i + 1} canlandırılamadı: ${e.message}`); }
    renderStory();
   }
  } finally {
   storyRun.active = false; renderStory();
   say(storyRun.stop ? `Durduruldu · ${done} sahne canlandırıldı.` : `Tamamlandı · ${done} sahne canlandırıldı${failed ? `, ${failed} hata` : ''}.`);
  }
 }
 async function runStory(onlyIds) {
  if (storyRun.active) return;
  storyRun.active = true; storyRun.stop = false; paintStoryButtons();
  let ref = null, done = 0, failed = 0;
  try {
   if (ST.consistency === 'ref') {
    const first = ST.scenes[0];
    if (first && !STIMG[first.id]) { if (await genScene(first, 0, null)) done++; renderStory(); }
    if (first && STIMG[first.id]) ref = (await prepImage(STIMG[first.id].image, 1536)).data;
   }
   for (const [i, sc] of ST.scenes.entries()) {
    if (storyRun.stop) break;
    const pair = ST.frames === 'pair';
    if (onlyIds ? !onlyIds.includes(sc.id) : (STIMG[sc.id] && (!pair || STIMG[sc.id + ':end']))) continue;
    try {
     if (!STIMG[sc.id] || onlyIds) { if (await genScene(sc, i, i === 0 ? null : ref)) done++; else if (storyRun.stop) break; renderStory(); }
     if (pair && STIMG[sc.id] && !storyRun.stop && (!STIMG[sc.id + ':end'] || onlyIds)) await genSceneEnd(sc, i);
    }
    catch (e) { failed++; say(`Sahne ${i + 1} üretilemedi: ${e.message}`); }
    renderStory();
   }
  } finally {
   storyRun.active = false; renderStory();
   say(storyRun.stop ? `Durduruldu · ${done} sahne üretildi.` : `Tamamlandı · ${done} sahne üretildi${failed ? `, ${failed} hata` : ''}.`);
   window.StudioAI?.refreshStatus?.();
  }
 }
 async function sceneAction(e) {
  const btn = e.target.closest('[data-act]'); if (!btn) return;
  const card = btn.closest('[data-sid]'); const idx = ST.scenes.findIndex(x => x.id === card.dataset.sid); const sc = ST.scenes[idx]; if (!sc) return;
  const act = btn.dataset.act, im = STIMG[sc.id];
  if (act === 'zoom') { const k = btn.dataset.k === 'end' ? sc.id + ':end' : sc.id; if (STIMG[k] && e.target.tagName === 'IMG') lightbox(STIMG[k].image); return; }
  if (act === 'up' && idx > 0) { [ST.scenes[idx - 1], ST.scenes[idx]] = [ST.scenes[idx], ST.scenes[idx - 1]]; saveStory(); renderStory(); }
  if (act === 'down' && idx < ST.scenes.length - 1) { [ST.scenes[idx + 1], ST.scenes[idx]] = [ST.scenes[idx], ST.scenes[idx + 1]]; saveStory(); renderStory(); }
  if (act === 'del') { ST.scenes.splice(idx, 1); delete STIMG[sc.id]; delete STIMG[sc.id + ':end']; delete STVID[sc.id]; saveStory(); renderStory(); }
  if (act === 'genend') { if (storyRun.active) return say('Sıradaki üretim bitince tekrar deneyin.'); storyRun.active = true; paintStoryButtons(); try { await genSceneEnd(sc, idx); } catch (err) { say('Bitiş karesi üretilemedi: ' + err.message); } finally { storyRun.active = false; renderStory(); } return; }
  if (act === 'gen') { if (storyRun.active) return say('Sıradaki üretim bitince tekrar deneyin.'); delete STIMG[sc.id]; await runStory([sc.id]); }
  if (act === 'fix') {
   const fb = window.studioPrompt ? await window.studioPrompt('Bu sahnede neler yanlış? Ne değişsin?', '') : prompt('Bu sahnede neler yanlış? Ne değişsin?');
   if (!fb || !fb.trim()) return;
   sc.prompt = `${sc.prompt}. Düzeltmeler: ${fb.trim()}`; saveStory(); delete STIMG[sc.id]; renderStory(); await runStory([sc.id]);
  }
  if (act === 'dl' && im) { const n = String(idx + 1).padStart(2, '0'); download(im.image, `${n}-baslangic-${im.filename || 'sahne.png'}`); const en = STIMG[sc.id + ':end']; if (en) { await sleep(400); download(en.image, `${n}-bitis-${en.filename || 'sahne.png'}`); } const v = STVID[sc.id]; if (v) { await sleep(400); download(v.video, `${n}-video${v.filename ? '-' + v.filename : '.mp4'}`); } }
  if (act === 'anim' && im) { await animateStory([sc.id]); }
  if (act === 'toimg' && im) addReference(im.image, im.filename);
  if (act === 'fetch' && sc.filename) { btn.disabled = true; btn.textContent = 'Getiriliyor…'; try { const r = await readLocal(sc.filename, 2048); if (r.image) { STIMG[sc.id] = { image: r.image, filename: sc.filename }; renderStory(); } else throw new Error('Dosya görsel değil.'); } catch (err) { say('Getirilemedi: ' + err.message); btn.disabled = false; btn.textContent = 'AI PC’den görseli getir'; } }
 }
 function exportStory() {
  if (!ST.scenes.length && !ST.story) return say('Dışa aktarılacak storyboard yok.');
  const lines = [`# ${ST.title || 'Storyboard'}`, '', ST.story, '', '## Karakterler', ...ST.characters.map(c => `- **${c.name}** — ${c.look}`), '', '## Sahneler'];
  ST.scenes.forEach((s, i) => lines.push('', `### ${i + 1}. ${s.title}`, s.text, '', `${s.endPrompt ? 'Başlangıç karesi' : 'Görsel tarifi'}: ${s.prompt}`, s.endPrompt ? `Bitiş karesi: ${s.endPrompt}` : '', s.filename ? `Dosya: ${s.filename}` : ''));
  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (ST.title || 'storyboard').replace(/[^\wçğıöşüÇĞİÖŞÜ-]+/g, '-') + '.md'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
 }

 // =================================================================== public API (gallery hooks)
 async function addReference(data, name) {
  try {
   if (!S.refs[S.mode].length) setMode('edit');
   const refs = S.refs[S.mode]; let i = refs.findIndex(x => !x); if (i < 0) i = refs.length - 1;
   await setRef(i, { ...(await prepImage(data, S.mode === 'upscale' ? 2048 : 1536)), name: name || 'referans.png' });
   openTab('image');
  } catch (e) { say(e.message); }
 }
 // Herhangi bir videonun (galeri, önizleme, bulut arşivi) son karesini yeni animasyonun başlangıcı yapar.
 async function continueFromVideo(src, name, prompt) {
  try {
   const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
   await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('Video açılamadı.')); v.src = src; });
   const f = await grabFrame(v, true); v.removeAttribute('src'); v.load();
   V.start = { ...(await prepImage(f, 1536)), name: 'son-kare.jpg' }; V.mode = 'i2v'; V.end = null;
   openTab('video'); paintVideo();
   if (prompt && $('amsVPrompt') && !$('amsVPrompt').value.trim()) $('amsVPrompt').value = prompt;
   $('amsVPrompt')?.focus();
   say(`${name || 'Video'}: son kare başlangıç yapıldı. Devam hareketini yazıp üretin.`);
  } catch (e) { say('Son kare alınamadı: ' + e.message); }
 }
 // Vektör sekmesi (ai-vector.js) için: bir görsel işini sıraya koyar, ilerleme kartını verilen yere ekler, sonucu döndürür.
 async function runImageJob(body, host, title) {
  const ui = progressCard(title || 'Görsel', estImage(body.mode || 't2i', body.engine || 'auto', body.estq || body.quality));
  host?.append(ui.el);
  try { return await runJob('generate-image', body, ui, 40, 2000); } finally { ui.done(); window.StudioAI?.refreshStatus?.(); }
 }
 window.AIMediaStudio = { _glbToSketchup: glbToSketchup, _glbUvPack: glbUvPack, applySettings, addReference, setVideoStart, set3dImage, open3DFile, openCloudSettings, continueFromVideo, openVideoEdit, runImageJob, openViewer, openMediaViewer };

 // =================================================================== CLOUD API SETTINGS
 const CLOUD_HELP = {
  anthropic: { name: 'Claude (Anthropic)', dot: '#e0875f', use: 'Hikâye, senaryo, storyboard, sohbet, tarif geliştirme', key: 'https://console.anthropic.com/settings/keys', keyTxt: 'Claude Console › API Keys', credit: 'Claude Max üyeliğinin aylık API kredisi: claude.ai › Ayarlar › Faturalandırma bölümünden bir Claude Console organizasyonunu bağlayın; kredi o organizasyonun anahtarlarıyla kullanılır.' },
  openai: { name: 'ChatGPT (OpenAI)', dot: '#10a37f', use: 'Sohbet, hikâye + GPT Image ile görsel üretim / düzenleme', key: 'https://platform.openai.com/api-keys', keyTxt: 'OpenAI Platform › API keys', credit: 'ChatGPT Pro\'nun aylık API kredisi: ChatGPT › Ayarlar › Faturalandırma › API kredileri bölümünden aynı e-postalı API organizasyonuna bağlayın.' },
  gemini: { name: 'Gemini (Google)', dot: '#4f8bf9', use: 'Sohbet, hikâye + Nano Banana ile görsel üretim; en güçlü portre benzetme ve düzenleme', key: 'https://aistudio.google.com/apikey', keyTxt: 'Google AI Studio › Get API key', credit: 'Google AI Pro\'nun aylık Cloud kredisi: developers.google.com/program/my-benefits sayfasından etkinleştirip anahtarın Cloud projesine faturalandırma bağlayın.' },
 };
 // Higgsfield (ayrı dolar bakiyesi, abonelik kredisi API'de geçmez) ve Magnific (Freepik API kredisi).
 const HF_VIDEO = ['kling-video/v3.0/pro/image-to-video', 'kling-video/v3.0/std/image-to-video', 'kling-video/v3.0/4k/image-to-video', 'bytedance/seedance-2.5/image-to-video', 'bytedance/seedance-2.0/image-to-video', 'minimax/h3/image-to-video', 'kling-video/o3/first-last-frame'];
 const HF_IMAGE = ['alibaba/qwen-image-3/edit', 'xai/grok-imagine-image-2.0', 'marketing-studio/image'];
 const HF_T2I = ['alibaba/qwen-image-3/text-to-image', 'higgsfield-ai/soul/v2/standard', 'higgsfield-ai/soul/cinema', 'recraft/v4.1/pro/text-to-image', 'z-image/turbo'];
 function mediaRows(m) {
  const hf = m.higgsfield || {}, mg = m.magnific || {};
  const dl = (id, arr) => `<datalist id="${id}">${arr.map(x => `<option value="${esc(x)}">`).join('')}</datalist>`;
  const head = (dot, name, v) => `<h4><span style="display:flex;align-items:center;gap:8px;text-transform:none;letter-spacing:0;font-size:13px;color:var(--k-txt)"><i style="width:9px;height:9px;border-radius:50%;background:${dot}"></i>${name}</span><small>${v.set ? `<span style="color:var(--k-ok)">Bağlı</span> · <code>${esc(v.mask)}</code>` : 'Bağlı değil'}</small></h4>`;
  return `<div class="ams-card" data-m="higgsfield">${head('#c8f560', 'Higgsfield', hf)}
    <small style="color:var(--mut)">Video: Kling 3.0 / Seedance (başlangıç → bitiş karesi) · Görsel: çoklu referanslı düzenleme. Higgsfield API ayrı bir üründür; üyelik kredisi API'de geçmez, API bakiyesi ayrıca yüklenir (en az 5 $).</small>
    <div class="ams-cs-grid"><div><span class="ams-lbl">Key ID</span><input class="ams-in" type="password" autocomplete="off" data-hf="id" placeholder="${hf.set ? '•••• (kayıtlı)' : 'KEY_ID'}"></div><div><span class="ams-lbl">Key Secret</span><div class="ams-row" style="flex-wrap:nowrap"><input class="ams-in" type="password" autocomplete="off" data-hf="secret" placeholder="${hf.set ? '•••• (kayıtlı)' : 'KEY_SECRET'}">${hf.set ? '<button type="button" class="ams-btn danger" data-mclear>Kaldır</button>' : ''}</div></div></div>
    <div class="ams-cs-grid"><div><span class="ams-lbl">Video modeli</span><input class="ams-in" data-mf="video" list="amsHfV" value="${esc(hf.video || '')}">${dl('amsHfV', HF_VIDEO)}</div><div><span class="ams-lbl">Görsel (referanslı) modeli</span><input class="ams-in" data-mf="image" list="amsHfI" value="${esc(hf.image || '')}">${dl('amsHfI', HF_IMAGE)}</div></div>
    <div class="ams-cs-grid" style="margin-top:0"><div><span class="ams-lbl">Metinden görsel modeli</span><input class="ams-in" data-mf="t2i" list="amsHfT" value="${esc(hf.t2i || '')}">${dl('amsHfT', HF_T2I)}</div><div></div></div>
    <details><summary>Anahtar nasıl alınır?</summary><p>1) <a href="https://cloud.higgsfield.ai" target="_blank" rel="noopener noreferrer">cloud.higgsfield.ai</a> › API keys › yeni anahtar. Anahtar iki parçalıdır (Key ID ve Secret); secret yalnız bir kez gösterilir.<br>2) Aynı konsoldan API bakiyesi yükleyin.<br>Anahtar yalnızca sunucuda saklanır.</p></details>
   </div>
   <div class="ams-card" data-m="magnific">${head('#ff7a59', 'Magnific (eski Freepik API)', mg)}
    <small style="color:var(--mut)">Görsel Stüdyosu'nda “Büyüt” ve Çözünürlük modunda kullanılır: 2×/4× (çıktı en çok 25 MP). Creative ayrıntı ekler (portrede yumuşak cilt ayarı), Precision olduğu gibi netleştirir.</small>
    <span class="ams-lbl">API anahtarı</span>
    <div class="ams-row" style="flex-wrap:nowrap"><input class="ams-in" type="password" autocomplete="off" data-mk="key" placeholder="${mg.set ? '••••••••  (kayıtlı)' : 'Anahtarı buraya yapıştırın'}">${mg.set ? '<button type="button" class="ams-btn danger" data-mclear>Kaldır</button>' : ''}</div>
    <span class="ams-lbl">Varsayılan büyütme</span><select class="ams-sel" data-mk="mode" style="width:100%"><option value="creative" ${mg.mode !== 'precision' ? 'selected' : ''}>Creative · ayrıntı ekler</option><option value="precision" ${mg.mode === 'precision' ? 'selected' : ''}>Precision · sadık netleştirme</option></select>
    <details><summary>Anahtar nasıl alınır?</summary><p>1) <a href="https://www.magnific.com/api" target="_blank" rel="noopener noreferrer">magnific.com/api</a> › API anahtarı oluşturun (eski Freepik anahtarları da geçerlidir).<br>2) API kullanımı planınızın API kredisinden ya da kullandıkça öde bakiyesinden düşer; ücretsiz planda API yoktur.</p></details>
   </div>`;
 }
 async function openCloudSettings() {
  let view;
  try { view = await api('cloud-settings'); } catch (e) { return say('Bulut ayarları: ' + e.message); }
  const d = document.createElement('div'); d.className = 'ams ams-cs';
  const prow = (p, v) => { const h = CLOUD_HELP[p]; return `<div class="ams-card" data-p="${p}">
    <h4><span style="display:flex;align-items:center;gap:8px;text-transform:none;letter-spacing:0;font-size:13px;color:var(--k-txt)"><i style="width:9px;height:9px;border-radius:50%;background:${h.dot}"></i>${h.name}</span><small>${v.set ? `<span style="color:var(--k-ok)">Bağlı</span> · <code>${esc(v.mask)}</code>` : 'Bağlı değil'}</small></h4>
    <small style="color:var(--mut)">${esc(h.use)}</small>
    <span class="ams-lbl">API anahtarı ${v.set ? '(değiştirmek için yenisini yapıştırın, boş bırakırsanız mevcut korunur)' : ''}</span>
    <div class="ams-row" style="flex-wrap:nowrap"><input class="ams-in" type="password" autocomplete="off" data-f="key" placeholder="${v.set ? '••••••••  (kayıtlı)' : 'Anahtarı buraya yapıştırın'}">${v.set ? '<button type="button" class="ams-btn danger" data-clear>Kaldır</button>' : ''}</div>
    <div class="ams-cs-grid"><div><span class="ams-lbl">Metin modeli</span><input class="ams-in" data-f="text" list="amsCsT_${p}" value="${esc(v.text)}"><datalist id="amsCsT_${p}"></datalist></div>
    ${v.image != null ? `<div><span class="ams-lbl">Görsel modeli</span><input class="ams-in" data-f="image" list="amsCsI_${p}" value="${esc(v.image)}"><datalist id="amsCsI_${p}"></datalist></div>` : '<div></div>'}</div>
    ${v.video != null ? `<div class="ams-cs-grid" style="margin-top:0"><div><span class="ams-lbl">Video modeli (Veo)</span><input class="ams-in" data-f="video" list="amsCsV_${p}" value="${esc(v.video)}"><datalist id="amsCsV_${p}"></datalist></div><div></div></div>` : ''}
    <div class="ams-row" style="margin-top:8px"><button type="button" class="ams-btn" data-models ${v.set ? '' : 'disabled title="Önce anahtarı kaydedin"'}>${I('refresh', 14)} Modelleri getir / bağlantıyı test et</button><small data-msg style="color:var(--mut)"></small></div>
    <details><summary>Anahtar ve abonelik kredisi nasıl alınır?</summary><p>1) <a href="${h.key}" target="_blank" rel="noopener noreferrer">${h.keyTxt}</a> sayfasından yeni bir anahtar oluşturun.<br>2) ${esc(h.credit)}<br>Anahtar yalnızca sunucuda saklanır, tarayıcıya geri gönderilmez.</p></details>
   </div>`; };
  d.innerHTML = `<div class="ams-cs-box">
   <div class="ams-row sp"><h3 style="margin:0;display:flex;align-items:center;gap:9px;font-size:16px">${I('key', 18)} Bulut yapay zekâ — API ayarları</h3><button type="button" class="ams-btn" data-close title="Kapat">${I('x', 14)}</button></div>
   <p style="color:var(--mut);margin:6px 0 12px">Abonelikler (Claude Max, ChatGPT Pro, Google AI Pro) sohbet uygulamalarını kapsar; stüdyonun kullanabilmesi için her sağlayıcıdan bir <b>API anahtarı</b> gerekir. Üç aboneliğiniz de her ay API kredisi içerir — bir kez etkinleştirmeniz yeterli. AI PC çevrimdışıyken de bulut motorları çalışır.</p>
   ${Object.keys(CLOUD_HELP).map(p => prow(p, view.providers[p])).join('')}
   ${mediaRows(view.media || {})}
   <div class="ams-row sp"><small style="color:var(--mut)">${view.updated ? 'Son değişiklik: ' + new Date(view.updated * 1000).toLocaleString('tr-TR') : ''}</small><div class="ams-row"><button type="button" class="ams-btn" data-close>Vazgeç</button><button type="button" class="ams-go" data-save style="width:auto;padding:10px 20px;display:inline-flex;box-shadow:none">Kaydet</button></div></div>
  </div>`;
  const close = () => d.remove();
  d.addEventListener('click', async e => {
   if (e.target === d || e.target.closest('[data-close]')) return close();
   const card = e.target.closest('[data-p]');
   const mcard = e.target.closest('[data-m]');
   if (mcard && e.target.closest('[data-mclear]')) { mcard.dataset.clear = mcard.dataset.clear ? '' : '1'; e.target.textContent = mcard.dataset.clear ? 'Kaldırılacak ↺' : 'Kaldır'; return; }
   if (e.target.closest('[data-clear]')) { card.dataset.clear = card.dataset.clear ? '' : '1'; e.target.textContent = card.dataset.clear ? 'Kaldırılacak ↺' : 'Kaldır'; return; }
   if (e.target.closest('[data-models]')) {
    const p = card.dataset.p, msg = card.querySelector('[data-msg]'); msg.textContent = 'Sorgulanıyor…';
    try {
     const r = await api('cloud-models', { provider: p });
     card.querySelector(`#amsCsT_${p}`).innerHTML = r.text.map(m => `<option value="${esc(m)}">`).join('');
     const il = card.querySelector(`#amsCsI_${p}`); if (il) il.innerHTML = r.image.map(m => `<option value="${esc(m)}">`).join('');
     const vl = card.querySelector(`#amsCsV_${p}`); if (vl) vl.innerHTML = (r.video || []).map(m => `<option value="${esc(m)}">`).join('');
     msg.innerHTML = `<span style="color:var(--k-ok)">Bağlantı çalışıyor</span> · ${r.text.length} metin${il ? ', ' + r.image.length + ' görsel' : ''} modeli. Kutuya tıklayıp listeden seçebilirsiniz.`;
     const t = card.querySelector('[data-f="text"]'); if (r.text.length && !r.text.includes(t.value)) msg.innerHTML += ` <b style="color:var(--warn)">Seçili metin modeli (${esc(t.value)}) listede yok.</b>`;
     const im = card.querySelector('[data-f="image"]'); if (im && r.image.length && !r.image.includes(im.value)) msg.innerHTML += ` <b style="color:var(--warn)">Seçili görsel modeli listede yok.</b>`;
    } catch (err) { msg.innerHTML = `<span style="color:var(--bad)">${esc(err.message)}</span>`; }
    return;
   }
   if (e.target.closest('[data-save]')) {
    const providers = {};
    d.querySelectorAll('[data-p]').forEach(c => { const o = {}; c.querySelectorAll('[data-f]').forEach(i => { if (i.value.trim()) o[i.dataset.f] = i.value.trim(); }); if (c.dataset.clear) o.clear = true; providers[c.dataset.p] = o; });
    const hfc = d.querySelector('[data-m=higgsfield]'), mgc = d.querySelector('[data-m=magnific]');
    if (hfc) {
     const o = {}, id = hfc.querySelector('[data-hf=id]').value.trim(), sec = hfc.querySelector('[data-hf=secret]').value.trim();
     if (id || sec) { if (!id || !sec) return say('Higgsfield için Key ID ve Secret ikisi birlikte girilmeli.'); o.key = id.includes(':') ? id : `${id}:${sec}`; }
     hfc.querySelectorAll('[data-mf]').forEach(i => { if (i.value.trim()) o[i.dataset.mf] = i.value.trim(); });
     if (hfc.dataset.clear) o.clear = true; providers.higgsfield = o;
    }
    if (mgc) { const o = { mode: mgc.querySelector('[data-mk=mode]').value }, k = mgc.querySelector('[data-mk=key]').value.trim(); if (k) o.key = k; if (mgc.dataset.clear) o.clear = true; providers.magnific = o; }
    const btn = e.target.closest('[data-save]'); btn.disabled = true; btn.textContent = 'Kaydediliyor…';
    try { await api('cloud-settings-save', { providers }); say('Bulut API ayarları kaydedildi.'); close(); window.StudioAI?.refreshStatus?.(); }
    catch (err) { say('Kaydedilemedi: ' + err.message); btn.disabled = false; btn.textContent = 'Kaydet'; }
   }
  });
  document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', k); } });
  document.body.append(d);
 }

 // =================================================================== AUDIO STUDIO (AI PC, ücretsiz)
 // Türkçe seslendirme (Piper hızlı / Chatterbox doğal + izinli ses klonlama) ve ses/video → metin + SRT altyazı (Whisper).
 const A = { mode: 'tts', engine: 'piper', speed: 1.0, emotion: 0.5, ref: null, consent: false, file: null, lang: 'tr', mkind: 'music', mstyle: '', msec: 30, minst: true, mfade: true };
 const MUSIC_STYLES = [['', 'Serbest (tarife göre)'], ['cinematic', 'Sinematik / orkestra'], ['trailer', 'Fragman / epik'], ['ambient', 'Ambient / sakin'], ['corporate', 'Kurumsal / tanıtım'], ['electronic', 'Elektronik'], ['lofi', 'Lo-fi'], ['pop', 'Pop'], ['rock', 'Rock'], ['jazz', 'Caz'], ['acoustic', 'Akustik gitar'], ['piano', 'Piyano'], ['anatolian', 'Anadolu / saz'], ['arabesque', 'Arabesk'], ['horror', 'Gerilim / korku'], ['kids', 'Çocuk / neşeli']];
 const MUSIC_CHIPS = { music: ['hüzünlü piyano ve yaylılar, yavaş tempo', 'enerjik tanıtım filmi müziği, pozitif', 'bağlama ve ney ile Anadolu ezgisi', 'gerilimli belgesel alt müziği, davullar'], sfx: ['yağmur ve uzakta gök gürültüsü', 'kalabalık kafe ortamı, fincan sesleri', 'araba motoru çalışıyor ve uzaklaşıyor', 'dalga sesleri ve martılar', 'ahşap kapı gıcırtısı ve kapanma', 'bilim kurgu geçiş efekti, whoosh'] };
 const AUD_MAX = 11 * 1024 * 1024, REF_MAX = 3 * 1024 * 1024;
 const TTS_CHIPS = ['Merhaba, stüdyomuza hoş geldiniz.', 'Yeni sezon çok yakında. Takipte kalın!', 'Bu ürün, günlük kullanım için tasarlandı: hafif, dayanıklı ve şık.'];
 function estAudio() {
  if (A.mode === 'music') { const k = 'aud:music'; return { sec: Math.round(25 + (timing[k] || 1.4) * A.msec), key: k, measured: !!timing[k] }; }
  if (A.mode === 'stt') { const mb = (A.file?.size || 0) / 1048576; const k = 'aud:stt'; return { sec: Math.round((timing[k] || 9) * Math.max(1, mb)), key: k, measured: !!timing[k] }; }
  const n = ($('amsAText')?.value || '').length, k = 'aud:' + A.engine;
  const per = timing[k] || (A.engine === 'chatterbox' ? 0.09 : A.engine === 'omnivoice' ? 0.12 : A.engine === 'freya' ? 0.03 : 0.012);
  return { sec: Math.max(['chatterbox', 'omnivoice'].includes(A.engine) ? 25 : 4, Math.round(per * Math.max(1, n) + (['chatterbox', 'omnivoice'].includes(A.engine) ? 20 : 2))), key: k, measured: !!timing[k], chars: Math.max(1, n) };
 }
 function mountAudio(panel) {
  panel.innerHTML = `<div class="ams" id="amsAud">
  <div class="ams-head" id="amsAudTop"><div class="ams-h"><div class="ams-h-ic">${I('mic', 19)}</div><div><h3>Ses Stüdyosu</h3><p>Türkçe seslendirme, izinli ses klonlama ve videolar için altyazı. Yerel motorlar AI PC’de çalışır (ücretsiz, kayıtlar dışarı çıkmaz). En doğal Türkçe için isteğe bağlı bulut sesleri (Gemini / ChatGPT) de var.</p></div></div><div class="ams-caps"></div><div class="ams-ban"></div></div>
  <div class="ams-modes" id="amsAModes"><button type="button" class="ams-mode" data-am="tts">${I('wave', 15)}<span>Seslendirme</span></button><button type="button" class="ams-mode" data-am="music">${I('wave', 15)}<span>Müzik / efekt</span></button><button type="button" class="ams-mode" data-am="stt">${I('captions', 15)}<span>Altyazı / döküm</span></button></div>
  <div class="ams-grid">
   <div class="ams-side"><div class="ams-side-scroll">
    <div id="amsATts">
     <div class="ams-card"><h4>Metin <small id="amsACount" style="float:right;color:var(--k-dim);font-weight:500"></small></h4>
      <textarea class="ams-ta" id="amsAText" maxlength="6000" placeholder="Seslendirilecek Türkçe metni yazın. Noktalama işaretleri doğal duraklama verir."></textarea>
      <div class="ams-chips" id="amsAChips" style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px">${TTS_CHIPS.map(t => `<button type="button" class="ams-chip" data-t="${esc(t)}">${esc(t.slice(0, 34))}…</button>`).join('')}</div></div>
     <div class="ams-card"><h4>Ses motoru</h4><div id="amsAEng" style="display:grid;gap:6px"></div>
      <div id="amsAVoiceW"><span class="ams-lbl">Ses</span><select class="ams-sel" id="amsAVoice" style="width:100%"><option value="dfki">DFKI · kadın, nötr anlatıcı</option><option value="fahrettin">Fahrettin · erkek, tok</option><option value="fettah">Fettah · erkek, yumuşak</option></select></div>
      <div id="amsACloudW" hidden><span class="ams-lbl">Ses</span><select class="ams-sel" id="amsACVoice" style="width:100%"></select>
       <span class="ams-lbl">Anlatım tarzı <small style="color:var(--k-dim)">isteğe bağlı</small></span><input class="ams-in" id="amsACStyle" maxlength="80" placeholder="örn. sıcak ve samimi, haber spikeri gibi, heyecanlı" style="width:100%;box-sizing:border-box;background:var(--k-panel2);border:1px solid var(--k-line2);border-radius:9px;color:var(--k-txt);padding:8px 10px;font:inherit;font-size:13px">
       <p style="margin:8px 0 0;color:var(--k-dim);font-size:11.5px;line-height:1.5">Bulut seslendirmesi API hesabınızdan ücretlendirilir; metin en fazla 3000 karakter. Sayı, tarih ve kısaltmaları motor kendisi doğru okur.</p></div>
      <div id="amsAPresetW"><span class="ams-lbl">Ses</span><select class="ams-sel" id="amsAPreset" style="width:100%"><option value="">Varsayılan</option></select></div>
      <div id="amsASpeedW"><span class="ams-lbl">Konuşma hızı <b id="amsASpeedV"></b></span><input type="range" id="amsASpeed" min="0.7" max="1.4" step="0.05" style="width:100%"></div>
      <div id="amsAEmoW"><span class="ams-lbl">Duygu / vurgu <b id="amsAEmoV"></b></span><input type="range" id="amsAEmo" min="0.25" max="1.2" step="0.05" style="width:100%"></div>
     </div>
     <div class="ams-card" id="amsAClone"><h4>Ses klonlama <small style="color:var(--k-dim);font-weight:500">isteğe bağlı</small></h4>
      <p style="margin:0 0 8px;color:var(--k-mut);font-size:12px;line-height:1.5">5–15 saniyelik temiz bir konuşma kaydı ekleyin; metin o sesle okunur. Yalnızca kendi sesiniz ya da izin aldığınız sesler.</p>
      <div id="amsARef"></div>
      <label style="display:flex;gap:8px;align-items:flex-start;margin-top:8px;font-size:12px;color:var(--k-mut);cursor:pointer"><input type="checkbox" id="amsAConsent" style="margin-top:2px">Bu sesin sahibinden kullanım izni aldım.</label>
     </div>
    </div>
    <div id="amsAMus" hidden>
     <div class="ams-card"><h4>Ne üretilecek?</h4><div class="ams-seg" id="amsMKind"><button type="button" data-mk="music">Müzik</button><button type="button" data-mk="sfx">Ses efekti</button></div>
      <span class="ams-lbl" style="margin-top:10px">Tarif</span><textarea class="ams-ta" id="amsMPrompt" maxlength="800" style="min-height:84px" placeholder="Türkçe yazabilirsiniz: nasıl bir müzik ya da ses istediğinizi anlatın."></textarea>
      <div class="ams-chips" id="amsMChips" style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px"></div></div>
     <div class="ams-card"><h4>Ayarlar</h4>
      <div id="amsMStyleW"><span class="ams-lbl">Tür</span><select class="ams-sel" id="amsMStyle" style="width:100%">${MUSIC_STYLES.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></div>
      <span class="ams-lbl">Süre <b id="amsMSecV"></b></span><input type="range" id="amsMSec" min="3" max="180" step="1" style="width:100%">
      <div id="amsMMusOpt"><span class="ams-lbl">Tempo (BPM) <small style="color:var(--k-dim)">isteğe bağlı</small></span><input class="ams-in" id="amsMBpm" inputmode="numeric" maxlength="3" placeholder="örn. 90" style="width:100%">
       <label style="display:flex;gap:8px;align-items:center;margin-top:10px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="amsMInst"> Enstrümantal (sözsüz)</label>
       <div id="amsMLyrW"><span class="ams-lbl">Şarkı sözü <small style="color:var(--k-dim)">[verse] / [chorus] etiketleri kullanılabilir</small></span><textarea class="ams-ta" id="amsMLyrics" maxlength="3000" style="min-height:90px" placeholder="[verse]\n…\n[chorus]\n…"></textarea><small style="display:block;color:var(--k-dim);font-size:11.5px;line-height:1.45;margin-top:4px">Sözlü şarkıda İngilizce en iyi sonucu verir; Türkçe söz denenebilir ama telaffuz bozulabilir.</small></div></div>
      <label style="display:flex;gap:8px;align-items:center;margin-top:10px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="amsMFade"> Başta ve sonda yumuşak geçiş</label>
      <p id="amsMNote" style="margin:10px 0 0;color:var(--k-dim);font-size:11.5px;line-height:1.5"></p></div>
    </div>
    <div id="amsAStt" hidden>
     <div class="ams-card"><h4>Ses ya da video dosyası</h4><div id="amsAFile"></div>
      <span class="ams-lbl">Dil</span><div class="ams-seg" id="amsALang"><button type="button" data-l="tr">Türkçe</button><button type="button" data-l="en">İngilizce</button><button type="button" data-l="auto">Otomatik</button></div>
      <p style="margin:10px 0 0;color:var(--k-dim);font-size:11.5px;line-height:1.5">En fazla 11 MB. Uzun videolarda önce sesi ayırın (m4a / mp3). Çıktı: düz metin + zaman kodlu .srt altyazı (Premiere, After Effects, YouTube).</p>
     </div>
    </div>
   </div>
   <button type="button" class="ams-go" id="amsAGo" style="margin:6px 16px 16px;width:auto"><span>Seslendir</span>${I('wave', 17)}<small id="amsAGoSub"></small></button></div>
   <div><div id="amsAQueue" style="display:grid;gap:10px;margin-bottom:12px"></div><div id="amsAOut" style="display:grid;gap:12px"><div class="ams-empty">${I('wave', 28)}<b>Henüz ses yok</b>Metni yazıp “Seslendir”e basın ya da bir kayıt ekleyip altyazı çıkarın.</div></div></div>
  </div></div>`;
  $('amsAModes').addEventListener('click', e => { const b = e.target.closest('[data-am]'); if (!b) return; A.mode = b.dataset.am; paintAudio(); });
  $('amsAText').addEventListener('input', updateAudioGo);
  $('amsAChips').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; const ta = $('amsAText'); ta.value = (ta.value ? ta.value.trim() + ' ' : '') + b.dataset.t; updateAudioGo(); });
  $('amsAEng').addEventListener('click', e => { const b = e.target.closest('[data-e]'); if (!b || b.disabled) return; A.engine = b.dataset.e; paintAudio(); });
  $('amsASpeed').oninput = e => { A.speed = +e.target.value; paintAudio(); };
  $('amsAEmo').oninput = e => { A.emotion = +e.target.value; paintAudio(); };
  $('amsAConsent').onchange = e => { A.consent = e.target.checked; updateAudioGo(); };
  $('amsALang').addEventListener('click', e => { const b = e.target.closest('[data-l]'); if (!b) return; A.lang = b.dataset.l; paintAudio(); });
  $('amsAGo').onclick = generateAudio;
  $('amsMKind').addEventListener('click', e => { const b = e.target.closest('[data-mk]'); if (!b) return; A.mkind = b.dataset.mk; A.msec = A.mkind === 'sfx' ? Math.min(A.msec, 10) : Math.max(A.msec, 30); paintAudio(); });
  $('amsMPrompt').addEventListener('input', updateAudioGo);
  $('amsMChips').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; $('amsMPrompt').value = b.dataset.t; updateAudioGo(); });
  $('amsMStyle').onchange = e => { A.mstyle = e.target.value; };
  $('amsMSec').oninput = e => { A.msec = +e.target.value; paintAudio(); };
  $('amsMInst').onchange = e => { A.minst = e.target.checked; paintAudio(); };
  $('amsMFade').onchange = e => { A.mfade = e.target.checked; };
  paintAudio();
 }
 function audioSlot(id, file, label, hint, accept, max, set) {
  const w = $(id); if (!w) return;
  w.innerHTML = `<div class="ams-slot ${file ? 'filled' : ''}" style="aspect-ratio:auto;min-height:84px;height:84px"><input type="file" accept="${accept}" hidden>${file
   ? `<div class="ams-slot-empty"><b>${I('wave', 20)}</b><span>${esc(file.name)}</span><small>${(file.size / 1048576).toFixed(1)} MB</small></div><button type="button" class="ams-slot-x" title="Kaldır">${I('x', 13)}</button>`
   : `<div class="ams-slot-empty"><b>${I('upload', 20)}</b><span>${esc(label)}</span><small>${esc(hint)}</small></div>`}</div>`;
  const el = w.firstChild, input = el.querySelector('input');
  const take = f => { if (!f) return; if (!/^(audio|video)\//.test(f.type)) return say('Lütfen bir ses ya da video dosyası seçin.'); if (f.size > max) return say(`Dosya çok büyük (en fazla ${Math.round(max / 1048576)} MB).`); set(f); paintAudio(); };
  el.addEventListener('click', e => { if (e.target.closest('.ams-slot-x')) return; input.click(); });
  input.addEventListener('change', () => { take(input.files[0]); input.value = ''; });
  el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('drag'); });
  el.addEventListener('dragleave', () => el.classList.remove('drag'));
  el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('drag'); take(e.dataTransfer.files[0]); });
  el.querySelector('.ams-slot-x')?.addEventListener('click', e => { e.stopPropagation(); set(null); paintAudio(); });
 }
 function paintAudio() {
  if (!$('amsAud')) return;
  document.querySelectorAll('#amsAModes .ams-mode').forEach(b => b.classList.toggle('active', b.dataset.am === A.mode));
  $('amsATts').hidden = A.mode !== 'tts'; $('amsAStt').hidden = A.mode !== 'stt'; $('amsAMus').hidden = A.mode !== 'music';
  if (A.mode === 'music') {
   const sfx = A.mkind === 'sfx', mx = sfx ? 47 : 180;
   document.querySelectorAll('#amsMKind button').forEach(b => b.classList.toggle('active', b.dataset.mk === A.mkind));
   A.msec = Math.min(mx, Math.max(3, A.msec)); const r = $('amsMSec'); r.max = mx; r.value = A.msec; $('amsMSecV').textContent = fmtSec(A.msec);
   $('amsMStyleW').hidden = sfx; $('amsMMusOpt').hidden = sfx; $('amsMStyle').value = A.mstyle; $('amsMInst').checked = A.minst; $('amsMFade').checked = A.mfade; $('amsMLyrW').hidden = A.minst;
   const ch = $('amsMChips'); if (ch.dataset.k !== A.mkind) { ch.dataset.k = A.mkind; ch.innerHTML = MUSIC_CHIPS[A.mkind].map(t => `<button type="button" class="ams-chip" data-t="${esc(t)}">${esc(t)}</button>`).join(''); }
   $('amsMNote').textContent = sfx ? (caps.sfx ? 'Efektler Stable Audio Open ile üretilir (en fazla 47 sn). Kısa ve somut tarif en iyi sonucu verir.' : 'Ses efekti modeli (Stable Audio Open) AI PC’de henüz kurulu değil.') : 'ACE-Step · AI PC’de ücretsiz üretilir. 30 sn müzik yaklaşık 1 dk sürer; aynı tariften her seferinde farklı sonuç çıkar.';
  }
  if (A.engine === 'piper' && caps.agent && 'tts' in caps && !caps.tts && caps.ttsClone) A.engine = 'chatterbox';
  const engs = [['piper', 'Piper · Türkçe', 'Hızlı · 1 kadın, 2 erkek ses · uzun metinler için', 'tts'], ['chatterbox', 'Doğal ses', 'Türkçe kadın / erkek ses kütüphanesi, duygu ayarı, klonlama · daha yavaş', 'ttsClone']];
  if (caps.freya) engs.splice(1, 0, ['freya', 'Freya · Türkçe', 'Türkçe için eğitilmiş doğal ses · hızlı · tek ses', 'freya']);
  if (caps.omnivoice) engs.push(['omnivoice', 'OmniVoice · klon', 'Örnek sesten klonlama · Türkçe ses kütüphanesi · hız ayarı · yeni, deneme aşamasında', 'omnivoice']);
  if ($('amsAPresetW')) { $('amsAPresetW').hidden = !['chatterbox', 'omnivoice'].includes(A.engine); $('amsAPreset').value = A.preset || ''; $('amsAPreset').onchange = () => { A.preset = $('amsAPreset').value; }; const sel = $('amsAPreset'), vs = String(caps.voices || (caps.voiceF ? 'kadin-1:Kadın 1 (deneme)' : '')).split('|').filter(Boolean).map(x => x.split(':')); sel.innerHTML = '<option value="">Varsayılan (referanssız)</option>' + vs.map(([id, l]) => `<option value="${esc(id)}">${esc(l || id)}</option>`).join(''); if (!A._pv && vs.length) A._pv = 1, A.preset = (vs.find(v => /^tr-k/.test(v[0])) || vs[0])[0]; sel.value = vs.some(v => v[0] === A.preset) ? A.preset : (A.preset = ''); }
  cloud.tts.forEach(t => engs.push([t.id, t.label + ' · bulut', 'En doğal Türkçe · ücretli API · en fazla 3000 karakter', 'cloud']));
  if (!engs.some(e => e[0] === A.engine)) A.engine = 'piper';
  $('amsAEng').innerHTML = engs.map(([k, l, d, cap]) => { const isC = cap === 'cloud', ok = isC ? true : online && (!('tts' in caps) || caps[cap]); return `<button type="button" class="ams-eng ${A.engine === k ? 'active' : ''}" data-e="${k}" ${ok ? '' : 'disabled'} title="${ok ? esc(d) : 'AI PC’de kurulu değil'}"><span class="ams-eng-ic">${I('cpu', 15)}</span><span class="ams-eng-t"><b>${esc(l)}</b><small>${esc(ok ? d : 'Kurulu değil')}</small></span><span class="ams-eng-tag${isC ? ' cloud' : ''}" title="${isC ? 'Bulutta çalışır · API ücreti' : 'AI PC’de çalışır · ücretsiz'}">${isC ? 'Bulut' : 'Ücretsiz'}</span></button>`; }).join('');
  const isCl = cloud.tts.some(t => t.id === A.engine), ct = cloud.tts.find(t => t.id === A.engine);
  $('amsACloudW').hidden = !isCl;
  if (isCl) { const cv = $('amsACVoice'); if (cv.dataset.p !== A.engine) { cv.innerHTML = ct.voices.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join(''); cv.dataset.p = A.engine; A.cvoice = ct.voices[0]; } cv.value = A.cvoice || ct.voices[0]; cv.onchange = () => { A.cvoice = cv.value; }; $('amsACStyle').oninput = e => { A.style = e.target.value; }; }
  $('amsAVoiceW').hidden = A.engine !== 'piper'; $('amsAVoice').value = A.voice || 'dfki'; $('amsAVoice').onchange = () => { A.voice = $('amsAVoice').value; };
  $('amsASpeedW').hidden = !['piper', 'omnivoice'].includes(A.engine); $('amsAEmoW').hidden = A.engine !== 'chatterbox'; $('amsAClone').hidden = !['chatterbox', 'omnivoice'].includes(A.engine);
  $('amsASpeed').value = A.speed; $('amsASpeedV').textContent = A.speed.toFixed(2) + '×';
  $('amsAEmo').value = A.emotion; $('amsAEmoV').textContent = A.emotion < 0.45 ? 'sakin' : A.emotion > 0.8 ? 'coşkulu' : 'doğal';
  document.querySelectorAll('#amsALang button').forEach(b => b.classList.toggle('active', b.dataset.l === A.lang));
  audioSlot('amsARef', A.ref, 'Örnek ses ekle', 'wav · m4a · mp3 · en fazla 3 MB', 'audio/*', REF_MAX, f => { A.ref = f; });
  audioSlot('amsAFile', A.file, 'Kayıt ekle', 'Ses ya da video · tıkla veya sürükle', 'audio/*,video/*', AUD_MAX, f => { A.file = f; });
  updateAudioGo();
 }
 function audioReadyError() {
  const cloudTts = A.mode === 'tts' && cloud.tts.some(t => t.id === A.engine);
  if (A.mode === 'music') { if (!online) return 'AI PC çevrimdışı'; if (!('music' in caps)) return 'AI PC ajanını güncelleyin (2.14.60)'; if (A.mkind === 'sfx' && !caps.sfx) return 'Ses efekti modeli AI PC’de kurulu değil'; if (A.mkind !== 'sfx' && !caps.music) return 'Müzik modeli AI PC’de kurulu değil'; if (!($('amsMPrompt')?.value || '').trim()) return 'Tarif yazın'; return ''; }
  if (cloudTts) return ($('amsAText')?.value || '').trim() ? (($('amsAText').value.length > 3000) ? 'Bulut seslendirmede en fazla 3000 karakter' : '') : 'Metin yazın';
  if (!online) return 'AI PC çevrimdışı';
  if (caps.agent && !('tts' in caps)) return 'AI PC ajanını güncelleyin (2.10)';
  if (A.mode === 'stt') { if ('stt' in caps && !caps.stt) return 'Whisper AI PC’de kurulu değil'; if (!A.file) return 'Ses ya da video ekleyin'; return ''; }
  const cap = A.engine === 'chatterbox' ? 'ttsClone' : A.engine === 'omnivoice' ? 'omnivoice' : A.engine === 'freya' ? 'freya' : 'tts';
  if (cap in caps && !caps[cap]) return 'Bu ses motoru AI PC’de kurulu değil';
  if (!($('amsAText')?.value || '').trim()) return 'Metin yazın';
  if (['chatterbox', 'omnivoice'].includes(A.engine) && A.ref && !A.consent) return 'Ses sahibinin iznini onaylayın';
  return '';
 }
 function updateAudioGo() {
  const go = $('amsAGo'); if (!go) return;
  const n = ($('amsAText')?.value || '').length; if ($('amsACount')) $('amsACount').textContent = `${n} / 6000`;
  const err = audioReadyError(), est = estAudio();
  go.disabled = !!err;
  go.firstChild.textContent = (busy.audio ? 'Sıraya ekle · ' : '') + (A.mode === 'stt' ? 'Altyazı çıkar' : A.mode === 'music' ? (A.mkind === 'sfx' ? 'Efekt üret' : 'Müzik üret') : 'Seslendir') + (ACTIVE.audio ? ` (${ACTIVE.audio} iş sürüyor)` : '');
  if (A.mode === 'music' && !err) { $('amsAGoSub').textContent = `${A.mkind === 'sfx' ? 'Stable Audio Open' : 'ACE-Step'} · ücretsiz · yaklaşık ${fmtSec(est.sec)}`; return; }
  $('amsAGoSub').textContent = err || `${A.mode === 'stt' ? 'Whisper' : cloud.tts.some(t => t.id === A.engine) ? (cloud.tts.find(t => t.id === A.engine).label + ' · bulut') : A.engine === 'chatterbox' ? 'Doğal ses' + (A.ref ? ' · klon' : '') : A.engine === 'omnivoice' ? 'OmniVoice' + (A.ref ? ' · klon' : '') : A.engine === 'freya' ? 'Freya' : 'Piper'} · ${cloud.tts.some(t => t.id === A.engine) ? 'API ücreti' : 'ücretsiz'} · yaklaşık ${fmtSec(est.sec)}`;
 }
 async function generateAudio() {
  if (audioReadyError()) return;
  ACTIVE.audio++; busy.audio = true; updateAudioGo();
  const est = estAudio(), mode = A.mode;
  const ui = progressCard(mode === 'music' ? `${A.mkind === 'sfx' ? 'Ses efekti' : 'Müzik'} · ${fmtSec(A.msec)}` : mode === 'stt' ? `Altyazı · ${esc(A.file.name)}` : `Seslendirme · ${cloud.tts.some(t => t.id === A.engine) ? cloud.tts.find(t => t.id === A.engine).label : A.engine === 'chatterbox' ? 'Doğal ses' : A.engine === 'omnivoice' ? 'OmniVoice' : A.engine === 'freya' ? 'Freya' : 'Piper'}`, est, mode === 'stt' ? 'captions' : 'wave');
  $('amsAQueue').append(ui.el);
  try {
   let body;
   const msec = A.msec;
   if (mode === 'music') body = { kind: 'music', mkind: A.mkind, prompt: $('amsMPrompt').value.trim(), mstyle: A.mkind === 'music' ? A.mstyle : '', seconds: A.msec, bpm: A.mkind === 'music' ? (parseInt($('amsMBpm').value, 10) || 0) : 0, instrumental: A.minst, lyrics: A.mkind === 'music' && !A.minst ? $('amsMLyrics').value.trim() : '', fade: A.mfade };
   else if (mode === 'stt') body = { kind: 'stt', audio: await readFile(A.file), language: A.lang, name: A.file.name };
   else body = { kind: 'tts', text: $('amsAText').value.trim(), engine: A.engine, cvoice: A.cvoice || '', style: A.style || '', voice: A.voice || 'dfki', speed: A.speed, emotion: A.emotion, ref: ['chatterbox', 'omnivoice'].includes(A.engine) && A.ref ? await readFile(A.ref) : '', consent: A.consent, preset: ['chatterbox', 'omnivoice'].includes(A.engine) && !A.ref ? (A.preset || '') : '' };
   const res = await runJob('generate-audio', body, ui, mode === 'stt' ? 70 : mode === 'music' ? 120 : 40, 2500);
   if (res) {
    const secs = ui.runSeconds();
    if (mode === 'music') learn(est.key, Math.max(0.2, (secs - 25) / msec)); else if (mode === 'stt') learn(est.key, secs / Math.max(1, (A.file?.size || 0) / 1048576)); else learn(est.key, Math.max(0.001, (secs - (['chatterbox', 'omnivoice'].includes(A.engine) ? 20 : 2)) / est.chars));
    showAudio(res);
    window.StudioAI?.refreshStatus?.();
   }
  } catch (e) { say('Ses işi başarısız: ' + e.message); }
  finally { ui.done(); ACTIVE.audio = Math.max(0, ACTIVE.audio - 1); busy.audio = ACTIVE.audio > 0; updateAudioGo(); }
 }
 function showAudio(res) {
  const out = $('amsAOut'); out.querySelector('.ams-empty')?.remove();
  const card = document.createElement('div'); card.className = 'ams-res'; card.style.padding = '12px 14px';
  const chip = t => t ? `<span class="ams-cap on">${esc(t)}</span>` : '';
  if (res.type === 'audio') {
   card.innerHTML = `<div class="ams-row" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">${chip(res.meta?.mode === 'music' ? 'Müzik' : res.meta?.mode === 'sfx' ? 'Ses efekti' : 'Seslendirme')}${chip(res.meta?.engine_label || '')}${chip(fmtSec(res.sec || 0))}</div>
    <audio controls src="${res.audio}" style="width:100%"></audio>
    <p style="margin:8px 0;color:var(--k-mut);font-size:12px;line-height:1.5;max-height:72px;overflow:auto">${esc(res.meta?.prompt || '')}</p>
    <div style="display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="ams-btn" data-a="dl">${I('download', 14)} İndir</button><span style="color:var(--k-dim);font-size:11.5px;align-self:center">${esc(res.filename || '')} · Medya Galerisi → Ses</span></div>`;
   card.querySelector('[data-a="dl"]').onclick = () => download(res.audio, res.filename || 'seslendirme.m4a');
  } else {
   card.innerHTML = `<div class="ams-row" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">${chip('Altyazı / döküm')}${chip((res.language || '').toUpperCase())}${chip(res.duration ? fmtSec(res.duration) + ' kayıt' : '')}${chip(fmtSec(res.sec || 0))}</div>
    <textarea class="ams-ta" readonly style="min-height:150px">${esc(res.text || '')}</textarea>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px"><button type="button" class="ams-btn" data-a="copy">${I('copy', 14)} Metni kopyala</button><button type="button" class="ams-btn" data-a="srt">${I('download', 14)} SRT indir</button><button type="button" class="ams-btn" data-a="txt">${I('download', 14)} TXT indir</button></div>`;
   const base = (res.filename || 'altyazi.srt').replace(/\.srt$/i, '');
   card.querySelector('[data-a="copy"]').onclick = async () => { try { await navigator.clipboard.writeText(res.text || ''); say('Metin kopyalandı.'); } catch { say('Kopyalanamadı.'); } };
   card.querySelector('[data-a="srt"]').onclick = () => download('data:application/x-subrip;charset=utf-8,' + encodeURIComponent(res.srt || ''), base + '.srt');
   card.querySelector('[data-a="txt"]').onclick = () => download('data:text/plain;charset=utf-8,' + encodeURIComponent(res.text || ''), base + '.txt');
  }
  out.prepend(card);
 }

 // =================================================================== mount
 function onStatus(st) {
  online = !!(st && st.online); caps = (st && st.caps && typeof st.caps === 'object') ? { ...st.caps } : {}; String(caps.zloras || '').split(':').filter(Boolean).forEach(id => caps['zl_' + id] = true);
  cloud = { text: Array.isArray(st?.cloud?.text) ? st.cloud.text : [], image: Array.isArray(st?.cloud?.image) ? st.cloud.image : [], video: Array.isArray(st?.cloud?.video) ? st.cloud.video : [], upscale: Array.isArray(st?.cloud?.upscale) ? st.cloud.upscale : [], tts: Array.isArray(st?.cloud?.tts) ? st.cloud.tts : [] }; owner = !!st?.owner || !!(window.accountSettings?.owner || window.accountSettings?.admin || window.studioIdentity?.owner);
  refreshChrome();
  paintJobs(st?.jobs);
 }
 // AI PC'nin o anki iş listesi (tüm kullanıcılar): kim ne üretiyor, sıra kaç kişi.
 const JOB_TR = { image: 'Görsel', video: 'Video', 'generate-3d': '3D model', audio: 'Ses', chat: 'Sohbet', 'enhance-prompt': 'Tarif geliştirme' };
 let JOBS_NOW = [];
 function paintJobs(jobs) {
  if (!Array.isArray(jobs)) return;
  JOBS_NOW = jobs;
  const html = !jobs.length ? '' : `<div class="ams-jobs"><b>${I('clock', 13)} AI PC şu an</b>${jobs.map((j, i) => `<span class="${j.mine ? 'mine' : ''} ${j.status}">${j.status === 'running' ? 'Üretiliyor' : `${i + (jobs[0].status === 'running' ? 0 : 1)}. sırada`} · ${JOB_TR[j.type] || esc(j.type)}${j.count > 1 ? ' ×' + j.count : ''} · ${j.mine ? 'siz' : esc(j.who)} · ${fmtSec(j.sec)}</span>`).join('')}${jobs.some(j => !j.mine) ? '<small>Aynı anda tek iş üretilir; diğer kullanıcıların işleri sırayı uzatır.</small>' : ''}</div>`;
  for (const id of ['amsQueue', 'amsVQueue', 'ams3dQueue', 'amsAQueue']) {
   const q = $(id); if (!q) continue;
   let box = q.previousElementSibling?.classList?.contains('ams-jobs-wrap') ? q.previousElementSibling : null;
   if (!box) { box = document.createElement('div'); box.className = 'ams-jobs-wrap'; q.before(box); }
   if (box.dataset.h !== html) { box.innerHTML = html; box.dataset.h = html; }
  }
 }
 // Sayfa yenilense ya da başka bilgisayardan açılsa da sürmekte olan / yeni biten işlerim geri gelir (iş sunucuda sürer, durdurulmaz).
 async function resumeJobs() {
  let list = []; try { list = (await api('my-jobs')).jobs || []; } catch { return; }
  for (const j of list) {
   if (LOCAL_JOBS.has(j.id) || SEEN_JOBS.has(j.id) || j.status === 'done') continue;
   SEEN_JOBS.add(j.id); resumeOne(j);
  }
 }
 async function resumeOne(j) {
  const kind = j.type === 'generate-3d' ? '3d' : j.type;
  const label = { image: 'Görsel', video: 'Video', '3d': '3D model', audio: 'Ses' }[kind] || 'İş';
  const title = `${label} · devam ediyor${j.prompt ? ` <span style="color:var(--k-dim);font-weight:500">${esc(j.prompt.slice(0, 40))}</span>` : ''}`;
  const qid = { image: 'amsQueue', video: 'amsVQueue', '3d': 'ams3dQueue', audio: 'amsAQueue' }[kind];
  const host = $(qid); if (!host) return;
  const est = kind === 'image' ? estImage(j.mode || 't2i', j.engine || 'auto', j.quality || 'high') : { sec: kind === 'video' ? 300 : 120, key: '', measured: false };
  const ui = progressCard(title, est, kind === 'video' ? 'video' : kind === '3d' ? 'cube' : 'sparkles'); host.append(ui.el);
  const ak = kind === '3d' ? 'd3' : kind; ACTIVE[ak]++; busy[ak] = true;
  try {
   const res = await runJob(null, { id: j.id }, ui, kind === 'video' ? 100 : 40, 3000);
   const body = { mode: j.mode || 't2i', prompt: j.prompt || '', quality: j.quality || 'high', style: j.style || 'free', width: j.width, height: j.height, seed: j.seed, engine: j.engine || 'auto', count: 1, duration_sec: j.duration_sec || j.duration };
   if (res && res.type === 'image') {
    $('amsEmpty')?.remove(); const all = [res, ...(Array.isArray(res.extra) ? res.extra : [])];
    for (const r of all.reverse()) $('amsResults').prepend(imageCard(r, { ...body, seed: r.meta?.seed ?? body.seed }));
    countResults();
   } else if (res && res.type === 'video') { $('amsVEmpty')?.remove(); $('amsVResults').prepend(videoCard(res, body, res.filename ? [res.filename] : [])); }
   else if (res && res.type === '3d') show3d(res);
   else if (res && (res.type === 'audio' || res.type === 'stt')) showAudio(res);
  } catch (e) { const err = document.createElement('div'); err.className = 'ams-err'; err.innerHTML = `${I('alert', 14)} <b>İş tamamlanamadı:</b> ${esc(e.message)}${ERRX}`; host.after(err); setTimeout(() => err.remove(), 120000); }
  finally { ui.done(); ACTIVE[ak] = Math.max(0, ACTIVE[ak] - 1); busy[ak] = ACTIVE[ak] > 0; if (kind === 'image') updateImageGo(); else if (kind === 'video') updateVideoGo(); }
 }
 window.addEventListener('studio-ai-status', e => onStatus(e.detail));
 let mounted = false;
 function tryMount() {
  if (mounted) return true;
  const ip = $('aiImagePanel'), vp = $('aiVideoPanel'), dp = $('ai3dPanel'), sp = $('aiStoryPanel'), ap = $('aiAudioPanel');
  if (!ip || !vp || !dp) return false;
  mounted = true;
  mountImage(ip); mountVideo(vp); mount3d(dp); if (sp) mountStory(sp); if (ap) mountAudio(ap);
  const st = window.StudioAI?.getState?.();
  if (st) onStatus(st); else api('status').then(onStatus).catch(() => onStatus({ online: false }));
  setTimeout(resumeJobs, 1200); setInterval(() => { if (!document.hidden) resumeJobs(); }, 20000);
  return true;
 }
 if (!tryMount()) {
  const mo = new MutationObserver(() => { if (tryMount()) mo.disconnect(); });
  mo.observe(document.documentElement, { childList: true, subtree: true });
 }
})();
