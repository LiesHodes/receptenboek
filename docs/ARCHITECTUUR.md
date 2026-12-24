# Hoe het werkt

```
Telefoon of computer                      GitHub                     Supabase
app (HTML, CSS, JavaScript)   <---------  Pages: app-bestanden
recepten in IndexedDB         <----------------------------------->  accounts + database (RLS)
                                          Actions: dagelijkse ping -> keep_alive()
```

## De app
- Geen framework en geen bouwstap: wat in `app/` staat, is wat er online komt. Alle paden zijn relatief.
- `sw.js` bewaart de app op het apparaat. Bij elke publicatie krijgt hij een nieuw versienummer.
- Alle recepten staan ook op het apparaat. Wijzigingen gaan daar eerst in en komen in een wachtrij; de app verstuurt die zodra er verbinding is.

| Bestand | Taak |
| --- | --- |
| `js/domain.js` | Rekenkern: schalen, basis, porties, eenheden, lijst |
| `js/store.js` | Opslag op het apparaat en de wachtrij |
| `js/model.js` | Bewerkingen op boeken, recepten en versies |
| `js/cloud.js` | Supabase: inloggen, synchroniseren, delen |
| `js/views/` | De schermen |

## De database

| Tabel | Inhoud |
| --- | --- |
| `profiles` | Gebruikersnaam per account |
| `books` | Receptenboeken: naam, wel of geen basisstructuur, portiegroottes, categorieën |
| `recipes` | Recepten en basisrecepten; verwijst naar de beste versie |
| `recipe_versions` | Ingrediënten, stappen, notities, oven, porties en score per versie |
| `units` | Gram per eenheid, per ingrediënt |
| `list_items` | De receptenlijst |
| `friendships` | Vriendschappen en verzoeken |
| `shares` | Wat met wie is gedeeld |
| `suggestions` | Recepten die iemand voorstelt voor jouw gedeelde boek |
| `app_heartbeat`, `login_attempts` | Keep-alive en rem op wachtwoord raden; voor niemand leesbaar |

## Beveiliging
- **Row Level Security** staat op elke tabel. Je leest en wijzigt alleen je eigen rijen. Wie iets gedeeld krijgt en accepteert, mag dat lezen en niets wijzigen. Een voorstel komt pas in het boek als de eigenaar het accepteert.
- Een bezoeker zonder account kan geen enkele tabel lezen.
- Vrienden en gedeelde items veranderen alleen via databasefuncties die controleren wie je bent.
- Inloggen met een gebruikersnaam geeft het e-mailadres pas prijs als het wachtwoord klopt. Na 10 fouten in een kwartier volgt een pauze.
- Teksten uit recepten komen altijd als tekst op het scherm, zodat een gedeeld recept geen code kan uitvoeren. Een Content Security Policy blokkeert vreemde scripts.
- De grens van 30 dagen bewaakt de app zelf, op het apparaat.
- `tests/rls.test.mjs` controleert de toegangsregels in een echte Postgres-database.

## Rekenregels
- **Portiegrootte**: eerst de maten van het recept zelf, dan de vaste maten van het boek, anders percentages van het totaalgewicht (standaard klein 25% minder, groot 10% meer).
- **Basis**: een recept onthoudt welke basis erbij hoort en hoeveel gram. De app rekent met de beste versie van die basis, of anders met de nieuwste.
- **Afronden** gebeurt op het scherm: gram en mL op hele getallen, stuks, el, tl en snufjes op kwarten. Omrekenen in het bewerkscherm rondt de ingevulde hoeveelheden wel echt af.
- **Eenheden**: een ingrediënt bewaart `grams`, en bij een andere eenheid ook `unit` en het ingevoerde `amount`. Bij een nieuw gewicht per eenheid kiest de gebruiker welke van de twee gelijk blijft.
- **Eenheden bij delen**: een gedeeld recept gebruikt de eenheden van de eigenaar. Bij accepteren, kopiëren of een voorstel kiest de ontvanger wat er wordt overgenomen (`unitDiff`, `unitPlan`); per ingrediënt en eenheid bestaat er altijd maar één eigen gewicht.
- **Versienummers** volgen uit de datums, dus er ontstaan geen gaten.
