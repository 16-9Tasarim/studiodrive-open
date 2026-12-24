# -*- coding: utf-8 -*-
"""StudioDrive — Türkçe seslendirme için metin normalleştirme (2.14.58).
Ses motorları sayıyı, tarihi, para birimini, kısaltmayı kendi bildiği gibi (çoğu kez yanlış / İngilizce) okur.
Bu modül metni okunuşa çevirir: 1250 → "bin iki yüz elli", %12 → "yüzde on iki", 20:30 → "yirmi otuz", Dr. → "Doktor".
Saf Python, bağımlılık yok. Yalnız metin değiştirir; sözcük sırası ve noktalama korunur (duraklar bozulmaz)."""
import re

ONES = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz']
TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan']
SCALES = ['', 'bin', 'milyon', 'milyar', 'trilyon', 'katrilyon']
MONTHS = ['', 'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']


def _below_1000(n):
    out = []
    h, r = divmod(n, 100)
    if h:
        out.append(('' if h == 1 else ONES[h] + ' ') + 'yüz')
    t, o = divmod(r, 10)
    if t:
        out.append(TENS[t])
    if o:
        out.append(ONES[o])
    return ' '.join(out)


def num_words(n):
    """Tam sayıyı Türkçe sözcüklere çevirir (0 → sıfır). 'bir bin' yerine 'bin' denir."""
    n = int(n)
    if n == 0:
        return 'sıfır'
    if n < 0:
        return 'eksi ' + num_words(-n)
    groups = []
    while n:
        groups.append(n % 1000)
        n //= 1000
    if len(groups) > len(SCALES):
        return ' '.join(ONES[int(d)] if d else 'sıfır' for d in str(n))
    parts = []
    for i in range(len(groups) - 1, -1, -1):
        g = groups[i]
        if not g:
            continue
        if i == 1 and g == 1:
            parts.append('bin')
        else:
            parts.append(_below_1000(g) + ((' ' + SCALES[i]) if i else ''))
    return ' '.join(parts)


def digits_words(s):
    return ' '.join('sıfır' if c == '0' else ONES[int(c)] for c in s if c.isdigit())


ABBR = [
    (r'\bDr\.', 'Doktor'), (r'\bProf\.', 'Profesör'), (r'\bDoç\.', 'Doçent'), (r'\bYrd\.', 'Yardımcı'), (r'\bSn\.', 'Sayın'),
    (r'\bCad\.', 'Caddesi'), (r'\bSok\.', 'Sokak'), (r'\bMah\.', 'Mahallesi'), (r'\bBlv\.', 'Bulvarı'), (r'\bNo\s*:\s*', 'numara '),
    (r'\bvb\.', 've benzeri'), (r'\bvs\.', 'vesaire'), (r'\bÖr\.|\bör\.', 'örneğin'), (r'\bytl\b', 'lira'), (r'\bA\.Ş\.', 'Anonim Şirketi'),
    (r'\bLtd\.', 'Limited'), (r'\bŞti\.', 'Şirketi'), (r'\bTL\b', 'lira'), (r'\bTRY\b', 'lira'),
]
UNITS = [
    (r'km/s(?:a)?\b', 'kilometre bölü saat'), (r'km²', 'kilometrekare'), (r'm²', 'metrekare'), (r'm³', 'metreküp'), (r'km\b', 'kilometre'),
    (r'cm\b', 'santimetre'), (r'mm\b', 'milimetre'), (r'kg\b', 'kilogram'), (r'gr?\b', 'gram'), (r'ml\b', 'mililitre'), (r'lt\b', 'litre'),
    (r'MB\b', 'megabayt'), (r'GB\b', 'gigabayt'), (r'TB\b', 'terabayt'), (r'°\s?C\b', 'derece'), (r'°', 'derece'), (r'dk\b', 'dakika'), (r'sn\b', 'saniye'),
]


def _date(m):
    d, mo, y = int(m.group(1)), int(m.group(2)), m.group(3)
    if 1 <= mo <= 12 and 1 <= d <= 31:
        return '%s %s %s' % (num_words(d), MONTHS[mo], num_words(int(y)))
    return m.group(0)


def _time(m):
    h, mi = int(m.group(1)), int(m.group(2))
    if h > 24 or mi > 59:
        return m.group(0)
    if mi == 0:
        return num_words(h)
    return '%s %s%s' % (num_words(h), 'sıfır ' if mi < 10 else '', num_words(mi))


def _decimal(m):
    whole, frac = m.group(1), m.group(2)
    if len(frac) <= 2 and not frac.startswith('0'):
        f = num_words(int(frac))
    else:
        f = digits_words(frac)
    return '%s virgül %s' % (num_words(int(whole)), f)


def tr_normalize(text):
    t = text or ''
    # Biçim işaretleri, emoji, aşırı noktalama
    t = re.sub(r'[*_#`~]+', ' ', t)
    t = re.sub('[\U0001F000-\U0001FAFF☀-➿️]', ' ', t)
    t = t.replace('’', "'").replace('“', '"').replace('”', '"').replace('…', '...')
    # Telefon: 0212 000 00 00 → rakam rakam (duraklı)
    t = re.sub(r'(?<!\d)(?:\+?90[\s-]?)?(0?\d{3})[\s-]?(\d{3})[\s-]?(\d{2})[\s-]?(\d{2})(?!\d)',
               lambda m: ', '.join(digits_words(g) for g in m.groups()), t)
    # Tarih 21.06.2027 / 21/06/2027
    t = re.sub(r'(?<!\d)(\d{1,2})[./](\d{1,2})[./](\d{4})(?!\d)', _date, t)
    # Saat 20:30
    t = re.sub(r'(?<!\d)(\d{1,2}):(\d{2})(?!\d)', _time, t)
    # E-posta / web
    t = t.replace('@', ' et ')
    t = re.sub(r'\bwww\.', 'vevevev nokta ', t, flags=re.I)
    t = re.sub(r'(?<=[A-Za-zÇĞİÖŞÜçğıöşü])\.(?=(?:com|net|org|gov|edu|tr|io)\b)', ' nokta ', t)
    # Para birimi (simge sayıdan önce ya da sonra)
    t = re.sub(r'[₺]\s?(\d[\d.,]*)', r'\1 lira', t)
    t = re.sub(r'\$\s?(\d[\d.,]*)', r'\1 dolar', t)
    t = re.sub(r'€\s?(\d[\d.,]*)', r'\1 avro', t)
    t = re.sub(r'(\d)\s?[₺]', r'\1 lira', t)
    t = re.sub(r'(\d)\s?\$', r'\1 dolar', t)
    t = re.sub(r'(\d)\s?€', r'\1 avro', t)
    # Yüzde
    t = re.sub(r'%\s?(\d[\d.,]*)', r'yüzde \1', t)
    t = re.sub(r'(\d[\d.,]*)\s?%', r'yüzde \1', t)
    # Kısaltmalar
    for pat, rep in ABBR:
        t = re.sub(pat, rep, t)
    # Binlik ayraç 1.250.000 → 1250000
    t = re.sub(r'(?<!\d)(\d{1,3}(?:\.\d{3})+)(?!\d)', lambda m: m.group(1).replace('.', ''), t)
    # Birimler (yalnız sayıdan sonra)
    for pat, rep in UNITS:
        t = re.sub(r'(?<=\d)\s?' + pat, ' ' + rep, t)
    # Ondalık 3,5
    t = re.sub(r'(?<!\d)(\d+),(\d+)(?!\d)', _decimal, t)
    # Kalan sayılar
    def num(m):
        s = m.group(0)
        if len(s) > 1 and s.startswith('0'):
            return digits_words(s)
        return num_words(int(s)) if len(s) <= 18 else digits_words(s)
    t = re.sub(r'\d+', num, t)
    t = t.replace('&', ' ve ').replace('+', ' artı ')
    t = re.sub(r'[ \t]+', ' ', t)
    t = re.sub(r'\s+([,.;:!?])', r'\1', t)
    return t.strip()


if __name__ == '__main__':
    import sys
    for s in sys.argv[1:] or ['21 Haziran 2027, saat 20:30. Bilet 1.250 TL, %15 indirim! Tel: 0212 555 12 34. Dr. Ayşe 3,5 km uzakta, 1000 kişi.']:
        print(tr_normalize(s))
