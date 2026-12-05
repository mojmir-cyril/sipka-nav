# Šipka — Celoobrazovková pěší navigace přes QR kód

Statická mobilní webová aplikace pro **GitHub Pages** (`https://mojmir-cyril.github.io/sipka-nav/`), která po naskenování QR kódu okamžitě zobrazí velkou celoobrazovkovou šipku vedoucí po předem vybrané pěší trase až k cíli **Pancakes House (Táborská 4566/79, 615 00 Brno)** — bez zobrazení mapy nebo prozrazení cíle předem.

Po dosažení cíle se spustí celoobrazovková oslava s palačinkami, lívanci a vaflemi přelévanými tekoucím sirupem, barevnými bonbónky a třpytkovými ohňostroji.

## Odkazy na GitHub Pages

- **Plánovač pěší trasy a generátor QR kódu:** `https://mojmir-cyril.github.io/sipka-nav/setup.html`
- **Celoobrazovková šipka (cíl QR kódu):** `https://mojmir-cyril.github.io/sipka-nav/`

## Jak připravit trasu a QR kód

1. Otevřete `setup.html`.
2. Klikněte do mapy na výchozí bod (nebo vyhledejte adresu startu či použijte tlačítko **Moje poloha**). Dalšími kliky můžete přidat průchozí body.
3. Vyberte jednu z nabídnutých pěších tras (výpočet přes FOSSGIS OpenStreetMap Foot Router / OSRM) nebo přepněte na **Vlastní body ručně**.
4. Vyberte **Design šipky** (6 motivů od zlaté klasiky přes kompas až po neon, vlaštovku nebo srdce) — volba se zakóduje přímo do URL fragmentu (`#r=...&d=...`).
5. Stáhněte vygenerovaný **QR kód (PNG / SVG)** nebo vytiskněte spoiler-free QR kartu.
6. Vyzkoušejte trasu nanečisto tlačítkem **Otestovat v simulátoru** (`?sim=1`, včetně tlačítka **Odchylka** pro test přepočtu trasy) nebo si rovnou prohlédněte finální oslavu (**Náhled finální animace**, `?demo=arrival`).

## Automatický přepočet při odchylce

Pokud chodec sejde z naplánované trasy (přes `42 m` s přihlédnutím k přesnosti GPS po dobu alespoň `4 s`), aplikace potichu přepočítá novou pěší trasu po ulicích z aktuální polohy až do původního cíle.

## Časomíra před spuštěním (08:20)

Do **`2026-12-05 08:20:00` (CET / Brno)** se místo šipky zobrazuje celoobrazovková časomíra. Po klepnutí na časomíru prohlížeč hlasem (přes vestavěné Web Speech API v češtině, bez API klíčů) oznámí *„Šipka se objeví za …“*. V `08:20` se časomíra sama přepne do navigace.

- Ukázka časomíry ihned (20 s odpočet): `?demo=countdown`
- Přeskočení časomíry v simulátoru: `?sim=1` (nebo `?unlock=off`)

## Tajný náhled trasy a polohy

Na obrazovce se šipkou nejsou žádné rušivé prvky ani odkazy na mapu. Pokud si ale potřebujete rychle zkontrolovat trasu a aktuální polohu:

- **Otevření:** **5× rychle klepněte** na údaj vzdálenosti ve spodní části obrazovky (na počítači/v simulátoru lze použít i klávesu **`M`**).
- **Změna designu za chodu:** ve spodní liště tajného přehledu lze kdykoli přepnout mezi 6 styly šipky.
- **Návrat zpět na šipku:** klepněte na velké tlačítko **← Zpět na šipku**, na **✕** vpravo nahoře, použijte nativní gesto/tlačítko **Zpět** v telefonu nebo klávesu **`Esc`**.

## Testy

```bash
node --test tests/geo.test.mjs tests/secret-map.test.mjs tests/reroute.test.mjs tests/arrow-designs.test.mjs tests/countdown.test.mjs
```
