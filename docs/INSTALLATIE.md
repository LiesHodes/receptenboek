# Installeren en instellen

Je doet deel 1 en 2 één keer. Daarna hoeven familie en vrienden alleen deel 3 te volgen.
De app werkt al na deel 1; je recepten staan dan alleen op je eigen apparaat. Met deel 2 komen accounts, synchronisatie en delen erbij.

## Deel 1: online zetten met GitHub Pages

1. Open de repository op GitHub en ga naar **Settings > Pages**.
2. Kies bij **Source** voor **GitHub Actions**.
3. Zorg dat de code op de branch `main` staat (pull request samenvoegen).
4. Open het tabblad **Actions** en wacht tot **Publiceren** een groen vinkje heeft. Was Pages nog niet ingesteld? Open de mislukte run en kies **Re-run jobs**.
5. De app staat nu op `https://lieshodes.github.io/receptenboek/`.

Elke volgende wijziging op `main` wordt vanzelf getest en online gezet. Gebruikers zien dan de melding "Er is een nieuwe versie van de app".

## Deel 2: Supabase koppelen

### Database aanmaken
1. Open je project op [supabase.com](https://supabase.com/dashboard).
2. Ga naar **SQL Editor**, maak een nieuwe query en plak de volledige inhoud van [`supabase/schema.sql`](../supabase/schema.sql).
3. Klik op **Run**. Dit maakt alle tabellen, toegangsregels (RLS) en functies. Je mag het script later opnieuw uitvoeren; gegevens blijven staan.
4. Controle: bij **Table Editor** staan nu onder andere `books`, `recipes` en `recipe_versions`, en bij elke tabel staat RLS aan.

### Inloggen instellen
Onder **Authentication**:

1. Bij **Sign In / Providers > Email**: laat Email aan staan en zet **Confirm email** uit. De gratis mailservice van Supabase stuurt alleen naar leden van je eigen project, dus anders kunnen vrienden zich niet aanmelden.
2. Zet de minimale wachtwoordlengte op 8.
3. Bij **URL Configuration**: vul bij **Site URL** en bij **Redirect URLs** het adres van je app in, bijvoorbeeld `https://lieshodes.github.io/receptenboek/`.

**Wachtwoord vergeten:** die knop werkt voor vrienden pas als je een eigen mailserver (SMTP) instelt bij Authentication > Emails. Dat is niet verplicht. Zonder mailserver kan iemand zijn wachtwoord wel zelf wijzigen zolang hij is ingelogd.

### De app verbinden
1. Zoek in Supabase bij **Project Settings > API Keys** de **publishable key** (begint met `sb_publishable_`; de oude **anon** key kan ook). De **Project URL** vind je bij **Data API** of via de knop **Connect**.
2. Open op GitHub het bestand `app/config.json`, klik op het potlood en vul beide in:

```json
{
  "supabaseUrl": "https://jouwproject.supabase.co",
  "supabaseKey": "sb_publishable_..."
}
```

3. Klik op **Commit changes**. Na een paar minuten vraagt de app om in te loggen.

> Zet **nooit** de `secret` of `service_role` key of je databasewachtwoord in GitHub. De publishable key mag openbaar zijn: zonder account geeft die geen toegang tot recepten. De automatische controle stopt de publicatie als er toch een geheime sleutel in staat.

### Je eigen recepten overzetten
Maak een account in de app, open **Importeren en back-up** en kies je drie Excel-bestanden. Zet ze niet in GitHub: de repository is openbaar. Had je al recepten in de app gezet voordat Supabase was gekoppeld, dan vraagt de app na het inloggen of die mee moeten naar je account.

### Als iedereen een account heeft
Iedereen met het webadres kan een account maken (maar ziet nooit andermans recepten). Wil je dat niet, zet dan **Allow new users to sign up** uit bij Authentication > Sign In / Providers.

### Database wakker houden
Dit gaat vanzelf. De taak **Database wakker houden** doet elke dag een kleine schrijfactie, zodat Supabase het project niet pauzeert.

1. Test het één keer: **Actions > Database wakker houden > Run workflow**. Een groen vinkje is goed.
2. Mislukt de taak later, dan stuurt GitHub je een mail. Staat het project toch op pauze, klik dan in Supabase op **Restore project**.

GitHub zet geplande taken stil als er 60 dagen niets in de repository verandert. De taak schakelt zichzelf daarom na elke keer opnieuw in. Krijg je toch een mail van GitHub dat de taak stopt, klik dan op **Enable workflow**.

## Deel 3: de app installeren

Stuur iedereen het adres van de app.

### iPhone en iPad
1. Open het adres in **Safari**.
2. Tik op het deelknopje (vierkantje met pijl omhoog).
3. Kies **Zet op beginscherm** en daarna **Voeg toe**.
4. Open de app via het nieuwe icoon en log daar in. Het icoon en Safari hebben elk een eigen opslag, dus log pas in ná het installeren.

### Mac
- **Safari** (macOS Sonoma of nieuwer): **Archief > Voeg toe aan Dock**.
- **Chrome of Edge**: klik op het installatie-icoon rechts in de adresbalk.

### Android
1. Open het adres in **Chrome**.
2. Kies in het menu van de app **App installeren**, of in het Chrome-menu (drie puntjes) **Toevoegen aan startscherm** of **App installeren**.

### Windows
1. Open het adres in **Edge** of **Chrome**.
2. Klik op het installatie-icoon rechts in de adresbalk, of kies in het menu van de app **App installeren**.
3. De app staat daarna in het Startmenu en opent in een eigen venster.

## Goed om te weten

- **Zonder internet** werkt alles door. Wijzigingen worden verstuurd zodra er weer verbinding is.
- **Ingelogd blijven**: tot 30 dagen nadat je de app voor het laatst hebt gebruikt.
- **Uitloggen** wist je recepten van dat apparaat. In je account blijven ze staan.
- **Twee apparaten tegelijk**: bewerk je hetzelfde recept op twee apparaten tegelijk, dan blijft de laatst verstuurde wijziging staan.
- **Back-up**: het gratis plan van Supabase maakt geen back-ups voor je. Maak af en toe zelf een back-up in de app.
