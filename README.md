# Elprisklocka för Home Assistant

En 24-timmarsklocka där dygnets elpriser visas som en färgad pärlring runt urtavlan. Grönt är billigt, gult är mellan och rött är dyrt, räknat på dygnets egna priser (billigaste, mellersta och dyraste tredjedelen). Klockan visar spotpriset per kvart för ditt elområde.

- Flik för **Idag** och **Imorgon**. Morgondagens priser brukar komma runt kl 13.
- När morgondagens priser finns visar Idag-fliken de kommande 24 timmarna, med morgondagen på en inre bana.
- Under klockan står billigaste och dyraste tidpunkten samt dygnets snittpris i öre/kWh.
- Kan visas som ett vanligt kort eller som en stor klocka på en egen sida.

## Vad som krävs

- Home Assistant med ett dashboard (Lovelace). Det behövs **ingen** elprissensor och ingen Nordpool-integration.
- Kortet hämtar priserna direkt från det öppna API:et på [elprisetjustnu.se](https://www.elprisetjustnu.se) i webbläsaren. Enheten som visar dashboarden måste alltså kunna nå internet.
- Du behöver veta ditt elområde: SE1, SE2, SE3 eller SE4. Se [Välja eller byta elområde](#välja-eller-byta-elområde).

## Installation

### Alternativ 1: HACS (enklast)

1. Öppna **HACS** i Home Assistant.
2. Klicka på de tre prickarna uppe till höger och välj **Anpassade arkiv** (Custom repositories).
3. Klistra in adressen till det här arkivet, välj typen **Dashboard** (Lovelace/Plugin) och klicka **Lägg till**.
4. Sök efter **Elprisklocka** i HACS, öppna den och klicka **Ladda ner**.
5. Ladda om webbläsaren (gärna med Ctrl+F5 / Cmd+Shift+R).

### Alternativ 2: Manuellt

1. Ladda ner innehållet i mappen [`dist/`](dist/) (filen `elpris-klocka-card.js` och mappen `fonts`).
2. Lägg dem i `/config/www/elpris-klocka-card/` i din Home Assistant, så att du får:
   ```
   /config/www/elpris-klocka-card/elpris-klocka-card.js
   /config/www/elpris-klocka-card/fonts/sora-300.woff2
   /config/www/elpris-klocka-card/fonts/sora-400.woff2
   /config/www/elpris-klocka-card/fonts/sora-600.woff2
   ```
3. Gå till **Inställningar → Dashboards → tre prickar → Resurser** och lägg till en resurs:
   - URL: `/local/elpris-klocka-card/elpris-klocka-card.js?v=1.5.0`
   - Typ: **JavaScript-modul**
4. Ladda om webbläsaren.

Om mappen `/config/www` inte fanns innan behöver Home Assistant startas om en gång.

## Lägga in klockan

### Som ett kort på ett befintligt dashboard

Redigera dashboardet, lägg till ett kort, välj **Manuellt** och klistra in:

```yaml
type: custom:elpris-klocka-card
area: SE3        # ditt elområde: SE1, SE2, SE3 eller SE4
moms: false      # true = visa priset inklusive 25 % moms
titel: Elpriset
```

### Som en stor klocka på en egen sida

Skapa ett nytt dashboard (**Inställningar → Dashboards → Lägg till dashboard → Nytt dashboard från början**), öppna det, välj **Redigera** → tre prickar → **Raw-konfigurationsredigerare** och klistra in innehållet i [`exempel/dashboard.yaml`](exempel/dashboard.yaml):

```yaml
views:
  - title: Elpris
    path: klocka
    icon: mdi:lightning-bolt-circle
    type: panel
    cards:
      - type: custom:elpris-klocka-card
        area: SE3        # byt till ditt elområde
        moms: false
        titel: Elpriset
        stor: true
```

`type: panel` gör att kortet fyller hela sidan, och `stor: true` gör klockan större.

## Välja eller byta elområde

Sverige är uppdelat i fyra elområden med olika priser. Kortet visar SE3 om du inte anger något annat.

| Elområde | Ungefär var |
|---|---|
| `SE1` | Norra Norrland (Luleå) |
| `SE2` | Södra Norrland (Sundsvall) |
| `SE3` | Mellersta Sverige (Stockholm, Göteborg) |
| `SE4` | Södra Sverige (Malmö) |

Är du osäker på vilket område du bor i står det oftast på elräkningen eller på Mina sidor hos ditt elbolag.

Så byter du område:

1. Öppna dashboardet där klockan finns och klicka på **Redigera** (pennan uppe till höger).
2. Klicka på klockkortet så att kortredigeraren öppnas. På en panelsida (egen sida med stor klocka) går du i stället via tre prickar → **Raw-konfigurationsredigerare**.
3. Ändra raden `area:` till ditt område, till exempel:
   ```yaml
   area: SE4
   ```
4. Klicka **Spara**. Klockan hämtar priserna för det nya området direkt.

Vill du jämföra två områden kan du lägga in två klockkort med olika `area` och olika `titel`, till exempel `titel: Elpriset SE2`.

## Inställningar

| Inställning | Standard | Beskrivning |
|---|---|---|
| `area` | `SE3` | Elområde: `SE1`, `SE2`, `SE3` eller `SE4`. |
| `moms` | `false` | `true` visar spotpriset inklusive 25 % moms. Nätavgift, energiskatt och elbolagets påslag ingår aldrig. |
| `titel` | `Elpriset` | Rubriken uppe till vänster. |
| `stor` | `false` | `true` ger en stor klocka, avsedd för en panelvy. |

## Felsökning

- **"Custom element doesn't exist: elpris-klocka-card"**: resursen är inte inlagd eller webbläsaren har gammal cache. Kontrollera resursen och ladda om sidan hårt.
- **"Kunde inte hämta elpriset just nu"**: enheten når inte elprisetjustnu.se, eller så ligger API:et tillfälligt nere.
- **Imorgon-fliken är grå**: morgondagens priser är inte publicerade än. De brukar komma runt kl 13.
- **Fel typsnitt**: om mappen `fonts` saknas används systemets typsnitt i stället. Klockan fungerar ändå.

## Källor och licens

- Elpriser från [elprisetjustnu.se](https://www.elprisetjustnu.se) (spotpris från Nord Pool).
- Typsnittet [Sora](https://github.com/sora-xor/sora-font) används under SIL Open Font License 1.1, se [`dist/fonts/OFL.txt`](dist/fonts/OFL.txt).
- Koden är fri att använda under MIT-licensen, se [LICENSE](LICENSE).
